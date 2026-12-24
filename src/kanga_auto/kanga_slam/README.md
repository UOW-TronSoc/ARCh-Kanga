# kanga_slam

Build the global RGB-D map and correct accumulated local drift.

## Owns

- [rgbdx_sync](#rgbdx_sync) matches the three camera views.
- [rtabmap](#rtabmap) builds the pose graph, closes loops and
  publishes the global correction.

## Task profiles

- **Site Preparation** keeps markers off. After moving rocks or placing
  tiles, compare fixed references to distinguish stale geometry from drift.
- **Excavation and Autonomy** starts with visual SLAM. Enable native ArUco
  detection once the build, dictionary, fixed IDs and marker sizes are
  verified. Use priors only with surveyed poses in a known arena frame.

## Boundary

Kanga owns configuration and session handling. RTAB-Map remains external.
Local odometry continues through graph corrections. Keep cube observations
outside the graph and leave live obstacle handling to navigation.

This package documents planned nodes only.

## rgbdx_sync

Configure one upstream `rtabmap_sync` instance to match the three RGB-D
views for mapping. Keep local odometry independent of this synchroniser.

- Set `rgbd_cameras=3`. Remap `rgbd_image0`, `rgbd_image1` and
  `rgbd_image2` to the front, rear-left and rear-right RGB-D topics.
- Publish `/rgbd_images` (`rtabmap_msgs/msg/RGBDImages`) with separate
  images and calibration for each view.

Check matching RGB dimensions across views, matching depth dimensions,
compatible image types, depth units and capture skew. Suppress one view
to measure array loss. Front-only operation bypasses this node explicitly.

## rtabmap

Configure one upstream `rtabmap_slam` instance for RGB-D mapping, visual
loop closure and optional indoor landmark constraints.

- Use `subscribe_rgbd=true`. Start with `rgbd_cameras=1` and remap
  `rgbd_image` to `/front/rgbd`. For the three-view array set
  `rgbd_cameras=0` and subscribe to `/rgbd_images`.
- Remap `odom` to `/odometry/filtered`. Set `subscribe_odom=true`, leave
  `odom_frame_id` empty and check TF at image capture. Keep
  `subscribe_odom_info=false` because no single view represents the EKF.
- Publish `map -> odom`, the assembled cloud (`cloud_map`) and optimised
  trajectory (`mapPath`). Leave `odom -> base_link` to the EKF.

Verify multi-camera registration support on the installed build, including
OpenGV for multi-camera PnP. Test a visual revisit with markers disabled
before adding EA landmarks. Confirm that global corrections leave local
motion continuous.
