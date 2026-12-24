# kanga_slam

Build the global RGB-D map and correct accumulated local drift.

## Owns

- [rgbdx_sync](nodes/rgbdx_sync/README.md) matches the three camera views.
- [rtabmap](nodes/rtabmap/README.md) builds the pose graph, closes loops and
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
