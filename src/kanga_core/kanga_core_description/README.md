# kanga_core_description

Canonical robot description for the Kanga rover base.

## Owns

- Chassis, wheels, suspension, and fixed core geometry
- Versioned drivetrain hardware profiles shared by controller, drive, bringup,
  description, and motor commissioning
- Core rover links, joints, meshes, collision geometry, and frame names
- Description fragments required to attach supported payloads

## Boundary

Payload geometry belongs to each payload description package. The top-level
`kanga_description` package composes the core and selected payload into a full
robot model.

## Core models

Core launch, Gazebo, the launch agent and Commissioning use `core_2027` by
default. For the older rover, run this once from that device's workspace root
before building or starting services.

```bash
echo core_2026 > src/kanga_core/kanga_core_description/config/core_model.local
```

Git ignores this file. Its single line is a model name from `config/models/`.
On a symlink install, restart Core and NEXUS after a change. For a copied
install, rebuild the description package first. Run
`ros2 run kanga_core_description inspect_drivetrain` to check the selection.
An explicit launch argument applies to that launch only. Commissioning always
edits the configuration for the device default.

### `core_2027` (default)

The model files under `config/models/` pair each Core with its drivetrain,
operating limits, description, RViz layout and simulation Xacro. Core bringup
and simulation accept `core_model:=core_2026` for the previous generation.
Selecting `drivetrain_profile:=drivetrain_2025` alone also selects that model.
Conflicting model and profile arguments fail at launch.

The 2027 visuals use the validated Kanga visualiser's optimised GLBs.
Install Git LFS and run `git lfs pull` before building a fresh checkout.
Fortress uses STL copies of the same visual triangles. Each 2027 wheel uses
the same smooth barrel collision mesh with a 125 mm outer radius and a
160 mm width. The angled grousers are visual only. Other links use primitive
collisions.
The 115 mm effective rolling radius belongs to the controller. The measured
CAD axle spacing is 622.851 mm. The controller retains the nominal 617 mm
wheelbase from the 867 mm envelope minus the 250 mm outside diameter.

```bash
ros2 run kanga_core_description inspect_drivetrain
ros2 run kanga_core_description inspect_drivetrain --core-model core_2026
ros2 launch kanga_core_description view_core_2027.launch.py
ros2 launch kanga_core_description view_core_2027.launch.py use_gui:=false use_rviz:=false
ros2 launch kanga_core_description rviz_core_2027.launch.py
```

The standalone viewer uses `base_link` so the model is visible without an IMU.
The remote layout and simulation use `body_origin`. The inspection command
reports single-axis command saturation thresholds using the grouser angle.
Ground speed depends on wheel contact and slip.

### `core_2026`

[`urdf/core_2026.urdf.xacro`](urdf/core_2026.urdf.xacro) is the standalone
description of the rover core used for the 2026 competition cycle. Its reusable
macro is in
[`urdf/core_2026_macro.urdf.xacro`](urdf/core_2026_macro.urdf.xacro).

`core_2026` is paired with `drivetrain_2025`, matching the drivetrain fitted to
the physical rover. The xacro defaults to that profile and rejects a different
profile so future composition cannot silently combine incompatible hardware.

Expand the model directly with:

```bash
xacro src/kanga_core/kanga_core_description/urdf/core_2026.urdf.xacro
```

### Visualise `core_2026`

Build the development image and package, then launch the model from the Docker
environment with host X11 access:

```bash
docker compose \
  -f docker/compose.dev.yaml \
  -f docker/compose.gui.yaml \
  run --rm --build kanga-dev bash -lc \
  'source /opt/ros/humble/setup.bash && \
   colcon build --symlink-install --packages-select kanga_core_description && \
   source install/setup.bash && \
   ros2 launch kanga_core_description view_core_2026.launch.py'
```

The launch starts `robot_state_publisher`, the joint-state slider GUI, and RViz.
RViz permanently uses `body_origin` as its fixed frame and displays the visual
meshes once a `body_origin -> base_link` transform is available. The preliminary
ESP32 body-pose adapter can provide that transform during development. Enable
the disabled TF display when frame debugging is useful.

On hosts where `XAUTHORITY` is not set, provide the Xauthority file explicitly:

```bash
KANGA_XAUTHORITY=/path/to/Xauthority docker compose \
  -f docker/compose.dev.yaml -f docker/compose.gui.yaml \
  run --rm kanga-dev bash
```

For a non-graphical smoke test, launch only the state publishers:

```bash
ros2 launch kanga_core_description view_core_2026.launch.py \
  use_gui:=false use_rviz:=false
```

The headless publisher listens for `/core/wheel_joint_states` and
`/core/suspension_joint_states` by default. Either source may be absent during a
standalone test; its movable joints remain at their neutral positions. It
samples the latest subsystem states into `/joint_states` at 50 Hz, and
`robot_state_publisher` publishes dynamic TF at up to 50 Hz. Subsystem control
and estimation must consume their owning feedback topics directly rather than
the visualization-only merged topic.

### Native and networked RViz

The RViz model display subscribes to the transient-local
`/robot_description` topic and the standard `/tf` and `/tf_static` topics. It
does not depend on a Docker-local parameter, so the publishers and RViz may run
on separate ROS 2 machines.

On the machine publishing the model:

```bash
source /opt/ros/humble/setup.bash
source install/setup.bash
ros2 launch kanga_core_description view_core_2026.launch.py \
  use_gui:=false use_rviz:=false
```

On the machine running RViz, clone and build this package so the
`package://kanga_core_description/...` mesh paths resolve locally, then run:

```bash
source /opt/ros/humble/setup.bash
colcon build --symlink-install --packages-select kanga_core_description
source install/setup.bash
ros2 launch kanga_core_description rviz_core_2026.launch.py
```

