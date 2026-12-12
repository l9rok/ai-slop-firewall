"""Fetch long human texts from RAID using the dataset viewer filter endpoint."""
from __future__ import annotations

import json
import random
import re
import time
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "tools" / "data"
BASE = "https://datasets-server.huggingface.co/filter"
TOTAL = 66676
PAGES = 30
PAGE_SIZE = 100
MIN_LEN = 2500
MAX_LEN = 8000
SEED = 20261217


def fetch_page(offset: int) -> list[dict]:
    query = urllib.parse.urlencode(
        {
            "dataset": "liamdugan/raid",
            "config": "raid",
            "split": "train",
            "where": '"model"=\'human\'',
            "offset": offset,
            "length": PAGE_SIZE,
        }
    )
    url = BASE + "?" + query
    for attempt in range(3):
        try:
            with urllib.request.urlopen(url, timeout=60) as response:
                payload = json.loads(response.read().decode("utf-8"))
            return [row["row"] for row in payload.get("rows", [])]
        except Exception as exc:  # noqa: BLE001
            print("retry", offset, exc)
            time.sleep(2 + attempt * 2)
    return []


def main() -> None:
    existing = []
    path = DATA / "raid_long.jsonl"
    if path.exists():
        existing = [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines() if line.strip()]
    seen = {item["text"] for item in existing}
    human = [item for item in existing if item["label"] == "human"]
    ai = [item for item in existing if item["label"] == "ai"]
    rng = random.Random(SEED)
    offsets = [int(index * TOTAL / PAGES) for index in range(PAGES)]
    for number, offset in enumerate(offsets, 1):
        rows = fetch_page(offset)
        print(f"page {number}/{PAGES} offset={offset} rows={len(rows)} human={len(human)}")
        for row in rows:
            if str(row.get("attack") or "none").lower() != "none":
                continue
            text = re.sub(r"[\u200b-\u200f\u202a-\u202e\ufeff]", "", str(row.get("generation") or "")).strip()
            if not (MIN_LEN <= len(text) <= MAX_LEN) or text in seen:
                continue
            if len(human) >= 220:
                continue
            seen.add(text)
            human.append(
                {
                    "text": text,
                    "label": "human",
                    "lang": "en",
                    "source": f"raid:long:{row.get('domain', 'unknown')}:human",
                }
            )
    items = human + ai
    rng.shuffle(items)
    path.write_text("\n".join(json.dumps(item, ensure_ascii=False) for item in items) + "\n", encoding="utf-8")
    print(f"wrote {path}: human={len(human)} ai={len(ai)} total={len(items)}")


if __name__ == "__main__":
    main()
