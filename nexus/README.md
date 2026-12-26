# NEXUS on ARCh-Kanga

The frontend in `frontend/` is the operator station. This directory's server and
`docker/Dockerfile.nexus` serve it on port **8001**. The ARCh basestation on
port 8000 is a separate service and is not modified.

`npm run dev` is the explicit demo. It uses fixtures and does not join ROS.
The container image sets `VITE_NEXUS_DATA_SOURCE=live`, so the page follows the
ROS graph and does not substitute demo values.

```bash
cd nexus/frontend
npm ci
npm test
npm run dev
```

Open <http://localhost:5173/rover> for the demo. Routes: `/login`, `/rover`,
`/launch`, `/cameras`, `/mapping`, `/systems`.

## Live station

```bash
./scripts/nexus_up.bash
```

The launch uses the workspace overlay, `basestation/fastdds_profile.xml`, and
the same host-network selection as the ARCh basestation. `GET /health` reports
`backend: available` when the process answered. `ros.initialized` is true only
after the ROS client inside that process starts.

The live page asks for the same 6-digit PIN as the ARCh basestation
(`basestation/data/.pin_hash`, set with `python3 basestation/scripts/set_pin.py`).
The cookie lasts for the browser session. Each tab still has its own control
socket: taking control from a second tab revokes the first, commands zero if
the rover was moving, asserts drivestop, and grants the new tab only after a
fresh stop sample. A second claim during that confirmation is rejected. Any
signed-in tab can assert stop. Releasing drivestop requires the holder, a
current observation, and confirmation.

`/ws/telemetry` carries drivestop, drivetrain mode (`closedLoop`: true, false,
or null), and wheel-joint velocities with freshness. The shell and drive panel
show **Unknown** before the first stop sample, **Asserted** or **Released**
while WHS is publishing, and **Stale** when a cached value remains after
contact is lost. Wheel samples are timestamped when they arrive and become
stale after one second without a new message.

`/ws/control` accepts `take`, `assert`, `release`, `arm`, `disarm`, `mode`,
`clear_errors`, and `drive`. Only the holder can arm, change mode, or clear
errors. Arming requests closed loop when the drivetrain is idle, then waits
for the observed mode. Disarming leaves that mode alone. While armed, the
holder sends `{type: "drive", x, yaw, scale}` at 20 Hz. The server publishes
`/core/cmd_vel` only for that holder, with drivestop released and closed loop
confirmed. The speed slider stays on the controlling tab. A 400 ms watchdog
publishes zero and requires the operator to arm again.

Max Speed always uses `normal_motor_velocity_limit_tps` as 100%. Enabling
**Overdrive** extends the slider without changing the selected percentage.
With 30 TPS normal and 70 TPS maximum, 100% requests 30 TPS and the rounded
233% endpoint requests exactly 70 TPS at full input. Disabling overdrive
caps the selection at 100%. When the limits match, overdrive is unavailable.

When Core starts, NEXUS reads the wheel geometry and speed limits from
`/core/wheel_command_mapper` and updates the slider in connected tabs.
It checks again each time you arm. If it cannot confirm those parameters,
input stays disarmed. After saving new operating limits, relaunch Core and
arm again. NEXUS can stay running.

W/S command forward and reverse, A/D command yaw, Enter or gamepad B0 arms,
and Space or B1 asserts stop. Releasing a movement key always clears that
axis, including when focus has moved to the speed slider. Disconnecting the
tracked gamepad disarms input; another pad does not drive until the operator
arms again.

The rover model is Git LFS. Run `git lfs pull` on a clean checkout before
building the image.

## Launch manager

Open `/launch` in live NEXUS. It uses the same PIN-protected `/api/systems`
contract as System Startup in the legacy basestation. Both pages send
only a profile ID and a fixed Start, Stop, or Restart action to the same
ROS launch agent. The agent supplies the available actions and reports
process state separately from health. An externally started stack can show
as **UNMANAGED** and must be stopped where it was started.

NEXUS asks for confirmation before all three actions. A successful Stop or
Restart of **Core Rover** or **Core Simulation** through NEXUS clears its
drive ownership and disarms input. Take control again after bringing the
stack up. This ownership reset is local to the NEXUS API. The legacy
basestation shares the process state and manages its own operator control.

