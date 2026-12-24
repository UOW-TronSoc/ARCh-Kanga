# kanga_odometry

Estimate continuous motion relative to the rover's starting pose.

## Owns

- [rgbd_sync](nodes/rgbd_sync/README.md) pairs images and calibration per view.
- [rgbd_odometry](nodes/rgbd_odometry/README.md) estimates motion per view.
- [twist_validator](nodes/twist_validator/README.md) checks each measurement
  and reports tracking health.
- [ekf_node](nodes/ekf_node/README.md) fuses valid velocities and optional IMU
  measurements into one local estimate.

## Boundary

Kanga owns validation and configuration. RTAB-Map and `robot_localization`
supply the estimators. Local tracking must work with SLAM and detection
disabled. Global corrections belong to `kanga_slam`.

This package documents planned nodes only.
