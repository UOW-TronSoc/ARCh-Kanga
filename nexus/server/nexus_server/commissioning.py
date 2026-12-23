"""Adapt the shared commissioning jobs to the NEXUS control loop."""

from __future__ import annotations

import asyncio
import logging

from basestation.server.commissioning_errors import CommissioningUnavailable

_LOG = logging.getLogger(__name__)


class CommissioningRuntime:
    def __init__(self, control, whs, store) -> None:
        self.control = control
        self.whs = whs
        self.store = store
        self.loop: asyncio.AbstractEventLoop | None = None

    def set_commissioning_active(self, active: bool) -> None:
        # The job manager calls this from HTTP or job worker threads. Wait
        # for any in-flight browser release or mode request before proceeding.
        if self.loop is None or not self.loop.is_running():
            if active:
                raise CommissioningUnavailable("Commissioning control is unavailable")
            return
        asyncio.run_coroutine_threadsafe(self.control.set_commissioning(active), self.loop).result()

    def save_wheel(self, motor_id: str) -> dict:
        return self._run("save", motor_id)

    def calibrate_wheel(self, motor_id: str) -> dict:
        return self._run("calibrate", motor_id)

    def _run(self, operation: str, motor_id: str) -> dict:
        if self.loop is None or not self.loop.is_running():
            return {"ok": False, "message": "Commissioning control is unavailable"}
        return asyncio.run_coroutine_threadsafe(self._operate(operation, motor_id), self.loop).result()

    async def _operate(self, operation: str, motor_id: str) -> dict:
        unavailable = self.whs.commissioning_unavailable(operation, motor_id)
        if unavailable:
            return {"ok": False, "message": unavailable}

        observed = self.store.read()
        if not observed.whs_available or observed.drivestop is not True:
            return {"ok": False, "message": "Assert drivestop and wait for live WHS feedback before retrying"}

        try:
            released, detail = await self.whs.set_drivestop(False)
            if released:
                ok, message = await self.whs.commission_wheel(operation, motor_id)
            else:
                ok, message = False, f"Could not release drivestop: {detail}"
        except Exception as exc:
            ok, message = False, f"{operation.capitalize()} service failed: {exc}"
        finally:
            generation = self.store.read().drivestop_generation
            try:
                stopped, stop_detail = await self.whs.set_drivestop(True)
                confirmed = stopped and await self.control.wait_until_stopped(generation)
            except Exception as exc:
                confirmed, stop_detail = False, str(exc)
            if not confirmed:
                _LOG.error("Could not confirm drivestop after %s %s: %s", operation, motor_id, stop_detail)

        if not confirmed:
            return {"ok": False, "message": f"{message}. Drivestop could not be confirmed. Assert stop immediately."}
        return {"ok": ok, "message": f"{message}. Drivestop reasserted."}
