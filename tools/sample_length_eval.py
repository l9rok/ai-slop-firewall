"""Sample short comments and long texts from MAGE test for length-stratified checks."""
from __future__ import annotations

import json
import random
import re
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "tools" / "data"
SEED = 20261215

df = pd.read_csv(DATA / "mage_test.csv", usecols=["text", "label", "src"])
rng = random.Random(SEED)
human_src = "cmv_human"
ai_short_src = [
    "cmv_machine_specified_gpt-3.5-trubo",
    "cmv_machine_specified_text-davinci-003",
    "cmv_machine_specified_text-davinci-002",
    "cmv_machine_topical_gpt-3.5-trubo",
]
ai_long_src = [
    "cmv_machine_continuation_13B",
    "cmv_machine_continuation_30B",
    "cmv_machine_continuation_65B",
    "cmv_machine_continuation_opt_13b",
]


def pick(frame: pd.DataFrame, count: int, label: str, source: str, band: str) -> list[dict]:
    frame = frame.copy()
    frame["n"] = frame["text"].str.len()
    lo, hi = (24, 180) if band == "short" else (2500, 8000)
    frame = frame[(frame["n"] >= lo) & (frame["n"] <= hi)].drop_duplicates("text")
    if not len(frame):
        return []
    frame = frame.sample(min(count, len(frame)), random_state=rng.randint(0, 10**9))
    return [
        {"label": label, "band": band, "source": source, "text": re.sub(r"\s+", " ", str(text)).strip()}
        for text in frame["text"].tolist()
    ]


picks = pick(df[(df["src"] == human_src) & (df["label"] == 1)], 10, "human", human_src, "short")
picks += pick(df[(df["src"] == human_src) & (df["label"] == 1)], 10, "human", human_src, "long")
for band, sources in (("short", ai_short_src), ("long", ai_long_src)):
    for index, src in enumerate(sources):
        count = 3 if index < 2 else 2
        picks += pick(df[(df["src"] == src) & (df["label"] == 0)], count, "ai", src, band)

out = DATA / "web_length40.json"
out.write_text(json.dumps(picks, ensure_ascii=False, indent=2), encoding="utf-8")
print(f"wrote {out} ({len(picks)} items)")
for item in picks:
    print(item["band"], item["label"], len(item["text"]), item["source"])
