"""Resolve the installed Core generation before starting any launch consumers."""

from pathlib import Path

import yaml

DEFAULT_CORE_MODEL = "core_2027"


def resolve_model(core_model="", drivetrain_profile=""):
    from ament_index_python.packages import get_package_share_directory

    directory = Path(get_package_share_directory("kanga_core_description")) / "config/models"
    if not core_model and not drivetrain_profile:
        core_model = DEFAULT_CORE_MODEL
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
