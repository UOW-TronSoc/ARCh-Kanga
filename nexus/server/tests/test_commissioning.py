import time

from fastapi.testclient import TestClient

from basestation.server.test_commissioning_config import copy_config_workspace
from nexus_server.app import create_app
from nexus_server.drivestop import DrivestopStore
from nexus_server.ros_runtime import StaticRosRuntime


class Wheels:
    def __init__(self, store):
        self.store = store
        self.calls = []
        self.fail = True

    def commissioning_unavailable(self, operation, wheel):
        return None

    async def set_drivestop(self, stop):
        self.calls.append(stop)
        self.store.observe(stop, 1)
        return True, ""

    async def commission_wheel(self, operation, wheel):
        self.calls.append((operation, wheel))
        return not self.fail, "test wheel response"


def test_commissioning_session_files_and_sequence(tmp_path):
    copy_config_workspace(tmp_path)
    store = DrivestopStore()
    store.observe(True, 1)
    wheels = Wheels(store)
    app = create_app(runtime=StaticRosRuntime(), whs=wheels, drivestop=store,
                     commissioning_root=tmp_path, require_pin=True,
                     pin_verifier=lambda pin: (True, ""))
    base = "/api/commissioning"
    with TestClient(app) as client:
        assert client.get(base + "/catalog").status_code == 401
        client.post("/api/session", json={"pin": "123456"})
        path = base + "/soft-limits/core"
        doc = client.get(path).json()
        draft = doc["content"].replace("motor_velocity_limit_tps: 70.0", "motor_velocity_limit_tps: 75.0")
        preview = client.post(path + "/preview", json={"content": draft})
        assert preview.status_code == 200
        assert preview.json()["max_percent"] == 250
        angled = doc["content"].replace("grouser_angle_deg: 51.0", "grouser_angle_deg: 1.0")
        limits = client.post(path + "/preview", json={"content": angled}).json()
        assert limits["perpendicular_m_s"] == doc["core_info"]["perpendicular_m_s"]
        assert 1.01 < limits["projected_forward_m_s"] < limits["perpendicular_m_s"]
        assert 0 < limits["projected_lateral_m_s"] < 0.02
        assert limits["forward_m_s"] > 57  # Existing controller saturation threshold.
        assert client.post(path + "/preview", json={"content": "["}).status_code == 422
        assert client.get(path).json() == doc
        body = {"revision": doc["revision"], "content": doc["content"] + "\n"}
        assert client.put(path, json=body).status_code == 200
        assert client.put(path, json=body).status_code == 409
        job = client.post(base + "/jobs", json={"operation": "calibrate", "motor_ids": ["fr", "br", "fl", "bl"]}).json()
        url = base + "/jobs/" + job["id"]

        def wait_for(state):
            for _ in range(120):
                result = client.get(url).json()
                if result["state"] == state:
                    return result
                time.sleep(.01)
            raise AssertionError(result)

        assert client.get(base + "/jobs/active").json() == job
        assert client.put(path, json=body).status_code == 409
        with client.websocket_connect("/ws/control") as ws:
            ws.receive_json()
            ws.send_json({"type": "take"})
            assert "Commissioning" in ws.receive_json()["error"]
        revision = {"updated_at": job["updated_at"]}
        assert client.post(url + "/confirm").status_code == 422
        assert client.post(url + "/confirm", json=revision).status_code == 200
        wait_for("failed")
        assert wheels.calls == [False, ("calibrate", "fl"), True]
        assert client.post(url + "/skip").status_code == 409
        wheels.fail = False
        job = client.post(url + "/retry").json()
        assert client.post(url + "/confirm", json=revision).status_code == 409
        for index, wheel in enumerate(("fl", "bl", "br", "fr")):
            assert job["items"][job["active_index"]]["motor_id"] == wheel
            assert client.post(url + "/confirm", json={"updated_at": job["updated_at"]}).status_code == 200
            job = wait_for("awaiting_confirmation" if index < 3 else "succeeded")
            assert wheels.calls[-3:] == [False, ("calibrate", wheel), True]
        assert client.get(base + "/jobs/active").json() is None
