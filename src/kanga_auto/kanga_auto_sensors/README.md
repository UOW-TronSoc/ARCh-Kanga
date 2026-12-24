# kanga_auto_sensors

Mask rover depth and synchronise RGB-D observations per camera.

## Boundary

`kanga_cameras` owns drivers and depth registration. Check image dimensions,
depth units, encoding and calibration across views before multi-camera SLAM.
Expose standard image topics to cube detection before packaging RGB-D.

## depth_mask

Planned Kanga node, one instance per camera. Remove fixed rover parts from
registered depth before visual odometry, mapping and object detection.

- Input is a registered depth image (`sensor_msgs/msg/Image`) and a mask
  matched to the camera, resolution and crop.
- Output is the same image with rover pixels invalidated. Preserve the
  timestamp, optical frame, encoding and calibration. Leave RGB unchanged.

Check invalid values against the consumer's depth convention. Inspect tracked
features on the rover and verify that nearby terrain remains visible.

## rgbd_sync

Configure one upstream `rtabmap_sync` instance per camera. Match image
timestamps within that view and share the result between odometry and SLAM.

- Input is RGB, masked registered depth and matching colour camera info.
  Depth must already be aligned to colour.
- Publish `rtabmap_msgs/msg/RGBDImage` on each camera's relative `rgbd`
  topic. Remap the odometry and mapping subscribers to that same topic.

Check driver QoS, timestamp offsets and dropped pairs before choosing exact
or approximate synchronisation.
