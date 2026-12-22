"""Train the lightweight, explainable AI-text detector used by AI-Slop Firewall.

The model is a three-part ensemble:
  * word TF-IDF (1-2 grams) + logistic regression
  * character TF-IDF (3-4 grams) + logistic regression
  * handcrafted stylometry features + logistic regression
A tiny meta logistic regression combines the three probabilities.

Everything is exported to src/shared/model.js so the extension can run
offline in a content script. No network, no remote model, no telemetry.

Data:
  * HC3 (English, CC-BY-SA-4.0): https://huggingface.co/datasets/Hello-SimpleAI/HC3
  * CoAT (Russian, Apache-2.0): https://huggingface.co/datasets/RussianNLP/coat
  * MAGE test split (English OOD, Apache-2.0): https://huggingface.co/datasets/yaful/MAGE

Usage:
  D:\\ii\\.venv\\Scripts\\python.exe tools/train_model.py
"""
from __future__ import annotations

import hashlib
import html
import json
import math
import random
import re
from collections import Counter, defaultdict
from datetime import date
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    accuracy_score,
    brier_score_loss,
    confusion_matrix,
    f1_score,
    log_loss,
    precision_score,
    recall_score,
    roc_auc_score,
)
from sklearn.preprocessing import StandardScaler

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "tools" / "data"
SRC = ROOT / "src" / "shared"
DOCS = ROOT / "docs"
MODEL_JS = SRC / "model.js"
MODEL_JSON = DATA / "model.json"
METRICS_MD = DOCS / "METRICS.md"

SEED = 42
MIN_LEN = 24
MAX_LEN = 8000
HC3_TRAIN_ROWS = 9000
HC3_VAL_ROWS = 1200
HC3_TEST_ROWS = 1200
COAT_TRAIN_PER_CLASS = 8000
COAT_VAL_PER_CLASS = 1800
COAT_TEST_PER_CLASS = 3000
MAGE_SHORT_PER_CLASS = 1500
MAGE_MEDIUM_PER_CLASS = 3000
MAGE_LONG_PER_CLASS = 1500
MAGE_PER_CLASS = 4000

LEXICON = json.loads((ROOT / "tools" / "lexicon.json").read_text(encoding="utf-8"))

# ---------------------------------------------------------------------------
# Text normalization and features
# ---------------------------------------------------------------------------

WORD_RE = re.compile(r"[^\W\d_]+(?:['’][^\W\d_]+)*", re.UNICODE)
SENT_SPLIT_RE = re.compile(r"(?<=[.!?…])\s+|\n{2,}", re.UNICODE)
CONTRACTION_RE = re.compile(r"\b\w+['’](?:s|t|re|ve|ll|d|m)\b", re.IGNORECASE)
URL_RE = re.compile(r"https?://\S+|www\.\S+", re.IGNORECASE)
HASHTAG_RE = re.compile(r"(?<!\w)#[\w_]+", re.UNICODE)
MENTION_RE = re.compile(r"(?<!\w)@[\w_]+", re.UNICODE)
LIST_RE = re.compile(r"^\s*(?:[-*•]|\d+[.)])\s+", re.MULTILINE)
EMOJI_RE = re.compile("[\U0001F300-\U0001FAFF\u2600-\u27BF\u2B00-\u2BFF]")
PARAGRAPH_RE = re.compile(r"\n\s*\n", re.UNICODE)
PUNCT_CHARS = set(".,!?;:…—–-'\"«»()[]{}<>/\\|@#$%^&*_+=~`")


def clean_text(value: object) -> str:
    """Normalize text without destroying informal style.

    HC3 human answers have spaces before punctuation and split contractions
    ("do n't"). We remove those artifacts so the model cannot cheat by
    learning tokenizer noise. Newlines are preserved because lists and
    paragraph structure are useful style signals.
    """
    if not isinstance(value, str):
        return ""
    s = html.unescape(value)
    s = s.replace("\u00a0", " ").replace("\u200b", "").replace("\ufeff", "")
    s = s.replace("\r\n", "\n").replace("\r", "\n")
    s = re.sub(r"(\w+)\s+n['’]t\b", r"\1n't", s)
    s = re.sub(r"[ \t]+", " ", s)
    s = re.sub(r" *\n *", "\n", s)
    s = re.sub(r"\s+([,.;:!?%)\]])", r"\1", s)
    s = re.sub(r"([(\[])\s+", r"\1", s)
    s = re.sub(r"\s+([’'])", r"\1", s)
    s = re.sub(r"\n{3,}", "\n\n", s)
    s = re.sub(r" {2,}", " ", s)
    s = s.strip()
    if len(s) > MAX_LEN:
        s = s[:MAX_LEN].rstrip()
    return s


def count_occurrences(haystack: str, needle: str) -> int:
    if not needle:
        return 0
    count = 0
    start = 0
    while True:
        idx = haystack.find(needle, start)
        if idx < 0:
            break
        count += 1
        start = idx + len(needle)
    return count


def phrase_hits(text: str, phrases: list[str]) -> tuple[int, list[str]]:
    lowered = text.lower().replace("ё", "е")
    total = 0
    matched: list[str] = []
    for phrase in phrases:
        p = phrase.lower().replace("ё", "е")
        n = count_occurrences(lowered, p)
        if n:
            total += n
            matched.append(phrase)
    return total, matched


def word_hits(lower_words: list[str], words: list[str]) -> tuple[int, list[str]]:
    wanted = {w.lower().replace("ё", "е") for w in words}
    total = 0
    matched: list[str] = []
    for w in lower_words:
        if w in wanted:
            total += 1
            matched.append(w)
    return total, matched


def entropy(values: list[str]) -> float:
    if not values:
        return 0.0
    counts = Counter(values)
    n = len(values)
    return -sum((c / n) * math.log2(c / n) for c in counts.values())


