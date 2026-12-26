"""Load one drivetrain YAML into one shared ROS-parameter dictionary.

Most values are copied through automatically. Only values that are genuinely
derived (wheel centres, radius, and joint velocity/acceleration limits) are
calculated here.
"""

from __future__ import annotations

from dataclasses import dataclass
import math
from pathlib import Path
from typing import Any

import yaml


DEFAULT_DRIVETRAIN_PROFILE = ""  # Resolve from the device model at launch.


class DrivetrainProfileError(ValueError):
    """Raised when a drivetrain profile is missing or physically invalid."""


# Require a YAML value to be a key/value mapping.
def _mapping(value: Any, field: str) -> dict[str, Any]:
    if not isinstance(value, dict):
        raise DrivetrainProfileError(f"{field} must be a mapping")
    return value


# Read and validate a required non-empty text value.
def _text(mapping: dict[str, Any], field: str) -> str:
    value = mapping.get(field)
    if not isinstance(value, str) or not value.strip():
        raise DrivetrainProfileError(f"{field} must be a non-empty string")
    return value.strip()


# Read and validate a required positive numeric value.
def _positive_number(mapping: dict[str, Any], field: str) -> float:
    value = mapping.get(field)
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise DrivetrainProfileError(f"{field} must be a number")
    result = float(value)
    if not math.isfinite(result) or result <= 0.0:
        raise DrivetrainProfileError(f"{field} must be finite and > 0")
    return result


# Read and validate a required boolean value.
def _boolean(mapping: dict[str, Any], field: str) -> bool:
    value = mapping.get(field)
    if not isinstance(value, bool):
        raise DrivetrainProfileError(f"{field} must be true or false")
    return value


@dataclass(frozen=True)
class DrivetrainProfile:
    """Profile metadata plus the shared parameters passed to consumer nodes."""

    source_path: Path
    profile_id: str
    display_name: str
    parameters: dict[str, Any]


def _core_suspension(group: dict[str, Any]) -> dict[str, Any]:
    """Translate the editable Core fields to the existing ROS node parameters."""
    counts = group.get("encoder_counts_per_revolution")
    zero = group.get("encoder_zero_count")
    if type(counts) is not int or not 0 < counts <= 2**31 - 1:
        raise DrivetrainProfileError("encoder_counts_per_revolution must be a positive integer")
    if type(zero) is not int or not 0 <= zero < counts:
        raise DrivetrainProfileError("encoder_zero_count must be an integer within one revolution")
    direction = -1 if _boolean(group, "encoder_inverted") else 1
    return {
        **{f"suspension_{name}": _positive_number(group, name) for name in (
            "linkage_l1_mm", "linkage_l2_mm", "linkage_l3_mm", "theta_at_beta_zero_deg",
            "pivot_spacing_mm", "axis_pitch_deg",
        )},
        "diff_bar_limit_rad": math.radians(_positive_number(group, "diff_bar_limit_deg")),
        "diff_bar_encoder_zero_count": zero,
        "diff_bar_encoder_counts_per_rad": direction * counts / math.tau,
    }


# Resolve either an explicit YAML path or an installed profile name.
def _resolve_profile_path(profile: str | Path) -> Path:
    candidate = Path(profile)
    if candidate.is_file():
        return candidate.resolve()
    if candidate.parent != Path(".") or candidate.suffix:
        raise DrivetrainProfileError(f"drivetrain profile not found: {profile}")

    # Keep explicit-path loading usable in offline tests that do not source ROS.
    from ament_index_python.packages import get_package_share_directory

    share = Path(get_package_share_directory("kanga_core_description"))
    installed = share / "config" / "drivetrains" / f"{candidate.name}.yaml"
    if not installed.is_file():
        raise DrivetrainProfileError(
            f"unknown drivetrain profile {candidate.name!r}: {installed} not found"
        )
    return installed


# Load, flatten, validate, and derive the shared drivetrain parameters.
def load_drivetrain_profile(profile: str | Path) -> DrivetrainProfile:
    """Load a profile id/path and return one shared parameter dictionary.

    Every value inside a top-level parameter group (for example `drivetrain` or
    `wheel_geometry`) is copied into `parameters`. Adding an ordinary parameter
    to the YAML therefore does not require modifying this loader.
    """
    if profile == DEFAULT_DRIVETRAIN_PROFILE:
        from .core_model import resolve_model

        profile = resolve_model()["drivetrain_profile"]
    path = _resolve_profile_path(profile)
    try:
        raw = yaml.safe_load(path.read_text(encoding="utf-8"))
    except (OSError, yaml.YAMLError) as exc:
        raise DrivetrainProfileError(f"cannot read drivetrain profile {path}: {exc}") from exc

    return parse_drivetrain_profile(raw, path)


