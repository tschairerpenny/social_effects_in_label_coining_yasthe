"""Exercise the same HTTP contract in a temporary Python or PHP experiment."""
from concurrent.futures import ThreadPoolExecutor
import hashlib
from http.client import HTTPConnection
import importlib.util
import json
import os
from pathlib import Path
import shutil
import socket
import subprocess
import tempfile
import threading
import time
import unittest
from unittest.mock import patch
from urllib.parse import urlencode


SOURCE = (Path(__file__).resolve().parents[1] / "social_effects_in_label_coining-main 2"
          / "01_jspsych_main_social")
SPEC = importlib.util.spec_from_file_location("local_server", SOURCE / "local_server.py")
server = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(server)
PHP = shutil.which("php")
SESSION = {"pair": "7", "start": "1750000000000", "test": "1"}
# Both temporary servers use a test-only PIN, independent of the lab setting.
PIN = "7319"
TEST_DIGEST = hashlib.sha256(PIN.encode("ascii")).hexdigest()
MARK = {
    "id": "983fd5ca00001032", "timestamp": 1750000031000, "elapsed_ms": 31000,
    "phase": "phase2", "step": "attempt", "screen": "decision",
    "concept_nr": 6, "concept_id": "c6", "attempt": 2, "category": None,
}
RECORDED = dict(MARK, comment="", serious_incident=None, accidental=False, manual=False)


class IncidentContract:
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name) / "study"
        self.root.mkdir()
        self.log = self.root.parent / "incidents_test" / "incidents_7_1750000000000.json"
        self.host = "127.0.0.1"

    def request(self, method, path, body=None):
        connection = HTTPConnection(self.host, self.port, timeout=5)
        try:
            connection.request(method, path, body, {"Content-Type": "application/x-www-form-urlencoded"})
            response = connection.getresponse()
            return response.status, response.getheader("Content-Type"), response.read()
        finally:
            connection.close()

    def post(self, action, expected=200, **fields):
        form = dict(SESSION, action=action)
        for key, value in fields.items():
            form[key] = json.dumps(value) if key in ("event", "events") else value
        status, content_type, body = self.request("POST", "/incidents.php", urlencode(form))
        self.assertEqual(status, expected, body)
        self.assertIn("application/json", content_type)
        result = json.loads(body)
        self.assertIs(result["ok"], expected == 200)
        if expected != 200:
            self.assertTrue(result["error"])
            self.assertNotIn("events", result)
        return result

    def review(self, **fields):
        return self.post("review", pin=PIN, **fields)["events"]

    def test_write_only_marks_and_pin_check(self):
        self.assertEqual(self.review(), [])
        self.assertFalse(self.log.exists())
        self.assertEqual(self.post("mark", event=dict(MARK, comment="ignored", manual=True)), {"ok": True})
        self.assertTrue(self.log.is_file())
        self.assertEqual(self.review(), [RECORDED])
        for action in ("review", "save"):
            self.post(action, 403, events=[])
            self.post(action, 403, events=[], pin="0000")
        for path in ("/incidents.php", "/incidents_test/" + self.log.name):
            status, _, body = self.request("GET", path)
            self.assertGreaterEqual(status, 400)
            self.assertNotIn(MARK["id"].encode(), body)

    def test_idempotent_marks_and_late_category_after_review(self):
        self.post("mark", event=MARK)
        self.post("mark", event=dict(MARK, category="interruption", attempt=3))
        self.post("mark", event=dict(MARK, category="technical"))
        self.post("mark", event=MARK)
        self.assertEqual(self.review(), [dict(RECORDED, category="interruption")])
        edited = dict(RECORDED, comment="Tür geöffnet.\nLicht aus.", serious_incident=False, accidental=True)
        response = self.post("save", pin=PIN, events=[dict(edited, phase="wrong", timestamp=1750000069000)])
        self.assertEqual(response["events"], [edited])
        self.post("mark", event=dict(MARK, category="other"))
        self.assertEqual(self.review(), [edited])

    def test_merge_preserves_unseen_marks_and_supports_manual_entries(self):
        self.post("mark", event=MARK)
        first = self.review()[0]
        second = dict(MARK, id="a" * 24, category="script", elapsed_ms=32001)
        self.post("mark", event=second)
        manual = dict(RECORDED, id="f" * 32, manual=True, elapsed_ms=None, category="suspicion",
                      concept_nr=None, concept_id=None, attempt=None, phase="phase1", step="", screen="",
                      comment="Bei der Einführung", serious_incident=True)
        edited = dict(first, category="instructions")
        for _ in range(2):
            saved = self.post("save", pin=PIN, events=[edited, manual])["events"]
            self.assertEqual(saved, [edited, dict(RECORDED, **second), manual])
        self.assertEqual(self.review(), saved)

    def test_scoped_by_pair_start_and_test_mode(self):
        self.post("mark", event=MARK)
        for fields in ({"pair": "8"}, {"start": "1750000000001"}, {"test": "0"}):
            self.assertEqual(self.review(**fields), [])
        self.post("mark", event=dict(MARK, category="technical"), test="0")
        self.assertTrue((self.root.parent / "incidents" / self.log.name).is_file())
        self.assertEqual(self.review(test="0")[0]["category"], "technical")
        self.assertEqual(self.review(), [RECORDED])

    def test_reject_invalid_requests_without_partial_changes(self):
        for fields in ({"pair": "0"}, {"pair": "1000000"}, {"start": "1"}, {"test": "false"}):
            self.post("mark", 400, event=MARK, **fields)
        for fields in ({"id": "short"}, {"timestamp": 0}, {"elapsed_ms": -1}, {"attempt": False},
                       {"concept_nr": 0}, {"concept_id": 1}, {"category": "unexpected"},
                       {"phase": "x" * 129}, {"screen": "\0"}):
            self.post("mark", 400, event=dict(MARK, **fields))
        self.assertFalse(self.log.exists())
        self.post("mark", event=MARK)
        edited = dict(RECORDED, comment="New note")
        for fields in ({"comment": "x" * 2001}, {"serious_incident": 1},
                       {"accidental": "true"}, {"manual": True}):
            self.post("save", 400, pin=PIN, events=[dict(RECORDED, **fields)])
        self.post("save", 400, pin=PIN, events=[edited, edited])
        self.post("save", 400, pin=PIN, events=[edited, dict(RECORDED, id="a" * 32)])
        self.assertEqual(self.review(), [RECORDED])

    def test_do_not_overwrite_unreadable_log(self):
        self.log.parent.mkdir()
        self.log.write_text("[", encoding="utf-8")
        self.post("review", 500, pin=PIN)
        self.post("mark", 500, event=MARK)
        self.assertEqual(self.log.read_text(encoding="utf-8"), "[")


