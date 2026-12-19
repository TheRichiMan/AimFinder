import http.server
import json
import mimetypes
import os
import sys
import urllib.parse
from datetime import datetime
from pathlib import Path

# Ensure proper MIME types on Windows (registry often mis-maps .js to text/plain)
mimetypes.add_type("application/javascript", ".js")
mimetypes.add_type("application/javascript", ".mjs")
mimetypes.add_type("text/css", ".css")
mimetypes.add_type("text/html", ".html")
mimetypes.add_type("application/json", ".json")
mimetypes.add_type("image/svg+xml", ".svg")

BASE_DIR = Path(__file__).resolve().parent
PUBLIC_DIR = BASE_DIR / "public"
DATA_DIR = BASE_DIR / "data"
SESSIONS_DIR = DATA_DIR / "sessions"

DATA_DIR.mkdir(parents=True, exist_ok=True)
SESSIONS_DIR.mkdir(parents=True, exist_ok=True)

HISTORY_FILE = DATA_DIR / "history.json"
LATEST_FILE = DATA_DIR / "latest_session.json"
AI_PRESET_FILE = DATA_DIR / "ai_preset.json"
FOV_STUDY_FILE = DATA_DIR / "fov_study.json"
SWEEP_FILE = DATA_DIR / "sweep_latest.json"
CALIBRATION_FILE = DATA_DIR / "calibration.json"
METHOD_FILE = DATA_DIR / "method_latest.json"

PORT = int(os.environ.get("SENS_FINDER_PORT", "8765"))


