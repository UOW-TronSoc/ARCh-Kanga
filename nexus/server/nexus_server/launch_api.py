"""Expose the onboard launch agent through the legacy system startup API."""

from __future__ import annotations

import logging
from collections.abc import Awaitable, Callable
from threading import Event
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from starlette.concurrency import run_in_threadpool

_LOG = logging.getLogger(__name__)
_DRIVE_PROFILES = frozenset({"core", "core_sim"})
LaunchAction = Literal["start", "stop", "restart"]


def _serialize(status) -> dict:
    return {
        "id": status.system_id,
        "label": status.label,
        "state": status.state,
        "health": status.health,
        "available": status.available,
        "owned": status.owned,
        "allowed_actions": list(status.allowed_actions),
        "started_at": status.started_at or None,
        "transitioned_at": status.transitioned_at,
        "exit_code": status.exit_code if status.has_exit_code else None,
        "last_error": status.last_error or None,
    }


class RosLaunchAgent:
    def __init__(self, runtime) -> None:
        self._runtime = runtime
        self._list = None
        self._change = None
        self._list_request = None
        self._change_request = None

    def attach(self, node) -> None:
        try:
            from kanga_interfaces.srv import ChangeManagedLaunch, ListManagedLaunches
        except ImportError:
            _LOG.warning("Launch manager requires a built kanga_interfaces overlay")
            return

        self._list = node.create_client(ListManagedLaunches, "/launch_manager/list")
        self._change = node.create_client(ChangeManagedLaunch, "/launch_manager/change")
        self._list_request = ListManagedLaunches.Request
        self._change_request = ChangeManagedLaunch.Request

    def _require_client(self, client) -> None:
        if not self._runtime.status().initialized or client is None:
            raise HTTPException(503, "Launch manager ROS interfaces are unavailable")

    def _call(self, client, request, timeout: float):
        try:
            if not client.wait_for_service(timeout_sec=3.0):
                raise HTTPException(503, "Onboard launch agent is unavailable")

            # Wait in the HTTP worker so the ROS executor can receive the response.
            future = client.call_async(request)
            completed = Event()
            future.add_done_callback(lambda _: completed.set())
            if future.done() or completed.wait(timeout):
                return future.result()
            client.remove_pending_request(future)
            raise HTTPException(503, "Launch agent response timed out")
        except HTTPException:
            raise
        except Exception as exc:
            _LOG.exception("Launch agent service call failed")
            raise HTTPException(503, "Launch agent service call failed") from exc

    def list_systems(self) -> dict:
        self._require_client(self._list)
        response = self._call(self._list, self._list_request(), timeout=5.0)
        if not response.success:
            raise HTTPException(409, response.message or "Launch agent could not list profiles")
        return {"systems": [_serialize(status) for status in response.systems]}

    def change_system(self, system_id: str, action: LaunchAction) -> dict:
        self._require_client(self._change)
        request = self._change_request()
        request.system_id = system_id
        request.action = getattr(self._change_request, action.upper())
        response = self._call(self._change, request, timeout=25.0)
        if not response.accepted:
            raise HTTPException(409, response.message or "Launch action rejected")
        return _serialize(response.status)


def create_launch_router(
    agent: RosLaunchAgent,
    require_session: Callable[..., None],
    clear_drive_ownership: Callable[[], Awaitable[None]],
) -> APIRouter:
    router = APIRouter(prefix="/api/systems", dependencies=[Depends(require_session)])

    @router.get("")
    def list_systems() -> dict:
        return agent.list_systems()

    async def change_system(system_id: str, action: LaunchAction) -> dict:
        status = await run_in_threadpool(agent.change_system, system_id, action)
        if action != "start" and system_id in _DRIVE_PROFILES:
            await clear_drive_ownership()
        return status

    @router.post("/{system_id}/start")
    async def start(system_id: str) -> dict:
        return await change_system(system_id, "start")

    @router.post("/{system_id}/stop")
    async def stop(system_id: str) -> dict:
        return await change_system(system_id, "stop")

    @router.post("/{system_id}/restart")
    async def restart(system_id: str) -> dict:
        return await change_system(system_id, "restart")

    return router
