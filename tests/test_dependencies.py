"""Run with python3 tests/test_dependencies.py and Hugo on PATH."""

import base64
from functools import partial
import hashlib
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import shutil
import subprocess
import tempfile
import threading
import unittest


class Dependencies(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        mirror = self.root / "mirror"
        self.remote = mirror / "example@1.0.0/dist/test.js"
        self.remote.parent.mkdir(parents=True)
        self.local = self.root / "assets/lib/example/test.js"
        self.local.parent.mkdir(parents=True)
        self.output = self.root / "public/lib/example/test.js"
        self.content = b"console.log(42);"
        self.remote.write_bytes(self.content)

        handler = partial(SimpleHTTPRequestHandler, directory=mirror)
        server = ThreadingHTTPServer(("127.0.0.1", 0), handler)
        self.addCleanup(server.server_close)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        self.addCleanup(server.shutdown)
        base = f"http://127.0.0.1:{server.server_port}"
        (self.root / "hugo.toml").write_text(
            f'[params.dependencies]\nnpmBase = "{base}/"\n'
            f'[security.http]\nurls = ["^http://127[.]0[.]0[.]1:{server.server_port}/"]\n'
        )

        layouts = self.root / "layouts"
        parts = layouts / "_partials"
        parts.mkdir(parents=True)
        shutil.copy(Path(__file__).resolve().parents[1] / "layouts/_partials/dependency.html", parts)
        (layouts / "home.html").write_text(
            '{{ with partial "dependency.html" "lib/example/test.js" }}{{ .RelPermalink }}{{ end }}'
        )
        digest = base64.b64encode(hashlib.sha256(self.content).digest()).decode()
        record = dict(path="dist/test.js", integrity="sha256-" + digest)
        lock = dict(example=dict(version="1.0.0", files={"test.js": record}))
        manifest = self.root / "assets/data/dependencies.json"
        manifest.parent.mkdir()
        manifest.write_text(json.dumps(lock))

    def build(self, error=None):
        result = subprocess.run(
            ["hugo", "--cacheDir", str(self.root / "cache")],
            cwd=self.root, capture_output=True, text=True,
        )
        log = result.stdout + result.stderr
        if error:
            self.assertNotEqual(result.returncode, 0, log)
            self.assertIn(error, log)
            self.assertFalse(self.output.exists())
        else:
            self.assertEqual(result.returncode, 0, log)
            self.assertEqual(self.output.read_bytes(), self.content)

    def test_download(self):
        self.build()

    def test_missing(self):
        self.remote.unlink()
        self.build("missing dependency")

    def test_tampered_download(self):
        self.remote.write_bytes(b"unexpected")
        self.build("integrity mismatch")

    def test_local_first(self):
        self.remote.unlink()
        self.local.write_bytes(self.content)
        self.build()

    def test_tampered_local(self):
        self.local.write_bytes(b"unexpected")
        self.build("integrity mismatch")


if __name__ == "__main__":
    unittest.main()