def parse_drivetrain_profile(raw: Any, path: Path) -> DrivetrainProfile:
    """Validate an in-memory candidate before commissioning writes the file."""
    root = _mapping(raw, "profile")
    schema_version = root.get("schema_version")
    if isinstance(schema_version, bool) or schema_version != 1:
        raise DrivetrainProfileError(
            f"schema_version must be 1, got {schema_version!r}"
        )

    profile_id = _text(root, "profile_id")
    display_name = _text(root, "display_name")
    if profile_id != path.stem:
        raise DrivetrainProfileError(
            f"profile_id {profile_id!r} must match filename {path.stem!r}"
        )

    # Flatten all parameter groups into one dictionary. This is deliberately
    # generic: a new scalar parameter or a new group flows to launch consumers
    # without adding another dataclass field or per-node parameter list here.
    parameters: dict[str, Any] = {}
    metadata_keys = {"schema_version", "profile_id", "display_name"}
    for group_name, group_value in root.items():
        if group_name in metadata_keys:
            continue
        group = _mapping(group_value, group_name)
        if profile_id == "core" and group_name == "suspension":
            group = _core_suspension(group)
        for name, value in group.items():
            if name in parameters:
                raise DrivetrainProfileError(
                    f"parameter {name!r} is repeated in multiple groups"
                )
            parameters[name] = value

    # Validate only the inputs needed for the calculations below. Other shared
    # parameters pass through untouched and are validated by the node using them.
    ratio = _positive_number(parameters, "motor_revolutions_per_wheel_revolution")
    motor_limit_tps = _positive_number(parameters, "motor_velocity_limit_tps")
    motor_acceleration_limit_tps_s = _positive_number(
        parameters, "motor_acceleration_limit_tps_s"
    )
    _positive_number(parameters, "wheel_joint_effort_limit_nm")
    wheel_diameter = _positive_number(parameters, "wheel_diameter_m")
    wheel_width = _positive_number(parameters, "wheel_width_m")
    grouser_angle = _positive_number(parameters, "grouser_angle_deg")
    _positive_number(parameters, "suspension_linkage_l1_mm")
    _positive_number(parameters, "suspension_linkage_l2_mm")
    _positive_number(parameters, "suspension_linkage_l3_mm")
    _positive_number(parameters, "suspension_theta_at_beta_zero_deg")
    _boolean(parameters, "limited_holonomic")

    if profile_id == "core":
        normal = _positive_number(parameters, "normal_motor_velocity_limit_tps")
        if normal > motor_limit_tps:
            raise DrivetrainProfileError("normal_motor_velocity_limit_tps exceeds motor_velocity_limit_tps")
        if grouser_angle >= 90:
            raise DrivetrainProfileError("grouser_angle_deg must be below 90")
        for name in ("orientation_variance", "angular_velocity_variance", "linear_acceleration_variance"):
            _positive_number(parameters, name)
        # ROS distinguishes integer and double overrides, even for whole turns/s.
        for name, value in parameters.items():
            if type(value) is int and name != "diff_bar_encoder_zero_count":
                parameters[name] = float(value)

    if profile_id == "core":
        # A wider tyre grows outward from each fixed inner face.
        wheelbase = _positive_number(parameters, "wheelbase_m")
        track = _positive_number(parameters, "inner_wheel_gap_m") + wheel_width
        parameters["overall_wheel_envelope_length_m"] = wheelbase + wheel_diameter
        parameters["overall_wheel_envelope_width_m"] = track + wheel_width
    else:
        wheelbase = _positive_number(parameters, "overall_wheel_envelope_length_m") - wheel_diameter
        track = _positive_number(parameters, "overall_wheel_envelope_width_m") - wheel_width
        if wheelbase <= 0:
            raise DrivetrainProfileError("overall wheel envelope length must exceed wheel diameter")
        if track <= 0:
            raise DrivetrainProfileError("overall wheel envelope width must exceed wheel width")

    theta_rad = math.radians(grouser_angle)
    if abs(math.cos(theta_rad)) < 1e-9:
        raise DrivetrainProfileError("grouser_angle_deg must have non-zero cosine")

    # These values are derived once here rather than copied into the YAML.
    radius_override = parameters.get("effective_rolling_radius_m")
    if radius_override is not None:
        radius_override = _positive_number(parameters, "effective_rolling_radius_m")
    parameters["effective_wheel_radius_m"] = (
        radius_override if radius_override is not None else wheel_diameter / 2.0
    )
    parameters["half_length"] = wheelbase / 2.0
    parameters["half_width"] = track / 2.0
    parameters["max_wheel_joint_velocity_rad_s"] = (
        motor_limit_tps * 2.0 * math.pi / ratio
    )
    parameters["max_wheel_joint_acceleration_rad_s2"] = (
        motor_acceleration_limit_tps_s * 2.0 * math.pi / ratio
    )
    return DrivetrainProfile(
        source_path=path,
        profile_id=profile_id,
        display_name=display_name,
        parameters=parameters,
    )
