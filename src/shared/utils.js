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

    // Absolute date: "Joined March 2020", "сентябрь 2020 г."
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
    const rel = s.match(/(\d+)\s*(second|sec|minute|min|hour|hr|day|week|month|year|s|m|h|d|w|y|сек|мин|час|дн|день|недел|мес|год|лет|г)/i);
    if (rel) {
      const n = Number(rel[1]);
      const unit = rel[2].toLowerCase();
      if (/^(second|sec|s|сек)/.test(unit)) return n / 86400;
      if (/^(minute|min|m|мин)/.test(unit)) return n / 1440;
      if (/^(hour|hr|h|час)/.test(unit)) return n / 24;
      if (/^(day|d|дн|день)/.test(unit)) return n;
      if (/^(week|w|недел)/.test(unit)) return n * 7;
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
