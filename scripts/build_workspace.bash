#!/usr/bin/env bash
#
# Build the Kanga colcon workspace.
#
# Intended to be run INSIDE the dev container (where ROS 2 Humble is installed),
# from the workspace root (/workspace).
#
set -eo pipefail

# 1. Source the ROS 2 environment.
source /opt/ros/humble/setup.bash
set -u

if [ -d "src" ]; then
    # 2. Populate any source dependencies pinned in the vendor manifest.
    # Existing checkouts are left alone so routine builds work offline and do
    # not overwrite local vendor work.
    VENDOR_MANIFEST="src/vendor/kanga_vendor.repos"
    if [ -f "${VENDOR_MANIFEST}" ]; then
        mapfile -t VENDOR_REPOSITORIES < <(
            python3 - "${VENDOR_MANIFEST}" <<'PY'
import sys

import yaml


with open(sys.argv[1], encoding="utf-8") as manifest_file:
    manifest = yaml.safe_load(manifest_file)

for repository in manifest.get("repositories", {}):
    print(repository)
PY
        )

        MISSING_VENDOR_REPOSITORIES=()
        for repository in "${VENDOR_REPOSITORIES[@]}"; do
            if [ ! -d "src/vendor/${repository}" ]; then
                MISSING_VENDOR_REPOSITORIES+=("${repository}")
            fi
        done

        if [ "${#MISSING_VENDOR_REPOSITORIES[@]}" -gt 0 ]; then
            echo "Importing missing pinned vendor repositories: ${MISSING_VENDOR_REPOSITORIES[*]}"
            vcs import src/vendor \
                --input "${VENDOR_MANIFEST}" \
                --skip-existing
        fi
    fi

    # 3. Resolve dependencies for packages under src/.
    ROSDEP_ARGUMENTS=(install --from-paths src --ignore-src --rosdistro humble -r -y)
    COLCON_ARGUMENTS=(build --symlink-install)
    if [ "${KANGA_ENABLE_SIM:-1}" = "0" ]; then
        echo "Skipping Gazebo simulation packages (KANGA_ENABLE_SIM=0)."
        ROSDEP_ARGUMENTS+=(
            --skip-keys
            "ignition-gazebo6 ignition-plugin ros_gz_bridge ros_gz_sim"
        )
        COLCON_ARGUMENTS+=(--packages-skip kanga_core_simulation kanga_sim)
    fi
    changed=false
    refresh=false
    options=()
    for option in "$@"; do
        case "$option" in
            --changed) changed=true ;;
            --refresh-deps) refresh=true ;;
            *) options+=("$option") ;;
        esac
    done
    if $changed && (( ${#options[@]} )); then
        echo "--changed cannot be combined with colcon selection or build options." >&2
        exit 2
    fi

    mkdir -p build
    # Keep rosdep state local to this container, including its installed packages.
    stamp="$HOME/.local/state/kanga/rosdep-${KANGA_ENABLE_SIM:-1}"
    mkdir -p "$(dirname "$stamp")"
    deps=$(python3 scripts/workspace_state.py dependencies)
    if $refresh || [[ ! -f "$stamp" || "$(<"$stamp")" != "$deps" ]]; then
        echo "Resolving dependencies with rosdep..."
        rosdep "${ROSDEP_ARGUMENTS[@]}"
        python3 scripts/workspace_state.py dependencies > "$stamp"
        # A dependency change can affect every package.
        rm -f build/.kanga-state-{0,1}
    else
        echo "Dependency manifests and installed packages unchanged. Skipping rosdep."
    fi

    state=build/.kanga-state-${KANGA_ENABLE_SIM:-1}
    pending=$(mktemp build/.kanga-pending.XXXXXX)
    trap 'rm -f "$pending"' EXIT
    if (( ${#options[@]} == 0 )); then
        selection=$(python3 scripts/workspace_state.py changed "$state" "$pending")
        if $changed && [[ "$selection" != "*" ]]; then
            if [[ -z "$selection" ]]; then
                echo "No package changes since the last successful build."
                exit 0
            fi
            mapfile -t packages <<< "$selection"
            COLCON_ARGUMENTS+=(--packages-above-and-dependencies "${packages[@]}")
        fi
    fi
    # A failed or partial build can change artifacts. Only publish a new
    # baseline after colcon successfully completes a tracked selection.
    rm -f "$state"

    if command -v ccache >/dev/null && [[ " ${options[*]} " != *" --cmake-args "* ]]; then
        export CCACHE_DIR="${CCACHE_DIR:-$PWD/build/.ccache}"
        # CMake caches the compiler path, so configure the launcher explicitly
        # even for build trees created before ccache was installed.
        COLCON_ARGUMENTS+=(--cmake-args -DCMAKE_C_COMPILER_LAUNCHER=ccache -DCMAKE_CXX_COMPILER_LAUNCHER=ccache)
    fi
    if [[ -n "${KANGA_BUILD_JOBS:-}" ]]; then
        COLCON_ARGUMENTS+=(--parallel-workers "$KANGA_BUILD_JOBS")
    fi

    # 4. Build the workspace.
    echo "Building workspace with colcon..."
    colcon "${COLCON_ARGUMENTS[@]}" "${options[@]}"
    if [[ -s "$pending" ]]; then
        mv "$pending" "$state"
    fi

    echo
    echo "Build complete. Source the overlay with:"
    echo "  source install/setup.bash"
else
    echo "No 'src/' directory found in $(pwd)."
    echo "There are no Kanga ROS 2 packages to build yet."
    echo "Create packages under 'src/' (e.g. src/<package_name>) and re-run this script."
fi
