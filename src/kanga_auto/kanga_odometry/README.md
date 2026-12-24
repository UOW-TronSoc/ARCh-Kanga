# kanga_odometry

Estimate continuous motion relative to the rover's starting pose.

## Owns

- [rgbd_sync](#rgbd_sync) pairs images and calibration per view.
- [rgbd_odometry](#rgbd_odometry) estimates motion per view.
- [twist_validator](#twist_validator) checks each measurement
  and reports tracking health.
- [ekf_node](#ekf_node) fuses valid velocities and optional IMU
  measurements into one local estimate.

## Boundary

Kanga owns validation and configuration. RTAB-Map and `robot_localization`
supply the estimators. Local tracking must work with SLAM and detection
disabled. Global corrections belong to `kanga_slam`.

This package documents planned nodes only.

## rgbd_sync

Configure one upstream `rtabmap_sync` instance per camera. Match image
timestamps within that view and share the result between odometry and SLAM.

- Input is RGB, masked registered depth and matching colour camera info.
  Depth must already be aligned to colour.
- Publish `rtabmap_msgs/msg/RGBDImage` on each camera's relative `rgbd`
  topic. Remap the odometry and mapping subscribers to that same topic.

Check driver QoS, timestamp offsets and dropped pairs before choosing exact
or approximate synchronisation.

## rgbd_odometry

Configure one upstream `rtabmap_odom` instance per view. Estimate rover
motion independently so a camera can lose tracking or restart in isolation.

- Remap `rgbd_image` to the view's `rgbd` topic. Set `subscribe_rgbd=true`,
  `rgbd_cameras=1`, `frame_id=base_link` and `publish_tf=false`.
- Publish `odom` (`nav_msgs/msg/Odometry`) and `odom_info`
  (`rtabmap_msgs/msg/OdomInfo`) in the camera namespace.

Check the native twist at the base origin during a spot turn. Verify axes,
scale, covariance and the first samples after a tracking reset.

## twist_validator

Planned Kanga node. Validate each camera's native velocity independently
before it reaches the EKF.

- Match each view's `odom` and `odom_info` by measurement stamp. Reject
  lost tracking, stale or malformed samples, invalid covariance and
  implausible motion. Preserve valid stationary measurements.
- Publish accepted `geometry_msgs/msg/TwistWithCovarianceStamped` samples
  on that view's `twist` topic in `base_link` at the original timestamp.
- Report last valid update age, rejection reasons and contributing cameras.
  Detect silent publishers as well as explicit tracking loss.

Verify the velocity reference point before applying any frame correction.
Transform covariance consistently if conversion is required. Forward each
accepted sample without averaging across cameras or integrating poses.

## ekf_node

Configure one upstream `robot_localization` extended Kalman filter to
integrate local motion for both tasks.

- Use `twist0`, `twist1` and `twist2` for front, rear-left and rear-right
  validated velocities respectively. Tune measurement uncertainty on
  recorded routes. Exclude accumulated camera poses.
- Optionally fuse verified tilt and angular rates from `/core/imu/data`.
  Check timing and axes first. Exclude absolute yaw, linear acceleration
  and duplicate inertial inputs from the initial configuration.
- Publish `/odometry/filtered` (`nav_msgs/msg/Odometry`) and the sole
  `odom -> base_link` transform with `world_frame=odom`.

Verify continuity through camera restarts. Monitor visual update age
separately from the filter publication rate.