class PythonIncidents(IncidentContract, unittest.TestCase):
    def setUp(self):
        super().setUp()
        settings = patch.multiple(server, ROOT=self.root.resolve(), REVIEW_PIN_SHA256=TEST_DIGEST)
        settings.start()
        self.addCleanup(settings.stop)

        class QuietHandler(server.Handler):
            def log_message(self, fmt, *args):
                pass

        httpd = server.ThreadingHTTPServer((self.host, 0), QuietHandler)
        self.addCleanup(httpd.server_close)
        self.port = httpd.server_port
        thread = threading.Thread(target=httpd.serve_forever, args=(0.02,), daemon=True)
        thread.start()
        self.addCleanup(thread.join)
        self.addCleanup(httpd.shutdown)

    def test_static_assets_exclude_source_and_shared_state(self):
        for name in ("local_server.py", "incidents.php", "save_data.php", "pair_7.json", "main.html"):
            (self.root / name).write_text("test contents", encoding="utf-8")
            for method in ("GET", "HEAD"):
                status, _, _ = self.request(method, "/" + name)
                self.assertEqual(status, 200 if name == "main.html" else 404)
        self.post("mark", event=MARK)
        _, _, state = self.request("POST", "/sync/sync.php", urlencode(dict(SESSION, action="get")))
        self.assertEqual(json.loads(state), {})

    def test_simultaneous_events_and_atomic_write_failure(self):
        ids = [f"{i:016x}" for i in range(10)]
        with ThreadPoolExecutor(max_workers=4) as pool:
            list(pool.map(lambda key: self.post("mark", event=dict(MARK, id=key)), ids))
        self.assertCountEqual([event["id"] for event in self.review()], ids)
        before = self.log.read_bytes()
        with patch.object(server.os, "replace", side_effect=OSError("test failure")):
            self.post("mark", 500, event=MARK)
        self.assertEqual(self.log.read_bytes(), before)
        self.assertEqual(list(self.log.parent.iterdir()), [self.log])


@unittest.skipUnless(PHP, "PHP CLI is unavailable")
class PHPIncidents(IncidentContract, unittest.TestCase):
    def setUp(self):
        super().setUp()
        source = (SOURCE / "incidents.php").read_text(encoding="utf-8")
        self.assertEqual(source.count(server.REVIEW_PIN_SHA256), 1)
        (self.root / "incidents.php").write_text(
            source.replace(server.REVIEW_PIN_SHA256, TEST_DIGEST), encoding="utf-8"
        )
        with socket.socket() as sock:
            sock.bind((self.host, 0))
            self.port = sock.getsockname()[1]
        process = subprocess.Popen(
            [PHP, "-S", f"{self.host}:{self.port}", "-t", str(self.root)],
            env=dict(os.environ, INCIDENT_DATA_ROOT=str(self.root.parent)),
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
        self.addCleanup(process.wait, timeout=5)
        self.addCleanup(process.terminate)
        for _ in range(100):
            if process.poll() is not None:
                self.fail("PHP development server exited during startup")
            try:
                with socket.create_connection((self.host, self.port), timeout=0.1):
                    return
            except OSError:
                time.sleep(0.03)
        self.fail("PHP development server did not start")


if __name__ == "__main__":
    unittest.main()
