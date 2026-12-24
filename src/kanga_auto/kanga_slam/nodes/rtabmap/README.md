# rtabmap

Configure one upstream `rtabmap_slam` instance for RGB-D mapping, visual
loop closure and optional indoor landmark constraints.

## Interfaces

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