STYLE_NAMES = [
    "char_len",
    "word_count",
    "sentence_count",
    "avg_sentence_len",
    "std_sentence_len",
    "cv_sentence_len",
    "avg_word_len",
    "type_token_ratio",
    "hapax_ratio",
    "comma_per_sentence",
    "semicolon_per_sentence",
    "colon_per_sentence",
    "dash_per_sentence",
    "question_ratio",
    "exclamation_ratio",
    "ellipsis_ratio",
    "uppercase_ratio",
    "digit_ratio",
    "emoji_per_100chars",
    "hashtag_per_100words",
    "mention_per_100words",
    "url_per_100words",
    "newline_ratio",
    "list_marker_ratio",
    "first_person_per_100words",
    "second_person_per_100words",
    "contraction_per_100words",
    "ai_phrase_per_100words",
    "human_marker_per_100words",
    "repetition_ratio",
    "stopword_ratio",
    "avg_paragraph_len",
    "char_entropy",
    "word_entropy",
    "punctuation_ratio",
    "capitalized_word_ratio",
    "all_caps_word_ratio",
    "question_sentence_ratio",
    "exclamation_sentence_ratio",
    "unique_bigram_ratio",
    "sentence_start_diversity",
    "adjacent_sentence_similarity",
    "sentence_len_entropy",
    "sentence_start_repetition",
    "unique_trigram_ratio",
    "long_word_ratio",
    "short_word_ratio",
    "comma_to_period_ratio",
    "parenthesis_per_sentence",
    "markdown_heading_ratio",
    "hedging_per_100words",
    "filler_per_100words",
    "typo_signal_per_100words",
    "lowercase_start_ratio",
    "no_terminal_punctuation_ratio",
    "repeated_punctuation_ratio",
    "avg_syllables_per_word",
    "readability_score",
    "content_word_repetition",
    "paragraph_count_log",
    "list_item_count_log",
]


VOWELS = set("aeiouyаеёиоуыэюя")


def count_markers(text: str, markers: list[str]) -> int:
    """Count single words with word boundaries, phrases as substrings."""
    lowered = text.lower().replace("ё", "е")
    total = 0
    for marker in markers:
        m = marker.lower().replace("ё", "е")
        if not m:
            continue
        if " " in m or "-" in m:
            total += count_occurrences(lowered, m)
        else:
            total += len(re.findall(r"(?<!\w)" + re.escape(m) + r"(?!\w)", lowered))
    return total


def syllables_in_word(word: str) -> int:
    return max(1, sum(1 for c in word.lower() if c in VOWELS))


