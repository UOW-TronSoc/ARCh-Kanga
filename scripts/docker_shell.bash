#!/usr/bin/env bash
#
# Convenience script to open an interactive shell in the Kanga dev container.
#
# Builds/starts one persistent kanga-dev service, then enters it. Repeated calls
# open additional shells in the same container.
# Set KANGA_SIM=none to skip Gazebo Fortress and ros_gz (needed on Apple Silicon).
#
set -euo pipefail

ACTION=${1:---start}
if (( $# > 1 )); then
    echo "Expected at most one option" >&2
    exit 2
fi
case "$ACTION" in
    --start|--rebuild|--clean|--update) ;;
    -h|--help)
        echo "Usage: $0 [--rebuild | --clean | --update]"
        echo "Rebuild with cache, rebuild without cache, or refresh the tracked ROS digest and rebuild."
        echo "Explicit rebuilds can recreate the container and interrupt running nodes."
        exit 0 ;;
    *) echo "Unknown option: $ACTION (see --help)" >&2; exit 2 ;;
esac

if [ "${EUID}" -eq 0 ]; then
    cat >&2 <<'EOF'
ERROR: Do not run docker_shell.bash with sudo.

The script passes your host UID/GID into the development image and expects
your user account to have access to the Docker socket.
EOF
    exit 1
fi

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "${ROOT_DIR}"

# shellcheck source=kanga_host_network.bash
source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/kanga_host_network.bash"
kanga_require_docker

# Do this before evaluating build, GUI, GPU, or simulation options. A second
# terminal must enter the existing runtime exactly as it is and must never
# recreate it because that terminal has a different DISPLAY or environment.
# The label lookup also reuses an older compose-run container during migration.
mapfile -t RUNNING_DEV_CONTAINERS < <(
    docker ps \
        --filter label=com.docker.compose.service=kanga-dev \
        --format '{{.Names}}'
)
if [ "${#RUNNING_DEV_CONTAINERS[@]}" -gt 1 ]; then
    echo "ERROR: multiple kanga-dev containers are running:" >&2
    printf '  %s\n' "${RUNNING_DEV_CONTAINERS[@]}" >&2
    echo "Stop the obsolete container before continuing." >&2
    exit 1
fi
if [[ "$ACTION" == --start && ${#RUNNING_DEV_CONTAINERS[@]} == 1 ]]; then
    echo "Entering existing ${RUNNING_DEV_CONTAINERS[0]} container."
    docker exec -it "${RUNNING_DEV_CONTAINERS[0]}" bash
    exit 0
fi

# Pass the host identity into image builds so bind-mounted workspace artifacts
# remain editable by the host user. Defaults in Compose still cover UID/GID 1000.
export KANGA_UID="${KANGA_UID:-$(id -u)}"
export KANGA_GID="${KANGA_GID:-$(id -g)}"
# Let ROS joy read the host's /dev/input/event* devices from inside Docker.
export KANGA_INPUT_GID="${KANGA_INPUT_GID:-$(stat -c '%g' /dev/input/event0 2>/dev/null || echo 107)}"
# Let the non-root container user open the host's direct-rendering nodes.
export KANGA_RENDER_GID="${KANGA_RENDER_GID:-$(stat -c '%g' /dev/dri/renderD128 2>/dev/null || echo 109)}"

# Persist odrivetool's device descriptor cache from the host; otherwise the
# first Fibre-over-CAN connection after container recreation must download
# roughly 50 KiB of JSON over the live CAN bus again.
KANGA_CACHE_BASE="${XDG_CACHE_HOME:-${HOME}/.cache}"
export KANGA_ODRIVE_CACHE="${KANGA_ODRIVE_CACHE:-${KANGA_CACHE_BASE}/odrivetool}"
mkdir -p "${KANGA_ODRIVE_CACHE}"

COMPOSE_ARGUMENTS=(-f docker/compose.dev.yaml)

# Native Linux (rover Orin, etc.): real host networking for SocketCAN and the
# ROS graph. Docker Desktop — macOS, Windows, and WSL2 — stays on the default
# bridge in compose.dev.yaml so published ports still work.
if kanga_use_compose_host_network; then
    COMPOSE_ARGUMENTS+=(-f docker/compose.dev.host.yaml)
fi

# KANGA_SIM=full (default) installs Gazebo Fortress and ros_gz. KANGA_SIM=none
# skips those packages so the image builds on hosts without Humble sim binaries,
# such as Apple Silicon.
KANGA_SIM_MODE="${KANGA_SIM:-full}"
case "${KANGA_SIM_MODE}" in
    full)
        ;;
    none)
        COMPOSE_ARGUMENTS+=(-f docker/compose.nosim.yaml)
        echo "Gazebo / ros_gz packages omitted from the image."
        ;;
    *)
        echo "ERROR: KANGA_SIM must be one of: full, none." >&2
        exit 1
        ;;
esac

