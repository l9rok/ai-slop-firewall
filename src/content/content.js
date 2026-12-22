/* Content script: scan visible feed items, analyze locally, mount explainable badges. */
(function () {
  "use strict";

  const siteInfo = globalThis.AISlopAdapters.detectSite();
  if (!siteInfo) return;
  const site = siteInfo.key;

  const U = globalThis.AISlopUtils;
  const A = globalThis.AISlopAdapters;
  const D = globalThis.AISlopDetector;
  const UI = globalThis.AISlopUI;
  const S = globalThis.AISlopStorage;

  const DEBUG = (function () {
    try { return localStorage.getItem("aislop_debug") === "1"; } catch (_) { return false; }
  })();

  let settings = null;
  let whitelist = [];
  let active = false;
  let observer = null;
  let scanTimer = null;
  let processing = false;
  let queued = [];
  let queuedSet = new Set();
  let processed = new WeakSet();
  let cache = new Map();
  let postCounts = new Map();
  let textAuthors = new Map();
  let nearFingerprints = [];
  let authorHistory = {};
  let authorHistoryTimer = null;
  let peerLabels = {};
  let peerSettings = { autoApply: true, shareFeedback: true };
  let tabStats = { ai: 0, scanned: 0 };
  let statsTimer = null;
  let lastUrl = location.href;
  let initialized = false;
  let timersStarted = false;
  let feedbackShift = 0;
  let youtubeObserver = null;
  const ytVideoIds = new WeakMap();
  let redditHoverFailures = new Set();
  let redditHoverPending = new Map();

  function log() {
    if (!DEBUG) return;
    const args = Array.prototype.slice.call(arguments);
    console.log.apply(console, ["[AI-Slop Firewall]", site].concat(args));
  }

  function scheduleAuthorHistorySave() {
    clearTimeout(authorHistoryTimer);
    authorHistoryTimer = setTimeout(function () {
      S.saveAuthorHistory(authorHistory).catch(function () {});
    }, 1500);
  }

  function captureProfileAge() {
    const path = location.pathname || "";
    let name = "";
    let youtubeChannel = false;
    if (site === "youtube" && (path.indexOf("/@") === 0 || path.indexOf("/channel/") === 0 || path.indexOf("/c/") === 0)) {
      youtubeChannel = true;
      name = (
        (document.querySelector("ytd-channel-name #text, h1 yt-formatted-string, h1") || {}).innerText ||
        document.title.replace(/\s*-\s*YouTube\s*$/i, "")
      ).trim();
    } else if (site === "x") {
      const match = path.match(/^\/([A-Za-z0-9_]{1,15})(?:\/(?:media|with_replies|likes|followers|following|highlights))?\/?$/);
      if (match && !/^(home|explore|notifications|messages|search|settings|i|compose)$/i.test(match[1])) {
        // Feed items are keyed by @handle, so store the age under the handle.
        name = match[1];
      }
    } else if (site === "reddit") {
      const match = path.match(/^\/user\/([^/]+)/i);
      if (match) name = match[1];
    }
    if (!name) return;
    const body = (document.body.innerText || "").slice(0, 50000);
    let ageDays = null;
    const match = body.match(/(?:Joined|Дата присоединения|Присоединился|Дата регистрации)\s*:?\s*([^\n]{4,60})/i);
    if (match) ageDays = U.parseAgeDays(match[1]);
    let stats = { subscribers: null, videoCount: null };
    if (youtubeChannel) {
      stats = U.parseChannelStats(body);
      if (ageDays == null) {
        try {
          const scripts = document.querySelectorAll("script");
          for (let i = 0; i < scripts.length; i++) {
            const raw = scripts[i].textContent || "";
            if (raw.indexOf("joinedDateText") === -1) continue;
            const joined = raw.match(/"joinedDateText":\{"(?:content|simpleText)":"([^"]+)"/);
            if (joined) {
              ageDays = U.parseAgeDays(joined[1]);
              if (ageDays != null) break;
            }
          }
        } catch (_) {}
      }
    }
    if (ageDays == null && stats.videoCount == null && stats.subscribers == null) return;
    const key = S.authorKey(site, name);
    const entry = authorHistory[key] || {
      seen: 0, ai: 0, human: 0, firstSeen: Date.now(), lastSeen: Date.now()
    };
    let changed = false;
    if (ageDays != null && entry.ageDays !== ageDays) {
      entry.ageDays = ageDays;
      entry.ageSource = "profile";
      changed = true;
    }
    if (stats.videoCount != null && entry.videoCount !== stats.videoCount) {
      entry.videoCount = stats.videoCount;
      entry.videoCountSource = "profile";
      changed = true;
    }
    if (stats.subscribers != null && entry.subscribers !== stats.subscribers) {
      entry.subscribers = stats.subscribers;
      entry.subscriberSource = "profile";
      changed = true;
    }
    if (!changed) return;
    entry.lastSeen = Date.now();
    authorHistory[key] = entry;
    scheduleAuthorHistorySave();
    log("profile signals", name, ageDays, stats.videoCount, stats.subscribers);
    if (active) {
      resetPage();
      scan();
    }
  }

  function resetPage() {
    UI.removeAll();
    processed = new WeakSet();
    queued = [];
    queuedSet = new Set();
    cache.clear();
    postCounts.clear();
    textAuthors.clear();
    nearFingerprints = [];
    redditHoverFailures = new Set();
    redditHoverPending = new Map();
    tabStats = { ai: 0, scanned: 0 };
    log("page reset");
  }

  function queueTabStats() {
    clearTimeout(statsTimer);
    statsTimer = setTimeout(function () {
      try {
        if (typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.sendMessage) {
          chrome.runtime.sendMessage({ type: "TAB_STATS", ai: tabStats.ai, scanned: tabStats.scanned }, function () {});
        }
      } catch (_) {}
    }, 450);
  }

  function scheduleScan() {
    clearTimeout(scanTimer);
    scanTimer = setTimeout(scan, 260);
  }

  function scan() {
    if (!active || !settings) return;
    const items = A.getItems(site, document);
    let added = 0;
    for (let i = 0; i < items.length; i++) {
      const el = items[i];
      if (processed.has(el) || queuedSet.has(el)) continue;
      queuedSet.add(el);
      queued.push(el);
      added++;
    }
    if (added) log("queued", added, "items");
    processQueue();
  }

  function processQueue() {
    if (processing) return;
    if (!queued.length) {
      queueTabStats();
      return;
    }
    processing = true;
    const batch = queued.splice(0, 6);
    batch.forEach(function (el) { queuedSet.delete(el); });
    const tasks = batch.map(function (el) {
      try {
        return Promise.resolve(processItem(el)).catch(function (err) {
          log("item error", err);
        });
      } catch (err) {
        log("item error", err);
        return Promise.resolve();
      }
    });
    Promise.all(tasks).then(function () {
      setTimeout(function () {
        processing = false;
        processQueue();
      }, 24);
    });
  }

  function trustedResult(text, hash, meta) {
    const m = meta || {};
    const history = m.localHistory || null;
    const ageDays = m.ageDays != null
      ? Number(m.ageDays)
      : (history && history.ageDays != null ? Number(history.ageDays) : null);
    const account = {
      available: true,
      trust: 1,
      label: "trusted",
      name: m.name || m.authorName || "",
      handle: m.handle || "",
      reasons: [{ side: "human", label: { ru: "Автор в белом списке", en: "Author is whitelisted" } }],
      ageDays: ageDays,
      videoCount: null,
      subscribers: null,
      postKarma: null,
      commentKarma: null,
      postAgeDays: m.postAgeDays != null ? Number(m.postAgeDays) : null,
      verified: !!m.verified,
      defaultAvatar: !!m.defaultAvatar,
      hasAvatar: m.hasAvatar !== false,
      avatarSrc: m.avatarSrc || "",
      bio: m.bio || "",
      postsInFeed: m.postsInFeed || 0,
      duplicateText: !!m.duplicateText,
      nearDuplicateText: !!m.nearDuplicateText,
      repeatedText: !!m.repeatedText,
      duplicateCount: Number(m.duplicateCount || 0),
      nearDuplicateCount: Number(m.nearDuplicateCount || 0),
      localHistory: history ? {
        seen: Number(history.seen || 0),
        ai: Number(history.ai || 0),
        human: Number(history.human || 0),
        firstSeen: history.firstSeen || null,
        lastSeen: history.lastSeen || null
      } : null,
      bot: { score: 0, label: "unknown", reasons: [] }
    };
    return {
      version: "0.4.13",
      text: text,
      hash: hash,
      lang: U.detectLang(text),
      score: 0.99,
      confidence: 0.99,
      label: "human",
      thresholds: { ai: 1, human: 0 },
      summary: { ru: "Автор в белом списке", en: "Author is whitelisted" },
      reasons: [{ kind: "trusted", side: "human", weight: 1, label: { ru: "Автор в белом списке", en: "Author is whitelisted" } }],
      evidence: { ai: 0, human: 1, conflict: false },
      signals: { aiPhrases: [], aiWords: [], humanPhrases: [], humanWords: [], aiCount: 0, humanCount: 0 },
      base: { word: 0.01, char: 0.01, style: 0.01 },
      account: account,
      bot: { score: 0, label: "unknown", reasons: [] },
      images: [],
      video: null,
      wordCount: 0
    };
  }

  function metaCacheKey(meta) {
    const m = meta || {};
    const h = m.localHistory || {};
    return [
      m.handle || "",
      m.name ? U.hashText(String(m.name)) : "",
      m.bio ? U.hashText(String(m.bio)) : "",
      Number(m.postsInFeed || 0),
      m.duplicateText ? 1 : 0,
      m.nearDuplicateText ? 1 : 0,
      m.repeatedText ? 1 : 0,
      Number(m.duplicateCount || 0),
      Number(m.nearDuplicateCount || 0),
      m.verified ? 1 : 0,
      m.defaultAvatar ? 1 : 0,
      m.hasAvatar === false ? 0 : 1,
      m.ageDays != null ? Number(m.ageDays) : "",
      m.followers != null ? Number(m.followers) : "",
      m.following != null ? Number(m.following) : "",
      Number(h.seen || 0),
      Number(h.ai || 0),
      Number(h.human || 0)
    ].join(",");
  }

  function isYoutubeChannelPage() {
    return site === "youtube" && /^\/(?:@|channel\/|c\/)/.test(location.pathname || "");
  }

  function computeFeedbackShift(items) {
    const list = Array.isArray(items) ? items : [];
    let ai = 0;
    let human = 0;
    list.forEach(function (item) {
      if (!item) return;
      if (item.label === "ai") ai++;
      else if (item.label === "human") human++;
    });
    const total = ai + human;
    if (total < 3) return 0;
    const diff = (ai - human) / total;
    return Math.round(U.clamp(diff * 0.04, -0.04, 0.04) * 1000) / 1000;
  }

  function refreshFeedbackShift() {
    if (!S.getFeedback) return Promise.resolve(0);
    return S.getFeedback().then(function (items) {
      feedbackShift = computeFeedbackShift(items);
      log("feedback calibration shift", feedbackShift);
      return feedbackShift;
    }).catch(function () { return feedbackShift; });
  }

  function getYoutubeClientVersion() {
    const scripts = document.querySelectorAll("script");
    for (let i = 0; i < scripts.length; i++) {
      const text = scripts[i].textContent || "";
      if (text.indexOf("INNERTUBE_CLIENT_VERSION") === -1) continue;
      const match = text.match(/"INNERTUBE_CLIENT_VERSION":"([\d.]+)"/);
      if (match) return match[1];
    }
    return "2.20261029.01.00";
  }

  function requestYoutubeOfficialLabel(el) {
    if (!el || !el.isConnected || !settings || settings.youtubeOfficialLabels === false) return;
    const videoId = ytVideoIds.get(el);
    if (!videoId || el.getAttribute("data-aislop-youtube-ai") === "1" || !S.getYoutubeAiLabel) return;
    S.getYoutubeAiLabel(videoId, getYoutubeClientVersion()).then(function (isAi) {
      if (!isAi || !el.isConnected) return;
      el.setAttribute("data-aislop-youtube-ai", "1");
      if (UI.markOfficialAi) UI.markOfficialAi(el);
      el.setAttribute("data-aislop-label", "ai");
      el.setAttribute("data-aislop-score", "99");
      log("youtube official AI label", videoId);
    });
  }

  function observeYoutubeOfficialLabel(el, data) {
    if (site !== "youtube" || !data || !data.video || !data.videoId) return;
    if (!settings || settings.youtubeOfficialLabels === false) return;
    if (el.getAttribute("data-aislop-youtube-ai") === "1") {
      if (UI.markOfficialAi) UI.markOfficialAi(el);
      return;
    }
    ytVideoIds.set(el, data.videoId);
    if (typeof IntersectionObserver === "undefined") {
      requestYoutubeOfficialLabel(el);
      return;
    }
    if (!youtubeObserver) {
      youtubeObserver = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (!entry.isIntersecting) return;
          youtubeObserver.unobserve(entry.target);
          requestYoutubeOfficialLabel(entry.target);
        });
      }, { rootMargin: "800px 0px" });
    }
    youtubeObserver.observe(el);
  }

  function maybeFetchRedditHoverCard(authorKey, rawAuthor, historyEntry) {
    if (site !== "reddit" || !settings || settings.redditHoverCard === false) return Promise.resolve(null);
    if (!authorKey || !rawAuthor || !historyEntry) return Promise.resolve(null);
    const key = S.authorKey(site, authorKey);
    if (U.hoverCacheFresh(historyEntry, Date.now())) return Promise.resolve(null);
    if (historyEntry.ageDays != null && historyEntry.ageSource !== "reddit-hover-card") return Promise.resolve(null);
    if (redditHoverFailures.has(key)) return Promise.resolve(null);
    if (redditHoverPending.has(key)) return redditHoverPending.get(key);
    const clean = String(rawAuthor || "").replace(/^u\//i, "").replace(/^@/, "").trim();
    if (!clean || /^\[deleted\]$/i.test(clean)) return Promise.resolve(null);
    const promise = fetch("/svc/shreddit/user-hover-card/" + encodeURIComponent(clean), {
      credentials: "include",
      headers: { "Accept": "text/html" }
    }).then(function (response) {
      if (!response.ok) throw new Error("HTTP " + response.status);
      return response.text();
    }).then(function (html) {
      const card = U.parseRedditHoverCard(html);
      let changed = false;
      if (card.ageDays != null) {
        historyEntry.ageDays = card.ageDays;
        historyEntry.ageSource = "reddit-hover-card";
        changed = true;
      }
      if (card.postKarma != null) {
        historyEntry.postKarma = card.postKarma;
        changed = true;
      }
      if (card.commentKarma != null) {
        historyEntry.commentKarma = card.commentKarma;
        changed = true;
      }
      if (!changed) {
        redditHoverFailures.add(key);
        return null;
      }
      historyEntry.hoverFetchedAt = Date.now();
      historyEntry.lastSeen = Date.now();
      authorHistory[key] = historyEntry;
      scheduleAuthorHistorySave();
      log("reddit hover card", clean, card.ageDays, card.postKarma, card.commentKarma);
      return historyEntry;
    }).catch(function (err) {
      redditHoverFailures.add(key);
      log("reddit hover card failed", clean, err && err.message);
      return null;
    }).then(function (result) {
      redditHoverPending.delete(key);
      return result;
    });
    redditHoverPending.set(key, promise);
    return promise;
  }

  function processItem(el) {
    if (!el || processed.has(el)) return;
    processed.add(el);
    if (!el.isConnected) return;

    const data = A.extract(site, el);
    if (!data) return;
    if (A.shouldSkip(site, el, data)) return;
    const text = U.normalizeText(data.text || "");
    if (!text) return;
    data.text = text;

    const authorKey = String(data.author || data.authorName || "").trim().toLowerCase();
    const isComment = !!data.isComment;
    const onYoutubeChannelPage = isYoutubeChannelPage();
    // A single Reddit thread often has many comments from the same person,
    // and a YouTube channel page lists many videos from one channel. Neither
    // should count as "many posts in the feed".
    const countAsPost = !isComment && !onYoutubeChannelPage;
    let postsInFeed = 0;
    if (authorKey && countAsPost) {
      postsInFeed = (postCounts.get(authorKey) || 0) + 1;
      postCounts.set(authorKey, postsInFeed);
    }
    let localHistory = null;
    let historyEntry = null;
    if (authorKey) {
      const historyKey = S.authorKey(site, authorKey);
      const entry = authorHistory[historyKey] || {
        seen: 0,
        ai: 0,
        human: 0,
        firstSeen: Date.now(),
        lastSeen: Date.now()
      };
      if (countAsPost) entry.seen = (entry.seen || 0) + 1;
      entry.lastSeen = Date.now();
      authorHistory[historyKey] = entry;
      scheduleAuthorHistorySave();
      historyEntry = entry;
      const hasHistory = entry.seen > 0 || entry.ai > 0 || entry.human > 0 ||
        entry.ageDays != null || entry.videoCount != null || entry.subscribers != null;
      if (!isComment || hasHistory) localHistory = entry;
    }
    const hoverPromise = maybeFetchRedditHoverCard(authorKey, data.authorName || data.author, historyEntry);

    const hash = U.hashText(text);
    const dup = U.duplicateSignature(text);
    let duplicateText = false;
    let nearDuplicateText = false;
    let repeatedText = false;
    let duplicateCount = 0;
    let nearDuplicateCount = 0;
    if (authorKey && dup.eligible) {
      const exact = textAuthors.get(dup.key);
      if (exact) {
        exact.count += 1;
        if (exact.author === authorKey) {
          repeatedText = true;
        } else {
          exact.authors.add(authorKey);
          duplicateText = true;
          duplicateCount = exact.authors.size;
        }
      } else {
        textAuthors.set(dup.key, { author: authorKey, authors: new Set([authorKey]), count: 1 });
      }
      if (!duplicateText && !repeatedText) {
        const nearAuthors = new Set();
        for (let i = 0; i < nearFingerprints.length; i++) {
          const prev = nearFingerprints[i];
          if (prev.author === authorKey || prev.key === dup.key) continue;
          const distance = U.hamming32(prev.h1, dup.h1) + U.hamming32(prev.h2, dup.h2);
          if (distance <= U.NEAR_DUPLICATE_DISTANCE) nearAuthors.add(prev.author);
        }
        if (nearAuthors.size) {
          nearDuplicateText = true;
          nearDuplicateCount = nearAuthors.size;
        }
      }
      nearFingerprints.push({ h1: dup.h1, h2: dup.h2, author: authorKey, key: dup.key });
    }

    const trusted = authorKey && S.isWhitelisted(authorKey, whitelist);

    function finishItem(memory) {
      let finalDuplicate = duplicateText;
      let finalNear = nearDuplicateText;
      let finalRepeated = repeatedText;
      let finalDuplicateCount = duplicateCount;
      let finalNearCount = nearDuplicateCount;

      if (memory && memory.exact) {
        const distinct = Math.max(1, Number(memory.exact.count || 1));
        if (distinct > 1) {
          finalDuplicate = true;
          finalDuplicateCount = Math.max(finalDuplicateCount, distinct);
        }
        if (memory.exact.sameAuthor) finalRepeated = true;
      } else if (memory && memory.near && Number(memory.near.authors || 0) > 0) {
        if (!finalDuplicate && !finalRepeated) {
          finalNear = true;
          finalNearCount = Math.max(finalNearCount, Number(memory.near.authors));
        }
      }

      data.authorMeta = Object.assign({}, data.authorMeta || {}, {
        postsInFeed: postsInFeed,
        isComment: isComment,
        duplicateText: finalDuplicate,
        nearDuplicateText: finalNear,
        repeatedText: finalRepeated,
        duplicateCount: finalDuplicateCount,
        nearDuplicateCount: finalNearCount,
        localHistory: localHistory
      });

      let result;
      if (trusted) {
        data.trusted = true;
        result = trustedResult(text, hash, data.authorMeta);
      } else {
        const imageKey = (data.images || []).map(function (img) { return img.src || ""; }).join("|");
        const videoKey = data.video ? String(data.video.title || "") + "|" + String(data.video.disclosure || "") : "";
        const cacheKey = [
          hash,
          imageKey,
          videoKey,
          settings.sensitivity || 60,
          settings.detectBots !== false ? "b1" : "b0",
          settings.detectImages !== false ? "i1" : "i0",
          "c" + feedbackShift,
          metaCacheKey(data.authorMeta)
        ].join("|");
        result = cache.get(cacheKey);
        if (!result) {
          result = D.analyze({
            text: text,
            analysisText: data.analysisText,
            author: data.author,
            authorMeta: data.authorMeta,
            images: settings.detectImages === false ? [] : data.images,
            video: data.video,
            settings: Object.assign({}, settings, { calibrationShift: feedbackShift })
          });
          cache.set(cacheKey, result);
          if (cache.size > 600) {
            const first = cache.keys().next().value;
            cache.delete(first);
          }
        }
      }

      if (!trusted && peerSettings.autoApply !== false) {
        const peerKey = site + ":" + hash;
        const peer = peerLabels[peerKey];
        if (peer) {
          const consensus = U.peerConsensus(peer);
          if (consensus.label) {
            const peerLabel = consensus.label === "ai" ? "ai" : "human";
            const peerName = peer.peerName || peer.name || "пир";
            const peerSuppressed = peerLabel === "ai" && result.account && result.account.trust >= 0.60;
            const peerConflict = !!consensus.conflict || (result.label !== "unknown" && result.label !== peerLabel);
            result.peer = {
              label: peerLabel,
              peerName: peerName,
              ts: peer.ts || null,
              conflict: peerConflict,
              consensusConflict: !!consensus.conflict,
              votes: consensus.votes,
              aiWeight: consensus.aiWeight,
              humanWeight: consensus.humanWeight,
              suppressed: peerSuppressed
            };
            if (result.label === "unknown" && !peerSuppressed && !consensus.conflict) {
              result.localLabel = result.label;
              result.label = peerLabel;
              result.score = peerLabel === "ai" ? 0.88 : 0.12;
              result.confidence = 0.88;
              result.summary = peerLabel === "ai"
                ? { ru: "AI — метка доверенного пира", en: "AI — trusted peer label" }
                : { ru: "Человек — метка доверенного пира", en: "Human — trusted peer label" };
              result.reasons.unshift({
                kind: "peer",
                side: peerLabel,
                weight: 1,
                label: {
                  ru: "Доверенный пир: " + peerName,
                  en: "Trusted peer: " + peerName
                }
              });
            }
          }
        }
      }
      el.setAttribute("data-aislop-label", result.label);
      el.setAttribute("data-aislop-score", String(Math.round((result.score || 0) * 100)));
      if (result.peer) el.setAttribute("data-aislop-peer", "1");
      if (result.bot && result.bot.label === "bot") el.setAttribute("data-aislop-bot", "1");
      const callbacks = makeCallbacks(el, data, result);
      const host = UI.mountBadge(el, result, data, settings, callbacks);
      if (host) {
        const images = result.images || [];
        images.forEach(function (img) {
          if (img.element && img.analysis && img.analysis.label === "ai") {
            UI.mountImageBadge(img.element, img.analysis, settings, callbacks);
          }
        });
      }
      observeYoutubeOfficialLabel(el, data);

      const isBot = result.bot && result.bot.label === "bot";
      const aiImages = (result.images || []).filter(function (img) {
        return img.analysis && img.analysis.label === "ai";
      }).length;
      const isRepeat = !!(finalDuplicate || finalNear || finalRepeated);
      S.incrementStats({
        site: site,
        label: result.label === "bot" ? "unknown" : result.label,
        bot: isBot,
        images: aiImages,
        duplicate: isRepeat,
        id: (data.id || hash) + "-" + hash
      });
      tabStats.scanned++;
      if (result.label === "ai" || result.label === "bot") tabStats.ai++;
      queueTabStats();
      log("item", data.author || data.authorName, result.label, Math.round(result.score * 100) + "%");
    }

    const memoryPromise = (authorKey && dup.eligible && typeof S.touchCampaign === "function")
      ? S.touchCampaign({
          key: U.hashText(dup.key),
          h1: dup.h1,
          h2: dup.h2,
          site: site,
          authorHash: U.hashText(site + ":" + authorKey),
          threshold: U.NEAR_DUPLICATE_DISTANCE
        }).then(function (memory) { return memory; }, function () { return null; })
      : Promise.resolve(null);
    return Promise.all([memoryPromise, hoverPromise]).then(function (values) {
      if (values[1]) localHistory = values[1];
      finishItem(values[0]);
    });
  }

  function makeCallbacks(item, data, result) {
    return {
      onFeedback: function (entry, feedback) {
        S.addFeedback({
          site: site,
          author: data.author || data.authorName || "",
          textHash: result.hash,
          label: feedback,
          predicted: result.label,
          score: Number((result.score || 0).toFixed(3)),
          bot: result.bot ? result.bot.label : "unknown",
          textPreview: String(data.text || "").slice(0, 180)
        });
        const author = data.author || data.authorName || "";
        if (author) {
          const historyKey = S.authorKey(site, author);
          const entry = authorHistory[historyKey] || {
            seen: 0,
            ai: 0,
            human: 0,
            firstSeen: Date.now(),
            lastSeen: Date.now()
          };
          if (feedback === "ai") entry.ai = (entry.ai || 0) + 1;
          else if (feedback === "human") entry.human = (entry.human || 0) + 1;
          entry.lastSeen = Date.now();
          authorHistory[historyKey] = entry;
          scheduleAuthorHistorySave();
        }
        refreshFeedbackShift();
        if (peerSettings.shareFeedback !== false) {
          S.addPeerOutbox({
            fingerprint: result.hash,
            site: site,
            label: feedback,
            score: Math.round((result.score || 0) * 100),
            author: author,
            ts: Date.now()
          });
        }
        if (settings.optInSignals) {
          S.queueOptInSignal({
            site: site,
            predicted: result.label,
            feedback: feedback,
            scoreBucket: Math.round((result.score || 0) * 10) / 10,
            bot: result.bot ? result.bot.label : "unknown"
          });
        }
      },
      onWhitelist: function (entry, isTrusted) {
        const author = data.author || data.authorName || "";
        if (!author) return;
        if (isTrusted) {
          S.addWhitelist(author).then(function (list) { whitelist = list; });
        } else {
          S.removeWhitelist(author).then(function (list) { whitelist = list; });
        }
      },
      onToggleHide: function (entry, hidden) {
        if (entry.type === "image") {
          if (entry.image) {
            entry.image.style.display = hidden ? "none" : "";
            if (hidden) entry.image.setAttribute("data-aislop-hidden", "1");
            else entry.image.removeAttribute("data-aislop-hidden");
          }
          return;
        }
        if (hidden) {
          UI.applyAction(item, result, Object.assign({}, settings, { action: "hide" }));
        } else {
          UI.applyAction(item, result, Object.assign({}, settings, { action: "label" }));
        }
      },
      onHideImages: function () {
        (result.images || []).forEach(function (img) {
          if (img.analysis && img.analysis.label === "ai" && img.element) {
            img.element.style.display = "none";
            img.element.setAttribute("data-aislop-hidden", "1");
          }
        });
      },
      onOpenSettings: function () {
        S.openOptions();
      }
    };
  }

  function onSettingsChanged(next) {
    const previous = settings;
    settings = next;
    whitelist = Array.isArray(next.whitelist) ? next.whitelist : [];
    if (!next.enabled || !next.sites || !next.sites[site]) {
      active = false;
      UI.removeAll();
      return;
    }
    if (!active) {
      active = true;
      UI.injectPageStyles();
      bindObserver();
      startTimers();
      resetPage();
      scan();
      return;
    }
    const whitelistChanged = JSON.stringify(previous && previous.whitelist || []) !== JSON.stringify(next.whitelist || []);
    const needsRescan =
      whitelistChanged ||
      previous.sensitivity !== next.sensitivity ||
      previous.detectBots !== next.detectBots ||
      previous.detectImages !== next.detectImages ||
      previous.youtubeOfficialLabels !== next.youtubeOfficialLabels ||
      previous.redditHoverCard !== next.redditHoverCard ||
      previous.enabled !== next.enabled;
    if (needsRescan) {
      resetPage();
      scan();
    } else {
      UI.updateAll(next);
    }
  }

  function checkUrl() {
    if (location.href === lastUrl) return;
    lastUrl = location.href;
    resetPage();
    scheduleScan();
    setTimeout(captureProfileAge, 1800);
    setTimeout(captureProfileAge, 4800);
  }

  function startTimers() {
    if (timersStarted) return;
    timersStarted = true;
    setInterval(checkUrl, 1200);
    setInterval(function () { scheduleScan(); }, 3500);
  }

  function bindObserver() {
    if (observer) return;
    observer = new MutationObserver(function () { scheduleScan(); });
    observer.observe(document.documentElement || document.body, { childList: true, subtree: true });
    window.addEventListener("scroll", U.throttle(function () { scheduleScan(); }, 800), { passive: true });
    document.addEventListener("visibilitychange", function () {
      if (!document.hidden) scheduleScan();
    });
  }

  function init() {
    if (initialized) return;
    initialized = true;
    Promise.all([S.getSettings(), S.getAuthorHistory(), S.getPeerLabels(), S.getPeerSettings(), S.getFeedback()]).then(function (values) {
      const loaded = values[0];
      settings = loaded;
      whitelist = Array.isArray(loaded.whitelist) ? loaded.whitelist : [];
      authorHistory = values[1] || {};
      peerLabels = values[2] || {};
      peerSettings = values[3] || { autoApply: true, shareFeedback: true };
      feedbackShift = computeFeedbackShift(values[4]);
      S.onSettingsChanged(onSettingsChanged);
      S.onPeerChanged(function (nextLabels, nextSettings) {
        peerLabels = nextLabels || {};
        peerSettings = nextSettings || peerSettings;
        resetPage();
        scan();
      });
      if (!loaded.enabled || !loaded.sites || !loaded.sites[site]) {
        active = false;
        log("disabled for site");
        return;
      }
      active = true;
      UI.injectPageStyles();
      bindObserver();
      startTimers();
      scan();
      setTimeout(captureProfileAge, 1800);
      setTimeout(captureProfileAge, 4800);
      log("initialized");
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }
})();
