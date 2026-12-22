/* Shared helpers. Loaded before all other extension scripts. */
(function () {
  "use strict";

  const NS = (globalThis.AISlopUtils = globalThis.AISlopUtils || {});

  NS.MAX_TEXT = 2500;

  NS.clamp = function (value, min, max) {
    return Math.min(max, Math.max(min, value));
  };

  NS.sigmoid = function (x) {
    if (x >= 0) {
      const z = Math.exp(-x);
      return 1 / (1 + z);
    }
    const z = Math.exp(x);
    return z / (1 + z);
  };

  /**
   * Mirror of clean_text() in tools/train_model.py. Keep the two in sync.
   * Newlines, lists and informal punctuation are intentionally preserved.
   */
  NS.normalizeText = function (value) {
    if (typeof value !== "string") return "";
    let s = value;
    s = s.replace(/\u00a0/g, " ").replace(/\u200b/g, "").replace(/\ufeff/g, "");
    s = s.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
    s = s.replace(/([A-Za-z]+)\s+n['’]t\b/gi, "$1n't");
    s = s.replace(/[ \t]+/g, " ");
    s = s.replace(/ *\n */g, "\n");
    s = s.replace(/\s+([,.;:!?%)\]])/g, "$1");
    s = s.replace(/([(\[])\s+/g, "$1");
    s = s.replace(/\s+([’'])/g, "$1");
    s = s.replace(/\n{3,}/g, "\n\n");
    s = s.replace(/ {2,}/g, " ");
    s = s.trim();
    if (s.length > NS.MAX_TEXT) s = s.slice(0, NS.MAX_TEXT).trim();
    return s;
  };

  NS.hashText = function (text) {
    let hash = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) {
      hash ^= text.charCodeAt(i);
      hash = Math.imul(hash, 0x01000193) >>> 0;
    }
    return hash.toString(16).padStart(8, "0");
  };

  // Canonical tokens for duplicate/campaign checks. Links, mentions and
  // punctuation are stripped so reposted spam with a new URL still matches.
  NS.duplicateTokens = function (text) {
    let s = String(text || "").toLowerCase().replace(/ё/g, "е");
    s = s.replace(/https?:\/\/\S+|www\.\S+|t\.me\/\S+/g, " ");
    s = s.replace(/@[a-z0-9_]{2,}/g, " ");
    s = s.replace(/[^\p{L}\p{N}]+/gu, " ").trim();
    return s ? s.split(/\s+/) : [];
  };

  function fnv1a32(str, seed) {
    let hash = seed >>> 0;
    for (let i = 0; i < str.length; i++) {
      hash ^= str.charCodeAt(i);
      hash = Math.imul(hash, 0x01000193) >>> 0;
    }
    hash ^= hash >>> 16;
    hash = Math.imul(hash, 0x85ebca6b) >>> 0;
    hash ^= hash >>> 13;
    hash = Math.imul(hash, 0xc2b2ae35) >>> 0;
    hash ^= hash >>> 16;
    return hash >>> 0;
  }

  function simhashLane(items, seed) {
    const bits = new Int32Array(32);
    for (let i = 0; i < items.length; i++) {
      const h = fnv1a32(items[i], seed);
      for (let b = 0; b < 32; b++) bits[b] += ((h >>> b) & 1) ? 1 : -1;
    }
    let out = 0;
    for (let b = 0; b < 32; b++) if (bits[b] > 0) out |= (1 << b);
    return out >>> 0;
  }

  // 8 of 64 bits still gives a negligible false-collision rate for 8+ word
  // texts while tolerating a few edited words in copy-paste campaigns.
  NS.NEAR_DUPLICATE_DISTANCE = 8;

  NS.hamming32 = function (a, b) {
    let x = ((a >>> 0) ^ (b >>> 0)) >>> 0;
    x = x - ((x >>> 1) & 0x55555555);
    x = (x & 0x33333333) + ((x >>> 2) & 0x33333333);
    return (((x + (x >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
  };

  // 64-bit SimHash (two 32-bit lanes) over word trigrams. Texts shorter than
  // eight words are not fingerprinted: "Согласен" or "thanks, great post" are
  // too common to treat as coordinated copies.
  NS.duplicateSignature = function (text) {
    const tokens = NS.duplicateTokens(text);
    const key = tokens.join(" ");
    const signature = { tokens: tokens.length, key: key, eligible: tokens.length >= 8, h1: 0, h2: 0 };
    if (!signature.eligible) return signature;
    const shingles = [];
    for (let i = 0; i <= tokens.length - 3; i++) {
      shingles.push(tokens[i] + " " + tokens[i + 1] + " " + tokens[i + 2]);
    }
    signature.h1 = simhashLane(shingles, 0x811c9dc5);
    signature.h2 = simhashLane(shingles, 0x9e3779b9);
    return signature;
  };

  // P2P trust: recent signed labels weigh more; old votes fade and expire.
  NS.peerVoteWeight = function (vote, now) {
    const ts = Number(vote && vote.ts || 0);
    if (!ts) return 0;
    const ageDays = Math.max(0, ((typeof now === "number" ? now : Date.now()) - ts) / 86400000);
    if (ageDays > 365) return 0;
    return Math.max(0.25, 1 - ageDays / 180);
  };

  NS.peerConsensus = function (entry, now) {
    const e = entry || {};
    const votes = Array.isArray(e.votes) && e.votes.length
      ? e.votes
      : (e.peerId || e.label ? [{ peerId: e.peerId || "legacy", label: e.label, ts: e.ts }] : []);
    const ts = typeof now === "number" ? now : Date.now();
    let aiWeight = 0;
    let humanWeight = 0;
    votes.forEach(function (vote) {
      const weight = NS.peerVoteWeight(vote, ts);
      if (vote && vote.label === "ai") aiWeight += weight;
      else if (vote && vote.label === "human") humanWeight += weight;
    });
    const total = aiWeight + humanWeight;
    if (!total) return { label: "", conflict: false, aiWeight: 0, humanWeight: 0, votes: 0 };
    const majority = Math.max(aiWeight, humanWeight);
    const minority = Math.min(aiWeight, humanWeight);
    const conflict = minority > 0 && minority / majority >= 0.34;
    return {
      label: aiWeight >= humanWeight ? "ai" : "human",
      conflict: conflict,
      aiWeight: Math.round(aiWeight * 100) / 100,
      humanWeight: Math.round(humanWeight * 100) / 100,
      votes: votes.length
    };
  };

  NS.detectLang = function (text) {
    const cyr = (text.match(/[\u0400-\u04FF]/g) || []).length;
    const lat = (text.match(/[A-Za-z]/g) || []).length;
    if (cyr === 0 && lat === 0) return "en";
    return cyr >= lat * 0.45 ? "ru" : "en";
  };

  NS.formatPercent = function (value) {
    return Math.round(NS.clamp(value, 0, 1) * 100) + "%";
  };

  NS.escapeHtml = function (value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  };

  NS.escapeAttr = function (value) {
    return NS.escapeHtml(value).replace(/`/g, "&#96;");
  };

  NS.unique = function (items) {
    return Array.from(new Set(items.filter(Boolean)));
  };

  NS.truncate = function (text, max) {
    if (!text) return "";
    return text.length <= max ? text : text.slice(0, max - 1).trimEnd() + "…";
  };

  NS.debounce = function (fn, wait) {
    let timer = null;
    return function () {
      const args = arguments;
      const ctx = this;
      clearTimeout(timer);
      timer = setTimeout(function () {
        timer = null;
        fn.apply(ctx, args);
      }, wait);
    };
  };

  NS.throttle = function (fn, wait) {
    let last = 0;
    let timer = null;
    return function () {
      const args = arguments;
      const ctx = this;
      const now = Date.now();
      const remaining = wait - (now - last);
      if (remaining <= 0) {
        clearTimeout(timer);
        timer = null;
        last = now;
        fn.apply(ctx, args);
      } else if (!timer) {
        timer = setTimeout(function () {
          last = Date.now();
          timer = null;
          fn.apply(ctx, args);
        }, remaining);
      }
    };
  };

  NS.isVisible = function (el) {
    if (!el || !el.isConnected) return false;
    const rect = el.getBoundingClientRect();
    if (rect.width < 4 || rect.height < 4) return false;
    const style = window.getComputedStyle(el);
    return style.display !== "none" && style.visibility !== "hidden" && Number(style.opacity) > 0.01;
  };

  NS.getDomain = function (url) {
    try {
      return new URL(url, location.href).hostname.replace(/^www\./, "");
    } catch (_) {
      return "";
    }
  };

  NS.absoluteUrl = function (url) {
    try {
      return new URL(url, location.href).href;
    } catch (_) {
      return url || "";
    }
  };

  NS.parseAgeDays = function (value) {
    if (!value) return null;
    if (typeof value === "number" && isFinite(value)) return Math.max(0, value);
    const s = String(value).toLowerCase();
    const now = new Date();

    if (/^\d{10,13}$/.test(s)) {
      const ms = s.length === 13 ? Number(s) : Number(s) * 1000;
      return Math.max(0, Math.round((Date.now() - ms) / 86400000));
    }
    if (/^\d{4}-\d{2}-\d{2}t/.test(s)) {
      const parsed = new Date(s);
      if (!isNaN(parsed.getTime())) return Math.max(0, Math.round((now - parsed) / 86400000));
    }

    const monthNames = {
      jan: 0, january: 0, feb: 1, february: 1, mar: 2, march: 2, apr: 3, april: 3,
      may: 4, jun: 5, june: 5, jul: 6, july: 6, aug: 7, august: 7, sep: 8, sept: 8,
      september: 8, oct: 9, october: 9, nov: 10, november: 10, dec: 11, december: 11,
      янв: 0, января: 0, фев: 1, февраля: 1, мар: 2, марта: 2, апр: 3, апреля: 3,
      мая: 4, июн: 5, июня: 5, июл: 6, июля: 6, авг: 7, августа: 7, сен: 8, сентября: 8,
      окт: 9, октября: 9, ноя: 10, ноября: 10, дек: 11, декабря: 11
    };

    // Absolute date: "21 июн. 2018 г.", "Jun 21, 2018", "Joined March 2020".
    const dayMonth = s.match(/(\d{1,2})\s+([a-zа-яё]+)\.?\s+(\d{4})/i);
    if (dayMonth) {
      const m = monthNames[dayMonth[2]];
      if (m !== undefined) {
        const d = new Date(Number(dayMonth[3]), m, Number(dayMonth[1]));
        return Math.max(0, Math.round((now - d) / 86400000));
      }
    }
    const monthDay = s.match(/([a-zа-яё]+)\.?\s+(\d{1,2}),?\s+(\d{4})/i);
    if (monthDay) {
      const m = monthNames[monthDay[1]];
      if (m !== undefined) {
        const d = new Date(Number(monthDay[3]), m, Number(monthDay[2]));
        return Math.max(0, Math.round((now - d) / 86400000));
      }
    }
    const monthMatch = s.match(/([a-zа-яё]+)\s+(\d{4})/i);
    if (monthMatch) {
      const m = monthNames[monthMatch[1]];
      if (m !== undefined) {
        const d = new Date(Number(monthMatch[2]), m, 1);
        return Math.max(0, Math.round((now - d) / 86400000));
      }
    }
    const numericDate = s.match(/(\d{1,2})[./](\d{1,2})[./](\d{4})/);
    if (numericDate) {
      const d = new Date(Number(numericDate[3]), Number(numericDate[2]) - 1, Number(numericDate[1]));
      return Math.max(0, Math.round((now - d) / 86400000));
    }

    // Relative age: "3d", "2 hours ago", "5 минут назад", "1y"
    const rel = s.match(/(\d+)\s*(second|sec|minute|min|hour|hr|day|week|month|year|s|m|h|d|w|y|сек|мин|час|ч|дн|день|недел|нед|мес|год|лет|г)/i);
    if (rel) {
      const n = Number(rel[1]);
      const unit = rel[2].toLowerCase();
      if (/^(second|sec|s|сек)/.test(unit)) return n / 86400;
      if (/^(minute|min|m|мин)/.test(unit)) return n / 1440;
      if (/^(hour|hr|h|час|ч)/.test(unit)) return n / 24;
      if (/^(day|d|дн|день)/.test(unit)) return n;
      if (/^(week|w|недел|нед)/.test(unit)) return n * 7;
      if (/^(month|мес)/.test(unit)) return n * 30;
      if (/^(year|y|год|лет|г)/.test(unit)) return n * 365;
    }
    if (/today|сегодня/.test(s)) return 0.5;
    if (/yesterday|вчера/.test(s)) return 1;
    return null;
  };

  NS.formatAgeDays = function (days) {
    if (days == null) return "";
    if (days < 1) return "< 1 дня";
    if (days < 30) return Math.round(days) + " дн.";
    if (days < 365) return Math.round(days / 30) + " мес.";
    return (days / 365).toFixed(1).replace(".0", "") + " г.";
  };

  NS.parseCount = function (value) {
    if (typeof value === "number" && isFinite(value)) return Math.max(0, Math.round(value));
    const text = String(value || "").replace(/\u00a0/g, " ").trim();
    const match = text.match(/(\d[\d\s.,]*)\s*(billion|million|тыс\.?|млн|млрд|bn|k|m|b)?/i);
    if (!match) return null;
    let num = match[1].replace(/\s+/g, "");
    const unit = String(match[2] || "").toLowerCase();
    if (num.indexOf(",") !== -1 && num.indexOf(".") !== -1) {
      num = num.replace(/,/g, "");
    } else if (num.indexOf(",") !== -1) {
      const after = num.split(",").pop();
      if (!unit && after.length === 3) num = num.replace(/,/g, "");
      else num = num.replace(",", ".");
    }
    let n = Number(num);
    if (!isFinite(n)) return null;
    if (/^(тыс|k)/.test(unit)) n *= 1000;
    else if (/^(млн|million|m)/.test(unit)) n *= 1000000;
    else if (/^(млрд|billion|bn|b)/.test(unit)) n *= 1000000000;
    return Math.round(n);
  };

  NS.parseChannelStats = function (text) {
    const body = String(text || "");
    const sub = body.match(/((?:[0-9][0-9\s\u00a0.,]*)\s*(?:тыс\.?|млн|млрд|billion|million|bn|k|m|b)?)\s*(?:подписчик[а-яё]*|subscribers?)/iu);
    const vid = body.match(/((?:[0-9][0-9\s\u00a0.,]*)\s*(?:тыс\.?|млн|млрд|billion|million|bn|k|m|b)?)\s*(?:видео|ролик[а-яё]*|videos?)/iu);
    return {
      subscribers: sub ? NS.parseCount(sub[1]) : null,
      videoCount: vid ? NS.parseCount(vid[1]) : null
    };
  };

  NS.HOVER_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

  NS.hoverCacheFresh = function (entry, now) {
    const ts = Number(entry && entry.hoverFetchedAt || 0);
    if (!ts) return false;
    const t = typeof now === "number" ? now : Date.now();
    return t - ts < NS.HOVER_CACHE_TTL_MS;
  };

  NS.parseRedditHoverCard = function (html) {
    let text = "";
    try {
      if (typeof DOMParser !== "undefined") {
        const doc = new DOMParser().parseFromString(String(html || ""), "text/html");
        const card = doc.querySelector('[data-testid="user-hover-card"], .user-hover-card');
        const node = card || doc.body;
        text = node ? (node.innerText || node.textContent || "") : "";
      }
    } catch (_) {}
    if (!text) text = String(html || "");
    const dateMatch = text.match(/(\d{1,2}\s+[a-zа-яё]+\.?\s+\d{4}(?:\s*г\.?)?)/i) ||
      text.match(/([a-zа-яё]+\.?\s+\d{1,2},?\s+\d{4})/i) ||
      text.match(/(\d{1,2}[./]\d{1,2}[./]\d{4})/);
    const post = text.match(/((?:[0-9]{1,3}(?:[ \u00a0][0-9]{3})+|[0-9][0-9.,]*))\s*(?:Карма за публикации|Post karma)/i);
    const comment = text.match(/((?:[0-9]{1,3}(?:[ \u00a0][0-9]{3})+|[0-9][0-9.,]*))\s*(?:Карма за комментарии|Comment karma)/i);
    return {
      ageDays: dateMatch ? NS.parseAgeDays(dateMatch[1]) : null,
      postKarma: post ? NS.parseCount(post[1]) : null,
      commentKarma: comment ? NS.parseCount(comment[1]) : null
    };
  };

  NS.isPromotedText = function (text) {
    const s = (text || "").toLowerCase();
    return /(^|\n)\s*(promoted|sponsored|реклама|промо|advertisement)\s*($|\n)/i.test(s);
  };

  NS.downloadJSON = function (filename, data) {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  NS.readJSONFile = function (file) {
    return new Promise(function (resolve, reject) {
      const reader = new FileReader();
      reader.onload = function () {
        try {
          resolve(JSON.parse(String(reader.result)));
        } catch (err) {
          reject(err);
        }
      };
      reader.onerror = function () {
        reject(reader.error || new Error("read error"));
      };
      reader.readAsText(file, "utf-8");
    });
  };

  NS.makeId = function (prefix) {
    return (prefix || "id") + "-" + Math.random().toString(36).slice(2, 10);
  };

  NS.formatNumber = function (value) {
    return new Intl.NumberFormat("ru-RU").format(value || 0);
  };

  NS.now = function () {
    return Date.now();
  };
})();
