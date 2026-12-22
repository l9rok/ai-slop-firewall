(function () {
  "use strict";

  window.addEventListener("error", function (event) {
    document.body.setAttribute("data-demo-error", String(event.message || "error"));
  });
  window.addEventListener("unhandledrejection", function (event) {
    document.body.setAttribute("data-demo-error", String(event.reason || "rejection"));
  });

  const S = globalThis.AISlopStorage;
  const I = globalThis.AISlopI18n;
  const U = globalThis.AISlopUtils;
  const A = globalThis.AISlopAdapters;
  const D = globalThis.AISlopDetector;
  const UI = globalThis.AISlopUI;

  let settings = null;
  let whitelist = [];
  let activeTab = "x";
  let stats = { scanned: 0, ai: 0, human: 0, unknown: 0, bots: 0, images: 0 };
  let toastTimer = null;

  const $ = function (id) { return document.getElementById(id); };
  const lang = function () { return (settings && settings.language) || I.defaultLanguage; };
  const t = function (key) { return I.t(key, lang()); };

  function toast(message) {
    const el = $("toast");
    if (!el) return;
    el.textContent = message;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove("show"); }, 1800);
  }

  function initials(name) {
    const clean = String(name || "?").replace(/^@|^u\//, "").trim();
    return clean.slice(0, 2).toUpperCase();
  }

  function renderPosts() {
    const groups = { x: [], reddit: [], youtube: [], google: [] };
    globalThis.AISlopDemoData.forEach(function (post) {
      if (!groups[post.site]) groups[post.site] = [];
      groups[post.site].push(post);
    });

    Object.keys(groups).forEach(function (site) {
      const wrap = $("feed-" + site);
      if (!wrap) return;
      wrap.innerHTML = "";
      groups[site].forEach(function (post, index) {
        wrap.appendChild(renderPost(post, index));
      });
    });
  }

  function renderPost(post, index) {
    const card = document.createElement("article");
    card.className = "post post-" + post.site + (post.kind === "comment" ? " comment" : "");
    if (post.kind === "comment") {
      card.style.marginLeft = 18 + Math.max(0, Number(post.depth || 0)) * 18 + "px";
    }
    card.setAttribute("data-slop-post", "1");
    card.setAttribute("data-slop-id", post.id);
    card.setAttribute("data-slop-site", post.site);
    card.setAttribute("data-slop-platform", post.platform);
    card.setAttribute("data-slop-author", post.author || "");
    card.setAttribute("data-slop-handle", post.handle || "");
    if (post.ageDays != null) card.setAttribute("data-slop-age-days", String(post.ageDays));
    if (post.avatarSrc) card.setAttribute("data-slop-avatar-src", post.avatarSrc);
    card.setAttribute("data-slop-verified", post.verified ? "1" : "0");
    card.setAttribute("data-slop-default-avatar", post.defaultAvatar ? "1" : "0");
    card.setAttribute("data-slop-posts", String(post.postsInFeed || 0));
    card.setAttribute("data-slop-duplicate", post.duplicateText ? "1" : "0");
    card.setAttribute("data-slop-bio", post.bio || "");
    if (post.site === "google") card.setAttribute("data-slop-bot", "0");

    const head = document.createElement("div");
    head.className = "post-head";

    const avatar = document.createElement("div");
    avatar.className = "avatar" + (post.site === "x" && post.defaultAvatar ? " ai" : post.site === "reddit" ? " green" : "");
    avatar.textContent = initials(post.author || post.handle || "?");
    head.appendChild(avatar);

    const who = document.createElement("div");
    who.className = "who";
    const name = document.createElement("div");
    name.className = "name";
    name.textContent = post.author || post.handle || "";
    if (post.verified) {
      const verify = document.createElement("span");
      verify.className = "verify";
      verify.textContent = " ✓";
      name.appendChild(verify);
    }
    const meta = document.createElement("div");
    meta.className = "meta";
    const age = post.ageDays != null ? U.formatAgeDays(post.ageDays) : "";
    meta.textContent = [post.handle && post.handle !== post.author ? "@" + post.handle.replace(/^@/, "") : "", age, post.platform].filter(Boolean).join(" · ");
    who.appendChild(name);
    who.appendChild(meta);
    head.appendChild(who);
    card.appendChild(head);

    const text = document.createElement("div");
    text.className = "post-text";
    text.setAttribute("data-slop-text", "1");
    text.textContent = post.text || "";
    card.appendChild(text);

    (post.images || []).forEach(function (img) {
      const box = document.createElement("div");
      box.className = "post-image";
      box.setAttribute("data-slop-image", "1");
      if (img.aiHint) box.setAttribute("data-ai", "1");
      if (img.sourceHint) box.setAttribute("data-source", img.sourceHint);
      box.setAttribute("data-alt", img.alt || "");
      box.setAttribute("data-filename", img.filename || "");
      box.setAttribute("data-width", String(img.width || 0));
      box.setAttribute("data-height", String(img.height || 0));
      const image = document.createElement("img");
      image.src = img.src;
      image.alt = img.alt || "";
      image.loading = "lazy";
      box.appendChild(image);
      if (img.aiHint || img.sourceHint) {
        const label = document.createElement("span");
        label.className = "img-label";
        label.textContent = "AI · " + (img.sourceHint || "generated");
        box.appendChild(label);
      }
      card.appendChild(box);
    });

    if (post.video) {
      const box = document.createElement("div");
      box.className = "post-video";
      box.setAttribute("data-slop-video", "1");
      box.setAttribute("data-title", post.video.title || "");
      box.setAttribute("data-description", post.video.description || "");
      box.setAttribute("data-disclosure", post.video.disclosure || "");
      box.setAttribute("data-channel", post.video.channel || "");
      box.setAttribute("data-transcript", post.video.transcript || "");
      if (post.video.aiHint) box.setAttribute("data-ai", "1");
      const play = document.createElement("div");
      play.className = "play";
      play.textContent = "▶";
      const label = document.createElement("span");
      label.className = "video-label";
      label.textContent = post.video.disclosure || post.video.title || "video";
      box.appendChild(play);
      box.appendChild(label);
      card.appendChild(box);
    }

    const foot = document.createElement("div");
    foot.className = "post-foot";
    const platform = document.createElement("span");
    platform.className = "pill";
    platform.textContent = post.kind === "comment" ? t("comment") : post.platform;
    foot.appendChild(platform);
    if (post.site === "youtube" && post.video && post.video.disclosure) {
      const disclosure = document.createElement("span");
      disclosure.className = "pill ai";
      disclosure.textContent = "synthetic disclosure";
      foot.appendChild(disclosure);
    }
    card.appendChild(foot);

    return card;
  }

  function trustedResult(text, hash, meta) {
    const m = meta || {};
    const history = m.localHistory || null;
    const ageDays = m.ageDays != null
      ? Number(m.ageDays)
      : (history && history.ageDays != null ? Number(history.ageDays) : null);
    return {
      version: "0.4.10",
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
      account: {
        available: true,
        trust: 1,
        label: "trusted",
        name: m.name || m.authorName || "",
        handle: m.handle || "",
        reasons: [{ side: "human", label: { ru: "Автор в белом списке", en: "Author is whitelisted" } }],
        ageDays: ageDays,
        postAgeDays: m.postAgeDays != null ? Number(m.postAgeDays) : null,
        verified: !!m.verified,
        defaultAvatar: !!m.defaultAvatar,
        hasAvatar: m.hasAvatar !== false,
        avatarSrc: m.avatarSrc || "",
        bio: m.bio || "",
        postsInFeed: m.postsInFeed || 0,
        duplicateText: !!m.duplicateText,
        localHistory: history ? {
          seen: Number(history.seen || 0),
          ai: Number(history.ai || 0),
          human: Number(history.human || 0),
          firstSeen: history.firstSeen || null,
          lastSeen: history.lastSeen || null
        } : null,
        bot: { score: 0, label: "unknown", reasons: [] }
      },
      bot: { score: 0, label: "unknown", reasons: [] },
      images: [],
      video: null,
      wordCount: 0
    };
  }

  function updateStats() {
    $("demoScanned").textContent = String(stats.scanned);
    $("demoAi").textContent = String(stats.ai);
    $("demoHuman").textContent = String(stats.human);
    $("demoUnknown").textContent = String(stats.unknown);
    $("demoBots").textContent = String(stats.bots);
    $("demoImages").textContent = String(stats.images);
  }

  function scan() {
    UI.removeAll();
    stats = { scanned: 0, ai: 0, human: 0, unknown: 0, bots: 0, images: 0 };
    const items = A.getItems("demo", document);
    items.forEach(function (item) {
      const data = A.extract("demo", item);
      if (!data) return;
      const text = U.normalizeText(data.text || "");
      if (!text) return;
      data.text = text;
      if (data.site === "google" || item.getAttribute("data-slop-bot") === "0") data.authorMeta = null;

      const authorKey = String(data.author || data.authorName || "").trim().toLowerCase();
      const trusted = authorKey && S.isWhitelisted(authorKey, whitelist);
      let result;
      if (trusted) {
        data.trusted = true;
        result = trustedResult(text, U.hashText(text), data.authorMeta);
      } else {
        result = D.analyze({
          text: text,
          analysisText: data.analysisText,
          author: data.author,
          authorMeta: data.authorMeta,
          images: settings.detectImages === false ? [] : data.images,
          video: data.video,
          settings: settings
        });
      }

      item.setAttribute("data-aislop-label", result.label);
      item.setAttribute("data-aislop-score", String(Math.round((result.score || 0) * 100)));
      item.setAttribute("data-aislop-ai-phrases", String((result.signals && result.signals.aiPhrases || []).length));
      item.setAttribute("data-aislop-ai-words", String((result.signals && result.signals.aiWords || []).length));
      item.setAttribute("data-aislop-human-count", String((result.signals && result.signals.humanCount) || 0));
      if (result.bot && result.bot.label === "bot") item.setAttribute("data-aislop-bot", "1");
      if (result.video && result.video.analysis && result.video.analysis.label === "ai") item.setAttribute("data-aislop-video", "1");
      if (result.images && result.images.some(function (img) { return img.analysis && img.analysis.label === "ai"; })) {
        item.setAttribute("data-aislop-image", "1");
      }
      const callbacks = makeCallbacks(item, data, result);
      UI.mountBadge(item, result, data, settings, callbacks);
      (result.images || []).forEach(function (img) {
        if (img.element && img.analysis && img.analysis.label === "ai") {
          UI.mountImageBadge(img.element, img.analysis, settings, callbacks);
        }
      });

      stats.scanned++;
      if (result.label === "ai") stats.ai++;
      else if (result.label === "human") stats.human++;
      else stats.unknown++;
      if (result.bot && result.bot.label === "bot") stats.bots++;
      stats.images += (result.images || []).filter(function (img) { return img.analysis && img.analysis.label === "ai"; }).length;
    });
    updateStats();
  }

  function makeCallbacks(item, data, result) {
    return {
      onFeedback: function (entry, feedback) {
        S.addFeedback({
          site: data.platform || "demo",
          author: data.author || data.authorName || "",
          textHash: result.hash,
          label: feedback,
          predicted: result.label,
          score: Number((result.score || 0).toFixed(3)),
          bot: result.bot ? result.bot.label : "unknown",
          textPreview: String(data.text || "").slice(0, 180)
        });
        toast(t("feedbackThanks"));
        if (settings.optInSignals) {
          S.queueOptInSignal({ site: "demo", predicted: result.label, feedback: feedback, scoreBucket: Math.round((result.score || 0) * 10) / 10 });
        }
      },
      onWhitelist: function (entry, isTrusted) {
        const author = data.author || data.authorName || "";
        if (!author) return;
        const action = isTrusted ? S.addWhitelist(author) : S.removeWhitelist(author);
        action.then(function (list) {
          whitelist = list;
          toast(isTrusted ? t("whitelistAdded") : t("whitelistRemoved"));
          setTimeout(scan, 180);
        });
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
        if (hidden) UI.applyAction(item, result, Object.assign({}, settings, { action: "hide" }));
        else UI.applyAction(item, result, Object.assign({}, settings, { action: "label" }));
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
        if (S.isExtension) S.openOptions();
        else openInstall();
      }
    };
  }

  function setControls() {
    $("sensitivity").value = settings.sensitivity != null ? settings.sensitivity : 60;
    $("sensValue").textContent = String(settings.sensitivity != null ? settings.sensitivity : 60);
    $("action").value = settings.action || "label";
  }

  function applyLanguage() {
    I.apply(document, lang());
    document.querySelectorAll("[data-lang]").forEach(function (btn) {
      btn.classList.toggle("active", btn.getAttribute("data-lang") === lang());
    });
  }

  function save(patch) {
    return S.saveSettings(patch).then(function (next) {
      settings = next;
      setControls();
      return next;
    });
  }

  function openInstall() {
    const modal = $("installModal");
    if (modal) modal.hidden = false;
  }

  function closeInstall() {
    const modal = $("installModal");
    if (modal) modal.hidden = true;
  }

  function selectTab(site) {
    activeTab = site;
    document.querySelectorAll(".tab").forEach(function (tab) {
      tab.classList.toggle("active", tab.getAttribute("data-tab") === site);
    });
    document.querySelectorAll(".site-panel").forEach(function (panel) {
      panel.classList.toggle("active", panel.getAttribute("data-site-panel") === site);
    });
  }

  function bind() {
    document.querySelectorAll(".tab").forEach(function (tab) {
      tab.addEventListener("click", function () {
        selectTab(tab.getAttribute("data-tab"));
        UI.closeAll();
        scan();
      });
    });

    $("sensitivity").addEventListener("input", function (event) {
      $("sensValue").textContent = event.target.value;
    });
    $("sensitivity").addEventListener("change", function (event) {
      save({ sensitivity: Number(event.target.value) }).then(scan);
    });
    $("action").addEventListener("change", function (event) {
      save({ action: event.target.value }).then(function () {
        UI.updateAll(settings);
      });
    });
    $("showAll").addEventListener("click", function () {
      scan();
    });
    $("hideAi").addEventListener("click", function () {
      save({ action: "hide" }).then(function () {
        UI.updateAll(settings);
      });
    });
    $("resetDemo").addEventListener("click", function () {
      save({ action: "label", sensitivity: 60 }).then(function () {
        UI.removeAll();
        scan();
      });
    });
    document.querySelectorAll("[data-lang]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        save({ language: btn.getAttribute("data-lang") }).then(function () {
          applyLanguage();
          UI.updateAll(settings);
        });
      });
    });
    $("installBtn").addEventListener("click", openInstall);
    $("closeInstall").addEventListener("click", closeInstall);
    $("installModal").addEventListener("click", function (event) {
      if (event.target === $("installModal")) closeInstall();
    });
    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape") closeInstall();
    });
    if (location.protocol === "chrome-extension:") {
      const link = $("landingLink");
      if (link) link.style.display = "none";
    }
  }

  S.getSettings().then(function (loaded) {
    settings = loaded;
    whitelist = Array.isArray(loaded.whitelist) ? loaded.whitelist : [];
    renderPosts();
    applyLanguage();
    setControls();
    bind();
    try {
      const params = new URLSearchParams(location.search);
      const tab = params.get("tab");
      if (["x", "reddit", "youtube", "google"].indexOf(tab) !== -1) selectTab(tab);
    } catch (_) {}
    scan();
  });
})();
