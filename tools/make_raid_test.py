"""Reproduce the RAID long train/val/test split and save the held-out test set."""
from __future__ import annotations

import json
import random
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "tools" / "data"
SEED = 42
MIN_LEN = 24
MAX_LEN = 8000


def clean(text: str) -> str:
    return " ".join(str(text).replace("\r", " ").split())


rows = []
for line in (DATA / "raid_long.jsonl").read_text(encoding="utf-8").splitlines():
    if not line.strip():
        continue
    item = json.loads(line)
    text = clean(item.get("text", ""))
    if MIN_LEN <= len(text) <= MAX_LEN:
        rows.append({"text": text, "label": item["label"], "band": "long", "source": item.get("source", "raid:long")})
rng = random.Random(SEED + 1)
rng.shuffle(rows)
train_end = int(len(rows) * 0.70)
val_end = int(len(rows) * 0.85)
test = rows[val_end:]
out = DATA / "raid_long_test.json"
out.write_text(json.dumps(test, ensure_ascii=False, indent=2), encoding="utf-8")
print(f"wrote {out}: {len(test)} items, human={sum(1 for x in test if x['label']=='human')}, ai={sum(1 for x in test if x['label']=='ai')}")
