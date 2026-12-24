# kanga_perception

Prepare registered depth for localisation and locate task objects.

## Owns

- [depth_mask](#depth_mask) removes visible rover geometry
  from each camera's aligned depth.
- [cube_detector](#cube_detector) produces stamped RGBW cube
  observations from standard ROS camera topics.
- [placard_detector](#placard_detector) reserves the previous
  placard detection scope for later work.

## Boundary

Camera drivers and registration belong to `kanga_cameras`. Detection branches
before RGB-D packaging. Task decisions and persistent object storage belong
downstream. EA landmark constraints belong to SLAM.

This package documents planned nodes only.

## depth_mask

Planned Kanga node, one instance per camera. Remove fixed rover parts from
registered depth before visual odometry, mapping and object detection.

- Input is a registered depth image (`sensor_msgs/msg/Image`) and a mask
  matched to the camera, resolution and crop.
- Output is the same image with rover pixels invalidated. Preserve the
  timestamp, optical frame, encoding and calibration. Leave RGB unchanged.

Check invalid values against the consumer's depth convention. Inspect tracked
features on the rover and verify that nearby terrain remains visible.

## cube_detector

Planned Kanga integration for RGBW cube detection. Match observations
independently per camera so a missing view cannot block the others.

- Consume RGB and masked registered depth (`sensor_msgs/msg/Image`) with
  matching `sensor_msgs/msg/CameraInfo` before `rgbd_sync`.
- Look up the transform from the optical frame to `map` at capture time.
  Skip map publication when the transform is unavailable.
- Proposed output is `/cubes/detections` (`vision_msgs/msg/Detection3DArray`).

Retain camera identity, capture time and the original observation if cubes
must be relocated after graph corrections. Detector selection remains open.

## placard_detector

Reserved for future placard detection and classification. This preserves
the previous placard package's scope outside the initial mapping pipeline.

Use camera images to report placard observations and confidence to task
logic. The detector and message contract remain open. EA ArUco detection
runs inside RTAB-Map independently.
