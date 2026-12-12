"""Generate src/shared/lexicon.js from tools/lexicon.json.

The JSON file is the single source of truth used by both the Python
training pipeline and the browser extension. Run this after editing it.
"""
from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "tools" / "lexicon.json"
TARGET = ROOT / "src" / "shared" / "lexicon.js"


def main() -> None:
    data = json.loads(SOURCE.read_text(encoding="utf-8"))
    payload = json.dumps(data, ensure_ascii=False, indent=2)
    TARGET.parent.mkdir(parents=True, exist_ok=True)
    TARGET.write_text(
        "/* Auto-generated from tools/lexicon.json. Do not edit by hand. */\n"
        "globalThis.AISlopLexicon = "
        + payload
        + ";\n",
        encoding="utf-8",
    )
    print(f"wrote {TARGET} ({TARGET.stat().st_size:,} bytes)")


if __name__ == "__main__":
    main()
