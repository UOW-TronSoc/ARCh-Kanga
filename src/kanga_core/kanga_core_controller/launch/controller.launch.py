"""Start the wheel_command_mapper node with config/controller.yaml.

Beginner flow:
  1. Launch motors first:
       ros2 launch kanga_core_drive drive.launch.py
  2. Launch this file:
       ros2 launch kanga_core_controller controller.launch.py
  3. Enter CLOSED_LOOP (/core/drive_manager/set_closed_loop), then publish /core/cmd_vel.

This launch file only starts the mapper. It does not bring up CAN, ODrives,
or closed-loop mode.
"""

import os

from ament_index_python.packages import get_package_share_directory
from launch import LaunchDescription
from launch.actions import DeclareLaunchArgument, GroupAction, LogInfo, OpaqueFunction
from launch.substitutions import LaunchConfiguration
from launch_ros.actions import Node, PushRosNamespace

from kanga_core_description.drivetrain_profile import (
    DEFAULT_DRIVETRAIN_PROFILE,
)
from kanga_core_description.motor_limits import (
    DEFAULT_MOTOR_LIMITS,
    load_effective_drivetrain_configuration,
)


# Load the selected physical profile and operating limits, then create the node.
def _launch_setup(context):
    profile_ref = LaunchConfiguration("drivetrain_profile").perform(context)
    motor_limits_ref = LaunchConfiguration("motor_limits").perform(context)
    use_sim_time = LaunchConfiguration("use_sim_time")
    drivetrain = load_effective_drivetrain_configuration(
        profile_ref,
        motor_limits_ref,
    )

    # Installed copy of config/controller.yaml (share/kanga_core_controller/…).
    params = os.path.join(
        get_package_share_directory("kanga_core_controller"),
        "config",
        "controller.yaml",
    )

    wheel_command_mapper = Node(
        package="kanga_core_controller",
        executable="wheel_command_mapper",
        name="wheel_command_mapper",
        # Every physical consumer receives the same effective parameter
        # dictionary. The node declares and reads only the values it uses.
        parameters=[params, drivetrain.parameters, {
            "use_sim_time": use_sim_time,
            "normal_motor_velocity_limit_tps": drivetrain.motor_limits.normal_motor_velocity_limit_tps,
        }],
        output="screen",
    )

    return [
        LogInfo(
            msg=(
                f"Controller using {drivetrain.profile.profile_id} "
                f"({drivetrain.profile.display_name}); motor limits "
                f"{drivetrain.motor_limits.motor_velocity_limit_tps:g} TPS / "
                f"{drivetrain.motor_limits.motor_acceleration_limit_tps_s:g} TPS/s"
            )
        ),
        GroupAction(
            [
                PushRosNamespace("core"),
                wheel_command_mapper,
            ]
        ),
    ]


# Declare physical/operating config arguments and defer loading until launch.
def generate_launch_description():

    return LaunchDescription(
        [
            DeclareLaunchArgument(
                "drivetrain_profile",
                default_value=DEFAULT_DRIVETRAIN_PROFILE,
                description="Drivetrain profile id from kanga_core_description",
            ),
            DeclareLaunchArgument(
                "motor_limits",
                default_value=DEFAULT_MOTOR_LIMITS,
                description="Validated operating-limit config id or YAML path",
            ),
            DeclareLaunchArgument(
                "use_sim_time",
                default_value="false",
                description="Use the ROS simulation clock",
            ),
            OpaqueFunction(function=_launch_setup),
        ]
    )
