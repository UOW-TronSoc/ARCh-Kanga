"""Compute package inputs for build_workspace.bash without relying on Git."""
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys


def digest(paths):
    result = hashlib.sha256()
    for path in sorted(paths):
        result.update(os.fsencode(path) + b"\0")
        result.update(hashlib.sha256(path.read_bytes()).digest())
    return result.hexdigest()


def package_files(root):
    for base, dirs, files in os.walk(root):
        dirs[:] = [d for d in dirs if d not in {".git", "__pycache__", ".pytest_cache"}]
        for name in files:
            path = Path(base, name)
            if path.is_file() and path.suffix != ".pyc":
                yield path


def changed(state, pending):
    packages = {}
    listing = subprocess.check_output(["colcon", "list", "--base-paths", "src"], text=True)
    for line in listing.splitlines():
        name, path, _ = line.split("\t")
        packages[name] = digest(package_files(path))
    pending.write_text(json.dumps(packages, sort_keys=True))
    if not state.exists() or not Path("install/setup.bash").exists():
        print("*")
        return
    previous = json.loads(state.read_text())
    if previous.keys() != packages.keys():
        print("*")
        return
    for name, value in packages.items():
        if previous[name] != value:
            print(name)


if __name__ == "__main__":
    if sys.argv[1] == "dependencies":
        print(digest([*Path("src").rglob("package.xml"), Path("/var/lib/dpkg/status"),
                      Path("scripts/build_workspace.bash")]))
    else:
        changed(Path(sys.argv[2]), Path(sys.argv[3]))
