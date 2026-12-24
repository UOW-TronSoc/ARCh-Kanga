# kanga_auto_bringup

Compose autonomous subsystems and select task profiles.

## Owns

- Launch local odometry independently for calibration and recovery tests.
- Select front-only or multi-camera SLAM and the Site Preparation or
  Excavation and Autonomy profile.
- Enable cube detection, navigation and mission execution independently.

## Boundary

Whole-rover composition stays in `kanga_bringup`. Each subsystem owns its
node parameters. Mission sequencing belongs to `kanga_mission`.
