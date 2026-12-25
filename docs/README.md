# Kanga documentation

Start with the [simulation quick start](../README.md#run-kanga-in-simulation)
to build the workspace and launch Core without rover hardware.

## Set up a workstation or rover

| Task | Guide |
| --- | --- |
| Configure Docker, GPU access and build options | [Development environment](install/docker.md) |
| Identify USB adapters and configure SocketCAN | [CAN setup](install/can.md) |
| Review the Jetson setup history | [Jetson rebuild log](install/jetson_rebuild_log.md) |
| Start the live operator station or a frontend demo | [NEXUS](../nexus/README.md) |
| Install the legacy web station and systemd services | [Basestation](install/basestation.md) |
| Understand launch profiles and process ownership | [Launch manager](launch-manager/README.md) |
| Browse ROS, HTTP and Docker logs in the legacy basestation | [Logging](logging/README.md) |

## Develop and test

- [Architecture](architecture/README.md) and [package map](../src/README.md) explain where code belongs.
- [Core description](../src/kanga_core/kanga_core_description/README.md) covers model selection, drivetrain profiles and RViz.
- [Core bringup](../src/kanga_core/kanga_core_bringup/README.md) describes the physical rover stack.
- [Gazebo simulation](../src/kanga_core/kanga_core_simulation/README.md) covers worlds, headless runs and contract tests.
- [Suspension geometry](../src/kanga_core/kanga_core_microcontroller/README.md#2027-rssr-geometry) explains how encoder readings map to shoulder angles.
- [Rover session checklist](testing/rover_session_checklist.md) records checks for the Core ROS naming migration.

## Plans and history

- [Core readiness plan](architecture/core_readiness_plan.md)
- [SLAM review and autonomy proposal](architecture/agh_slam_review_and_kanga_plan.md)
- [2026 migration record](migration/README.md), [Core drive](migration/core_drive.md) and [basestation](migration/basestation.md)
