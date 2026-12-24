"""Scale and publish /core/cmd_vel. A quiet operator is stopped here."""

from __future__ import annotations

import asyncio
import math
import threading
import time
from typing import Callable, Optional

WATCHDOG_SECONDS = 0.4


def overdrive_limits(profile: dict) -> tuple[float, float]:
    """Invert the controller's angled-grouser mix for straight travel and pure yaw."""
    angle = math.radians(profile["grouser_angle_deg"])
    rim_speed = profile["max_wheel_joint_velocity_rad_s"] * profile["effective_wheel_radius_m"]
    lever = profile["half_length"] + profile["half_width"]
    return rim_speed / math.tan(angle), rim_speed * math.cos(angle) / lever


class MotionPublisher:
    def __init__(self, on_expire: Optional[Callable[[], None]] = None) -> None:
        self._on_expire = on_expire
        self._lock = threading.Lock()
        self._x = 0.0
        self._yaw = 0.0
        self._scale = 0.0
        self._stamp: Optional[float] = None
        self._active = False
        self._limits = (0.0, 0.0)
        self._normal_fraction = 1.0
        self._parameters = None
        self._publisher = None
        self._sink: Optional[Callable[[float, float], None]] = None

    def set_watchdog_handler(self, handler: Optional[Callable[[], None]]) -> None:
        self._on_expire = handler

    def set_sink(self, sink: Optional[Callable[[float, float], None]]) -> None:
        self._sink = sink

    def attach(self, node: object) -> None:
        from geometry_msgs.msg import Twist
        from rcl_interfaces.srv import GetParameters

        self._parameters = node.create_client(GetParameters, "/core/wheel_command_mapper/get_parameters")
        self._publisher = node.create_publisher(Twist, "/core/cmd_vel", 10)
        node.create_timer(0.05, self.tick)

    @property
    def max_percent(self) -> int:
        return round(100 / self._normal_fraction)

    async def refresh_limits(self) -> bool:
        """Use the running mapper, including its startup overrides and commissioned limits."""
        if self._parameters is None:
            return True  # Offline tests use an injected motion sink.
        if not self._parameters.service_is_ready():
            return False
        from rcl_interfaces.srv import GetParameters

        names = ["max_wheel_joint_velocity_rad_s", "effective_wheel_radius_m",
                 "grouser_angle_deg", "half_length", "half_width",
                 "normal_motor_velocity_limit_tps", "motor_velocity_limit_tps"]
        loop = asyncio.get_running_loop()
        ready = asyncio.Event()
        request = self._parameters.call_async(GetParameters.Request(names=names))
        request.add_done_callback(lambda _: loop.call_soon_threadsafe(ready.set))
        try:
            await asyncio.wait_for(ready.wait(), timeout=2.0)
            values = [value.double_value for value in request.result().values]
            if len(values) != len(names) or not all(math.isfinite(v) and v > 0 for v in values):
                return False
            profile = dict(zip(names, values))
            limits = overdrive_limits(profile)
            fraction = profile["normal_motor_velocity_limit_tps"] / profile["motor_velocity_limit_tps"]
            if not 0 < fraction <= 1 or not math.isfinite(100 / fraction):
                return False
            if not all(math.isfinite(v) and v > 0 for v in limits):
                return False
        except asyncio.TimeoutError:
            request.cancel()
            return False
        with self._lock:
            self._limits = limits
            self._normal_fraction = fraction
        return True

    def command(self, x: float, yaw: float, scale: float) -> None:
        with self._lock:
            self._x = max(-1.0, min(1.0, x))
            self._yaw = max(-1.0, min(1.0, yaw))
            self._scale = max(0.0, min(self.max_percent, scale))
            self._stamp = time.monotonic()

    def zero_if_active(self) -> None:
        with self._lock:
            was_active = self._active or self._stamp is not None
            self._stamp = None
            self._x = 0.0
            self._yaw = 0.0
            self._scale = 0.0
            self._active = False
            if was_active:
                self._publish(0.0, 0.0)

    def tick(self) -> None:
        expired = False
        with self._lock:
            if self._stamp is None:
                return
            if time.monotonic() - self._stamp > WATCHDOG_SECONDS:
                self._stamp = None
                self._x = 0.0
                self._yaw = 0.0
                self._scale = 0.0
                self._active = False
                self._publish(0.0, 0.0)
                expired = True
            else:
                # A rounded slider endpoint (e.g. 233%) must reach the exact ceiling.
                factor = self._scale * self._normal_fraction / 100
                if self._scale >= self.max_percent and self.max_percent > 100:
                    factor = 1.0
                # The mapper adds forward and yaw contributions on the outside wheels.
                factor /= max(1.0, abs(self._x) + abs(self._yaw))
                self._publish(self._x * self._limits[0] * factor, self._yaw * self._limits[1] * factor)
                self._active = True
        if expired and self._on_expire is not None:
            self._on_expire()

    def _publish(self, linear: float, yaw: float) -> None:
        if self._sink is not None:
            self._sink(linear, yaw)
            return
        if self._publisher is None:
            return
        from geometry_msgs.msg import Twist

        message = Twist()
        message.linear.x = linear
        message.angular.z = yaw
        self._publisher.publish(message)


def finite_drive(x: object, yaw: object, scale: object) -> bool:
    return all(isinstance(value, (int, float)) and math.isfinite(float(value)) for value in (x, yaw, scale))
