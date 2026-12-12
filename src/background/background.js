/* Background: defaults, stats aggregation, tab badge, lightweight message router. */
(function () {
  "use strict";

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
    bySite: {},
    updatedAt: null
  };

  const seenStats = new Map();

  function mergeSettings(stored) {
    const out = JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
    if (!stored || typeof stored !== "object") return out;
    Object.keys(stored).forEach(function (key) {
      if (key === "sites") out.sites = Object.assign({}, out.sites, stored.sites || {});
      else if (key === "whitelist") out.whitelist = Array.isArray(stored.whitelist) ? stored.whitelist.slice() : [];
      else if (stored[key] !== undefined) out[key] = stored[key];
    });
    return out;
  }

  function getSettings() {
    return new Promise(function (resolve) {
      chrome.storage.local.get("settings", function (result) {
        resolve(mergeSettings(result.settings));
      });
    });
  }

  function saveSettings(settings) {
    return new Promise(function (resolve) {
      chrome.storage.local.set({ settings: settings }, function () { resolve(settings); });
    });
  }

  function getStats() {
    return new Promise(function (resolve) {
      chrome.storage.local.get("stats", function (result) {
        resolve(Object.assign(JSON.parse(JSON.stringify(DEFAULT_STATS)), result.stats || {}));
      });
    });
  }

  function incrementStats(payload) {
    const id = payload && payload.id ? String(payload.id) : "";
    if (id) {
      if (seenStats.has(id)) return Promise.resolve(false);
      seenStats.set(id, Date.now());
      if (seenStats.size > 4000) {
        const cutoff = Date.now() - 6 * 60 * 60 * 1000;
        seenStats.forEach(function (ts, key) {
          if (ts < cutoff) seenStats.delete(key);
        });
      }
    }
    return getStats().then(function (stats) {
      const site = (payload && payload.site) || "unknown";
      const label = payload && payload.label === "ai" ? "ai" : payload && payload.label === "human" ? "human" : "unknown";
      stats.scanned = (stats.scanned || 0) + 1;
      stats[label] = (stats[label] || 0) + 1;
      if (payload && payload.bot) stats.bots = (stats.bots || 0) + 1;
      if (payload && payload.images) stats.images = (stats.images || 0) + Number(payload.images || 0);
      stats.bySite = stats.bySite || {};
      const row = stats.bySite[site] || { scanned: 0, ai: 0, human: 0, unknown: 0, bots: 0 };
      row.scanned += 1;
      row[label] += 1;
      if (payload && payload.bot) row.bots += 1;
      stats.bySite[site] = row;
      stats.updatedAt = Date.now();
      return new Promise(function (resolve) {
        chrome.storage.local.set({ stats: stats }, function () { resolve(true); });
      });
    });
  }

  function setTabBadge(tabId, ai, scanned) {
    if (tabId == null || !chrome.action) return;
    const text = ai > 0 ? String(ai) : "";
    try {
      chrome.action.setBadgeText({ tabId: tabId, text: text });
      chrome.action.setBadgeBackgroundColor({ tabId: tabId, color: "#ff5c35" });
      chrome.action.setTitle({
        tabId: tabId,
        title: ai > 0
          ? "AI-Slop Firewall: " + ai + " AI/" + scanned + " проверено"
          : "AI-Slop Firewall"
      });
    } catch (_) {}
  }

  function clearTabBadge(tabId) {
    if (tabId == null || !chrome.action) return;
    try {
      chrome.action.setBadgeText({ tabId: tabId, text: "" });
      chrome.action.setTitle({ tabId: tabId, title: "AI-Slop Firewall" });
    } catch (_) {}
  }

  chrome.runtime.onInstalled.addListener(function (details) {
    getSettings().then(function (settings) {
      if (details.reason === "install") {
        settings.onboardingDone = false;
      }
      return saveSettings(settings);
    }).then(function () {
      if (details.reason === "install") {
        chrome.tabs.create({ url: chrome.runtime.getURL("onboarding/onboarding.html") });
      }
    });
  });

  chrome.runtime.onMessage.addListener(function (message, sender, sendResponse) {
    const type = message && message.type;
    if (type === "GET_SETTINGS") {
      getSettings().then(function (settings) { sendResponse({ settings: settings }); });
      return true;
    }
    if (type === "SET_SETTINGS") {
      saveSettings(mergeSettings(message.settings)).then(function (settings) {
        sendResponse({ ok: true, settings: settings });
      });
      return true;
    }
    if (type === "INCREMENT_STATS") {
      incrementStats(message.payload || {}).then(function (ok) {
        sendResponse({ ok: ok });
      });
      return true;
    }
    if (type === "GET_STATS") {
      getStats().then(function (stats) { sendResponse({ stats: stats }); });
      return true;
    }
    if (type === "RESET_STATS") {
      chrome.storage.local.set({ stats: DEFAULT_STATS }, function () {
        if (sender.tab && sender.tab.id != null) clearTabBadge(sender.tab.id);
        sendResponse({ ok: true });
      });
      return true;
    }
    if (type === "TAB_STATS") {
      if (sender.tab && sender.tab.id != null) setTabBadge(sender.tab.id, message.ai || 0, message.scanned || 0);
      sendResponse({ ok: true });
      return true;
    }
    if (type === "ADD_FEEDBACK") {
      chrome.storage.local.get("feedback", function (result) {
        const items = (result.feedback && result.feedback.items) || [];
        items.unshift(Object.assign({ id: Date.now() + "-" + Math.random().toString(36).slice(2, 7), ts: Date.now() }, message.entry || {}));
        chrome.storage.local.set({ feedback: { items: items.slice(0, 1000) } }, function () {
          sendResponse({ ok: true });
        });
      });
      return true;
    }
    if (type === "GET_FEEDBACK") {
      chrome.storage.local.get("feedback", function (result) {
        sendResponse({ items: (result.feedback && result.feedback.items) || [] });
      });
      return true;
    }
    if (type === "CLEAR_FEEDBACK") {
      chrome.storage.local.set({ feedback: { items: [] } }, function () { sendResponse({ ok: true }); });
      return true;
    }
    if (type === "ADD_WHITELIST") {
      getSettings().then(function (settings) {
        const author = String(message.author || "").trim();
        if (author && !settings.whitelist.some(function (item) { return String(item).toLowerCase() === author.toLowerCase(); })) {
          settings.whitelist.push(author);
        }
        return saveSettings(settings);
      }).then(function (settings) { sendResponse({ ok: true, whitelist: settings.whitelist }); });
      return true;
    }
    if (type === "REMOVE_WHITELIST") {
      getSettings().then(function (settings) {
        const author = String(message.author || "").trim().toLowerCase();
        settings.whitelist = settings.whitelist.filter(function (item) { return String(item).trim().toLowerCase() !== author; });
        return saveSettings(settings);
      }).then(function (settings) { sendResponse({ ok: true, whitelist: settings.whitelist }); });
      return true;
    }
    if (type === "OPEN_OPTIONS") {
      if (chrome.runtime.openOptionsPage) chrome.runtime.openOptionsPage();
      sendResponse({ ok: true });
      return true;
    }
    if (type === "OPEN_DEMO") {
      chrome.tabs.create({ url: chrome.runtime.getURL("demo/index.html") });
      sendResponse({ ok: true });
      return true;
    }
    if (type === "EXPORT_DATA") {
      chrome.storage.local.get(["settings", "stats", "feedback", "signals"], function (data) {
        sendResponse({ data: data || {} });
      });
      return true;
    }
    if (type === "CLEAR_DATA") {
      chrome.storage.local.remove(["settings", "stats", "feedback", "signals"], function () {
        sendResponse({ ok: true });
      });
      return true;
    }
    if (type === "PING") {
      sendResponse({ ok: true, version: "0.4.2" });
      return true;
    }
    return false;
  });

  if (chrome.tabs && chrome.tabs.onUpdated) {
    chrome.tabs.onUpdated.addListener(function (tabId, changeInfo) {
      if (changeInfo && (changeInfo.status === "loading" || changeInfo.url)) clearTabBadge(tabId);
    });
  }

  if (chrome.tabs && chrome.tabs.onRemoved) {
    chrome.tabs.onRemoved.addListener(function (tabId) {
      clearTabBadge(tabId);
    });
  }
})();