def style_features(text: str) -> list[float]:
    """Return the 61 handcrafted features. Keep this in sync with features.js."""
    n_chars = max(1, len(text))
    words = WORD_RE.findall(text)
    lower_words = [w.lower().replace("ё", "е") for w in words]
    n_words = max(1, len(words))
    sentences = [s.strip() for s in SENT_SPLIT_RE.split(text) if s.strip()]
    if not sentences:
        sentences = [text.strip()] if text.strip() else [""]
    n_sent = max(1, len(sentences))
    sent_word_lens = [len(WORD_RE.findall(s)) for s in sentences]
    avg_sent_len = sum(sent_word_lens) / n_sent
    std_sent_len = float(np.std(sent_word_lens)) if len(sent_word_lens) > 1 else 0.0
    cv_sent_len = (std_sent_len / avg_sent_len) if avg_sent_len else 0.0

    counts = Counter(lower_words)
    bigrams = list(zip(lower_words, lower_words[1:]))
    first_words = [WORD_RE.findall(s)[0].lower() for s in sentences if WORD_RE.findall(s)]

    ai_phrases = LEXICON["aiPhrases"]["en"] + LEXICON["aiPhrases"]["ru"]
    ai_words = LEXICON["aiWords"]["en"] + LEXICON["aiWords"]["ru"]
    human_phrases = LEXICON["humanPhrases"]["en"] + LEXICON["humanPhrases"]["ru"]
    human_words = LEXICON["humanWords"]["en"] + LEXICON["humanWords"]["ru"]
    first_person = set(LEXICON["firstPerson"]["en"] + LEXICON["firstPerson"]["ru"])
    second_person = set(LEXICON["secondPerson"]["en"] + LEXICON["secondPerson"]["ru"])
    stopwords = set(LEXICON["stopwords"]["en"] + LEXICON["stopwords"]["ru"])

    ai_count, _ = phrase_hits(text, ai_phrases)
    ai_count += word_hits(lower_words, ai_words)[0]
    human_count, _ = phrase_hits(text, human_phrases)
    human_count += word_hits(lower_words, human_words)[0]

    n_letters = sum(1 for c in text if c.isalpha())
    n_upper = sum(1 for c in text if c.isupper())
    n_digits = sum(1 for c in text if c.isdigit())
    n_punct = sum(1 for c in text if c in PUNCT_CHARS)

    paragraphs = [p.strip() for p in PARAGRAPH_RE.split(text) if p.strip()] or [text]
    lines = text.splitlines() or [text]
    list_lines = sum(1 for line in lines if LIST_RE.match(line))

    trigrams = list(zip(lower_words, lower_words[1:], lower_words[2:]))
    content_words = [w for w in lower_words if w not in stopwords]
    content_counts = Counter(content_words)
    sentence_content_sets = []
    for s in sentences:
        sw = [w.lower().replace("ё", "е") for w in WORD_RE.findall(s)]
        sentence_content_sets.append(set(w for w in sw if w not in stopwords))
    sims = []
    for i in range(1, len(sentence_content_sets)):
        a, b = sentence_content_sets[i - 1], sentence_content_sets[i]
        union = a | b
        if union:
            sims.append(len(a & b) / len(union))
    adjacent_sim = sum(sims) / len(sims) if sims else 0.0
    sent_len_entropy = entropy(sent_word_lens) if len(sent_word_lens) > 1 else 0.0
    start_repetition = (1 - len(set(first_words)) / n_sent) if first_words else 0.0
    unique_trigram_ratio = (len(set(trigrams)) / len(trigrams)) if trigrams else 0.0
    long_word_ratio = sum(1 for w in words if len(w) >= 7) / n_words
    short_word_ratio = sum(1 for w in words if len(w) <= 3) / n_words
    comma_to_period = text.count(",") / max(1, text.count("."))
    parenthesis_per_sentence = (text.count("(") + text.count(")")) / n_sent
    heading_lines = sum(1 for line in lines if re.match(r"^\s*(?:#{1,6}\s|\*\*.+\*\*)", line))
    markdown_heading_ratio = heading_lines / max(1, len(lines))
    hedging = count_markers(text, LEXICON["hedging"]["en"] + LEXICON["hedging"]["ru"]) / n_words * 100
    fillers = count_markers(text, LEXICON["fillers"]["en"] + LEXICON["fillers"]["ru"]) / n_words * 100
    typo = 0
    typo += len(re.findall(r"([^\W\d_])\1{2,}", text, re.UNICODE | re.IGNORECASE))
    typo += len(re.findall(r"\b(?:dont|cant|wont|im|ive|youre|theyre|isnt|didnt|doesnt|couldnt|wouldnt|shouldnt)\b", text.lower()))
    typo += len(re.findall(r"(?<![^\W\d_])i(?![^\W\d_])", text))
    typo += len(re.findall(r"[,.;!?][^\W\d_]", text, re.UNICODE))
    typo += len(re.findall(r"[!?]{2,}", text))
    typo_per_100 = min(20.0, typo / n_words * 100)
    lowercase_start = sum(1 for s in sentences if s[:1].islower()) / n_sent
    no_terminal = sum(1 for s in sentences if not s.rstrip().endswith((".", "!", "?", "…"))) / n_sent
    repeated_punct = len(re.findall(r"[!?]{2,}", text)) / max(1, n_punct)
    total_syllables = sum(syllables_in_word(w) for w in words)
    avg_syllables = total_syllables / n_words
    readability = (
        206.835 - 1.015 * (len(words) / n_sent) - 84.6 * (total_syllables / n_words)
        if words else 0.0
    )
    content_repetition = (max(content_counts.values()) / len(content_words)) if content_counts else 0.0
    paragraph_count_log = math.log1p(len(paragraphs))
    list_item_count_log = math.log1p(list_lines)

    return [
        math.log1p(len(text)),
        math.log1p(len(words)),
        math.log1p(len(sentences)),
        avg_sent_len,
        std_sent_len,
        cv_sent_len,
        (sum(len(w) for w in words) / n_words),
        (len(counts) / n_words),
        (sum(1 for c in counts.values() if c == 1) / n_words),
        (text.count(",") / n_sent),
        (text.count(";") / n_sent),
        (text.count(":") / n_sent),
        (sum(text.count(c) for c in "-–—") / n_sent),
        (text.count("?") / n_sent),
        (text.count("!") / n_sent),
        (text.count("...") / n_sent),
        (n_upper / n_letters) if n_letters else 0.0,
        (n_digits / n_chars),
        (len(EMOJI_RE.findall(text)) / n_chars * 100),
        (len(HASHTAG_RE.findall(text)) / n_words * 100),
        (len(MENTION_RE.findall(text)) / n_words * 100),
        (len(URL_RE.findall(text)) / n_words * 100),
        (text.count("\n") / n_chars),
        (list_lines / max(1, len(lines))),
        (sum(1 for w in lower_words if w in first_person) / n_words * 100),
        (sum(1 for w in lower_words if w in second_person) / n_words * 100),
        (len(CONTRACTION_RE.findall(text)) / n_words * 100),
        (ai_count / n_words * 100),
        (human_count / n_words * 100),
        (max(counts.values()) / n_words) if counts else 0.0,
        (sum(1 for w in lower_words if w in stopwords) / n_words),
        (sum(len(p) for p in paragraphs) / len(paragraphs)),
        entropy(list(text)),
        entropy(lower_words),
        (n_punct / n_chars),
        (sum(1 for w in words if w[:1].isupper()) / n_words),
        (sum(1 for w in words if len(w) >= 2 and w.isupper() and any(c.isalpha() for c in w)) / n_words),
        (sum(1 for s in sentences if s.rstrip().endswith("?")) / n_sent),
        (sum(1 for s in sentences if s.rstrip().endswith("!")) / n_sent),
        (len(set(bigrams)) / len(bigrams)) if bigrams else 0.0,
        (len(set(first_words)) / n_sent) if first_words else 0.0,
        adjacent_sim,
        sent_len_entropy,
        start_repetition,
        unique_trigram_ratio,
        long_word_ratio,
        short_word_ratio,
        comma_to_period,
        parenthesis_per_sentence,
        markdown_heading_ratio,
        hedging,
        fillers,
        typo_per_100,
        lowercase_start,
        no_terminal,
        repeated_punct,
        avg_syllables,
        readability,
        content_repetition,
        paragraph_count_log,
        list_item_count_log,
    ]


# ---------------------------------------------------------------------------
# Dataset preparation
# ---------------------------------------------------------------------------


