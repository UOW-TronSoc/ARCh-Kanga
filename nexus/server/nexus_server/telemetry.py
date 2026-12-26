"""Snapshot stream for /ws/telemetry."""

from __future__ import annotations

import asyncio
import math
import time
from datetime import datetime, timezone
from typing import Optional

from pydantic import BaseModel

from nexus_server.drivestop import DrivestopStore

SCHEMA_VERSION = 1
IMU_STALE_SECONDS = 1.0


class WheelTelemetry(BaseModel):
    name: str
    velocity: float


class TelemetryMessage(BaseModel):
    schemaVersion: int
    sequence: int
    serverTimestamp: str
    rosAvailable: bool
    whsAvailable: bool
    drivestop: Optional[bool]
    closedLoop: Optional[bool] = None
    closedLoopAvailable: bool = False
    rollDeg: Optional[float] = None
    pitchDeg: Optional[float] = None
    wheels: list[WheelTelemetry] = []
    wheelsFreshness: str = "unavailable"


class TelemetryHub:
    def __init__(self, store: DrivestopStore, hz: float = 5.0) -> None:
        if hz <= 0:
            raise ValueError("telemetry rate must be positive")
        self._store = store
        self._interval = 1.0 / hz
        self._sequence = 0
        self._clients: set[object] = set()
        self._attitude: Optional[tuple[float, float, float]] = None

    def attach_imu(self, node: object) -> None:
        from rclpy.qos import qos_profile_sensor_data
        from sensor_msgs.msg import Imu

        node.create_subscription(Imu, "/core/imu/data", self.observe_imu, qos_profile_sensor_data)

    def observe_imu(self, message: object) -> None:
        q = message.orientation
        norm = math.hypot(q.x, q.y, q.z, q.w)
        if message.orientation_covariance[0] < 0 or not math.isfinite(norm) or norm < 1e-6:
            self._attitude = None
            return
        x, y, z, w = q.x / norm, q.y / norm, q.z / norm, q.w / norm
        roll = math.atan2(2 * (w * x + y * z), 1 - 2 * (x * x + y * y))
        pitch = math.asin(max(-1.0, min(1.0, 2 * (w * y - z * x))))
        self._attitude = (time.monotonic(), math.degrees(roll), math.degrees(pitch))

    @property
    def client_count(self) -> int:
        return len(self._clients)

    def snapshot(self) -> TelemetryMessage:
        observation = self._store.read()
        attitude = self._attitude
        if attitude and time.monotonic() - attitude[0] > IMU_STALE_SECONDS:
            attitude = None
        self._sequence += 1
        return TelemetryMessage(
            schemaVersion=SCHEMA_VERSION,
            sequence=self._sequence,
            serverTimestamp=datetime.now(timezone.utc).isoformat(),
            rosAvailable=observation.ros_available,
            whsAvailable=observation.whs_available,
            drivestop=observation.drivestop,
            closedLoop=observation.closed_loop if observation.mode_available else None,
            closedLoopAvailable=observation.mode_available,
            rollDeg=attitude[1] if attitude else None,
            pitchDeg=attitude[2] if attitude else None,
            wheels=[
                WheelTelemetry(name=wheel.name, velocity=wheel.velocity)
                for wheel in observation.wheels
            ] if observation.wheels_freshness != "unavailable" else [],
            wheelsFreshness=observation.wheels_freshness,
        )

    async def connect(self, websocket: object) -> None:
        await websocket.accept()
        self._clients.add(websocket)
        await websocket.send_json(self.snapshot().model_dump())

    def disconnect(self, websocket: object) -> None:
        self._clients.discard(websocket)

    async def broadcast(self) -> None:
        if not self._clients:
            return
        payload = self.snapshot().model_dump()
        for websocket in list(self._clients):
            try:
                await websocket.send_json(payload)
            except Exception:
                self._clients.discard(websocket)

    async def run(self) -> None:
        try:
            while True:
                await asyncio.sleep(self._interval)
                await self.broadcast()
        except asyncio.CancelledError:
            return
