/* Local hybrid detector: word TF-IDF + char TF-IDF + stylometry + rules. */
(function () {
  "use strict";

  const NS = (globalThis.AISlopDetector = globalThis.AISlopDetector || {});
  const U = globalThis.AISlopUtils;
  const F = globalThis.AISlopFeatures;
  const L = globalThis.AISlopLexicon;
  const MODEL = globalThis.AISlopModel;

  const WORD_TOKEN_RE = /[\p{L}\p{N}_]{2,}/gu;
  const WORD_TOKEN_CACHE = new Map();

  let wordMap = null;
  let charMap = null;

  function msg(ru, en) {
    return { ru: ru, en: en };
  }

  function ensureMaps() {
    if (wordMap && charMap) return;
    wordMap = new Map();
    charMap = new Map();
    if (!MODEL) return;
    for (let i = 0; i < MODEL.word.vocabulary.length; i++) wordMap.set(MODEL.word.vocabulary[i], i);
    for (let i = 0; i < MODEL.char.vocabulary.length; i++) charMap.set(MODEL.char.vocabulary[i], i);
  }

  function tokenizeWords(text) {
    const cached = WORD_TOKEN_CACHE.get(text);
    if (cached) return cached;
    const tokens = text.toLowerCase().match(WORD_TOKEN_RE) || [];
    if (WORD_TOKEN_CACHE.size > 800) WORD_TOKEN_CACHE.clear();
    WORD_TOKEN_CACHE.set(text, tokens);
    return tokens;
  }

  function addWordNgrams(tokens, counts) {
    if (!MODEL) return;
    for (let i = 0; i < tokens.length; i++) {
      const unigram = tokens[i];
      const iu = wordMap.get(unigram);
      if (iu !== undefined) counts.set(iu, (counts.get(iu) || 0) + 1);
      if (i + 1 < tokens.length) {
        const bigram = unigram + " " + tokens[i + 1];
        const ib = wordMap.get(bigram);
        if (ib !== undefined) counts.set(ib, (counts.get(ib) || 0) + 1);
      }
    }
  }

  function addCharNgrams(text, counts) {
    if (!MODEL) return;
    const chars = Array.from(text.toLowerCase());
    const minN = MODEL.char.ngramRange[0];
    const maxN = MODEL.char.ngramRange[1];
    for (let n = minN; n <= maxN; n++) {
      for (let i = 0; i + n <= chars.length; i++) {
        const gram = chars.slice(i, i + n).join("");
        const idx = charMap.get(gram);
        if (idx !== undefined) counts.set(idx, (counts.get(idx) || 0) + 1);
      }
    }
  }

  function tfidfLogit(counts, spec) {
    let normSq = 0;
    const values = [];
    counts.forEach(function (count, idx) {
      const tf = 1 + Math.log(count);
      const value = tf * spec.idf[idx];
      values.push([idx, value]);
      normSq += value * value;
    });
    const norm = Math.sqrt(normSq) || 1;
    let dot = 0;
    const contributions = [];
    for (let i = 0; i < values.length; i++) {
      const idx = values[i][0];
      const value = values[i][1] / norm;
      const c = value * spec.coef[idx];
      dot += c;
      contributions.push({ index: idx, value: value, contribution: c });
    }
    return { logit: spec.intercept + dot, contributions: contributions };
  }

  function baseProbabilities(text) {
    ensureMaps();
    if (!MODEL) return { word: 0.5, char: 0.5, style: 0.5, wordContrib: [], styleContrib: [] };

    const wordCounts = new Map();
    addWordNgrams(tokenizeWords(text), wordCounts);
    const wordResult = tfidfLogit(wordCounts, MODEL.word);

    const charCounts = new Map();
    addCharNgrams(text, charCounts);
    const charResult = tfidfLogit(charCounts, MODEL.char);

    const rawStyle = F.styleFeatures(text);
    let styleLogit = MODEL.style.intercept;
    const styleContrib = [];
    for (let i = 0; i < rawStyle.length; i++) {
      const scale = MODEL.style.scale[i] || 1;
      const z = (rawStyle[i] - MODEL.style.mean[i]) / scale;
      const c = z * MODEL.style.coef[i];
      styleLogit += c;
      styleContrib.push({ index: i, name: MODEL.style.names[i], z: z, raw: rawStyle[i], contribution: c });
    }

    return {
      word: U.sigmoid(wordResult.logit),
      char: U.sigmoid(charResult.logit),
      style: U.sigmoid(styleLogit),
      wordContrib: wordResult.contributions,
      styleContrib: styleContrib,
      rawStyle: rawStyle
    };
  }

  function metaProbability(base) {
    if (!MODEL) return 0.5;
    const coef = MODEL.meta.coef;
    const logit = MODEL.meta.intercept + coef[0] * base.word + coef[1] * base.char + coef[2] * base.style;
    return U.sigmoid(logit);
  }

  function thresholds(settings) {
    const sensitivity = U.clamp(Number(settings && settings.sensitivity != null ? settings.sensitivity : 60), 0, 100) / 100;
    const shift = U.clamp(Number(settings && settings.calibrationShift || 0), -0.05, 0.05);
    const ai = U.clamp(0.80 - 0.25 * sensitivity - shift, 0.05, 0.95);
    return { ai: ai, human: 1 - ai, sensitivity: sensitivity, calibrationShift: shift };
  }

  function labelForScore(score, thresholdsValue) {
    if (score >= thresholdsValue.ai) return "ai";
    if (score <= thresholdsValue.human) return "human";
    return "unknown";
  }

  function shortTextAdjust(score, wordCount) {
    if (wordCount >= 6) return score;
    const factor = 0.35 + 0.1 * Math.max(0, wordCount);
    return 0.5 + (score - 0.5) * U.clamp(factor, 0.35, 0.95);
  }

  function singleSentencePunctuation(text, wordCount) {
    if (wordCount < 3 || wordCount > 35) return null;
    if (F.splitSentences(text).length !== 1) return null;
    const trimmed = String(text || "").trim();
    if (!trimmed) return null;
    const ending = trimmed.replace(/[\s"'”’»)]+$/u, "");
    if (/[!?…]$/.test(ending)) return null;
    if (/\.$/.test(ending) && !/\.{2,}$/u.test(ending)) {
      return {
        delta: 0.04,
        reason: {
          kind: "punctuation",
          side: "ai",
          weight: 0.35,
          label: msg(
            "Одиночное предложение с точкой в конце — типичный AI-паттерн",
            "Single sentence ending with a period — common AI pattern"
          )
        }
      };
    }
    if (!/[.!?…,;:]$/.test(ending)) {
      return {
        delta: -0.03,
        reason: {
          kind: "punctuation",
          side: "human",
          weight: 0.3,
          label: msg(
            "Одиночное предложение без точки — живой human-паттерн",
            "Single sentence without a final period — casual human pattern"
          )
        }
      };
    }
    return null;
  }

  function paragraphChunks(text) {
    let chunks = String(text || "").split(/\n{2,}/).map(function (s) { return s.trim(); }).filter(function (s) { return s.length >= 100; });
    if (chunks.length < 3) {
      const sentences = F.splitSentences(text);
      chunks = [];
      let buffer = "";
      sentences.forEach(function (sentence) {
        const value = sentence.trim();
        if (!value) return;
        if (buffer && buffer.length + value.length + 1 > 700) {
          chunks.push(buffer);
          buffer = value;
        } else {
          buffer = buffer ? buffer + " " + value : value;
        }
      });
      if (buffer) chunks.push(buffer);
      chunks = chunks.filter(function (s) { return s.length >= 100; });
    }
    return chunks.slice(0, 12);
  }

  function analyzeLongText(text) {
    if (String(text || "").length < 1200) return null;
    const chunks = paragraphChunks(text);
    if (chunks.length < 3) return null;
    const scores = chunks.map(function (chunk) {
      const base = baseProbabilities(chunk);
      return metaProbability(base);
    }).sort(function (a, b) { return b - a; });
    const n = scores.length;
    const top3 = scores.slice(0, Math.min(3, n)).reduce(function (a, b) { return a + b; }, 0) / Math.min(3, n);
    return {
      n: n,
      max: scores[0],
      top3: top3,
      mean: scores.reduce(function (a, b) { return a + b; }, 0) / n,
      aiChunks: scores.filter(function (score) { return score >= 0.68; }).length
    };
  }

  function buildRuleReasons(signals, lang) {
    const reasons = [];
    const aiPhrases = U.unique(signals.aiPhrases).slice(0, 3);
    if (aiPhrases.length) {
      reasons.push({
        kind: "rule",
        side: "ai",
        weight: Math.min(0.9, 0.25 + aiPhrases.length * 0.12),
        evidenceCount: aiPhrases.length,
        label: msg(
          "AI-клише: «" + aiPhrases.slice(0, 2).join("», «") + "»",
          "AI clichés: “" + aiPhrases.slice(0, 2).join("”, “") + "”"
        )
      });
    }
    const aiWords = U.unique(signals.aiWords).slice(0, 4);
    if (aiWords.length) {
      reasons.push({
        kind: "rule",
        side: "ai",
        weight: Math.min(0.75, 0.2 + aiWords.length * 0.08),
        evidenceCount: aiWords.length,
        label: msg(
          "Слова-маркеры: " + aiWords.slice(0, 3).join(", "),
          "Marker words: " + aiWords.slice(0, 3).join(", ")
        )
      });
    }
    const humanPhrases = U.unique(signals.humanPhrases).slice(0, 2);
    if (humanPhrases.length) {
      reasons.push({
        kind: "rule",
        side: "human",
        weight: Math.min(0.8, 0.25 + humanPhrases.length * 0.15),
        evidenceCount: humanPhrases.length,
        label: msg(
          "Живая речь: «" + humanPhrases.join("», «") + "»",
          "Casual speech: “" + humanPhrases.join("”, “") + "”"
        )
      });
    }
    const humanWords = U.unique(signals.humanWords).slice(0, 5);
    if (humanWords.length) {
      reasons.push({
        kind: "rule",
        side: "human",
        weight: Math.min(0.8, 0.2 + humanWords.length * 0.08),
        evidenceCount: humanWords.length,
        label: msg(
          "Разговорные маркеры: " + humanWords.slice(0, 4).join(", "),
          "Casual markers: " + humanWords.slice(0, 4).join(", ")
        )
      });
    }
    return reasons;
  }

  const STYLE_REASON_WHITELIST = new Set([
    "cv_sentence_len",
    "sentence_len_entropy",
    "type_token_ratio",
    "hapax_ratio",
    "repetition_ratio",
    "unique_bigram_ratio",
    "unique_trigram_ratio",
    "content_word_repetition",
    "sentence_start_repetition",
    "sentence_start_diversity",
    "first_person_per_100words",
    "second_person_per_100words",
    "contraction_per_100words",
    "hedging_per_100words",
    "filler_per_100words",
    "typo_signal_per_100words",
    "lowercase_start_ratio",
    "no_terminal_punctuation_ratio",
    "repeated_punctuation_ratio",
    "avg_word_len",
    "long_word_ratio",
    "short_word_ratio",
    "readability_score",
    "avg_syllables_per_word",
    "comma_to_period_ratio",
    "parenthesis_per_sentence",
    "adjacent_sentence_similarity"
  ]);

  function buildStyleReasons(styleContrib, lang) {
    const sorted = styleContrib.slice().sort(function (a, b) { return Math.abs(b.contribution) - Math.abs(a.contribution); });
    const reasons = [];
    for (let i = 0; i < sorted.length && reasons.length < 5; i++) {
      const item = sorted[i];
      if (Math.abs(item.contribution) < 0.06) continue;
      if (!STYLE_REASON_WHITELIST.has(item.name)) continue;
      const meta = F.STYLE_META[item.name];
      if (!meta) continue;
      const dir = item.z >= 0 ? "high" : "low";
      reasons.push({
        kind: "style",
        side: item.contribution > 0 ? "ai" : "human",
        weight: Math.min(0.8, Math.abs(item.contribution)),
        feature: item.name,
        direction: dir,
        label: meta[lang] && meta[lang][dir] ? msg(meta.ru[dir], meta.en[dir]) : msg(item.name, item.name)
      });
    }
    return reasons;
  }

  function buildWordReasons(wordContrib, lang) {
    if (!MODEL) return [];
    const sorted = wordContrib.slice().sort(function (a, b) { return Math.abs(b.contribution) - Math.abs(a.contribution); });
    const reasons = [];
    const seen = new Set();
    for (let i = 0; i < sorted.length && reasons.length < 4; i++) {
      const item = sorted[i];
      if (Math.abs(item.contribution) < 0.035) continue;
      const token = MODEL.word.vocabulary[item.index];
      if (!token || token.length < 4 || !/\p{L}/u.test(token)) continue;
      if (seen.has(token)) continue;
      seen.add(token);
      reasons.push({
        kind: "word",
        side: item.contribution > 0 ? "ai" : "human",
        weight: Math.min(0.8, Math.abs(item.contribution)),
        token: token,
        label: msg("Модель заметила: «" + token + "»", "Model spotted: “" + token + "”")
      });
    }
    return reasons;
  }

  function analyzeBot(authorMeta, text) {
    const meta = authorMeta || {};
    const reasons = [];
    const priorityReasons = [];
    let score = 0;
    const handle = String(meta.handle || meta.author || "").replace(/^@/, "");
    const name = String(meta.name || meta.authorName || "");
    const bio = String(meta.bio || "");
    const hay = (handle + " " + name + " " + bio).toLowerCase();
    const spam = F.spamSignals(text || "");
    const spamScore = spam.count + (spam.hasLink ? 1 : 0) + (spam.caps ? 1 : 0) + (spam.emojiCount >= 8 ? 1 : 0);

    if (spamScore >= 2) {
      score += Math.min(0.7, 0.28 + spamScore * 0.12);
      const examples = spam.phrases.slice(0, 3).join("», «");
      reasons.push({
        side: "bot",
        label: msg(
          "Спам-паттерн в комментарии" + (examples ? ": «" + examples + "»" : ""),
          "Spam pattern in comment" + (examples ? ": “" + examples + "”" : "")
        )
      });
    }

    if (/bot|gpt|auto|ai[-_ ]?gen/i.test(hay)) {
      score += 0.2;
      reasons.push({ side: "bot", label: msg("В имени или bio есть «bot»/«AI»", "Name or bio contains “bot”/“AI”") });
    }
    if (/\d{5,}$/.test(handle)) {
      score += 0.24;
      reasons.push({ side: "bot", label: msg("Длинный числовой хвост в нике", "Long numeric suffix in handle") });
    }
    for (let i = 0; i < L.botBioKeywords.length; i++) {
      if (bio.toLowerCase().indexOf(L.botBioKeywords[i].toLowerCase()) !== -1) {
        score += 0.2;
        reasons.push({ side: "bot", label: msg("Ключевое слово в bio: «" + L.botBioKeywords[i] + "»", "Bio keyword: “" + L.botBioKeywords[i] + "”") });
        break;
      }
    }
    if (meta.defaultAvatar) {
      score += 0.14;
      reasons.push({ side: "bot", label: msg("Стандартный аватар", "Default avatar") });
    } else if (meta.hasAvatar === false) {
      score += 0.07;
      reasons.push({ side: "bot", label: msg("Нет аватара", "No avatar") });
    }
    if (meta.ageDays != null && meta.ageDays < 30) {
      score += 0.27;
      reasons.push({ side: "bot", label: msg("Аккаунт младше 30 дней", "Account younger than 30 days") });
    } else if (meta.ageDays != null && meta.ageDays < 90) {
      score += 0.1;
      reasons.push({ side: "bot", label: msg("Аккаунт младше 90 дней", "Account younger than 90 days") });
    }
    if (meta.postsInFeed >= 8) {
      score += 0.35;
      reasons.push({ side: "bot", label: msg("Очень много постов в ленте за сессию", "Many posts in the feed this session") });
    } else if (meta.postsInFeed >= 4) {
      score += 0.18;
      reasons.push({ side: "bot", label: msg("Повторяющиеся посты в ленте", "Repeated posts in the feed") });
    }
    if (meta.duplicateText) {
      const group = Math.max(2, Number(meta.duplicateCount || 2));
      score += group >= 4 ? 0.3 : 0.22;
      priorityReasons.push({
        side: "bot",
        label: group >= 3
          ? msg("Одинаковый текст у " + group + " авторов", "Same text under " + group + " authors")
          : msg("Тот же текст встречается у другого автора", "Same text appears under another author")
      });
    }
    if (meta.nearDuplicateText) {
      const group = Math.max(1, Number(meta.nearDuplicateCount || 1));
      score += 0.22;
      priorityReasons.push({
        side: "bot",
        label: group > 1
          ? msg("Похожий текст уже встречался у " + group + " авторов", "Similar text already appeared under " + group + " authors")
          : msg("Похожий текст уже встречался у другого автора", "Similar text already appeared under another author")
      });
    }
    if (meta.repeatedText) {
      score += 0.15;
      priorityReasons.push({ side: "bot", label: msg("Автор повторяет один и тот же текст", "Author repeats the same text") });
    }
    if (meta.verified) {
      score -= 0.22;
    }
    if (meta.followers != null && meta.following != null && meta.followers < 10 && meta.following > 500) {
      score += 0.14;
      reasons.push({ side: "bot", label: msg("Подписок намного больше, чем подписчиков", "Following far exceeds followers") });
    }
    const history = meta.localHistory;
    if (history) {
      const seen = Number(history.seen || 0);
      const aiFeedback = Number(history.ai || 0);
      const humanFeedback = Number(history.human || 0);
      if (seen >= 8) {
        score += 0.1;
        reasons.push({ side: "bot", label: msg("Много постов этого автора в локальной истории", "Many posts from this author in local history") });
      } else if (seen >= 4) {
        score += 0.05;
      }
      if (aiFeedback > humanFeedback && aiFeedback >= 1) {
        score += 0.12;
      } else if (humanFeedback > aiFeedback && humanFeedback >= 1) {
        score -= 0.12;
      }
    }

    score = U.clamp(score, 0, 1);
    const label = score >= 0.6 ? "bot" : score >= 0.4 ? "suspicious" : "human";
    return { score: score, label: label, reasons: priorityReasons.concat(reasons).slice(0, 4) };
  }

  function buildAccount(meta, bot, trusted) {
    const m = meta || {};
    const history = m.localHistory || null;
    const reasons = [];
    let trust = 0.5;
    let available = false;
    const knownAgeDays = m.ageDays != null
      ? Number(m.ageDays)
      : (history && history.ageDays != null ? Number(history.ageDays) : null);
    const knownVideoCount = m.videoCount != null
      ? Number(m.videoCount)
      : (history && history.videoCount != null ? Number(history.videoCount) : null);
    const knownSubscribers = m.subscribers != null
      ? Number(m.subscribers)
      : (history && history.subscribers != null ? Number(history.subscribers) : null);
    const knownPostKarma = m.postKarma != null
      ? Number(m.postKarma)
      : (history && history.postKarma != null ? Number(history.postKarma) : null);
    const knownCommentKarma = m.commentKarma != null
      ? Number(m.commentKarma)
      : (history && history.commentKarma != null ? Number(history.commentKarma) : null);

    if (knownVideoCount != null || knownSubscribers != null || knownPostKarma != null || knownCommentKarma != null) available = true;
    if (m.verified) {
      trust += 0.2;
      available = true;
      reasons.push({ side: "human", label: msg("Аккаунт верифицирован", "Verified account") });
    }
    if (knownAgeDays != null) {
      available = true;
      const days = knownAgeDays;
      if (days >= 730) {
        trust += 0.25;
        reasons.push({ side: "human", label: msg("Аккаунт старше 2 лет", "Account older than 2 years") });
      } else if (days >= 365) {
        trust += 0.2;
        reasons.push({ side: "human", label: msg("Аккаунт старше года", "Account older than a year") });
      } else if (days >= 90) {
        trust += 0.1;
      } else if (days < 30) {
        trust -= 0.3;
        reasons.push({ side: "ai", label: msg("Аккаунт младше 30 дней", "Account younger than 30 days") });
      } else if (days < 90) {
        trust -= 0.15;
        reasons.push({ side: "ai", label: msg("Аккаунт младше 90 дней", "Account younger than 90 days") });
      }
    }
    if (knownAgeDays != null && knownAgeDays < 90 && knownPostKarma != null &&
        knownPostKarma >= 1000 && knownPostKarma >= 5 * Math.max(knownCommentKarma || 0, 1)) {
      trust -= 0.12;
      available = true;
      reasons.push({ side: "ai", label: msg("Молодой аккаунт с высокой кармой постов", "Young account with high post karma") });
    }
    if (m.postsInFeed >= 8) {
      trust -= 0.18;
      available = true;
      reasons.push({ side: "ai", label: msg("Много постов автора в ленте за сессию", "Many posts by this author in the feed this session") });
    } else if (m.postsInFeed >= 4) {
      trust -= 0.1;
      available = true;
    }
    if (m.duplicateText) {
      const group = Math.max(2, Number(m.duplicateCount || 2));
      trust -= group >= 4 ? 0.2 : 0.15;
      available = true;
      reasons.unshift({
        side: "ai",
        label: group >= 3
          ? msg("Одинаковый текст у " + group + " авторов", "Same text under " + group + " authors")
          : msg("Тот же текст встречается у другого автора", "Same text appears under another author")
      });
    }
    if (m.nearDuplicateText) {
      const group = Math.max(1, Number(m.nearDuplicateCount || 1));
      trust -= 0.12;
      available = true;
      reasons.unshift({
        side: "ai",
        label: group > 1
          ? msg("Похожий текст уже встречался у " + group + " авторов", "Similar text already appeared under " + group + " authors")
          : msg("Похожий текст уже встречался у другого автора", "Similar text already appeared under another author")
      });
    }
    if (m.repeatedText) {
      trust -= 0.08;
      available = true;
      reasons.unshift({ side: "ai", label: msg("Автор повторяет один и тот же текст", "Author repeats the same text") });
    }
    if (m.defaultAvatar) {
      trust -= 0.15;
      available = true;
      reasons.push({ side: "ai", label: msg("Стандартный аватар", "Default avatar") });
    }
    if (m.bio) {
      available = true;
      const bio = String(m.bio).toLowerCase();
      for (let i = 0; i < L.botBioKeywords.length; i++) {
        if (bio.indexOf(L.botBioKeywords[i].toLowerCase()) !== -1) {
          trust -= 0.15;
          reasons.push({ side: "ai", label: msg("Bio содержит «" + L.botBioKeywords[i] + "»", "Bio contains “" + L.botBioKeywords[i] + "”") });
          break;
        }
      }
    }
    if (m.followers != null) {
      available = true;
      if (Number(m.followers) >= 1000) trust += 0.1;
    }
    if (history) {
      available = true;
      const seen = Number(history.seen || 0);
      const aiFeedback = Number(history.ai || 0);
      const humanFeedback = Number(history.human || 0);
      if (seen >= 4) trust -= 0.08;
      if (humanFeedback > aiFeedback && humanFeedback >= 1) {
        trust += Math.min(0.15, humanFeedback * 0.05);
        reasons.push({ side: "human", label: msg("Локальный фидбек: человек " + humanFeedback + " / AI " + aiFeedback, "Local feedback: human " + humanFeedback + " / AI " + aiFeedback) });
      } else if (aiFeedback > humanFeedback && aiFeedback >= 1) {
        trust -= Math.min(0.2, aiFeedback * 0.07);
        reasons.push({ side: "ai", label: msg("Локальный фидбек: AI " + aiFeedback + " / человек " + humanFeedback, "Local feedback: AI " + aiFeedback + " / human " + humanFeedback) });
      }
    }
    if (bot) {
      trust -= (bot.score || 0) * 0.3;
      if (bot.label === "bot" || bot.label === "suspicious") available = true;
    }
    if (trusted) {
      trust = 1;
      available = true;
      reasons.push({ side: "human", label: msg("Автор в белом списке", "Author is whitelisted") });
    }
    trust = U.clamp(trust, 0, 1);
    const label = trust >= 0.60 ? "trusted" : trust <= 0.35 ? "suspicious" : "neutral";
    return {
      available: available,
      trust: trust,
      label: label,
      name: m.name || m.authorName || "",
      handle: m.handle || "",
      reasons: reasons.slice(0, 7),
      ageDays: knownAgeDays,
      videoCount: knownVideoCount,
      subscribers: knownSubscribers,
      postKarma: knownPostKarma,
      commentKarma: knownCommentKarma,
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
      bot: bot
    };
  }

  function evidencePoint(reason) {
    // Style features are model-internal nudges, so they weigh half a point.
    // Rule reasons weigh by the number of distinct matches they bundle.
    if (reason.kind === "hard-ai") return 3;
    if (reason.kind === "rule") return Math.max(1, Math.min(4, reason.evidenceCount || 1));
    return reason.kind === "style" || reason.kind === "word" ? 0.5 : 1;
  }

  function roundEvidence(value) {
    return Math.round(value * 10) / 10;
  }

  function buildEvidence(reasons, account, bot, video, images) {
    let ai = 0;
    let human = 0;
    (reasons || []).forEach(function (reason) {
      if (reason.side === "ai" && reason.kind !== "short") ai += evidencePoint(reason);
      else if (reason.side === "human") human += evidencePoint(reason);
    });
    if (account) {
      (account.reasons || []).forEach(function (reason) {
        if (reason.side === "ai") ai++;
        else if (reason.side === "human") human++;
      });
      if (account.label === "trusted") human += 2;
      else if (account.label === "suspicious") ai += 2;
    }
    if (bot && bot.label === "bot") ai += 2;
    if (video && video.analysis && video.analysis.label === "ai" && !video.analysis.suppressed) ai += 2;
    (images || []).forEach(function (img) {
      if (img.analysis && img.analysis.label === "ai") ai++;
    });
    return { ai: roundEvidence(ai), human: roundEvidence(human), conflict: false };
  }

  function analyzeImage(image, postText) {
    const img = image || {};
    const reasons = [];
    let score = 0;
    const hay = (
      String(img.src || "") + " " + String(img.alt || "") + " " + String(img.title || "") + " " +
      String(img.filename || "") + " " + String(postText || "")
    ).toLowerCase().slice(0, 6000);

    if (img.aiHint) {
      score += 0.9;
      reasons.push({ side: "image", label: msg("Изображение помечено как AI в демо-данных", "Image is marked as AI in the demo data") });
    }
    if (img.sourceHint) {
      score += 0.55;
      reasons.push({ side: "image", label: msg("Источник: " + img.sourceHint, "Source: " + img.sourceHint) });
    }
    for (let i = 0; i < L.aiImageKeywords.length; i++) {
      const keyword = L.aiImageKeywords[i];
      if (hay.indexOf(keyword.toLowerCase()) !== -1) {
        if (!img.aiHint && !img.sourceHint) {
          score += 0.6;
          reasons.push({ side: "image", label: msg("Подпись/URL содержит «" + keyword + "»", "Caption/URL contains “" + keyword + "”") });
        }
        break;
      }
    }
    const width = Number(img.width || 0);
    const height = Number(img.height || 0);
    if ((width === 1024 && height === 1024) || (width === 1024 && height === 1792) || (width === 1792 && height === 1024) || (width === 512 && height === 512) || (width === 768 && height === 768)) {
      score += 0.1;
      reasons.push({ side: "image", label: msg("Типичный размер генератора: " + width + "×" + height, "Typical generator size: " + width + "×" + height) });
    }
    score = U.clamp(score, 0, 1);
    const label = score >= 0.55 ? "ai" : "unknown";
    return { score: score, label: label, reasons: reasons.slice(0, 3) };
  }

  function keywordHit(hay, keyword) {
    const k = String(keyword || "").toLowerCase().trim();
    if (!k) return false;
    if (/^[a-z0-9][a-z0-9 .-]*$/.test(k)) {
      const escaped = k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      return new RegExp("(^|[^a-z0-9])" + escaped + "($|[^a-z0-9])", "i").test(hay);
    }
    return hay.indexOf(k) !== -1;
  }

  function analyzeVideo(video, postText, account) {
    const vid = video || {};
    const reasons = [];
    const priorityReasons = [];
    let score = 0;
    // Title is intentionally excluded: YouTube is judged by the thumbnail,
    // channel history and upload frequency, not by clickbait titles.
    const hay = (
      String(vid.description || "") + " " +
      String(vid.disclosure || "") + " " + String(vid.transcript || "") + " " + String(postText || "")
    ).toLowerCase().slice(0, 8000);

    let disclosureHit = false;
    const strongPattern = /altered|synthetic|ai[- ]generated|generated by ai|generated with ai|made with ai|created with ai|how this was made|сгенерирован|синтетическ|изменен|создано нейросет|сделано нейросет|создано (?:с помощью )?ии|сделано (?:с помощью )?ии/i;
    for (let i = 0; i < L.aiVideoKeywords.length; i++) {
      const keyword = L.aiVideoKeywords[i];
      if (keywordHit(hay, keyword)) {
        const strong = strongPattern.test(keyword.toLowerCase());
        score += strong ? 0.72 : 0.5;
        priorityReasons.push({ side: "video", label: msg("Disclosure/описание: «" + keyword + "»", "Disclosure/description: “" + keyword + "”") });
        disclosureHit = true;
        break;
      }
    }
    if (!disclosureHit) {
      const tools = Array.isArray(L.aiVideoToolKeywords) ? L.aiVideoToolKeywords : [];
      const toolHits = [];
      for (let i = 0; i < tools.length; i++) {
        if (keywordHit(hay, tools[i])) {
          toolHits.push(tools[i]);
          if (toolHits.length >= 2) break;
        }
      }
      if (toolHits.length) {
        score += toolHits.length >= 2 ? 0.18 : 0.12;
        priorityReasons.push({
          side: "video",
          label: msg(
            "В описании упоминается AI-инструмент: «" + toolHits.join("», «") + "»",
            "Description mentions an AI tool: “" + toolHits.join("”, “") + "”"
          )
        });
      }
    }
    if (vid.aiHint) {
      score += 0.3;
      reasons.push({ side: "video", label: msg("Видео помечено как AI в демо-данных", "Video is marked as AI in the demo data") });
    }

    const textForModel = [vid.description, vid.transcript].filter(Boolean).join("\n").trim();
    if (textForModel.length >= 30) {
      const base = baseProbabilities(textForModel);
      const p = metaProbability(base);
      if (p >= 0.58) {
        score += Math.min(0.12, (p - 0.5) * 0.35);
        reasons.push({
          side: "video",
          label: msg(
            "Описание/транскрипт похож на AI: " + Math.round(p * 100) + "%",
            "Description/transcript looks AI-like: " + Math.round(p * 100) + "%"
          )
        });
      } else if (p <= 0.32) {
        reasons.push({
          side: "video",
          label: msg(
            "Текст видео похож на человеческий: " + Math.round((1 - p) * 100) + "%",
            "Video text looks human: " + Math.round((1 - p) * 100) + "%"
          )
        });
      }
      const signals = F.lexiconSignals(textForModel);
      if (signals.aiPhrases.length) {
        score += Math.min(0.1, signals.aiPhrases.length * 0.02);
        reasons.push({
          side: "video",
          label: msg("AI-клише в видео: «" + signals.aiPhrases.slice(0, 2).join("», «") + "»", "AI clichés in video: “" + signals.aiPhrases.slice(0, 2).join("”, “") + "”")
        });
      }
    }

    const channel = String(vid.channel || "").toLowerCase();
    const channelTokens = channel.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
    const channelLooksAi = channelTokens.some(function (token) {
      return /^(ai|ии|bot|бот|gpt|chatgpt|synth|synthetic|automated|faceless|generated|sora|veo|runway|kling|midjourney|нейросет\p{L}*|автомат\p{L}*|синтет\p{L}*)$/u.test(token) ||
        /^(нейросет|автомат|синтет)/u.test(token);
    });
    if (channelLooksAi) {
      score += 0.12;
      priorityReasons.push({ side: "video", label: msg("Название канала: «" + vid.channel + "»", "Channel name: “" + vid.channel + "”") });
    }

    if (vid.thumbnail) {
      const thumbInput = Object.assign({}, vid.thumbnail, { alt: "", title: "" });
      const thumb = analyzeImage(thumbInput, "");
      if (thumb.label === "ai") {
        score += 0.3;
        reasons.push({ side: "video", label: msg("Обложка похожа на AI-изображение", "Thumbnail looks AI-generated") });
      }
    }

    if (account) {
      const ageDays = account.ageDays != null ? Number(account.ageDays) : null;
      const videoCount = account.videoCount != null ? Number(account.videoCount) : null;
      const subscribers = account.subscribers != null ? Number(account.subscribers) : null;
      if (ageDays != null) {
        if (ageDays < 30) {
          score += 0.2;
          reasons.push({ side: "video", label: msg("Канал младше 30 дней", "Channel younger than 30 days") });
        } else if (ageDays < 90) {
          score += 0.1;
          reasons.push({ side: "video", label: msg("Канал младше 90 дней", "Channel younger than 90 days") });
        } else if (ageDays >= 365) {
          score -= 0.08;
        }
      }
      if (account.postsInFeed >= 8) {
        score += 0.15;
        priorityReasons.push({ side: "video", label: msg("Очень частая выдача роликов канала: " + account.postsInFeed + " в ленте", "Very high channel upload frequency in the feed: " + account.postsInFeed) });
      } else if (account.postsInFeed >= 4) {
        score += 0.08;
        priorityReasons.push({ side: "video", label: msg("Канал часто встречается в ленте: " + account.postsInFeed + " роликов", "Channel appears often in the feed: " + account.postsInFeed + " videos") });
      }
      if (videoCount != null && ageDays != null && ageDays > 0) {
        const rate = videoCount / Math.max(ageDays, 1);
        const displayRate = Math.round(rate * 10) / 10;
        if (ageDays < 180 && videoCount >= 30 && rate >= 2) {
          score += 0.23;
          priorityReasons.push({
            side: "video",
            label: msg(
              "Канал-конвейер: " + videoCount + " видео за " + Math.round(ageDays) + " дн. (~" + displayRate + " в день)",
              "Channel conveyor: " + videoCount + " videos in " + Math.round(ageDays) + " days (~" + displayRate + "/day)"
            )
          });
        } else if (videoCount >= 500 && rate >= 2) {
          score += 0.15;
          priorityReasons.push({
            side: "video",
            label: msg(
              "Очень высокая частота загрузок канала: ~" + displayRate + " видео/день",
              "Very high channel upload rate: ~" + displayRate + " videos/day"
            )
          });
        }
      }
      if (videoCount != null && subscribers != null && videoCount >= 100 && subscribers / Math.max(videoCount, 1) < 3) {
        score += 0.12;
        priorityReasons.push({
          side: "video",
          label: msg(
            "Мало подписчиков относительно числа видео: " + subscribers + " на " + videoCount + " видео",
            "Few subscribers relative to videos: " + subscribers + " for " + videoCount + " videos"
          )
        });
      }
      if (account.localHistory && account.localHistory.seen >= 5) {
        score += 0.08;
        reasons.push({ side: "video", label: msg("Много роликов этого канала в локальной истории", "Many videos from this channel in local history") });
      }
      if (account.trust >= 0.60) score -= 0.15;
    }

    let highlights = [];
    if (textForModel.length >= 60) {
      const sentences = F.splitSentences(textForModel).map(function (s) { return s.trim(); })
        .filter(function (s) { return F.getWords(s).length >= 4; }).slice(0, 20);
      if (sentences.length >= 2) {
        const scored = sentences.map(function (s) {
          return { text: U.truncate(s, 180), score: metaProbability(baseProbabilities(s)) };
        });
        scored.sort(function (a, b) { return b.score - a.score; });
        if (scored[0]) highlights.push({ side: "ai", text: scored[0].text, score: scored[0].score });
        const topHuman = scored[scored.length - 1];
        if (topHuman && topHuman !== scored[0]) highlights.push({ side: "human", text: topHuman.text, score: topHuman.score });
      }
    }

    score = U.clamp(score, 0, 1);
    return {
      score: score,
      label: score >= 0.55 ? "ai" : "unknown",
      reasons: priorityReasons.concat(reasons).slice(0, 5),
      highlights: highlights,
      disclosure: disclosureHit
    };
  }

  function computeDeep(text, base, signals, wordCount, account) {
    if (!MODEL || !base.rawStyle) return null;
    const names = MODEL.style.names;
    const raw = base.rawStyle;
    const index = {};
    for (let i = 0; i < names.length; i++) index[names[i]] = i;
    function value(name) {
      return index[name] != null ? raw[index[name]] : 0;
    }
    const sentences = F.splitSentences(text).map(function (s) { return s.trim(); }).filter(Boolean);
    const proseSentences = sentences.filter(function (s) {
      return !/^\s*(?:[-*•]|\d+[.)])\s+/.test(s);
    });
    const proseLens = proseSentences.map(function (s) { return F.getWords(s).length; }).filter(function (n) { return n > 0; });
    const proseAvg = proseLens.length ? proseLens.reduce(function (a, b) { return a + b; }, 0) / proseLens.length : 0;
    const proseStd = proseLens.length > 1
      ? Math.sqrt(proseLens.reduce(function (a, b) { return a + Math.pow(b - proseAvg, 2); }, 0) / proseLens.length)
      : 0;
    const proseCv = proseAvg ? proseStd / proseAvg : 0;
    const count = wordCount || F.getWords(text).length;
    const aiDensity = signals.aiCount / Math.max(1, count) * 100;
    const humanDensity = signals.humanCount / Math.max(1, count) * 100;
    const cv = value("cv_sentence_len");
    const rhythmCv = proseLens.length >= 2 ? proseCv : cv;
    const firstPerson = value("first_person_per_100words");
    const contractions = value("contraction_per_100words");
    const emoji = value("emoji_per_100chars");
    const uniqueBigram = value("unique_bigram_ratio");
    const repetition = value("repetition_ratio");
    const startDiversity = value("sentence_start_diversity");
    const modelScore = (base.word + base.char + base.style) / 3 * 100;
    const categories = [
      { key: "lexicon", score: Math.round(U.clamp(50 + aiDensity * 4 - humanDensity * 6, 0, 100)) },
      { key: "rhythm", score: Math.round(U.clamp(100 - rhythmCv * 160, 0, 100)) },
      { key: "voice", score: Math.round(U.clamp(65 - firstPerson * 1.5 - contractions * 2 - humanDensity * 3 - emoji * 4, 0, 100)) },
      { key: "repetition", score: Math.round(U.clamp(50 + (1 - uniqueBigram) * 60 + repetition * 40 - startDiversity * 40, 0, 100)) },
      { key: "model", score: Math.round(U.clamp(modelScore, 0, 100)) },
      { key: "account", score: account ? Math.round(U.clamp(100 - account.trust * 100, 0, 100)) : 50 }
    ];
    const profile = {
      words: count,
      sentences: sentences.length,
      avgSentenceLen: Math.round(value("avg_sentence_len") * 10) / 10,
      burstiness: Math.round(rhythmCv * 100) / 100,
      vocabulary: Math.round(value("type_token_ratio") * 100) / 100,
      cliches: signals.aiCount,
      humanMarkers: signals.humanCount,
      repeatedBigrams: Math.round((1 - uniqueBigram) * 100),
      typos: Math.round(value("typo_signal_per_100words") * 10) / 10,
      accountTrust: account ? Math.round(account.trust * 100) : null
    };

    let highlights = [];
    if (sentences.length >= 3 && count >= 25) {
      const candidates = sentences.filter(function (s) { return F.getWords(s).length >= 3; }).slice(0, 10);
      if (candidates.length >= 2) {
        const scored = candidates.map(function (s) {
          const b = baseProbabilities(s);
          return { text: U.truncate(s, 180), score: metaProbability(b) };
        });
        scored.sort(function (a, b) { return b.score - a.score; });
        const topAi = scored[0];
        const topHuman = scored[scored.length - 1];
        if (topAi) highlights.push({ side: "ai", text: topAi.text, score: topAi.score });
        if (topHuman && topHuman !== topAi) highlights.push({ side: "human", text: topHuman.text, score: topHuman.score });
      }
    }

    const range = Math.max(base.word, base.char, base.style) - Math.min(base.word, base.char, base.style);
    return {
      profile: profile,
      categories: categories,
      agreement: {
        agree: range < 0.25,
        range: Math.round(range * 100) / 100,
        word: Math.round(base.word * 100),
        char: Math.round(base.char * 100),
        style: Math.round(base.style * 100)
      },
      sentences: highlights
    };
  }

  NS.analyze = function (input) {
    const data = input || {};
    const settings = data.settings || {};
    const displayText = U.normalizeText(data.text || "");
    const source = data.analysisText != null ? data.analysisText : (data.text || "");
    const text = U.normalizeText(source || "");
    const lang = U.detectLang(text || displayText);
    const words = tokenizeWords(text);
    const wordCount = words.length;
    const base = baseProbabilities(text);
    const signals = F.lexiconSignals(text);
    const hardAi = signals.hardAiPhrases.length > 0;
    const bot = settings.detectBots === false ? { score: 0, label: "unknown", reasons: [] } : analyzeBot(data.authorMeta, displayText);
    const account = buildAccount(data.authorMeta, bot, data.trusted);
    let score = metaProbability(base);
    if (wordCount < 6) score = shortTextAdjust(score, wordCount);

    // Rule layer: only nudges the uncertain middle band. It does not override
    // confident model decisions, and every signal is shown in the panel.
    if (score <= 0.72) {
      const strongAi = signals.aiPhrases.length >= 3 ||
        (signals.aiPhrases.length >= 2 && signals.aiWords.length >= 2) ||
        (signals.aiPhrases.length >= 1 && signals.aiWords.length >= 3);
      const strongHuman = signals.humanPhrases.length >= 1 && signals.humanCount >= 3;
      if (strongAi && !strongHuman) score = Math.max(score, 0.68);
      else if (strongHuman && !strongAi) score = Math.min(score, 0.32);
    }
    if (score < 0.42) {
      const cliche = signals.aiPhrases.length + Math.min(4, signals.aiWords.length);
      if (cliche >= 6 && signals.humanCount <= 2) score = Math.max(score, 0.68);
    }
    if (settings.detectBots !== false && account.available) {
      score = U.clamp(score + (0.5 - account.trust) * 0.12, 0.01, 0.99);
    }
    const longText = data.video ? null : analyzeLongText(text);
    const paragraphSignal = !!(longText && longText.n >= 4 && longText.top3 >= 0.76 && longText.aiChunks >= 2);
    if (paragraphSignal) score = Math.max(score, 0.68);
    if (hardAi) score = Math.max(score, 0.92);
    const punctuation = data.video ? null : singleSentencePunctuation(text, wordCount);
    if (punctuation) score = U.clamp(score + punctuation.delta, 0.01, 0.99);
    score = U.clamp(score, 0.01, 0.99);

    const thr = thresholds(settings);
    let label = wordCount < 3 ? "unknown" : labelForScore(score, thr);
    if (hardAi) label = "ai";
    const reasons = [];

    if (hardAi) {
      reasons.push({
        kind: "hard-ai",
        side: "ai",
        weight: 1,
        label: msg(
          "Явная AI-самоидентификация или отказ: «" + U.truncate(signals.hardAiPhrases[0], 80) + "»",
          "Explicit AI self-identification or refusal: “" + U.truncate(signals.hardAiPhrases[0], 80) + "”"
        )
      });
    }
    if (paragraphSignal) {
      reasons.unshift({
        kind: "paragraph",
        side: "ai",
        weight: Math.min(1, longText.top3),
        label: msg(
          "AI-фрагменты в длинном тексте: " + longText.aiChunks + " из " + longText.n + " абзацев, top-3 " + Math.round(longText.top3 * 100) + "%",
          "AI fragments in long text: " + longText.aiChunks + " of " + longText.n + " paragraphs, top-3 " + Math.round(longText.top3 * 100) + "%"
        )
      });
    }
    if (wordCount < 6 && !data.video) {
      reasons.push({
        kind: "short",
        side: "unknown",
        weight: 0,
        label: msg("Слишком короткий текст — уверенность снижена", "Text is too short — confidence reduced")
      });
    }
    if (punctuation) reasons.push(punctuation.reason);

    reasons.push.apply(reasons, buildRuleReasons(signals, lang));
    reasons.push.apply(reasons, buildStyleReasons(base.styleContrib, lang));

    const images = (data.images || []).map(function (img) {
      return Object.assign({}, img, { analysis: analyzeImage(img, text) });
    });
    const video = data.video ? Object.assign({}, data.video, { analysis: analyzeVideo(data.video, data.analysisText || "", account) }) : null;

    if (video && video.analysis && video.analysis.label === "ai") {
      score = Math.max(score, 0.7);
      label = "ai";
      reasons.unshift({
        kind: "video",
        side: "ai",
        weight: Math.min(1, video.analysis.score || 0.7),
        label: msg(
          "AI-видео: " + Math.round((video.analysis.score || 0) * 100) + "%",
          "AI video: " + Math.round((video.analysis.score || 0) * 100) + "%"
        )
      });
    }

    if (bot.label === "bot" && label !== "ai") {
      label = "bot";
    }

    let trustSuppressed = false;
    if (account.trust >= 0.60 && label === "ai") {
      trustSuppressed = true;
      label = "unknown";
      score = Math.min(score, 0.5);
      if (video && video.analysis) video.analysis.suppressed = true;
      for (let i = reasons.length - 1; i >= 0; i--) {
        if (reasons[i].kind === "video") reasons.splice(i, 1);
      }
      reasons.unshift({
        kind: "trust",
        side: "unknown",
        weight: 1,
        label: msg(
          "Доверие аккаунта " + Math.round(account.trust * 100) + "% — AI-метка подавлена",
          "Account trust " + Math.round(account.trust * 100) + "% — AI label suppressed"
        )
      });
    }

    const longHighConfidence = !hardAi && text.length >= 2500 && score >= 0.82 && label === "ai";
    if (longHighConfidence) {
      reasons.unshift({
        kind: "length",
        side: "ai",
        weight: 1,
        label: msg(
          "Длинный текст + высокая уверенность модели",
          "Long text + high model confidence"
        )
      });
    }

    const evidence = buildEvidence(reasons, account, bot, video, images);
    let humanEvidence = false;
    if (!trustSuppressed && !hardAi && label === "unknown" && score <= 0.48 && evidence.human > evidence.ai) {
      humanEvidence = true;
      label = "human";
      score = Math.min(score, 0.34);
      reasons.unshift({
        kind: "human-evidence",
        side: "human",
        weight: 1,
        label: msg(
          "Больше human-признаков при низкой уверенности",
          "More human signals at low confidence"
        )
      });
    }
    let balanceSuppressed = false;
    if (!trustSuppressed && !hardAi && !longHighConfidence && label === "ai" && evidence.ai <= evidence.human) {
      balanceSuppressed = true;
      evidence.conflict = true;
      label = "unknown";
      score = Math.min(score, 0.5);
      reasons.unshift({
        kind: "balance",
        side: "unknown",
        weight: 1,
        label: msg(
          "Признаки AI: " + roundEvidence(evidence.ai) + ", человека: " + roundEvidence(evidence.human) + " — AI-метка снижена",
          "AI signals: " + roundEvidence(evidence.ai) + ", human signals: " + roundEvidence(evidence.human) + " — AI label reduced"
        )
      });
    }

    const confidence = label === "ai" ? score : label === "human" ? 1 - score : 0;
    let summary = {
      ai: msg("Вероятно, AI-текст", "Likely AI-generated text"),
      human: msg("Похоже на человека", "Looks human-written"),
      unknown: msg("Недостаточно сигналов", "Not enough signal"),
      bot: msg("Похоже на бота", "Looks like a bot")
    }[label];
    if (trustSuppressed) {
      summary = msg(
        "Аккаунт доверенный — AI-метка подавлена",
        "Trusted account — AI label suppressed"
      );
    } else if (balanceSuppressed) {
      summary = msg(
        "Смешанные признаки — AI-метка снижена",
        "Mixed signals — AI label reduced"
      );
    }

    return {
      version: "0.4.12",
      text: displayText,
      hash: U.hashText(displayText || text),
      lang: lang,
      score: score,
      confidence: confidence,
      label: label,
      thresholds: thr,
      summary: summary,
      trustSuppressed: trustSuppressed,
      balanceSuppressed: balanceSuppressed,
      evidence: evidence,
      longText: longText,
      reasons: reasons.slice(0, 7),
      signals: signals,
      base: { word: base.word, char: base.char, style: base.style },
      deep: computeDeep(text, base, signals, wordCount, account),
      account: account,
      bot: bot,
      images: images,
      video: video,
      wordCount: wordCount
    };
  };

  NS.analyzeBot = analyzeBot;
  NS.analyzeImage = analyzeImage;
  NS.analyzeVideo = analyzeVideo;
  NS.thresholds = thresholds;
})();
