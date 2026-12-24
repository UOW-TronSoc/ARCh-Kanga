# Kanga autonomy

Shared localisation and mapping for Site Preparation and Excavation and
Autonomy (EA) on ROS 2 Humble and the Jetson Orin Nano 8 GB.

This structure folder groups ROS packages. The packages currently install
documentation only. Each package README describes its planned nodes,
interfaces and upstream configuration.

## Packages

| Package | Responsibility |
| --- | --- |
| [kanga_auto_bringup](kanga_auto_bringup/README.md) | Compose autonomous subsystems and select task profiles. |
| [kanga_auto_sensors](kanga_auto_sensors/README.md) | Mask rover depth and synchronise RGB-D observations per camera. |
| [kanga_odometry](kanga_odometry/README.md) | Validate visual velocities and maintain continuous local pose. |
| [kanga_slam](kanga_slam/README.md) | Combine views, close loops and correct the global map. |
| [kanga_cube_detection](kanga_cube_detection/README.md) | Detect RGBW cubes and locate them in the map. |
| [kanga_obstacle_detection](kanga_obstacle_detection/README.md) | Optionally extend or replace RTAB-Map’s built-in obstacle detection. |
| [kanga_nav2](kanga_nav2/README.md) | Configure navigation, controllers and local costmaps. |
| [kanga_mission](kanga_mission/README.md) | Coordinate autonomous excavation and task execution. |
| [kanga_auto_simulation](kanga_auto_simulation/README.md) | Provide repeatable simulation scenarios for autonomy trials. |

[kanga_auto_utils](kanga_auto_utils/README.md) is a reserved structure
folder for shared utilities.

## Data flow

Use one forward ZED 2i and two rear-quarter D455s. Repeat the first two
paths independently in each camera namespace.

```text
RGB + masked aligned depth + CameraInfo
  ├── cube_detector ──────────────────────────► /cubes/detections
  └── rgbd_sync ──► <view>/rgbd
                      ├── rgbd_odometry ──► twist_validator ──► ekf_node
                      └── rgbdx_sync (three views) ──► /rgbd_images

/rgbd_images + /odometry/filtered + TF ──► rtabmap ──► cloud_map, mapPath
```

| View | RGB-D topic | Validated velocity | EKF input | Mapping input |
| --- | --- | --- | --- | --- |
| Front | `/front/rgbd` | `/front/twist` | `twist0` | `rgbd_image0` |
| Rear left | `/rear_left/rgbd` | `/rear_left/twist` | `twist1` | `rgbd_image1` |
| Rear right | `/rear_right/rgbd` | `/rear_right/twist` | `twist2` | `rgbd_image2` |

## Integration boundaries

- `kanga_cameras` owns driver configuration and depth registration.
  The rover description owns measured camera mounts. Assign each optical
  transform to either the driver or the URDF.
- `kanga_bringup` composes the rover. Pass `use_body_pose_tf:=false` to
  core bringup when the EKF owns `odom -> base_link`. Disable competing
  driver pose transforms. RTAB-Map SLAM alone owns `map -> odom`.
- Camera loss can stall the shared mapping array. Other cameras must
  continue contributing local motion and independent cube observations.
  If all visual updates stop, report tracking loss to autonomy even if
  the EKF continues predicting.
- The baseline uses no LiDAR, wheel odometry, GPS or magnetic heading.

## Validation order

1. Check calibration and record each camera on the same stationary,
   straight, spot-turn and return route. Include occlusion and restart.
2. Compare accepted twists and filtered pose through individual and total
   tracking loss. Repeat under operator video load on the Nano.
3. Verify front-only mapping and loop closure, then add both rear views.
   Test a missing view and deliberate return to front-only mapping.
4. Test outdoor scene changes and indoor landmarks separately.

Trial rates are 15 Hz per camera, 30 Hz for the EKF and 2 Hz for SLAM.
Measure drift, recovery time, latency and resource use before setting limits.
