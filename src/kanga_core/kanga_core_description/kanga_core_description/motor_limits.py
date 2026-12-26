"""Read Core operating settings or the legacy split profile and limits."""

from __future__ import annotations

from dataclasses import dataclass
import math
from pathlib import Path
from typing import Any

import yaml

from .drivetrain_profile import DrivetrainProfile, load_drivetrain_profile


DEFAULT_MOTOR_LIMITS = ""  # Resolve from the selected generation.

_NORMAL_FIELD = "normal_motor_velocity_limit_tps"
_VELOCITY_FIELD = "motor_velocity_limit_tps"
_ACCELERATION_FIELD = "motor_acceleration_limit_tps_s"
_EXPECTED_FIELDS = {_NORMAL_FIELD, _VELOCITY_FIELD, _ACCELERATION_FIELD}


class MotorLimitsError(ValueError):
    """Raised when editable limits are missing, malformed, or unsafe."""


@dataclass(frozen=True)
class MotorLimits:
    """Operating values and the applicable profile maxima."""

    source_path: Path
    normal_motor_velocity_limit_tps: float
    motor_velocity_limit_tps: float
    motor_acceleration_limit_tps_s: float
    hard_motor_velocity_limit_tps: float
    hard_motor_acceleration_limit_tps_s: float


@dataclass(frozen=True)
class EffectiveDrivetrainConfiguration:
    """Shared launch parameters and motor settings for the selected model."""

    profile: DrivetrainProfile
    motor_limits: MotorLimits
    parameters: dict[str, Any]


def _resolve_motor_limits_path(reference: str | Path) -> Path:
    """Resolve an explicit YAML path or an installed motor-limit name."""
    candidate = Path(reference)
    if candidate.is_file():
        return candidate.resolve()
    if candidate.parent != Path(".") or candidate.suffix:
        raise MotorLimitsError(f"motor-limit config not found: {reference}")

    # Explicit paths keep offline tests independent of a sourced ROS install.
    from ament_index_python.packages import get_package_share_directory

    share = Path(get_package_share_directory("kanga_core_description"))
    installed = share / "config" / "motor_limits" / f"{candidate.name}.yaml"
    if not installed.is_file():
        raise MotorLimitsError(
            f"unknown motor-limit config {candidate.name!r}: {installed} not found"
        )
    return installed


def _positive_number(mapping: dict[str, Any], field: str) -> float:
    """Read one required finite, positive number from a YAML mapping."""
    value = mapping.get(field)
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise MotorLimitsError(f"{field} must be a number")
    result = float(value)
    if not math.isfinite(result) or result <= 0.0:
        raise MotorLimitsError(f"{field} must be finite and > 0")
    return result


def load_motor_limits(
    reference: str | Path,
    hard_profile: DrivetrainProfile,
) -> MotorLimits:
    """Load editable limits and validate them against ``hard_profile``.

    The YAML intentionally contains only the two editable values.  Rejecting
    unknown keys catches spelling mistakes instead of silently ignoring an
    operator's intended setting.
    """
    path = _resolve_motor_limits_path(reference)
    try:
        raw = yaml.safe_load(path.read_text(encoding="utf-8"))
    except (OSError, yaml.YAMLError) as exc:
        raise MotorLimitsError(f"cannot read motor-limit config {path}: {exc}") from exc

    if not isinstance(raw, dict):
        raise MotorLimitsError("motor-limit config must be a YAML mapping")

    unknown_fields = set(raw) - _EXPECTED_FIELDS
    if unknown_fields:
        names = ", ".join(sorted(str(field) for field in unknown_fields))
        raise MotorLimitsError(f"unknown motor-limit field(s): {names}")

    velocity = _positive_number(raw, _VELOCITY_FIELD)
    acceleration = _positive_number(raw, _ACCELERATION_FIELD)
    hard_velocity = float(hard_profile.parameters[_VELOCITY_FIELD])
    hard_acceleration = float(hard_profile.parameters[_ACCELERATION_FIELD])

    if velocity > hard_velocity:
        raise MotorLimitsError(
            f"{_VELOCITY_FIELD}={velocity:g} exceeds the "
            f"{hard_profile.profile_id} hard limit of {hard_velocity:g}"
        )
    if acceleration > hard_acceleration:
        raise MotorLimitsError(
            f"{_ACCELERATION_FIELD}={acceleration:g} exceeds the "
            f"{hard_profile.profile_id} hard limit of {hard_acceleration:g}"
        )

    # Older files only specified the absolute operating ceiling.
    normal = _positive_number(raw, _NORMAL_FIELD) if _NORMAL_FIELD in raw else min(30.0, velocity)
    if normal > velocity:
        raise MotorLimitsError(f"{_NORMAL_FIELD}={normal:g} exceeds {_VELOCITY_FIELD}={velocity:g}")

    return MotorLimits(
        source_path=path,
        normal_motor_velocity_limit_tps=normal,
        motor_velocity_limit_tps=velocity,
        motor_acceleration_limit_tps_s=acceleration,
        hard_motor_velocity_limit_tps=hard_velocity,
        hard_motor_acceleration_limit_tps_s=hard_acceleration,
    )


