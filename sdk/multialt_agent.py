"""Zero-dependency Python SDK for MultiAlt Agent Control Server.

Allows live AI agents or automated test scripts to launch Roblox accounts
(via Normal Roblox or Fishstrap), grab live window frames, send keyboard/mouse
inputs, tail Roblox logs, and control window/RAM/CPU limits over localhost.
"""

from __future__ import annotations

import base64
import json
import urllib.parse
import urllib.request
from typing import Any


class MultiAltAgent:
    def __init__(self, password: str = "", host: str = "127.0.0.1", port: int = 7963, timeout: float = 15.0):
        self.base_url = f"http://{host}:{port}"
        self.password = password
        self.timeout = timeout

    def _req(
        self,
        path: str,
        method: str = "GET",
        params: dict[str, Any] | None = None,
        json_body: dict[str, Any] | None = None,
    ) -> Any:
        q: dict[str, Any] = dict(params or {})
        if self.password:
            q["Password"] = self.password
        query = urllib.parse.urlencode({k: v for k, v in q.items() if v is not None})
        url = f"{self.base_url}/{path.lstrip('/')}"
        if query:
            url = f"{url}?{query}"

        data = None
        headers = {}
        if json_body is not None:
            data = json.dumps(json_body).encode("utf-8")
            headers["Content-Type"] = "application/json"

        req = urllib.request.Request(url, data=data, headers=headers, method=method)
        with urllib.request.urlopen(req, timeout=self.timeout) as resp:
            raw = resp.read().decode("utf-8")
            try:
                return json.loads(raw)
            except json.JSONDecodeError:
                return raw

    def ping(self) -> bool:
        return str(self._req("Running")).strip().lower() == "true"

    def accounts(self) -> list[str]:
        raw = str(self._req("GetAccounts")).strip()
        return [a for a in raw.split(",") if a]

    def set_fishstrap(self, enabled: bool) -> dict[str, Any]:
        return self._req("agent/launcher", method="POST", params={"Fishstrap": "true" if enabled else "false"})

    def launch(self, account: str, place_id: int, job_id: str | None = None, join_vip: bool = False) -> Any:
        params: dict[str, Any] = {"Account": account, "PlaceId": place_id}
        if job_id:
            params["JobId"] = job_id
        if join_vip:
            params["JoinVIP"] = "true"
        return self._req("LaunchAccount", params=params)

    def clients(self) -> dict[str, Any]:
        return self._req("agent/clients")

    def frame(self, account: str) -> bytes:
        res = self._req("agent/frame", params={"Account": account})
        return base64.b64decode(res["png_base64"])

    def key(self, account: str, key: str, hold_ms: int = 120) -> dict[str, Any]:
        return self._req("agent/input", method="POST", params={"Account": account}, json_body={"action": "key", "key": key, "hold_ms": hold_ms})

    def click(self, account: str, x_pct: float, y_pct: float, hold_ms: int = 40) -> dict[str, Any]:
        return self._req("agent/input", method="POST", params={"Account": account}, json_body={"action": "click", "x_pct": x_pct, "y_pct": y_pct, "hold_ms": hold_ms})

    def focus(self, account: str) -> dict[str, Any]:
        return self._req("agent/input", method="POST", params={"Account": account}, json_body={"action": "focus"})

    def move_window(self, account: str, x: int, y: int, width: int, height: int) -> dict[str, Any]:
        return self._req("agent/input", method="POST", params={"Account": account}, json_body={"action": "move", "x": x, "y": y, "width": width, "height": height})

    def trim_memory(self, account: str) -> dict[str, Any]:
        return self._req("agent/input", method="POST", params={"Account": account}, json_body={"action": "trim_memory"})

    def set_cpu_cap(self, account: str, percent: int) -> dict[str, Any]:
        return self._req("agent/input", method="POST", params={"Account": account}, json_body={"action": "cpu_cap", "percent": percent})

    def close(self, account: str) -> dict[str, Any]:
        return self._req("agent/input", method="POST", params={"Account": account}, json_body={"action": "close"})

    def logs(self, lines: int = 80, account: str | None = None) -> dict[str, Any]:
        return self._req("agent/logs", params={"Lines": lines, "Account": account})
