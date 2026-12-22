(function () {
  "use strict";

  const S = globalThis.AISlopStorage;
  const I = globalThis.AISlopI18n;
  const U = globalThis.AISlopUtils;
  const SITES = ["x", "reddit", "youtube", "google", "vk"];
  const SITE_LABELS = { x: "siteX", reddit: "siteReddit", youtube: "siteYoutube", google: "siteGoogle", vk: "siteVk" };

  let settings = null;
  let stats = null;
  let feedback = [];

  const $ = function (id) { return document.getElementById(id); };
  const lang = function () { return (settings && settings.language) || I.defaultLanguage; };
  const t = function (key, vars) { return I.t(key, lang(), vars); };

  function toast(message) {
    const el = $("toast");
    if (!el) return;
    el.textContent = message;
    el.classList.add("show");
    clearTimeout(toast._timer);
    toast._timer = setTimeout(function () { el.classList.remove("show"); }, 1800);
  }

  function applyLanguage() {
    I.apply(document, lang());
    document.querySelectorAll("[data-lang]").forEach(function (btn) {
      btn.classList.toggle("active", btn.getAttribute("data-lang") === lang());
    });
    renderSites();
    renderWhitelist();
    renderFeedback();
    renderPrivacy();
  }

  function setControls() {
    if (!settings) return;
    $("language").value = lang();
    $("sensitivity").value = settings.sensitivity != null ? settings.sensitivity : 60;
    $("sensValue").textContent = String(settings.sensitivity != null ? settings.sensitivity : 60);
    $("action").value = settings.action || "label";
    $("showConfidence").checked = settings.showConfidence !== false;
    $("showReasons").checked = settings.showReasons !== false;
    $("showDeep").checked = settings.showDeep !== false;
    $("showAccountAvatar").checked = settings.showAccountAvatar !== false;
    $("showAccountAge").checked = settings.showAccountAge !== false;
    $("showAccountPosts").checked = settings.showAccountPosts !== false;
    $("animations").checked = settings.animations !== false;
    $("detectBots").checked = settings.detectBots !== false;
    $("detectImages").checked = settings.detectImages !== false;
    $("youtubeOfficialLabels").checked = settings.youtubeOfficialLabels !== false;
    $("redditHoverCard").checked = settings.redditHoverCard !== false;
    $("enabled").checked = !!settings.enabled;
    $("optInSignals").checked = !!settings.optInSignals;
    renderPrivacy();
  }

  function collectGeneral() {
    return {
      language: $("language").value,
      sensitivity: Number($("sensitivity").value),
      action: $("action").value,
      showConfidence: $("showConfidence").checked,
      showReasons: $("showReasons").checked,
      showDeep: $("showDeep").checked,
      showAccountAvatar: $("showAccountAvatar").checked,
      showAccountAge: $("showAccountAge").checked,
      showAccountPosts: $("showAccountPosts").checked,
      animations: $("animations").checked,
      detectBots: $("detectBots").checked,
      detectImages: $("detectImages").checked,
      youtubeOfficialLabels: $("youtubeOfficialLabels").checked,
      redditHoverCard: $("redditHoverCard").checked,
      enabled: $("enabled").checked
    };
  }

  function save(patch, message) {
    return S.saveSettings(patch).then(function (next) {
      settings = next;
      setControls();
      if (message) toast(message);
      return next;
    });
  }

  function renderSites() {
    const wrap = $("siteList");
    if (!wrap || !settings) return;
    wrap.innerHTML = "";
    SITES.forEach(function (site) {
      const row = document.createElement("div");
      row.className = "site-item";

      const main = document.createElement("div");
      const name = document.createElement("div");
      name.className = "name";
      name.textContent = t(SITE_LABELS[site]);
      const meta = document.createElement("div");
      meta.className = "meta";
      meta.textContent = t("sitesHint");
      main.appendChild(name);
      main.appendChild(meta);

      const counts = document.createElement("div");
      counts.className = "counts";
      const data = (stats && stats.bySite && stats.bySite[site]) || { scanned: 0, ai: 0, human: 0, unknown: 0, bots: 0 };
      counts.textContent = t("popupScanned") + ": " + (data.scanned || 0) + " · AI: " + (data.ai || 0) + " · " + t("popupBots") + ": " + (data.bots || 0);

      const toggle = document.createElement("label");
      toggle.className = "switch";
      const input = document.createElement("input");
      input.type = "checkbox";
      input.checked = !!(settings.sites && settings.sites[site]);
      const span = document.createElement("span");
      toggle.appendChild(input);
      toggle.appendChild(span);
      input.addEventListener("change", function () {
        const sites = Object.assign({}, settings.sites || {});
        sites[site] = input.checked;
        save({ sites: sites }, t("saved"));
      });

      row.appendChild(main);
      row.appendChild(counts);
      row.appendChild(toggle);
      wrap.appendChild(row);
    });
  }

  function renderWhitelist() {
    const wrap = $("whitelistList");
    if (!wrap || !settings) return;
    wrap.innerHTML = "";
    const list = Array.isArray(settings.whitelist) ? settings.whitelist : [];
    if (!list.length) {
      const empty = document.createElement("div");
      empty.className = "empty";
      empty.textContent = t("whitelistEmpty");
      wrap.appendChild(empty);
      return;
    }
    list.forEach(function (author) {
      const item = document.createElement("div");
      item.className = "list-item";
      const main = document.createElement("div");
      main.className = "main";
      const title = document.createElement("div");
      title.className = "title";
      title.textContent = author;
      const meta = document.createElement("div");
      meta.className = "meta";
      meta.textContent = t("badgeTrusted");
      main.appendChild(title);
      main.appendChild(meta);
      const btn = document.createElement("button");
      btn.type = "button";
      btn.textContent = t("remove");
      btn.addEventListener("click", function () {
        S.removeWhitelist(author).then(function (next) {
          settings.whitelist = next;
          renderWhitelist();
          toast(t("whitelistRemoved"));
        });
      });
      item.appendChild(main);
      item.appendChild(btn);
      wrap.appendChild(item);
    });
  }

  function renderFeedback() {
    const wrap = $("feedbackList");
    if (!wrap) return;
    wrap.innerHTML = "";
    if (!feedback.length) {
      const empty = document.createElement("div");
      empty.className = "empty";
      empty.textContent = t("feedbackEmpty");
      wrap.appendChild(empty);
      return;
    }
    feedback.slice(0, 100).forEach(function (entry) {
      const item = document.createElement("div");
      item.className = "list-item";
      const main = document.createElement("div");
      main.className = "main";
      const title = document.createElement("div");
      title.className = "title";
      title.textContent = (entry.label === "human" ? t("feedbackHuman") : t("feedbackAi")) + " · " + (entry.author || "—");
      const meta = document.createElement("div");
      meta.className = "meta";
      const date = entry.ts ? new Date(entry.ts).toLocaleString() : "";
      meta.textContent = date + " · " + t("feedbackPredicted") + ": " + (entry.predicted || "—") + " · " + t("feedbackScore") + ": " + (entry.score != null ? Math.round(entry.score * 100) + "%" : "—");
      main.appendChild(title);
      main.appendChild(meta);
      if (entry.textPreview) {
        const preview = document.createElement("div");
        preview.className = "meta";
        preview.style.whiteSpace = "normal";
        preview.textContent = entry.textPreview;
        main.appendChild(preview);
      }
      item.appendChild(main);
      wrap.appendChild(item);
    });
  }

  function renderPrivacy() {
    if (!settings) return;
    const status = $("optInStatus");
    if (status) status.textContent = settings.optInSignals ? t("privacyOptInOn") : "";
  }

  function load() {
    return Promise.all([S.getSettings(), S.getStats(), S.getFeedback()]).then(function (values) {
      settings = values[0];
      stats = values[1];
      feedback = values[2] || [];
      applyLanguage();
      setControls();
      renderSites();
      renderWhitelist();
      renderFeedback();
    });
  }

  function bind() {
    document.querySelectorAll(".tab").forEach(function (tab) {
      tab.addEventListener("click", function () {
        document.querySelectorAll(".tab").forEach(function (t2) { t2.classList.remove("active"); });
        document.querySelectorAll(".section").forEach(function (s2) { s2.classList.remove("active"); });
        tab.classList.add("active");
        const panel = document.querySelector('[data-panel="' + tab.getAttribute("data-tab") + '"]');
        if (panel) panel.classList.add("active");
      });
    });

    document.querySelectorAll("[data-lang]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        save({ language: btn.getAttribute("data-lang") }).then(applyLanguage);
      });
    });

    $("sensitivity").addEventListener("input", function (event) {
      $("sensValue").textContent = event.target.value;
    });
    $("sensitivity").addEventListener("change", function (event) {
      save({ sensitivity: Number(event.target.value) }, t("saved"));
    });
    ["language", "action", "showConfidence", "showReasons", "showDeep", "showAccountAvatar", "showAccountAge", "showAccountPosts", "animations", "detectBots", "detectImages", "youtubeOfficialLabels", "redditHoverCard", "enabled"].forEach(function (id) {
      $(id).addEventListener("change", function () {
        save(collectGeneral(), t("saved")).then(applyLanguage);
      });
    });
    $("saveGeneral").addEventListener("click", function () {
      save(collectGeneral(), t("saved"));
      const status = $("saveStatus");
      if (status) {
        status.textContent = t("saved");
        setTimeout(function () { status.textContent = ""; }, 1600);
      }
    });

    $("addWhitelist").addEventListener("click", function () {
      const input = $("whitelistInput");
      const value = input.value.trim();
      if (!value) return;
      S.addWhitelist(value).then(function (list) {
        settings.whitelist = list;
        input.value = "";
        renderWhitelist();
        toast(t("whitelistAdded"));
      });
    });
    $("whitelistInput").addEventListener("keydown", function (event) {
      if (event.key === "Enter") $("addWhitelist").click();
    });
    $("exportWhitelist").addEventListener("click", function () {
      U.downloadJSON("ai-slop-whitelist.json", { whitelist: settings.whitelist || [] });
    });
    $("importWhitelist").addEventListener("click", function () { $("importFile").click(); });
    $("importFile").addEventListener("change", function (event) {
      const file = event.target.files && event.target.files[0];
      if (!file) return;
      U.readJSONFile(file).then(function (data) {
        const list = Array.isArray(data) ? data : (data && data.whitelist) || [];
        return list.reduce(function (promise, author) {
          return promise.then(function () { return S.addWhitelist(author); });
        }, Promise.resolve());
      }).then(function () {
        return S.getSettings();
      }).then(function (next) {
        settings = next;
        renderWhitelist();
        toast(t("importDone"));
      }).catch(function () {
        toast(t("importError"));
      });
      event.target.value = "";
    });

    $("exportFeedback").addEventListener("click", function () {
      U.downloadJSON("ai-slop-feedback.json", { feedback: feedback });
    });
    $("clearFeedback").addEventListener("click", function () {
      if (!confirm(t("feedbackClearConfirm"))) return;
      S.clearFeedback().then(function () {
        feedback = [];
        renderFeedback();
      });
    });

    $("optInSignals").addEventListener("change", function (event) {
      save({ optInSignals: event.target.checked }, t("saved"));
    });
    $("exportAll").addEventListener("click", function () {
      S.exportAll().then(function (data) {
        U.downloadJSON("ai-slop-firewall-export.json", data);
      });
    });
    $("clearAll").addEventListener("click", function () {
      if (!confirm(t("privacyClearConfirm"))) return;
      S.clearAll().then(function () {
        return S.getSettings();
      }).then(function (next) {
        settings = next;
        stats = S.DEFAULT_STATS;
        feedback = [];
        applyLanguage();
        setControls();
        renderSites();
        renderWhitelist();
        renderFeedback();
        toast(t("saved"));
      });
    });

    $("openDemo").addEventListener("click", function () {
      S.openDemo();
    });
    $("openPeer").addEventListener("click", function () {
      S.openPeer();
    });

    S.onSettingsChanged(function (next) {
      settings = next;
      setControls();
      applyLanguage();
      renderSites();
      renderWhitelist();
    });

    if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.onChanged) {
      chrome.storage.onChanged.addListener(function (changes, area) {
        if (area !== "local") return;
        if (changes.stats) {
          chrome.storage.local.get("stats", function (result) {
            stats = result.stats || stats;
            renderSites();
          });
        }
        if (changes.feedback) {
          feedback = (changes.feedback.newValue && changes.feedback.newValue.items) || [];
          renderFeedback();
        }
      });
    }
  }

  load().then(bind);
})();
