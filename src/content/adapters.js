/* Site adapters. Selectors are best-effort and may need updates after a redesign. */
(function () {
  "use strict";

  const NS = (globalThis.AISlopAdapters = globalThis.AISlopAdapters || {});
  const U = globalThis.AISlopUtils;

  const PLATFORMS = {
    x: "X / Twitter",
    reddit: "Reddit",
    youtube: "YouTube",
    google: "Google",
    vk: "VK",
    demo: "Demo"
  };

  function txt(el, selectors) {
    if (!el) return "";
    const list = Array.isArray(selectors) ? selectors : [selectors];
    for (let i = 0; i < list.length; i++) {
      const found = el.querySelector(list[i]);
      if (found) {
        const value = (found.innerText || found.textContent || "").trim();
        if (value) return value;
      }
    }
    return "";
  }

  function attr(el, name) {
    return el && el.getAttribute ? el.getAttribute(name) || "" : "";
  }

  function firstMatch(el, selectors) {
    if (!el) return null;
    const list = Array.isArray(selectors) ? selectors : [selectors];
    for (let i = 0; i < list.length; i++) {
      const found = el.querySelector(list[i]);
      if (found) return found;
    }
    return null;
  }

  function parseHandle(text) {
    const match = String(text || "").match(/@([A-Za-z0-9_]{1,30})/);
    return match ? match[1] : "";
  }

  function parseName(text, handle) {
    const lines = String(text || "").split("\n").map(function (s) { return s.trim(); }).filter(Boolean);
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (!line.startsWith("@") && line !== "·" && !/^\d+[smhdwy]?$/.test(line) && line !== handle) return line;
    }
    return handle || "";
  }

  function imageInfo(img) {
    if (!img) return null;
    const src = img.currentSrc || img.src || "";
    if (!src) return null;
    let filename = "";
    try {
      filename = new URL(src, location.href).pathname.split("/").pop() || "";
    } catch (_) {}
    return {
      element: img,
      src: src,
      alt: img.alt || "",
      title: img.title || "",
      filename: filename,
      width: img.naturalWidth || img.width || 0,
      height: img.naturalHeight || img.height || 0
    };
  }

  function uniqueImages(images) {
    const seen = new Set();
    const out = [];
    images.forEach(function (img) {
      if (!img || !img.src) return;
      const key = img.src;
      if (seen.has(key)) return;
      seen.add(key);
      out.push(img);
    });
    return out.slice(0, 6);
  }

  function extractImages(el, selectors, filter) {
    if (!el) return [];
    const list = Array.isArray(selectors) ? selectors : [selectors];
    const images = [];
    list.forEach(function (selector) {
      el.querySelectorAll(selector).forEach(function (img) {
        if (filter && !filter(img)) return;
        const info = imageInfo(img);
        if (info) images.push(info);
      });
    });
    return uniqueImages(images);
  }

  function videoInfo(el) {
    if (!el) return null;
    const video = el.querySelector("video");
    if (!video) return null;
    return {
      title: txt(el, ["#video-title", "h3"]),
      description: txt(el, ["#description", "#description-text"]),
      disclosure: "",
      channel: txt(el, ["#channel-name", "ytd-channel-name"])
    };
  }

  function detectSite() {
    const host = (location.hostname || "").replace(/^www\./, "").toLowerCase();
    if (host === "x.com" || host === "twitter.com") return { key: "x", name: PLATFORMS.x };
    if (host === "reddit.com" || host.endsWith(".reddit.com")) return { key: "reddit", name: PLATFORMS.reddit };
    if (host === "youtube.com" || host.endsWith(".youtube.com") || host === "youtu.be") return { key: "youtube", name: PLATFORMS.youtube };
    if (host === "vk.com" || host.endsWith(".vk.com") || host === "vk.ru" || host.endsWith(".vk.ru")) return { key: "vk", name: PLATFORMS.vk };
    if (/google\.[a-z.]+$/.test(host) || host === "google.com") {
      if (location.pathname.indexOf("/search") === 0 || location.pathname.indexOf("/webhp") === 0) return { key: "google", name: PLATFORMS.google };
    }
    if (host === "localhost" || host === "127.0.0.1") return { key: "demo", name: PLATFORMS.demo };
    if (location.protocol === "file:" && location.pathname.indexOf("/demo/") !== -1) return { key: "demo", name: PLATFORMS.demo };
    if (location.protocol === "chrome-extension:" && location.pathname.indexOf("/demo/") !== -1) return { key: "demo", name: PLATFORMS.demo };
    return null;
  }

  function dedupe(items, limit) {
    const out = [];
    const seen = new Set();
    items.forEach(function (el) {
      if (!el || seen.has(el)) return;
      if (!U.isVisible(el)) return;
      seen.add(el);
      out.push(el);
    });
    // A limit of 0 means "no cap" (used for Reddit comments).
    const capped = typeof limit === "number" ? limit : 80;
    return capped > 0 ? out.slice(0, capped) : out;
  }

  // -------------------------------------------------------------------------
  // X / Twitter
  // -------------------------------------------------------------------------

  function xItems(root) {
    const items = [];
    root.querySelectorAll('article[data-testid="tweet"], div[data-testid="cellInnerDiv"] article').forEach(function (el) {
      if (el.parentElement && el.parentElement.closest('article[data-testid="tweet"]')) return;
      items.push(el);
    });
    return dedupe(items);
  }

  function xExtract(el) {
    const textEl = el.querySelector('[data-testid="tweetText"]');
    const text = textEl ? (textEl.innerText || textEl.textContent || "").trim() : "";
    const userText = txt(el, ['[data-testid="User-Name"]']);
    const handle = parseHandle(userText) || parseHandle(el.innerText);
    const name = parseName(userText, handle);
    const avatar = firstMatch(el, ['[data-testid="Tweet-User-Avatar"] img', 'img[src*="profile_images"]']);
    const avatarSrc = avatar ? avatar.src || "" : "";
    const images = extractImages(el, ['[data-testid="tweetPhoto"] img', 'img[src*="pbs.twimg.com/media"]']);
    const imageText = images.map(function (img) { return img.alt || ""; }).join(" ");
    const finalText = (text || imageText).trim();
    const statusLink = firstMatch(el, ['a[href*="/status/"]']);
    const statusMatch = statusLink ? String(statusLink.href || "").match(/status\/(\d+)/) : null;
    const videoEl = el.querySelector("video");
    const video = videoEl ? {
      title: finalText.slice(0, 200),
      description: "",
      disclosure: "",
      channel: name
    } : null;
    return {
      platform: PLATFORMS.x,
      id: statusMatch ? "x-" + statusMatch[1] : "x-" + U.hashText(finalText),
      text: finalText,
      author: handle ? "@" + handle : name,
      authorName: name,
      authorMeta: {
        handle: handle,
        name: name,
        verified: !!el.querySelector('[data-testid="icon-verified"], svg[data-testid="icon-verified"]'),
        defaultAvatar: /default_profile_images|default_profile/i.test(avatarSrc),
        hasAvatar: !!avatarSrc,
        avatarSrc: avatarSrc
      },
      images: images,
      video: video,
      element: el
    };
  }

  function xShouldSkip(el, data) {
    if (!data.text || data.text.length < 2) return true;
    if (U.isPromotedText(el.innerText)) return true;
    if (/^(promoted|реклама)$/im.test((el.innerText || "").split("\n")[0] || "")) return true;
    return false;
  }

  // -------------------------------------------------------------------------
  // Reddit
  // -------------------------------------------------------------------------

  function redditItems(root) {
    const selectors = [
      "shreddit-post",
      "shreddit-comment",
      'div[data-testid="post-container"]',
      'div[data-testid="comment"]',
      "div.thing"
    ];
    const items = [];
    selectors.forEach(function (selector) {
      root.querySelectorAll(selector).forEach(function (el) {
        items.push(el);
      });
    });
    // Threads can contain hundreds of comments. Do not stop at the generic
    // feed cap; otherwise comments below the first 80 never get a label.
    return dedupe(items, 0);
  }

  function redditExtract(el) {
    const tag = (el.tagName || "").toLowerCase();
    const isComment = tag === "shreddit-comment" ||
      attr(el, "data-testid") === "comment" ||
      attr(el, "data-type") === "comment" ||
      el.classList.contains("comment") ||
      !!el.querySelector('[slot="comment"]');
    const isPost = !isComment && (
      tag === "shreddit-post" ||
      attr(el, "data-testid") === "post-container" ||
      el.classList.contains("thing")
    );
    const title = attr(el, "post-title") || txt(el, ["h1", "h2", '[slot="title"]']);
    const body = txt(el, [
      '[slot="text-body"]',
      '[data-testid="post-content"]',
      '[data-testid="post-rtjson-content"]',
      '[slot="comment"]',
      '[data-testid="comment"]'
    ]);
    let text = isPost ? (title + (body ? "\n" + body : "")).trim() : body;
    if (!text) text = (el.innerText || "").trim();
    if (text.length > 2500) text = text.slice(0, 2500);
    const authorRaw = attr(el, "author") || txt(el, ['a[href*="/user/"]', '[data-testid="post_author_link"]']);
    const author = authorRaw.replace(/^u\//, "").replace(/^@/, "");
    const created = attr(el, "created-timestamp") || attr(el, "created");
    // Reddit exposes post/comment age here, not the account's join date.
    const postAgeDays = U.parseAgeDays(created);
    const avatarEl = firstMatch(el, [
      'img[slot="author-avatar"]',
      'faceplate-img[slot="author-avatar"] img',
      '[data-testid="author-avatar"] img',
      "img.avatar"
    ]);
    // Modern shreddit-comment exposes the avatar URL as an attribute; older
    // markup renders an <img>. Missing this made every Reddit comment look
    // avatar-less and added a false bot signal.
    const avatarSrc = (avatarEl ? (avatarEl.currentSrc || avatarEl.src || "") : "") || attr(el, "avatar");
    const images = extractImages(el, ['img[src*="preview.redd.it"]', 'img[src*="i.redd.it"]', 'img[src*="external-preview.redd.it"]']);
    const videoEl = el.querySelector("video, shreddit-player");
    const video = videoEl ? {
      title: title,
      description: body,
      disclosure: "",
      channel: author
    } : null;
    const id = attr(el, "id") || attr(el, "thingid") || attr(el, "permalink") || "reddit-" + U.hashText(text);
    return {
      platform: PLATFORMS.reddit,
      id: "reddit-" + String(id).replace(/[^\w-]/g, "").slice(0, 80),
      text: text,
      author: author ? "u/" + author : "",
      authorName: author,
      authorMeta: {
        handle: author,
        name: author,
        postAgeDays: postAgeDays,
        verified: !!attr(el, "distinguished"),
        defaultAvatar: false,
        hasAvatar: !!avatarSrc,
        avatarSrc: avatarSrc,
        bio: ""
      },
      images: images,
      video: video,
      isComment: isComment,
      element: el
    };
  }

  function redditShouldSkip(el, data) {
    if (!data.text || data.text.length < 2) return true;
    if (U.isPromotedText(el.innerText)) return true;
    if (/\bpromoted\b|\bреклама\b/i.test((el.innerText || "").slice(0, 120))) return true;
    return false;
  }

  // -------------------------------------------------------------------------
  // VK
  // -------------------------------------------------------------------------

  const VK_POST_SELECTOR = "article[data-post-id], [data-post-id], .wall_item, .wall_post, .post, div[data-testid='post']";
  const VK_COMMENT_SELECTOR = ".reply, .wall_reply, .reply_item, [data-reply-id], div[data-testid='comment'], [data-testid^='board-comment-'], div[data-testid='reply']";

  function hasAncestor(el, selector) {
    let parent = el && el.parentElement;
    while (parent) {
      if (parent.matches && parent.matches(selector)) return true;
      parent = parent.parentElement;
    }
    return false;
  }

  function vkItems(root) {
    const posts = Array.from(root.querySelectorAll(VK_POST_SELECTOR)).filter(function (el) {
      return !hasAncestor(el, VK_POST_SELECTOR);
    });
    const comments = Array.from(root.querySelectorAll(VK_COMMENT_SELECTOR)).filter(function (el) {
      return !hasAncestor(el, VK_COMMENT_SELECTOR);
    });
    return dedupe(posts.concat(comments));
  }

  function vkExtract(el) {
    const isComment = !!(el.matches && el.matches(VK_COMMENT_SELECTOR)) ||
      !!el.querySelector(".reply_content, .wall_reply_text, .reply_text, [data-testid='comment-text']");
    let text = txt(el, [
      ".wall_post_text",
      ".post__text",
      ".wall_text",
      "[data-testid='comment-text']",
      "[data-testid='comment-content']",
      ".reply_content",
      ".wall_reply_text",
      ".reply_text",
      "[data-testid='post-text']",
      ".post_text"
    ]);
    if (!text) text = (el.innerText || "").trim();
    if (text.length > 2500) text = text.slice(0, 2500);
    const author = txt(el, [
      ".post_author",
      ".wall_signed",
      ".reply_author",
      "[data-testid='comment-author']",
      ".author a",
      ".author",
      "[data-testid='post-author']"
    ]);
    const authorLink = firstMatch(el, [
      ".post_author a[href]",
      ".reply_author a[href]",
      "[data-testid='comment-author'] a[href]",
      ".author a[href]",
      "a[href^='/id']"
    ]);
    let handle = "";
    if (authorLink) {
      try {
        const path = new URL(authorLink.href, location.href).pathname.replace(/^\/+/, "").split("/")[0];
        if (path && !/^(wall|feed|video|photo|club|public|away|login|search)$/i.test(path)) handle = path;
      } catch (_) {}
    }
    const avatar = firstMatch(el, [
      ".post_author img",
      ".reply_author img",
      "[data-testid='comment-avatar'] img",
      ".author img",
      ".reply_image img",
      ".post_image img",
      "img[src*='userapi.com']"
    ]);
    const avatarSrc = avatar ? (avatar.currentSrc || avatar.src || "") : "";
    const images = extractImages(el, [
      ".wall_photo img",
      ".page_post_sized_thumbs img",
      ".post__media img",
      ".wall_text img",
      "[data-testid='comment-text'] img",
      ".reply_content img",
      ".reply_attachments img",
      ".reply_text img",
      "a[href*='photo'] img"
    ], function (img) {
      return (img.naturalWidth || img.width || 0) >= 80;
    });
    const videoEl = el.querySelector("video, .videobox, .video_thumb, .page_post_sized_thumbs a[href*='video']");
    const video = videoEl ? {
      title: text.slice(0, 200),
      description: text,
      disclosure: "",
      channel: author || handle,
      thumbnail: images[0] || null
    } : null;
    const published = txt(el, [".rel_date", ".post_date", ".published", ".reply_date", ".reply_date_link", "[data-testid='comment-date']", "time"]);
    const postAgeDays = U.parseAgeDays(published);
    const rawId = attr(el, "data-post-id") || attr(el, "data-reply-id") || attr(el, "data-comment-id") || attr(el, "data-id") || attr(el, "id");
    const id = rawId ? "vk-" + String(rawId).replace(/[^\w-]/g, "").slice(0, 80) : "vk-" + U.hashText(text);
    return {
      platform: PLATFORMS.vk,
      id: id,
      text: text,
      analysisText: text,
      author: author || handle,
      authorName: author || handle,
      authorMeta: {
        handle: handle,
        name: author || handle,
        postAgeDays: postAgeDays,
        verified: !!el.querySelector(".verified, .ic_verified, [data-testid='verified']"),
        defaultAvatar: /camera_|no_avatar|deactivated/i.test(avatarSrc),
        hasAvatar: !!avatarSrc,
        avatarSrc: avatarSrc,
        bio: ""
      },
      images: images,
      video: video,
      postAgeDays: postAgeDays,
      isComment: isComment,
      element: el
    };
  }

  function vkShouldSkip(el, data) {
    if (!data || !data.text || data.text.length < 2) return true;
    if (/\b(реклама|промо|promoted|sponsored)\b/i.test((el.innerText || "").slice(0, 120))) return true;
    return false;
  }

  // -------------------------------------------------------------------------
  // YouTube
  // -------------------------------------------------------------------------

  function youtubeItems(root) {
    const selectors = [
      "ytd-rich-item-renderer",
      "ytd-video-renderer",
      "ytd-grid-video-renderer",
      "ytd-compact-video-renderer",
      "yt-lockup-view-model",
      "ytd-watch-metadata"
    ];
    // YouTube comments are intentionally not scanned: only the video itself
    // and the publishing channel/account are evaluated.
    const items = [];
    selectors.forEach(function (selector) {
      root.querySelectorAll(selector).forEach(function (el) {
        items.push(el);
      });
    });
    // Modern cards wrap yt-lockup-view-model inside ytd-rich-item-renderer.
    // Keep the innermost card so one video never gets two badges.
    const innermost = items.filter(function (el) {
      return !items.some(function (other) { return other !== el && el.contains(other); });
    });
    // Long feeds/subscriptions can contain more than 80 videos; do not cap.
    return dedupe(innermost, 0);
  }

  function youtubePageChannelName() {
    const path = location.pathname || "";
    if (!/^\/(?:@|channel\/|c\/)/.test(path)) return "";
    const node = document.querySelector("yt-page-header-renderer h1, ytd-channel-name #text, ytd-c4-tabbed-header-renderer h1, #page-header h1");
    const value = node ? String(node.innerText || node.textContent || "").trim() : "";
    if (value) return value;
    return String(document.title || "").replace(/\s*-\s*YouTube\s*$/i, "").trim();
  }

  function youtubePublished(el) {
    const legacy = txt(el, ["#published-time-text", ".published-time-text", "#metadata-line"]);
    if (legacy) return legacy;
    const spans = el.querySelectorAll("yt-content-metadata-view-model span, yt-lockup-metadata-view-model span");
    for (let i = spans.length - 1; i >= 0; i--) {
      const value = (spans[i].innerText || spans[i].textContent || "").trim();
      if (value && U.parseAgeDays(value) != null) return value;
    }
    return "";
  }

  function youtubeExtract(el) {
    const tag = (el.tagName || "").toLowerCase();
    const isComment = tag === "ytd-comment-thread-renderer" || tag === "ytd-comment-view-model" || !!el.querySelector("#content-text");
    const isWatch = tag === "ytd-watch-metadata";
    const title = isComment ? "" : txt(el, ["#video-title", "a#video-title", "h3", "h1 yt-formatted-string", "h1"]);
    const description = isComment ? "" : txt(el, ["#description-text", "#description", "#description-inline-expander", ".metadata-snippet-text"]);
    const commentText = isComment ? txt(el, ["#content-text", "yt-attributed-string#content-text"]) : "";
    let author = isComment
      ? txt(el, ["#author-text", "a#author-text", "#header-author a"])
      : txt(el, [
          "#channel-name a",
          "#channel-name",
          "ytd-channel-name a",
          "yt-content-metadata-view-model .ytContentMetadataViewModelMetadataRow:first-of-type .ytContentMetadataViewModelMetadataText",
          "yt-content-metadata-view-model .ytContentMetadataViewModelMetadataText"
        ]);
    // Channel-page video cards often omit the channel name; use the page header.
    if (!isComment && !author) author = youtubePageChannelName();
    const published = youtubePublished(el);
    // Published time is video/comment age; it is not the channel's join date.
    const postAgeDays = U.parseAgeDays(published);
    const avatarEl = firstMatch(el, [
      "#author-thumbnail img",
      "#avatar img",
      "#owner #avatar img",
      "ytd-channel-name + a img",
      "yt-decorated-avatar-view-model img",
      "yt-avatar-shape img",
      "yt-lockup-metadata-view-model img"
    ]);
    const avatarSrc = avatarEl ? (avatarEl.currentSrc || avatarEl.src || "") : "";
    const text = (isComment ? commentText : [title, description, published].filter(Boolean).join("\n")).trim();
    const disclosureText = (el.innerText || "").slice(0, 4000);
    const images = extractImages(el, ["img"]);
    const transcript = (function () {
      const segments = document.querySelectorAll("ytd-transcript-segment-renderer");
      if (!segments.length) return "";
      return Array.from(segments).map(function (node) { return node.innerText || ""; }).join(" ").slice(0, 2500);
    })();
    const video = isComment ? null : {
      title: title,
      description: description,
      disclosure: disclosureText,
      channel: author,
      transcript: transcript,
      thumbnail: images[0] || null
    };
    const link = firstMatch(el, ['a[href*="/watch?v="]']);
    const idMatch = link ? String(link.href || "").match(/[?&]v=([\w-]+)/) : null;
    let videoId = idMatch ? idMatch[1] : "";
    if (!videoId && isWatch) {
      try { videoId = new URLSearchParams(location.search).get("v") || ""; } catch (_) {}
    }
    const id = videoId ? "yt-" + videoId : isComment ? "ytc-" + U.hashText(text) : "yt-" + U.hashText(title + text);
    return {
      platform: PLATFORMS.youtube,
      id: id,
      videoId: videoId,
      text: text,
      analysisText: isComment ? "" : [description, transcript].filter(Boolean).join("\n"),
      author: author,
      authorName: author,
      authorMeta: {
        handle: author,
        name: author,
        postAgeDays: postAgeDays,
        verified: !!el.querySelector("#channel-name #verified-badge, ytd-badge-supported-renderer, yt-content-metadata-view-model .ytContentMetadataViewModelIcon[aria-label='Подтверждено'], yt-content-metadata-view-model .ytContentMetadataViewModelIcon[aria-label='Verified']"),
        defaultAvatar: false,
        hasAvatar: !!avatarSrc,
        avatarSrc: avatarSrc,
        bio: ""
      },
      images: images,
      video: video,
      element: el
    };
  }

  function youtubeShouldSkip(el, data) {
    if (!data.text || data.text.length < 2) return true;
    if (/\bpromoted\b|\bsponsored\b|\bреклама\b/i.test((el.innerText || "").slice(0, 160))) return true;
    return false;
  }

  // -------------------------------------------------------------------------
  // Google Search
  // -------------------------------------------------------------------------

  function googleItems(root) {
    const items = [];
    root.querySelectorAll("div.g, div.MjjYud, div[data-sokoban-container]").forEach(function (el) {
      if (el.parentElement && el.parentElement.closest("div.g, div.MjjYud")) return;
      if (!el.querySelector("h3")) return;
      const text = (el.innerText || "").trim();
      if (text.length < 80) return;
      items.push(el);
    });
    return dedupe(items).slice(0, 20);
  }

  function googleExtract(el, index) {
    const link = firstMatch(el, ["a[href^='http']", "a[href^='/url?q=']"]);
    const href = link ? U.absoluteUrl(link.getAttribute("href") || "") : "";
    let domain = "";
    try {
      const url = new URL(href);
      if (url.searchParams.get("q")) domain = new URL(url.searchParams.get("q")).hostname;
      else domain = url.hostname;
    } catch (_) {}
    const title = txt(el, ["h3"]);
    const snippet = txt(el, [".VwiC3b", ".yXK7lf", "[data-sncf]", "div[style*='-webkit-line-clamp']"]);
    let text = (el.innerText || "").trim();
    if (snippet && text.indexOf(snippet) === -1) text = title + "\n" + snippet;
    if (text.length > 2200) text = text.slice(0, 2200);
    return {
      platform: PLATFORMS.google,
      id: "google-" + U.hashText(href + index + title),
      text: text,
      author: domain,
      authorName: domain,
      authorMeta: null,
      images: [],
      video: null,
      element: el
    };
  }

  function googleShouldSkip(el, data) {
    if (!data.text || data.text.length < 40) return true;
    if (/\b(реклама|sponsored|ad)\b/i.test((el.innerText || "").slice(0, 120))) return true;
    return false;
  }

  // -------------------------------------------------------------------------
  // Demo stand
  // -------------------------------------------------------------------------

  function demoItems(root) {
    return dedupe(Array.from(root.querySelectorAll("[data-slop-post]")));
  }

  function demoExtract(el) {
    const textEl = el.querySelector("[data-slop-text]");
    const text = (attr(el, "data-slop-text") || (textEl ? textEl.innerText : "") || "").trim();
    const images = Array.from(el.querySelectorAll("[data-slop-image]")).map(function (imgBox, i) {
      const img = imgBox.tagName === "IMG" ? imgBox : imgBox.querySelector("img");
      const src = img ? (img.currentSrc || img.src || "") : (attr(imgBox, "data-src") || "");
      return {
        element: img || imgBox,
        src: src,
        alt: attr(imgBox, "data-alt") || (img ? img.alt : "") || "",
        title: attr(imgBox, "data-title") || "",
        filename: attr(imgBox, "data-filename") || "",
        width: Number(attr(imgBox, "data-width") || (img ? img.naturalWidth : 0) || 0),
        height: Number(attr(imgBox, "data-height") || (img ? img.naturalHeight : 0) || 0),
        aiHint: attr(imgBox, "data-ai") === "1",
        sourceHint: attr(imgBox, "data-source") || ""
      };
    });
    const videoEl = el.querySelector("[data-slop-video]");
    const video = videoEl ? {
      title: attr(videoEl, "data-title") || "",
      description: attr(videoEl, "data-description") || "",
      disclosure: attr(videoEl, "data-disclosure") || "",
      channel: attr(videoEl, "data-channel") || "",
      transcript: attr(videoEl, "data-transcript") || "",
      thumbnail: images[0] || null,
      aiHint: attr(videoEl, "data-ai") === "1"
    } : null;
    const author = attr(el, "data-slop-author") || "";
    const handle = attr(el, "data-slop-handle") || author.replace(/^@|^u\//, "");
    const avatarSrc = attr(el, "data-slop-avatar-src") || "";
    return {
      platform: attr(el, "data-slop-platform") || PLATFORMS.demo,
      id: attr(el, "data-slop-id") || "demo-" + U.hashText(text),
      text: text,
      analysisText: video ? [video.description, video.transcript].filter(Boolean).join("\n") : text,
      author: author || handle,
      authorName: author,
      authorMeta: {
        handle: handle,
        name: author,
        ageDays: attr(el, "data-slop-age-days") ? Number(attr(el, "data-slop-age-days")) : null,
        verified: attr(el, "data-slop-verified") === "1",
        defaultAvatar: attr(el, "data-slop-default-avatar") === "1",
        hasAvatar: attr(el, "data-slop-has-avatar") !== "0",
        avatarSrc: avatarSrc,
        postsInFeed: attr(el, "data-slop-posts") ? Number(attr(el, "data-slop-posts")) : 0,
        duplicateText: attr(el, "data-slop-duplicate") === "1",
        bio: attr(el, "data-slop-bio") || ""
      },
      images: images,
      video: video,
      element: el
    };
  }

  function demoShouldSkip() {
    return false;
  }

  NS.detectSite = detectSite;
  NS.getPlatformName = function (site) { return PLATFORMS[site] || site; };
  NS.hashText = U.hashText;

  NS.getItems = function (site, root) {
    if (site === "x") return xItems(root);
    if (site === "reddit") return redditItems(root);
    if (site === "youtube") return youtubeItems(root);
    if (site === "google") return googleItems(root);
    if (site === "vk") return vkItems(root);
    if (site === "demo") return demoItems(root);
    return [];
  };

  NS.extract = function (site, el, index) {
    if (site === "x") return xExtract(el);
    if (site === "reddit") return redditExtract(el);
    if (site === "youtube") return youtubeExtract(el);
    if (site === "google") return googleExtract(el, index || 0);
    if (site === "vk") return vkExtract(el);
    if (site === "demo") return demoExtract(el);
    return null;
  };

  NS.shouldSkip = function (site, el, data) {
    if (site === "x") return xShouldSkip(el, data);
    if (site === "reddit") return redditShouldSkip(el, data);
    if (site === "youtube") return youtubeShouldSkip(el, data);
    if (site === "google") return googleShouldSkip(el, data);
    if (site === "vk") return vkShouldSkip(el, data);
    if (site === "demo") return demoShouldSkip(el, data);
    return false;
  };

  NS.getBadgeAnchor = function (site, el) {
    if (site === "vk") {
      return firstMatch(el, [
        "[data-testid='comment-text']",
        ".reply_wrap",
        ".wall_post_text",
        ".reply_content",
        ".wall_reply_text",
        ".reply_text"
      ]) || el;
    }
    return el;
  };
})();
