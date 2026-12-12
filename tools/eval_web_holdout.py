"""Render a local browser page that evaluates the detector on web_holdout.json."""
from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "tools" / "data" / "web_holdout.json"
OUT = Path(sys.argv[2]) if len(sys.argv) > 2 else ROOT / "web-holdout.local.html"

items = json.loads(DATA.read_text(encoding="utf-8"))
OUT.write_text(
    """<!doctype html>
<html lang="ru"><head><meta charset="utf-8"><title>Web holdout</title>
<style>body{font:13px system-ui;background:#0b0f14;color:#e5e7eb;padding:20px}table{border-collapse:collapse;width:100%;max-width:1100px}td,th{border-bottom:1px solid #24303d;padding:6px;vertical-align:top;text-align:left}th{color:#8b98a9;font-size:10px;text-transform:uppercase}.ok{color:#22c55e;font-weight:700}.bad{color:#f87171;font-weight:700}.muted{color:#8b98a9}</style>
</head><body>
<div id="summary">running</div>
<table><thead><tr><th>#</th><th>True</th><th>Pred</th><th>Score</th><th>Result</th><th>Source</th><th>Text</th></tr></thead><tbody id="rows"></tbody></table>
<script src="src/shared/lexicon.js"></script>
<script src="src/shared/model.js"></script>
<script src="src/shared/utils.js"></script>
<script src="src/shared/features.js"></script>
<script src="src/shared/detector.js"></script>
<script>
(function(){
  const DATA = __DATA__;
  const D = globalThis.AISlopDetector;
  const rows = document.getElementById("rows");
  let strict = 0, humanOk = 0, aiOk = 0, humanTotal = 0, aiTotal = 0, humanAsAi = 0, aiAsHuman = 0;
  const out = DATA.map(function(item, index){
    const r = D.analyze({ text: item.text, settings: { sensitivity: 60, detectBots: true, detectImages: true } });
    const ok = r.label === item.label;
    if (ok) strict++;
    if (item.label === "human") humanTotal++;
    if (item.label === "ai") aiTotal++;
    if (item.label === "human" && r.label === "human") humanOk++;
    if (item.label === "ai" && r.label === "ai") aiOk++;
    if (item.label === "human" && r.label === "ai") humanAsAi++;
    if (item.label === "ai" && r.label === "human") aiAsHuman++;
    const tr = document.createElement("tr");
    tr.innerHTML = "<td>" + (index + 1) + "</td><td>" + item.label + "</td><td>" + r.label + "</td><td>" +
      Math.round(r.score * 100) + "%</td><td class='" + (ok ? "ok" : "bad") + "'>" + (ok ? "PASS" : "FAIL") +
      "</td><td class='muted'>" + item.source + "</td><td>" + item.text.slice(0, 220) + "…</td>";
    rows.appendChild(tr);
    return { index: index + 1, label: item.label, pred: r.label, score: r.score, reasons: r.reasons.map(function(x){return x.kind + ":" + x.side;}) };
  });
  document.getElementById("summary").textContent = "strict " + strict + "/" + DATA.length + " · human " + humanOk + "/" + humanTotal + " · AI " + aiOk + "/" + aiTotal;
  document.body.setAttribute("data-accuracy", String(strict) + "/" + DATA.length);
  document.body.setAttribute("data-human-ok", String(humanOk));
  document.body.setAttribute("data-ai-ok", String(aiOk));
  document.body.setAttribute("data-human-as-ai", String(humanAsAi));
  document.body.setAttribute("data-ai-as-human", String(aiAsHuman));
  document.body.setAttribute("data-results", JSON.stringify(out));
  document.body.setAttribute("data-done", "1");
})();
</script>
</body></html>""".replace("__DATA__", json.dumps(items, ensure_ascii=False)),
    encoding="utf-8",
)
print(f"wrote {OUT}")
