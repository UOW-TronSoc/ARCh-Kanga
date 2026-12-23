"""Bounded ROS and Uvicorn logs for the Systems workspace."""

from __future__ import annotations

import asyncio
import logging
import re
from collections import deque
from collections.abc import Callable
from datetime import datetime, timezone
from threading import Lock
from typing import Literal

from fastapi import APIRouter, HTTPException, Request, WebSocket, WebSocketDisconnect
from pydantic import BaseModel

LogSource = Literal["ros", "http"]


def logger_segments(name: str) -> tuple[str, ...]:
    return tuple(part.strip() for part in re.split(r"[/.]+", name) if part.strip())


class LogBuffer:
    def __init__(self, capacity: int):
        self._records: deque[dict] = deque(maxlen=capacity)
        self._seq = 0
        self._revision = 0
        self._lock = Lock()

    def append(self, timestamp: float, level: int, name: str, message: str) -> None:
        stamp = datetime.fromtimestamp(timestamp, timezone.utc).isoformat(timespec="milliseconds")
        with self._lock:
            self._seq += 1
            self._records.append(dict(seq=self._seq, stamp=stamp, level=level, name=name, message=message))

    def update(self, cursor: tuple[int, int] | None) -> tuple[tuple[int, int], dict | None]:
        with self._lock:
            current = (self._revision, self._seq)
            if cursor == current:
                return current, None
            if cursor is None or cursor[0] != self._revision:
                return current, {"type": "snapshot", "records": list(self._records)}

            newer = []
            for record in reversed(self._records):
                if record["seq"] <= cursor[1]:
                    break
                newer.append(record)
            newer.reverse()
            return current, {"type": "append", "records": newer}

    def clear(self, keep: Callable[[dict], bool] | None = None) -> None:
        with self._lock:
            if keep is None:
                self._records.clear()
            else:
                self._records = deque(filter(keep, self._records), maxlen=self._records.maxlen)
            self._revision += 1


def attach_rosout(node, buffer: LogBuffer) -> None:
    from rcl_interfaces.msg import Log
    from rclpy.qos import DurabilityPolicy, HistoryPolicy, QoSProfile, ReliabilityPolicy

    def on_log(message: Log) -> None:
        stamp = message.stamp.sec + message.stamp.nanosec / 1_000_000_000
        buffer.append(stamp, message.level, message.name, message.msg)

    node.create_subscription(Log, "/rosout", on_log, QoSProfile(
        history=HistoryPolicy.KEEP_LAST,
        depth=1000,
        reliability=ReliabilityPolicy.RELIABLE,
        durability=DurabilityPolicy.TRANSIENT_LOCAL,
    ))


class UvicornLogHandler(logging.Handler):
    def __init__(self, buffer: LogBuffer):
        super().__init__()
        self._buffer = buffer
        self._loggers: list[logging.Logger] = []

    def emit(self, record: logging.LogRecord) -> None:
        try:
            self._buffer.append(record.created, record.levelno, record.name, self.format(record))
        except Exception:
            self.handleError(record)

    def attach(self) -> None:
        self._loggers = [logging.getLogger("uvicorn")]
        # Attach directly only where the record would otherwise stop propagating.
        for name in ("uvicorn.access", "uvicorn.error"):
            logger = logging.getLogger(name)
            if not logger.propagate:
                self._loggers.append(logger)
        for logger in self._loggers:
            logger.addHandler(self)

    def detach(self) -> None:
        for logger in self._loggers:
            logger.removeHandler(self)
        self.close()


class ClearScope(BaseModel):
    kind: Literal["all", "namespace", "logger"] = "all"
    path: str = ""


def create_logs_router(ros: LogBuffer, http: LogBuffer, authenticated, ros_available) -> APIRouter:
    router = APIRouter()
    buffers = {"ros": ros, "http": http}

    @router.post("/api/logs/{source}/clear")
    def clear(source: LogSource, scope: ClearScope, request: Request):
        if not authenticated(request.scope):
            raise HTTPException(401, "PIN authentication is required for logs")
        if scope.kind == "all":
            buffers[source].clear()
        else:
            path = logger_segments(scope.path)
            if source != "ros" or not path:
                raise HTTPException(422, "Select a ROS namespace or logger")

            def keep(record: dict) -> bool:
                parts = logger_segments(record["name"])
                return (parts if scope.kind == "logger" else parts[:len(path)]) != path

            ros.clear(keep)
        return {"ok": True}

    @router.websocket("/ws/logs/{source}")
    async def stream(websocket: WebSocket, source: LogSource) -> None:
        await websocket.accept()
        if not authenticated(websocket.scope):
            await websocket.close(code=1008)
            return

        cursor = None
        available = None
        incoming = asyncio.create_task(websocket.receive())
        try:
            while True:
                current = source == "http" or ros_available()
                cursor, frame = buffers[source].update(cursor)
                if frame is not None or available != current:
                    await websocket.send_json({**(frame or {"type": "status"}), "available": current})
                    available = current

                done, _ = await asyncio.wait({incoming}, timeout=.25 if source == "ros" else 1)
                if done:
                    if incoming.result()["type"] == "websocket.disconnect":
                        break
                    incoming = asyncio.create_task(websocket.receive())
        except WebSocketDisconnect:
            pass
        finally:
            incoming.cancel()
            await asyncio.gather(incoming, return_exceptions=True)

    return router
