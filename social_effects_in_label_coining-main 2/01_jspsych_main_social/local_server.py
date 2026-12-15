"""Local lab server for the two-computer experiment (no PHP needed).

Run on ONE of the two lab computers (start_local.bat does this):
    py local_server.py            (port 8000)
    py local_server.py 8080       (other port)
    py local_server.py --open    (open the browser after successful startup)

It serves this folder and answers the same requests as the PHP scripts on the HU server:
    sync/sync.php                 shared pair store (actions get / set / join, see sync/sync.php)
    save_data.php                 writes data/social_<pair>_<role>_<timestamp>.csv
    save_data_test.php            writes data_test/TEST_social_<pair>_<role>_<timestamp>.csv
    incidents.php                 independent incident log and PIN-protected review
so the experiment code is identical locally and on the server. Keep this file in sync with
sync/sync.php, save_data*.php and incidents.php.

The other computer connects over the local network via the address printed at start-up.
Windows asks once whether Python may accept network connections: allow it for private networks.
Only standard library, no packages to install.
"""
import argparse
import hashlib
import hmac
import json
import os
import re
import socket
import sys
import tempfile
import threading
import time
import webbrowser
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

ROOT = Path(__file__).resolve().parent
LOCK = threading.Lock()  # both browsers may write at the same moment
INCIDENT_LOCK = threading.Lock()  # incident saves must not hold up the pair handshake
MAX_INCIDENT_BYTES = 8 * 1024 * 1024
MAX_EVENTS = 256
REVIEW_PIN_SHA256 = "4e893a5e600e9e6d353b97ebf9fe435808664c11a539baae96799d80eccc7a72"
CATEGORIES = (None, "technical", "interruption", "script", "suspicion", "instructions", "other")
MARK_FIELDS = ("id", "timestamp", "elapsed_ms", "phase", "step", "screen", "concept_nr",
               "concept_id", "attempt", "category")
EDITABLE_FIELDS = ("category", "comment", "serious_incident", "accidental")

SAVE_TARGETS = {
    "/save_data.php": (ROOT / "data", re.compile(r"^social_[0-9]+_(naive|confederate)_[0-9]+\.csv$")),
    "/save_data_test.php": (ROOT / "data_test", re.compile(r"^TEST_social_[0-9]+_(naive|confederate)_[0-9]+\.csv$")),
}


def valid_text(value, limit):
    # Reject embedded NULs and unpaired surrogates from JSON escape sequences.
    return isinstance(value, str) and len(value) <= limit and not re.search(r"[\0\ud800-\udfff]", value)


def validate_event(raw, review):
    """Keep only the fields appropriate to a mark or a staff edit."""
    if not isinstance(raw, dict):
        raise ValueError("bad event")
    event = {key: raw[key] for key in MARK_FIELDS}
    if review:
        event.update({key: raw[key] for key in ("comment", "serious_incident", "accidental", "manual")})
    else:
        event.update(comment="", serious_incident=None, accidental=False, manual=False)
    if not (
        isinstance(event["id"], str) and re.fullmatch(r"[a-f0-9]{16,64}", event["id"])
        and type(event["timestamp"]) is int and 10**12 <= event["timestamp"] < 10**13
        and all(valid_text(event[field], 128) for field in ("phase", "step", "screen"))
        and (event["concept_id"] is None or valid_text(event["concept_id"], 128))
        and event["category"] in CATEGORIES
        and valid_text(event["comment"], 2000)
        and type(event["serious_incident"]) in (bool, type(None))
        and type(event["accidental"]) is bool and type(event["manual"]) is bool
    ):
        raise ValueError("bad event")
    for key in ("concept_nr", "attempt"):
        value = event[key]
        if value is not None and not (type(value) is int and 1 <= value < 2**53):
            raise ValueError("bad number")
    elapsed = event["elapsed_ms"]
    if event["manual"]:
        if elapsed is not None:
            raise ValueError("manual report needs null elapsed time")
    elif type(elapsed) is not int or not 0 <= elapsed < 2**53:
        raise ValueError("bad elapsed time")
    return event