def load_effective_drivetrain_configuration(
    profile_reference: str | Path,
    motor_limits_reference: str | Path = DEFAULT_MOTOR_LIMITS,
) -> EffectiveDrivetrainConfiguration:
    """Return one validated parameter set for physical runtime consumers."""
    profile = load_drivetrain_profile(profile_reference)
    if profile.profile_id == "core":
        if motor_limits_reference and Path(motor_limits_reference).resolve() != profile.source_path.resolve():
            raise MotorLimitsError("Core 2027 uses core.yaml; remove the separate motor_limits override")
        p = profile.parameters
        limits = MotorLimits(
            source_path=profile.source_path,
            normal_motor_velocity_limit_tps=p[_NORMAL_FIELD],
            motor_velocity_limit_tps=p[_VELOCITY_FIELD],
            motor_acceleration_limit_tps_s=p[_ACCELERATION_FIELD],
            hard_motor_velocity_limit_tps=p[_VELOCITY_FIELD],
            hard_motor_acceleration_limit_tps_s=p[_ACCELERATION_FIELD],
        )
        return EffectiveDrivetrainConfiguration(profile, limits, dict(p))

    if not motor_limits_reference:
        from .core_model import resolve_model
        motor_limits_reference = resolve_model(drivetrain_profile=profile.profile_id)["motor_limits"]
    motor_limits = load_motor_limits(motor_limits_reference, profile)

    parameters = effective_parameters(
        profile, motor_limits.motor_velocity_limit_tps, motor_limits.motor_acceleration_limit_tps_s
    )
    return EffectiveDrivetrainConfiguration(
        profile=profile,
        motor_limits=motor_limits,
        parameters=parameters,
    )


def effective_parameters(profile: DrivetrainProfile, velocity: float, acceleration: float) -> dict[str, Any]:
    """Apply validated motor limits to a copy of the hardware parameters."""
    # Copy before applying editable values.  The original profile object stays
    # unchanged and remains useful as the source of immutable hard maxima.
    parameters = dict(profile.parameters)
    parameters[_VELOCITY_FIELD] = velocity
    parameters[_ACCELERATION_FIELD] = acceleration

    gear_ratio = float(parameters["motor_revolutions_per_wheel_revolution"])
    parameters["max_wheel_joint_velocity_rad_s"] = (
        velocity * 2.0 * math.pi / gear_ratio
    )
    parameters["max_wheel_joint_acceleration_rad_s2"] = (
        acceleration * 2.0 * math.pi / gear_ratio
    )
    return parameters


def grouser_speed_estimates(parameters):
    """Project the no-slip rim speed along the assumed grouser normal.

    Zero degrees means a bar across the direction of travel. These geometric
    components do not model slip and must never be used to scale commands.
    """
    angle = math.radians(parameters["grouser_angle_deg"])
    speed = parameters["max_wheel_joint_velocity_rad_s"] * parameters["effective_wheel_radius_m"]
    return speed, speed * math.cos(angle), speed * math.sin(angle)


def command_limits(parameters):
    """Pure-axis saturation thresholds from kanga_core_controller/kinematics.cpp."""
    angle = math.radians(parameters["grouser_angle_deg"])
    speed = parameters["max_wheel_joint_velocity_rad_s"] * parameters["effective_wheel_radius_m"]
    lever = parameters["half_length"] + parameters["half_width"]
    return speed / math.tan(angle), speed, speed * math.cos(angle) / lever
