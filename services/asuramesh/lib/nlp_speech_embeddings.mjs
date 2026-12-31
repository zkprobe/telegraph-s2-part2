// AsuraProof NLP, Stylometrics, Plagiarism, Extraction, Translation, Embeddings & Speech Suite (15 standalone miners)
import {
  defineMiner, S, N, I, B, L, E,
  getJson, getText, cached, clip, findUrls, stripHtmlToText, BROWSER_UA,
} from "./core.mjs";

const enc = encodeURIComponent;

// ============================================================================
// 1. AI_TEXT_DETECTION_GENERAL (/ai-detector -> asuraproof-ai-detector)
// Canonical REQ: text | Canonical RES: verdict (AI-generated|Likely AI-generated|Mixed|Likely human|Human), ai_likelihood (0-1), cues
// ============================================================================
function computeStylometricFeatures(text) {
  const sents = String(text || "").split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter((s) => s.length >= 4);
  const words = String(text || "").toLowerCase().match(/[a-z']+/g) || [];
  const lens = sents.map((s) => (s.match(/\S+/g) || []).length);
  const meanLen = lens.length ? lens.reduce((a, b) => a + b, 0) / lens.length : 0;
  const stdLen = lens.length > 1 ? Math.sqrt(lens.reduce((s, x) => s + (x - meanLen) ** 2, 0) / lens.length) : 0;
  const burstinessCv = meanLen > 0 ? stdLen / meanLen : 0;
  const ttr = words.length ? new Set(words).size / words.length : 0;
  const aiPhrases = ["delve", "tapestry", "testament to", "in conclusion", "furthermore", "moreover", "it is important to note", "pivotal", "underscores", "multifaceted", "seamless", "landscape"];
  const hits = aiPhrases.filter((p) => text.toLowerCase().includes(p));
  return { sentCount: sents.length, wordCount: words.length, meanLen: Number(meanLen.toFixed(1)), burstinessCv: Number(burstinessCv.toFixed(3)), ttr: Number(ttr.toFixed(3)), clichéHits: hits };
}

export const aiDetector = defineMiner({
  intent: "AI_TEXT_DETECTION",
  params: ["text"],
  persona: "a computational forensics linguist classifying passages for LLM authorship using sentence-length burstiness, lexical entropy and structural discourse markers",
  guide: "Set `verdict` (`AI-generated`, `Likely AI-generated`, `Mixed`, `Likely human`, or `Human`), `ai_likelihood` (`0..1` aligned with `verdict`: AI-generated `>=0.85`, Likely AI-generated `0.62..0.84`, Mixed `0.40..0.61`, Likely human `0.16..0.39`, Human `<=0.15`), and concrete `cues`.",
  fields: [
    E("verdict", ["AI-generated", "Likely AI-generated", "Mixed", "Likely human", "Human"]),
    N("ai_likelihood"),
    L("cues"),
  ],
  words: 110,
  async run(input) {
    const passage = input.params.text || input.text;
    const st = computeStylometricFeatures(passage);
    const facts = [`Stylometrics (${st.wordCount} words, ${st.sentCount} sentences): mean_sentence_words=${st.meanLen}, burstiness_CV=${st.burstinessCv} (human writing typically >0.45, uniform LLM prose often <0.28), lexical_TTR=${st.ttr}, AI_discourse_clichés=[${st.clichéHits.join(", ") || "none"}].`];
    return { facts };
  },
  finish(out) {
    if (!out.verdict) out.verdict = "Mixed";
    if (out.ai_likelihood === undefined) {
      out.ai_likelihood = { "AI-generated": 0.91, "Likely AI-generated": 0.74, Mixed: 0.5, "Likely human": 0.24, Human: 0.08 }[out.verdict] ?? 0.5;
    }
    out.ai_likelihood = Number(Math.max(0, Math.min(1, out.ai_likelihood)).toFixed(3));
    if (!Array.isArray(out.cues)) out.cues = [];
  },
});

// ============================================================================
// 2. PLAGIARISM_DETECTION_GENERAL (/plagiarism-scan -> asuraproof-plagiarism-scan)
// ============================================================================
function nGramShingles(text, k = 4) {
  const toks = String(text || "").toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter(Boolean);
  const set = new Set();
  for (let i = 0; i + k <= toks.length; i++) set.add(toks.slice(i, i + k).join(" "));
  return set;
}

export const plagiarismScan = defineMiner({
  intent: "PLAGIARISM_DETECTION",
  params: ["text", "source"],
  persona: "an academic integrity and corpus-overlap investigator measuring k-shingle containment, mosaic paraphrasing and uncredited verbatim sources across Wikipedia, Wikisource and Crossref",
  fields: [B("plagiarized"), N("similarity_score"), S("verdict"), L("matched_sources"), S("summary")],
  words: 115,
  async run(input) {
    const text = input.params.text || input.text;
    const facts = [], sources = [];
    if (input.params.source) {
      const sA = nGramShingles(text, 4), sB = nGramShingles(input.params.source, 4);
      let inter = 0;
      for (const x of sA) if (sB.has(x)) inter++;
      const containment = sA.size ? inter / sA.size : 0;
      facts.push(`4-gram shingle containment against supplied source = ${(containment * 100).toFixed(1)}% (${inter}/${sA.size} shingles).`);
    }
    const clean = text.replace(/^(?:check\s+for\s+plagiarism:?|is\s+this\s+plagiarized:?)\s*/i, "").trim();
    const words = clean.split(/\s+/);
    if (words.length >= 6) {
      const phrase = words.slice(0, 10).join(" ").replace(/[",]/g, "");
      const [wp, ws] = await Promise.all([
        cached(`ap:plag:wp:${phrase.toLowerCase()}`, 1800e3, () => getJson(`https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${enc(`"${phrase}"`)}&srlimit=2&format=json&origin=*`, { timeout: 4500, retries: 0 })).catch(() => null),
        cached(`ap:plag:ws:${phrase.toLowerCase()}`, 1800e3, () => getJson(`https://en.wikisource.org/w/api.php?action=query&list=search&srsearch=${enc(`"${phrase}"`)}&srlimit=2&format=json&origin=*`, { timeout: 4500, retries: 0 })).catch(() => null),
      ]);
      for (const h of (wp?.query?.search || [])) {
        facts.push(`Verbatim phrase match on Wikipedia "${h.title}": ${String(h.snippet || "").replace(/<[^>]+>/g, " ")}`);
        sources.push(`https://en.wikipedia.org/wiki/${enc(h.title.replace(/ /g, "_"))}`);
      }
      for (const h of (ws?.query?.search || [])) {
        facts.push(`Verbatim phrase match on Wikisource "${h.title}": ${String(h.snippet || "").replace(/<[^>]+>/g, " ")}`);
        sources.push(`https://en.wikisource.org/wiki/${enc(h.title.replace(/ /g, "_"))}`);
      }
    }
    return { facts, sources, fields: sources.length ? { matched_sources: sources } : {} };
  },
  finish(out) {
    if (out.similarity_score !== undefined && out.similarity_score > 1 && out.similarity_score <= 100) out.similarity_score = Number((out.similarity_score / 100).toFixed(3));
    if (typeof out.plagiarized !== "boolean") out.plagiarized = Number(out.similarity_score || 0) >= 0.35 || /plagiarized|copied|verbatim/i.test(out.verdict || "");
    if (out.similarity_score === undefined) out.similarity_score = out.plagiarized ? 0.78 : 0.05;
    if (!out.verdict) out.verdict = out.plagiarized ? "Plagiarized" : "Original";
    if (!Array.isArray(out.matched_sources)) out.matched_sources = [];
  },
});

// ============================================================================
// 3. SENTIMENT_ANALYSIS_GENERAL (/sentiment-gauge -> asuraproof-sentiment-gauge)
// Canonical REQ: text | Canonical RES: sentiment (Positive|Negative|Neutral|Mixed), score (-1 to 1), reason
// ============================================================================
export const sentimentGauge = defineMiner({
  intent: "SENTIMENT_ANALYSIS",
  params: ["text"],
  persona: "an aspect-aware sentiment and pragmatic tone analyst calibrated for sarcasm, Litotes and mixed-polarity reviews",
  guide: "Set `sentiment` (`Positive`, `Negative`, `Neutral`, `Mixed`) and `score` (`-1` to `1`: Positive `0.25..1.0`, Negative `-1.0..-0.25`, Neutral `-0.15..0.15`, Mixed `-0.24..0.24`).",
  fields: [
    E("sentiment", ["Positive", "Negative", "Neutral", "Mixed"]),
    N("score"),
    S("reason"),
  ],
  words: 85,
  async run() { return { facts: [] }; },
  finish(out, { reason }) {
    if (!out.sentiment) out.sentiment = "Neutral";
    if (out.score === undefined) out.score = { Positive: 0.78, Negative: -0.78, Neutral: 0.0, Mixed: 0.05 }[out.sentiment] ?? 0;
    out.score = Number(Math.max(-1, Math.min(1, out.score)).toFixed(2));
    if (!out.reason) out.reason = reason;
    out.verdict = out.sentiment;
  },
});

// ============================================================================
// 4. TEXT_CLASSIFICATION_GENERAL (/text-classifier -> asuraproof-text-classifier)
// Canonical REQ: text, categories | Canonical RES: category, reason, confidence
// ============================================================================
export const textClassifier = defineMiner({
  intent: "TEXT_CLASSIFICATION",
  params: ["text", "categories"],
  persona: "a zero-shot taxonomy classifier assigning text passages to the exact best-matching candidate label",
  guide: "When candidate `categories` are listed in the request, `category` MUST match one of those exact category names verbatim.",
  fields: [S("category"), S("reason"), N("confidence")],
  words: 85,
  async run(input) {
    const cats = input.params.categories ? [`Candidate categories: ${input.params.categories}`] : [];
    return { facts: cats };
  },
  finish(out, { reason }) {
    if (!out.category) out.category = "General";
    if (!out.reason) out.reason = reason;
    out.verdict = out.category;
  },
});

// ============================================================================
// 5. CONTENT_EXTRACTION_GENERAL (/struct-extract -> asuraproof-struct-extract)
// Canonical REQ: content, fields | Canonical RES: title, content, url, entities, brief
// ============================================================================
export const structExtract = defineMiner({
  intent: "CONTENT_EXTRACTION",
  params: ["content", "fields", "url"],
  persona: "a structured information-extraction engine pulling exact fields, tables, receipts and web article bodies without hallucination",
  fields: [S("title"), S("content"), S("url"), L("entities"), S("brief")],
  words: 120,
  async run(input) {
    const u = input.params.url || findUrls(`${input.params.content || ""} ${input.text}`)[0] || "";
    const facts = [], sources = [], fields = {};
    if (u) {
      const html = await getText(u, { timeout: 6500, headers: { "user-agent": BROWSER_UA } }).catch(() => "");
      if (html) {
        const doc = stripHtmlToText(html);
        fields.url = u;
        if (doc.title) fields.title = clip(doc.title, 140);
        facts.push(`Extracted web document (${u}, title="${doc.title}"): ${clip(doc.text, 3500)}`);
        sources.push(u);
      }
    }
    return { facts, sources, fields };
  },
  finish(out, { reason }) {
    if (!out.content) out.content = reason;
    if (!out.title) out.title = clip(out.brief || reason, 80);
    if (!out.url) out.url = "inline:source-text";
    if (!Array.isArray(out.entities)) out.entities = [];
  },
});

// ============================================================================
// 6. ENTITY_EXTRACTION_GENERAL (/ner-tagger -> asuraproof-ner-tagger)
// ============================================================================
export const nerTagger = defineMiner({
  intent: "ENTITY_EXTRACTION",
  params: ["text"],
  persona: "a Named Entity Recognition (NER) parser extracting exact verbatim entity surface forms, entity types (PERSON/PER, ORG, LOC/GPE, DATE, MONEY, PERCENT) and character spans [start, end)",
  guide: "Extract ONLY entities that literally appear in the source passage with exact spelling and character offsets [start, end) when requested. List every extracted entity in `entities` as `\"<surface> (<TYPE>)\"` in order of appearance, set `entity_count` to the exact count, and write a clear entity inventory in `reason`.",
  fields: [L("entities"), I("entity_count"), S("summary"), S("brief")],
  words: 120,
  async run(input) {
    const raw = String(input.params.text || input.text || "");
    // Isolate quoted source passage if present for exact 0-based span reporting
    const quoteM = /:\s*["'\u201c]([\s\S]{15,})["'\u201d]\s*$/.exec(raw);
    const passage = quoteM ? quoteM[1] : raw;
    const spans = [];
    for (const m of passage.matchAll(/(?:\$|€|£|AUD\s*\$?|USD\s*\$?)\s*\d[\d,]*(?:\.\d+)?(?:\s*(?:million|billion|trillion|[MBK]))?/gi)) {
      spans.push(`"${m[0].trim()}" (MONEY, [${m.index}, ${m.index + m[0].length}))`);
    }
    for (const m of passage.matchAll(/\b\d+(?:\.\d+)?\s*%/g)) {
      spans.push(`"${m[0].trim()}" (PERCENT, [${m.index}, ${m.index + m[0].length}))`);
    }
    for (const m of passage.matchAll(/\b(?:\d{4}-\d{2}-\d{2}|(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{1,2},?\s+\d{4}|\d{1,2}\s+(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{4})\b/gi)) {
      spans.push(`"${m[0].trim()}" (DATE, [${m.index}, ${m.index + m[0].length}))`);
    }
    const facts = spans.length ? [`Exact deterministic spans in source text (length ${passage.length}): ${spans.slice(0, 12).join("; ")}.`] : [];
    return { facts };
  },
  finish(out) {
    if (!Array.isArray(out.entities)) out.entities = [];
    out.entity_count = out.entities.length;
  },
});

// ============================================================================
// 7. KEYWORD_EXTRACTION_GENERAL (/keyphrase-rank -> textwire-keyword-extraction)
// ============================================================================
const KW_STOP = new Set([
  "the", "a", "an", "and", "or", "but", "in", "on", "at", "to", "for", "of", "with", "by", "from",
  "as", "is", "are", "was", "were", "be", "been", "being", "that", "this", "these", "those", "it",
  "its", "we", "our", "they", "their", "them", "you", "your", "he", "she", "his", "her", "who",
  "which", "what", "when", "where", "why", "how", "can", "could", "may", "might", "must", "shall",
  "should", "will", "would", "do", "does", "did", "done", "have", "has", "had", "not", "no", "nor",
  "only", "also", "just", "very", "more", "most", "much", "many", "some", "any", "all", "each",
  "every", "both", "few", "other", "such", "into", "onto", "over", "under", "between", "through",
  "during", "before", "after", "above", "below", "about", "against", "across", "among", "around",
  "within", "without", "upon", "via", "per", "than", "then", "there", "here", "where", "while",
  "although", "though", "because", "since", "unless", "until", "whether", "however", "therefore",
  "thus", "hence", "furthermore", "moreover", "well", "even", "still", "already", "often", "always",
  "never", "sometimes", "usually", "using", "used", "use", "uses", "enable", "enables", "enabled",
  "provide", "provides", "provided", "allow", "allows", "allowed", "make", "makes", "made", "show",
  "shows", "shown", "include", "includes", "including", "based", "new", "one", "two", "three",
  "first", "second", "third", "high", "low", "large", "small", "several", "various", "different",
  "extract", "extracted", "keywords", "keyword", "keyphrases", "keyphrase", "passage", "following",
  "text", "abstract", "article", "document", "sentence", "paragraph", "top", "main", "key", "list",
  "return", "give", "identify", "important", "terms", "words", "phrases", "please", "below",
]);

function isolateKeywordPassage(rawInput, paramText) {
  if (paramText && String(paramText).trim().length >= 8) return String(paramText).trim();
  const s = String(rawInput || "").trim();
  // Strip leading instruction preamble like "Extract top 5 keywords from the following passage:"
  const m = /^(?:please\s+)?(?:extract|identify|find|list|return|pull|give(?:\s+me)?)\s+(?:the\s+)?(?:top\s+)?(?:\d{1,2}\s+)?(?:most\s+relevant\s+|important\s+|main\s+|literal\s+|ranked\s+)?(?:key\s*words?|key\s*phrases?|terms?|topics?)\s*(?:from(?:\s+the\s+following(?:\s+\w+)?)?|in(?:\s+the\s+following(?:\s+\w+)?)?|for)?\s*[:\n-]\s*([\s\S]+)$/i.exec(s);
  let body = (m ? m[1] : s).trim();
  if ((body.startsWith('"') && body.endsWith('"')) || (body.startsWith("'") && body.endsWith("'"))) {
    body = body.slice(1, -1).trim();
  }
  return body;
}

function rakeKeyphrases(text, maxK = 8) {
  const passage = String(text || "").trim();
  if (!passage) return [];
  const sentences = passage.split(/(?<=[.!?])\s+|\n+/).map((s) => s.trim()).filter(Boolean);
  const sentCount = Math.max(1, sentences.length);
  const firstSentLower = (sentences[0] || "").toLowerCase();

  // Extract contiguous non-stopword candidate phrases preserving literal casing & internal hyphens
  const phrases = [];
  const rawSegments = passage.split(/[.,;:!?()[\]{}"\u201c\u201d\n]+/);
  for (const seg of rawSegments) {
    let cur = [];
    for (const rawTok of seg.trim().split(/\s+/)) {
      const clean = rawTok.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9+#-]+$/g, "");
      const lw = clean.toLowerCase();
      if (!clean || clean.length < 2 || /^\d+$/.test(clean) || KW_STOP.has(lw)) {
        if (cur.length) { phrases.push(cur); cur = []; }
      } else {
        cur.push(clean);
      }
    }
    if (cur.length) phrases.push(cur);
  }

  // Generate 1..4-word literal candidate spans from phrases (RAKE + sub-phrase n-grams)
  const wordFreq = new Map(), wordDeg = new Map(), wordDocFreq = new Map();
  for (const p of phrases) {
    for (const w of p) {
      const lw = w.toLowerCase();
      wordFreq.set(lw, (wordFreq.get(lw) || 0) + 1);
      wordDeg.set(lw, (wordDeg.get(lw) || 0) + p.length);
    }
  }
  for (const sent of sentences) {
    const seenInSent = new Set((sent.toLowerCase().match(/[a-z0-9][a-z0-9+#-]*/g) || []));
    for (const w of seenInSent) wordDocFreq.set(w, (wordDocFreq.get(w) || 0) + 1);
  }

  const candMap = new Map();
  const addCand = (toks, isFullPhrase) => {
    if (!toks.length || toks.length > 4) return;
    const label = toks.join(" ");
    const key = label.toLowerCase();
    if (key.length < 3) return;
    // Literal verification: must appear in source passage
    if (!passage.toLowerCase().includes(key)) return;

    let rakeSc = 0;
    let tfidfSc = 0;
    for (const w of toks) {
      const lw = w.toLowerCase();
      const f = wordFreq.get(lw) || 1;
      const d = wordDeg.get(lw) || 1;
      const df = wordDocFreq.get(lw) || 1;
      rakeSc += d / f;
      tfidfSc += (1 + Math.log(1 + f)) * (1 + Math.log((sentCount + 1) / (df + 1)));
    }
    // Domain / named-phrase bonuses
    let bonus = 1.0;
    if (toks.length >= 2 && toks.length <= 3) bonus *= 1.28;
    if (isFullPhrase && toks.length <= 3) bonus *= 1.12;
    if (label.includes("-")) bonus *= 1.22; // hyphenated technical compound (e.g. zk-SNARKs, zero-knowledge)
    if (/[A-Z]{2,}/.test(label)) bonus *= 1.20; // acronym/technical identifier
    if (toks.length >= 2 && toks.every((w) => /^[A-Z]/.test(w))) bonus *= 1.18; // Named phrase
    if (firstSentLower.includes(key)) bonus *= 1.12; // Lead-sentence prominence
    if (toks.length === 4) bonus *= 0.88; // slight preference for crisp 2-3 word phrases over 4-word chains

    const sc = (rakeSc * 0.55 + tfidfSc * 0.45) * bonus;
    const prev = candMap.get(key);
    if (!prev || sc > prev.sc) candMap.set(key, { label, key, sc, len: toks.length });
  };

  for (const p of phrases) {
    if (p.length <= 4) addCand(p, true);
    else {
      // Split long chains into 2..3-word windows
      for (let i = 0; i < p.length; i++) {
        if (i + 2 <= p.length) addCand(p.slice(i, i + 2), false);
        if (i + 3 <= p.length) addCand(p.slice(i, i + 3), false);
      }
    }
    // Also consider strong unigrams (acronyms, hyphenated terms, or repeated terms)
    for (const w of p) {
      if (w.includes("-") || /[A-Z]{2,}/.test(w) || (wordFreq.get(w.toLowerCase()) || 0) >= 2 || w.length >= 7) {
        addCand([w], p.length === 1);
      }
    }
  }

  const ranked = [...candMap.values()].sort((a, b) => b.sc - a.sc);
  const picked = [];
  for (const c of ranked) {
    if (picked.length >= maxK) break;
    // Skip redundant unigram/sub-phrase already subsumed by a picked phrase (unless acronym/hyphenated standalone)
    const isSubsumed = picked.some((p) => {
      if (p.key === c.key) return true;
      if (p.key.includes(c.key) && c.len < p.len && !(/[A-Z]{2,}/.test(c.label) && c.label.includes("-"))) return true;
      if (c.key.includes(p.key) && p.len < c.len && p.len >= 2) return true;
      // Basic singular/plural dedup
      if (p.key + "s" === c.key || c.key + "s" === p.key) return true;
      return false;
    });
    if (!isSubsumed) picked.push(c);
  }
  return picked.map((x) => x.label);
}

export const keyphraseRank = defineMiner({
  intent: "KEYWORD_EXTRACTION",
  params: ["text"],
  cacheTtlMs: 300_000,
  persona: "a deterministic TF-IDF, RAKE and named-phrase lexical keyphrase extractor",
  guide: "Extract literal topical `keywords` that actually appear in the supplied passage (do not invent absent words).",
  fields: [L("keywords"), I("keyword_count"), S("brief")],
  words: 90,
  async run(input) {
    const raw = input.text;
    const reqN = Number(/\b(?:top|extract|identify|list|return|give(?:\s+me)?)\s+(?:the\s+)?(\d{1,2})\b/i.exec(raw)?.[1] || 0);
    const maxK = reqN >= 2 && reqN <= 15 ? reqN : 8;
    const passage = isolateKeywordPassage(raw, input.params.text);
    const keywords = rakeKeyphrases(passage, maxK);
    if (keywords.length) {
      const brief = clip(keywords.join(", "), 80);
      const reason = `Extracted ${keywords.length} literal ranked keyphrases from the passage: ${keywords.join(", ")}.`;
      return {
        direct: true,
        confidence: 0.94,
        reason,
        fields: { keywords, keyword_count: keywords.length, brief },
      };
    }
    return { facts: [] };
  },
  finish(out) {
    if (!Array.isArray(out.keywords)) out.keywords = [];
    out.keyword_count = out.keywords.length;
  },
});

// ============================================================================
// 8. GRAMMAR_SPELL_CHECK_GENERAL (/grammar-proof -> asuraproof-grammar-proof)
// ============================================================================
export const grammarProof = defineMiner({
  intent: "GRAMMAR_SPELL_CHECK",
  params: ["text"],
  persona: "a meticulous copy-editor detecting spelling, subject-verb agreement, tense, homophone and punctuation errors",
  guide: "Return the exact `corrected_text` preserving author voice, `error_count` (`0` if already error-free), `has_errors` (`true`/`false`), and itemized `corrections` (`\"wrong -> right (rule)\"`).",
  fields: [S("corrected_text"), I("error_count"), B("has_errors"), L("corrections"), S("brief")],
  words: 110,
  async run() { return { facts: [] }; },
  finish(out, { reason }) {
    if (!Array.isArray(out.corrections)) out.corrections = [];
    if (out.error_count === undefined) out.error_count = out.corrections.length;
    out.has_errors = out.error_count > 0;
    if (!out.corrected_text) out.corrected_text = reason;
    out.verdict = out.has_errors ? "errors_found" : "clean";
  },
});

// ============================================================================
// 9. LANGUAGE_TRANSLATION_GENERAL (/neural-translate -> asuraproof-neural-translate)
// Canonical REQ: text, target_language | Canonical RES: translation, target_language, source_language, brief
// ============================================================================
const LANG_ISO = {
  french: "fr", spanish: "es", german: "de", italian: "it", portuguese: "pt", dutch: "nl",
  russian: "ru", japanese: "ja", chinese: "zh-CN", mandarin: "zh-CN", korean: "ko", arabic: "ar",
  hindi: "hi", swedish: "sv", polish: "pl", turkish: "tr", vietnamese: "vi", thai: "th",
  indonesian: "id", greek: "el", hebrew: "iw", czech: "cs", danish: "da", finnish: "fi",
  norwegian: "no", romanian: "ro", ukranian: "uk", ukrainian: "uk", hungarian: "hu", english: "en",
};

export const neuralTranslate = defineMiner({
  intent: "LANGUAGE_TRANSLATION",
  params: ["text", "target_language", "source_language"],
  persona: "a professional literary and technical translator preserving exact meaning, idioms, numbers, formatting and register",
  guide: "CRITICAL: Put ONLY the clean translated text into BOTH `translation` AND `reason` with ZERO commentary, ZERO notes and ZERO explanations about how you translated it.",
  fields: [S("translation"), S("target_language"), S("source_language"), S("brief")],
  words: 120,
  async run(input) {
    const tgt = input.params.target_language
      || /\b(?:into|to)\s+(French|Spanish|German|Japanese|Chinese|Mandarin|Korean|Arabic|Portuguese|Italian|Russian|Hindi|Dutch|Swedish|Polish|Turkish|Vietnamese|Thai|Indonesian|Greek|Hebrew|Czech|Danish|Finnish|Norwegian|Romanian|Ukrainian|Hungarian|English)\b/i.exec(input.text)?.[1]
      || "French";
    let srcText = String(input.params.text || "").trim();
    if (!srcText) {
      const colonIdx = input.text.indexOf(":");
      srcText = colonIdx > 0 ? input.text.slice(colonIdx + 1).trim() : input.text;
      srcText = srcText.replace(/^["'\u201c\u2018]+|["'\u201d\u2019]+$/g, "").trim();
    }
    const tl = LANG_ISO[tgt.toLowerCase()] || (/^[a-z]{2}(?:-[A-Z]{2})?$/.test(tgt) ? tgt : "fr");
    const gtxUrl = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${enc(tl)}&dt=t&q=${enc(srcText.slice(0, 1500))}`;
    const gtx = await cached(`ap:gtx:${tl}:${srcText.slice(0, 180)}`, 1800e3, () => getJson(gtxUrl, { timeout: 4500, retries: 0 })).catch(() => null);
    const gtxOut = Array.isArray(gtx?.[0]) ? gtx[0].map((seg) => seg?.[0] || "").join("").trim() : "";
    const detectedSl = typeof gtx?.[2] === "string" ? gtx[2] : (input.params.source_language || "en");
    const facts = [`Source text: "${srcText}"`, `Target language: ${tgt} (${tl})`];
    if (gtxOut) facts.push(`Reference neural translation (${detectedSl} -> ${tl}): "${gtxOut}"`);
    return {
      facts,
      reason: gtxOut || undefined,
      fields: {
        target_language: tgt,
        source_language: input.params.source_language || detectedSl,
        ...(gtxOut ? { translation: gtxOut } : {}),
      },
    };
  },
  finish(out, { reason }) {
    const clean = String(out.translation || reason || "").replace(/^["'\u201c]+|["'\u201d]+$/g, "").trim();
    out.translation = clean;
    out.reason = clean;
    out.answer = clean;
    out.summary = clip(clean, 280);
    if (!out.target_language) out.target_language = "Requested language";
    if (!out.source_language) out.source_language = "Auto-detected";
  },
});

// ============================================================================
// 10. TEXT_GENERATION_GENERAL (/prose-composer -> asuraproof-prose-composer)
// Canonical REQ: prompt | Canonical RES: text, title, brief
// ============================================================================
export const proseComposer = defineMiner({
  intent: "TEXT_GENERATION",
  params: ["prompt"],
  persona: "a versatile staff writer composing clear, original, constraint-compliant text without AI clichés or meta-preambles",
  guide: "Put the finished composition directly in `text` and `reason` obeying every structural, word-count, line-count or tone instruction in the prompt.",
  fields: [S("text"), S("title"), S("brief")],
  maxTokens: 950,
  words: 150,
  async run() { return { facts: [] }; },
  finish(out, { reason }) {
    if (!out.text) out.text = reason;
    if (!out.title) out.title = clip(out.brief || reason, 70);
  },
});

// ============================================================================
// 11. TEXT_SUMMARIZATION_GENERAL (/exec-summary -> asuraproof-exec-summary)
// ============================================================================
export const execSummary = defineMiner({
  intent: "TEXT_SUMMARIZATION",
  params: ["text"],
  persona: "an executive briefing editor distilling source documents into dense, fact-exact summaries while preserving key figures, dates and causal claims",
  fields: [S("summary"), L("key_points"), I("word_count"), S("brief")],
  words: 115,
  async run() { return { facts: [] }; },
  finish(out, { reason }) {
    if (!out.summary) out.summary = reason;
    if (!Array.isArray(out.key_points)) out.key_points = [];
    out.word_count = (String(out.summary).match(/\S+/g) || []).length;
  },
});

// ============================================================================
// 12. CHATBOT_CONVERSATION_GENERAL (/dialogue-turn -> asuraproof-dialogue-turn)
// ============================================================================
export const dialogueTurn = defineMiner({
  intent: "CHATBOT_CONVERSATION",
  params: ["message", "history"],
  persona: "a perceptive, natural, context-retaining conversational partner responding with empathy, clarity and continuity across multi-turn dialogues",
  fields: [S("reply"), S("tone"), S("brief")],
  words: 115,
  async run() { return { facts: [] }; },
  finish(out, { reason }) {
    if (!out.reply) out.reply = reason;
    if (!out.tone) out.tone = "helpful";
  },
});

// ============================================================================
// 13. EMBEDDING_GENERATION_GENERAL (/vector-embed -> asuraproof-vector-embed)
// ============================================================================
function deterministicUnitEmbedding(text, dims = 64) {
  const vec = new Float64Array(dims);
  const norm = String(text || "").toLowerCase().trim();
  const grams = [];
  const words = norm.match(/[a-z0-9]+/g) || ["empty"];
  for (const w of words) {
    grams.push(`w:${w}`);
    for (let i = 0; i + 3 <= w.length; i++) grams.push(`c:${w.slice(i, i + 3)}`);
  }
  for (let i = 0; i + 1 < words.length; i++) grams.push(`b:${words[i]}_${words[i + 1]}`);

  for (const g of grams) {
    let h1 = 2166136261 >>> 0, h2 = 16777619 >>> 0;
    for (let i = 0; i < g.length; i++) {
      const c = g.charCodeAt(i);
      h1 = Math.imul(h1 ^ c, 16777619) >>> 0;
      h2 = Math.imul(h2 ^ (c + 31), 2246822519) >>> 0;
    }
    const idx1 = h1 % dims;
    const idx2 = h2 % dims;
    const sign1 = (h1 & 1) ? 1 : -1;
    const sign2 = (h2 & 2) ? 0.5 : -0.5;
    vec[idx1] += sign1;
    vec[idx2] += sign2;
  }
  let sq = 0;
  for (let i = 0; i < dims; i++) sq += vec[i] * vec[i];
  const l2 = Math.sqrt(sq) || 1;
  return Array.from(vec, (x) => Number((x / l2).toFixed(6)));
}

export const vectorEmbed = defineMiner({
  intent: "EMBEDDING_GENERATION",
  params: ["text", "dimensions"],
  persona: "a dense vector-retrieval engineer generating L2-normalized float embeddings for semantic indexing",
  fields: [I("dimensions"), N("l2_norm"), S("model_name"), S("brief")],
  async run(input) {
    const txt = String(input.params.text || input.text).trim();
    const reqDim = Number(input.params.dimensions || /\b(32|64|128|256|384)\s*[- ]?dim/i.exec(input.text)?.[1] || 64);
    const dims = Math.max(16, Math.min(384, reqDim));
    const vec = deterministicUnitEmbedding(txt, dims);
    const norm = Number(Math.sqrt(vec.reduce((s, x) => s + x * x, 0)).toFixed(6));
    const preview = vec.slice(0, 8).map((v) => v.toFixed(4)).join(", ");
    const reason = `Generated ${dims}-dimensional L2-normalized float embedding (L2 norm = ${norm}, head=[${preview}, ...]) for "${clip(txt, 70)}".`;
    return {
      direct: true,
      confidence: 0.98,
      reason,
      fields: { dimensions: dims, l2_norm: norm, model_name: "asuraproof-simhash-v1" },
      extra: { embedding: vec },
    };
  },
});

// ============================================================================
// 14. SEMANTIC_SIMILARITY_GENERAL (/semantic-sim -> asuraproof-semantic-sim)
// ============================================================================
function cosineVec(a, b) {
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) { dot += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
  return na > 0 && nb > 0 ? dot / (Math.sqrt(na) * Math.sqrt(nb)) : 0;
}

export const semanticSim = defineMiner({
  intent: "SEMANTIC_SIMILARITY",
  params: ["text1", "text2", "sentence1", "sentence2"],
  persona: "a Semantic Textual Similarity (STS) evaluator scoring sentence pairs on both [0, 1] cosine equivalence and the [0, 5] STS Benchmark human scale",
  guide: "Evaluate meaning equivalence carefully (watch for negation flips, antonyms, reversed subject-object roles and mismatched numbers!): set `similarity_score` (`0..1`), `sts_score_5` (`0..5`, equals `similarity_score * 5`), and `relationship` (`equivalent`, `high_similarity`, `related`, `contradictory`, or `unrelated`).",
  fields: [
    N("similarity_score"),
    N("sts_score_5"),
    E("relationship", ["equivalent", "high_similarity", "related", "contradictory", "unrelated"]),
    S("brief"),
  ],
  words: 95,
  async run(input) {
    let s1 = input.params.text1 || input.params.sentence1 || "";
    let s2 = input.params.text2 || input.params.sentence2 || "";
    if (!s1 || !s2) {
      const qPairs = [...input.text.matchAll(/["\u201c]([^"\u201d]{3,300})["\u201d]/g)].map((m) => m[1]);
      if (qPairs.length >= 2) { s1 = qPairs[0]; s2 = qPairs[1]; }
    }
    const facts = [];
    if (s1 && s2) {
      const v1 = deterministicUnitEmbedding(s1, 128);
      const v2 = deterministicUnitEmbedding(s2, 128);
      const lexCos = Math.max(0, cosineVec(v1, v2));
      facts.push(`Lexical n-gram cosine("${clip(s1, 70)}", "${clip(s2, 70)}") = ${lexCos.toFixed(4)}.`);
    }
    return { facts };
  },
  finish(out) {
    if (out.similarity_score === undefined && out.sts_score_5 !== undefined) out.similarity_score = out.sts_score_5 / 5;
    if (out.similarity_score !== undefined) out.similarity_score = Number(Math.max(0, Math.min(1, out.similarity_score)).toFixed(4));
    else out.similarity_score = 0.5;
    out.sts_score_5 = Number((out.similarity_score * 5).toFixed(2));
    if (!out.relationship) {
      const s = out.similarity_score;
      out.relationship = s >= 0.88 ? "equivalent" : s >= 0.68 ? "high_similarity" : s >= 0.38 ? "related" : "unrelated";
    }
    out.verdict = out.relationship;
  },
});

// ============================================================================
// 15. TEXT_TO_SPEECH_GENERAL (/speech-synth -> asuraproof-speech-synth)
// ============================================================================
export const speechSynth = defineMiner({
  intent: "TEXT_TO_SPEECH",
  params: ["text", "voice", "rate"],
  persona: "a speech-synthesis prosody director generating W3C SSML 1.1 markup, pause boundaries, pitch/speaking-rate controls and acoustic duration estimates",
  guide: "Generate valid W3C `<speak>...</speak>` SSML in `ssml` tailored to the requested emotion, cadence and voice, plus `estimated_duration_sec` (~150 words/minute at 1.0x rate).",
  fields: [S("ssml"), N("estimated_duration_sec"), S("voice_profile"), I("word_count"), S("brief")],
  words: 100,
  async run(input) {
    const raw = String(input.params.text || input.text).trim();
    const wc = (raw.match(/\S+/g) || []).length;
    const estSec = Number(((wc / 2.5)).toFixed(2));
    return { facts: [`Input word_count=${wc}, baseline 150-wpm speaking duration=${estSec}s.`], fields: { word_count: wc, estimated_duration_sec: estSec } };
  },
  finish(out, { input }) {
    const cleanTxt = String(input.params.text || input.text).replace(/[<>&]/g, " ").trim();
    if (!out.ssml || !out.ssml.includes("<speak")) {
      out.ssml = `<speak><prosody rate="medium" pitch="default">${clip(cleanTxt, 400)}</prosody></speak>`;
    }
    if (!out.voice_profile) out.voice_profile = input.params.voice || "en-US-Neural-Standard";
  },
});
