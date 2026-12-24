# kanga_perception

Prepare registered depth for localisation and locate task objects.

## Owns

- [depth_mask](nodes/depth_mask/README.md) removes visible rover geometry
  from each camera's aligned depth.
- [cube_detector](nodes/cube_detector/README.md) produces stamped RGBW cube
  observations from standard ROS camera topics.
- [placard_detector](nodes/placard_detector/README.md) reserves the previous
  placard detection scope for later work.

## Boundary

Camera drivers and registration belong to `kanga_cameras`. Detection branches
before RGB-D packaging. Task decisions and persistent object storage belong
downstream. EA landmark constraints belong to SLAM.

This package documents planned nodes only.
