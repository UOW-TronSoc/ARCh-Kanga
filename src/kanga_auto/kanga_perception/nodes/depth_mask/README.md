# depth_mask

Planned Kanga node, one instance per camera. Remove fixed rover parts from
registered depth before visual odometry, mapping and object detection.

## Interfaces

- Input is a registered depth image (`sensor_msgs/msg/Image`) and a mask
  matched to the camera, resolution and crop.
- Output is the same image with rover pixels invalidated. Preserve the
  timestamp, optical frame, encoding and calibration. Leave RGB unchanged.

Check invalid values against the consumer's depth convention. Inspect tracked
features on the rover and verify that nearby terrain remains visible.
