"""Build a small local web holdout: 10 human + 10 AI texts from MAGE test.

This file is intentionally not part of the extension bundle. The source
dataset is Apache-2.0: https://huggingface.co/datasets/yaful/MAGE
"""
from __future__ import annotations

import json
import random
import re
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "tools" / "data"
SOURCE = DATA / "mage_test.csv"
OUT = DATA / "web_holdout.json"
SEED = 20261212
MIN_LEN = 180
MAX_LEN = 900


def pick(frame: pd.DataFrame, count: int, label: str, source: str, rng: random.Random) -> list[dict]:
    frame = frame.copy()
    frame["n"] = frame["text"].str.len()
    frame = frame[(frame["n"] >= MIN_LEN) & (frame["n"] <= MAX_LEN)].drop_duplicates("text")
    frame = frame.sample(count, random_state=rng.randint(0, 10**9))
    return [
        {
            "label": label,
            "source": source,
            "text": re.sub(r"\s+", " ", str(text)).strip(),
        }
        for text in frame["text"].tolist()
    ]


def main() -> None:
    df = pd.read_csv(SOURCE, usecols=["text", "label", "src"])
    rng = random.Random(SEED)
    picks: list[dict] = []
    picks += pick(df[(df["src"] == "cmv_human") & (df["label"] == 1)], 10, "human", "MAGE test / cmv_human", rng)
    for src in ("cmv_machine_specified_gpt-3.5-trubo", "cmv_machine_specified_text-davinci-003"):
        picks += pick(df[(df["src"] == src) & (df["label"] == 0)], 5, "ai", f"MAGE test / {src}", rng)
    OUT.write_text(json.dumps(picks, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"wrote {OUT} ({len(picks)} items)")
    for index, item in enumerate(picks, 1):
        print(f"{index:02d} {item['label']:5s} {len(item['text']):4d} {item['source']}")


if __name__ == "__main__":
    main()
