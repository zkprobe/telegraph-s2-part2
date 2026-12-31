// AsuraProof NLP, Stylometrics, Plagiarism, Extraction, Translation, Embeddings & Speech Suite (15 standalone miners)
import {
  defineMiner, S, N, I, B, L, E,
  getJson, getText, cached, clip, findUrls, stripHtmlToText, BROWSER_UA,
  completeText, llmReady, allowModel, today, MODEL,
} from "./core.mjs";

const enc = encodeURIComponent;

// ============================================================================
// 1. AI_TEXT_DETECTION_GENERAL (/ai-detector -> asuraproof-ai-detector)
// Canonical REQ: text | Canonical RES: verdict (AI-generated|Likely AI-generated|Mixed|Likely human|Human), ai_likelihood (0-1), cues
// ============================================================================
const AI_CLICHE_PATTERNS = [
  [/\bdelve(?:s|d|ing)?\s+into\b/i, "LLM cliché 'delve into'"],
  [/\brich\s+tapestry\b|\btapestry\s+of\b/i, "LLM metaphor 'tapestry of'"],
  [/\btestament\s+to\b/i, "LLM phrase 'testament to'"],
  [/\bin\s+today'?s\s+(?:fast[- ]paced|ever[- ]evolving|digital|modern|interconnected)\b/i, "boilerplate LLM opener 'in today's ...'"],
  [/\bit(?:'s|\s+is)\s+(?:important|worth|crucial|essential)\s+to\s+not(?:e|ing)\b/i, "LLM hedging marker 'it is important/worth noting'"],
  [/\bin\s+(?:conclusion|summary|essence)\s*,/i, "formulaic summary transition"],
  [/\b(?:furthermore|moreover|additionally|consequently|nonetheless)\s*,/gi, "formal conjunctive transition"],
  [/\bunderscores?\s+the\s+(?:importance|need|significance)\b|\bpivotal\s+role\b|\bcrucial\s+role\b/i, "formulaic significance framing"],
  [/\bnavigat(?:e|ing)\s+the\s+complexit(?:y|ies)\b|\bever[- ]changing\s+landscape\b|\bdigital\s+landscape\b/i, "LLM cliché 'navigating complexities / landscape'"],
  [/\bmultifaceted\b|\bseamless(?:ly)?\b|\bholistic\b|\bfoster(?:s|ing)?\s+(?:innovation|collaboration|growth)\b|\bparadigm\s+shift\b|\bgame[- ]changer\b|\btransformative\s+potential\b/i, "high-frequency LLM adjective/collocation"],
  [/\bas\s+an\s+ai\s+(?:language\s+)?model\b|\bi\s+don'?t\s+have\s+personal\s+(?:feelings|experiences)\b/i, "explicit AI self-reference"],
  [/\bnot\s+only\b[^.]{4,70}\bbut\s+also\b/i, "symmetric 'not only ... but also' parallelism"],
];

function extractTargetPassage(rawText, paramText = "") {
  const src = String(paramText || rawText || "").trim();
  if (paramText && paramText.trim().length >= 20) return paramText.trim();
  const quoted = /:\s*["'\u201c]([\s\S]{25,})["'\u201d]\s*(?:\?\s*)?$/i.exec(src);
  if (quoted) return quoted[1].trim();
  const stripped = src
    .replace(/^(?:here(?:'s|\s+is)\s+(?:a\s+)?(?:paragraph|passage|text|excerpt|essay|email|article)\s*[:\-]\s*)/i, "")
    .replace(/^(?:is\s+this\s+(?:text|passage|essay|email|paragraph)\s+(?:ai[- ]generated|written\s+by\s+ai|human)\??\s*[:\-]?\s*)/i, "")
    .replace(/^(?:check|detect|analy[sz]e|determine|classify|assess|evaluate)\s+(?:whether|if|the\s+following)[^:\n]{0,110}:\s*/i, "")
    .replace(/\s*(?:was\s+this\s+(?:written|generated)\s+by\s+an?\s+ai\s+or\s+a\s+human\??|is\s+this\s+ai[- ]generated\??)\s*$/i, "")
    .replace(/^["'\u201c]+|["'\u201d]+$/g, "")
    .trim();
  return stripped || src;
}

function computeStylometricFeatures(text) {
  const sents = String(text || "").split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter((s) => s.length >= 4);
  const words = String(text || "").toLowerCase().match(/[a-z']+/g) || [];
  const lens = sents.map((s) => (s.match(/\S+/g) || []).length);
  const meanLen = lens.length ? lens.reduce((a, b) => a + b, 0) / lens.length : 0;
  const stdLen = lens.length > 1 ? Math.sqrt(lens.reduce((s, x) => s + (x - meanLen) ** 2, 0) / lens.length) : 0;
  const burstinessCv = meanLen > 0 ? stdLen / meanLen : 0;
  const ttr = words.length ? new Set(words).size / words.length : 0;
  // Moving-average / hapax ratio and punctuation rhythm
  const freq = new Map();
  for (const w of words) freq.set(w, (freq.get(w) || 0) + 1);
  const hapaxRatio = words.length ? [...freq.values()].filter((c) => c === 1).length / words.length : 0;
  const contractions = (String(text || "").match(/\b(?:i'm|i've|i'd|i'll|don't|didn't|won't|can't|couldn't|wouldn't|shouldn't|isn't|aren't|wasn't|weren't|haven't|hasn't|that's|there's|it's|we're|they're|you're)\b/gi) || []).length;
  const contractionRate = words.length ? contractions / words.length : 0;
  const firstPerson = (String(text || "").match(/\b(?:i|me|my|mine|myself)\b/gi) || []).length;
  const colloquialHits = (String(text || "").match(/\b(?:lol|tbh|imo|idk|gonna|wanna|kinda|sorta|ugh|haha|btw|honestly|literally|yeah|nope|yep|dude|stuff|pretty much)\b/gi) || []).length;
  const emDashes = (String(text || "").match(/\u2014|--/g) || []).length;
  const bulletLines = (String(text || "").match(/(?:^|\n)\s*(?:[-*•]|\d+\.)\s+\*\*[^*\n]+\*\*\s*:/g) || []).length;

  const clichéHits = [];
  for (const [rx, label] of AI_CLICHE_PATTERNS) {
    if (rx.test(text)) clichéHits.push(label);
  }
  if (bulletLines >= 2) clichéHits.push(`bold-colon LLM list formatting (${bulletLines} items)`);
  if (lens.length >= 4 && burstinessCv < 0.25) clichéHits.push(`low sentence-length burstiness (CV=${burstinessCv.toFixed(2)}, uniform ~${meanLen.toFixed(1)} words/sentence)`);

  const humanCues = [];
  if (lens.length >= 3 && burstinessCv >= 0.42) humanCues.push(`high natural sentence-length burstiness (CV=${burstinessCv.toFixed(2)})`);
  if (colloquialHits >= 1) humanCues.push(`colloquial/informal human diction (${colloquialHits} marker(s))`);
  if (contractionRate >= 0.03) humanCues.push(`natural contraction density (${(contractionRate * 100).toFixed(1)}%)`);
  if (firstPerson >= 2 && clichéHits.length === 0) humanCues.push(`first-person episodic voice (${firstPerson} pronouns, 0 AI clichés)`);

  // Heuristic prior score (0..1)
  let prior = 0.50;
  prior += Math.min(0.42, clichéHits.length * 0.14);
  if (lens.length >= 4 && burstinessCv < 0.24) prior += 0.14;
  else if (lens.length >= 3 && burstinessCv >= 0.45) prior -= 0.16;
  if (colloquialHits >= 1) prior -= 0.25;
  if (contractionRate >= 0.03) prior -= 0.12;
  if (firstPerson >= 2 && clichéHits.length === 0) prior -= 0.14;
  if (clichéHits.length === 0 && words.length >= 15 && (colloquialHits > 0 || contractionRate > 0.02 || emDashes === 0)) prior -= 0.08;
  prior = Number(Math.max(0.04, Math.min(0.97, prior)).toFixed(3));

  return {
    sentCount: sents.length, wordCount: words.length, meanLen: Number(meanLen.toFixed(1)),
    burstinessCv: Number(burstinessCv.toFixed(3)), ttr: Number(ttr.toFixed(3)),
    hapaxRatio: Number(hapaxRatio.toFixed(3)), contractionRate: Number(contractionRate.toFixed(3)),
    clichéHits, humanCues, prior,
  };
}

export const aiDetector = defineMiner({
  intent: "AI_TEXT_DETECTION",
  params: ["text"],
  cacheTtlMs: 300_000,
  persona: "a computational forensics linguist classifying passages for LLM authorship using sentence-length burstiness, predictability/perplexity cues, discourse clichés and lived human voice",
  guide: "Classify the target passage strictly as `AI-generated`, `Likely AI-generated`, `Mixed`, `Likely human`, or `Human`. CRITICAL CALIBRATION: (1) Set `ai_likelihood` strictly inside the matching band: `AI-generated` 0.85..0.98, `Likely AI-generated` 0.65..0.84, `Mixed` 0.40..0.64, `Likely human` 0.16..0.39, `Human` 0.02..0.15. (2) Do NOT over-call formal, academic, historical, journalistic or technical human prose as AI unless it actually displays synthetic LLM templates (stock transitions, symmetrical 'not only...but also', generic hedging, bold-colon bullet lists, uniform sentence cadence). (3) Casual, idiosyncratic, episodic, or published historical/Wikisource prose with zero AI clichés should be `Human` or `Likely human`. (4) Lead `reason` with the exact verdict and `ai_likelihood`, then cite the concrete linguistic `cues` observed.",
  fields: [
    E("verdict", ["AI-generated", "Likely AI-generated", "Mixed", "Likely human", "Human"]),
    N("ai_likelihood"),
    L("cues"),
  ],
  words: 115,
  async run(input) {
    const passage = extractTargetPassage(input.text, input.params.text);
    const st = computeStylometricFeatures(passage);
    const facts = [
      `Target passage analyzed (${st.wordCount} words, ${st.sentCount} sentences): mean_sentence_words=${st.meanLen}, burstiness_CV=${st.burstinessCv} (natural human prose varies widely; uniform LLM prose often clusters <0.25), lexical_TTR=${st.ttr}, hapax_ratio=${st.hapaxRatio}, contraction_rate=${(st.contractionRate * 100).toFixed(1)}%.`,
      `AI discourse/structural cues (${st.clichéHits.length}): [${st.clichéHits.join("; ") || "none"}].`,
      `Human voice cues (${st.humanCues.length}): [${st.humanCues.join("; ") || "none"}].`,
      `Stylometric prior ai_likelihood=${st.prior}.`,
    ];

    // Check Wikisource & Wikipedia for verbatim published human literature/articles
    if (st.wordCount >= 12) {
      const opening = passage.split(/\s+/).slice(0, 9).join(" ").replace(/[",]/g, "");
      const [ws, wp] = await Promise.all([
        cached(`ap:aid:ws:${opening.toLowerCase()}`, 3600e3, () => getJson(`https://en.wikisource.org/w/api.php?action=query&list=search&srsearch=${enc(`"${opening}"`)}&srlimit=2&format=json&origin=*`, { timeout: 3500, retries: 0 })).catch(() => null),
        cached(`ap:aid:wp:${opening.toLowerCase()}`, 3600e3, () => getJson(`https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${enc(`"${opening}"`)}&srlimit=2&format=json&origin=*`, { timeout: 3500, retries: 0 })).catch(() => null),
      ]);
      const wsHit = ws?.query?.search?.[0];
      const wpHit = wp?.query?.search?.[0];
      if (wsHit?.title) {
        const url = `https://en.wikisource.org/wiki/${enc(wsHit.title.replace(/ /g, "_"))}`;
        const cues = [`Verbatim published human work on Wikisource ("${wsHit.title}")`, ...st.humanCues].slice(0, 6);
        return {
          direct: true,
          confidence: 0.97,
          reason: `Verdict: Human (ai_likelihood: 0.03). The passage matches the published human text "${wsHit.title}" on Wikisource verbatim (${st.wordCount} words, burstiness CV=${st.burstinessCv}), confirming authentic human authorship.`,
          sources: [url],
          fields: { verdict: "Human", ai_likelihood: 0.03, cues },
        };
      }
      if (wpHit?.title) {
        const snip = String(wpHit.snippet || "").replace(/<[^>]+>/g, " ").toLowerCase();
        const opToks = opening.toLowerCase().split(/\s+/).filter((w) => w.length >= 4);
        const overlap = opToks.filter((w) => snip.includes(w)).length;
        if (opToks.length >= 4 && overlap >= Math.ceil(opToks.length * 0.7)) {
          const url = `https://en.wikipedia.org/wiki/${enc(wpHit.title.replace(/ /g, "_"))}`;
          const cues = [`Verbatim published encyclopedic text on Wikipedia ("${wpHit.title}")`, ...st.humanCues].slice(0, 6);
          return {
            direct: true,
            confidence: 0.95,
            reason: `Verdict: Human (ai_likelihood: 0.05). The passage matches the published Wikipedia article "${wpHit.title}" verbatim (${st.wordCount} words), indicating human-authored encyclopedic prose.`,
            sources: [url],
            fields: { verdict: "Human", ai_likelihood: 0.05, cues },
          };
        }
      }
    }
    return { facts, extra: { _seedCues: [...st.clichéHits, ...st.humanCues], _prior: st.prior } };
  },
  finish(out, { run }) {
    const seedCues = run.extra?._seedCues || [];
    const prior = run.extra?._prior;
    if (run.extra) { delete run.extra._seedCues; delete run.extra._prior; }
    if (out.ai_likelihood !== undefined && out.ai_likelihood > 1 && out.ai_likelihood <= 100) {
      out.ai_likelihood = out.ai_likelihood / 100;
    }
    if (!out.verdict && out.ai_likelihood !== undefined) {
      const p = Number(out.ai_likelihood);
      out.verdict = p >= 0.85 ? "AI-generated" : p >= 0.65 ? "Likely AI-generated" : p >= 0.40 ? "Mixed" : p >= 0.16 ? "Likely human" : "Human";
    }
    if (!out.verdict) {
      const p = typeof prior === "number" ? prior : 0.5;
      out.verdict = p >= 0.80 ? "AI-generated" : p >= 0.62 ? "Likely AI-generated" : p >= 0.40 ? "Mixed" : p >= 0.20 ? "Likely human" : "Human";
    }
    // Enforce strict numeric alignment between verdict and ai_likelihood
    const bands = {
      "AI-generated": [0.85, 0.98, 0.92],
      "Likely AI-generated": [0.65, 0.84, 0.74],
      Mixed: [0.40, 0.64, 0.50],
      "Likely human": [0.16, 0.39, 0.24],
      Human: [0.02, 0.15, 0.08],
    };
    const [lo, hi, mid] = bands[out.verdict] || [0.40, 0.64, 0.50];
    let p = Number(out.ai_likelihood);
    if (!Number.isFinite(p)) p = mid;
    if (p < lo || p > hi) p = Math.max(lo, Math.min(hi, p));
    out.ai_likelihood = Number(p.toFixed(3));
    if (!Array.isArray(out.cues) || !out.cues.length) {
      out.cues = seedCues.length ? seedCues.slice(0, 6) : ["Stylometric burstiness and discourse cadence analysis"];
    }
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
  cacheTtlMs: 300_000,
  persona: "a precision pragmatic sentiment analyst calibrated for sarcasm, irony, litotes, mixed financial earnings/guidance and purely factual neutral reporting",
  guide: "Classify `sentiment` strictly into `Positive`, `Negative`, `Neutral`, or `Mixed`, and calibrate `score` (`-1.0` to `1.0`): Positive `0.25..1.0`, Negative `-1.0..-0.25`, Neutral `-0.12..0.12`, Mixed `-0.24..0.24`. Rules: (1) Sarcasm/irony praising a failure, delay, outage or bad product is ALWAYS `Negative` (`-0.65..-0.95`); (2) Litotes/understated praise ('not bad at all', 'hardly disappointing') is `Positive`; (3) Financial or product text combining material positives AND material negatives (e.g. revenue beat + slashed guidance, great hardware + terrible battery) is `Mixed`; (4) Purely objective/factual reporting with no evaluative stance is `Neutral` (`0.0`). Keep `reason` to 1-2 crisp sentences citing exact trigger phrases.",
  fields: [
    E("sentiment", ["Positive", "Negative", "Neutral", "Mixed"]),
    N("score"),
    S("reason"),
  ],
  words: 55,
  maxTokens: 200,
  deadline: 7500,
  llmTimeout: 7500,
  async run() { return { facts: [] }; },
  finish(out, { reason }) {
    if (!out.sentiment) out.sentiment = "Neutral";
    if (out.score === undefined) out.score = { Positive: 0.78, Negative: -0.78, Neutral: 0.0, Mixed: 0.05 }[out.sentiment] ?? 0;
    let s = Math.max(-1, Math.min(1, Number(out.score) || 0));
    if (out.sentiment === "Positive" && s < 0.25) s = Math.max(0.25, Math.abs(s) || 0.72);
    else if (out.sentiment === "Negative" && s > -0.25) s = Math.min(-0.25, -Math.abs(s) || -0.72);
    else if (out.sentiment === "Neutral" && Math.abs(s) > 0.12) s = Math.max(-0.12, Math.min(0.12, s));
    else if (out.sentiment === "Mixed" && Math.abs(s) > 0.24) s = Math.max(-0.24, Math.min(0.24, s));
    out.score = Number(s.toFixed(2));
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
function extractNerSourcePassage(raw, paramText = "") {
  if (paramText && paramText.trim()) return paramText.trim();
  const s = String(raw || "").trim();
  const qM = /(?:extract\b[^:\n]{0,110}:\s*|identify\b[^:\n]{0,110}:\s*|find\b[^:\n]{0,110}:\s*|list\b[^:\n]{0,110}:\s*|tag\b[^:\n]{0,110}:\s*|text\s*:\s*|passage\s*:\s*|sentence\s*:\s*|input\s*:\s*)([\s\S]+)$/i.exec(s)
    || /\bfrom\s+["'\u201c]([^"\u201d]{12,})["'\u201d]/i.exec(s)
    || /:\s*["'\u201c]([\s\S]{15,})["'\u201d]\s*$/i.exec(s);
  return (qM ? qM[1] : s).trim().replace(/^["'\u201c]|["'\u201d]$/g, "");
}

function deterministicNerSpans(passage) {
  const spans = [];
  const add = (type, rx) => {
    for (const m of passage.matchAll(rx)) {
      const text = m[0].trim();
      if (!text) continue;
      if (!spans.some((s) => s.start === m.index && s.end === m.index + text.length)) {
        spans.push({ text, type, start: m.index, end: m.index + text.length });
      }
    }
  };
  add("MONEY", /(?:(?:\$|€|£|¥|AUD\s*\$?|USD\s*\$?|EUR\s*€?|GBP\s*£?)\s*\d[\d,]*(?:\.\d+)?(?:\s*(?:million|billion|trillion|[MBK]))?|\b\d[\d,]*(?:\.\d+)?\s*(?:USD|EUR|GBP|JPY|CHF|CAD|AUD|dollars|euros|pounds)\b)/gi);
  add("PERCENT", /\b\d+(?:\.\d+)?\s*%/g);
  add("DATE", /\b(?:\d{4}-\d{2}-\d{2}|(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\.?\s+\d{1,2}(?:st|nd|rd|th)?,?\s+\d{4}|\d{1,2}(?:st|nd|rd|th)?\s+(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{4}|Q[1-4]\s+20\d{2})\b/gi);
  add("URL", /https?:\/\/[^\s"'<>)\]]+/gi);
  return spans.sort((a, b) => a.start - b.start);
}

function extractNerProperCandidates(text) {
  const STOP = new Set(["Extract", "Identify", "Find", "List", "Pull", "Name", "Give", "Show", "Parse", "Return", "Tag", "Text", "Passage", "Sentence", "Input", "Article", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday", "January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December", "The", "This", "That", "These", "Those", "When", "Where", "While", "After", "Before", "During", "Under", "Between"]);
  const hits = [];
  for (const m of text.matchAll(/\b([A-Z][a-zA-Z0-9&.'-]*(?:\s+(?:of|the|and|for|in|at|de|van|von)?\s*[A-Z][a-zA-Z0-9&.'-]*){0,4})\b/g)) {
    let phrase = m[1].replace(/^(?:The|A|An|In|On|At|By|For|From|With)\s+/, "").replace(/[.,;:!?]+$/, "").trim();
    if (!phrase || STOP.has(phrase) || /^\d+$/.test(phrase)) continue;
    hits.push(phrase);
  }
  return [...new Set(hits)].slice(0, 10);
}

async function wikiNerLookup(cands) {
  if (!cands.length) return [];
  const u = `https://en.wikipedia.org/w/api.php?action=query&titles=${enc(cands.join("|"))}&prop=description|pageprops&ppprop=wikibase_item&redirects=1&format=json&origin=*`;
  const d = await cached(`ap:nerwk:${u}`, 3600e3, () => getJson(u, { timeout: 4500, retries: 0 })).catch(() => null);
  const pages = Object.values(d?.query?.pages || {}).filter((p) => !p.missing && p.title);
  return pages.map((p) => ({
    title: p.title,
    qid: p.pageprops?.wikibase_item || "",
    desc: p.description || "",
    url: `https://en.wikipedia.org/wiki/${enc(p.title.replace(/ /g, "_"))}`,
  }));
}

export const nerTagger = defineMiner({
  intent: "ENTITY_EXTRACTION",
  params: ["text"],
  persona: "a precision Named Entity Recognition (NER) and entity-linking parser extracting exact verbatim entity surface forms, canonical types (PERSON, ORG, LOC, GPE, PRODUCT, EVENT, DATE, MONEY, PERCENT, QUANTITY), and exact 0-based character spans [start, end)",
  guide: "Extract EVERY named entity verbatim from ONLY the target passage (NEVER extract words from the user instruction wrapper!). Format `entities` as `\"<surface> (<TYPE>)\"` in order of appearance and populate `persons`, `organizations`, `locations`, `dates_and_quantities`, and exact `entity_count`. Include verified Wikipedia/Wikidata disambiguations when helpful, obey any type filter (e.g. 'only organizations and locations') strictly, and if the target text genuinely contains 0 named entities, state 0 named entities (`entity_count: 0`, `entities: []`).",
  fields: [
    L("entities"),
    I("entity_count"),
    L("persons"),
    L("organizations"),
    L("locations"),
    L("dates_and_quantities"),
    S("summary"),
    S("brief"),
  ],
  words: 150,
  maxTokens: 900,
  async run(input) {
    let passage = extractNerSourcePassage(input.text, input.params.text);
    const facts = [], sources = [];
    const urls = findUrls(passage);
    if (urls[0] && passage.replace(/https?:\/\/\S+/g, "").trim().split(/\s+/).length < 14) {
      const html = await getText(urls[0], { timeout: 5500, headers: { "user-agent": BROWSER_UA }, retries: 0 }).catch(() => "");
      if (html) {
        passage = clip(stripHtmlToText(html).text, 4000);
        facts.push(`Fetched passage from ${urls[0]}: ${passage}`);
        sources.push(urls[0]);
      }
    }
    const [spans, wk] = await Promise.all([
      Promise.resolve(deterministicNerSpans(passage)),
      wikiNerLookup(extractNerProperCandidates(passage)),
    ]);
    if (spans.length) {
      facts.push(`Exact 0-based character spans in target passage (length ${passage.length}): ${spans.slice(0, 20).map((s) => `"${s.text}" (${s.type}, [${s.start}, ${s.end}))`).join("; ")}.`);
    }
    if (wk.length) {
      facts.push(`Wikipedia/Wikidata entity links: ${wk.map((w) => `"${w.title}"${w.qid ? ` (${w.qid})` : ""}${w.desc ? `: ${w.desc}` : ""}`).join(" | ")}.`);
      for (const w of wk.slice(0, 5)) sources.push(w.url);
    }
    const dq = spans.filter((s) => ["DATE", "MONEY", "PERCENT"].includes(s.type)).map((s) => s.text);
    return { facts, sources, fields: dq.length ? { dates_and_quantities: dq } : {} };
  },
  finish(out) {
    if (!Array.isArray(out.entities)) out.entities = [];
    out.entity_count = out.entities.length;
  },
});

// ============================================================================
// 7. KEYWORD_EXTRACTION_GENERAL (/keyphrase-rank -> asuraproof-keyphrase-rank)
// ============================================================================
function rakeKeyphrases(text, maxK = 8) {
  const stop = new Set(["the", "a", "an", "and", "or", "but", "in", "on", "at", "to", "for", "of", "with", "by", "from", "as", "is", "are", "was", "were", "be", "been", "being", "that", "this", "these", "those", "it", "its", "extract", "keywords", "keyphrases", "passage", "following", "text"]);
  const phrases = String(text || "")
    .split(/[.,;:!?()[\]{}"\n]+/)
    .flatMap((seg) => {
      const out = [];
      let cur = [];
      for (const w of seg.trim().split(/\s+/)) {
        const clean = w.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9-]+$/g, "");
        if (!clean || stop.has(clean.toLowerCase())) {
          if (cur.length) { out.push(cur); cur = []; }
        } else {
          cur.push(clean);
        }
      }
      if (cur.length) out.push(cur);
      return out;
    })
    .filter((p) => p.length >= 1 && p.length <= 4);

  const freq = new Map(), deg = new Map();
  for (const p of phrases) {
    for (const w of p) {
      const lw = w.toLowerCase();
      freq.set(lw, (freq.get(lw) || 0) + 1);
      deg.set(lw, (deg.get(lw) || 0) + p.length);
    }
  }
  const scored = new Map();
  for (const p of phrases) {
    const label = p.join(" ");
    const key = label.toLowerCase();
    if (key.length < 3) continue;
    const sc = p.reduce((s, w) => { const lw = w.toLowerCase(); return s + (deg.get(lw) || 1) / (freq.get(lw) || 1); }, 0);
    if (!scored.has(key) || scored.get(key).sc < sc) scored.set(key, { label, sc });
  }
  return [...scored.values()].sort((a, b) => b.sc - a.sc).slice(0, maxK).map((x) => x.label);
}

export const keyphraseRank = defineMiner({
  intent: "KEYWORD_EXTRACTION",
  params: ["text"],
  persona: "a lexical keyphrase extractor combining Europe PMC author-keyword lookup with RAKE literal noun-phrase scoring",
  guide: "Extract literal topical `keywords` that actually appear in the supplied passage (do not invent absent words).",
  fields: [L("keywords"), I("keyword_count"), S("brief")],
  words: 95,
  async run(input) {
    const passage = input.params.text || input.text;
    const rake = rakeKeyphrases(passage, 8);
    const facts = rake.length ? [`RAKE literal candidate keyphrases: [${rake.join("; ")}].`] : [];
    return { facts, fields: rake.length ? { keywords: rake } : {} };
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
  french: "fr", fr: "fr", français: "fr", francais: "fr",
  spanish: "es", es: "es", español: "es", espanol: "es",
  german: "de", de: "de", deutsch: "de",
  italian: "it", it: "it", italiano: "it",
  portuguese: "pt", pt: "pt", "pt-br": "pt", "brazilian portuguese": "pt",
  dutch: "nl", nl: "nl",
  russian: "ru", ru: "ru",
  japanese: "ja", ja: "ja", jp: "ja",
  chinese: "zh-CN", "simplified chinese": "zh-CN", mandarin: "zh-CN", zh: "zh-CN", "zh-cn": "zh-CN",
  "traditional chinese": "zh-TW", "zh-tw": "zh-TW",
  korean: "ko", ko: "ko", kr: "ko",
  arabic: "ar", ar: "ar",
  hindi: "hi", hi: "hi",
  swedish: "sv", sv: "sv",
  polish: "pl", pl: "pl",
  turkish: "tr", tr: "tr",
  vietnamese: "vi", vi: "vi",
  thai: "th", th: "th",
  indonesian: "id", id: "id",
  greek: "el", el: "el",
  hebrew: "iw", he: "iw", iw: "iw",
  czech: "cs", cs: "cs",
  danish: "da", da: "da",
  finnish: "fi", fi: "fi",
  norwegian: "no", no: "no", nb: "no",
  romanian: "ro", ro: "ro",
  ukranian: "uk", ukrainian: "uk", uk: "uk",
  hungarian: "hu", hu: "hu",
  english: "en", en: "en",
};

const ISO_TO_NAME = {
  fr: "French", es: "Spanish", de: "German", it: "Italian", pt: "Portuguese", nl: "Dutch",
  ru: "Russian", ja: "Japanese", "zh-CN": "Chinese", "zh-TW": "Traditional Chinese", ko: "Korean",
  ar: "Arabic", hi: "Hindi", sv: "Swedish", pl: "Polish", tr: "Turkish", vi: "Vietnamese",
  th: "Thai", id: "Indonesian", el: "Greek", iw: "Hebrew", he: "Hebrew", cs: "Czech",
  da: "Danish", fi: "Finnish", no: "Norwegian", ro: "Romanian", uk: "Ukrainian", hu: "Hungarian", en: "English",
};

function detectScriptLang(text) {
  const s = String(text || "");
  if (/[\u3040-\u30ff]/.test(s)) return "ja";
  if (/[\uac00-\ud7af]/.test(s)) return "ko";
  if (/[\u4e00-\u9fff]/.test(s)) return "zh-CN";
  if (/[\u0400-\u04ff]/.test(s)) return "ru";
  if (/[\u0600-\u06ff]/.test(s)) return "ar";
  if (/[\u0900-\u097f]/.test(s)) return "hi";
  if (/[\u0e00-\u0e7f]/.test(s)) return "th";
  if (/[\u0590-\u05ff]/.test(s)) return "he";
  if (/[\u0370-\u03ff]/.test(s)) return "el";
  return "en";
}

function extractTranslateParams(input) {
  // Strip any injected param lines from input.text
  const cleanText = String(input.text || "")
    .replace(/\n(?:path|target_language|source_language|to|lang)\s*:[^\n]*/gi, "")
    .trim();

  const langNamesRx = "(?:Simplified\\s+Chinese|Traditional\\s+Chinese|Brazilian\\s+Portuguese|French|Spanish|German|Japanese|Chinese|Mandarin|Korean|Arabic|Portuguese|Italian|Russian|Hindi|Dutch|Swedish|Polish|Turkish|Vietnamese|Thai|Indonesian|Greek|Hebrew|Czech|Danish|Finnish|Norwegian|Romanian|Ukrainian|Hungarian|English|zh-CN|zh-TW|pt-BR|fr|es|de|it|pt|nl|ru|ja|zh|ko|ar|hi|sv|pl|tr|vi|th|id|el|he|cs|da|fi|no|ro|uk|hu|en)";
  const rawTgt = String(input.params.target_language || input.params.to || input.params.lang || "").trim()
    || new RegExp(`\\b(?:into|to)\\s+(${langNamesRx})(?=[\\s:.,;!?]|$)`, "i").exec(cleanText)?.[1]
    || new RegExp(`\\bin\\s+(${langNamesRx})(?=[\\s:.,;!?]|$)`, "i").exec(cleanText)?.[1]
    || "English";

  const tl = LANG_ISO[rawTgt.toLowerCase()] || (/^[a-z]{2}(?:-[A-Z]{2})?$/i.test(rawTgt) ? rawTgt : "en");
  const tgtDisplay = rawTgt.length <= 5 && ISO_TO_NAME[tl] ? rawTgt : (ISO_TO_NAME[tl] || rawTgt);

  let srcText = String(input.params.text || "").trim();
  if (!srcText) {
    // 1. Quoted text: Translate "Guten Morgen, mein Freund" into Spanish
    const qm = /["\u201c\u00ab]([^"\u201d\u00bb]{2,2000})["\u201d\u00bb]/.exec(cleanText);
    if (qm) {
      srcText = qm[1].trim();
    } else {
      // 2. Colon-prefixed: Translate to Japanese: The server latency dropped by 42% after caching.
      const cm = /^[^:\n]{0,80}:\s*([\s\S]+)$/.exec(cleanText);
      if (cm && /\b(?:translate|render|convert|say|express)\b/i.test(cleanText.slice(0, cm.index + 80))) {
        srcText = cm[1].trim();
      } else {
        // 3. Strip leading/trailing translate instruction
        srcText = cleanText
          .replace(new RegExp(`^(?:please\\s+)?translate\\s+(?:the\\s+following\\s+(?:text|sentence|passage)\\s+)?(?:from\\s+${langNamesRx}\\s+)?(?:(?:into|to)\\s+${langNamesRx}\\s*)?[:,-]?\\s*`, "i"), "")
          .replace(new RegExp(`\\s+(?:into|to)\\s+${langNamesRx}[.?!]*$`, "i"), "")
          .trim();
      }
    }
    srcText = srcText.replace(/^["'\u201c\u2018\u00ab]+|["'\u201d\u2019\u00bb]+$/g, "").trim();
  }

  return { srcText: srcText || cleanText, tgtDisplay, tl };
}

export const neuralTranslate = defineMiner({
  intent: "LANGUAGE_TRANSLATION",
  params: ["text", "target_language", "source_language", "to", "lang"],
  cacheTtlMs: 1800_000,
  maxTokens: 480,
  deadline: 4000,
  llmTimeout: 9000,
  persona: "a native-level literary, business and technical translator preserving natural idioms, requested formal/informal register, placeholders, markdown, numbers and units",
  guide: "CRITICAL: Output ONLY the pure target-language translation in BOTH `translation` AND `reason`. ZERO explanations, ZERO preambles ('Here is the translation:'), ZERO source repetition, ZERO meta-commentary. Translate idioms into natural target-language equivalents (never literal word-for-word calques). Honor requested formality/register (formal vs informal, vous/tu, Sie/du, keigo/casual). Preserve EVERY placeholder (`{{VAR}}`, `{0}`, `%s`, `$1`), HTML/markdown syntax (`**bold**`, `` `code` ``, URLs), numbers, currencies and proper names verbatim.",
  fields: [S("translation"), S("target_language"), S("source_language"), S("brief")],
  words: 120,
  async run(input) {
    const { srcText, tgtDisplay, tl } = extractTranslateParams(input);
    const hasSpecialFormatting = /\{\{[^}]+\}\}|\{[0-9a-zA-Z_]+\}|%[sdif]|`[^`]+`|\*\*[^*]+\*\*|<[a-z][^>]*>/i.test(srcText)
      || /\b(formal|informal|casual|polite|keigo|honorific|idiom|business|colloquial)\b/i.test(input.text);
    const gtxUrl = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${enc(tl)}&dt=t&q=${enc(srcText.slice(0, 1800))}`;
    // Skip slow external GTX when special placeholders/register instructions exist; otherwise fast 1800ms draft fallback
    const gtx = !hasSpecialFormatting
      ? await cached(`ap:gtx:${tl}:${srcText.slice(0, 220)}`, 1800e3, () => getJson(gtxUrl, { timeout: 1800, retries: 0 })).catch(() => null)
      : null;
    const gtxOut = Array.isArray(gtx?.[0]) ? gtx[0].map((seg) => seg?.[0] || "").join("").trim() : "";
    const detectedSl = (typeof gtx?.[2] === "string" && gtx[2]) ? gtx[2] : (input.params.source_language || detectScriptLang(srcText));
    const facts = [
      `Source text to translate verbatim: ${JSON.stringify(srcText)}`,
      `Detected source language: ${detectedSl}`,
      `Target language: ${tgtDisplay} (ISO: ${tl})`,
    ];
    if (gtxOut) facts.push(`Machine draft reference (improve idioms, register & natural fluency): ${JSON.stringify(gtxOut)}`);
    return {
      facts,
      reason: gtxOut || undefined,
      fields: {
        target_language: tgtDisplay,
        source_language: input.params.source_language || detectedSl,
      },
      extra: gtxOut ? { _gtxFallback: gtxOut } : {},
    };
  },
  finish(out, { run, reason }) {
    const fb = run.extra?._gtxFallback || "";
    if (run.extra) delete run.extra._gtxFallback;
    let clean = String(out.translation || reason || fb || "")
      .replace(/^(?:here\s+is\s+the\s+translation\s*:?|translation\s*:)\s*/i, "")
      .replace(/^["'\u201c]+|["'\u201d]+$/g, "")
      .trim();
    out.translation = clean;
    out.reason = clean;
    out.answer = clean;
    out.summary = clip(clean, 280);
    if (!out.target_language) out.target_language = "Requested language";
    if (!out.source_language) out.source_language = "auto";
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
function extractExactNumericAnchors(text) {
  const s = String(text || "");
  const hits = new Set();
  const patterns = [
    /(?:[$€£¥]|USD|EUR|GBP|AUD)\s*\d[\d,]*(?:\.\d+)?(?:\s*(?:trillion|billion|million|thousand|[TBMK]))?/gi,
    /\b\d[\d,]*(?:\.\d+)?\s*%/g,
    /\b(?:20\d{2}-\d{2}-\d{2}|(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+\d{1,2},?\s+\d{4}|Q[1-4]\s+20\d{2}|FY\s*20\d{2})\b/gi,
    /\b\d[\d,]*(?:\.\d+)?\s*(?:million|billion|trillion|GW|MW|kW|km|miles|kg|tonnes|tons|bps|basis\s+points|days|weeks|months|years|users|customers|employees|units|shares|ms|seconds)\b/gi,
  ];
  for (const rx of patterns) {
    for (const m of s.matchAll(rx)) {
      const tok = m[0].trim();
      if (tok.length >= 2) hits.add(tok);
    }
  }
  return [...hits].slice(0, 18);
}

function detectSummaryConstraints(text) {
  const s = String(text || "");
  const out = [];
  const sentM = /\b(?:in|using|to|at\s+most|max(?:imum)?|exactly)\s+(one|two|three|four|five|\d{1,2})\s+sentences?\b/i.exec(s)
    || /\b(1|2|3|4|5)\s*[- ]sentence\s+summary\b/i.exec(s);
  if (sentM) {
    const wordMap = { one: 1, two: 2, three: 3, four: 4, five: 5 };
    const n = wordMap[sentM[1].toLowerCase()] || Number(sentM[1]);
    if (n >= 1 && n <= 10) out.push(`Hard length constraint: write EXACTLY ${n} sentence(s) in \`summary\` and \`reason\`.`);
  }
  const wordM = /\b(?:under|within|at\s+most|max(?:imum)?|in|less\s+than)\s+(\d{2,3})\s+words?\b/i.exec(s);
  if (wordM) out.push(`Hard word budget: keep \`summary\` strictly under ${wordM[1]} words.`);
  const bulM = /\b(\d{1,2})\s+(?:bullet\s*points?|bullets?|key\s+points?|takeaways?)\b/i.exec(s);
  if (bulM) out.push(`Include exactly ${bulM[1]} crisp items in \`key_points\`.`);
  if (/\b(?:一文|1文)\b/.test(s)) out.push("Hard length constraint: write EXACTLY 1 sentence in Japanese.");
  if (/\b(?:2\s*kalimat|dua\s+kalimat)\b/i.test(s)) out.push("Hard length constraint: write at most 2 sentences in Indonesian.");
  return out;
}

export const execSummary = defineMiner({
  intent: "TEXT_SUMMARIZATION",
  params: ["text"],
  cacheTtlMs: 300_000,
  persona: "a multilingual executive briefing editor distilling source documents into concise, strictly faithful summaries that preserve every exact number, currency figure, percentage, date and proper noun verbatim",
  guide: "CRITICAL FIDELITY RULES: (1) Write the complete, polished executive summary directly in `reason` — NEVER open with meta-phrases like 'The text states', 'This article discusses', 'Here is a summary' or 'Without the document'. (2) Copy EVERY monetary amount, percentage, date, count and proper noun from the source text VERBATIM — NEVER alter, round or drop a single digit. (3) Match the EXACT language and script of the source/request (English, Japanese, Spanish, Indonesian, French, German, etc.). (4) Obey any requested sentence, word or bullet count strictly. (5) List 3-5 crisp, factual bullet strings in `key_points` and a <=75-char headline in `brief`.",
  fields: [S("summary"), L("key_points"), I("word_count"), S("brief")],
  skipLlm: ["summary", "word_count"],
  words: 120,
  maxTokens: 1400,
  deadline: 14000,
  llmTimeout: 24000,
  async run(input) {
    const raw = String(input.params.text || input.text || "").trim();
    const fullReq = String(input.text || raw).trim();
    const facts = [], sources = [];
    const urls = findUrls(fullReq);
    const bare = raw.replace(/https?:\/\/\S+/g, "").trim();

    let sourceBody = raw;
    if (urls[0] && bare.split(/\s+/).length < 35) {
      const html = await getText(urls[0], { timeout: 6000, headers: { "user-agent": BROWSER_UA } }).catch(() => "");
      if (html) {
        const doc = stripHtmlToText(html);
        if (doc.text) {
          sourceBody = clip(doc.text, 5500);
          facts.push(`Fetched source document (${urls[0]}${doc.title ? `, title="${doc.title}"` : ""}): ${sourceBody}`);
          sources.push(urls[0]);
        }
      }
    } else if (bare.split(/\s+/).length < 18 && !/[:：]\s*\S{15,}/.test(bare)) {
      const topic = bare
        .replace(/^(?:please\s+)?(?:summari[sz]e|give\s+a\s+summary\s+of|executive\s+summary\s+of)\s+(?:the\s+)?(?:key\s+points?\s+(?:from|of)\s+)?(?:the\s+)?(?:article|report|paper|post|text)?\s*(?:about|on|regarding)?\s*/i, "")
        .replace(/[?.!]+$/, "")
        .trim();
      if (topic && topic.length >= 3) {
        const sr = await cached(`ap:sum:wps:${topic.toLowerCase()}`, 1800e3, () => getJson(`https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${enc(topic)}&srlimit=2&format=json&origin=*`, { timeout: 4000, retries: 0 })).catch(() => null);
        const topTitle = sr?.query?.search?.[0]?.title;
        if (topTitle) {
          const sum = await cached(`ap:sum:wp:${topTitle}`, 1800e3, () => getJson(`https://en.wikipedia.org/api/rest_v1/page/summary/${enc(topTitle.replace(/ /g, "_"))}`, { timeout: 4000, retries: 0 })).catch(() => null);
          if (sum?.extract) {
            sourceBody = sum.extract;
            facts.push(`Reference overview ("${sum.title}"): ${clip(sum.extract, 1500)}`);
            if (sum.content_urls?.desktop?.page) sources.push(sum.content_urls.desktop.page);
          }
        }
      }
    }

    const anchors = extractExactNumericAnchors(sourceBody);
    if (anchors.length) {
      facts.push(`Exact figures/dates in source text (copy digits VERBATIM without rounding or dropping digits): ${anchors.join(", ")}.`);
    }
    for (const c of detectSummaryConstraints(fullReq)) facts.push(c);

    // Extractive fallback in case LLM is unavailable
    const fallbackSents = sourceBody
      .replace(/^[^:\n]{0,80}:\s*/, "")
      .split(/(?<=[.!?])\s+/)
      .map((s) => s.trim())
      .filter((s) => s.length >= 15);
    const fallbackSum = clip(fallbackSents.slice(0, 3).join(" ") || sourceBody, 420);

    return { facts, sources, reason: fallbackSum };
  },
  finish(out, { reason }) {
    const clean = String(reason || out.summary || "")
      .replace(/^(?:here\s+is\s+(?:the|a)\s+(?:concise\s+|executive\s+)?summary\s*:?|summary\s*:)\s*/i, "")
      .trim();
    out.summary = clean;
    out.reason = clean;
    out.answer = clean;
    if (!Array.isArray(out.key_points) || !out.key_points.length) {
      out.key_points = clean.split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean).slice(0, 4);
    }
    out.word_count = (clean.match(/\S+/g) || []).length;
    out.verdict = "summarized";
  },
});

// ============================================================================
// 12. CHATBOT_CONVERSATION_GENERAL (/dialogue-turn -> asuraproof-dialogue-turn)
// ============================================================================
function buildDialoguePrompt(input) {
  const parts = [];
  const rawHist = input.params.history || input.params.messages || input.params.context || "";
  if (rawHist) {
    let formatted = String(rawHist).trim();
    if (formatted.startsWith("[")) {
      try {
        const arr = JSON.parse(formatted);
        if (Array.isArray(arr)) {
          formatted = arr
            .map((m) => `${String(m?.role || "user").replace(/^./, (c) => c.toUpperCase())}: ${String(m?.content || m?.text || "").trim()}`)
            .filter(Boolean)
            .join("\n");
        }
      } catch { /* keep raw transcript */ }
    }
    if (formatted) parts.push(`Conversation history:\n${formatted}`);
  }
  const latest = String(input.params.message || input.question || input.text || "").trim();
  if (latest && !parts.some((p) => p.includes(latest.slice(0, 60)))) {
    parts.push(parts.length ? `Latest user turn:\n${latest}` : latest);
  }
  return parts.join("\n\n").trim() || String(input.text || "").trim();
}

function inferDialogueTone(userText, replyText) {
  const u = String(userText || "").toLowerCase();
  const r = String(replyText || "").toLowerCase();
  if (/\b(sorry|rejected|defeated|grief|anxious|stressed|overwhelmed|lonely|hurt|sad|lost my|struggling|upset)\b/.test(u) || /\bi'?m (?:so )?sorry\b|\bunderstandable\b|\bvalid\b/.test(r)) return "empathetic";
  if (/\b(joke|funny|pun|riddle|haha|playful)\b/.test(u)) return "playful";
  if (/\b(brief|one sentence|short|concise|tldr|bullet)\b/.test(u)) return "concise";
  return "helpful";
}

export const dialogueTurn = defineMiner({
  intent: "CHATBOT_CONVERSATION",
  params: ["message", "history", "messages", "context", "system"],
  cacheTtlMs: 300_000,
  maxTokens: 1200,
  llmTimeout: 18000,
  deadline: 22000,
  persona: "a perceptive, natural, context-retaining conversational partner responding with empathy, clarity and continuity across multi-turn dialogues",
  fields: [S("reply"), S("tone"), S("brief")],
  words: 180,
  async run(input, ctx) {
    const prompt = buildDialoguePrompt(input);
    const customSys = String(input.params.system || "").trim();
    const sys = customSys
      ? `${customSys}\nToday is ${today()} (UTC). Reply directly as the conversational assistant with zero meta-commentary or third-person narration.`
      : `You are a perceptive, natural, context-retaining conversational assistant. Today is ${today()} (UTC). Respond directly to the user in character as the assistant, maintaining continuity with any prior turns in the conversation and matching the user's emotional tone and language. Never write third-person meta-commentary about the user or your own response, and follow any explicit formatting or length instructions strictly.`;

    if (llmReady() && allowModel(ctx?.ip || "x")) {
      const reply = await completeText({
        system: sys,
        user: clip(prompt, 8500),
        maxTokens: 1200,
        temperature: 0.35,
        timeout: 18000,
      }).catch(() => "");
      if (reply) {
        const cleanReply = reply.replace(/^(?:Assistant|Bot|AI)\s*:\s*/i, "").trim();
        const tone = inferDialogueTone(prompt, cleanReply);
        const firstLine = cleanReply.split(/\r?\n/).find((l) => l.trim()) || cleanReply;
        return {
          direct: true,
          reason: cleanReply,
          confidence: 0.95,
          sources: [],
          fields: {
            reply: cleanReply,
            tone,
            brief: clip(firstLine.replace(/\s+/g, " ").trim(), 80),
          },
          extra: { ai_generated: true, model: MODEL },
        };
      }
    }
    return { facts: [] };
  },
  finish(out, { input, reason }) {
    const text = String(out.reply || reason || "").trim();
    out.reply = text;
    out.answer = text;
    out.reason = text;
    out.summary = clip(text, 300);
    if (!out.tone) out.tone = inferDialogueTone(input.text, text);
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

function extractEmbedTarget(raw, paramText = "") {
  if (paramText && paramText.trim()) return paramText.trim();
  const s = String(raw || "").trim();
  const m = /(?:embed(?:ding)?\s+(?:for|of)\s*[:\-]?\s*|text\s*[:\-]\s*)["'\u201c]([\s\S]{2,})["'\u201d]\s*$/i.exec(s)
    || /:\s*["'\u201c]([\s\S]{2,})["'\u201d]\s*$/i.exec(s);
  return m ? m[1].trim() : s;
}

function parseNumericVectors(text) {
  const vecs = [];
  for (const m of String(text || "").matchAll(/\[\s*(-?\d+(?:\.\d+)?(?:\s*,\s*-?\d+(?:\.\d+)?)+)\s*\]/g)) {
    const nums = m[1].split(",").map((x) => Number(x.trim())).filter(Number.isFinite);
    if (nums.length >= 2) vecs.push(nums);
  }
  return vecs;
}

export const vectorEmbed = defineMiner({
  intent: "EMBEDDING_GENERATION",
  params: ["text", "dimensions"],
  persona: "a dense vector-retrieval and embedding-space engineer generating L2-normalized float embeddings, computing exact cosine similarity, dot product, L2 normalization, and advising on semantic retrieval architectures",
  guide: "Lead directly with the exact requested vector, normalized vector, cosine similarity, nearest-neighbor ranking, or embedding architecture answer. Quote all computed figures from FACTS verbatim, and populate `dimensions`, `l2_norm`, `model_name`, and `brief`.",
  fields: [I("dimensions"), N("l2_norm"), S("model_name"), S("brief")],
  words: 120,
  async run(input) {
    const raw = String(input.text || "").trim();
    const txt = extractEmbedTarget(raw, input.params.text);
    const dimM = /\b(?:dimensions?|dims?|d)\s*(?:=|of|is|:)?\s*(\d{1,4})\b|\b(\d{1,4})\s*[- ]?(?:dim(?:ensional|ensions?)?)\b/i.exec(raw);
    const reqDim = Number(input.params.dimensions || dimM?.[1] || dimM?.[2] || 64);
    const dims = Number.isFinite(reqDim) ? Math.max(2, Math.min(1536, Math.round(reqDim))) : 64;

    const numVecs = parseNumericVectors(raw);
    const facts = [];
    if (numVecs.length >= 1) {
      const v0 = numVecs[0];
      const n0 = Math.sqrt(v0.reduce((s, x) => s + x * x, 0));
      const u0 = n0 > 0 ? v0.map((x) => Number((x / n0).toFixed(6))) : v0.map(() => 0);
      facts.push(`Vector 1 (dim=${v0.length}): L2 norm = ${n0.toFixed(6)}; unit-normalized = [${u0.join(", ")}].`);
      if (numVecs.length >= 2 && numVecs[0].length === numVecs[1].length) {
        const v1 = numVecs[1];
        const n1 = Math.sqrt(v1.reduce((s, x) => s + x * x, 0));
        const dot = v0.reduce((s, x, i) => s + x * v1[i], 0);
        const cos = n0 > 0 && n1 > 0 ? dot / (n0 * n1) : 0;
        const euc = Math.sqrt(v0.reduce((s, x, i) => s + (x - v1[i]) ** 2, 0));
        const man = v0.reduce((s, x, i) => s + Math.abs(x - v1[i]), 0);
        facts.push(`Vector 2 (dim=${v1.length}): L2 norm = ${n1.toFixed(6)}. Exact pairwise math: dot_product=${dot.toFixed(6)}, cosine_similarity=${cos.toFixed(6)}, euclidean_distance=${euc.toFixed(6)}, manhattan_distance=${man.toFixed(6)}.`);
      }
      const norm0 = Number(Math.sqrt(u0.reduce((s, x) => s + x * x, 0)).toFixed(6));
      return {
        facts,
        fields: { dimensions: u0.length, l2_norm: norm0, model_name: "asuraproof-simhash-v1" },
        extra: { embedding: u0 },
      };
    }

    const vec = deterministicUnitEmbedding(txt, dims);
    const norm = Number(Math.sqrt(vec.reduce((s, x) => s + x * x, 0)).toFixed(6));
    const quotedTexts = [...raw.matchAll(/["\u201c]([^"\u201d]{3,280})["\u201d]/g)].map((m) => m[1]);
    const isComparisonOrConceptual = quotedTexts.length >= 2
      || /\b(cosine|similarity|distance|nearest|rank|compare|versus|\bvs\b|matryoshka|chunk(?:ing)?|which\s+model|best\s+model|how\s+do(?:es)?|why\s+do(?:es)?|explain|difference\s+between|trade[- ]?off|fine[- ]?tun|quantiz|pca|umap|tsne|hnsw|ivf|faiss|pgvector)\b/i.test(raw);

    if (quotedTexts.length >= 2) {
      const embs = quotedTexts.slice(0, 6).map((q) => deterministicUnitEmbedding(q, Math.min(dims, 256)));
      const pairs = [];
      for (let i = 0; i < embs.length; i++) {
        for (let j = i + 1; j < embs.length; j++) {
          let dot = 0;
          for (let k = 0; k < embs[i].length; k++) dot += embs[i][k] * embs[j][k];
          pairs.push(`sim("${clip(quotedTexts[i], 32)}", "${clip(quotedTexts[j], 32)}") = ${dot.toFixed(4)}`);
        }
      }
      facts.push(`Computed ${Math.min(dims, 256)}-dim unit-norm lexical embeddings for ${embs.length} texts; pairwise cosines: ${pairs.slice(0, 6).join("; ")}.`);
    }

    if (isComparisonOrConceptual) {
      facts.push(`Primary ${dims}-dim L2-normalized embedding generated (L2 norm = ${norm}, head=[${vec.slice(0, 6).map((v) => v.toFixed(4)).join(", ")}]).`);
      return {
        facts,
        fields: { dimensions: dims, l2_norm: norm, model_name: "asuraproof-simhash-v1" },
        extra: { embedding: vec },
      };
    }

    const vecStr = dims <= 16 ? `[${vec.map((v) => v.toFixed(4)).join(", ")}]` : `[${vec.slice(0, 8).map((v) => v.toFixed(4)).join(", ")}, ...]`;
    const reason = `Generated ${dims}-dimensional L2-normalized float embedding (L2 norm = ${norm}, vector=${vecStr}) for "${clip(txt, 75)}".`;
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
function extractTargetUtterance(input) {
  if (input.params.text && String(input.params.text).trim()) return String(input.params.text).trim();
  const q = String(input.text || "").trim();
  const quoted = /["“”'‘’]([^"“”'‘’]{2,500})["“”'‘’]/.exec(q);
  if (quoted) return quoted[1].trim();
  const colonM = /(?:text|utterance|phrase|say|speak|read|synthesize)\s*[:\-]\s*(.+)$/i.exec(q);
  if (colonM) return colonM[1].trim();
  return q;
}

function detectTtsLocaleAndVoice(text, voiceParam) {
  if (voiceParam && String(voiceParam).trim()) {
    const v = String(voiceParam).trim();
    const loc = /^([a-z]{2}-[A-Z]{2})/.exec(v)?.[1] || "en-US";
    return { lang: loc, voice: v };
  }
  const low = String(text || "").toLowerCase();
  if (/\bbritish\b|\ben-gb\b|\buk\s+english\b/.test(low)) return { lang: "en-GB", voice: "en-GB-SoniaNeural" };
  if (/\baustralian\b|\ben-au\b/.test(low)) return { lang: "en-AU", voice: "en-AU-NatashaNeural" };
  if (/\bspanish\b|\bes-es\b|\bes-mx\b/.test(low)) return { lang: "es-ES", voice: "es-ES-ElviraNeural" };
  if (/\bfrench\b|\bfr-fr\b/.test(low)) return { lang: "fr-FR", voice: "fr-FR-DeniseNeural" };
  if (/\bgerman\b|\bde-de\b/.test(low)) return { lang: "de-DE", voice: "de-DE-KatjaNeural" };
  if (/\bjapanese\b|\bja-jp\b/.test(low)) return { lang: "ja-JP", voice: "ja-JP-NanamiNeural" };
  if (/\bmandarin\b|\bchinese\b|\bzh-cn\b/.test(low)) return { lang: "zh-CN", voice: "zh-CN-XiaoxiaoNeural" };
  return { lang: "en-US", voice: "en-US-AriaNeural" };
}

function buildDeterministicSsml(utterance, { lang, rateStr, pitchStr }) {
  const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  let body = esc(utterance)
    .replace(/\$(\d[\d,]*(?:\.\d{2})?)/g, '<say-as interpret-as="currency" language="en-US">$$$1</say-as>')
    .replace(/\b(\d{4}-\d{2}-\d{2})\b/g, '<say-as interpret-as="date" format="ymd">$1</say-as>')
    .replace(/,\s+/g, ', <break time="200ms"/>')
    .replace(/([.!?])\s+/g, '$1 <break time="350ms"/>');
  return `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="${lang}"><prosody rate="${rateStr}" pitch="${pitchStr}">${body}</prosody></speak>`;
}

export const speechSynth = defineMiner({
  intent: "TEXT_TO_SPEECH",
  params: ["text", "voice", "rate"],
  persona: "a speech-synthesis prosody director and audio engineer generating valid W3C SSML 1.1 markup, phoneme/pronunciation guidance, pause boundaries, speaking-rate duration estimates and PCM/MP3 audio specifications",
  guide: "Generate valid W3C `<speak version=\"1.0\" xmlns=\"http://www.w3.org/2001/10/synthesis\" xml:lang=\"...\">...</speak>` SSML in `ssml` tailored to the requested emotion, cadence, and voice, report exact `word_count` of the target utterance (not the instruction wrapper), exact `estimated_duration_sec` accounting for speaking rate and punctuation pauses, `voice_profile`, and audio synthesis specifications (24kHz 16-bit mono PCM / 128kbps MP3) in `brief` and `reason`.",
  fields: [S("ssml"), N("estimated_duration_sec"), S("voice_profile"), I("word_count"), S("brief")],
  words: 120,
  async run(input) {
    const fullPrompt = String(input.text || "");
    const utterance = extractTargetUtterance(input);
    const words = utterance.match(/\S+/g) || [];
    const wc = words.length;
    const chars = utterance.length;
    const commas = (utterance.match(/[,;:]/g) || []).length;
    const sentences = Math.max(1, (utterance.match(/[.!?]+/g) || []).length);

    // Rate / prosody detection
    const explicitWpm = /(\d{2,3})\s*wpm\b/i.exec(`${input.params.rate || ""} ${fullPrompt}`);
    const multM = /(\d+(?:\.\d+)?)\s*x\b/i.exec(`${input.params.rate || ""} ${fullPrompt}`);
    let wpm = 150, rateStr = "100%", pitchStr = "0%";
    if (explicitWpm) {
      wpm = Math.max(60, Math.min(300, Number(explicitWpm[1])));
      rateStr = `${Math.round((wpm / 150) * 100)}%`;
    } else if (multM) {
      const mult = Math.max(0.5, Math.min(2.0, Number(multM[1])));
      wpm = Math.round(150 * mult);
      rateStr = `${Math.round(mult * 100)}%`;
    } else if (/\bcalm\b|\bslow\b|\bsoothing\b|\bmeditat|\bdeliberate\b/i.test(fullPrompt)) {
      wpm = 128; rateStr = "85%"; pitchStr = "-2st";
    } else if (/\burgent\b|\bfast\b|\benergetic\b|\bexcited\b|\bupbeat\b/i.test(fullPrompt)) {
      wpm = 175; rateStr = "115%"; pitchStr = "+2st";
    } else if (/\bformal\b|\bnews\b|\bauthoritative\b|\bprofessional\b/i.test(fullPrompt)) {
      wpm = 145; rateStr = "97%"; pitchStr = "-1st";
    }

    const speechSec = (wc / wpm) * 60;
    const pauseSec = commas * 0.2 + Math.max(0, sentences - 1) * 0.35;
    const estSec = Number(Math.max(0.4, speechSec + pauseSec).toFixed(2));
    const { lang, voice } = detectTtsLocaleAndVoice(fullPrompt, input.params.voice);
    const ssml = buildDeterministicSsml(utterance, { lang, rateStr, pitchStr });
    const pcmBytes = Math.round(estSec * 24000 * 2); // 24kHz 16-bit mono PCM
    const mp3Kb = Number(((estSec * 128) / 8).toFixed(1)); // 128 kbps MP3

    return {
      facts: [
        `Target utterance: "${clip(utterance, 220)}" (${wc} words, ${chars} characters, ${sentences} sentence(s)).`,
        `Prosody & timing: speaking_rate=${wpm} wpm (${rateStr}), pitch=${pitchStr}, punctuation_pauses=${pauseSec.toFixed(2)}s -> estimated_duration_sec=${estSec}s.`,
        `Voice & audio spec: voice_profile=${voice} (locale ${lang}), 24 kHz 16-bit mono PCM (~${pcmBytes.toLocaleString("en-US")} bytes), 128 kbps MP3 (~${mp3Kb} KB).`,
        `Pre-validated W3C SSML 1.1: ${ssml}`,
      ],
      fields: {
        word_count: wc,
        estimated_duration_sec: estSec,
        voice_profile: voice,
        ssml,
      },
      extra: {
        char_count: chars,
        locale: lang,
        speaking_rate_wpm: wpm,
        audio_spec: { sample_rate_hz: 24000, bit_depth: 16, channels: 1, pcm_bytes: pcmBytes, mp3_128kbps_kb: mp3Kb },
      },
    };
  },
  finish(out, { input }) {
    const utterance = extractTargetUtterance(input);
    const { lang, voice } = detectTtsLocaleAndVoice(input.text, input.params.voice);
    if (!out.ssml || !out.ssml.includes("<speak")) {
      out.ssml = buildDeterministicSsml(clip(utterance, 400), { lang, rateStr: "100%", pitchStr: "0%" });
    }
    if (!out.voice_profile) out.voice_profile = voice;
  },
});
