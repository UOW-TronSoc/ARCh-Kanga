# ARCh Kanga

UOW TronSoc develops Kanga for the Australian Rover Challenge (ARCh). This
repository brings together the ROS 2 Humble rover software, Gazebo Fortress
simulation and NEXUS operator station.

[Documentation](docs/README.md) · [ROS packages](src/README.md) · [NEXUS](nexus/README.md) · [Core readiness](docs/architecture/core_readiness_plan.md)

## Run Kanga in simulation

Core bringup and simulation default to **`core_2027`**. The physical rover and
Gazebo share a controller and ROS interfaces. Gazebo supplies wheel and
suspension feedback in place of the physical drive and sensor hardware.
See [Core models](src/kanga_core/kanga_core_description/README.md#core-models)
for the matching drivetrain profiles and the earlier `core_2026` model.

Start from the repository root with [Docker and Compose](docs/install/docker.md)
and Git LFS installed. Fetch the model assets on a fresh checkout and enter the
development container.

```bash
git lfs pull
./scripts/docker_shell.bash
```

Inside the container, build the ROS workspace and start a headless simulation.

```bash
./scripts/build_workspace.bash
source install/setup.bash
ros2 launch kanga_sim core_simulation.launch.py gui:=false use_rviz:=false
```

For Gazebo and RViz on a graphical Linux host, omit the two flags. To select
the previous rover, add `core_model:=core_2026`. The
[simulation guide](src/kanga_core/kanga_core_simulation/README.md) covers
worlds, suspension feedback and contract tests.

## Open an operator station

| Station | Start on the host | Open in the browser |
| --- | --- | --- |
| [NEXUS](nexus/README.md) | `./scripts/nexus_up.bash` | [Rover](http://localhost:8001/rover) |
| [Legacy basestation](docs/install/basestation.md) | `./scripts/basestation_up.bash` | [Basestation](http://localhost:8000/) |

Both live stations use the built workspace and share a six-digit PIN. If the
PIN has not been configured, run `python3 basestation/scripts/set_pin.py <PIN>`
on the host with your chosen digits. To explore NEXUS without ROS or hardware,
follow the [frontend demo instructions](nexus/README.md).

To manage the simulation from [NEXUS Launch](http://localhost:8001/launch),
stop any manually launched simulation in its original terminal. In the
sourced development shell, run the launch agent and then select **Core
Simulation** in the browser.

```bash
ros2 launch kanga_launch_agent launch_agent.launch.py
```

The agent reports manually started stacks as `UNMANAGED`. See
[launch management](docs/launch-manager/README.md) for process ownership
and health checks.

## Development environment

- **ROS runtime** — `./scripts/docker_shell.bash` reuses the persistent
  `kanga-dev` container, so additional terminals share the running processes.
  Production uses the headless `kanga-onboard` runtime. Run one ROS runtime at
  a time. Each operator station runs in its own container.
- **Host support** — Linux, macOS and Windows can run the Docker development
  environment. Physical CAN and USB access requires a Linux host. See
  [CAN setup](docs/install/can.md) before connecting hardware.
- **Build options** — Use `KANGA_SIM=none ./scripts/docker_shell.bash` on hosts
  without compatible Gazebo binaries. This skips simulation. On Linux,
  `KANGA_GPU` accepts `auto` (default), `nvidia` or `none`. Stop the persistent
  container with `./scripts/docker_dev_down.bash` before changing either
  setting. See [image reuse and rebuilds](docs/install/docker.md#development-build-controls).

## Contributing

```text
feat/*, fix/*, docs/* and other topic branches → develop → nexus
```

Start a focused branch from `develop`. Open a PR back to `develop` and
describe the tests run and any hardware impact. Promote tested milestones
through a reviewed PR from this repository’s `develop` to `nexus`, the
default branch. GitHub routes new PRs automatically and deletes merged topic
branches. Keep `main` for historical reference.

Consult the [architecture guide](docs/architecture/README.md) before moving
code between packages. The [migration record](docs/migration/README.md)
identifies the original 2026 sources. Preserve competition milestones with
tags and releases such as `arch-2027-final`.