Both machines must use the same non-conflicting `ROS_DOMAIN_ID`. Leave
`ROS_LOCALHOST_ONLY` unset (or set it to `0`) and use the stock ROS Humble Fast
DDS middleware unless the entire ROS graph is deliberately configured for a
different implementation. ROS 2 discovery also requires multicast and DDS UDP
traffic to be permitted between the machines.

To open the RViz file directly without a launch file:

```bash
rviz2 -d "$(ros2 pkg prefix --share kanga_core_description)/rviz/core_2026.rviz"
```

The model keeps the canonical unprefixed frames and joint names by default,
including `base_link`, `wheel_fl_joint`, `wheel_bl_joint`, `wheel_br_joint`,
and `wheel_fr_joint`. An optional `prefix` xacro argument is available when a
composed model needs unique names.

All four wheel joints are continuous and have no lower or upper position
bounds. The left/right suspension joints have symmetrical ±30° ranges and the
differential-bar joint has a symmetrical ±70° range. Measured diff-bar state is
mapped to the suspension joints by `kanga_core_microcontroller`; the description
only owns the link/joint geometry and limits.

In simulation those same three joints have finite effort and velocity limits,
and Gazebo publishes their actual dynamic state. The limits are intentionally
parameterized so the simulation wrapper can tune constraint torque and bearing
damping without changing rover control behaviour.

The detailed STL files are visual geometry only. Collision geometry is kept
deliberately lightweight for simulation: main-chassis and rear LED/e-stop
boxes, an antenna cylinder, a differential-bar box, one cylinder per wheel,
and separate cylinders for the two linkage arms, their pivot barrel, and two
drivetrain housings on each suspension side.

Only the detailed core model was migrated. The old `kanga_core_simple` variant
is intentionally excluded.

## Drivetrain profiles

[`config/drivetrains/core.yaml`](config/drivetrains/core.yaml)
is the editable Core 2027 configuration. It includes

- wheel diameter and width
- fixed wheelbase and gap between inner tyre faces
- grouser angle and limited-holonomic hardware capability
- motor revolutions per wheel revolution
- normal and maximum motor speed and the acceleration ramp in turns/s and turns/s²
- a deliberately high wheel-joint effort ceiling for simulation (not a
  measured drivetrain torque limit)
- suspension linkage L1/L2/L3 dimensions and physical theta at beta = 0

The profile loader derives wheel radius, wheel-centre half-length/half-width,
and maximum wheel-joint velocity and acceleration. Xacro derives the same wheel
velocity limit from the selected profile and applies it with the configured
effort ceiling to all four continuous wheel joints. Continuous joints have no
position bounds. The loader produces one shared ROS-parameter dictionary used
by controller, drive, wheel feedback, and suspension state. Each node declares
and reads only the entries it needs.

## Editing Core settings

In NEXUS, open **Systems → Commissioning → Core settings**. Core 2027 uses
`config/drivetrains/core.yaml` for geometry, suspension, capabilities and motor
limits. **Restore defaults** stages `config/defaults/drivetrains/core.yaml`.
The factory values are defaults, not independently verified hardware ratings.

- `normal_motor_velocity_limit_tps` sets Nexus 100% speed (default 30 turns/s).
- `motor_velocity_limit_tps` sets maximum speed including overdrive (70 turns/s).
- `motor_acceleration_limit_tps_s` sets the motor ramp (80 turns/s²).

In `wheel_geometry`, `effective_rolling_radius_m` calibrates distance per
wheel radian independently of `wheel_diameter_m`. The outside length is the
fixed wheelbase plus the diameter including grouser tips. With fixed inner
faces, track equals `inner_wheel_gap_m` plus one tyre width, and outside
width equals the gap plus two tyre widths.

The speed projections in `inspect_drivetrain` are invalid as predictions of
ground speed. The pure-axis limits describe controller saturation only.
See the [controller cleanup TODO](../kanga_core_controller/README.md).

The Gazebo collision radius is configured separately.

The `suspension` section uses millimetres and degrees. The loader converts
`diff_bar_limit_deg` to radians and maps the linkage values to ROS parameter
names. The encoder fields and the `imu` measurement variances configure the
onboard CAN bridge. They do not change ESP32 firmware.

Use positive finite motor limits. Normal speed cannot exceed maximum speed.
The editor validates the complete file before saving.
Relaunch Core and re-arm drive input to apply saved settings.
Writing motor settings to the ODrives is a separate commissioning operation.

Core 2026 retains `config/drivetrains/drivetrain_2025.yaml` and its separate
`config/motor_limits/core.yaml`. Only that model uses the legacy limit override.

## 2026 migration provenance

- Source repository: `https://github.com/UOW-TronSoc/ARCH2026-Kanga`
- Source branch: `feat/arm-simulation`
- Source commit: `8b0c0537823fac7aaac26c1bea8bd4f3763bdc06`
- Original description paths:
  `kanga_description/urdf/core/kanga_core_descr.urdf.xacro` and
  `kanga_description/urdf/core/kanga_core_macro.urdf.xacro`
- Original mesh path: `kanga_description/meshes/core/kanga_core/`
- Competition validation: not independently established from repository
  history; geometry must still be checked against the physical rover

Intentional migration changes are limited to the `core_2026` model identity,
the package-local mesh paths, the explicit `drivetrain_2025` compatibility
check, removal of the old simple variant, and a minimal standalone RViz view.
Payload models, raw Onshape exports, legacy launch/RViz files, and simulation
integration were not imported.

Outstanding description work includes validating inertial data, replacing the
temporary wheel effort ceiling when a physical torque limit is established,
and optionally replacing STL visual meshes with coloured DAE assets.
