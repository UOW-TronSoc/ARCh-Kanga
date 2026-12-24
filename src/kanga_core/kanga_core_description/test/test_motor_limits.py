import math
from pathlib import Path

import pytest

from kanga_core_description.drivetrain_profile import load_drivetrain_profile
from kanga_core_description.motor_limits import (
    MotorLimitsError,
    load_effective_drivetrain_configuration,
    load_motor_limits,
)


PACKAGE = Path(__file__).resolve().parents[1]
PROFILE = PACKAGE / "config" / "drivetrains" / "drivetrain_2025.yaml"
ACTIVE_LIMITS = PACKAGE / "config" / "motor_limits" / "core.yaml"


def _write_limits(tmp_path: Path, velocity: str, acceleration: str) -> Path:
    """Write one small limit file for validation tests."""
    path = tmp_path / "limits.yaml"
    path.write_text(
        "motor_velocity_limit_tps: "
        f"{velocity}\n"
        "motor_acceleration_limit_tps_s: "
        f"{acceleration}\n",
        encoding="utf-8",
    )
    return path


def test_active_limits_match_the_initial_profile_caps():
    profile = load_drivetrain_profile(PROFILE)
    limits = load_motor_limits(ACTIVE_LIMITS, profile)

    assert limits.motor_velocity_limit_tps == pytest.approx(22.0)
    assert limits.motor_acceleration_limit_tps_s == pytest.approx(80.0)
    assert limits.hard_motor_velocity_limit_tps == pytest.approx(22.0)
    assert limits.hard_motor_acceleration_limit_tps_s == pytest.approx(80.0)


def test_lower_limits_replace_runtime_and_derived_values(tmp_path):
    limits_path = _write_limits(tmp_path, velocity="11.0", acceleration="40.0")
    effective = load_effective_drivetrain_configuration(PROFILE, limits_path)

    assert effective.parameters["motor_velocity_limit_tps"] == pytest.approx(11.0)
    assert effective.parameters["motor_acceleration_limit_tps_s"] == pytest.approx(40.0)
    assert effective.parameters["max_wheel_joint_velocity_rad_s"] == pytest.approx(
        11.0 * 2.0 * math.pi / 50.0
    )
    assert effective.parameters[
        "max_wheel_joint_acceleration_rad_s2"
    ] == pytest.approx(40.0 * 2.0 * math.pi / 50.0)

    # Applying soft limits must never mutate the hard profile dictionary.
    assert effective.profile.parameters["motor_velocity_limit_tps"] == pytest.approx(22.0)
    assert effective.profile.parameters[
        "motor_acceleration_limit_tps_s"
    ] == pytest.approx(80.0)


@pytest.mark.parametrize(
    ("velocity", "acceleration", "message"),
    [
        ("22.1", "80.0", "exceeds the drivetrain_2025 hard limit of 22"),
        ("22.0", "80.1", "exceeds the drivetrain_2025 hard limit of 80"),
        ("0", "80.0", "must be finite and > 0"),
        (".nan", "80.0", "must be finite and > 0"),
    ],
)
def test_invalid_or_above_profile_limits_are_rejected(
    tmp_path,
    velocity,
    acceleration,
    message,
):
    profile = load_drivetrain_profile(PROFILE)
    limits_path = _write_limits(tmp_path, velocity, acceleration)

    with pytest.raises(MotorLimitsError, match=message):
        load_motor_limits(limits_path, profile)


def test_unknown_fields_are_rejected_as_likely_typos(tmp_path):
    profile = load_drivetrain_profile(PROFILE)
    limits_path = _write_limits(tmp_path, velocity="10.0", acceleration="20.0")
    limits_path.write_text(
        limits_path.read_text(encoding="utf-8") + "motor_velcity_limit_tps: 5\n",
        encoding="utf-8",
    )

    with pytest.raises(MotorLimitsError, match="unknown motor-limit field"):
        load_motor_limits(limits_path, profile)


def test_2027_operating_limits_and_legacy_ceiling(tmp_path):
    profile = PROFILE.with_name("drivetrain_2027.yaml")
    limits = ACTIVE_LIMITS.with_name("core_2027.yaml")
    effective = load_effective_drivetrain_configuration(profile, limits)
    assert effective.parameters["half_length"] == pytest.approx(0.3185)
    assert effective.parameters["half_width"] == pytest.approx(0.2581)
    assert effective.parameters["max_wheel_joint_velocity_rad_s"] == pytest.approx(8.79645943)
    assert effective.motor_limits.hard_motor_velocity_limit_tps == 70
    with pytest.raises(MotorLimitsError, match="exceeds"):
        load_effective_drivetrain_configuration(PROFILE, limits)
    with pytest.raises(MotorLimitsError, match="exceeds"):
        load_motor_limits(_write_limits(tmp_path, "70.1", "80"), effective.profile)


def test_normal_speed_does_not_lower_overdrive_ceiling(tmp_path):
    limits = _write_limits(tmp_path, "50", "80")
    profile = PROFILE.with_name("drivetrain_2027.yaml")
    limits.write_text(limits.read_text() + "normal_motor_velocity_limit_tps: 25\n")
    config = load_effective_drivetrain_configuration(profile, limits)
    assert config.motor_limits.normal_motor_velocity_limit_tps == 25
    assert "normal_motor_velocity_limit_tps" not in config.parameters
    assert config.parameters["max_wheel_joint_velocity_rad_s"] == pytest.approx(math.tau)
    limits.write_text(limits.read_text().replace("25", "51"))
    with pytest.raises(MotorLimitsError, match="exceeds"):
        load_effective_drivetrain_configuration(profile, limits)