def read_incidents(path):
    """An unreadable log must never be treated as an empty session."""
    try:
        records = json.loads(path.read_text(encoding="utf-8"))
        if not isinstance(records, list) or len(records) > MAX_EVENTS:
            raise ValueError("bad stored events")
        events = {}
        for raw in records:
            event = validate_event(raw, review=True)
            if event["id"] in events or type(raw["reviewed"]) is not bool:
                raise ValueError("bad stored event")
            event["reviewed"] = raw["reviewed"]
            events[event["id"]] = event
        return events
    except FileNotFoundError:
        return {}
    except (ValueError, KeyError, RecursionError) as error:
        raise OSError("invalid incident log") from error


def write_incidents(path, events):
    path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    temp = tempfile.NamedTemporaryFile(dir=path.parent, mode="w", encoding="utf-8", delete=False)
    try:
        with temp:
            json.dump(list(events.values()), temp, ensure_ascii=False, indent=2)
            temp.flush()
            os.fsync(temp.fileno())
        os.replace(temp.name, path)
    finally:
        Path(temp.name).unlink(missing_ok=True)


def update_incidents(path, action, changes):
    # Merge under a separate lock so a stale review cannot erase intervening marks.
    with INCIDENT_LOCK:
        events = read_incidents(path)
        changed = False
        for event in changes:
            current = events.get(event["id"])
            if current is None:
                if action == "save" and not event["manual"]:
                    raise ValueError("unknown event")
                if len(events) >= MAX_EVENTS:
                    raise ValueError("too many events")
                event["reviewed"] = action == "save"
                events[event["id"]] = event
                changed = True
            elif action == "save":
                current.update({key: event[key] for key in EDITABLE_FIELDS})
                current["reviewed"] = True
                changed = True
            elif not current["reviewed"] and current["category"] is None and event["category"] is not None:
                current["category"] = event["category"]
                changed = True
        if changed:
            write_incidents(path, events)
    result = {"ok": True}
    if action != "mark":
        result["events"] = [{k: v for k, v in e.items() if k != "reviewed"} for e in events.values()]
    return result


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def end_headers(self):
        # always serve the current files (stimuli, config) - never a copy cached by the browser
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def send_head(self):
        # SimpleHTTPRequestHandler would otherwise expose the server's own source
        # (including the review PIN check) through GET and HEAD requests.
        try:
            target = Path(self.translate_path(self.path)).resolve()
            target.relative_to(ROOT)
            if target != ROOT and target.suffix.lower() not in {
                ".html", ".js", ".css", ".jpg", ".jpeg", ".png", ".csv"
            }:
                raise ValueError("not a study asset")
        except (ValueError, OSError, RuntimeError):
            self.send_error(404)
            return None
        return super().send_head()

    def log_message(self, fmt, *args):
        if "sync.php" not in self.path:  # polling would flood the console
            super().log_message(fmt, *args)

    def do_POST(self):
        path = urlparse(self.path).path
        if path == "/incidents.php":
            return self.handle_incidents()
        length = int(self.headers.get("Content-Length", 0))
        form = {k: v[0] for k, v in parse_qs(self.rfile.read(length).decode("utf-8"), keep_blank_values=True).items()}
        if path == "/sync/sync.php":
            self.handle_sync(form)
        elif path in SAVE_TARGETS:
            self.handle_save(form, *SAVE_TARGETS[path])
        else:
            self.reply(404, "not found")

    def handle_incidents(self):
        def respond(code, body):
            self.reply(code, json.dumps(body, ensure_ascii=False), "application/json; charset=utf-8")

        try:
            length = int(self.headers.get("Content-Length", 0))
            if not 0 < length <= MAX_INCIDENT_BYTES:
                return respond(413 if length > MAX_INCIDENT_BYTES else 400, {"ok": False, "error": "bad size"})
            fields = parse_qs(self.rfile.read(length).decode("utf-8"), keep_blank_values=True,
                              errors="strict", max_num_fields=12)
            if any(len(values) != 1 for values in fields.values()):
                raise ValueError("duplicate fields")
            form = {key: values[0] for key, values in fields.items()}
            action, pair, start, test = form["action"], form["pair"], form["start"], form["test"]
            if (action not in ("mark", "review", "save") or test not in ("0", "1")
                    or not re.fullmatch("[1-9][0-9]{0,5}", pair)
                    or not re.fullmatch("[1-9][0-9]{12}", start)):
                raise ValueError("bad session")
            if action != "mark":
                digest = hashlib.sha256(form.get("pin", "").encode("utf-8")).hexdigest()
                if not hmac.compare_digest(digest, REVIEW_PIN_SHA256):
                    return respond(403, {"ok": False, "error": "invalid PIN"})
            changes = []
            if action == "mark":
                changes = [validate_event(json.loads(form["event"]), review=False)]
            elif action == "save":
                raw = json.loads(form["events"])
                if not isinstance(raw, list) or len(raw) > MAX_EVENTS:
                    raise ValueError("bad list")
                changes = [validate_event(item, review=True) for item in raw]
                if len({item["id"] for item in changes}) != len(changes):
                    raise ValueError("duplicate IDs")
            directory = ROOT.parent / ("incidents_test" if test == "1" else "incidents")
            result = update_incidents(directory / f"incidents_{pair}_{start}.json", action, changes)
        except (KeyError, ValueError, RecursionError):
            return respond(400, {"ok": False, "error": "invalid request"})
        except OSError:
            return respond(500, {"ok": False, "error": "incident storage unavailable"})
        respond(200, result)

    def reply(self, code, body, content_type="text/plain; charset=utf-8"):
        data = body.encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def handle_sync(self, form):
        action, pair, role = form.get("action", ""), form.get("pair", ""), form.get("role", "")
        state_dir = ROOT / "sync" / ("state_test" if form.get("test") == "1" else "state")
        # the values become file names / JSON keys, so only accept what the experiment uses
        if not re.fullmatch(r"[0-9]{1,6}", pair):
            return self.reply(400, '{"error": "bad pair"}')
        if action not in ("get", "set", "join"):
            return self.reply(400, '{"error": "bad action"}')
        if action != "get" and role not in ("naive", "confederate"):
            return self.reply(400, '{"error": "bad role"}')
        key = form.get("key", "")
        if action == "set" and not re.fullmatch(r"[A-Za-z0-9_]{1,80}", key):
            return self.reply(400, '{"error": "bad key"}')

        state_file = state_dir / f"pair_{pair}.json"
        with LOCK:
            try:
                state = json.loads(state_file.read_text(encoding="utf-8"))
            except (FileNotFoundError, json.JSONDecodeError):
                state = {}
            if action != "get":
                entry = {"value": json.loads(form.get("value", "null")), "t": int(time.time() * 1000)}
                if action == "join":
                    state[role] = {"joined": entry}
                else:
                    state.setdefault(role, {})[key] = entry
                state_dir.mkdir(parents=True, exist_ok=True)
                state_file.write_text(json.dumps(state, ensure_ascii=False, indent=4), encoding="utf-8")
        self.reply(200, json.dumps(state, ensure_ascii=False), "application/json; charset=utf-8")

    def handle_save(self, form, folder, pattern):
        name = Path(form.get("filename", "")).name
        if not pattern.fullmatch(name) or "filedata" not in form:
            return self.reply(400, "bad request")
        folder.mkdir(exist_ok=True)
        (folder / name).write_text(form["filedata"], encoding="utf-8")
        print(f"  saved {folder.name}/{name}")
        self.reply(200, "ok")


