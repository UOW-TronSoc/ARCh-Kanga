# rgbd_sync

Configure one upstream `rtabmap_sync` instance per camera. Match image
timestamps within that view and share the result between odometry and SLAM.

## Interfaces

- Input is RGB, masked registered depth and matching colour camera info.
  Depth must already be aligned to colour.
- Publish `rtabmap_msgs/msg/RGBDImage` on each camera's relative `rgbd`
  topic. Remap the odometry and mapping subscribers to that same topic.

Check driver QoS, timestamp offsets and dropped pairs before choosing exact
or approximate synchronisation.
