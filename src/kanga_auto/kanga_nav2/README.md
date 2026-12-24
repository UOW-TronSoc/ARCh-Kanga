# kanga_nav2

Reserve Nav2 integration for autonomous navigation after localisation trials.

## Owns

- Future planner, controller, costmap and launch configuration
- Response to tracking loss through the existing autonomy command path
- Testing obstacle marking and clearing against fresh depth observations

## Boundary

Consume local odometry, global transforms and live sensor observations.
The reconstructed SLAM cloud can contain old obstacles. Verify that an
obstacle clears after removal before relying on local perception for motion.

Nav2 remains an external dependency. No navigation nodes are selected or
implemented in this framework.
