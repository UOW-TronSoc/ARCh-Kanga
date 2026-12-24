# ekf_node

Configure one upstream `robot_localization` extended Kalman filter to
integrate local motion for both tasks.

## Interfaces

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
