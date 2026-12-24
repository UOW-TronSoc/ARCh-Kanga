# kanga_sim

Whole-rover simulation composition, shared terrain, and worlds for Kanga.

## Owns

- Simulation worlds and shared assets not part of canonical descriptions
- Spawning and composition of core and selected payload simulations
- Whole-rover simulation launch entry points

## Does not own

- Canonical URDF, xacro, or meshes
- Real hardware drivers
- Subsystem-specific simulated hardware and adapters
- Control logic shared with physical hardware
- RViz layouts

Each subsystem simulation remains independently launchable. The old
`feat/arm-simulation` Raisim bridge is a future migration candidate.

## Current worlds

- `worlds/flat_core.sdf` is the deterministic flat smoke/control world.
- `worlds/core_validation.sdf` contains alternating wheel blocks, a rounded
  berm, a ten-degree incline, and primitive rocks.
- `worlds/sand_dunes.sdf` is a 30 x 20 m loose-sand terrain generated from the
  high-frequency heightmap. Its collision and visual reference the same
  257 x 257 triangle mesh because Fortress can generate mismatched surfaces
  from separate physics and rendering heightmap implementations.

Launch the core composition with:

```bash
ros2 launch kanga_sim core_simulation.launch.py
```

Launch the dune heightmap with:

```bash
ros2 launch kanga_sim core_simulation.launch.py world:=sand_dunes.sdf
```

When Core Simulation is already running through the NEXUS launch manager,
open RViz separately with the simulation clock.

```bash
ros2 launch kanga_core_description rviz_core_2027.launch.py use_sim_time:=true
```

Gazebo must be playing for the simulation clock and joint transforms to
advance. If the rover is unresponsive, assert drivestop before resuming
physics. A manual simulation launch can also start RViz with `use_rviz:=true`.

`render_engine:=auto` is the default. It selects Ogre1 only for worlds that
still contain heightmap primitives and Ogre2 for mesh / primitive worlds;
either can be overridden explicitly.
Fortress's Ogre1 cache does not include the terrain material in its cache key,
so the launcher removes generated heightmap cache entries before loading a
heightmap. This prevents an earlier texture-less launch from staying black.
`spawn_z:=auto` similarly keeps the rover 0.02 m above the highest possible
terrain surface (about 0.812 m in `sand_dunes.sdf`). Pass a numeric value to
override it for a particular spawn location.

The default `surface_preset:=auto` uses these wheel settings and starting positions.

| World | Wheel preset | Start X, Y (m) |
| --- | --- | --- |
| `flat_core.sdf` | `hard_ground` | 0, 0 |
| `core_validation.sdf` | `compacted_sand` | -4, 0 |
| `sand_dunes.sdf` | `loose_sand` | 0, 0 |

The validation run starts before the wheel blocks. Override `spawn_x`, `spawn_y` or
`surface_preset` independently. Unrecognised worlds retain loose sand at
the origin.

The rover-specific Gazebo systems and surface presets remain in
`kanga_core_simulation`. This package owns their world selection, spawning,
shared controller/WHS composition, and future payload composition.