## Systems logs

Open **Systems → Logs** and choose **ROS /rosout** or **HTTP / Uvicorn**.
ROS folders are built from observed logger names. Both `core.wheel_fl.can_node`
and `/core/wheel_fl/can_node` appear at the same path. A folder can show the
whole namespace, and a logger can be selected on its own. Use the arrow to
expand a folder and its name to select it. **Hide sources** gives the stream
the full workspace. The severity and text filters carry across source switches.

The NEXUS server buffers the last 4,000 ROS records and 2,000 Uvicorn records
in memory. It streams the selected source while Logs is open. The viewer
starts at INFO+. **Pause** freezes the current view while capture continues.
Switching sources opens the new stream unpaused. **Save** exports the visible
lines, including the active filters. **Clear
buffer** affects the selected source or ROS scope for all viewers of this
NEXUS server, regardless of severity or text filters. The demo uses sample data. Docker and launch stdout are outside
this first pass.

## Gazebo check

In the ROS dev container (`./scripts/docker_shell.bash`), source the built
workspace and start the launch agent:

```bash
source /opt/ros/humble/setup.bash
source /workspace/install/setup.bash
ros2 launch kanga_launch_agent launch_agent.launch.py
```

On the host, run `./scripts/nexus_up.bash` and open
<http://localhost:8001/launch>. Start **Core Simulation** and wait for
**RUNNING**, then open **Rover**. Use **Launch** to restart or stop the
simulation. After a stop, the final runtime remains visible and drive
ownership clears. For a parity check, open System Startup on the legacy
station and confirm that it shows the same process state.

Verified against Gazebo: forward, reverse, yaw, neutral, and 45% versus 90%
scaling on `/core/cmd_vel`; wheel joints followed the sign and settled after a
stop; takeover from a second client ended on a zero command and asserted
drivestop; the 400 ms watchdog and a dropped control socket each published
zero. On the live page, W/S/A/D matched those commands, blur disarmed input,
and releasing W after focusing the speed slider sent a neutral frame. No
physical gamepad was attached. Disconnecting one pad while another remains is
covered by the frontend tests.

## Commissioning

Commissioning follows the [device Core model](../src/kanga_core/kanga_core_description/README.md#core-models).
The device selection determines the files that Save and Restore Defaults use.
A one-off ROS launch override only changes the running stack.

Open **Systems → Commissioning**. Core exposes individual motor files,
shared settings and the **Core limits** tab. On Core 2027 this tab edits
`config/drivetrains/core.yaml`, including suspension, geometry, capabilities
and motor settings. The calculated limits update after saving. Core 2026
retains its separate operating limits and profile ceilings.
**Restore defaults** stages a draft. **Reset** returns to the
last loaded version. **Save file** validates and atomically replaces the active
file. The revision check rejects a save if the file changed since it was loaded.

When upgrading a 2027 workspace, preserve local edits to the old limits
and profile files. Transfer those settings into the corresponding groups
in `config/drivetrains/core.yaml` and remove any separate `motor_limits`
launch override. Rebuild the ROS workspace and recreate the NEXUS service
with the updated image and configuration directory mount.

**Save motor** and **Save all** apply active configuration to the ODrives.
Calibrate All uses the Core motor order and asks for a separate off-ground
confirmation for each wheel. A calibration failure shows the motor's response
and offers Retry or Cancel. Retrying requires a fresh confirmation. Save All
retains Skip for a failed motor.

Use one basestation to control the rover during commissioning. The interlock
blocks motion and release requests from NEXUS while it owns a commissioning
job. After each attempt, NEXUS checks that WHS reports an asserted stop.
Run the live station from the workspace used by the Core stack, with a
symlink install, so the stack reads the files saved by NEXUS. Relaunch Core
and re-arm drive input to apply saved settings.

To exercise the workflow with a copy of the real configuration and simulated
motors, activate a Python environment with `nexus/server/requirements.txt`
installed, then run `npm run demo:commissioning` from `nexus/frontend`.
The loopback demo prints its URL and discards its temporary files on exit.
