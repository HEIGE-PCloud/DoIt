"""Update the browser files and their SHA-256 pins together."""

import base64
import hashlib
import json
from pathlib import Path
import re
from urllib.request import urlopen

MANIFEST = Path(__file__).resolve().parents[1] / "assets/data/dependencies.json"


def download(url):
    with urlopen(url, timeout=60) as response:
        return response.read()


def update(name, package):
    metadata = json.loads(download(f"https://data.jsdelivr.com/v1/package/npm/{name}"))
    version = metadata["tags"]["latest"]
    if version == package["version"]:
        return

    print(f"{name}: {package['version']} -> {version}")
    base = f"https://cdn.jsdelivr.net/npm/{name}@{version}/"
    files = package["files"]
    if name == "katex":
        # The stylesheet determines which fonts belong to this release.
        files = {key: value for key, value in files.items() if not key.startswith("fonts/")}

    def pin(local, path):
        data = download(base + path)
        digest = base64.b64encode(hashlib.sha256(data).digest()).decode()
        files[local] = {"path": path, "integrity": "sha256-" + digest}
        return data

    for local, entry in list(files.items()):
        data = pin(local, entry["path"])
        if name == "katex" and local == "katex.min.css":
            css = data.decode()
            fonts = re.findall(r"""url\(["']?(fonts/[\w.-]+)["']?\)""", css)
            if not fonts or len(fonts) != css.count("url("):
                raise ValueError("Review changed KaTeX font references")
            for font in fonts:
                pin(font, "dist/" + font)

    package.update(version=version, files=files)


if __name__ == "__main__":
    manifest = json.loads(MANIFEST.read_text())
    for name, package in manifest.items():
        update(name, package)
    MANIFEST.write_text(json.dumps(manifest, indent=2, sort_keys=True) + "\n")
