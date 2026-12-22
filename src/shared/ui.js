/* Shadow-DOM badge and explainer panel. Shared by the extension and the demo. */
(function () {
  "use strict";

  const NS = (globalThis.AISlopUI = globalThis.AISlopUI || {});
  const U = globalThis.AISlopUtils;
  const I = globalThis.AISlopI18n;

  const COLORS = {
    ai: "#ff5c35",
    human: "#22c55e",
    unknown: "#94a3b8",
    bot: "#a855f7",
    trusted: "#38bdf8",
    suspicious: "#f59e0b"
  };

  let mounted = [];
  let badgeByAnchor = new WeakMap();
  let imageBadgeByImage = new WeakMap();
  let stylesInjected = false;
  let globalListeners = false;

  const PAGE_CSS = `
    .aislop-badge-host {
      position: absolute !important;
      top: 8px !important;
      right: 8px !important;
      z-index: 2147483000 !important;
      pointer-events: auto !important;
    }
    .aislop-image-badge-host { top: 4px !important; right: 4px !important; }
    .aislop-inline-badge-host {
      position: static !important; top: auto !important; right: auto !important;
      display: inline-flex !important; align-items: center !important;
      margin-left: 6px !important; vertical-align: middle !important;
      flex: 0 0 auto !important; max-width: 100% !important;
    }
    .aislop-blur > *:not(.aislop-badge-host):not(.aislop-placeholder) {
      filter: blur(6px) !important;
      transition: filter .18s ease !important;
    }
    .aislop-collapse > *:not(.aislop-badge-host):not(.aislop-placeholder) {
      max-height: 3.4em !important;
      overflow: hidden !important;
    }
    .aislop-hide > *:not(.aislop-badge-host):not(.aislop-placeholder) {
      display: none !important;
    }
    .aislop-image-ai { filter: blur(10px) !important; }
    .aislop-placeholder {
      display: flex !important;
      align-items: center !important;
      gap: 10px !important;
      margin: 8px 0 !important;
      padding: 10px 12px !important;
      border: 1px dashed #ff5c35 !important;
      border-radius: 10px !important;
      background: #14181e !important;
      color: #cbd5e1 !important;
      font: 12px/1.4 system-ui, -apple-system, Segoe UI, sans-serif !important;
    }
    .aislop-placeholder button {
      border: 1px solid #374151 !important;
      background: #1f2630 !important;
      color: #e5e7eb !important;
      border-radius: 7px !important;
      padding: 4px 8px !important;
      font: 11px system-ui, sans-serif !important;
      cursor: pointer !important;
    }
  `;

  const SHADOW_CSS = `
    :host { all: initial; }
    * { box-sizing: border-box; }
    .root { font: 12px/1.45 system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif; color: #e5e7eb; }
    .badge {
      display: inline-flex; align-items: center; gap: 5px;
      min-height: 24px; padding: 5px 8px;
      border-radius: 999px; border: 1px solid rgba(255,255,255,.18);
      color: #fff; background: #ff5c35;
      box-shadow: 0 4px 14px rgba(0,0,0,.28);
      cursor: pointer; user-select: none;
      font: 650 11px/1.1 system-ui, -apple-system, "Segoe UI", sans-serif;
      letter-spacing: .1px; white-space: nowrap;
      transition: transform .12s ease, box-shadow .12s ease;
    }
    :host([data-aislop-inline="1"]) { display: inline-flex !important; }
    :host([data-aislop-inline="1"]) .badge {
      min-height: 15px; padding: 1px 5px; font-size: 9px; gap: 3px;
      border-width: 1px; box-shadow: none; letter-spacing: 0;
    }
    :host([data-aislop-inline="1"]) .dot { width: 4px; height: 4px; }
    :host([data-aislop-inline="1"]) .badge-score,
    :host([data-aislop-inline="1"]) .yt-mini,
    :host([data-aislop-inline="1"]) .bot-mini,
    :host([data-aislop-inline="1"]) .video-mini,
    :host([data-aislop-inline="1"]) .peer-mini { display: none; }
    .badge:hover { transform: translateY(-1px); box-shadow: 0 7px 18px rgba(0,0,0,.35); }
    .badge:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
    .dot { width: 6px; height: 6px; border-radius: 50%; background: rgba(255,255,255,.92); flex: none; }
    .badge-score { opacity: .85; font-weight: 500; }
    .bot-mini {
      border: 1px solid rgba(255,255,255,.35); border-radius: 999px;
      padding: 1px 4px; font-size: 9px; font-weight: 600; opacity: .95;
    }
    .video-mini {
      border: 1px solid rgba(255,255,255,.45); border-radius: 999px;
      padding: 1px 4px; font-size: 9px; font-weight: 600; background: rgba(0,0,0,.18);
    }
    .yt-mini {
      border: 1px solid rgba(255,255,255,.5); border-radius: 999px;
      padding: 1px 4px; font-size: 9px; font-weight: 700; background: rgba(0,0,0,.22);
    }
    .peer-mini {
      border: 1px solid rgba(147,197,253,.55); border-radius: 999px;
      padding: 1px 4px; font-size: 9px; font-weight: 600; color: #dbeafe; background: rgba(37,99,235,.25);
    }
    .peer-box { color: #d1d5db; font-size: 11px; padding: 3px 0; }
    .peer-conflict { color: #fbbf24; font-size: 10px; margin-top: 3px; }
    .panel {
      position: fixed; z-index: 2147483647;
      width: 340px; max-width: calc(100vw - 20px);
      padding: 12px; border-radius: 14px;
      background: rgba(17, 21, 27, .98);
      border: 1px solid rgba(255,255,255,.12);
      box-shadow: 0 22px 60px rgba(0,0,0,.55);
      backdrop-filter: blur(10px);
      color: #e5e7eb; overflow: auto;
    }
    .panel[hidden] { display: none !important; }
    .panel-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 10px; }
    .brand { display: flex; align-items: center; gap: 7px; font-weight: 700; font-size: 12px; letter-spacing: .1px; }
    .logo { width: 18px; height: 18px; border-radius: 6px; background: linear-gradient(135deg, #ff5c35, #ff9f43); position: relative; flex: none; }
    .logo::after { content: ""; position: absolute; inset: 4px 7px; background: #11151b; transform: rotate(28deg); border-radius: 1px; }
    .icon-btn {
      width: 25px; height: 25px; border-radius: 7px; border: 1px solid #2f3742;
      background: #1b212a; color: #cbd5e1; cursor: pointer; font-size: 15px; line-height: 1;
    }
    .icon-btn:hover { background: #252d38; }
    .verdict { display: flex; gap: 9px; align-items: flex-start; margin-bottom: 8px; }
    .verdict-dot { width: 9px; height: 9px; border-radius: 50%; margin-top: 4px; flex: none; }
    .verdict-title { font-size: 14px; font-weight: 700; line-height: 1.2; }
    .verdict-sub { font-size: 10.5px; color: #94a3b8; margin-top: 3px; word-break: break-word; }
    .score-row { display: flex; align-items: center; gap: 8px; margin: 8px 0 4px; }
    .score-label { font-size: 10px; color: #94a3b8; text-transform: uppercase; letter-spacing: .07em; }
    .bar { height: 6px; flex: 1; border-radius: 999px; background: #252b35; overflow: hidden; }
    .bar > span { display: block; height: 100%; border-radius: 999px; }
    .score-value { font-size: 11px; font-weight: 700; min-width: 34px; text-align: right; }
    .section { margin-top: 10px; }
    .section-title {
      font-size: 9.5px; font-weight: 700; letter-spacing: .09em; text-transform: uppercase;
      color: #8b98a9; margin-bottom: 3px;
    }
    .evidence-line { margin: 6px 0 2px; font-size: 10px; color: #94a3b8; }
    .evidence-line.ai { color: #fdba74; }
    .evidence-line.human { color: #86efac; }
    .evidence-line.trusted { color: #86efac; }
    .account-profile { display: flex; align-items: center; gap: 8px; margin: 6px 0 4px; }
    .account-avatar {
      width: 32px; height: 32px; border-radius: 50%; flex: none; overflow: hidden;
      display: flex; align-items: center; justify-content: center;
      background: #252b35; border: 1px solid #34404f;
      color: #cbd5e1; font-size: 10px; font-weight: 700; letter-spacing: .02em;
    }
    .account-avatar img { width: 100%; height: 100%; object-fit: cover; display: block; }
    .account-name { min-width: 0; flex: 1; }
    .account-name b { display: block; color: #e5e7eb; font-size: 11px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .account-name span { display: block; color: #64748b; font-size: 9.5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .account-head { display: flex; align-items: center; gap: 8px; margin: 5px 0 4px; color: #94a3b8; font-size: 10px; }
    .account-head b { color: #e5e7eb; font-size: 10.5px; }
    .account-bar { height: 6px; flex: 1; border-radius: 999px; background: #252b35; overflow: hidden; }
    .account-bar > span { display: block; height: 100%; border-radius: 999px; }
    .account-chips { display: flex; flex-wrap: wrap; gap: 4px; margin: 5px 0; }
    .account-chip { border: 1px solid #34404f; border-radius: 999px; padding: 2px 6px; background: #1b222c; color: #cbd5e1; font-size: 9px; }
    .reasons { list-style: none; margin: 0; padding: 0; }
    .reason { display: flex; gap: 6px; padding: 2.5px 0; align-items: flex-start; }
    .arrow { width: 12px; flex: none; font-weight: 800; font-size: 11px; margin-top: 1px; }
    .reason-text { color: #d1d5db; font-size: 11.5px; word-break: break-word; }
    .muted { color: #94a3b8; }
    .chip {
      display: inline-flex; align-items: center; gap: 4px;
      border: 1px solid #34404f; border-radius: 999px; padding: 2px 6px;
      font-size: 9.5px; color: #cbd5e1; background: #1b222c; margin-right: 4px;
    }
    .chip.bot { border-color: rgba(168,85,247,.45); color: #e9d5ff; background: rgba(168,85,247,.12); }
    .deep { margin-top: 10px; border-top: 1px solid #232b35; padding-top: 7px; }
    .deep summary { cursor: pointer; font-size: 10.5px; font-weight: 700; color: #cbd5e1; list-style: none; }
    .deep summary::-webkit-details-marker { display: none; }
    .deep summary::after { content: "+"; float: right; color: #64748b; font-size: 13px; }
    .deep[open] summary::after { content: "−"; }
    .deep summary .muted { font-weight: 400; color: #64748b; margin-left: 4px; }
    .deep-profile { display: grid; grid-template-columns: 1fr 1fr; gap: 3px 10px; margin: 8px 0; }
    .deep-profile div { display: flex; justify-content: space-between; gap: 6px; font-size: 10.5px; color: #94a3b8; }
    .deep-profile b { color: #e5e7eb; font-weight: 600; }
    .deep-volume { color: #64748b; font-size: 9.5px; margin: 2px 0 4px; }
    .deep-volume span { color: #475569; }
    .deep-sub { font-size: 9px; text-transform: uppercase; letter-spacing: .08em; color: #8b98a9; margin: 8px 0 3px; font-weight: 700; }
    .cat-row { display: grid; grid-template-columns: 70px 1fr 24px; gap: 6px; align-items: center; margin: 3px 0; font-size: 10.5px; }
    .cat-name { color: #cbd5e1; }
    .cat-bar { height: 5px; background: #252b35; border-radius: 999px; overflow: hidden; }
    .cat-bar span { display: block; height: 100%; border-radius: 999px; }
    .cat-row b { text-align: right; font-size: 10px; color: #e5e7eb; }
    .deep-models { display: flex; flex-wrap: wrap; gap: 6px; align-items: baseline; font-size: 10px; color: #94a3b8; margin-top: 8px; }
    .deep-models .ok { color: #86efac; }
    .deep-models .warn { color: #fbbf24; }
    .sentence { margin: 5px 0; border-left: 2px solid #64748b; padding-left: 7px; }
    .sentence.ai { border-color: #ff5c35; }
    .sentence.human { border-color: #22c55e; }
    .sent-label { display: block; font-size: 9px; text-transform: uppercase; letter-spacing: .06em; color: #8b98a9; }
    .sent-text { display: block; color: #cbd5e1; font-size: 10.5px; margin-top: 1px; }
    .deep-note { color: #64748b; font-size: 9.5px; margin-top: 8px; }
    .feedback, .actions { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 10px; }
    .feedback { border-top: 1px solid #232b35; padding-top: 9px; }
    .feedback-label { width: 100%; color: #94a3b8; font-size: 10.5px; margin-bottom: 1px; }
    .btn {
      border: 1px solid #2f3742; background: #1b222c; color: #e5e7eb;
      border-radius: 8px; padding: 5px 7px; font: 11px/1.2 system-ui, sans-serif; cursor: pointer;
    }
    .btn:hover { background: #252d38; }
    .btn.primary { background: #ff5c35; border-color: #ff5c35; color: #fff; font-weight: 650; }
    .btn.primary:hover { background: #ff704d; }
    .btn.good { border-color: rgba(34,197,94,.45); color: #bbf7d0; }
    .btn.bad { border-color: rgba(255,92,53,.45); color: #ffd2c6; }
    .footer {
      display: flex; align-items: center; justify-content: space-between; gap: 8px;
      border-top: 1px solid #232b35; margin-top: 10px; padding-top: 8px;
      color: #64748b; font-size: 9.5px;
    }
    .link-btn { border: 0; background: transparent; color: #93c5fd; cursor: pointer; font: 10px system-ui; padding: 0; }
    .link-btn:hover { text-decoration: underline; }
    .thank { color: #86efac; font-size: 11px; }
  `;

  function injectPageStyles() {
    if (stylesInjected) return;
    stylesInjected = true;
    const style = document.createElement("style");
    style.id = "aislop-page-styles";
    style.textContent = PAGE_CSS;
    (document.head || document.documentElement).appendChild(style);
  }

  function ensureRelative(el) {
    if (!el) return;
    const pos = getComputedStyle(el).position;
    if (pos === "static") el.style.position = "relative";
  }

  function langOf(entry) {
    return (entry.settings && entry.settings.language) || I.defaultLanguage;
  }

  function t(entry, key) {
    return I.t(key, langOf(entry));
  }

  function labelText(entry) {
    const lang = langOf(entry);
    const result = entry.result;
    if (entry.trusted || result.trustSuppressed) return I.t("badgeTrusted", lang);
    if (result.label === "ai") return I.t("badgeAi", lang);
    if (result.label === "human") return I.t("badgeHuman", lang);
    if (result.label === "bot") return I.t("badgeBot", lang);
    return I.t("badgeUnknown", lang);
  }

  function displayScore(entry) {
    const result = entry.result;
    if (entry.trusted || result.trustSuppressed) return null;
    if (result.label === "ai") return result.score;
    if (result.label === "human") return 1 - result.score;
    if (result.label === "bot") return result.bot.score;
    return null;
  }

  function colorFor(entry) {
    if (entry.trusted || entry.result.trustSuppressed) return COLORS.trusted;
    if (entry.result.label === "ai") return COLORS.ai;
    if (entry.result.label === "human") return COLORS.human;
    if (entry.result.label === "bot") return COLORS.bot;
    if (entry.result.bot && entry.result.bot.label === "suspicious") return COLORS.suspicious;
    return COLORS.unknown;
  }

  function reasonList(reasons, side, lang) {
    if (!reasons || !reasons.length) return "";
    const color = side === "ai" ? COLORS.ai : side === "human" ? COLORS.human : COLORS.bot;
    const arrow = side === "ai" ? "↑" : side === "human" ? "↓" : "•";
    return reasons.map(function (reason) {
      const label = reason.label && (reason.label[lang] || reason.label.en || reason.label.ru) || "";
      return `<li class="reason"><span class="arrow" style="color:${color}">${arrow}</span><span class="reason-text">${U.escapeHtml(label)}</span></li>`;
    }).join("");
  }

  function section(title, inner) {
    if (!inner) return "";
    return `<div class="section"><div class="section-title">${U.escapeHtml(title)}</div><ul class="reasons">${inner}</ul></div>`;
  }

  function renderDeep(entry) {
    const deep = entry.result && entry.result.deep;
    if (!deep) return "";
    const lang = langOf(entry);
    const catLabels = {
      lexicon: t(entry, "categoryLexicon"),
      rhythm: t(entry, "categoryRhythm"),
      voice: t(entry, "categoryVoice"),
      repetition: t(entry, "categoryRepetition"),
      model: t(entry, "categoryModel"),
      account: t(entry, "categoryAccount")
    };
    const profile = deep.profile || {};
    const cells = [
      [t(entry, "profileCliches"), profile.cliches],
      [t(entry, "profileHumanMarkers"), profile.humanMarkers],
      [t(entry, "profileVocabulary"), profile.vocabulary],
      [t(entry, "profileBurstiness"), profile.burstiness],
      [t(entry, "profileRepeats"), profile.repeatedBigrams + "%"],
      [t(entry, "profileTypos"), profile.typos]
    ];
    const profileHtml = cells.map(function (cell) {
      return `<div><span>${U.escapeHtml(cell[0])}</span><b>${U.escapeHtml(cell[1] == null ? "—" : cell[1])}</b></div>`;
    }).join("");
    const categories = (deep.categories || []).map(function (cat) {
      const color = cat.score >= 55 ? COLORS.ai : cat.score <= 45 ? COLORS.human : "#94a3b8";
      return `<div class="cat-row"><span class="cat-name">${U.escapeHtml(catLabels[cat.key] || cat.key)}</span><span class="cat-bar"><span style="width:${cat.score}%;background:${color}"></span></span><b>${cat.score}</b></div>`;
    }).join("");
    const agreement = deep.agreement || {};
    const modelText = `${t(entry, "categoryModel")}: word ${agreement.word}% · char ${agreement.char}% · style ${agreement.style}%`;
    const agreeText = agreement.agree
      ? `<span class="ok">${U.escapeHtml(t(entry, "modelsAgree"))}</span>`
      : `<span class="warn">${U.escapeHtml(t(entry, "modelsDisagree"))}</span>`;
    const sentenceHtml = (deep.sentences || []).map(function (sentence) {
      const label = sentence.side === "ai" ? t(entry, "topAiSentence") : t(entry, "topHumanSentence");
      return `<div class="sentence ${sentence.side}"><span class="sent-label">${U.escapeHtml(label)} · ${Math.round((sentence.score || 0) * 100)}%</span><span class="sent-text">«${U.escapeHtml(sentence.text)}»</span></div>`;
    }).join("");
    return `<details class="deep" open>
      <summary>${U.escapeHtml(t(entry, "deepAnalysis"))} <span class="muted">${U.escapeHtml(t(entry, "deepHint"))}</span></summary>
      <div class="deep-profile">${profileHtml}</div>
      <div class="deep-volume">${U.escapeHtml(t(entry, "profileVolume"))}: ${profile.words || 0} ${U.escapeHtml(t(entry, "profileWords").toLowerCase())} · ${profile.sentences || 0} ${U.escapeHtml(t(entry, "profileSentences").toLowerCase())} <span>${U.escapeHtml(t(entry, "referenceOnly"))}</span></div>
      <div class="deep-sub">${U.escapeHtml(t(entry, "categories"))}</div>
      ${categories}
      <div class="deep-models">${U.escapeHtml(modelText)} ${agreeText}</div>
      ${sentenceHtml ? `<div class="deep-sub">${U.escapeHtml(t(entry, "topAiSentence"))} / ${U.escapeHtml(t(entry, "topHumanSentence"))}</div>${sentenceHtml}` : ""}
      <div class="deep-note">${U.escapeHtml(t(entry, "deepNote"))}</div>
    </details>`;
  }

  function initialsFor(name) {
    const clean = String(name || "").replace(/^@|^u\//, "").trim();
    if (!clean) return "?";
    const parts = clean.split(/\s+/).filter(Boolean);
    if (parts.length > 1) return (parts[0].charAt(0) + parts[1].charAt(0)).toUpperCase();
    return clean.slice(0, 2).toUpperCase();
  }

  function safeAvatarSrc(src) {
    const value = String(src || "").trim();
    return /^(https?:\/\/|data:image\/|blob:)/i.test(value) ? value : "";
  }

  function renderAccount(entry) {
    const account = entry.result && entry.result.account;
    if (!account || !entry.data || !entry.data.authorMeta) return "";
    const settings = entry.settings || {};
    const lang = langOf(entry);
    const showAvatar = settings.showAccountAvatar !== false;
    const showAge = settings.showAccountAge !== false;
    const showPosts = settings.showAccountPosts !== false;
    const trust = Math.round((account.trust || 0.5) * 100);
    const color = account.label === "trusted" ? COLORS.human : account.label === "suspicious" ? COLORS.ai : "#94a3b8";
    const label = account.label === "trusted"
      ? t(entry, "accountTrusted")
      : account.label === "suspicious"
        ? t(entry, "accountSuspicious")
        : t(entry, "accountNeutral");
    const name = String(account.name || (entry.data && entry.data.authorName) || (entry.data && entry.data.author) || "").trim();
    const handle = String(account.handle || "").replace(/^@/, "").trim();
    const handleText = handle && name.toLowerCase().indexOf(handle.toLowerCase()) === -1 ? "@" + handle : "";
    const avatarSrc = safeAvatarSrc(account.avatarSrc);
    const avatarHtml = showAvatar
      ? `<span class="account-avatar">${avatarSrc
          ? `<img src="${U.escapeAttr(avatarSrc)}" alt="" loading="lazy" referrerpolicy="no-referrer">`
          : U.escapeHtml(initialsFor(name || handle))}</span>`
      : "";
    const nameHtml = name || handleText
      ? `<div class="account-name"><b>${U.escapeHtml(name || "@" + handle)}</b>${handleText ? `<span>${U.escapeHtml(handleText)}</span>` : ""}</div>`
      : "";
    const profileHtml = avatarHtml || nameHtml
      ? `<div class="account-profile">${avatarHtml}${nameHtml}</div>`
      : "";
    const chips = [];
    if (showAge) {
      chips.push(`${t(entry, "accountAge")}: ${account.ageDays != null ? U.formatAgeDays(account.ageDays) : t(entry, "accountAgeUnknown")}`);
    }
    if (account.verified) chips.push(t(entry, "accountVerified"));
    if (showPosts && account.postsInFeed) chips.push(`${t(entry, "accountPosts")}: ${account.postsInFeed}`);
    if (account.postKarma != null || account.commentKarma != null) {
      chips.push(`${t(entry, "accountKarma")}: ${account.postKarma != null ? account.postKarma : "—"} / ${account.commentKarma != null ? account.commentKarma : "—"}`);
    }
    if (account.duplicateText) chips.push(t(entry, "accountDuplicates"));
    if (account.nearDuplicateText) chips.push(t(entry, "accountNearDuplicates"));
    if (account.repeatedText) chips.push(t(entry, "accountRepeats"));
    if (account.defaultAvatar) chips.push(t(entry, "accountDefaultAvatar"));
    if (account.localHistory) {
      chips.push(`${t(entry, "accountHistory")}: ${account.localHistory.seen || 0} ${t(entry, "accountSeen")}`);
      if ((account.localHistory.ai || 0) + (account.localHistory.human || 0) > 0) {
        chips.push(`${t(entry, "accountFeedback")}: AI ${account.localHistory.ai || 0} / ${account.localHistory.human || 0}`);
      }
    }
    const chipsHtml = chips.map(function (chip) {
      return `<span class="account-chip">${U.escapeHtml(chip)}</span>`;
    }).join("");
    const reasons = (account.reasons || []).map(function (reason) {
      const text = reason.label && (reason.label[lang] || reason.label.en || reason.label.ru) || "";
      const arrow = reason.side === "ai" ? "↑" : "↓";
      const arrowColor = reason.side === "ai" ? COLORS.ai : COLORS.human;
      return `<li class="reason"><span class="arrow" style="color:${arrowColor}">${arrow}</span><span class="reason-text">${U.escapeHtml(text)}</span></li>`;
    }).join("");
    return `<div class="section account">
      <div class="section-title">${U.escapeHtml(t(entry, "accountTitle"))} · ${U.escapeHtml(label)}</div>
      ${profileHtml}
      <div class="account-head"><span>${U.escapeHtml(t(entry, "accountTrust"))}</span><span class="account-bar"><span style="width:${trust}%;background:${color}"></span></span><b>${trust}%</b></div>
      ${chipsHtml ? `<div class="account-chips">${chipsHtml}</div>` : ""}
      ${reasons ? `<ul class="reasons">${reasons}</ul>` : ""}
      ${!account.available ? `<div class="muted" style="font-size:10.5px">${U.escapeHtml(t(entry, "accountNoHistory"))}</div>` : ""}
      <div class="deep-note">${U.escapeHtml(t(entry, "accountNote"))}</div>
    </div>`;
  }

  function renderPeer(entry) {
    const peer = entry.result && entry.result.peer;
    if (!peer) return "";
    const label = peer.label === "ai" ? t(entry, "peerAi") : t(entry, "peerHuman");
    const date = peer.ts ? " · " + new Date(peer.ts).toLocaleDateString() : "";
    return `<div class="section peer-section">
      <div class="section-title">${U.escapeHtml(t(entry, "peerTitle"))}</div>
      <div class="peer-box"><b>${U.escapeHtml(peer.peerName || "peer")}</b> · ${U.escapeHtml(label)}${U.escapeHtml(date)}</div>
      ${peer.suppressed ? `<div class="peer-conflict">${U.escapeHtml(t(entry, "peerSuppressed"))}</div>` : ""}
      ${peer.conflict ? `<div class="peer-conflict">${U.escapeHtml(t(entry, "peerConflict"))}</div>` : ""}
      <div class="deep-note">${U.escapeHtml(t(entry, "peerNote"))}</div>
    </div>`;
  }

  function renderPanel(entry) {
    const lang = langOf(entry);
    const result = entry.result;
    const color = colorFor(entry);
    const score = displayScore(entry);
    const scorePct = score == null ? null : Math.round(score * 100);
    const summary = entry.trusted
      ? { ru: "Автор в белом списке", en: "Author is whitelisted" }
      : result.summary || { ru: "Недостаточно сигналов", en: "Not enough signal" };
    const showReasons = entry.settings.showReasons !== false;
    const showDeep = entry.settings.showDeep !== false;
    const aiReasons = showReasons ? (result.reasons || []).filter(function (r) { return r.side === "ai"; }) : [];
    const humanReasons = showReasons ? (result.reasons || []).filter(function (r) { return r.side === "human"; }) : [];
    const unknownReasons = showReasons ? (result.reasons || []).filter(function (r) { return r.side === "unknown"; }) : [];

    const bot = result.bot || { score: 0, label: "unknown", reasons: [] };
    const botHtml = showReasons && (bot.score >= 0.4 || bot.label === "bot")
      ? `<div class="section"><div class="section-title">${U.escapeHtml(t(entry, "botSignals"))} · ${Math.round(bot.score * 100)}%</div><ul class="reasons">${reasonList(bot.reasons, "bot", lang)}</ul></div>`
      : "";

    const aiImages = showReasons ? (result.images || []).filter(function (img) { return img.analysis && img.analysis.label === "ai"; }) : [];
    let imageHtml = "";
    if (aiImages.length) {
      imageHtml = `<div class="section"><div class="section-title">${U.escapeHtml(t(entry, "imageSignals"))}</div><ul class="reasons">` +
        aiImages.map(function (img) {
          const scoreText = Math.round((img.analysis.score || 0) * 100) + "%";
          const reasons = (img.analysis.reasons || []).map(function (r) {
            return U.escapeHtml(r.label[lang] || r.label.en || r.label.ru);
          }).join(" · ");
          return `<li class="reason"><span class="arrow" style="color:${COLORS.ai}">•</span><span class="reason-text"><b>${U.escapeHtml(t(entry, "badgeImage"))} ${scoreText}</b>${reasons ? " — " + reasons : ""}</span></li>`;
        }).join("") +
        `</ul><div class="muted" style="font-size:10px;margin-top:3px">${U.escapeHtml(t(entry, "imageMetaNote"))}</div></div>`;
    }

    const videoAnalysis = showReasons && result.video && result.video.analysis;
    const videoHasReasons = !!(videoAnalysis && videoAnalysis.reasons && videoAnalysis.reasons.length);
    const videoHighlights = (videoAnalysis && Array.isArray(videoAnalysis.highlights)) ? videoAnalysis.highlights : [];
    const videoHighlightsHtml = videoHighlights.map(function (item) {
      const label = item.side === "ai" ? t(entry, "topAiSentence") : t(entry, "topHumanSentence");
      return `<div class="sent"><span class="sent-label">${U.escapeHtml(label)}</span><span class="sent-text">${U.escapeHtml(item.text || "")}</span></div>`;
    }).join("");
    const videoHtml = videoAnalysis && (videoAnalysis.label === "ai" || videoHasReasons || videoHighlights.length)
      ? `<div class="section"><div class="section-title">${U.escapeHtml(t(entry, "videoSignals"))}</div>${videoAnalysis.suppressed
          ? `<div class="muted" style="font-size:10.5px">${U.escapeHtml(t(entry, "videoSuppressed"))}</div>`
          : `${videoAnalysis.label !== "ai" ? `<div class="muted" style="font-size:10.5px">${U.escapeHtml(t(entry, "videoSignalsPartial"))}</div>` : ""}<ul class="reasons">${reasonList(videoAnalysis.reasons, videoAnalysis.label === "ai" ? "ai" : "unknown", lang)}</ul>${videoHighlightsHtml}`}<div class="muted" style="font-size:10px;margin-top:3px">${U.escapeHtml(t(entry, "videoMetaNote"))}</div></div>`
      : "";

    const noReasons = showReasons && (!aiReasons.length && !humanReasons.length)
      ? `<div class="section"><div class="muted" style="font-size:11px">${U.escapeHtml(t(entry, "noReasons"))}</div></div>`
      : "";
    const hiddenEvidence = !showReasons
      ? `<div class="section"><div class="muted" style="font-size:10.5px">${U.escapeHtml(t(entry, "evidenceHidden"))} · <button class="link-btn" data-action="settings">${U.escapeHtml(t(entry, "evidenceHiddenHint"))}</button></div></div>`
      : "";
    const deepHtml = showDeep ? renderDeep(entry) : "";
    const accountHtml = renderAccount(entry);
    const peerHtml = renderPeer(entry);
    const evidence = result.evidence;
    const evidenceClass = result.trustSuppressed ? "trusted" : evidence && evidence.ai > evidence.human ? "ai" : "human";
    const evidenceSuffix = result.trustSuppressed
      ? t(entry, "evidenceSuppressed")
      : evidence && evidence.conflict ? t(entry, "evidenceReduced") : "";
    const evidenceHtml = evidence
      ? `<div class="evidence-line ${evidenceClass}">${U.escapeHtml(I.t("evidenceLine", lang, { ai: evidence.ai, human: evidence.human }))}${U.escapeHtml(evidenceSuffix)}</div>`
      : "";

    const feedbackHtml = entry.feedback
      ? `<div class="thank">${U.escapeHtml(t(entry, "feedbackThanks"))}</div>`
      : `<div class="feedback">
          <div class="feedback-label">${U.escapeHtml(t(entry, "feedbackPrompt"))}</div>
          <button class="btn good" data-action="feedback-human">${U.escapeHtml(t(entry, "thisIsHuman"))}</button>
          <button class="btn bad" data-action="feedback-ai">${U.escapeHtml(t(entry, "thisIsAI"))}</button>
        </div>`;

    const hidden = entry.hiddenByUser;
    const hideLabel = entry.type === "image"
      ? (hidden ? t(entry, "showImage") : t(entry, "hideImage"))
      : (hidden ? t(entry, "showPost") : t(entry, "hidePost"));
    const authorLine = entry.data && entry.data.author
      ? `${U.escapeHtml(t(entry, "author"))}: ${U.escapeHtml(entry.data.author)}`
      : `${U.escapeHtml(t(entry, "site"))}: ${U.escapeHtml((entry.data && entry.data.platform) || "")}`;

    const panel = `
      <div class="panel" role="dialog" aria-label="${U.escapeHtml(t(entry, "panelTitle"))}" ${entry.open ? "" : "hidden"}>
        <div class="panel-head">
          <div class="brand"><span class="logo"></span><span>${U.escapeHtml(t(entry, "panelTitle"))}</span></div>
          <button class="icon-btn" data-action="close" aria-label="${U.escapeHtml(t(entry, "close"))}">×</button>
        </div>
        <div class="verdict">
          <span class="verdict-dot" style="background:${color}"></span>
          <div>
            <div class="verdict-title">${U.escapeHtml(summary[lang] || summary.en || summary.ru)}</div>
            <div class="verdict-sub">${authorLine} · ${U.escapeHtml((entry.data && entry.data.platform) || "")}</div>
          </div>
        </div>
        ${scorePct == null ? "" : `
        <div class="score-row">
          <span class="score-label">${U.escapeHtml(t(entry, "confidence"))}</span>
          <span class="bar"><span style="width:${scorePct}%;background:${color}"></span></span>
          <span class="score-value" style="color:${color}">${scorePct}%</span>
        </div>`}
        ${evidenceHtml}
        ${accountHtml}
        ${peerHtml}
        ${aiReasons.length ? section(t(entry, "aiSignals"), reasonList(aiReasons, "ai", lang)) : ""}
        ${humanReasons.length ? section(t(entry, "humanSignals"), reasonList(humanReasons, "human", lang)) : ""}
        ${unknownReasons.length ? section(t(entry, "reasons"), reasonList(unknownReasons, "unknown", lang)) : ""}
        ${noReasons}
        ${hiddenEvidence}
        ${deepHtml}
        ${botHtml}
        ${imageHtml}
        ${videoHtml}
        ${feedbackHtml}
        <div class="actions">
          ${entry.data && entry.data.author ? `<button class="btn" data-action="whitelist">${U.escapeHtml(entry.trusted ? t(entry, "whitelistRemove") : t(entry, "whitelistAdd"))}</button>` : ""}
          <button class="btn" data-action="toggle-hide">${U.escapeHtml(hideLabel)}</button>
          ${result.label === "ai" && entry.result.images && entry.result.images.length ? `<button class="btn" data-action="hide-images">${U.escapeHtml(t(entry, "hideImage"))}</button>` : ""}
          <button class="btn" data-action="copy-json">${U.escapeHtml(t(entry, "copyJson"))}</button>
        </div>
        <div class="footer">
          <span>${U.escapeHtml(t(entry, "privacyNote"))}</span>
          <button class="link-btn" data-action="settings">${U.escapeHtml(t(entry, "openSettings"))}</button>
        </div>
      </div>`;

    return panel;
  }

  function renderBadge(entry) {
    const lang = langOf(entry);
    const result = entry.result;
    const color = colorFor(entry);
    const label = labelText(entry);
    const score = displayScore(entry);
    const showScore = score != null && entry.settings.showConfidence !== false;
    const botMini = result.bot && result.bot.label === "bot" && !entry.trusted
      ? `<span class="bot-mini">${U.escapeHtml(I.t("badgeBot", lang))}</span>`
      : "";
    const videoMini = result.video && result.video.analysis && result.video.analysis.label === "ai" && !result.video.analysis.suppressed && !entry.trusted
      ? `<span class="video-mini">${U.escapeHtml(I.t("badgeVideo", lang))}</span>`
      : "";
    const peerMini = result.peer && !entry.trusted
      ? `<span class="peer-mini">${U.escapeHtml(I.t("peerMini", lang))} ${U.escapeHtml(result.peer.label === "ai" ? "AI" : "H")}</span>`
      : "";
    const officialMini = result.officialAi ? `<span class="yt-mini">YouTube</span>` : "";
    return `<button class="badge" data-action="toggle" aria-expanded="${entry.open ? "true" : "false"}" aria-label="${U.escapeHtml(label + (showScore ? " " + Math.round(score * 100) + "%" : ""))}" style="background:${color}">
      <span class="dot"></span>
      <span>${U.escapeHtml(label)}</span>
      ${showScore ? `<span class="badge-score">${Math.round(score * 100)}%</span>` : ""}
      ${officialMini}
      ${botMini}
      ${videoMini}
      ${peerMini}
    </button>`;
  }

  function render(entry) {
    const root = entry.shadow.querySelector(".root");
    if (!root) return;
    root.innerHTML = renderBadge(entry) + renderPanel(entry);
    const panel = entry.shadow.querySelector(".panel");
    if (panel) panel.hidden = !entry.open;
    if (entry.open) positionPanel(entry);
  }

  function positionPanel(entry) {
    const panel = entry.shadow.querySelector(".panel");
    if (!panel || panel.hidden) return;
    const hostRect = entry.host.getBoundingClientRect();
    panel.style.maxHeight = Math.max(220, window.innerHeight - 20) + "px";
    const panelRect = panel.getBoundingClientRect();
    const width = panelRect.width || 340;
    let left = hostRect.right - width;
    left = Math.max(8, Math.min(window.innerWidth - width - 8, left));
    let top = hostRect.bottom + 7;
    if (top + panelRect.height > window.innerHeight - 8) {
      top = Math.max(8, hostRect.top - panelRect.height - 7);
    }
    panel.style.left = left + "px";
    panel.style.top = top + "px";
  }

  function updatePanel(entry) {
    const panel = entry.shadow.querySelector(".panel");
    const badge = entry.shadow.querySelector(".badge");
    if (panel) panel.hidden = !entry.open;
    if (badge) badge.setAttribute("aria-expanded", entry.open ? "true" : "false");
    if (entry.open) {
      positionPanel(entry);
      requestAnimationFrame(function () { positionPanel(entry); });
    }
  }

  function closeAll() {
    mounted.forEach(function (entry) {
      if (entry.open) {
        entry.open = false;
        updatePanel(entry);
      }
    });
  }

  function bindGlobalListeners() {
    if (globalListeners) return;
    globalListeners = true;
    document.addEventListener("click", function (event) {
      const path = event.composedPath ? event.composedPath() : [];
      const inside = path.some(function (el) { return el && el.classList && el.classList.contains("aislop-badge-host"); });
      if (!inside) closeAll();
    }, true);
    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape") closeAll();
    }, true);
    window.addEventListener("scroll", closeAll, { passive: true });
    window.addEventListener("resize", closeAll, { passive: true });
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(function () { return true; }, function () { return legacyCopy(text); });
    }
    return Promise.resolve(legacyCopy(text));
  }

  function legacyCopy(text) {
    try {
      const area = document.createElement("textarea");
      area.value = text;
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand("copy");
      area.remove();
      return ok;
    } catch (_) {
      return false;
    }
  }

  function reportFor(entry) {
    const result = entry.result || {};
    const data = entry.data || {};
    function labels(list) {
      return (list || []).map(function (reason) {
        return {
          side: reason && reason.side || "",
          kind: reason && reason.kind || "",
          label: reason && reason.label ? (reason.label.en || reason.label.ru || "") : ""
        };
      });
    }
    return {
      app: "AI-Slop Firewall",
      version: result.version || "",
      exportedAt: new Date().toISOString(),
      site: data.platform || "",
      id: data.id || "",
      author: data.author || data.authorName || "",
      label: result.label || "unknown",
      score: Number((Number(result.score) || 0).toFixed(3)),
      confidence: Number((Number(result.confidence) || 0).toFixed(3)),
      officialAi: !!result.officialAi,
      summary: result.summary || null,
      evidence: result.evidence || null,
      thresholds: result.thresholds || null,
      reasons: labels(result.reasons),
      account: result.account ? {
        trust: result.account.trust,
        label: result.account.label,
        ageDays: result.account.ageDays,
        videoCount: result.account.videoCount,
        subscribers: result.account.subscribers,
        postKarma: result.account.postKarma,
        commentKarma: result.account.commentKarma,
        postsInFeed: result.account.postsInFeed,
        duplicateText: !!result.account.duplicateText,
        nearDuplicateText: !!result.account.nearDuplicateText,
        repeatedText: !!result.account.repeatedText,
        reasons: labels(result.account.reasons)
      } : null,
      bot: result.bot ? { label: result.bot.label, score: result.bot.score, reasons: labels(result.bot.reasons) } : null,
      video: result.video && result.video.analysis ? {
        label: result.video.analysis.label,
        score: result.video.analysis.score,
        reasons: labels(result.video.analysis.reasons),
        highlights: result.video.analysis.highlights || []
      } : null,
      peer: result.peer || null
    };
  }

  function handleAction(entry, action, event) {
    if (!action) return;
    event.preventDefault();
    event.stopPropagation();
    if (action === "copy-json") {
      const button = event.target;
      copyText(JSON.stringify(reportFor(entry), null, 2)).then(function (ok) {
        if (!ok || !button) return;
        const old = button.textContent;
        button.textContent = t(entry, "copied");
        setTimeout(function () {
          if (button.isConnected) button.textContent = old;
        }, 1500);
      });
      return;
    }
    if (action === "toggle") {
      entry.open = !entry.open;
      updatePanel(entry);
      return;
    }
    if (action === "close") {
      entry.open = false;
      updatePanel(entry);
      return;
    }
    if (action === "feedback-human" || action === "feedback-ai") {
      entry.feedback = action === "feedback-human" ? "human" : "ai";
      if (entry.callbacks && entry.callbacks.onFeedback) entry.callbacks.onFeedback(entry, entry.feedback);
      render(entry);
      return;
    }
    if (action === "whitelist") {
      entry.trusted = !entry.trusted;
      if (entry.callbacks && entry.callbacks.onWhitelist) entry.callbacks.onWhitelist(entry, entry.trusted);
      render(entry);
      return;
    }
    if (action === "toggle-hide") {
      entry.hiddenByUser = !entry.hiddenByUser;
      if (entry.callbacks && entry.callbacks.onToggleHide) entry.callbacks.onToggleHide(entry, entry.hiddenByUser);
      render(entry);
      return;
    }
    if (action === "hide-images") {
      if (entry.callbacks && entry.callbacks.onHideImages) entry.callbacks.onHideImages(entry);
      return;
    }
    if (action === "settings") {
      if (entry.callbacks && entry.callbacks.onOpenSettings) entry.callbacks.onOpenSettings(entry);
      return;
    }
  }

  function createShadow(host, entry) {
    const shadow = host.attachShadow({ mode: "open" });
    shadow.innerHTML = `<style>${SHADOW_CSS}</style><div class="root"></div>`;
    entry.shadow = shadow;
    shadow.addEventListener("click", function (event) {
      const target = event.target && event.target.closest ? event.target.closest("[data-action]") : null;
      if (target) handleAction(entry, target.getAttribute("data-action"), event);
    });
    return shadow;
  }

  function applyAction(item, result, settings) {
    if (!item) return;
    const action = settings.action || "label";
    const shouldAct = result && (result.label === "ai" || result.label === "bot");
    item.classList.remove("aislop-blur", "aislop-collapse", "aislop-hide");
    const old = item.querySelector(":scope > .aislop-placeholder");
    if (old) old.remove();
    if (!shouldAct || action === "label") return;
    if (action === "blur") {
      item.classList.add("aislop-blur");
    } else if (action === "collapse") {
      item.classList.add("aislop-collapse");
    } else if (action === "hide") {
      item.classList.add("aislop-hide");
      const lang = (settings && settings.language) || I.defaultLanguage;
      const ph = document.createElement("div");
      ph.className = "aislop-placeholder";
      ph.innerHTML = `<span>${U.escapeHtml(I.t("verdictAi", lang))}</span><button type="button">${U.escapeHtml(I.t("showPost", lang))}</button>`;
      ph.querySelector("button").addEventListener("click", function (event) {
        event.preventDefault();
        event.stopPropagation();
        item.classList.remove("aislop-hide");
        ph.remove();
      });
      item.appendChild(ph);
    }
  }

  function youtubeTimeElement(anchor) {
    if (!anchor) return null;
    const line = anchor.querySelector("#metadata-line");
    if (line) {
      const spans = line.querySelectorAll(".inline-metadata-item");
      if (spans.length) return spans[spans.length - 1];
      const published = line.querySelector("#published-time-text, .published-time-text");
      if (published) return published;
    }
    const legacy = anchor.querySelector("#published-time-text, .published-time-text");
    if (legacy) return legacy;
    const modern = anchor.querySelectorAll("yt-content-metadata-view-model span, yt-lockup-metadata-view-model span");
    for (let i = modern.length - 1; i >= 0; i--) {
      const value = (modern[i].innerText || modern[i].textContent || "").trim();
      if (value && U.parseAgeDays(value) != null) return modern[i];
    }
    return null;
  }

  function youtubeInlineTarget(anchor) {
    if (!anchor) return null;
    const time = youtubeTimeElement(anchor);
    if (time) return { mode: "after", node: time };
    const line = anchor.querySelector("#metadata-line");
    if (line) return { mode: "append", node: line };
    const info = anchor.querySelector("#info-strings");
    if (info) return { mode: "append", node: info };
    const row = anchor.querySelector("yt-content-metadata-view-model .ytContentMetadataViewModelMetadataRowWrap");
    if (row) return { mode: "append", node: row };
    return null;
  }

  function mountBadge(anchor, result, data, settings, callbacks) {
    if (!anchor || !result) return null;
    if (badgeByAnchor.has(anchor)) return badgeByAnchor.get(anchor);
    injectPageStyles();
    bindGlobalListeners();
    const host = document.createElement("div");
    host.className = "aislop-badge-host";
    host.setAttribute("data-aislop-badge", "1");
    const platform = String((data && data.platform) || "").toLowerCase();
    const isYoutube = platform.indexOf("youtube") !== -1;
    const inlineTarget = isYoutube ? youtubeInlineTarget(anchor) : null;
    if (inlineTarget) {
      host.className = "aislop-badge-host aislop-inline-badge-host";
      host.setAttribute("data-aislop-inline", "1");
    } else {
      ensureRelative(anchor);
      if (platform.indexOf("twitter") !== -1) host.style.setProperty("right", "48px", "important");
      else if (platform.indexOf("reddit") !== -1) host.style.setProperty("right", "44px", "important");
      else if (isYoutube) host.style.setProperty("right", "42px", "important");
    }
    const entry = {
      type: "post",
      host: host,
      anchor: anchor,
      result: result,
      data: data || {},
      settings: settings || {},
      callbacks: callbacks || {},
      open: false,
      trusted: !!(data && data.trusted),
      feedback: null,
      hiddenByUser: false
    };
    entry.hiddenByUser = !entry.trusted && (result.label === "ai" || result.label === "bot") && settings && settings.action === "hide";
    createShadow(host, entry);
    if (inlineTarget) {
      if (inlineTarget.mode === "after") inlineTarget.node.insertAdjacentElement("afterend", host);
      else inlineTarget.node.appendChild(host);
    } else {
      anchor.appendChild(host);
    }
    badgeByAnchor.set(anchor, host);
    mounted.push(entry);
    render(entry);
    applyAction(anchor, result, settings);
    return host;
  }

  function markOfficialAi(anchor) {
    if (!anchor) return false;
    let entry = null;
    for (let i = 0; i < mounted.length; i++) {
      const item = mounted[i];
      if (item && (item.anchor === anchor || (item.host && item.host.parentElement === anchor))) {
        entry = item;
        break;
      }
    }
    if (!entry) return false;
    if (entry.result.officialAi) return true;
    entry.result.officialAi = true;
    entry.result.label = "ai";
    entry.result.score = Math.max(Number(entry.result.score) || 0, 0.99);
    entry.result.confidence = 0.99;
    entry.result.summary = {
      ru: "YouTube официально пометил видео как сделанное с AI",
      en: "YouTube officially labels this video as made with AI"
    };
    entry.result.reasons = (entry.result.reasons || []).filter(function (reason) {
      return reason && reason.kind !== "youtube-official";
    });
    entry.result.reasons.unshift({
      kind: "youtube-official",
      side: "ai",
      weight: 1,
      label: {
        ru: "YouTube официально пометил видео как сделанное с AI",
        en: "YouTube officially labels this video as made with AI"
      }
    });
    if (entry.result.evidence) {
      entry.result.evidence.ai = Math.max(Number(entry.result.evidence.ai) || 0, 3);
    } else {
      entry.result.evidence = { ai: 3, human: 0, conflict: false };
    }
    entry.trusted = false;
    render(entry);
    applyAction(anchor, entry.result, entry.settings);
    return true;
  }

  function mountImageBadge(img, analysis, settings, callbacks) {
    if (!img || !analysis || analysis.label !== "ai") return null;
    if (imageBadgeByImage.has(img)) return imageBadgeByImage.get(img);
    const parent = img.parentElement;
    if (!parent) return null;
    injectPageStyles();
    bindGlobalListeners();
    ensureRelative(parent);
    const host = document.createElement("div");
    host.className = "aislop-badge-host aislop-image-badge-host";
    host.setAttribute("data-aislop-image-badge", "1");
    const entry = {
      type: "image",
      host: host,
      anchor: parent,
      image: img,
      result: {
        label: "ai",
        score: analysis.score,
        summary: { ru: "AI-изображение", en: "AI image" },
        reasons: (analysis.reasons || []).map(function (r) { return { side: "ai", label: r.label }; }),
        bot: { score: 0, label: "unknown", reasons: [] },
        images: [],
        video: null
      },
      data: { author: "", platform: "AI image" },
      settings: settings || {},
      callbacks: callbacks || {},
      open: false,
      trusted: false,
      feedback: null,
      hiddenByUser: false
    };
    createShadow(host, entry);
    parent.appendChild(host);
    imageBadgeByImage.set(img, host);
    mounted.push(entry);
    render(entry);
    if ((settings && settings.action) === "blur" || (settings && settings.action) === "hide") {
      img.classList.add("aislop-image-ai");
    }
    return host;
  }

  function updateAll(settings) {
    mounted.forEach(function (entry) {
      entry.settings = settings;
      if (entry.type === "post") {
        if (settings.action === "hide" && (entry.result.label === "ai" || entry.result.label === "bot")) {
          entry.hiddenByUser = true;
        } else if (settings.action !== "hide") {
          entry.hiddenByUser = false;
        }
        applyAction(entry.anchor, entry.result, settings);
      }
      if (entry.type === "image") {
        if (settings.action === "blur" || settings.action === "hide") entry.image.classList.add("aislop-image-ai");
        else entry.image.classList.remove("aislop-image-ai");
      }
      render(entry);
    });
  }

  function removeAll() {
    document.querySelectorAll('img[data-aislop-hidden="1"]').forEach(function (img) {
      img.style.display = "";
      img.removeAttribute("data-aislop-hidden");
    });
    mounted.forEach(function (entry) {
      if (entry.type === "post") {
        applyAction(entry.anchor, { label: "unknown" }, { action: "label" });
      }
      if (entry.type === "image") entry.image.classList.remove("aislop-image-ai");
      if (entry.host && entry.host.parentNode) entry.host.remove();
    });
    mounted = [];
    badgeByAnchor = new WeakMap();
    imageBadgeByImage = new WeakMap();
  }

  NS.injectPageStyles = injectPageStyles;
  NS.mountBadge = mountBadge;
  NS.markOfficialAi = markOfficialAi;
  NS.mountImageBadge = mountImageBadge;
  NS.applyAction = applyAction;
  NS.updateAll = updateAll;
  NS.removeAll = removeAll;
  NS.closeAll = closeAll;
})();
