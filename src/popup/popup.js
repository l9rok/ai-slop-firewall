(function () {
  "use strict";

  const S = globalThis.AISlopStorage;
  const I = globalThis.AISlopI18n;
  const SITES = ["x", "reddit", "youtube", "google", "vk"];
  const SITE_LABELS = { x: "siteX", reddit: "siteReddit", youtube: "siteYoutube", google: "siteGoogle", vk: "siteVk" };

  let settings = null;
  let stats = null;

  const $ = function (id) { return document.getElementById(id); };

  function lang() {
    return (settings && settings.language) || I.defaultLanguage;
  }

  function t(key, vars) {
    return I.t(key, lang(), vars);
  }

  function siteLabel(site) {
    return t(SITE_LABELS[site] || site);
  }

  function setText(id, value) {
    const el = $(id);
    if (el) el.textContent = String(value);
  }

  function applyLanguage() {
    I.apply(document, lang());
    document.querySelectorAll("[data-lang]").forEach(function (btn) {
      btn.classList.toggle("active", btn.getAttribute("data-lang") === lang());
    });
    renderSiteRows();
    renderSiteStatus();
  }

  function renderStats() {
    if (!stats) return;
    setText("statScanned", stats.scanned || 0);
    setText("statAi", stats.ai || 0);
    setText("statHuman", stats.human || 0);
    setText("statUnknown", stats.unknown || 0);
    setText("statBots", stats.bots || 0);
    setText("statImages", stats.images || 0);
    setText("statDuplicates", stats.duplicates || 0);
  }

  function renderSiteRows() {
    const wrap = $("siteRows");
    if (!wrap) return;
    wrap.innerHTML = "";
    SITES.forEach(function (site) {
      const row = document.createElement("div");
      row.className = "site-row";
      const name = document.createElement("div");
      name.className = "site-name";
      name.textContent = siteLabel(site);

      const data = (stats && stats.bySite && stats.bySite[site]) || { scanned: 0, ai: 0, human: 0, unknown: 0 };
      const total = Math.max(1, data.scanned || 0);
      const bar = document.createElement("div");
      bar.className = "site-bar";
      ["ai", "human", "unknown"].forEach(function (key) {
        const seg = document.createElement("span");
        seg.className = key;
        seg.style.width = ((data[key] || 0) / total) * 100 + "%";
        bar.appendChild(seg);
      });

      const count = document.createElement("div");
      count.className = "site-count";
      count.textContent = String(data.ai || 0) + "/" + String(data.scanned || 0);

      const toggle = document.createElement("input");
      toggle.type = "checkbox";
      toggle.checked = !!(settings && settings.sites && settings.sites[site]);
      toggle.title = siteLabel(site);
      toggle.addEventListener("change", function () {
        const sites = Object.assign({}, settings.sites || {});
        sites[site] = toggle.checked;
        save({ sites: sites });
      });

      row.appendChild(name);
      row.appendChild(bar);
      row.appendChild(count);
      row.appendChild(toggle);
      wrap.appendChild(row);
    });
  }

  function renderSiteStatus() {
    const el = $("siteStatus");
    if (!el) return;
    if (typeof chrome === "undefined" || !chrome.tabs || !chrome.tabs.query) {
      el.textContent = t("popupUnsupported");
      return;
    }
    chrome.tabs.query({ active: true, currentWindow: true }, function (tabs) {
      const tab = tabs && tabs[0];
      const url = tab && tab.url ? tab.url : "";
      const host = (function () {
        try { return new URL(url).hostname.replace(/^www\./, "").toLowerCase(); } catch (_) { return ""; }
      })();
      let site = null;
      if (host === "x.com" || host === "twitter.com") site = "x";
      else if (host === "reddit.com" || host.endsWith(".reddit.com")) site = "reddit";
      else if (host === "youtube.com" || host.endsWith(".youtube.com")) site = "youtube";
      else if (host === "vk.com" || host.endsWith(".vk.com") || host === "vk.ru" || host.endsWith(".vk.ru")) site = "vk";
      else if (/google\.[a-z.]+$/.test(host)) site = "google";
      if (!site) {
        el.textContent = t("popupUnsupported");
        return;
      }
      const enabled = !!(settings && settings.enabled && settings.sites && settings.sites[site]);
      el.innerHTML = "";
      const strong = document.createElement("b");
      strong.textContent = siteLabel(site);
      el.appendChild(document.createTextNode(t("popupActive", { site: "" }).replace(/\s*:?\s*\{site\}/, "").replace(/\s*:\s*$/, "") + ": "));
      el.appendChild(strong);
      el.appendChild(document.createTextNode(" · " + (enabled ? t("popupOn") : t("popupSiteOff"))));
    });
  }

  function applySettings() {
    if (!settings) return;
    $("enabled").checked = !!settings.enabled;
    $("sensitivity").value = settings.sensitivity != null ? settings.sensitivity : 60;
    setText("sensValue", settings.sensitivity != null ? settings.sensitivity : 60);
    $("action").value = settings.action || "label";
    $("showReasons").checked = settings.showReasons !== false;
    $("showDeep").checked = settings.showDeep !== false;
    $("showAccountAvatar").checked = settings.showAccountAvatar !== false;
    $("showAccountAge").checked = settings.showAccountAge !== false;
    $("showAccountPosts").checked = settings.showAccountPosts !== false;
    $("detectBots").checked = settings.detectBots !== false;
    $("detectImages").checked = settings.detectImages !== false;
    $("youtubeOfficialLabels").checked = settings.youtubeOfficialLabels !== false;
    $("redditHoverCard").checked = settings.redditHoverCard !== false;
    renderSiteRows();
    renderSiteStatus();
  }

  function save(patch) {
    return S.saveSettings(patch).then(function (next) {
      settings = next;
      applySettings();
      return next;
    });
  }

  function refreshStats() {
    return S.getStats().then(function (value) {
      stats = value;
      renderStats();
      renderSiteRows();
      return value;
    });
  }

  function init() {
    Promise.all([S.getSettings(), S.getStats()]).then(function (values) {
      settings = values[0];
      stats = values[1];
      applyLanguage();
      applySettings();
      renderStats();
      bind();
      S.onSettingsChanged(function (next) {
        settings = next;
        applyLanguage();
        applySettings();
      });
    });
  }

  function bind() {
    $("enabled").addEventListener("change", function (event) {
      save({ enabled: event.target.checked });
    });
    $("sensitivity").addEventListener("input", function (event) {
      setText("sensValue", event.target.value);
    });
    $("sensitivity").addEventListener("change", function (event) {
      save({ sensitivity: Number(event.target.value) });
    });
    $("action").addEventListener("change", function (event) {
      save({ action: event.target.value });
    });
    $("showReasons").addEventListener("change", function (event) {
      save({ showReasons: event.target.checked });
    });
    $("showDeep").addEventListener("change", function (event) {
      save({ showDeep: event.target.checked });
    });
    $("showAccountAvatar").addEventListener("change", function (event) {
      save({ showAccountAvatar: event.target.checked });
    });
    $("showAccountAge").addEventListener("change", function (event) {
      save({ showAccountAge: event.target.checked });
    });
    $("showAccountPosts").addEventListener("change", function (event) {
      save({ showAccountPosts: event.target.checked });
    });
    $("detectBots").addEventListener("change", function (event) {
      save({ detectBots: event.target.checked });
    });
    $("detectImages").addEventListener("change", function (event) {
      save({ detectImages: event.target.checked });
    });
    $("youtubeOfficialLabels").addEventListener("change", function (event) {
      save({ youtubeOfficialLabels: event.target.checked });
    });
    $("redditHoverCard").addEventListener("change", function (event) {
      save({ redditHoverCard: event.target.checked });
    });
    $("openOptions").addEventListener("click", function () {
      S.openOptions();
    });
    $("openDemo").addEventListener("click", function () {
      S.openDemo();
    });
    $("openPeer").addEventListener("click", function () {
      S.openPeer();
    });
    $("resetStats").addEventListener("click", function () {
      if (!confirm(t("popupResetConfirm"))) return;
      S.resetStats().then(refreshStats);
    });
    document.querySelectorAll("[data-lang]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        save({ language: btn.getAttribute("data-lang") });
      });
    });
    if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.onChanged) {
      chrome.storage.onChanged.addListener(function (changes, area) {
        if (area === "local" && changes.stats) {
          chrome.storage.local.get("stats", function (result) {
            stats = result.stats || stats;
            renderStats();
            renderSiteRows();
          });
        }
      });
    }
  }

  init();
})();
