/* Local campaign memory: fingerprints and hashed author ids only, never raw text. */
(function () {
  "use strict";

  const NS = (globalThis.AISlopCampaigns = globalThis.AISlopCampaigns || {});
  NS.VERSION = 1;
  NS.MAX_ENTRIES = 500;
  NS.TTL_MS = 30 * 24 * 60 * 60 * 1000;
  NS.MAX_AUTHORS = 50;
  NS.DEFAULT_DISTANCE = 8;

  function toUint(value) {
    return (Number(value) || 0) >>> 0;
  }

  function hamming32(a, b) {
    let x = ((a >>> 0) ^ (b >>> 0)) >>> 0;
    x = x - ((x >>> 1) & 0x55555555);
    x = (x & 0x33333333) + ((x >>> 2) & 0x33333333);
    return (((x + (x >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
  }

  function normalizeAuthors(raw, now) {
    const out = {};
    if (!raw || typeof raw !== "object") return out;
    Object.keys(raw).slice(0, NS.MAX_AUTHORS).forEach(function (key) {
      if (!key) return;
      const ts = Number(raw[key]);
      out[key] = Number.isFinite(ts) && ts > 0 ? ts : now;
    });
    return out;
  }

  function normalizeEntry(raw, now) {
    if (!raw || typeof raw !== "object") return null;
    const key = String(raw.k || "");
    const h1 = toUint(raw.h1);
    const h2 = toUint(raw.h2);
    if (!key && !h1 && !h2) return null;
    const firstSeen = Number(raw.firstSeen) || now;
    const lastSeen = Number(raw.lastSeen) || firstSeen;
    return {
      k: key,
      h1: h1,
      h2: h2,
      site: String(raw.site || ""),
      firstSeen: firstSeen,
      lastSeen: lastSeen,
      count: Math.max(1, Number(raw.count) || 1),
      authors: normalizeAuthors(raw.authors, now)
    };
  }

  NS.normalize = function (raw) {
    const now = Date.now();
    const out = { version: NS.VERSION, entries: [] };
    if (!raw) return out;
    const list = Array.isArray(raw) ? raw : (Array.isArray(raw.entries) ? raw.entries : []);
    const seen = new Set();
    list.forEach(function (item) {
      const entry = normalizeEntry(item, now);
      if (!entry) return;
      const id = entry.k + "|" + entry.h1 + "|" + entry.h2;
      if (seen.has(id)) return;
      seen.add(id);
      out.entries.push(entry);
    });
    if (out.entries.length > NS.MAX_ENTRIES) {
      out.entries.sort(function (a, b) { return (b.lastSeen || 0) - (a.lastSeen || 0); });
      out.entries.length = NS.MAX_ENTRIES;
    }
    return out;
  };

  function prune(store, now) {
    const cutoff = now - NS.TTL_MS;
    store.entries = store.entries.filter(function (entry) {
      return (entry.lastSeen || 0) >= cutoff;
    });
  }

  function trimAuthors(authors, now) {
    const keys = Object.keys(authors);
    if (keys.length <= NS.MAX_AUTHORS) return;
    keys.sort(function (a, b) { return (Number(authors[b]) || 0) - (Number(authors[a]) || 0); });
    keys.slice(NS.MAX_AUTHORS).forEach(function (key) { delete authors[key]; });
  }

  function trimEntries(store) {
    if (store.entries.length <= NS.MAX_ENTRIES) return;
    store.entries.sort(function (a, b) { return (b.lastSeen || 0) - (a.lastSeen || 0); });
    store.entries.length = NS.MAX_ENTRIES;
  }

  /**
   * Record one seen text fingerprint and return cross-page matches.
   * result.exact = { count, sameAuthor, otherAuthors, total } or null
   * result.near  = { authors } or null
   */
  NS.touch = function (store, payload, now) {
    if (!store || !Array.isArray(store.entries)) store = NS.normalize(store);
    const ts = typeof now === "number" ? now : Date.now();
    const p = payload || {};
    prune(store, ts);

    const key = String(p.key || "");
    const h1 = toUint(p.h1);
    const h2 = toUint(p.h2);
    const author = String(p.authorHash || "");
    const site = String(p.site || "");
    const threshold = typeof p.threshold === "number" ? p.threshold : NS.DEFAULT_DISTANCE;
    const result = { exact: null, near: null };

    let exact = null;
    for (let i = 0; i < store.entries.length; i++) {
      const entry = store.entries[i];
      if (entry.k === key && entry.h1 === h1 && entry.h2 === h2) {
        exact = entry;
        break;
      }
    }

    if (exact) {
      const authors = exact.authors || (exact.authors = {});
      const sameAuthor = !!authors[author];
      const otherAuthors = Object.keys(authors).filter(function (id) { return id && id !== author; }).length;
      if (author) authors[author] = ts;
      trimAuthors(authors, ts);
      const distinct = Object.keys(authors).length;
      exact.lastSeen = ts;
      exact.count = (exact.count || 1) + 1;
      result.exact = {
        count: Math.max(1, distinct),
        sameAuthor: sameAuthor,
        otherAuthors: otherAuthors,
        total: exact.count
      };
      trimEntries(store);
      return result;
    }

    if (author && (h1 || h2)) {
      const nearAuthors = new Set();
      for (let i = 0; i < store.entries.length; i++) {
        const entry = store.entries[i];
        const authors = entry.authors || {};
        let hasOther = false;
        Object.keys(authors).forEach(function (id) {
          if (id && id !== author) hasOther = true;
        });
        if (!hasOther) continue;
        const distance = hamming32(entry.h1, h1) + hamming32(entry.h2, h2);
        if (distance <= threshold) {
          Object.keys(authors).forEach(function (id) {
            if (id && id !== author) nearAuthors.add(id);
          });
        }
      }
      if (nearAuthors.size) result.near = { authors: nearAuthors.size };
    }

    if (key) {
      const authors = {};
      if (author) authors[author] = ts;
      store.entries.push({
        k: key,
        h1: h1,
        h2: h2,
        site: site,
        firstSeen: ts,
        lastSeen: ts,
        count: 1,
        authors: authors
      });
      trimEntries(store);
    }
    return result;
  };
})();
