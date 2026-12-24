"""Resolve the installed Core generation before starting any launch consumers."""

from pathlib import Path

import yaml

DEFAULT_CORE_MODEL = "core_2027"


def resolve_model(core_model="", drivetrain_profile="", *, config_dir=None):
    """Use the same device selection for ROS launches and workspace commissioning."""
    if config_dir is None:
        # A symlink install sees a device file added after the workspace build.
        config_dir = Path(__file__).resolve().parents[1] / "config"
        if not (config_dir / "models").is_dir():
            from ament_index_python.packages import get_package_share_directory

            config_dir = Path(get_package_share_directory("kanga_core_description")) / "config"
    directory = config_dir / "models"
    if not core_model and not drivetrain_profile:
        override = config_dir / "core_model.local"
        core_model = override.read_text().strip() if override.is_file() else DEFAULT_CORE_MODEL
        if not core_model:
            raise ValueError(f"Empty Core model in {override}")
    for path in directory.glob("*.yaml"):
        if core_model and path.stem != core_model:
            continue
        model = yaml.safe_load(path.read_text())
        if not drivetrain_profile or drivetrain_profile == model["drivetrain_profile"]:
            return dict(model, core_model=path.stem)
    raise ValueError(f"Unsupported Core model/drivetrain: {core_model!r}, {drivetrain_profile!r}")


def select_launch_model(context):
    """Resolve the model once in physical bringup and forward concrete arguments."""
    from launch.actions import SetLaunchConfiguration

    values = context.launch_configurations
    model = resolve_model(values["core_model"], values["drivetrain_profile"])
    return [
        SetLaunchConfiguration("core_model", model["core_model"]),
        SetLaunchConfiguration("drivetrain_profile", model["drivetrain_profile"]),
        SetLaunchConfiguration("model_launch", f"view_{model['core_model']}.launch.py"),
        SetLaunchConfiguration("motor_limits", values["motor_limits"] or model["motor_limits"]),
    ]
