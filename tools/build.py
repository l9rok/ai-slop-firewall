"""Build installable Chrome/Edge and Firefox packages.

Usage:
  D:\\ii\\.venv\\Scripts\\python.exe tools/build.py
"""
from __future__ import annotations

import json
import shutil
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "src"
DIST = ROOT / "dist"

TARGETS = [
    ("chrome", "manifest.chrome.json"),
    ("firefox", "manifest.firefox.json"),
    ("opera", "manifest.opera.json"),
]

REQUIRED = [
    "manifest.json",
    "background/background.js",
    "content/content.js",
    "content/adapters.js",
    "shared/model.js",
    "shared/lexicon.js",
    "shared/crypto.js",
    "shared/campaigns.js",
    "shared/utils.js",
    "shared/i18n.js",
    "shared/features.js",
    "shared/detector.js",
    "shared/storage.js",
    "shared/ui.js",
    "popup/popup.html",
    "popup/popup.js",
    "options/options.html",
    "options/options.js",
    "onboarding/onboarding.html",
    "onboarding/onboarding.js",
    "peer/peer.html",
    "peer/peer.js",
    "demo/index.html",
    "demo/demo.js",
    "demo/data.js",
    "assets/icons/icon16.png",
    "assets/icons/icon32.png",
    "assets/icons/icon48.png",
    "assets/icons/icon128.png",
]


def fail(message: str) -> None:
    print("BUILD FAILED: " + message)
    sys.exit(1)


def validate_manifest(path: Path) -> dict:
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except Exception as exc:
        fail(f"{path.name}: {exc}")
    if data.get("manifest_version") != 3:
        fail(f"{path.name}: manifest_version must be 3")
    if not data.get("name") or not data.get("version"):
        fail(f"{path.name}: name/version missing")
    return data


def validate_tree(target: Path) -> None:
    for relative in REQUIRED:
        if not (target / relative).exists():
            fail(f"missing {target.name}/{relative}")
    manifest = validate_manifest(target / "manifest.json")
    for script in manifest.get("content_scripts", []):
        for name in script.get("js", []):
            if not (target / name).exists():
                fail(f"manifest references missing script: {name}")
    for icon in manifest.get("icons", {}).values():
        if not (target / icon).exists():
            fail(f"manifest references missing icon: {icon}")


def zip_dir(source: Path, destination: Path) -> None:
    with zipfile.ZipFile(destination, "w", zipfile.ZIP_DEFLATED) as archive:
        for path in source.rglob("*"):
            if path.is_file():
                archive.write(path, path.relative_to(source).as_posix())


def main() -> None:
    if not (SRC / "shared" / "model.js").exists():
        fail("src/shared/model.js is missing; run tools/train_model.py first")
    if not (SRC / "shared" / "lexicon.js").exists():
        fail("src/shared/lexicon.js is missing; run tools/gen_lexicon_js.py first")

    if DIST.exists():
        shutil.rmtree(DIST)
    DIST.mkdir(parents=True)

    for name, manifest_name in TARGETS:
        manifest_path = SRC / manifest_name
        if not manifest_path.exists():
            fail(f"missing {manifest_path}")
        validate_manifest(manifest_path)
        target = DIST / name
        shutil.copytree(
            SRC,
            target,
            ignore=shutil.ignore_patterns("manifest.chrome.json", "manifest.firefox.json", "manifest.opera.json", "__pycache__"),
        )
        shutil.copy2(manifest_path, target / "manifest.json")
        validate_tree(target)
        archive = DIST / f"ai-slop-firewall-{name}.zip"
        zip_dir(target, archive)
        print(f"{name:8s} tree: {target}")
        print(f"{name:8s} zip:  {archive} ({archive.stat().st_size / 1024:.0f} KB)")

    readme = DIST / "README.txt"
    readme.write_text(
        "AI-Slop Firewall 0.4.12\n"
        "=====================\n\n"
        "CHROMIUM / EDGE\n"
        "1. Open edge://extensions or chrome://extensions.\n"
        "2. Enable Developer mode.\n"
        "3. Click 'Load unpacked' and choose the dist/chrome folder.\n\n"
        "FIREFOX\n"
        "1. Open about:debugging.\n"
        "2. Choose 'This Firefox' -> 'Load Temporary Add-on'.\n"
        "3. Select dist/firefox/manifest.json.\n\n"
        "OPERA / OPERA GX\n"
        "1. Open opera://extensions.\n"
        "2. Enable Developer mode.\n"
        "3. Click 'Load unpacked' and choose the dist/opera folder.\n"
        "4. Pin AI-Slop Firewall to the toolbar and click its icon.\n\n"
        "DEMO\n"
        "Open src/demo/index.html directly, or run demo.cmd and open\n"
        "http://127.0.0.1:8765/src/demo/index.html\n\n"
        "PRIVACY\n"
        "Content is analyzed locally. No text or images are uploaded.\n",
        encoding="utf-8",
    )
    print(f"wrote {readme}")
    print("BUILD OK")


if __name__ == "__main__":
    main()
