# rgbd_odometry

Configure one upstream `rtabmap_odom` instance per view. Estimate rover
motion independently so a camera can lose tracking or restart in isolation.

## Interfaces

- Remap `rgbd_image` to the view's `rgbd` topic. Set `subscribe_rgbd=true`,
  `rgbd_cameras=1`, `frame_id=base_link` and `publish_tf=false`.
- Publish `odom` (`nav_msgs/msg/Odometry`) and `odom_info`
  (`rtabmap_msgs/msg/OdomInfo`) in the camera namespace.

Check the native twist at the base origin during a spot turn. Verify axes,
scale, covariance and the first samples after a tracking reset.
