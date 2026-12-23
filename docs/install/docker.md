# Docker Dev/Build Setup

This is the reproducible ROS 2 Humble development, hardware integration, and
Gazebo Fortress simulation environment for the Kanga rover.

Fortress is intentionally pinned with ROS 2 Humble on Ubuntu Jammy and is
supported through May 2027. Treat a future ROS/Gazebo migration as one stack
upgrade; do not mix an unsupported Gazebo release into this image. See the
[Gazebo Fortress installation guidance](https://gazebosim.org/docs/fortress/getstarted/).

## Responsibility split

### Docker currently handles

- ROS 2 Humble (`ros:humble-ros-base-jammy`)
- `colcon` and the colcon common extensions
- `rosdep`
- Build tools (`build-essential`, etc.)
- Core ROS message/lib packages used by Kanga (`rclcpp`, `rclpy`, `std_msgs`,
  `geometry_msgs`, `sensor_msgs`, `nav_msgs`, `tf2`, `tf2_ros`, ...)
- CAN debugging tools (`can-utils`, `iproute2`, `net-tools`)
- Gazebo Fortress, its development libraries, and `ros_gz`

### The host still handles

- JetPack / NVIDIA drivers and NVIDIA Container Toolkit
- Docker itself (engine + compose plugin)
- USB-CAN adapter detection
- stable CAN interface naming (`can_core` / `can_payload`) and bitrate setup
- udev rules
- Networking and SSH
- ZED SDK (initially, until added to the image later)
- All physical hardware access

The host creates the CAN interfaces; Docker uses `network_mode: host` to reach
them through SocketCAN. Docker is **not** responsible for creating CAN interfaces
yet.

## First validation steps

Run from the repo root **on the host**:

```bash
./scripts/check_devices.bash
./scripts/setup_can.bash can_core 250000
./scripts/setup_can.bash can_payload 250000
./scripts/check_can.bash can_core
./scripts/check_can.bash can_payload

docker compose -f docker/compose.can-test.yaml build
docker compose -f docker/compose.can-test.yaml run --rm can-test
```

Inside the container:

```bash
ip -details link show type can
candump can_core -n 10
candump can_payload -n 10
```

Then build the workspace (inside the container):

```bash
./scripts/build_workspace.bash
```

## Opening a general dev shell

```bash
./scripts/docker_shell.bash
# equivalent in principle to:
# docker compose -f docker/compose.dev.yaml up -d --build kanga-dev
# docker compose -f docker/compose.dev.yaml exec kanga-dev bash

# Skip Gazebo Fortress and ros_gz (Apple Silicon / hosts without those binaries):
KANGA_SIM=none ./scripts/docker_shell.bash
```

`kanga-dev` is persistent. Opening `docker_shell.bash` in another terminal
enters the same container, so an agent, simulation, and diagnostic shells share
one process namespace and ROS environment. Stop it explicitly when finished:

```bash
./scripts/docker_dev_down.bash
```

Image, simulation, networking, and GUI/GPU options are evaluated only when the
container is first created. Stop it before changing options such as
`KANGA_SIM=none`; entering from another terminal never recreates a running
container.

`KANGA_GPU=auto` is the default and selects NVIDIA only when both the host
driver and Docker runtime are ready. `KANGA_GPU=nvidia` makes that requirement
mandatory, while `KANGA_GPU=none` disables NVIDIA selection. GPU selection is
used only when a graphical session is available.

Launch-manager development uses two shells in that one container:

```bash
# Terminal 1
./scripts/docker_shell.bash
ros2 launch kanga_launch_agent launch_agent.launch.py

# Terminal 2: enters the already-running kanga-dev container
./scripts/docker_shell.bash
ros2 service call /launch_manager/list \
  kanga_interfaces/srv/ListManagedLaunches "{}"
```

Core should be started through the agent while testing lifecycle ownership. A
manually started physical or simulated Core stack is intentionally reported as
`UNMANAGED` and will not be stopped by the agent.

### Development build controls

With no arguments, the helper enters a running container immediately. Otherwise
it compares the local image label against the Dockerfile, selected APT list,
pip list and Compose build arguments. This check requires Python 3 on the host.
Compose starts a matching stopped container, or recreates it if the runtime
configuration changed. A compatible local image needs no registry lookup.
Images built before this change lack the label and require one initial build.

```bash
./scripts/docker_shell.bash --rebuild  # run the build with layer and download caches
./scripts/docker_shell.bash --clean    # bypass layers and use fresh download caches
./scripts/docker_shell.bash --update   # refresh the tracked ROS digest and rebuild
```

Explicit builds can replace the running container. Stop active nodes first.
`--clean` leaves existing caches and workspace files intact. `--update` writes
the new digest to `docker/Dockerfile.dev` before building. Review that diff even
if the build fails. It does not update APT or pip pins. The normal build uses
BuildKit cache mounts for APT indexes, downloads and pip wheels.

Inside the container, the default workspace build still runs incremental colcon.
New shells source an existing overlay. In the shell that built it, run
`source install/setup.bash` after the build.

```bash
./scripts/build_workspace.bash --changed
./scripts/build_workspace.bash --packages-select kanga_core_drive
./scripts/build_workspace.bash --packages-up-to kanga_core_drive
KANGA_BUILD_JOBS=3 ./scripts/build_workspace.bash --refresh-deps
```

`--changed` compares package contents against the last successful default or
changed build. It includes consumers and dependencies. A missing baseline,
changed package set or custom build causes the next changed build to run
in full. Run the default build after changing external files, toolchains or
environment flags. Use `--refresh-deps` after updating rosdep rules. Otherwise
rosdep runs when manifests, installed Debian packages, build script or simulation
profile change. `KANGA_BUILD_JOBS` limits parallel packages. CMake compilations
use ccache in `build/.ccache` unless you supply custom `--cmake-args`.


`KANGA_SIM=none` uses `docker/apt-packages.nosim.txt` and tags `kanga-dev:humble-nosim`.
Inside that image, `./scripts/build_workspace.bash` skips `kanga_sim` and
`kanga_core_simulation`.

From a graphical Linux desktop, the helper also applies
`docker/compose.gui.yaml` automatically. It forwards the current X11 display
and Xauthority cookie so RViz and other Qt applications can open on the host.
Headless and SSH sessions without a usable `DISPLAY` continue with the base
development Compose file only.

The same GUI overlay supports Gazebo. For a headless core simulation, no
display forwarding is required:

```bash
ros2 launch kanga_sim core_simulation.launch.py gui:=false
```

### NVIDIA-accelerated Gazebo GUI

The GUI overlay permits hardware rendering and the NVIDIA overlay selects the
discrete GPU on PRIME / hybrid-graphics laptops. `docker_shell.bash` applies
`docker/compose.nvidia.yaml` automatically when the host driver is working and
Docker has registered the NVIDIA runtime. It no longer forces Mesa's software
renderer.

The NVIDIA driver remains a host responsibility. Install and register NVIDIA
Container Toolkit once on the host:

```bash
./scripts/setup_nvidia_container_toolkit.bash
```

The helper intentionally does not restart Docker because a restart interrupts
all running containers. After closing them, either run
`sudo systemctl restart docker`, or install and restart in one operation with
`./scripts/setup_nvidia_container_toolkit.bash --restart`.

Open a fresh development shell and verify both device passthrough and the
actual OpenGL renderer:

```bash
./scripts/docker_shell.bash
nvidia-smi -L
glxinfo -B | grep -E 'direct rendering|OpenGL vendor|OpenGL renderer'
```

The renderer should contain `NVIDIA`, not `llvmpipe` or `softpipe`. Use
`KANGA_GPU=nvidia ./scripts/docker_shell.bash` to require NVIDIA and fail early
if it is unavailable. Use `KANGA_GPU=none` to disable the NVIDIA overlay and
allow the host/Mesa renderer to be selected instead.

NVIDIA's setup follows the
[official Container Toolkit installation guide](https://docs.nvidia.com/datacenter/cloud-native/container-toolkit/latest/install-guide.html),
and the Compose overlay follows Docker's
[GPU access guidance](https://docs.docker.com/compose/how-tos/gpu-support/).

The image uses a non-root `kanga` user whose UID and GID are matched to the host
by `docker_shell.bash`. This prevents colcon's bind-mounted `build/`, `install/`,
and `log/` directories from becoming root-owned. When building the image
directly on a host whose UID/GID are not `1000`, pass them explicitly:

```bash
KANGA_UID="$(id -u)" KANGA_GID="$(id -g)" \
  docker compose -f docker/compose.dev.yaml build
```

Reusable operating-system dependencies are listed in
`docker/apt-packages.txt`. Gazebo Fortress and `ros_gz` live only on that list.
`docker/apt-packages.nosim.txt` is the same set without those packages. Add a
shared package as `name=version` to both lists. Use `dpkg-query -W` in a
tested AMD64 image to check the exact versions. On ARM64 the Dockerfile
matches the same ROS release and Debian revision with the ARM build timestamp.
Live repositories may retire pinned versions. If a build reports a missing
version, review and test the replacement in both lists.

Python packages used inside the dev container (e.g. `odrive` for Fibre-over-CAN
commissioning) are listed in `docker/pip-packages.txt` and installed during the
image build. This file pins ODrive and its pip-installed dependencies with
`==`. Check the list with `pip3 list --path /usr/local/lib/python3.10/dist-packages --format freeze`
in the tested image. Rebuild after changing either dependency set:

```bash
docker compose -f docker/compose.dev.yaml build
```

Declare ROS package dependencies in the relevant `package.xml` so rosdep can
resolve them.

## Persistent onboard runtime

The rover runtime is a separate `kanga-onboard` service built from the same
reproducible ROS recipe without Gazebo packages. It starts only
`kanga_launch_agent`; operator-selected subsystem launches become its child
process groups:

```bash
./scripts/onboard_up.bash
./scripts/onboard_down.bash
```

The ordinary `docker_shell.bash` workflow remains the single interactive
development and simulation environment. Run the launch agent inside it when
testing the launch manager. Adding a production launch profile does not add a
container: it adds one fixed entry to the onboard agent's profile catalog.

## ODrive Fibre commissioning

`commission_wheels` and `custom_odrive commission` run inside the dev container
like the rest of the stack.

`docker_shell.bash` bind-mounts the host odrivetool cache at
`/home/kanga/.cache/odrivetool`. Without it, each container recreation must
re-download the firmware device descriptor over CAN; on a busy bus that can
look like a serial discovery failure.

```bash
# default: ~/.cache/odrivetool on the host
./scripts/docker_shell.bash

# optional override:
KANGA_ODRIVE_CACHE=/path/to/odrivetool-cache ./scripts/docker_shell.bash
```

Inside the container:

```bash
ros2 run kanga_core_drive commission_wheels -- --wheels fl --can can0 --save
# with drive.launch running (parks /core/wheel_fl via ROS):
ros2 run kanga_core_drive commission_wheels -- --wheels fl --can can0 --save
# drive.launch stopped:
ros2 run kanga_core_drive commission_wheels -- --wheels fl --can can0 --save --bench
```

## Important

If CAN does not work **on the host**, Docker is **not** the issue yet. Always get
a native `candump` working before debugging the container. See
[`can.md`](can.md) for CAN-specific troubleshooting.
