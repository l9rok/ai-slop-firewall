/* Handcrafted stylometry features. Mirrors style_features() in tools/train_model.py. */
(function () {
  "use strict";

  const NS = (globalThis.AISlopFeatures = globalThis.AISlopFeatures || {});
  const L = globalThis.AISlopLexicon;

  const STYLE_NAMES = [
    "char_len",
    "word_count",
    "sentence_count",
    "avg_sentence_len",
    "std_sentence_len",
    "cv_sentence_len",
    "avg_word_len",
    "type_token_ratio",
    "hapax_ratio",
    "comma_per_sentence",
    "semicolon_per_sentence",
    "colon_per_sentence",
    "dash_per_sentence",
    "question_ratio",
    "exclamation_ratio",
    "ellipsis_ratio",
    "uppercase_ratio",
    "digit_ratio",
    "emoji_per_100chars",
    "hashtag_per_100words",
    "mention_per_100words",
    "url_per_100words",
    "newline_ratio",
    "list_marker_ratio",
    "first_person_per_100words",
    "second_person_per_100words",
    "contraction_per_100words",
    "ai_phrase_per_100words",
    "human_marker_per_100words",
    "repetition_ratio",
    "stopword_ratio",
    "avg_paragraph_len",
    "char_entropy",
    "word_entropy",
    "punctuation_ratio",
    "capitalized_word_ratio",
    "all_caps_word_ratio",
    "question_sentence_ratio",
    "exclamation_sentence_ratio",
    "unique_bigram_ratio",
    "sentence_start_diversity",
    "adjacent_sentence_similarity",
    "sentence_len_entropy",
    "sentence_start_repetition",
    "unique_trigram_ratio",
    "long_word_ratio",
    "short_word_ratio",
    "comma_to_period_ratio",
    "parenthesis_per_sentence",
    "markdown_heading_ratio",
    "hedging_per_100words",
    "filler_per_100words",
    "typo_signal_per_100words",
    "lowercase_start_ratio",
    "no_terminal_punctuation_ratio",
    "repeated_punctuation_ratio",
    "avg_syllables_per_word",
    "readability_score",
    "content_word_repetition",
    "paragraph_count_log",
    "list_item_count_log"
  ];

  const STYLE_META = {
    char_len: { ru: { high: "длинный текст", low: "короткий текст" }, en: { high: "long text", low: "short text" } },
    word_count: { ru: { high: "много слов", low: "мало слов" }, en: { high: "many words", low: "few words" } },
    sentence_count: { ru: { high: "много предложений", low: "мало предложений" }, en: { high: "many sentences", low: "few sentences" } },
    avg_sentence_len: { ru: { high: "длинные предложения", low: "короткие предложения" }, en: { high: "long sentences", low: "short sentences" } },
    std_sentence_len: { ru: { high: "разная длина предложений", low: "одинаковая длина предложений" }, en: { high: "varied sentence lengths", low: "uniform sentence lengths" } },
    cv_sentence_len: { ru: { high: "неровный ритм", low: "ровный ритм" }, en: { high: "uneven rhythm", low: "even rhythm" } },
    avg_word_len: { ru: { high: "длинные слова", low: "короткие слова" }, en: { high: "long words", low: "short words" } },
    type_token_ratio: { ru: { high: "богатый словарь", low: "повторяющийся словарь" }, en: { high: "rich vocabulary", low: "repetitive vocabulary" } },
    hapax_ratio: { ru: { high: "много редких слов", low: "мало редких слов" }, en: { high: "many rare words", low: "few rare words" } },
    comma_per_sentence: { ru: { high: "много запятых", low: "мало запятых" }, en: { high: "many commas", low: "few commas" } },
    semicolon_per_sentence: { ru: { high: "точки с запятой", low: "без точек с запятой" }, en: { high: "semicolons", low: "no semicolons" } },
    colon_per_sentence: { ru: { high: "двоеточия и списки", low: "без двоеточий" }, en: { high: "colons and lists", low: "no colons" } },
    dash_per_sentence: { ru: { high: "много тире", low: "мало тире" }, en: { high: "many dashes", low: "few dashes" } },
    question_ratio: { ru: { high: "много вопросов", low: "мало вопросов" }, en: { high: "many questions", low: "few questions" } },
    exclamation_ratio: { ru: { high: "много восклицаний", low: "мало восклицаний" }, en: { high: "many exclamations", low: "few exclamations" } },
    ellipsis_ratio: { ru: { high: "много многоточий", low: "мало многоточий" }, en: { high: "many ellipses", low: "few ellipses" } },
    uppercase_ratio: { ru: { high: "много заглавных", low: "мало заглавных" }, en: { high: "many capitals", low: "few capitals" } },
    digit_ratio: { ru: { high: "много цифр", low: "мало цифр" }, en: { high: "many digits", low: "few digits" } },
    emoji_per_100chars: { ru: { high: "много эмодзи", low: "мало эмодзи" }, en: { high: "many emoji", low: "few emoji" } },
    hashtag_per_100words: { ru: { high: "много хештегов", low: "мало хештегов" }, en: { high: "many hashtags", low: "few hashtags" } },
    mention_per_100words: { ru: { high: "много упоминаний", low: "мало упоминаний" }, en: { high: "many mentions", low: "few mentions" } },
    url_per_100words: { ru: { high: "много ссылок", low: "мало ссылок" }, en: { high: "many links", low: "few links" } },
    newline_ratio: { ru: { high: "много переносов", low: "мало переносов" }, en: { high: "many line breaks", low: "few line breaks" } },
    list_marker_ratio: { ru: { high: "форматированный список", low: "без списков" }, en: { high: "formatted list", low: "no lists" } },
    first_person_per_100words: { ru: { high: "личные местоимения", low: "безличный стиль" }, en: { high: "first-person voice", low: "impersonal style" } },
    second_person_per_100words: { ru: { high: "обращение к читателю", low: "без обращения" }, en: { high: "addresses the reader", low: "no direct address" } },
    contraction_per_100words: { ru: { high: "разговорные сокращения", low: "без сокращений" }, en: { high: "contractions", low: "no contractions" } },
    ai_phrase_per_100words: { ru: { high: "много AI-клише", low: "мало AI-клише" }, en: { high: "many AI clichés", low: "few AI clichés" } },
    human_marker_per_100words: { ru: { high: "разговорные маркеры", low: "без разговорных маркеров" }, en: { high: "casual markers", low: "no casual markers" } },
    repetition_ratio: { ru: { high: "повторы слов", low: "мало повторов" }, en: { high: "repeated words", low: "few repetitions" } },
    stopword_ratio: { ru: { high: "много служебных слов", low: "мало служебных слов" }, en: { high: "many stopwords", low: "few stopwords" } },
    avg_paragraph_len: { ru: { high: "длинные абзацы", low: "короткие абзацы" }, en: { high: "long paragraphs", low: "short paragraphs" } },
    char_entropy: { ru: { high: "разнообразные символы", low: "однообразные символы" }, en: { high: "diverse characters", low: "repetitive characters" } },
    word_entropy: { ru: { high: "разнообразные слова", low: "однообразные слова" }, en: { high: "diverse words", low: "repetitive words" } },
    punctuation_ratio: { ru: { high: "много пунктуации", low: "мало пунктуации" }, en: { high: "heavy punctuation", low: "light punctuation" } },
    capitalized_word_ratio: { ru: { high: "много заглавных слов", low: "мало заглавных слов" }, en: { high: "many capitalized words", low: "few capitalized words" } },
    all_caps_word_ratio: { ru: { high: "КАПС", low: "без КАПСА" }, en: { high: "ALL CAPS", low: "no ALL CAPS" } },
    question_sentence_ratio: { ru: { high: "вопросы в тексте", low: "без вопросов" }, en: { high: "question sentences", low: "no questions" } },
    exclamation_sentence_ratio: { ru: { high: "восклицательные предложения", low: "без восклицаний" }, en: { high: "exclamation sentences", low: "no exclamations" } },
    unique_bigram_ratio: { ru: { high: "разнообразные фразы", low: "повторяющиеся фразы" }, en: { high: "diverse phrases", low: "repetitive phrases" } },
    sentence_start_diversity: { ru: { high: "разные начала предложений", low: "однотипные начала" }, en: { high: "varied sentence starts", low: "uniform sentence starts" } },
    adjacent_sentence_similarity: { ru: { high: "предложения похожи по теме", low: "предложения разнородны" }, en: { high: "adjacent sentences are similar", low: "adjacent sentences diverge" } },
    sentence_len_entropy: { ru: { high: "разная длина предложений", low: "одинаковая длина" }, en: { high: "varied sentence lengths", low: "uniform sentence lengths" } },
    sentence_start_repetition: { ru: { high: "однотипные начала", low: "разные начала" }, en: { high: "repeated sentence starts", low: "varied sentence starts" } },
    unique_trigram_ratio: { ru: { high: "разнообразные фразы", low: "повторяющиеся фразы" }, en: { high: "diverse phrases", low: "repetitive phrases" } },
    long_word_ratio: { ru: { high: "много длинных слов", low: "мало длинных слов" }, en: { high: "many long words", low: "few long words" } },
    short_word_ratio: { ru: { high: "много коротких слов", low: "мало коротких слов" }, en: { high: "many short words", low: "few short words" } },
    comma_to_period_ratio: { ru: { high: "много запятых", low: "мало запятых" }, en: { high: "many commas", low: "few commas" } },
    parenthesis_per_sentence: { ru: { high: "скобки и уточнения", low: "без скобок" }, en: { high: "parenthetical asides", low: "no parentheses" } },
    markdown_heading_ratio: { ru: { high: "заголовки и разметка", low: "без разметки" }, en: { high: "headings and markup", low: "no markup" } },
    hedging_per_100words: { ru: { high: "осторожные формулировки", low: "мало хеджирования" }, en: { high: "hedged language", low: "little hedging" } },
    filler_per_100words: { ru: { high: "слова-заполнители", low: "мало заполнителей" }, en: { high: "filler words", low: "few fillers" } },
    typo_signal_per_100words: { ru: { high: "опечатки и неформальность", low: "мало опечаток" }, en: { high: "typos and informality", low: "few typos" } },
    lowercase_start_ratio: { ru: { high: "строчные начала", low: "заглавные начала" }, en: { high: "lowercase starts", low: "capitalized starts" } },
    no_terminal_punctuation_ratio: { ru: { high: "нет точки в конце", low: "пунктуация в конце" }, en: { high: "missing terminal punctuation", low: "terminal punctuation" } },
    repeated_punctuation_ratio: { ru: { high: "повторная пунктуация", low: "без повторов" }, en: { high: "repeated punctuation", low: "no repeats" } },
    avg_syllables_per_word: { ru: { high: "длинные и сложные слова", low: "простые слова" }, en: { high: "long/complex words", low: "simple words" } },
    readability_score: { ru: { high: "высокая читаемость", low: "низкая читаемость" }, en: { high: "high readability", low: "low readability" } },
    content_word_repetition: { ru: { high: "повторы ключевых слов", low: "мало повторов" }, en: { high: "repeated content words", low: "few content repeats" } },
    paragraph_count_log: { ru: { high: "много абзацев", low: "мало абзацев" }, en: { high: "many paragraphs", low: "few paragraphs" } },
    list_item_count_log: { ru: { high: "много пунктов списка", low: "мало списков" }, en: { high: "many list items", low: "few list items" } }
  };

  const WORD_RE = /\p{L}+(?:['’]\p{L}+)*/gu;
  const SENT_SPLIT_RE = /(?<=[.!?…])\s+|\n{2,}/u;
  const CONTRACTION_RE = /\b[A-Za-z]+['’](?:s|t|re|ve|ll|d|m)\b/gi;
  const URL_RE = /https?:\/\/\S+|www\.\S+/gi;
  const HASHTAG_RE = /(?<![\p{L}\p{N}_])#[\p{L}\p{N}_]+/gu;
  const MENTION_RE = /(?<![\p{L}\p{N}_])@[\p{L}\p{N}_]+/gu;
  const LIST_RE = /^\s*(?:[-*•]|\d+[.)])\s+/;
  const EMOJI_RE = /[\u{1F300}-\u{1FAFF}\u2600-\u27BF\u2B00-\u2BFF]/gu;
  const PARAGRAPH_RE = /\n\s*\n/;
  const PUNCT = new Set(".,!?;:…—–-'\"«»()[]{}<>/\\|@#$%^&*_+=~`".split(""));

  const AI_PHRASES = L.aiPhrases.en.concat(L.aiPhrases.ru);
  const AI_WORDS = L.aiWords.en.concat(L.aiWords.ru);
  const HARD_AI_PHRASES = (L.hardAiPhrases && L.hardAiPhrases.en || []).concat(L.hardAiPhrases && L.hardAiPhrases.ru || []);
  const HUMAN_PHRASES = L.humanPhrases.en.concat(L.humanPhrases.ru);
  const HUMAN_WORDS = L.humanWords.en.concat(L.humanWords.ru);
  const BOT_PHRASES = (L.botPhrases && L.botPhrases.en || []).concat(L.botPhrases && L.botPhrases.ru || []);
  const FIRST_PERSON = new Set(L.firstPerson.en.concat(L.firstPerson.ru));
  const SECOND_PERSON = new Set(L.secondPerson.en.concat(L.secondPerson.ru));
  const STOPWORDS = new Set(L.stopwords.en.concat(L.stopwords.ru));
  const VOWELS = new Set("aeiouyаеёиоуыэюя".split(""));

  function getWords(text) {
    return text.match(WORD_RE) || [];
  }

  function splitSentences(text) {
    const parts = text.split(SENT_SPLIT_RE).map(function (s) { return s.trim(); }).filter(Boolean);
    if (parts.length) return parts;
    return text.trim() ? [text.trim()] : [""];
  }

  function countOccurrences(haystack, needle) {
    if (!needle) return 0;
    let count = 0;
    let start = 0;
    while (true) {
      const idx = haystack.indexOf(needle, start);
      if (idx < 0) break;
      count++;
      start = idx + needle.length;
    }
    return count;
  }

  function phraseHits(text, phrases) {
    const lowered = text.toLowerCase().replace(/ё/g, "е");
    let total = 0;
    const matched = [];
    for (let i = 0; i < phrases.length; i++) {
      const phrase = phrases[i].toLowerCase().replace(/ё/g, "е");
      const n = countOccurrences(lowered, phrase);
      if (n) {
        total += n;
        matched.push(phrases[i]);
      }
    }
    return { total: total, matched: matched };
  }

  function wordHits(lowerWords, words) {
    const wanted = new Set(words.map(function (w) { return w.toLowerCase().replace(/ё/g, "е"); }));
    let total = 0;
    const matched = [];
    for (let i = 0; i < lowerWords.length; i++) {
      if (wanted.has(lowerWords[i])) {
        total++;
        matched.push(lowerWords[i]);
      }
    }
    return { total: total, matched: matched };
  }

  function entropy(values) {
    if (!values.length) return 0;
    const counts = new Map();
    for (let i = 0; i < values.length; i++) {
      counts.set(values[i], (counts.get(values[i]) || 0) + 1);
    }
    const n = values.length;
    let h = 0;
    counts.forEach(function (c) {
      const p = c / n;
      h -= p * Math.log2(p);
    });
    return h;
  }

  function escapeRegExp(value) {
    return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  function countMarkers(text, markers) {
    const lowered = text.toLowerCase().replace(/ё/g, "е");
    let total = 0;
    for (let i = 0; i < markers.length; i++) {
      const marker = markers[i].toLowerCase().replace(/ё/g, "е");
      if (!marker) continue;
      if (marker.indexOf(" ") !== -1 || marker.indexOf("-") !== -1) {
        total += countOccurrences(lowered, marker);
      } else {
        const re = new RegExp("(?<![\\p{L}\\p{N}_])" + escapeRegExp(marker) + "(?![\\p{L}\\p{N}_])", "gu");
        const match = lowered.match(re);
        if (match) total += match.length;
      }
    }
    return total;
  }

  function syllablesInWord(word) {
    let n = 0;
    for (let i = 0; i < word.length; i++) {
      if (VOWELS.has(word[i].toLowerCase())) n++;
    }
    return Math.max(1, n);
  }

  function sentenceContentSet(sentence) {
    const sw = getWords(sentence).map(function (w) { return w.toLowerCase().replace(/ё/g, "е"); });
    return new Set(sw.filter(function (w) { return !STOPWORDS.has(w); }));
  }

  NS.STYLE_NAMES = STYLE_NAMES;
  NS.STYLE_META = STYLE_META;
  NS.getWords = getWords;
  NS.splitSentences = splitSentences;

  NS.spamSignals = function (text) {
    const value = String(text || "");
    const phrases = phraseHits(value, BOT_PHRASES);
    const letters = value.match(/\p{L}/gu) || [];
    const upper = value.match(/\p{Lu}/gu) || [];
    const caps = letters.length >= 24 && upper.length / letters.length >= 0.65;
    const emojiCount = (value.match(EMOJI_RE) || []).length;
    const hasLink = /(?:https?:\/\/|www\.|t\.me\/|vk\.me\/|wa\.me\/|@[a-z0-9_]{3,}|\+?\d[\d\s()\-]{8,}\d)/i.test(value);
    return {
      phrases: phrases.matched,
      count: phrases.total,
      hasLink: hasLink,
      caps: caps,
      emojiCount: emojiCount
    };
  };

  NS.lexiconSignals = function (text) {
    const words = getWords(text);
    const lower = words.map(function (w) { return w.toLowerCase().replace(/ё/g, "е"); });
    const aiPhrases = phraseHits(text, AI_PHRASES);
    const aiWords = wordHits(lower, AI_WORDS);
    const hardAiPhrases = phraseHits(text, HARD_AI_PHRASES);
    const humanPhrases = phraseHits(text, HUMAN_PHRASES);
    const humanWords = wordHits(lower, HUMAN_WORDS);
    return {
      aiPhrases: aiPhrases.matched,
      aiWords: Array.from(new Set(aiWords.matched)),
      hardAiPhrases: hardAiPhrases.matched,
      humanPhrases: humanPhrases.matched,
      humanWords: Array.from(new Set(humanWords.matched)),
      aiCount: aiPhrases.total + aiWords.total,
      humanCount: humanPhrases.total + humanWords.total
    };
  };

  NS.styleFeatures = function (text) {
    const chars = Array.from(text);
    const nChars = Math.max(1, chars.length);
    const words = getWords(text);
    const lowerWords = words.map(function (w) { return w.toLowerCase().replace(/ё/g, "е"); });
    const nWords = Math.max(1, words.length);
    const sentences = splitSentences(text);
    const nSent = Math.max(1, sentences.length);
    const sentWordLens = sentences.map(function (s) { return getWords(s).length; });
    const avgSentLen = sentWordLens.reduce(function (a, b) { return a + b; }, 0) / nSent;
    const variance = sentWordLens.reduce(function (a, b) { return a + Math.pow(b - avgSentLen, 2); }, 0) / Math.max(1, sentWordLens.length);
    const stdSentLen = Math.sqrt(variance);
    const cvSentLen = avgSentLen ? stdSentLen / avgSentLen : 0;

    const counts = new Map();
    for (let i = 0; i < lowerWords.length; i++) {
      counts.set(lowerWords[i], (counts.get(lowerWords[i]) || 0) + 1);
    }
    let maxCount = 0;
    let hapax = 0;
    counts.forEach(function (c) {
      if (c > maxCount) maxCount = c;
      if (c === 1) hapax++;
    });

    const bigrams = [];
    for (let i = 0; i < lowerWords.length - 1; i++) bigrams.push(lowerWords[i] + " " + lowerWords[i + 1]);
    const firstWords = [];
    for (let i = 0; i < sentences.length; i++) {
      const w = getWords(sentences[i]);
      if (w.length) firstWords.push(w[0].toLowerCase());
    }

    const signals = NS.lexiconSignals(text);
    const nLetters = (text.match(/\p{L}/gu) || []).length;
    const nUpper = (text.match(/\p{Lu}/gu) || []).length;
    const nDigits = (text.match(/\p{Nd}/gu) || []).length;
    let nPunct = 0;
    for (let i = 0; i < chars.length; i++) if (PUNCT.has(chars[i])) nPunct++;

    const paragraphs = text.split(PARAGRAPH_RE).map(function (p) { return p.trim(); }).filter(Boolean);
    const para = paragraphs.length ? paragraphs : [text];
    const lines = text.split("\n");
    let listLines = 0;
    for (let i = 0; i < lines.length; i++) if (LIST_RE.test(lines[i])) listLines++;

    const emoji = text.match(EMOJI_RE) || [];
    const hashtags = text.match(HASHTAG_RE) || [];
    const mentions = text.match(MENTION_RE) || [];
    const urls = text.match(URL_RE) || [];
    const contractions = text.match(CONTRACTION_RE) || [];

    let firstPerson = 0;
    let secondPerson = 0;
    let stopwordCount = 0;
    for (let i = 0; i < lowerWords.length; i++) {
      const w = lowerWords[i];
      if (FIRST_PERSON.has(w)) firstPerson++;
      if (SECOND_PERSON.has(w)) secondPerson++;
      if (STOPWORDS.has(w)) stopwordCount++;
    }

    let capitalized = 0;
    let allCaps = 0;
    for (let i = 0; i < words.length; i++) {
      const w = words[i];
      if (/^\p{Lu}/u.test(w)) capitalized++;
      if (w.length >= 2 && w === w.toUpperCase() && /\p{L}/u.test(w)) allCaps++;
    }

    let questionSentences = 0;
    let exclamationSentences = 0;
    for (let i = 0; i < sentences.length; i++) {
      const s = sentences[i].trim();
      if (s.endsWith("?")) questionSentences++;
      if (s.endsWith("!")) exclamationSentences++;
    }

    const trigrams = [];
    for (let i = 0; i < lowerWords.length - 2; i++) {
      trigrams.push(lowerWords[i] + " " + lowerWords[i + 1] + " " + lowerWords[i + 2]);
    }
    const contentWords = lowerWords.filter(function (w) { return !STOPWORDS.has(w); });
    const contentCounts = new Map();
    for (let i = 0; i < contentWords.length; i++) {
      contentCounts.set(contentWords[i], (contentCounts.get(contentWords[i]) || 0) + 1);
    }
    let maxContentCount = 0;
    contentCounts.forEach(function (c) { if (c > maxContentCount) maxContentCount = c; });

    const sentenceSets = sentences.map(sentenceContentSet);
    const sims = [];
    for (let i = 1; i < sentenceSets.length; i++) {
      const a = sentenceSets[i - 1];
      const b = sentenceSets[i];
      let inter = 0;
      a.forEach(function (w) { if (b.has(w)) inter++; });
      const union = a.size + b.size - inter;
      if (union > 0) sims.push(inter / union);
    }
    const adjacentSim = sims.length ? sims.reduce(function (x, y) { return x + y; }, 0) / sims.length : 0;
    const sentLenEntropy = sentWordLens.length > 1 ? entropy(sentWordLens) : 0;
    const startRepetition = firstWords.length ? 1 - new Set(firstWords).size / nSent : 0;
    const uniqueTrigramRatio = trigrams.length ? new Set(trigrams).size / trigrams.length : 0;
    const longWordRatio = words.length ? words.filter(function (w) { return w.length >= 7; }).length / nWords : 0;
    const shortWordRatio = words.length ? words.filter(function (w) { return w.length <= 3; }).length / nWords : 0;
    const commaCount = text.split(",").length - 1;
    const periodCount = text.split(".").length - 1;
    const commaToPeriod = commaCount / Math.max(1, periodCount);
    const parenthesisPerSentence = ((text.split("(").length - 1) + (text.split(")").length - 1)) / nSent;
    const headingLines = lines.filter(function (line) { return /^\s*(?:#{1,6}\s|\*\*.+\*\*)/.test(line); }).length;
    const markdownHeadingRatio = headingLines / Math.max(1, lines.length);
    const hedging = countMarkers(text, L.hedging.en.concat(L.hedging.ru)) / nWords * 100;
    const fillers = countMarkers(text, L.fillers.en.concat(L.fillers.ru)) / nWords * 100;
    let typo = 0;
    typo += (text.match(/([\p{L}])\1{2,}/giu) || []).length;
    typo += (text.match(/\b(?:dont|cant|wont|im|ive|youre|theyre|isnt|didnt|doesnt|couldnt|wouldnt|shouldnt)\b/gi) || []).length;
    typo += (text.match(/(?<![\p{L}\p{N}_])i(?![\p{L}\p{N}_])/gu) || []).length;
    typo += (text.match(/[,.;!?]\p{L}/gu) || []).length;
    const repeatedPunctRuns = (text.match(/[!?]{2,}/gu) || []).length;
    typo += repeatedPunctRuns;
    const typoPer100 = Math.min(20, typo / nWords * 100);
    const lowercaseStart = sentences.filter(function (s) {
      const ch = s.trim().charAt(0);
      return ch && ch === ch.toLowerCase() && ch !== ch.toUpperCase();
    }).length / nSent;
    const noTerminal = sentences.filter(function (s) { return !/[.!?…]$/.test(s.trim()); }).length / nSent;
    const repeatedPunct = repeatedPunctRuns / Math.max(1, nPunct);
    let totalSyllables = 0;
    for (let i = 0; i < words.length; i++) totalSyllables += syllablesInWord(words[i]);
    const avgSyllables = totalSyllables / nWords;
    const readability = words.length
      ? 206.835 - 1.015 * (words.length / nSent) - 84.6 * (totalSyllables / nWords)
      : 0;
    const contentRepetition = contentWords.length ? maxContentCount / contentWords.length : 0;
    const paragraphCountLog = Math.log1p(paragraphs.length);
    const listItemCountLog = Math.log1p(listLines);

    return [
      Math.log1p(nChars),
      Math.log1p(words.length),
      Math.log1p(sentences.length),
      avgSentLen,
      stdSentLen,
      cvSentLen,
      words.length ? words.reduce(function (a, w) { return a + w.length; }, 0) / nWords : 0,
      counts.size / nWords,
      hapax / nWords,
      (text.split(",").length - 1) / nSent,
      (text.split(";").length - 1) / nSent,
      (text.split(":").length - 1) / nSent,
      (text.split("-").length - 1 + text.split("–").length - 1 + text.split("—").length - 1) / nSent,
      (text.split("?").length - 1) / nSent,
      (text.split("!").length - 1) / nSent,
      (text.split("...").length - 1) / nSent,
      nLetters ? nUpper / nLetters : 0,
      nDigits / nChars,
      emoji.length / nChars * 100,
      hashtags.length / nWords * 100,
      mentions.length / nWords * 100,
      urls.length / nWords * 100,
      (text.split("\n").length - 1) / nChars,
      listLines / Math.max(1, lines.length),
      firstPerson / nWords * 100,
      secondPerson / nWords * 100,
      contractions.length / nWords * 100,
      signals.aiCount / nWords * 100,
      signals.humanCount / nWords * 100,
      maxCount / nWords,
      stopwordCount / nWords,
      para.reduce(function (a, p) { return a + p.length; }, 0) / para.length,
      entropy(chars),
      entropy(lowerWords),
      nPunct / nChars,
      capitalized / nWords,
      allCaps / nWords,
      questionSentences / nSent,
      exclamationSentences / nSent,
      bigrams.length ? new Set(bigrams).size / bigrams.length : 0,
      firstWords.length ? new Set(firstWords).size / nSent : 0,
      adjacentSim,
      sentLenEntropy,
      startRepetition,
      uniqueTrigramRatio,
      longWordRatio,
      shortWordRatio,
      commaToPeriod,
      parenthesisPerSentence,
      markdownHeadingRatio,
      hedging,
      fillers,
      typoPer100,
      lowercaseStart,
      noTerminal,
      repeatedPunct,
      avgSyllables,
      readability,
      contentRepetition,
      paragraphCountLog,
      listItemCountLog
    ];
  };
})();
