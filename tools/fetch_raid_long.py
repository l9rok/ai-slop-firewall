"""Fetch a small long-form human/AI sample from the public RAID benchmark.

RAID: https://huggingface.co/datasets/liamdugan/raid (MIT).
Raw texts stay in tools/data/ and are not committed.
"""
from __future__ import annotations

import json
import random
import re
import time
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "tools" / "data" / "raid_long.jsonl"
BASE = "https://datasets-server.huggingface.co/filter"
TOTAL = 202_370
PAGES = 30
PAGE_SIZE = 100
MIN_LEN = 2500
MAX_LEN = 8000
LIMIT_PER_LABEL = 220
SEED = 20261216


def fetch_page(offset: int) -> list[dict]:
    query = urllib.parse.urlencode(
        {
            "dataset": "liamdugan/raid",
            "config": "raid",
            "split": "train",
            "where": '"attack"=\'none\' AND "model"!=\'human\'',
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
    rng = random.Random(SEED)
    human: list[dict] = []
    ai: list[dict] = []
    seen: set[str] = set()
    offsets = [int(index * TOTAL / PAGES) for index in range(PAGES)]
    for number, offset in enumerate(offsets, 1):
        rows = fetch_page(offset)
        print(f"page {number}/{PAGES} offset={offset} rows={len(rows)}")
        for row in rows:
            if str(row.get("attack") or "none").lower() != "none":
                continue
            text = re.sub(r"[\u200b-\u200f\u202a-\u202e\ufeff]", "", str(row.get("generation") or "")).strip()
            if not (MIN_LEN <= len(text) <= MAX_LEN):
                continue
            if text in seen:
                continue
            domain = str(row.get("domain") or "unknown")
            if domain == "code":
                continue
            model = str(row.get("model") or "unknown")
            label = "human" if model == "human" else "ai"
            target = human if label == "human" else ai
            if len(target) >= LIMIT_PER_LABEL:
                continue
            seen.add(text)
            target.append(
                {
                    "text": text,
                    "label": label,
                    "lang": "en",
                    "source": f"raid:long:{domain}:{model}",
                }
            )
    rng.shuffle(human)
    rng.shuffle(ai)
    items = human + ai
    rng.shuffle(items)
    OUT.write_text("\n".join(json.dumps(item, ensure_ascii=False) for item in items) + "\n", encoding="utf-8")
    print(f"wrote {OUT}: human={len(human)} ai={len(ai)} total={len(items)}")
    for label, group in (("human", human), ("ai", ai)):
        domains: dict[str, int] = {}
        for item in group:
            domain = item["source"].split(":")[2]
            domains[domain] = domains.get(domain, 0) + 1
        print(label, domains)


if __name__ == "__main__":
    main()
