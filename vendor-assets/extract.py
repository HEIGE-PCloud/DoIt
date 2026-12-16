"""Build Hugo assets from the npm archives verified by Nix."""

import base64
import hashlib
import json
from pathlib import Path
import re
import tarfile

FILES = {
    "echarts": {
        "echarts.min.js": "dist/echarts.min.js",
        "macarons.min.js": "theme/macarons.js",
    },
    "katex": {
        "katex.min.js": "dist/katex.min.js",
        "katex.min.css": "dist/katex.min.css",
        "auto-render.min.js": "dist/contrib/auto-render.min.js",
        "copy-tex.min.js": "dist/contrib/copy-tex.min.js",
        "mhchem.min.js": "dist/contrib/mhchem.min.js",
    },
}


def sri(data, algorithm="sha256"):
    digest = hashlib.new(algorithm, data).digest()
    return algorithm + "-" + base64.b64encode(digest).decode()


def extract(name, version):
    files = FILES[name].copy()
    with tarfile.open(f"{name}.tgz", mode="r:gz") as archive:
        def read(path):
            return archive.extractfile("package/" + path).read()

        if name == "katex":
            css = read(files["katex.min.css"]).decode()
            fonts = re.findall(r'url\(["\']?(fonts/[\w.-]+)["\']?\)', css)
            if not fonts or len(fonts) != css.count("url("):
                raise SystemExit("Review changed KaTeX font references")
            files.update((font, "dist/" + font) for font in fonts)

        records = {}
        for local, remote in files.items():
            content = read(remote)
            records[local] = dict(path=remote, integrity=sri(content))
            target = Path("lib") / name / local
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(content)
    return dict(version=version, files=records)


pins = json.loads(Path("package.json").read_text())["dependencies"]
manifest = {name: extract(name, version) for name, version in pins.items()}
Path("dependencies.json").write_text(json.dumps(manifest, indent=2, sort_keys=True) + "\n")
