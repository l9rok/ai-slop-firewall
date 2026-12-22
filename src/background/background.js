/* Background: defaults, stats aggregation, tab badge, lightweight message router. */
(function () {
  "use strict";

  if (typeof globalThis.AISlopCampaigns === "undefined" && typeof importScripts === "function") {
    importScripts("../shared/campaigns.js");
  }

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

  const seenStats = new Map();
  const CAMPAIGNS_KEY = "campaigns";
  let campaignStore = null;
  let campaignLoad = null;
  let campaignSaveTimer = null;
  let campaignQueue = Promise.resolve();

  const YT_LABELS_KEY = "youtubeAiLabels";
  const YT_POS_TTL = 30 * 24 * 60 * 60 * 1000;
  const YT_NEG_TTL = 3 * 24 * 60 * 60 * 1000;
  const YT_FAILURE_TTL = 60 * 1000;
  const YT_RATE_PAUSE = 30 * 1000;
  const YT_MAX_CONCURRENT = 4;
  const YT_MAX_ENTRIES = 5000;
  const YT_FIELD_MASK = [
    "contents.twoColumnWatchNextResults.results.results.contents.videoPrimaryInfoRenderer.badges.metadataBadgeRenderer(label,accessibilityData)",
    "engagementPanels.engagementPanelSectionListRenderer.content.structuredDescriptionContentRenderer.items.howThisWasMadeSectionViewModel(bodyHeader,bodyText.content)"
  ].join(",");
  let ytLabels = null;
  let ytLabelsLoad = null;
  let ytSaveTimer = null;
  let ytActive = 0;
  let ytPausedUntil = 0;
  let ytPumpTimer = null;
  const ytQueue = [];
  const ytPending = new Map();
  const ytFailures = new Map();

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
      if (payload && payload.duplicate) stats.duplicates = (stats.duplicates || 0) + 1;
      stats.bySite = stats.bySite || {};
      const row = stats.bySite[site] || { scanned: 0, ai: 0, human: 0, unknown: 0, bots: 0, duplicates: 0 };
      row.scanned += 1;
      row[label] += 1;
      if (payload && payload.bot) row.bots += 1;
      if (payload && payload.duplicate) row.duplicates = (row.duplicates || 0) + 1;
      stats.bySite[site] = row;
      stats.updatedAt = Date.now();
      return new Promise(function (resolve) {
        chrome.storage.local.set({ stats: stats }, function () { resolve(true); });
      });
    });
  }

  function getCampaignStore() {
    if (campaignStore) return Promise.resolve(campaignStore);
    if (!campaignLoad) {
      campaignLoad = new Promise(function (resolve) {
        chrome.storage.local.get(CAMPAIGNS_KEY, function (result) {
          campaignStore = globalThis.AISlopCampaigns.normalize(result && result.campaigns);
          resolve(campaignStore);
        });
      });
    }
    return campaignLoad;
  }

  function flushCampaigns() {
    if (campaignSaveTimer) {
      clearTimeout(campaignSaveTimer);
      campaignSaveTimer = null;
    }
    if (!campaignStore) return;
    try {
      chrome.storage.local.set({ campaigns: campaignStore }, function () {});
    } catch (_) {}
  }

  function scheduleCampaignSave() {
    if (campaignSaveTimer) return;
    campaignSaveTimer = setTimeout(function () {
      campaignSaveTimer = null;
      flushCampaigns();
    }, 800);
  }

  function touchCampaign(payload) {
    const run = function () {
      return getCampaignStore().then(function (store) {
        const result = globalThis.AISlopCampaigns.touch(store, payload || {}, Date.now());
        scheduleCampaignSave();
        return result;
      });
    };
    const next = campaignQueue.then(run, run);
    campaignQueue = next.then(function () {}, function () {});
    return next;
  }

  function ytEntryFresh(entry, now) {
    if (!entry || typeof entry.t !== "number") return false;
    const ttl = entry.ai ? YT_POS_TTL : YT_NEG_TTL;
    return now - entry.t < ttl;
  }

  function getYtLabels() {
    if (ytLabels) return Promise.resolve(ytLabels);
    if (!ytLabelsLoad) {
      ytLabelsLoad = new Promise(function (resolve) {
        chrome.storage.local.get(YT_LABELS_KEY, function (result) {
          const raw = result && result[YT_LABELS_KEY];
          const out = {};
          const now = Date.now();
          if (raw && typeof raw === "object") {
            Object.keys(raw).forEach(function (id) {
              const entry = raw[id];
              if (ytEntryFresh(entry, now)) out[id] = { ai: !!entry.ai, t: Number(entry.t) };
            });
          }
          ytLabels = out;
          resolve(ytLabels);
        });
      });
    }
    return ytLabelsLoad;
  }

  function trimYtLabels(cache) {
    const keys = Object.keys(cache);
    if (keys.length <= YT_MAX_ENTRIES) return;
    keys.sort(function (a, b) { return (cache[b].t || 0) - (cache[a].t || 0); });
    keys.slice(YT_MAX_ENTRIES).forEach(function (key) { delete cache[key]; });
  }

  function flushYtLabels() {
    if (ytSaveTimer) {
      clearTimeout(ytSaveTimer);
      ytSaveTimer = null;
    }
    if (!ytLabels) return;
    try {
      chrome.storage.local.set({ youtubeAiLabels: ytLabels }, function () {});
    } catch (_) {}
  }

  function scheduleYtSave() {
    if (ytSaveTimer) return;
    ytSaveTimer = setTimeout(function () {
      ytSaveTimer = null;
      flushYtLabels();
    }, 600);
  }

  function isYoutubeLabeledAi(data) {
    const primary = data && data.contents && data.contents.twoColumnWatchNextResults &&
      data.contents.twoColumnWatchNextResults.results && data.contents.twoColumnWatchNextResults.results.results &&
      data.contents.twoColumnWatchNextResults.results.results.contents;
    for (let i = 0; i < (primary || []).length; i++) {
      const renderer = primary[i] && primary[i].videoPrimaryInfoRenderer;
      const badges = (renderer && renderer.badges) || [];
      for (let j = 0; j < badges.length; j++) {
        const badge = badges[j] && badges[j].metadataBadgeRenderer;
        if (!badge) continue;
        if (badge.label === "AI") return true;
        if (/made with ai/i.test(String(badge.accessibilityData && badge.accessibilityData.label || ""))) return true;
      }
    }
    const panels = (data && data.engagementPanels) || [];
    for (let i = 0; i < panels.length; i++) {
      const items = panels[i] && panels[i].engagementPanelSectionListRenderer &&
        panels[i].engagementPanelSectionListRenderer.content &&
        panels[i].engagementPanelSectionListRenderer.content.structuredDescriptionContentRenderer &&
        panels[i].engagementPanelSectionListRenderer.content.structuredDescriptionContentRenderer.items;
      for (let j = 0; j < (items || []).length; j++) {
        const how = items[j] && items[j].howThisWasMadeSectionViewModel;
        if (!how) continue;
        const header = String(how.bodyHeader && how.bodyHeader.content || "");
        const body = String(how.bodyText && how.bodyText.content || "");
        if (/made with ai|altered or synthetic/i.test(header)) return true;
        if (/altered or (fully )?generated|digitally generated|synthetic/i.test(body)) return true;
      }
    }
    return false;
  }

  async function fetchYoutubeAiLabel(videoId, clientVersion) {
    const res = await fetch("https://www.youtube.com/youtubei/v1/next?prettyPrint=false", {
      method: "POST",
      credentials: "omit",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-FieldMask": YT_FIELD_MASK
      },
      body: JSON.stringify({
        context: {
          client: {
            clientName: "WEB",
            clientVersion: String(clientVersion || "2.20261029.01.00"),
            hl: "en",
            gl: "US"
          }
        },
        videoId: videoId
      })
    });
    if (res.status === 429) {
      const err = new Error("rate limited");
      err.rateLimited = true;
      throw err;
    }
    if (!res.ok) throw new Error("HTTP " + res.status);
    return isYoutubeLabeledAi(await res.json());
  }

  function pumpYtQueue() {
    const now = Date.now();
    if (now < ytPausedUntil) {
      if (!ytPumpTimer) {
        ytPumpTimer = setTimeout(function () {
          ytPumpTimer = null;
          pumpYtQueue();
        }, ytPausedUntil - now);
      }
      return;
    }
    while (ytActive < YT_MAX_CONCURRENT && ytQueue.length) {
      const job = ytQueue.shift();
      ytActive++;
      fetchYoutubeAiLabel(job.videoId, job.clientVersion).then(function (ai) {
        job.resolve(ai);
      }, function (err) {
        if (err && err.rateLimited) ytPausedUntil = Date.now() + YT_RATE_PAUSE;
        job.resolve(null);
      }).then(function () {
        ytActive--;
        pumpYtQueue();
      });
    }
  }

  function lookupYoutubeAiLabel(videoId, clientVersion) {
    const id = String(videoId || "").trim();
    if (!/^[\w-]{11}$/.test(id)) return Promise.resolve({ ok: false, ai: false, cached: false });
    return getYtLabels().then(function (cache) {
      const now = Date.now();
      const entry = cache[id];
      if (ytEntryFresh(entry, now)) return { ok: true, ai: !!entry.ai, cached: true };
      if (now - (ytFailures.get(id) || 0) < YT_FAILURE_TTL) return { ok: false, ai: false, cached: false };
      if (ytPending.has(id)) return ytPending.get(id);
      const promise = new Promise(function (resolve) {
        ytQueue.push({ videoId: id, clientVersion: clientVersion, resolve: resolve });
        pumpYtQueue();
      }).then(function (ai) {
        ytPending.delete(id);
        if (ai === null) {
          ytFailures.set(id, Date.now());
          return { ok: false, ai: false, cached: false };
        }
        cache[id] = { ai: !!ai, t: Date.now() };
        trimYtLabels(cache);
        scheduleYtSave();
        return { ok: true, ai: !!ai, cached: false };
      }, function () {
        ytPending.delete(id);
        ytFailures.set(id, Date.now());
        return { ok: false, ai: false, cached: false };
      });
      ytPending.set(id, promise);
      return promise;
    });
  }

  if (chrome.storage && chrome.storage.onChanged) {
    chrome.storage.onChanged.addListener(function (changes, area) {
      if (area !== "local") return;
      if (changes.campaigns && !changes.campaigns.newValue) {
        if (campaignSaveTimer) {
          clearTimeout(campaignSaveTimer);
          campaignSaveTimer = null;
        }
        campaignStore = globalThis.AISlopCampaigns.normalize(null);
        campaignLoad = Promise.resolve(campaignStore);
      }
      if (changes.youtubeAiLabels && !changes.youtubeAiLabels.newValue) {
        if (ytSaveTimer) {
          clearTimeout(ytSaveTimer);
          ytSaveTimer = null;
        }
        ytLabels = {};
        ytLabelsLoad = Promise.resolve(ytLabels);
      }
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
    if (type === "CAMPAIGN_TOUCH") {
      touchCampaign(message.payload || {}).then(function (campaign) {
        sendResponse({ ok: true, campaign: campaign });
      }).catch(function () {
        sendResponse({ ok: false, campaign: null });
      });
      return true;
    }
    if (type === "YOUTUBE_AI_LABEL") {
      lookupYoutubeAiLabel(message.videoId, message.clientVersion).then(function (result) {
        sendResponse(result || { ok: false, ai: false, cached: false });
      }).catch(function () {
        sendResponse({ ok: false, ai: false, cached: false });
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
      chrome.storage.local.get(["settings", "stats", "feedback", "signals", "campaigns", "youtubeAiLabels"], function (data) {
        sendResponse({ data: data || {} });
      });
      return true;
    }
    if (type === "CLEAR_DATA") {
      chrome.storage.local.remove(["settings", "stats", "feedback", "signals", "campaigns", "youtubeAiLabels"], function () {
        campaignStore = globalThis.AISlopCampaigns.normalize(null);
        campaignLoad = Promise.resolve(campaignStore);
        if (campaignSaveTimer) {
          clearTimeout(campaignSaveTimer);
          campaignSaveTimer = null;
        }
        if (ytSaveTimer) {
          clearTimeout(ytSaveTimer);
          ytSaveTimer = null;
        }
        ytLabels = {};
        ytLabelsLoad = Promise.resolve(ytLabels);
        sendResponse({ ok: true });
      });
      return true;
    }
    if (type === "PING") {
      sendResponse({ ok: true, version: "0.4.10" });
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

  if (chrome.runtime && chrome.runtime.onSuspend) {
    chrome.runtime.onSuspend.addListener(function () {
      flushCampaigns();
      flushYtLabels();
    });
  }
})();
