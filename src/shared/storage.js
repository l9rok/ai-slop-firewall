/* Storage abstraction: chrome.storage.local in the extension, localStorage in the demo. */
(function () {
  "use strict";

  const NS = (globalThis.AISlopStorage = globalThis.AISlopStorage || {});
  const DEMO_PAGE = typeof location !== "undefined" && location.pathname.indexOf("/demo/") !== -1;
  const HAS_CHROME = !DEMO_PAGE && typeof chrome !== "undefined" && chrome.storage && chrome.storage.local;
  const DEMO_PREFIX = "aislop_demo_";

  NS.isExtension = !!HAS_CHROME;

  const DEFAULT_SETTINGS = {
    enabled: true,
    language: "ru",
    sites: { x: true, reddit: true, youtube: true, google: true, vk: true, demo: true },
    sensitivity: 60,
    action: "label",
    showConfidence: true,
    showReasons: true,
    showDeep: true,
    showAccountAvatar: true,
    showAccountAge: true,
    showAccountPosts: true,
    animations: true,
    detectBots: true,
    detectImages: true,
    youtubeOfficialLabels: true,
    redditHoverCard: true,
    optInSignals: false,
    onboardingDone: false,
    whitelist: []
  };

  const DEFAULT_STATS = {
    scanned: 0,
    ai: 0,
    human: 0,
    unknown: 0,
    bots: 0,
    images: 0,
    duplicates: 0,
    bySite: {},
    updatedAt: null
  };

  const DEFAULT_PEER_SETTINGS = {
    autoApply: true,
    shareFeedback: true
  };

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function mergeSettings(stored) {
    const out = clone(DEFAULT_SETTINGS);
    if (!stored || typeof stored !== "object") return out;
    Object.keys(stored).forEach(function (key) {
      if (key === "sites") {
        out.sites = Object.assign({}, out.sites, stored.sites || {});
      } else if (key === "whitelist" && Array.isArray(stored.whitelist)) {
        out.whitelist = stored.whitelist.slice();
      } else if (stored[key] !== undefined) {
        out[key] = stored[key];
      }
    });
    return out;
  }

  function normalizeAuthor(value) {
    return String(value || "").trim().replace(/^u\//i, "").replace(/^@+/, "").toLowerCase();
  }

  function chromeGet(keys) {
    return new Promise(function (resolve) {
      try {
        chrome.storage.local.get(keys, function (result) {
          resolve(result || {});
        });
      } catch (_) {
        resolve({});
      }
    });
  }

  function chromeSet(values) {
    return new Promise(function (resolve) {
      try {
        chrome.storage.local.set(values, function () {
          resolve(true);
        });
      } catch (_) {
        resolve(false);
      }
    });
  }

  function chromeRemove(keys) {
    return new Promise(function (resolve) {
      try {
        chrome.storage.local.remove(keys, function () {
          resolve(true);
        });
      } catch (_) {
        resolve(false);
      }
    });
  }

  function demoGet(key, fallback) {
    try {
      const raw = localStorage.getItem(DEMO_PREFIX + key);
      if (!raw) return clone(fallback);
      return JSON.parse(raw);
    } catch (_) {
      return clone(fallback);
    }
  }

  function demoSet(key, value) {
    try {
      localStorage.setItem(DEMO_PREFIX + key, JSON.stringify(value));
      return true;
    } catch (_) {
      return false;
    }
  }

  NS.DEFAULT_SETTINGS = DEFAULT_SETTINGS;
  NS.DEFAULT_STATS = DEFAULT_STATS;

  NS.getSettings = function () {
    if (!HAS_CHROME) {
      return Promise.resolve(mergeSettings(demoGet("settings", DEFAULT_SETTINGS)));
    }
    return chromeGet("settings").then(function (result) {
      return mergeSettings(result.settings);
    });
  };

  NS.saveSettings = function (patch) {
    return NS.getSettings().then(function (current) {
      const next = mergeSettings(Object.assign({}, current, patch || {}));
      if (patch && patch.sites) next.sites = Object.assign({}, current.sites, patch.sites);
      next.updatedAt = Date.now();
      if (!HAS_CHROME) {
        demoSet("settings", next);
        return next;
      }
      return chromeSet({ settings: next }).then(function () {
        return next;
      });
    });
  };

  NS.getStats = function () {
    if (!HAS_CHROME) return Promise.resolve(demoGet("stats", DEFAULT_STATS));
    return chromeGet("stats").then(function (result) {
      return Object.assign(clone(DEFAULT_STATS), result.stats || {});
    });
  };

  NS.resetStats = function () {
    if (!HAS_CHROME) {
      demoSet("stats", DEFAULT_STATS);
      return Promise.resolve(DEFAULT_STATS);
    }
    return new Promise(function (resolve) {
      try {
        chrome.runtime.sendMessage({ type: "RESET_STATS" }, function () {
          resolve(true);
        });
      } catch (_) {
        resolve(false);
      }
    });
  };

  NS.incrementStats = function (payload) {
    if (!HAS_CHROME) {
      const stats = demoGet("stats", DEFAULT_STATS);
      const site = payload.site || "unknown";
      stats.scanned = (stats.scanned || 0) + 1;
      stats[payload.label === "ai" ? "ai" : payload.label === "human" ? "human" : "unknown"] += 1;
      if (payload.bot) stats.bots = (stats.bots || 0) + 1;
      if (payload.images) stats.images = (stats.images || 0) + payload.images;
      if (payload.duplicate) stats.duplicates = (stats.duplicates || 0) + 1;
      stats.bySite = stats.bySite || {};
      const row = stats.bySite[site] || { scanned: 0, ai: 0, human: 0, unknown: 0, bots: 0, duplicates: 0 };
      row.scanned += 1;
      row[payload.label === "ai" ? "ai" : payload.label === "human" ? "human" : "unknown"] += 1;
      if (payload.bot) row.bots += 1;
      if (payload.duplicate) row.duplicates = (row.duplicates || 0) + 1;
      stats.bySite[site] = row;
      stats.updatedAt = Date.now();
      demoSet("stats", stats);
      return Promise.resolve(stats);
    }
    return new Promise(function (resolve) {
      try {
        chrome.runtime.sendMessage({ type: "INCREMENT_STATS", payload: payload }, function (response) {
          resolve(response || null);
        });
      } catch (_) {
        resolve(null);
      }
    });
  };

  NS.touchCampaign = function (payload) {
    if (!HAS_CHROME) return Promise.resolve(null);
    return new Promise(function (resolve) {
      let settled = false;
      const finish = function (response) {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(response && response.campaign ? response.campaign : null);
      };
      const timer = setTimeout(function () { finish(null); }, 1500);
      try {
        chrome.runtime.sendMessage({ type: "CAMPAIGN_TOUCH", payload: payload || {} }, function (response) {
          finish(response);
        });
      } catch (_) {
        finish(null);
      }
    });
  };

  NS.getYoutubeAiLabel = function (videoId, clientVersion) {
    if (!HAS_CHROME || !videoId) return Promise.resolve(null);
    return new Promise(function (resolve) {
      let settled = false;
      const finish = function (response) {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(response && response.ai ? true : false);
      };
      const timer = setTimeout(function () { finish(null); }, 5000);
      try {
        chrome.runtime.sendMessage({
          type: "YOUTUBE_AI_LABEL",
          videoId: videoId,
          clientVersion: clientVersion || ""
        }, function (response) {
          finish(response);
        });
      } catch (_) {
        finish(null);
      }
    });
  };

  NS.addFeedback = function (entry) {
    return NS.getSettings().then(function (settings) {
      const feedback = HAS_CHROME ? null : demoGet("feedback", { items: [] });
      if (HAS_CHROME) {
        return chromeGet("feedback").then(function (result) {
          const items = (result.feedback && result.feedback.items) || [];
          items.unshift(Object.assign({ id: Date.now() + "-" + Math.random().toString(36).slice(2, 7), ts: Date.now() }, entry));
          return chromeSet({ feedback: { items: items.slice(0, 1000) } });
        });
      }
      feedback.items.unshift(Object.assign({ id: Date.now() + "-" + Math.random().toString(36).slice(2, 7), ts: Date.now() }, entry));
      feedback.items = feedback.items.slice(0, 1000);
      demoSet("feedback", feedback);
      return true;
    });
  };

  NS.getFeedback = function () {
    if (!HAS_CHROME) return Promise.resolve(demoGet("feedback", { items: [] }).items || []);
    return chromeGet("feedback").then(function (result) {
      return (result.feedback && result.feedback.items) || [];
    });
  };

  NS.clearFeedback = function () {
    if (!HAS_CHROME) {
      demoSet("feedback", { items: [] });
      return Promise.resolve(true);
    }
    return chromeSet({ feedback: { items: [] } });
  };

  NS.getWhitelist = function () {
    return NS.getSettings().then(function (settings) {
      return Array.isArray(settings.whitelist) ? settings.whitelist : [];
    });
  };

  NS.authorKey = function (site, author) {
    return String(site || "") + ":" + normalizeAuthor(author);
  };

  NS.getAuthorHistory = function () {
    if (!HAS_CHROME) return Promise.resolve(demoGet("authorHistory", {}));
    return chromeGet("authorHistory").then(function (result) {
      return result.authorHistory || {};
    });
  };

  NS.saveAuthorHistory = function (history) {
    const entries = Object.keys(history || {}).map(function (key) {
      return [key, history[key]];
    });
    entries.sort(function (a, b) { return (b[1].lastSeen || 0) - (a[1].lastSeen || 0); });
    const trimmed = {};
    entries.slice(0, 2000).forEach(function (pair) { trimmed[pair[0]] = pair[1]; });
    if (!HAS_CHROME) {
      demoSet("authorHistory", trimmed);
      return Promise.resolve(trimmed);
    }
    return chromeSet({ authorHistory: trimmed }).then(function () { return trimmed; });
  };

  NS.recordAuthorFeedback = function (site, author, label) {
    const key = NS.authorKey(site, author);
    if (!key || !author) return NS.getAuthorHistory();
    return NS.getAuthorHistory().then(function (history) {
      const entry = history[key] || { seen: 0, ai: 0, human: 0, firstSeen: Date.now(), lastSeen: Date.now() };
      if (label === "ai") entry.ai = (entry.ai || 0) + 1;
      else if (label === "human") entry.human = (entry.human || 0) + 1;
      entry.lastSeen = Date.now();
      history[key] = entry;
      return NS.saveAuthorHistory(history);
    });
  };

  NS.isWhitelisted = function (author, whitelist) {
    const needle = normalizeAuthor(author);
    if (!needle) return false;
    return (whitelist || []).some(function (item) {
      const candidate = normalizeAuthor(item);
      return candidate && candidate === needle;
    });
  };

  NS.addWhitelist = function (author) {
    const clean = String(author || "").trim();
    if (!clean) return NS.getWhitelist();
    return NS.getSettings().then(function (settings) {
      const list = Array.isArray(settings.whitelist) ? settings.whitelist.slice() : [];
      if (!NS.isWhitelisted(clean, list)) list.push(clean);
      return NS.saveSettings({ whitelist: list }).then(function () {
        return list;
      });
    });
  };

  NS.removeWhitelist = function (author) {
    const needle = normalizeAuthor(author);
    return NS.getSettings().then(function (settings) {
      const list = (settings.whitelist || []).filter(function (item) {
        return normalizeAuthor(item) !== needle;
      });
      return NS.saveSettings({ whitelist: list }).then(function () {
        return list;
      });
    });
  };

  NS.queueOptInSignal = function (signal) {
    const record = Object.assign({ ts: Date.now() }, signal || {});
    if (!HAS_CHROME) {
      const queue = demoGet("signals", { items: [] });
      queue.items.push(record);
      queue.items = queue.items.slice(-200);
      demoSet("signals", queue);
      return Promise.resolve(queue.items.length);
    }
    return chromeGet("signals").then(function (result) {
      const queue = (result.signals && result.signals.items) || [];
      queue.push(record);
      return chromeSet({ signals: { items: queue.slice(-200) } }).then(function () {
        return Math.min(200, queue.length);
      });
    });
  };

  NS.exportAll = function () {
    const base = HAS_CHROME ? chromeGet(["settings", "stats", "feedback", "signals", "campaigns", "youtubeAiLabels"]) : Promise.resolve({
      settings: demoGet("settings", DEFAULT_SETTINGS),
      stats: demoGet("stats", DEFAULT_STATS),
      feedback: demoGet("feedback", { items: [] }),
      signals: demoGet("signals", { items: [] }),
      campaigns: demoGet("campaigns", { version: 1, entries: [] }),
      youtubeAiLabels: demoGet("youtubeAiLabels", {})
    });
    return base.then(function (data) {
      return {
        exportedAt: new Date().toISOString(),
        app: "AI-Slop Firewall",
        version: "0.4.13",
        settings: data.settings || {},
        stats: data.stats || {},
        feedback: data.feedback || { items: [] },
        signals: data.signals || { items: [] },
        campaigns: data.campaigns || { version: 1, entries: [] },
        youtubeAiLabels: data.youtubeAiLabels || {}
      };
    });
  };

  NS.clearAll = function () {
    const keys = [
      "settings", "stats", "feedback", "signals", "authorHistory", "campaigns", "youtubeAiLabels",
      "peerIdentity", "peerTrusted", "peerLabels", "peerOutbox", "peerSettings"
    ];
    if (!HAS_CHROME) {
      keys.forEach(function (key) {
        localStorage.removeItem(DEMO_PREFIX + key);
      });
      return Promise.resolve(true);
    }
    return chromeRemove(keys);
  };

  NS.onSettingsChanged = function (callback) {
    if (HAS_CHROME) {
      try {
        chrome.storage.onChanged.addListener(function (changes, area) {
          if (area === "local" && changes.settings) callback(mergeSettings(changes.settings.newValue));
        });
      } catch (_) {}
    } else {
      window.addEventListener("storage", function (event) {
        if (event.key === DEMO_PREFIX + "settings" && event.newValue) {
          try {
            callback(mergeSettings(JSON.parse(event.newValue)));
          } catch (_) {}
        }
      });
    }
  };

  NS.getPeerIdentity = function () {
    if (!HAS_CHROME) return Promise.resolve(demoGet("peerIdentity", null));
    return chromeGet("peerIdentity").then(function (result) {
      return result.peerIdentity || null;
    });
  };

  NS.savePeerIdentity = function (identity) {
    if (!HAS_CHROME) {
      demoSet("peerIdentity", identity);
      return Promise.resolve(identity);
    }
    return chromeSet({ peerIdentity: identity }).then(function () { return identity; });
  };

  NS.getPeerTrusted = function () {
    if (!HAS_CHROME) return Promise.resolve(demoGet("peerTrusted", []));
    return chromeGet("peerTrusted").then(function (result) {
      return Array.isArray(result.peerTrusted) ? result.peerTrusted : [];
    });
  };

  NS.savePeerTrusted = function (peers) {
    const list = Array.isArray(peers) ? peers : [];
    if (!HAS_CHROME) {
      demoSet("peerTrusted", list);
      return Promise.resolve(list);
    }
    return chromeSet({ peerTrusted: list }).then(function () { return list; });
  };

  NS.getPeerLabels = function () {
    if (!HAS_CHROME) return Promise.resolve(demoGet("peerLabels", {}));
    return chromeGet("peerLabels").then(function (result) {
      return result.peerLabels && typeof result.peerLabels === "object" ? result.peerLabels : {};
    });
  };

  NS.savePeerLabels = function (labels) {
    const source = labels && typeof labels === "object" ? labels : {};
    const keys = Object.keys(source).sort(function (a, b) {
      return (source[b].ts || 0) - (source[a].ts || 0);
    }).slice(0, 5000);
    const trimmed = {};
    keys.forEach(function (key) { trimmed[key] = source[key]; });
    if (!HAS_CHROME) {
      demoSet("peerLabels", trimmed);
      return Promise.resolve(trimmed);
    }
    return chromeSet({ peerLabels: trimmed }).then(function () { return trimmed; });
  };

  NS.getPeerOutbox = function () {
    if (!HAS_CHROME) return Promise.resolve(demoGet("peerOutbox", []));
    return chromeGet("peerOutbox").then(function (result) {
      return Array.isArray(result.peerOutbox) ? result.peerOutbox : [];
    });
  };

  NS.addPeerOutbox = function (entry) {
    if (!entry || !entry.fingerprint || !entry.label) return NS.getPeerOutbox();
    return NS.getPeerOutbox().then(function (items) {
      const next = [entry].concat(items.filter(function (item) {
        return item.fingerprint !== entry.fingerprint;
      })).slice(0, 1000);
      if (!HAS_CHROME) {
        demoSet("peerOutbox", next);
        return next;
      }
      return chromeSet({ peerOutbox: next }).then(function () { return next; });
    });
  };

  NS.getPeerSettings = function () {
    if (!HAS_CHROME) {
      return Promise.resolve(Object.assign({}, DEFAULT_PEER_SETTINGS, demoGet("peerSettings", {})));
    }
    return chromeGet("peerSettings").then(function (result) {
      return Object.assign({}, DEFAULT_PEER_SETTINGS, result.peerSettings || {});
    });
  };

  NS.savePeerSettings = function (patch) {
    return NS.getPeerSettings().then(function (current) {
      const next = Object.assign({}, current, patch || {});
      if (!HAS_CHROME) {
        demoSet("peerSettings", next);
        return next;
      }
      return chromeSet({ peerSettings: next }).then(function () { return next; });
    });
  };

  NS.onPeerChanged = function (callback) {
    if (HAS_CHROME) {
      try {
        chrome.storage.onChanged.addListener(function (changes, area) {
          if (area !== "local") return;
          if (changes.peerLabels || changes.peerSettings) {
            Promise.all([NS.getPeerLabels(), NS.getPeerSettings()]).then(function (values) {
              callback(values[0], values[1]);
            });
          }
        });
      } catch (_) {}
    } else {
      window.addEventListener("storage", function (event) {
        if (event.key === DEMO_PREFIX + "peerLabels" || event.key === DEMO_PREFIX + "peerSettings") {
          Promise.all([NS.getPeerLabels(), NS.getPeerSettings()]).then(function (values) {
            callback(values[0], values[1]);
          });
        }
      });
    }
  };

  NS.openPeer = function () {
    if (HAS_CHROME && chrome.tabs && chrome.tabs.create) {
      chrome.tabs.create({ url: chrome.runtime.getURL("peer/peer.html") });
    } else {
      window.open("../peer/peer.html", "_blank", "noopener");
    }
  };

  NS.openOptions = function () {
    if (HAS_CHROME && chrome.runtime && chrome.runtime.openOptionsPage) {
      chrome.runtime.openOptionsPage();
    }
  };

  NS.openDemo = function () {
    if (HAS_CHROME && chrome.tabs && chrome.tabs.create) {
      chrome.tabs.create({ url: chrome.runtime.getURL("demo/index.html") });
    }
  };
})();
