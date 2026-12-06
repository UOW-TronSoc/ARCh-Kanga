"""Loopback commissioning sandbox using disposable settings and simulated wheels."""

import asyncio
import os
from pathlib import Path
import shutil
import subprocess
import tempfile

import uvicorn

from nexus_server.app import create_app
from nexus_server.drivestop import DrivestopStore
from nexus_server.ros_runtime import StaticRosRuntime


class DemoWheels:
    def __init__(self, store):
        self.store = store

    def commissioning_unavailable(self, operation, wheel):
        return None

    async def set_drivestop(self, stop):
        self.store.observe(stop, 1)
        return True, "Simulated stop updated"

    async def commission_wheel(self, operation, wheel):
        await asyncio.sleep(.25)
        return True, f"Simulated {operation} on {wheel.upper()}"


def main():
    root = Path(__file__).resolve().parents[3]
    with tempfile.TemporaryDirectory(prefix="nexus-commissioning-") as directory:
        workspace = Path(directory)
        for package in ("kanga_core_drive", "kanga_core_description"):
            relative = Path("src/kanga_core") / package / "config"
            shutil.copytree(root / relative, workspace / relative)
        static = workspace / "ui"
        subprocess.run(
            ["npm", "run", "build", "--", "--outDir", str(static)],
            cwd=root / "nexus/frontend", check=True,
            env={**os.environ, "VITE_NEXUS_DATA_SOURCE": "mock", "VITE_COMMISSIONING_DEMO": "1"},
        )
        store = DrivestopStore()
        store.observe(True, 1)
        app = create_app(runtime=StaticRosRuntime(), whs=DemoWheels(store),
                         drivestop=store, commissioning_root=workspace,
                         require_pin=False, static_dir=static)
        print("Commissioning demo: http://127.0.0.1:8012/systems/commissioning", flush=True)
        uvicorn.run(app, host="127.0.0.1", port=8012)


if __name__ == "__main__":
    main()
