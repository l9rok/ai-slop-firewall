"""Fetch a small human/AI chat sample from OpenAssistant OASST1.

OASST1: https://huggingface.co/datasets/OpenAssistant/oasst1 (Apache-2.0).
Raw texts stay in tools/data/ and are not committed.
"""
from __future__ import annotations

import json
import re
import time
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "tools" / "data"
OUT = DATA / "oasst1_sample.jsonl"
BASE = "https://datasets-server.huggingface.co/rows"
TOTAL = 84_437
PAGES = 70
PAGE_SIZE = 100
MIN_LEN = 24
MAX_LEN = 2000
LIMIT_PER_LABEL = 3000
BAD_LABELS = ("pii", "not_appropriate", "hate_speech", "sexual_content", "violence")
BAD_TOXICITY = 0.5


def fetch_page(offset: int) -> list[dict]:
    query = urllib.parse.urlencode(
        {
            "dataset": "OpenAssistant/oasst1",
            "config": "default",
            "split": "train",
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


def allowed(row: dict) -> bool:
    if row.get("deleted") or row.get("synthetic") or not row.get("review_result"):
        return False
    if str(row.get("lang") or "") not in ("en", "ru"):
        return False
    labels = row.get("labels") or {}
    values = dict(zip(labels.get("name") or [], labels.get("value") or []))
    for name in BAD_LABELS:
        if float(values.get(name, 0)) > 0.5:
            return False
    toxic = row.get("detoxify") or {}
    for value in toxic.values():
        if float(value) > BAD_TOXICITY:
            return False
    return True


def main() -> None:
    human: list[dict] = []
    ai: list[dict] = []
    seen: set[str] = set()
    offsets = [int(index * TOTAL / PAGES) for index in range(PAGES)]
    for number, offset in enumerate(offsets, 1):
        rows = fetch_page(offset)
        print(f"page {number}/{PAGES} offset={offset} rows={len(rows)} human={len(human)} ai={len(ai)}")
        for row in rows:
            role = str(row.get("role") or "")
            if role not in ("prompter", "assistant") or not allowed(row):
                continue
            text = re.sub(r"[\u200b-\u200f\u202a-\u202e\ufeff]", "", str(row.get("text") or "")).strip()
            text = re.sub(r"\s+", " ", text)
            if not (MIN_LEN <= len(text) <= MAX_LEN) or text in seen:
                continue
            label = "human" if role == "prompter" else "ai"
            target = human if label == "human" else ai
            if len(target) >= LIMIT_PER_LABEL:
                continue
            seen.add(text)
            target.append(
                {
                    "text": text,
                    "label": label,
                    "lang": str(row.get("lang") or "en"),
                    "source": f"oasst1:{role}:{row.get('lang', 'en')}",
                }
            )
    # deterministic shuffle, then interleave to keep train ordering balanced
    items = human + ai
    items.sort(key=lambda item: (item["label"], item["text"]))
    OUT.write_text("\n".join(json.dumps(item, ensure_ascii=False) for item in items) + "\n", encoding="utf-8")
    print(f"wrote {OUT}: human={len(human)} ai={len(ai)} total={len(items)}")


if __name__ == "__main__":
    main()