# Forward an available desktop X11 session so RViz and other Qt tools work in
# the ordinary development shell. Headless/SSH sessions continue without the
# GUI override.
if [ -n "${DISPLAY:-}" ]; then
    GUI_XAUTHORITY="${KANGA_XAUTHORITY:-${XAUTHORITY:-}}"

    if [ -z "${GUI_XAUTHORITY}" ] || [ ! -f "${GUI_XAUTHORITY}" ]; then
        for candidate in \
            "${HOME}/.Xauthority" \
            "${XDG_RUNTIME_DIR:-}/gdm/Xauthority"
        do
            if [ -f "${candidate}" ]; then
                GUI_XAUTHORITY="${candidate}"
                break
            fi
        done
    fi

    if [ -n "${GUI_XAUTHORITY}" ] && [ -f "${GUI_XAUTHORITY}" ]; then
        export KANGA_XAUTHORITY="${GUI_XAUTHORITY}"
        COMPOSE_ARGUMENTS+=(-f docker/compose.gui.yaml)
        echo "Docker GUI forwarding enabled for DISPLAY=${DISPLAY}."

        # KANGA_GPU=auto (default) uses NVIDIA when both the host driver and
        # Docker runtime are ready. KANGA_GPU=nvidia makes a missing runtime a
        # hard error; KANGA_GPU=none leaves GPU selection to Mesa / the host.
        KANGA_GPU_MODE="${KANGA_GPU:-auto}"
        case "${KANGA_GPU_MODE}" in
            auto|nvidia|none)
                ;;
            *)
                echo "ERROR: KANGA_GPU must be one of: auto, nvidia, none." >&2
                exit 1
                ;;
        esac

        HOST_HAS_NVIDIA=false
        if command -v nvidia-smi >/dev/null 2>&1 \
            && nvidia-smi -L >/dev/null 2>&1
        then
            HOST_HAS_NVIDIA=true
        fi

        DOCKER_HAS_NVIDIA=false
        if docker info --format '{{json .Runtimes}}' 2>/dev/null \
            | grep -q '"nvidia"'
        then
            DOCKER_HAS_NVIDIA=true
        fi

        if [ "${KANGA_GPU_MODE}" != "none" ] \
            && [ "${HOST_HAS_NVIDIA}" = true ] \
            && [ "${DOCKER_HAS_NVIDIA}" = true ]
        then
            COMPOSE_ARGUMENTS+=(-f docker/compose.nvidia.yaml)
            echo "NVIDIA GPU passthrough enabled."
        elif [ "${KANGA_GPU_MODE}" = "nvidia" ]; then
            cat >&2 <<'EOF'
ERROR: NVIDIA GPU passthrough was requested but is not ready.

The host must have a working NVIDIA driver and Docker must register the NVIDIA
runtime. Run ./scripts/setup_nvidia_container_toolkit.bash, then restart Docker
after closing active containers.
EOF
            exit 1
        elif [ "${KANGA_GPU_MODE}" = "auto" ] \
            && [ "${HOST_HAS_NVIDIA}" = true ] \
            && [ "${DOCKER_HAS_NVIDIA}" = false ]
        then
            cat >&2 <<'EOF'
WARNING: The host NVIDIA GPU is working, but Docker's NVIDIA runtime is absent.
The GUI will use an available Mesa renderer. To enable the NVIDIA GPU, run:
  ./scripts/setup_nvidia_container_toolkit.bash
EOF
        fi
    else
        echo "WARNING: DISPLAY is set but no Xauthority file was found; starting headless." >&2
    fi
fi

compose=(docker compose "${COMPOSE_ARGUMENTS[@]}")
image=kanga-dev:humble
apt_list=docker/apt-packages.txt
if [[ "$KANGA_SIM_MODE" == none ]]; then
    image+=-nosim
    apt_list=docker/apt-packages.nosim.txt
fi

build_options=()
case "$ACTION" in
    --clean)
        # Isolate download caches too. Never purge shared Docker caches.
        build_options+=(--no-cache --build-arg "CACHE_SCOPE=kanga-clean-$(date +%s)-$$") ;;
    --update)
        base=ros:humble-ros-base-jammy
        digest=$(docker buildx imagetools inspect "$base" --format '{{.Manifest.Digest}}')
        [[ "$digest" =~ ^sha256:[0-9a-f]{64}$ ]] || { echo "Invalid ROS digest" >&2; exit 1; }
        python3 - "$base" "$digest" <<'PYTHON'
import pathlib, sys
path = pathlib.Path("docker/Dockerfile.dev")
first, rest = path.read_bytes().split(b"\n", 1)
if not first.startswith(f"FROM {sys.argv[1]}@sha256:".encode()):
    sys.exit("Unexpected base image, leaving Dockerfile unchanged")
updated = f"FROM {sys.argv[1]}@{sys.argv[2]}".encode()
if first.rstrip(b"\r") != updated:
    newline = b"\r\n" if first.endswith(b"\r") else b"\n"
    path.write_bytes(updated + newline + rest)
PYTHON
        echo "ROS pin in docker/Dockerfile.dev: $digest (review before committing)"
        build_options+=(--pull) ;;
esac

# Hash only image inputs. Compose checks runtime settings (devices, mounts,
# GUI, networking) on up and reuses a compatible stopped container.
fingerprint=$(
    "${compose[@]}" config --format json | python3 -c '
import hashlib, json, pathlib, sys
build = json.load(sys.stdin)["services"]["kanga-dev"]["build"]
h = hashlib.sha256(json.dumps(build.get("args", {}), sort_keys=True).encode())
for name in sys.argv[1:]:
    h.update(hashlib.sha256(pathlib.Path(name).read_bytes()).digest())
print(h.hexdigest())' docker/Dockerfile.dev "$apt_list" docker/pip-packages.txt
)
current=$(docker image inspect --format '{{index .Config.Labels "org.kanga.dev.fingerprint"}}' "$image" 2>/dev/null || true)
if [[ "$ACTION" != --start || "$current" != "$fingerprint" ]]; then
    echo "Building $image ($ACTION)."
    "${compose[@]}" build "${build_options[@]}" --build-arg "DEV_FINGERPRINT=$fingerprint" kanga-dev
else
    echo "Reusing $image."
fi
"${compose[@]}" up -d --no-build --pull never kanga-dev
"${compose[@]}" exec kanga-dev bash
