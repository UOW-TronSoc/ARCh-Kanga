# kanga_obstacle_detection

Optionally extend or replace RTAB-Map’s built-in obstacle detection.

## When to use this package

Start with RTAB-Map's built-in ground and obstacle outputs. Check whether
a moved rock clears from the local costmap and whether fresh excavation
appears quickly enough for navigation. Extend the existing detector with
filtering or replace its segmentation only if trials show a gap.

## Candidate nodes

- `point_cloud_xyz` generates live per-camera clouds from masked depth and
  the matching camera calibration.
- `obstacles_detection` separates ground and obstacles on those clouds
  using RTAB-Map's existing utilities.

## Boundary

Only local obstacle perception is in scope. Global mapping stays in
`kanga_slam` and costmap integration stays in `kanga_nav2`.
