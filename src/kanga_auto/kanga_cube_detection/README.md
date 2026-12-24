# kanga_cube_detection

Detect RGBW cubes and locate them in the map.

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

## Boundary

Mission logic decides how to use observations. Cubes can move and should
stay outside the static SLAM landmark graph.