def lan_ip():
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
            s.connect(("10.255.255.255", 1))  # no packet is sent; only picks the network interface
            return s.getsockname()[0]
    except OSError:
        return socket.gethostbyname(socket.gethostname())


def main(argv=None):
    parser = argparse.ArgumentParser(description="Local server for the two-computer experiment.")
    parser.add_argument("port", nargs="?", type=int, default=8000)
    parser.add_argument("--open", action="store_true", dest="open_browser")
    args = parser.parse_args(argv)

    # Binding can fail (for example, if the port is in use). Do not open a browser
    # until this succeeds; the launcher's console keeps any startup error visible.
    with ThreadingHTTPServer(("0.0.0.0", args.port), Handler) as server:
        port = server.server_port
        ip = lan_ip()
        print("Experiment server running. Close this window to stop it.\n")
        print(f"  this computer:   http://localhost:{port}/main_social_basic.html")
        print(f"  other computer:  http://{ip}:{port}/main_social_basic.html\n")
        browser_timer = None
        if args.open_browser:
            browser_timer = threading.Timer(
                0.5,
                webbrowser.open,
                args=(f"http://localhost:{port}/main_social_basic.html",),
            )
            browser_timer.daemon = True
            browser_timer.start()
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
        finally:
            if browser_timer is not None:
                browser_timer.cancel()
    return 0


if __name__ == "__main__":
    sys.exit(main())
