import logging
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from nexus_server import app as entrypoint
from nexus_server.logs import LogBuffer
from nexus_server.ros_runtime import StaticRosRuntime


def test_buffer_bounds_replay_and_resets_after_clear():
    buffer = LogBuffer(2)
    for name in ("old", "core", "core.wheel"):
        buffer.append(0, 30, name, "message")
    cursor, frame = buffer.update(None)
    assert [record["name"] for record in frame["records"]] == ["core", "core.wheel"]
    assert buffer.update(cursor) == (cursor, None)

    buffer.append(0, 40, "camera", "error")
    cursor, frame = buffer.update(cursor)
    assert frame["type"] == "append"
    assert [record["name"] for record in frame["records"]] == ["camera"]

    buffer.clear(lambda record: record["name"] != "camera")
    _, frame = buffer.update(cursor)
    assert frame["type"] == "snapshot"
    assert [record["name"] for record in frame["records"]] == ["core.wheel"]


def test_ros_log_stream_and_clear_have_session_and_segment_boundaries(monkeypatch):
    class Runtime(StaticRosRuntime):
        def add_configurator(self, configure):
            if configure.__name__ == "<lambda>":
                configure(SimpleNamespace())

    def attach(_node, buffer):
        for name in ("core", "/core/wheel_fl/can_node", "core_extra"):
            buffer.append(100, 30, name, "test message")

    monkeypatch.setattr(entrypoint, "configure_drivestop", lambda *_: None)
    monkeypatch.setattr(entrypoint, "attach_rosout", attach)
    app = entrypoint.create_app(runtime=Runtime(True), require_pin=True, pin_verifier=lambda _: (True, ""))
    with TestClient(app) as client:
        endpoint = "/api/logs/ros/clear"
        with client.websocket_connect("/ws/logs/ros") as socket, pytest.raises(WebSocketDisconnect) as closed:
            socket.receive_json()
        assert closed.value.code == 1008
        assert client.post(endpoint, json={"kind": "all"}).status_code == 401
        assert client.post("/api/session", json={"pin": "123456"}).status_code == 200
        with client.websocket_connect("/ws/logs/ros") as socket:
            snapshot = socket.receive_json()
            assert snapshot["type"] == "snapshot" and snapshot["available"]
            assert len(snapshot["records"]) == 3
            assert client.post(endpoint, json={"kind": "namespace", "path": "/"}).status_code == 422
            assert client.post(endpoint, json={"kind": "logger", "path": "core"}).status_code == 200
            assert [r["name"] for r in socket.receive_json()["records"]] == ["/core/wheel_fl/can_node", "core_extra"]
            assert client.post(endpoint, json={"kind": "namespace", "path": "core"}).status_code == 200
            assert [r["name"] for r in socket.receive_json()["records"]] == ["core_extra"]


def test_uvicorn_capture_has_no_duplicate_and_is_detached_on_shutdown(monkeypatch):
    app = entrypoint.create_app(runtime=StaticRosRuntime())
    access = logging.getLogger("uvicorn.access")
    server = logging.getLogger("uvicorn.error")
    monkeypatch.setattr(access, "propagate", False)
    monkeypatch.setattr(server, "propagate", True)
    original = list(access.handlers)
    with TestClient(app) as client:
        access.warning("test access")
        server.warning("test server")
        with client.websocket_connect("/ws/logs/http") as socket:
            frame = socket.receive_json()
            assert frame["available"]
            assert [record["message"] for record in frame["records"]] == ["test access", "test server"]
        with client.websocket_connect("/ws/logs/ros") as socket:
            assert socket.receive_json() == {"type": "snapshot", "records": [], "available": False}
    assert access.handlers == original
