"""Smoke-test the theme with stock Hugo on PATH and no Node or Sass."""
import os
from pathlib import Path
import re
import shutil
import struct
import subprocess
import tempfile
import zlib

THEME = Path(__file__).resolve().parents[1]


def png():
    """Create a tiny local PNG so Hugo must actually encode WebP."""
    def chunk(kind, data):
        return (struct.pack(">I", len(data)) + kind + data
                + struct.pack(">I", zlib.crc32(kind + data)))
    return (b"\x89PNG\r\n\x1a\n"
            + chunk(b"IHDR", struct.pack(">2I5B", 2, 2, 8, 2, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(b"\0\xff\0\0\0\xff\0" * 2))
            + chunk(b"IEND", b""))


def verify(site, output, hugo, env):
    command = [str(hugo), "--source", str(site), "--destination", str(output),
               "--panicOnWarning"]
    subprocess.run(command, env=env, check=True)
    for pattern in ("css/main*.css", "css/theme*.css", "css/custom*.css"):
        assert list(output.glob(pattern)), f"Missing {pattern}"
    post = next(output.glob("**/css-smoke/index.html"))
    html = post.read_text()
    assert re.search(r'srcset="[^"]*\.webp 800w', html), "Missing WebP srcset"
    assert re.search(r"/lib/aplayer/dark[^\s\"']*\.css", html), "Missing APlayer CSS"
    assert re.search(r"/lib/valine/valine[^\s\"']*\.css", html), "Missing Valine CSS"
    assert "id=\"valine\"" in html
    css = next(output.glob("css/shortcode-*.css")).read_text()
    assert "text-align:right" in css and re.search(r"(?:&\s*)?strong\{", css), css
    theme = next(output.glob("css/theme*.css")).read_text()
    assert "var(--code-font-family," in theme and ".dark" in theme
    custom = next(output.glob("css/custom*.css")).read_text()
    assert "--code-font-family:" in custom
    assert html.index("css/main") < html.index("css/theme") < html.index("css/custom")
    assert any(p.read_bytes()[8:12] == b"WEBP" for p in output.rglob("*.webp"))
    assert not list(output.rglob("*.scss"))


def main():
    binary = shutil.which("hugo")
    if not binary:
        raise SystemExit("Standard Hugo 0.170.0+ must be on PATH")
    with tempfile.TemporaryDirectory(prefix="doit-css-") as tmp:
        root = Path(tmp)
        site = root / "site"
        theme = site / "themes" / "DoIt"
        theme.parent.mkdir(parents=True)
        theme.symlink_to(THEME, target_is_directory=True)
        bin_dir = root / "bin"
        bin_dir.mkdir()
        hugo = bin_dir / "hugo"
        hugo.symlink_to(Path(binary).resolve())
        env = {**os.environ, "PATH": str(bin_dir), "HUGO_CACHEDIR": str(root / "cache")}
        (site / "hugo.toml").write_text("""baseURL = 'https://example.test/'
title = 'CSS smoke test'
theme = 'DoIt'
[params]
  version = '1.0.X'
  fingerprint = 'sha256'
[params.page.comment]
  enable = true
  [params.page.comment.valine]
    enable = true
    appId = 'test'
    appKey = 'test'
""")
        custom = site / "assets/css"
        custom.mkdir(parents=True)
        (custom / "custom.css").write_text(':root { --code-font-family: monospace; }')
        post = site / "content/posts/css-smoke"
        post.mkdir(parents=True)
        (post / "pixel.png").write_bytes(png())
        (post / "index.md").write_text("""+++
title = 'CSS smoke'
date = 2026-01-01
+++

{{< style "text-align: right; & strong { color: #00b1ff; }" >}}
A **nested style**.
{{< /style >}}

{{< music url="https://example.test/audio.mp3" name="Sample" >}}

{{< image src="pixel.png" optimise=true >}}
""")
        output = root / "public"
        verify(site, output, hugo, env)
        (custom / "_override.scss").write_text("$code-font-family: serif;")
        repeat = subprocess.run(
            [str(hugo), "--source", str(site), "--destination", str(output)],
            env=env, check=True, capture_output=True, text=True,
        )
        assert "doit-legacy-scss" in repeat.stdout + repeat.stderr
        print("Plain CSS, nested shortcode, APlayer, Valine, WebP and Sass migration warning passed.")


if __name__ == "__main__":
    main()
