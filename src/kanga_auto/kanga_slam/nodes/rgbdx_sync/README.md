# rgbdx_sync

Configure one upstream `rtabmap_sync` instance to match the three RGB-D
views for mapping. Keep local odometry independent of this synchroniser.

## Interfaces

- Set `rgbd_cameras=3`. Remap `rgbd_image0`, `rgbd_image1` and
  `rgbd_image2` to the front, rear-left and rear-right RGB-D topics.
- Publish `/rgbd_images` (`rtabmap_msgs/msg/RGBDImages`) with separate
  images and calibration for each view.

Check matching RGB dimensions across views, matching depth dimensions,
compatible image types, depth units and capture skew. Suppress one view
to measure array loss. Front-only operation bypasses this node explicitly.
