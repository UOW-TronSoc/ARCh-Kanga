from concurrent.futures import Future
from types import SimpleNamespace

from fastapi.testclient import TestClient

from nexus_server.app import create_app
from nexus_server.launch_api import RosLaunchAgent
from nexus_server.ros_runtime import StaticRosRuntime


class ChangeRequest:
    START = 1
    STOP = 2
    RESTART = 3


class FakeService:
    def __init__(self, reply):
        self.reply = reply
        self.requests = []
        self.ready = True

    def wait_for_service(self, *, timeout_sec):
        return self.ready

    def call_async(self, request):
        self.requests.append(request)
        future = Future()
        future.set_result(self.reply)
        return future


def test_authenticated_launch_routes_keep_legacy_ros_contract(monkeypatch):
    profile = SimpleNamespace(
        system_id="core_sim", label="Core Simulation", state="RUNNING",
        health="NOT_CHECKED", available=True, owned=True,
        allowed_actions=["stop", "restart"], started_at="", transitioned_at="",
        has_exit_code=False, exit_code=0, last_error="",
    )
    listing = FakeService(SimpleNamespace(success=True, systems=[profile]))
    changes = FakeService(SimpleNamespace(accepted=True, status=profile))

    def attach(agent, _node):
        agent._list, agent._list_request = listing, SimpleNamespace
        agent._change, agent._change_request = changes, ChangeRequest

    class Runtime(StaticRosRuntime):
        def add_configurator(self, configure):
            if isinstance(getattr(configure, "__self__", None), RosLaunchAgent):
                configure(None)

    monkeypatch.setattr(RosLaunchAgent, "attach", attach)
    app = create_app(runtime=Runtime(True), require_pin=True,
                     pin_verifier=lambda pin: (pin == "123456", None))
    with TestClient(app) as client:
        assert client.get("/api/systems").status_code == 401
        assert client.post("/api/systems/core_sim/start").status_code == 401
        assert not changes.requests
        assert client.post("/api/session", json={"pin": "123456"}).status_code == 200
        status = client.get("/api/systems").json()["systems"][0]
        assert status["id"] == "core_sim"
        assert status["health"] == "NOT_CHECKED"
        assert status["allowed_actions"] == ["stop", "restart"]
        for action in ("start", "stop", "restart"):
            assert client.post(f"/api/systems/core_sim/{action}").json() == status
        assert [(req.system_id, req.action) for req in changes.requests] == [
            ("core_sim", 1), ("core_sim", 2), ("core_sim", 3),
        ]
        changes.reply = SimpleNamespace(accepted=False, message="Unmanaged")
        rejected = client.post("/api/systems/core_sim/stop")
        assert rejected.status_code == 409
        assert rejected.json() == {"detail": "Unmanaged"}
        assert client.post("/api/systems/core_sim/run").status_code == 404
        listing.ready = False
        assert client.get("/api/systems").status_code == 503

        with client.websocket_connect("/ws/control") as socket:
            assert socket.receive_json()["role"] == "observer"
            socket.send_json({"type": "take"})
            assert socket.receive_json()["role"] == "holder"

            assert client.post("/api/systems/core_sim/stop").status_code == 409
            assert app.state.control.holder is not None

            changes.reply = SimpleNamespace(accepted=True, status=profile)
            assert client.post("/api/systems/core_sim/start").status_code == 200
            assert app.state.control.holder is not None

            for action in ("stop", "restart"):
                assert client.post(f"/api/systems/core_sim/{action}").status_code == 200
                state = socket.receive_json()
                assert state["role"] == "observer"
                assert state["armed"] is False
                socket.send_json({"type": "take"})
                assert socket.receive_json()["role"] == "holder"