def read_json(path: Path, default):
    if not path.exists():
        return default
    try:
        with path.open("r", encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return default


def write_json(path: Path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".tmp")
    with tmp.open("w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
    tmp.replace(path)


class SensFinderHandler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        ".js": "application/javascript; charset=utf-8",
        ".mjs": "application/javascript; charset=utf-8",
        ".css": "text/css; charset=utf-8",
        ".html": "text/html; charset=utf-8",
        ".json": "application/json; charset=utf-8",
        ".svg": "image/svg+xml",
    }

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(PUBLIC_DIR), **kwargs)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store, no-cache, must-revalidate")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        super().end_headers()

    def do_OPTIONS(self):
        self.send_response(204)
        self.end_headers()

    def _send_json(self, status_code: int, payload):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status_code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _read_body_json(self):
        length = int(self.headers.get("Content-Length", "0"))
        if length <= 0:
            return {}
        raw = self.rfile.read(length)
        return json.loads(raw.decode("utf-8"))

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path

        if path == "/api/health":
            self._send_json(200, {
                "ok": True,
                "service": "sens-finder",
                "dataDir": str(DATA_DIR),
                "latestSessionFile": str(LATEST_FILE),
                "aiPresetFile": str(AI_PRESET_FILE),
                "timestamp": datetime.now().isoformat(),
            })
            return

        if path == "/api/history":
            history = read_json(HISTORY_FILE, [])
            self._send_json(200, {"history": history})
            return

        if path == "/api/latest":
            latest = read_json(LATEST_FILE, None)
            self._send_json(200, {"latest": latest})
            return

        if path == "/api/ai-preset":
            preset = read_json(AI_PRESET_FILE, None)
            self._send_json(200, {"preset": preset})
            return

        if path == "/api/fov-study":
            study = read_json(FOV_STUDY_FILE, {"runs": []})
            self._send_json(200, study)
            return

        if path == "/api/sweep":
            sweep = read_json(SWEEP_FILE, None)
            self._send_json(200, {"sweep": sweep})
            return

        if path == "/api/calibration":
            cal = read_json(CALIBRATION_FILE, None)
            self._send_json(200, {"calibration": cal})
            return

        if path == "/api/method-result":
            mr = read_json(METHOD_FILE, None)
            self._send_json(200, {"methodResult": mr})
            return

        return super().do_GET()

    def do_POST(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path

        try:
            payload = self._read_body_json()
        except Exception as e:
            self._send_json(400, {"ok": False, "error": f"Invalid JSON: {e}"})
            return

        if path == "/api/session":
            now = datetime.now()
            session_id = now.strftime("%Y%m%d_%H%M%S_%f")[:-3]
            payload["id"] = session_id
            payload["savedAt"] = now.isoformat()

            # Save full detailed session file
            session_file = SESSIONS_DIR / f"session_{session_id}.json"
            write_json(session_file, payload)
            write_json(LATEST_FILE, payload)

            # Save compact summary into history.json
            history = read_json(HISTORY_FILE, [])
            summary = {
                "id": session_id,
                "savedAt": payload["savedAt"],
                "drill": payload.get("drill"),
                "game": payload.get("config", {}).get("game"),
                "pov": payload.get("config", {}).get("pov"),
                "fov": payload.get("config", {}).get("fov"),
                "cm360": payload.get("config", {}).get("cm360"),
                "dpi": payload.get("config", {}).get("dpi"),
                "adsMultiplier": payload.get("config", {}).get("adsMultiplier"),
                "zoomFactor": payload.get("config", {}).get("zoomFactor"),
                "metrics": payload.get("metrics", {}),
                "recommendation": payload.get("recommendation", {}),
                "file": str(session_file),
            }
            history.append(summary)
            # Keep last 100 entries in history
            if len(history) > 100:
                history = history[-100:]
            write_json(HISTORY_FILE, history)

            self._send_json(200, {
                "ok": True,
                "id": session_id,
                "savedTo": str(LATEST_FILE),
                "historyCount": len(history),
            })
            return

        if path == "/api/ai-preset":
            payload["updatedAt"] = datetime.now().isoformat()
            payload.setdefault("applied", False)
            write_json(AI_PRESET_FILE, payload)
            self._send_json(200, {"ok": True, "preset": payload})
            return

        if path == "/api/ai-preset/ack":
            preset = read_json(AI_PRESET_FILE, None)
            if preset:
                preset["applied"] = True
                preset["appliedAt"] = datetime.now().isoformat()
                write_json(AI_PRESET_FILE, preset)
            self._send_json(200, {"ok": True, "preset": preset})
            return

        if path == "/api/fov-study":
            study = read_json(FOV_STUDY_FILE, {"runs": []})
            if payload.get("reset"):
                study = {"runs": []}
            elif "run" in payload:
                run = payload["run"]
                run["savedAt"] = datetime.now().isoformat()
                # Replace if same FOV exists, else append
                study["runs"] = [r for r in study["runs"] if r.get("fov") != run.get("fov")]
                study["runs"].append(run)
                study["runs"].sort(key=lambda r: r.get("fov", 0))
            write_json(FOV_STUDY_FILE, study)
            self._send_json(200, {"ok": True, "study": study})
            return

        if path == "/api/history/clear":
            write_json(HISTORY_FILE, [])
            if LATEST_FILE.exists():
                LATEST_FILE.unlink()
            self._send_json(200, {"ok": True})
            return

        if path == "/api/sweep":
            payload["savedAt"] = datetime.now().isoformat()
            write_json(SWEEP_FILE, payload)
            self._send_json(200, {"ok": True, "savedTo": str(SWEEP_FILE)})
            return

        if path == "/api/sweep/clear":
            if SWEEP_FILE.exists():
                SWEEP_FILE.unlink()
            self._send_json(200, {"ok": True})
            return

        if path == "/api/calibration":
            payload["savedAt"] = datetime.now().isoformat()
            write_json(CALIBRATION_FILE, payload)
            self._send_json(200, {"ok": True, "savedTo": str(CALIBRATION_FILE)})
            return

        if path == "/api/calibration/clear":
            if CALIBRATION_FILE.exists():
                CALIBRATION_FILE.unlink()
            self._send_json(200, {"ok": True})
            return

        if path == "/api/method-result":
            payload["savedAt"] = datetime.now().isoformat()
            write_json(METHOD_FILE, payload)
            self._send_json(200, {"ok": True, "savedTo": str(METHOD_FILE)})
            return

        if path == "/api/method-result/clear":
            if METHOD_FILE.exists():
                METHOD_FILE.unlink()
            self._send_json(200, {"ok": True})
            return

        if path == "/api/reset-all":
            write_json(HISTORY_FILE, [])
            write_json(FOV_STUDY_FILE, {"runs": []})
            for f in (LATEST_FILE, SWEEP_FILE, CALIBRATION_FILE, METHOD_FILE):
                if f.exists():
                    f.unlink()
            self._send_json(200, {"ok": True})
            return

        self._send_json(404, {"ok": False, "error": "Unknown endpoint"})

    def log_message(self, format, *args):
        # Keep console clean; only log errors
        if args and str(args[1]).startswith(("4", "5")):
            super().log_message(format, *args)


def main():
    port = PORT
    if len(sys.argv) > 1:
        try:
            port = int(sys.argv[1])
        except ValueError:
            pass

    server = http.server.ThreadingHTTPServer(("127.0.0.1", port), SensFinderHandler)
    print(f"[SensFinder AI] Server běží na http://127.0.0.1:{port}", flush=True)
    print(f"[SensFinder AI] Telemetrie se ukládá do: {LATEST_FILE}", flush=True)
    print(f"[SensFinder AI] AI preset soubor: {AI_PRESET_FILE}", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n[SensFinder AI] Ukončeno.", flush=True)
        server.server_close()


if __name__ == "__main__":
    main()