def load_hc3() -> list[dict]:
    path = DATA / "hc3_all.jsonl"
    if not path.exists():
        raise SystemExit(f"missing {path}; download HC3 all.jsonl first")
    rows: list[dict] = []
    with path.open(encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if line:
                rows.append(json.loads(line))
    return rows


def sample_hc3(rows: list[dict], n_rows: int, rng: random.Random, split_name: str) -> list[dict]:
    by_source: dict[str, list[dict]] = defaultdict(list)
    for row in rows:
        by_source[str(row.get("source", "unknown"))].append(row)

    sampled: list[dict] = []
    total = max(1, len(rows))
    for source, items in by_source.items():
        k = max(1, round(n_rows * len(items) / total))
        chosen = items[:]
        rng.shuffle(chosen)
        sampled.extend(chosen[: min(k, len(chosen))])
    rng.shuffle(sampled)
    sampled = sampled[:n_rows]

    out: list[dict] = []
    for row in sampled:
        for label, key in ((0, "human_answers"), (1, "chatgpt_answers")):
            answers = row.get(key) or []
            if not answers:
                continue
            text = clean_text(rng.choice(answers))
            if MIN_LEN <= len(text) <= MAX_LEN:
                out.append(
                    {
                        "text": text,
                        "label": label,
                        "lang": "en",
                        "source": f"hc3:{row.get('source', 'unknown')}:{split_name}",
                    }
                )
    return out


def _coat_frame(split: str) -> pd.DataFrame:
    path = DATA / f"coat_{split}.parquet"
    if not path.exists():
        raise SystemExit(f"missing {path}; download CoAT binary parquet first")
    df = pd.read_parquet(path, columns=["text", "label"])
    df = df.dropna(subset=["text", "label"])
    # The CoAT test split is unlabeled (-1). Only train/validation are usable.
    df = df[df["label"].isin([0, 1])]
    df["text"] = df["text"].map(clean_text)
    df = df[(df["text"].str.len() >= MIN_LEN) & (df["text"].str.len() <= MAX_LEN)]
    df = df.drop_duplicates(subset=["text"])
    return df


def load_coat_train_val(
    train_per_class: int, val_per_class: int, rng: random.Random
) -> tuple[list[dict], list[dict]]:
    df = _coat_frame("train")
    train: list[dict] = []
    val: list[dict] = []
    for label in (0, 1):
        sub = df[df["label"] == label]
        sub = sub.sample(frac=1.0, random_state=SEED + label).reset_index(drop=True)
        for i, text in enumerate(sub["text"].tolist()):
            item = {
                "text": text,
                "label": int(label),
                "lang": "ru",
                "source": "coat:train",
            }
            if i < train_per_class:
                train.append(item)
            elif i < train_per_class + val_per_class:
                val.append(item)
    rng.shuffle(train)
    rng.shuffle(val)
    return train, val


def load_coat_test(per_class: int, rng: random.Random) -> list[dict]:
    df = _coat_frame("valid")
    out: list[dict] = []
    for label in (0, 1):
        sub = df[df["label"] == label]
        if len(sub) > per_class:
            sub = sub.sample(n=per_class, random_state=SEED + label)
        for text in sub["text"].tolist():
            out.append(
                {
                    "text": text,
                    "label": int(label),
                    "lang": "ru",
                    "source": "coat:validation",
                }
            )
    rng.shuffle(out)
    return out


def dedupe_splits(splits: list[list[dict]]) -> tuple[list[list[dict]], int]:
    seen: set[str] = set()
    result: list[list[dict]] = []
    removed = 0
    for rows in splits:
        kept: list[dict] = []
        for row in rows:
            digest = hashlib.sha1(row["text"].encode("utf-8")).hexdigest()
            if digest in seen:
                removed += 1
                continue
            seen.add(digest)
            kept.append(row)
        result.append(kept)
    return result, removed


def load_mage_train(rng: random.Random) -> list[dict]:
    """Sample MAGE by length bands so short comments and long texts both appear."""
    path = DATA / "mage_train.csv"
    if not path.exists():
        return []
    quotas = {
        "short": MAGE_SHORT_PER_CLASS,
        "medium": MAGE_MEDIUM_PER_CLASS,
        "long": MAGE_LONG_PER_CLASS,
    }
    buckets: dict[tuple[int, str], list[tuple[str, str]]] = {}
    seen: dict[tuple[int, str], int] = {}
    for chunk in pd.read_csv(path, usecols=["text", "label", "src"], chunksize=20000):
        chunk = chunk.dropna(subset=["text", "label"])
        chunk = chunk[chunk["text"].astype(str).str.len().between(MIN_LEN, MAX_LEN)]
        for raw, original_label in zip(chunk["text"].astype(str), chunk["label"].astype(int)):
            label = 1 - original_label  # MAGE: 1 = human, 0 = machine
            if label not in (0, 1):
                continue
            size = len(raw)
            if size < 200:
                band = "short"
            elif size < 2500:
                band = "medium"
            else:
                band = "long"
            key = (label, band)
            seen[key] = seen.get(key, 0) + 1
            bucket = buckets.setdefault(key, [])
            item = (raw, f"mage:train:{band}")
            if len(bucket) < quotas[band]:
                bucket.append(item)
            else:
                j = rng.randrange(seen[key])
                if j < quotas[band]:
                    bucket[j] = item
    out: list[dict] = []
    for (label, band), items in buckets.items():
        for raw, source in items:
            text = clean_text(raw)
            if MIN_LEN <= len(text) <= MAX_LEN:
                out.append({"text": text, "label": label, "lang": "en", "source": source})
    rng.shuffle(out)
    print(f"mage train sample: {len(out):,} rows")
    for label, name in ((1, "AI"), (0, "Human")):
        counts = {band: len(buckets.get((label, band), [])) for band in quotas}
        print(f"  {name}: {counts}")
    return out


def load_raid_long() -> tuple[list[dict], list[dict], list[dict]]:
    """Long-form human/AI texts sampled from RAID train (MIT)."""
    path = DATA / "raid_long.jsonl"
    if not path.exists():
        print(f"warning: missing {path}; run tools/fetch_raid_long.py and tools/fetch_raid_human.py")
        return [], [], []
    rows: list[dict] = []
    for line in path.read_text(encoding="utf-8").splitlines():
        if not line.strip():
            continue
        item = json.loads(line)
        text = clean_text(str(item.get("text") or ""))
        if MIN_LEN <= len(text) <= MAX_LEN:
            rows.append(
                {
                    "text": text,
                    "label": int(item["label"] == "ai"),
                    "lang": "en",
                    "source": str(item.get("source") or "raid:long"),
                }
            )
    rng = random.Random(SEED + 1)
    rng.shuffle(rows)
    train_end = int(len(rows) * 0.70)
    val_end = int(len(rows) * 0.85)
    train = rows[:train_end]
    val = rows[train_end:val_end]
    test = rows[val_end:]
    print(f"raid long: {len(train)} train / {len(val)} val / {len(test)} test")
    return train, val, test


def load_oasst1() -> tuple[list[dict], list[dict], list[dict]]:
    """OpenAssistant OASST1 human prompts and assistant replies (Apache-2.0)."""
    path = DATA / "oasst1_sample.jsonl"
    if not path.exists():
        print(f"warning: missing {path}; run tools/fetch_oasst1.py")
        return [], [], []
    rows: list[dict] = []
    for line in path.read_text(encoding="utf-8").splitlines():
        if not line.strip():
            continue
        item = json.loads(line)
        text = clean_text(str(item.get("text") or ""))
        if MIN_LEN <= len(text) <= MAX_LEN:
            rows.append(
                {
                    "text": text,
                    "label": 1 if item.get("label") == "ai" else 0,
                    "lang": str(item.get("lang") or "en"),
                    "source": str(item.get("source") or "oasst1"),
                }
            )
    rng = random.Random(SEED + 2)
    rng.shuffle(rows)
    train_end = int(len(rows) * 0.70)
    val_end = int(len(rows) * 0.85)
    train = rows[:train_end]
    val = rows[train_end:val_end]
    test = rows[val_end:]
    print(f"oasst1: {len(train)} train / {len(val)} val / {len(test)} test")
    return train, val, test


def prepare_data() -> tuple[pd.DataFrame, pd.DataFrame, pd.DataFrame]:
    rng = random.Random(SEED)
    hc3_rows = load_hc3()
    hc3_rng = random.Random(SEED)
    hc3_rows = hc3_rows[:]
    hc3_rng.shuffle(hc3_rows)
    train_end = int(len(hc3_rows) * 0.70)
    val_end = int(len(hc3_rows) * 0.85)
    hc3_train_rows = hc3_rows[:train_end]
    hc3_val_rows = hc3_rows[train_end:val_end]
    hc3_test_rows = hc3_rows[val_end:]

    train = sample_hc3(hc3_train_rows, HC3_TRAIN_ROWS, rng, "train")
    val = sample_hc3(hc3_val_rows, HC3_VAL_ROWS, rng, "val")
    test = sample_hc3(hc3_test_rows, HC3_TEST_ROWS, rng, "test")

    coat_train, coat_val = load_coat_train_val(COAT_TRAIN_PER_CLASS, COAT_VAL_PER_CLASS, rng)
    train += coat_train
    val += coat_val
    test += load_coat_test(COAT_TEST_PER_CLASS, rng)
    train += load_mage_train(rng)
    raid_train, raid_val, raid_test = load_raid_long()
    train += raid_train
    val += raid_val
    test += raid_test
    oasst_train, oasst_val, oasst_test = load_oasst1()
    train += oasst_train
    val += oasst_val
    test += oasst_test

    (train, val, test), removed = dedupe_splits([train, val, test])
    rng.shuffle(train)
    rng.shuffle(val)
    rng.shuffle(test)

    cols = ["text", "label", "lang", "source"]
    df_train = pd.DataFrame(train, columns=cols)
    df_val = pd.DataFrame(val, columns=cols)
    df_test = pd.DataFrame(test, columns=cols)

    print(f"deduplicated across splits: {removed}")
    for name, df in (("train", df_train), ("val", df_val), ("test", df_test)):
        print(
            f"{name}: {len(df):,} rows | labels {df['label'].value_counts().to_dict()} "
            f"| langs {df['lang'].value_counts().to_dict()}"
        )
    return df_train, df_val, df_test


# ---------------------------------------------------------------------------
# Training and evaluation
# ---------------------------------------------------------------------------


def metrics(y_true: np.ndarray, probs: np.ndarray, threshold: float = 0.5) -> dict:
    if len(y_true) == 0 or len(set(np.asarray(y_true).tolist())) < 2:
        return {"n": int(len(y_true)), "accuracy": 0, "precision": 0, "recall": 0, "f1": 0, "roc_auc": 0.5, "brier": 0, "log_loss": 0, "threshold": threshold, "confusion": {"tn": 0, "fp": 0, "fn": 0, "tp": 0}}
    pred = (probs >= threshold).astype(int)
    tn, fp, fn, tp = confusion_matrix(y_true, pred, labels=[0, 1]).ravel().tolist()
    return {
        "n": int(len(y_true)),
        "accuracy": round(float(accuracy_score(y_true, pred)), 4),
        "precision": round(float(precision_score(y_true, pred, zero_division=0)), 4),
        "recall": round(float(recall_score(y_true, pred, zero_division=0)), 4),
        "f1": round(float(f1_score(y_true, pred, zero_division=0)), 4),
        "roc_auc": round(float(roc_auc_score(y_true, probs)), 4),
        "brier": round(float(brier_score_loss(y_true, probs)), 4),
        "log_loss": round(float(log_loss(y_true, np.clip(probs, 1e-6, 1 - 1e-6))), 4),
        "threshold": threshold,
        "confusion": {"tn": tn, "fp": fp, "fn": fn, "tp": tp},
    }


def three_class_summary(y_true: np.ndarray, probs: np.ndarray, ai_thr: float, human_thr: float) -> dict:
    labels = []
    for p in probs:
        if p >= ai_thr:
            labels.append("ai")
        elif p <= human_thr:
            labels.append("human")
        else:
            labels.append("unknown")
    labels = np.array(labels)
    ai_mask = labels == "ai"
    human_mask = labels == "human"
    unknown_mask = labels == "unknown"
    ai_true = y_true == 1
    human_true = y_true == 0
    return {
        "ai_threshold": ai_thr,
        "human_threshold": human_thr,
        "ai_share": round(float(ai_mask.mean()), 4),
        "unknown_share": round(float(unknown_mask.mean()), 4),
        "ai_precision": round(float((ai_true & ai_mask).sum() / max(1, ai_mask.sum())), 4),
        "ai_recall": round(float((ai_true & ai_mask).sum() / max(1, ai_true.sum())), 4),
        "human_precision": round(float((human_true & human_mask).sum() / max(1, human_mask.sum())), 4),
        "human_recall": round(float((human_true & human_mask).sum() / max(1, human_true.sum())), 4),
    }


def fit_base_models(df_train: pd.DataFrame, df_val: pd.DataFrame, df_test: pd.DataFrame):
    train_texts = df_train["text"].tolist()
    val_texts = df_val["text"].tolist()
    test_texts = df_test["text"].tolist()
    y_train = df_train["label"].to_numpy()
    y_val = df_val["label"].to_numpy()
    y_test = df_test["label"].to_numpy()

    print("fitting word TF-IDF...")
    word_vec = TfidfVectorizer(
        analyzer="word",
        token_pattern=r"(?u)\b\w\w+\b",
        ngram_range=(1, 2),
        max_features=8000,
        min_df=3,
        sublinear_tf=True,
        lowercase=True,
        dtype=np.float32,
    )
    xw_train = word_vec.fit_transform(train_texts)
    xw_val = word_vec.transform(val_texts)
    xw_test = word_vec.transform(test_texts)

    print("fitting char TF-IDF...")
    char_vec = TfidfVectorizer(
        analyzer="char",
        ngram_range=(3, 4),
        max_features=6000,
        min_df=4,
        sublinear_tf=True,
        lowercase=True,
        dtype=np.float32,
    )
    xc_train = char_vec.fit_transform(train_texts)
    xc_val = char_vec.transform(val_texts)
    xc_test = char_vec.transform(test_texts)

    print("extracting stylometry...")
    style_train = np.asarray([style_features(t) for t in train_texts], dtype=np.float32)
    style_val = np.asarray([style_features(t) for t in val_texts], dtype=np.float32)
    style_test = np.asarray([style_features(t) for t in test_texts], dtype=np.float32)
    scaler = StandardScaler()
    style_train_s = scaler.fit_transform(style_train).astype(np.float32)
    style_val_s = scaler.transform(style_val).astype(np.float32)
    style_test_s = scaler.transform(style_test).astype(np.float32)

    print(f"features: word={xw_train.shape[1]}, char={xc_train.shape[1]}, style={style_train.shape[1]}")

    def fit_lr(x, y, name):
        print(f"training {name}...")
        clf = LogisticRegression(
            C=1.0,
            solver="liblinear",
            max_iter=4000,
            class_weight="balanced",
            random_state=SEED,
        )
        clf.fit(x, y)
        return clf

    clf_word = fit_lr(xw_train, y_train, "word model")
    clf_char = fit_lr(xc_train, y_train, "char model")
    clf_style = fit_lr(style_train_s, y_train, "style model")

    p_word_val = clf_word.predict_proba(xw_val)[:, 1]
    p_char_val = clf_char.predict_proba(xc_val)[:, 1]
    p_style_val = clf_style.predict_proba(style_val_s)[:, 1]
    p_word_test = clf_word.predict_proba(xw_test)[:, 1]
    p_char_test = clf_char.predict_proba(xc_test)[:, 1]
    p_style_test = clf_style.predict_proba(style_test_s)[:, 1]

    meta_train = np.column_stack([p_word_val, p_char_val, p_style_val])
    meta_test = np.column_stack([p_word_test, p_char_test, p_style_test])
    print("training meta model...")
    meta = LogisticRegression(C=10.0, solver="lbfgs", max_iter=2000, random_state=SEED)
    meta.fit(meta_train, y_val)
    p_meta_test = meta.predict_proba(meta_test)[:, 1]
    p_meta_val = meta.predict_proba(meta_train)[:, 1]

    artifacts = {
        "word_vec": word_vec,
        "char_vec": char_vec,
        "scaler": scaler,
        "clf_word": clf_word,
        "clf_char": clf_char,
        "clf_style": clf_style,
        "meta": meta,
        "p_word_val": p_word_val,
        "p_char_val": p_char_val,
        "p_style_val": p_style_val,
        "p_word_test": p_word_test,
        "p_char_test": p_char_test,
        "p_style_test": p_style_test,
        "p_meta_val": p_meta_val,
        "p_meta_test": p_meta_test,
    }
    return artifacts, y_val, y_test


def load_mage() -> pd.DataFrame:
    path = DATA / "mage_test.csv"
    if not path.exists():
        return pd.DataFrame(columns=["text", "label", "lang", "source"])
    df = pd.read_csv(path, usecols=["text", "label", "src"])
    df = df.dropna(subset=["text", "label"])
    # MAGE uses 1 = human, 0 = machine. Flip to our convention (1 = AI).
    df["label"] = 1 - df["label"].astype(int)
    df["text"] = df["text"].map(clean_text)
    df = df[(df["text"].str.len() >= MIN_LEN) & (df["text"].str.len() <= MAX_LEN)]
    df = df.rename(columns={"src": "source"})
    df["lang"] = "en"
    df = df[["text", "label", "lang", "source"]]
    rng = random.Random(SEED)
    parts = []
    for label in (0, 1):
        sub = df[df["label"] == label].copy()
        if len(sub) > MAGE_PER_CLASS:
            sub = sub.sample(n=MAGE_PER_CLASS, random_state=SEED + label)
        parts.append(sub)
    out = pd.concat(parts, ignore_index=True)
    order = list(out.index)
    rng.shuffle(order)
    return out.loc[order].reset_index(drop=True)


def evaluate_ood(artifacts: dict, df: pd.DataFrame) -> dict:
    if df.empty:
        return {}
    texts = df["text"].tolist()
    y = df["label"].to_numpy()
    xw = artifacts["word_vec"].transform(texts)
    xc = artifacts["char_vec"].transform(texts)
    style = np.asarray([style_features(t) for t in texts], dtype=np.float32)
    style_s = artifacts["scaler"].transform(style).astype(np.float32)
    p = np.column_stack(
        [
            artifacts["clf_word"].predict_proba(xw)[:, 1],
            artifacts["clf_char"].predict_proba(xc)[:, 1],
            artifacts["clf_style"].predict_proba(style_s)[:, 1],
        ]
    )
    p_meta = artifacts["meta"].predict_proba(p)[:, 1]
    by_source = {}
    for source in sorted(df["source"].unique()):
        mask = (df["source"] == source).to_numpy()
        if mask.sum() >= 100 and len(set(y[mask].tolist())) == 2:
            by_source[str(source)] = metrics(y[mask], p_meta[mask])
    return {
        "overall": metrics(y, p_meta),
        "three_class": three_class_summary(y, p_meta, 0.65, 0.35),
        "by_source": by_source,
    }


def export_model(artifacts: dict, y_test: np.ndarray, ood: dict) -> dict:
    word_vec: TfidfVectorizer = artifacts["word_vec"]
    char_vec: TfidfVectorizer = artifacts["char_vec"]
    scaler: StandardScaler = artifacts["scaler"]
    clf_word: LogisticRegression = artifacts["clf_word"]
    clf_char: LogisticRegression = artifacts["clf_char"]
    clf_style: LogisticRegression = artifacts["clf_style"]
    meta: LogisticRegression = artifacts["meta"]

    def rounded(values, digits: int = 6):
        return [round(float(v), digits) for v in values]

    p_test = artifacts["p_meta_test"]
    overall = metrics(y_test, p_test)

    model = {
        "version": "0.4.11",
        "trainedAt": date.today().isoformat(),
        "languages": ["en", "ru"],
        "thresholds": {"ai": 0.65, "human": 0.35},
        "word": {
            "name": "word-tfidf",
            "ngramRange": [1, 2],
            "vocabulary": word_vec.get_feature_names_out().tolist(),
            "idf": rounded(word_vec.idf_),
            "coef": rounded(clf_word.coef_[0]),
            "intercept": round(float(clf_word.intercept_[0]), 6),
        },
        "char": {
            "name": "char-tfidf",
            "ngramRange": [3, 4],
            "vocabulary": char_vec.get_feature_names_out().tolist(),
            "idf": rounded(char_vec.idf_),
            "coef": rounded(clf_char.coef_[0]),
            "intercept": round(float(clf_char.intercept_[0]), 6),
        },
        "style": {
            "name": "stylometry",
            "names": STYLE_NAMES,
            "mean": rounded(scaler.mean_),
            "scale": rounded(scaler.scale_),
            "coef": rounded(clf_style.coef_[0]),
            "intercept": round(float(clf_style.intercept_[0]), 6),
        },
        "meta": {
            "coef": rounded(meta.coef_[0]),
            "intercept": round(float(meta.intercept_[0]), 6),
        },
        "metrics": {
            "test": overall,
            "threeClass": three_class_summary(y_test, p_test, 0.65, 0.35),
            "ood": ood,
        },
    }

    SRC.mkdir(parents=True, exist_ok=True)
    MODEL_JSON.write_text(json.dumps(model, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    MODEL_JS.write_text(
        "/* Auto-generated by tools/train_model.py. Do not edit by hand. */\n"
        "globalThis.AISlopModel = "
        + json.dumps(model, ensure_ascii=False, separators=(",", ":"))
        + ";\n",
        encoding="utf-8",
    )
    print(f"wrote {MODEL_JS} ({MODEL_JS.stat().st_size:,} bytes)")
    print(f"wrote {MODEL_JSON} ({MODEL_JSON.stat().st_size:,} bytes)")
    return model


def write_metrics(
    df_train: pd.DataFrame,
    df_val: pd.DataFrame,
    df_test: pd.DataFrame,
    artifacts: dict,
    y_val: np.ndarray,
    y_test: np.ndarray,
    ood: dict,
    model: dict,
) -> None:
    DOCS.mkdir(parents=True, exist_ok=True)
    p_word = artifacts["p_word_test"]
    p_char = artifacts["p_char_test"]
    p_style = artifacts["p_style_test"]
    p_meta = artifacts["p_meta_test"]

    def row(name: str, m: dict) -> str:
        return (
            f"| {name} | {m['accuracy']:.3f} | {m['precision']:.3f} | {m['recall']:.3f} | "
            f"{m['f1']:.3f} | {m['roc_auc']:.3f} | {m['brier']:.3f} |"
        )

    lines = [
        "# Метрики модели AI-Slop Firewall",
        "",
        f"Обучено: **{date.today().isoformat()}**. Версия модели: **0.4.11**.",
        "",
        "Модель — демонстрационный, объяснимый гибрид TF-IDF + стилометрия. "
        "Это не production-детектор и не «детектор лжи»: вероятность всегда приблизительна.",
        "",
        "## Данные",
        "",
        "| Сплит | Строк | Human | AI | EN | RU |",
        "|---|---:|---:|---:|---:|---:|",
    ]
    for name, df in (("train", df_train), ("validation", df_val), ("test", df_test)):
        lines.append(
            f"| {name} | {len(df):,} | {(df.label == 0).sum():,} | {(df.label == 1).sum():,} | "
            f"{(df.lang == 'en').sum():,} | {(df.lang == 'ru').sum():,} |"
        )
    lines += [
        "",
        "Источники: HC3 (English, CC-BY-SA-4.0), CoAT (Russian, Apache-2.0), "
        "MAGE train (English, Apache-2.0), RAID long-form sample (English, MIT) и "
        "OpenAssistant OASST1 (Apache-2.0), внутренние split 70/15/15 — добавлены "
        "для разнообразия длин, доменов и чатов. MAGE test и RAID test-split не входили "
        "в обучение и используются как held-out проверка.",
        "",
        "## Качество на тесте (порог 0.5)",
        "",
        "| Модель | Accuracy | Precision | Recall | F1 | ROC-AUC | Brier |",
        "|---|---:|---:|---:|---:|---:|---:|",
        row("Word TF-IDF", metrics(y_test, p_word)),
        row("Char TF-IDF", metrics(y_test, p_char)),
        row("Stylometry", metrics(y_test, p_style)),
        row("Ensemble (meta)", metrics(y_test, p_meta)),
        "",
        "## Трёхклассовый режим по умолчанию (AI ≥ 0.65, Human ≤ 0.35)",
        "",
    ]
    tc = three_class_summary(y_test, p_meta, 0.65, 0.35)
    lines += [
        f"- Доля «AI»: **{tc['ai_share']:.1%}**, доля «неизвестно»: **{tc['unknown_share']:.1%}**",
        f"- AI precision: **{tc['ai_precision']:.3f}**, AI recall: **{tc['ai_recall']:.3f}**",
        f"- Human precision: **{tc['human_precision']:.3f}**, Human recall: **{tc['human_recall']:.3f}**",
        "",
        "## По языкам",
        "",
        "| Язык | N | Accuracy | Precision | Recall | F1 | ROC-AUC |",
        "|---|---:|---:|---:|---:|---:|---:|",
    ]
    for lang, label in (("en", "English"), ("ru", "Russian")):
        mask = (df_test["lang"] == lang).to_numpy()
        if mask.sum() < 20 or len(set(y_test[mask].tolist())) < 2:
            continue
        m = metrics(y_test[mask], p_meta[mask])
        lines.append(
            f"| {label} | {m['n']:,} | {m['accuracy']:.3f} | {m['precision']:.3f} | "
            f"{m['recall']:.3f} | {m['f1']:.3f} | {m['roc_auc']:.3f} |"
        )

    if ood:
        lines += [
            "",
            "## Внешняя проверка: MAGE test (English, held-out)",
            "",
            "| Выборка | Accuracy | Precision | Recall | F1 | ROC-AUC | Brier |",
            "|---|---:|---:|---:|---:|---:|---:|",
            row("MAGE overall", ood["overall"]),
        ]
        for source, m in list(ood.get("by_source", {}).items())[:12]:
            lines.append(row(source, m))
        lines += [
            "",
            "MAGE-проверка показывает главное ограничение: стиль обучающих корпусов "
            "отличается от живых лент. Поэтому в продукте важны объяснения, "
            "белый список авторов и настраиваемая чувствительность.",
        ]

    lines += [
        "",
        "## Rule-layer и глубокий разбор",
        "",
        "Метрики выше — чистый ансамбль моделей. В UI есть дополнительный rule-слой: "
        "он мягко поднимает уверенность при 3+ AI-клише и снижает её при явных "
        "разговорных маркерах, не переопределяя уверенные решения. Глубокий разбор "
        "(профиль, 6 категорий, согласие моделей и предложения) — объяснительный слой; "
        "итоговая вероятность остаётся за ансамблем.",
        "",
        "## Калибровка и пороги",
        "",
        f"- Brier score ансамбля: **{metrics(y_test, p_meta)['brier']:.3f}** (меньше — лучше).",
        "- Порог 0.65 выбран для уменьшения ложных обвинений: всё, что между 0.35 и 0.65, "
        "показывается как «неизвестно».",
        "- В UI чувствительность сдвигает пороги: мягко 0.80/0.20, средне 0.65/0.35, "
        "агрессивно 0.55/0.45.",
        "",
        "## Ограничения",
        "",
        "- Модель обучена на ответах HC3 и новостях CoAT, а не на реальных лентах X/Reddit.",
        "- Короткие посты (< 6 слов) намеренно уводятся к «неизвестно»: стилометрии не хватает.",
        "- Глубокий разбор и sentence highlights — объяснительный слой; они не меняют итоговую вероятность.",
        "- Картинки, видео и боты используют отдельные правила и метаданные, а не эту модель.",
        "- DOM-селекторы платформ могут сломаться после редизайна; демо-стенд не зависит от них.",
        "- Ложные срабатывания неизбежны. Продукт не должен использоваться для травли или "
        "автоматических обвинений авторов.",
        "",
        "## Воспроизведение",
        "",
        "```bat",
        "D:\\ii\\.venv\\Scripts\\python.exe tools\\train_model.py",
        "```",
        "",
    ]
    METRICS_MD.write_text("\n".join(lines), encoding="utf-8")
    print(f"wrote {METRICS_MD}")


def main() -> None:
    print("preparing data...")
    df_train, df_val, df_test = prepare_data()
    artifacts, y_val, y_test = fit_base_models(df_train, df_val, df_test)

    print("evaluating...")
    p_meta = artifacts["p_meta_test"]
    for name, probs in (
        ("word", artifacts["p_word_test"]),
        ("char", artifacts["p_char_test"]),
        ("style", artifacts["p_style_test"]),
        ("ensemble", p_meta),
    ):
        m = metrics(y_test, probs)
        print(
            f"{name:9s} acc={m['accuracy']:.4f} f1={m['f1']:.4f} "
            f"auc={m['roc_auc']:.4f} brier={m['brier']:.4f}"
        )

    mage = load_mage()
    ood = evaluate_ood(artifacts, mage)
    if ood:
        print(f"OOD MAGE: acc={ood['overall']['accuracy']:.4f} auc={ood['overall']['roc_auc']:.4f}")

    model = export_model(artifacts, y_test, ood)
    write_metrics(df_train, df_val, df_test, artifacts, y_val, y_test, ood, model)
    print("done")


if __name__ == "__main__":
    main()
