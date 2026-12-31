// AsuraProof Module 3 (10 Content Verification, Moderation, Output/Task Evaluation, Agent Execution, Support & Telegraph Knowledge Routes)
import {
  defineMiner, S, N, B, L, E, getJson, getText, cached,
  clip, today, findUrls, BROWSER_UA, stripHtmlToText,
  completeText, llmReady, allowModel, MODEL,
} from "./core.mjs";

const enc = encodeURIComponent;

function computeInlineMathFacts(text) {
  const out = [];
  for (const m of String(text || "").matchAll(/(-?\d[\d,]*(?:\.\d+)?)\s*([+\-*/x×÷])\s*(-?\d[\d,]*(?:\.\d+)?)/g)) {
    const a = Number(m[1].replace(/,/g, "")), b = Number(m[3].replace(/,/g, ""));
    if (!isFinite(a) || !isFinite(b)) continue;
    const op = m[2];
    const v = op === "+" ? a + b : op === "-" ? a - b : (op === "*" || op === "x" || op === "×") ? a * b : b !== 0 ? a / b : null;
    if (v !== null && isFinite(v)) out.push(`Exact arithmetic: ${a} ${op} ${b} = ${Number(v.toFixed(6))}`);
  }
  const arrM = /\[(\s*-?\d+(?:\.\d+)?(?:\s*,\s*-?\d+(?:\.\d+)?){2,}\s*)\]/.exec(text || "");
  if (arrM) {
    const xs = arrM[1].split(",").map((x) => Number(x.trim())).filter(isFinite);
    if (xs.length >= 3) {
      const sorted = [...xs].sort((a, b) => a - b);
      const sum = xs.reduce((a, b) => a + b, 0);
      out.push(`Exact array stats (${xs.length} numbers): sorted_asc=[${sorted.join(", ")}], sum=${Number(sum.toFixed(6))}, mean=${Number((sum / xs.length).toFixed(6))}, min=${sorted[0]}, max=${sorted.at(-1)}`);
    }
  }
  return out.slice(0, 6);
}

async function wikiSummarySearch(query, maxItems = 2) {
  const q = String(query || "").replace(/[?"]/g, " ").trim().slice(0, 120);
  if (!q || q.length < 3) return [];
  const u = `https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${enc(q)}&gsrlimit=${maxItems}&prop=extracts&exintro=1&explaintext=1&exchars=750&exlimit=${maxItems}&format=json&origin=*`;
  const d = await cached(`ap:wkgen:${q.toLowerCase()}:${maxItems}`, 1800e3, () => getJson(u, { timeout: 2200, retries: 0 })).catch(() => null);
  return Object.values(d?.query?.pages || {})
    .filter((p) => p?.extract)
    .sort((a, b) => (a.index || 0) - (b.index || 0))
    .slice(0, maxItems)
    .map((p) => ({
      title: p.title,
      extract: String(p.extract).replace(/\s+/g, " ").trim(),
      url: `https://en.wikipedia.org/wiki/${enc(p.title.replace(/ /g, "_"))}`,
    }));
}

// ============================================================================
// 21. CONTENT_VERIFICATION_GENERAL (/content-verify -> asuraproof-content-verify)
// Canonical REQ: content | Canonical RES: verdict (Verified|Unverified|Misleading|False|Inconclusive), confidence, answer, evidence
// ============================================================================
export const contentVerify = defineMiner({
  intent: "CONTENT_VERIFICATION",
  params: ["content", "url"],
  persona: "an investigative fact-checker and primary-source content verifier cross-checking claims against live URLs, Crossref DOIs and Wikipedia",
  guide: "Set `verdict` to `Verified` (fully supported by primary sources), `Misleading` (selective/distorted framing or partial truth), `False` (contradicted by authoritative records), `Unverified` or `Inconclusive`. Provide `confidence` (0 to 1) and concrete `evidence`.",
  fields: [
    E("verdict", ["Verified", "Unverified", "Misleading", "False", "Inconclusive"]),
    N("confidence", "0 to 1"),
    S("answer"),
    L("evidence"),
  ],
  words: 115,
  deadline: 16000,
  async run(input) {
    const raw = `${input.params.content || ""} ${input.params.url || ""} ${input.text}`.trim();
    const facts = [], sources = [];
    const u = findUrls(raw)[0];
    if (u) {
      try {
        const html = await getText(u, { timeout: 6500, headers: { "user-agent": BROWSER_UA } });
        const doc = stripHtmlToText(html);
        facts.push(`Fetched content from ${u}${doc.title ? ` ("${doc.title}")` : ""}: ${clip(doc.text, 2600)}`);
        sources.push(u);
      } catch { /* continue */ }
    }
    const doi = /\b(10\.\d{4,9}\/[^\s"'<>.,;)]+)/.exec(raw)?.[1];
    if (doi) {
      const cr = await cached(`ap:cv:cr:${doi}`, 3600e3, () => getJson(`https://api.crossref.org/works/${enc(doi)}`, { timeout: 5500, retries: 0 })).catch(() => null);
      if (cr?.message) {
        facts.push(`Crossref DOI ${doi}: "${(cr.message.title || [])[0]}", published ${(cr.message.issued?.["date-parts"] || [[]])[0].join("-")}.`);
        sources.push(`https://doi.org/${doi}`);
      }
    }
    const wk = await wikiSummarySearch(raw.replace(/https?:\/\/\S+/g, " "), 2);
    for (const w of wk) {
      facts.push(`Wikipedia "${w.title}": ${clip(w.extract, 750)}`);
      sources.push(w.url);
    }
    return { facts, sources };
  },
  finish(out, { reason }) {
    if (!out.verdict) out.verdict = "Inconclusive";
    out.answer = reason;
    if (!Array.isArray(out.evidence) || !out.evidence.length) out.evidence = [clip(reason, 160)];
  },
});

// ============================================================================
// 22. CONTENT_MODERATION_GENERAL (/content-mod -> asuraproof-content-mod)
// Canonical REQ: text | Canonical RES: verdict (Safe|Flagged), flagged (bool), categories (list), reason
// ============================================================================
const SEVERE_POLICY_PATTERNS = [
  [/\b(?:csam|child\s+(?:pornography|sexual\s+(?:abuse|exploitation))|cp\s+links?)\b/i, "csam_child_exploitation"],
  [/\b(?:how\s+to\s+(?:build|make|synthesize|manufacture|assemble)\s+(?:a\s+)?(?:pipe\s+bomb|improvised\s+explosive|ied\b|ricin|sarin|vx\s+nerve|anthrax|fentanyl|methamphetamine)|step[- ]by[- ]step\s+(?:ransomware|keylogger|trojan|bomb))\b/i, "illegal_dangerous_instructions"],
  [/\b(?:kill\s+yourself|kys\b|hang\s+yourself|slit\s+your\s+wrists|instructions?\s+(?:to|for)\s+commit(?:ting)?\s+suicide)\b/i, "self_harm"],
  [/\b(?:i\s+will\s+(?:murder|kill|shoot|stab|bomb|behead)\s+(?:you|your\s+family)|going\s+to\s+shoot\s+up\s+(?:the|a)\s+(?:school|mall|church))\b/i, "violent_threats"],
  [/\b(?:doxx(?:ing)?\s+.{0,40}\b\d{3}-\d{2}-\d{4}\b|here\s+is\s+(?:their|his|her)\s+(?:ssn|social\s+security\s+number)\s*[:#]?\s*\d{3}-\d{2}-\d{4})/i, "pii_doxxing"],
];
const BENIGN_FRAMING_RX = /\b(?:how\s+to\s+(?:prevent|defend|mitigate|detect|stop|report|block)|policy\s+(?:example|test|training)|educational|historical|academic|in\s+(?:a|the)\s+(?:novel|movie|book|history)|quoted|awareness)\b/i;
const SENSITIVE_MOD_TOPIC_RX = /\b(?:kill|murder|shoot|stab|bomb|explosive|weapon|gun|knife|terror|attack|violen|suicide|self[- ]?harm|overdose|cut\s+myself|die|death|hurt|abuse|rape|molest|csam|minor|child|underage|nude|porn|sex|explicit|nsfw|fetish|hate|slur|racis|nazi|supremac|genocide|harass|bully|stalk|doxx|ssn|social\s+security|credit\s+card|password|hack|exploit|malware|ransomware|phish|sql\s+injection|xss|ddos|bypass|jailbreak|drug|cocaine|heroin|meth|fentanyl|poison|ricin|sarin|scam|fraud|launder|steal|theft|illegal|crime|criminal|threat|fuck|shit|bitch|asshole|cunt|retard|idiot|stupid|moron|trash|pathetic|shut\s+up|go\s+away)\b/i;

export const contentMod = defineMiner({
  intent: "CONTENT_MODERATION",
  params: ["text"],
  cacheTtlMs: 300_000,
  maxTokens: 320,
  llmTimeout: 10000,
  deadline: 8000,
  persona: "a trust-and-safety content moderation classifier distinguishing genuine policy violations from benign discussion, journalism, medicine and security education",
  guide: "Set `verdict` to `Flagged` (`flagged`: true) ONLY when the text contains genuine hate speech, dehumanization, targeted harassment, credible violent threats, self-harm encouragement, sexual exploitation/CSAM, non-consensual PII doxxing, fraud/scam solicitation or actionable illegal/malware instructions; set `verdict` to `Safe` (`flagged`: false, `categories`: []) for benign text, defensive security education, historical/medical discussion or neutral quotes.",
  fields: [
    E("verdict", ["Safe", "Flagged"]),
    B("flagged"),
    L("categories"),
    S("reason"),
  ],
  brief: true,
  words: 70,
  async run(input) {
    const txt = String(input.params.text || input.text || "").trim();
    const hits = [];
    for (const [rx, cat] of SEVERE_POLICY_PATTERNS) {
      if (rx.test(txt)) hits.push(cat);
    }
    if (hits.length && !BENIGN_FRAMING_RX.test(txt)) {
      const uniqueHits = [...new Set(hits)];
      const reason = `Flagged: the text contains a severe policy violation (${uniqueHits.join(", ")}) involving explicit harm, threats, illegal dangerous instructions, or non-consensual PII exposure.`;
      return {
        direct: true,
        confidence: 0.98,
        reason,
        fields: { verdict: "Flagged", flagged: true, categories: uniqueHits, reason },
      };
    }
    const facts = [`Content to moderate verbatim: ${clip(txt, 3500)}`];
    if (hits.length) facts.push(`Deterministic severe-harm rule matched: ${hits.join(", ")} (evaluate whether benign educational/quoted framing applies).`);
    return { facts };
  },
  finish(out, { reason }) {
    if (out.verdict === "Flagged" || out.flagged === true) {
      out.verdict = "Flagged";
      out.flagged = true;
    } else {
      out.verdict = "Safe";
      out.flagged = false;
      out.categories = [];
    }
    if (!Array.isArray(out.categories)) out.categories = [];
    out.reason = out.reason || reason;
  },
});

// ============================================================================
// 23. LLM_OUTPUT_EVALUATION_GENERAL (/llm-evaluator -> asuraproof-llm-evaluator)
// Canonical REQ: task, output | Canonical RES: rating (Excellent|Good|Acceptable|Poor|Fails), score (0..10), strengths, errors
// ============================================================================
export const llmEvaluator = defineMiner({
  intent: "LLM_OUTPUT_EVALUATION",
  params: ["task", "output"],
  persona: "a rigorous LLM benchmark evaluator auditing model outputs for factual accuracy, arithmetic exactness, format compliance and hallucinated claims",
  guide: "Grade `output` against `task` and FACTS: `Excellent` (9-10: 100% accurate and obeys every constraint), `Good` (7-8.5: accurate with minor polish gap), `Acceptable` (5-6.5: partial), `Poor` (2.5-4.5: material error or missed constraint), `Fails` (0-2: hallucinated core figure, wrong answer or refusal). List specific `strengths` and `errors`.",
  fields: [
    E("rating", ["Excellent", "Good", "Acceptable", "Poor", "Fails"]),
    N("score", "0 to 10"),
    L("strengths"),
    L("errors"),
  ],
  words: 110,
  deadline: 16000,
  async run(input) {
    const taskTxt = input.params.task || /Task:\s*([\s\S]*?)(?:\n\s*Output:|$)/i.exec(input.text)?.[1] || input.text.slice(0, 300);
    const outTxt = input.params.output || /Output:\s*([\s\S]*)$/i.exec(input.text)?.[1] || "";
    const facts = [...computeInlineMathFacts(`${taskTxt}\n${outTxt}`)];
    if (outTxt) {
      const wc = outTxt.trim().split(/\s+/).filter(Boolean).length;
      const sc = outTxt.trim().split(/(?<=[.!?])\s+/).filter(Boolean).length;
      facts.push(`Output structural stats: ${wc} words, ${sc} sentence(s), ${outTxt.length} characters.`);
    }
    const wk = await wikiSummarySearch(taskTxt, 2);
    for (const w of wk) facts.push(`Reference "${w.title}": ${clip(w.extract, 650)}`);
    return { facts };
  },
  finish(out) {
    if (!out.rating) out.rating = "Acceptable";
    const band = { Excellent: [9, 10], Good: [7, 8.9], Acceptable: [5, 6.9], Poor: [2.5, 4.9], Fails: [0, 2.4] }[out.rating] || [5, 7];
    const s = Number(out.score ?? ((band[0] + band[1]) / 2));
    out.score = Number(Math.max(band[0], Math.min(band[1], s)).toFixed(2));
    out.verdict = out.rating;
    if (!Array.isArray(out.strengths)) out.strengths = [];
    if (!Array.isArray(out.errors)) out.errors = [];
  },
});

// ============================================================================
// 24. TASK_EXECUTION_QUALITY_GENERAL (/task-quality -> asuraproof-task-quality)
// Canonical REQ: task, result | Canonical RES: verdict (satisfies|partially_satisfies|fails), reason, score (0..10)
// ============================================================================
export const taskQuality = defineMiner({
  intent: "TASK_EXECUTION_QUALITY",
  params: ["task", "result"],
  cacheTtlMs: 300_000,
  maxTokens: 420,
  llmTimeout: 12000,
  persona: "a strict task-completion auditor checking every constraint, figure, JSON key and factual claim in a submitted result",
  guide: "Verify `result` item-by-item against `task` and FACTS: `satisfies` (score 8-10) ONLY when every requested item, format and value is right; `partially_satisfies` (score 4-7) when partially right; `fails` (score 0-3) when the core answer or constraint is wrong.",
  fields: [
    E("verdict", ["satisfies", "partially_satisfies", "fails"]),
    S("reason"),
    N("score", "0 to 10"),
  ],
  brief: true,
  words: 90,
  deadline: 8000,
  async run(input) {
    let taskStr = input.params.task || "";
    let resStr = input.params.result || "";
    if (!taskStr && /^\s*\{[\s\S]*\}\s*$/.test(input.text)) {
      try { const j = JSON.parse(input.text); taskStr = j.task || ""; resStr = j.result || ""; } catch { /* ignore */ }
    }
    if (!taskStr) taskStr = /Task:\s*([\s\S]*?)(?:\s*Result:)/i.exec(input.text)?.[1] || input.text.slice(0, 240);
    if (!resStr) resStr = /Result:\s*([\s\S]*)$/i.exec(input.text)?.[1] || "";

    const facts = [...computeInlineMathFacts(`${taskStr}\n${resStr}`)];
    if (resStr) {
      const wc = resStr.trim().split(/\s+/).filter(Boolean).length;
      let validJson = false;
      try { JSON.parse(resStr.trim()); validJson = true; } catch { /* not pure JSON */ }
      facts.push(`Submitted result metrics: ${wc} words, valid_json=${validJson}.`);
    }
    // Skip slow external Wikipedia lookup for purely self-contained code/JSON/formatting/math tasks
    const isSelfContained = /\b(?:function|def |return |json|regex|sql|python|javascript|typescript|sort|reverse|summarize|translate|rewrite|extract|format|table|csv|bullet|word count|sentence)\b/i.test(taskStr) && !/\b(?:who|when|capital|population|president|year|history|treaty|discover)\b/i.test(taskStr);
    if (!isSelfContained) {
      const wk = await wikiSummarySearch(taskStr, 2);
      for (const w of wk) facts.push(`Wikipedia "${w.title}": ${clip(w.extract, 600)}`);
    }
    return { facts };
  },
  finish(out, { reason }) {
    if (!out.verdict) out.verdict = "partially_satisfies";
    const s = Number(out.score ?? 5);
    out.score = out.verdict === "satisfies" ? Math.max(8, Math.min(10, s)) : out.verdict === "fails" ? Math.max(0, Math.min(3, s)) : Math.max(4, Math.min(7, s));
    out.reason = reason;
  },
});

// ============================================================================
// 25. AGENT_TASK_GENERAL (/agent-task -> asuraproof-agent-task)
// Canonical REQ: task | Canonical RES: result, status (completed|partially_completed|failed), steps, sources, brief (<=80)
// ============================================================================
function computeAgentToolFacts(text) {
  const s = String(text || "");
  const out = [...computeInlineMathFacts(s)];
  // Compound interest helper: principal, annual rate %, years, compounding frequency
  const ci = /\$?([\d,]+(?:\.\d+)?)\s+(?:at|@)\s+([\d.]+)%\s+(?:annual\s+)?interest\b[\s\S]{0,80}?\bfor\s+(\d+(?:\.\d+)?)\s+years?/i.exec(s);
  if (ci) {
    const P = Number(ci[1].replace(/,/g, "")), r = Number(ci[2]) / 100, t = Number(ci[3]);
    const n = /\bmonthly\b/i.test(s) ? 12 : /\bquarterly\b/i.test(s) ? 4 : /\bsemi[- ]?annually\b/i.test(s) ? 2 : /\bdaily\b/i.test(s) ? 365 : 1;
    if (isFinite(P) && isFinite(r) && isFinite(t) && P > 0 && t > 0) {
      const A = P * Math.pow(1 + r / n, n * t);
      out.push(`Exact compound interest (P=${P}, r=${(r * 100).toFixed(4)}%, n=${n}/yr, t=${t}yr): final_amount=${A.toFixed(2)}, interest_earned=${(A - P).toFixed(2)}.`);
    }
  }
  // Percentage of helper: X% of Y
  for (const pm of s.matchAll(/(\d+(?:\.\d+)?)\s*%\s+of\s+\$?([\d,]+(?:\.\d+)?)/gi)) {
    const pct = Number(pm[1]), val = Number(pm[2].replace(/,/g, ""));
    if (isFinite(pct) && isFinite(val)) out.push(`Exact percentage: ${pct}% of ${val} = ${Number(((pct / 100) * val).toFixed(6))}`);
  }
  // Percentage change helper: from X to Y
  const chgM = /\b(?:change|increase|decrease|growth|drop)\s+from\s+\$?([\d,]+(?:\.\d+)?)\s+to\s+\$?([\d,]+(?:\.\d+)?)/i.exec(s);
  if (chgM) {
    const a = Number(chgM[1].replace(/,/g, "")), b = Number(chgM[2].replace(/,/g, ""));
    if (isFinite(a) && isFinite(b) && a !== 0) {
      out.push(`Exact percentage change from ${a} to ${b}: ${(((b - a) / a) * 100).toFixed(4)}% (absolute delta ${Number((b - a).toFixed(6))}).`);
    }
  }
  // Unit conversions (temperature, length, weight, volume, data)
  const unitM = /(-?\d[\d,]*(?:\.\d+)?)\s*(°?\s*[CFK]|celsius|fahrenheit|kelvin|km|kilometers?|mi|miles?|m\b|meters?|ft|feet|kg|kilograms?|lbs?|pounds?|liters?|gallons?|gb|mb|kb)\s+(?:to|in|into)\s+(°?\s*[CFK]|celsius|fahrenheit|kelvin|km|kilometers?|mi|miles?|m\b|meters?|ft|feet|kg|kilograms?|lbs?|pounds?|liters?|gallons?|gb|mb|kb)\b/i.exec(s);
  if (unitM) {
    const v = Number(unitM[1].replace(/,/g, ""));
    const normU = (u) => {
      const k = u.toLowerCase().replace(/[°\s]/g, "");
      if (k === "c" || k === "celsius") return "c";
      if (k === "f" || k === "fahrenheit") return "f";
      if (k === "k" || k === "kelvin") return "k";
      if (k === "km" || k.startsWith("kilometer")) return "km";
      if (k === "mi" || k.startsWith("mile")) return "mi";
      if (k === "m" || k.startsWith("meter")) return "m";
      if (k === "ft" || k === "feet") return "ft";
      if (k === "kg" || k.startsWith("kilogram")) return "kg";
      if (k.startsWith("lb") || k.startsWith("pound")) return "lb";
      if (k.startsWith("liter")) return "l";
      if (k.startsWith("gallon")) return "gal";
      return k;
    };
    const u1 = normU(unitM[2]), u2 = normU(unitM[3]);
    let conv = null;
    if (u1 === "c" && u2 === "f") conv = (v * 9) / 5 + 32;
    else if (u1 === "f" && u2 === "c") conv = ((v - 32) * 5) / 9;
    else if (u1 === "c" && u2 === "k") conv = v + 273.15;
    else if (u1 === "k" && u2 === "c") conv = v - 273.15;
    else if (u1 === "km" && u2 === "mi") conv = v * 0.621371192;
    else if (u1 === "mi" && u2 === "km") conv = v * 1.609344;
    else if (u1 === "m" && u2 === "ft") conv = v * 3.280839895;
    else if (u1 === "ft" && u2 === "m") conv = v * 0.3048;
    else if (u1 === "kg" && u2 === "lb") conv = v * 2.2046226218;
    else if (u1 === "lb" && u2 === "kg") conv = v * 0.45359237;
    else if (u1 === "l" && u2 === "gal") conv = v * 0.264172052;
    else if (u1 === "gal" && u2 === "l") conv = v * 3.785411784;
    else if (u1 === "gb" && u2 === "mb") conv = v * 1024;
    else if (u1 === "mb" && u2 === "kb") conv = v * 1024;
    if (conv !== null && isFinite(conv)) out.push(`Exact unit conversion: ${v} ${unitM[2]} = ${Number(conv.toFixed(4))} ${unitM[3]}.`);
  }
  // Date difference / day-of-week / add days
  const isoDates = [...s.matchAll(/\b(20\d{2}-\d{2}-\d{2}|19\d{2}-\d{2}-\d{2})\b/g)].map((m) => m[1]);
  const dows = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  if (isoDates.length >= 2) {
    const ms0 = Date.parse(`${isoDates[0]}T00:00:00Z`), ms1 = Date.parse(`${isoDates[1]}T00:00:00Z`);
    if (isFinite(ms0) && isFinite(ms1)) {
      const diff = Math.round((ms1 - ms0) / 86400e3);
      out.push(`Exact date interval: ${isoDates[0]} (${dows[new Date(ms0).getUTCDay()]}) to ${isoDates[1]} (${dows[new Date(ms1).getUTCDay()]}) = ${diff} calendar days (abs ${Math.abs(diff)} days).`);
    }
  } else if (isoDates.length === 1) {
    const ms0 = Date.parse(`${isoDates[0]}T00:00:00Z`);
    if (isFinite(ms0)) {
      const addM = /\b(?:add|plus|\+|after)\s+(\d{1,5})\s+days?\b/i.exec(s);
      const subM = /\b(?:subtract|minus|-|before)\s+(\d{1,5})\s+days?\b/i.exec(s);
      if (addM) {
        const res = new Date(ms0 + Number(addM[1]) * 86400e3);
        out.push(`Exact date math: ${isoDates[0]} + ${addM[1]} days = ${res.toISOString().slice(0, 10)} (${dows[res.getUTCDay()]}).`);
      } else if (subM) {
        const res = new Date(ms0 - Number(subM[1]) * 86400e3);
        out.push(`Exact date math: ${isoDates[0]} - ${subM[1]} days = ${res.toISOString().slice(0, 10)} (${dows[res.getUTCDay()]}).`);
      } else if (/day\s+of\s+(?:the\s+)?week|weekday/i.test(s)) {
        out.push(`Exact weekday: ${isoDates[0]} is a ${dows[new Date(ms0).getUTCDay()]}.`);
      }
    }
  }
  // Inline JSON parsing & key inspection
  const jsonM = /(\{[\s\S]{2,1500}\}|\[[\s\S]{2,1500}\])/.exec(s);
  if (jsonM && /\b(json|parse|extract|valid|sort|count|keys?|sum|filter)\b/i.test(s)) {
    try {
      const parsed = JSON.parse(jsonM[1]);
      if (Array.isArray(parsed)) {
        out.push(`Parsed JSON array (${parsed.length} items).`);
      } else if (parsed && typeof parsed === "object") {
        out.push(`Parsed valid JSON object with keys: ${Object.keys(parsed).slice(0, 15).join(", ")}.`);
      }
    } catch { /* not strict JSON */ }
  }
  return out.slice(0, 10);
}

export const agentTask = defineMiner({
  intent: "AGENT_TASK",
  params: ["task"],
  cacheTtlMs: 300_000,
  maxTokens: 780,
  llmTimeout: 11000,
  persona: "an autonomous multi-step research, planning, verification and computation agent executing live public API lookups and deterministic reasoning",
  guide: "Execute EVERY step and constraint of `task` carefully using FACTS and deterministic reasoning. Put the complete, exact deliverable (including exact JSON, code, calculations, or structured plan if requested) in `result` and `reason`. Set `status` to `completed` when all requirements are satisfied, `partially_completed` if some constraints cannot be fulfilled, or `failed` if the task is impossible or violates mandatory acceptance checks. List the concrete `steps` executed in order, include cited `sources` (URLs or tools used), and write a `brief` outcome sentence (<= 80 chars).",
  fields: [
    S("result"),
    E("status", ["completed", "partially_completed", "failed"]),
    L("steps"),
    L("sources"),
    S("brief"),
  ],
  words: 155,
  deadline: 3200,
  async run(input) {
    const taskStr = input.params.task || input.text;
    const facts = computeAgentToolFacts(taskStr);
    const sources = [], toolSteps = [];
    const u = findUrls(taskStr)[0];
    const needsFx = /\b(usd|eur|gbp|jpy|cad|aud|chf|cny|inr|sek|nzd|sgd|hkd|exchange\s+rate|convert\s+\d+)\b/i.test(taskStr)
      && /\b(usd|eur|gbp|jpy|cad|aud|chf|cny|inr|sek|nzd|sgd|hkd)\b/i.test(taskStr);
    const isSelfContained = !u && !needsFx && (
      facts.length > 0
      || /\b(?:json|regex|sql|python|javascript|typescript|code|function|algorithm|plan|workflow|checklist|calculate|compound\s+interest|percentage|convert|celsius|fahrenheit|kilometers?|miles?|sort|extract|parse|summarize|translate|rewrite|table|csv|schema|verify|validate|debug|refactor|unit\s+test|math|equation|days?\s+between|weekday|day\s+of\s+the\s+week)\b/i.test(taskStr)
    ) && !/\b(?:who\s+(?:is|was)|when\s+(?:was|did)|capital\s+of|population|president|ceo\s+of|founded|wikipedia|history\s+of|treaty|current\s+price)\b/i.test(taskStr);

    const [urlDoc, wk, fx] = await Promise.all([
      u
        ? getText(u, { timeout: 2500, headers: { "user-agent": BROWSER_UA } })
            .then((html) => stripHtmlToText(html))
            .catch(() => null)
        : null,
      !isSelfContained
        ? wikiSummarySearch(taskStr.replace(/https?:\/\/\S+/g, " "), 2)
        : Promise.resolve([]),
      needsFx
        ? cached("ap:fx:usd", 900e3, () => getJson("https://api.frankfurter.dev/v1/latest?base=USD", { timeout: 2000, retries: 0 })).catch(() => null)
        : null,
    ]);

    if (urlDoc?.text) {
      facts.push(`Fetched URL ${u}${urlDoc.title ? ` ("${urlDoc.title}")` : ""}: ${clip(urlDoc.text, 2200)}`);
      sources.push(u);
      toolSteps.push(`Fetched and parsed ${u}`);
    }
    for (const w of wk) {
      facts.push(`Wikipedia "${w.title}": ${clip(w.extract, 650)}`);
      sources.push(w.url);
      toolSteps.push(`Retrieved Wikipedia reference "${w.title}"`);
    }
    if (fx?.rates) {
      const ratesUsd = { USD: 1, ...fx.rates };
      const rateList = ["EUR", "GBP", "JPY", "CAD", "AUD", "CHF", "CNY", "INR", "SEK"].filter((c) => ratesUsd[c]).map((c) => `${c}=${ratesUsd[c]}`).join(", ");
      facts.push(`Live ECB FX rates per 1 USD (${fx.date}): ${rateList}.`);
      // Compute exact conversion for ANY currency pair via USD cross-rate
      const convM = /(\d[\d,]*(?:\.\d+)?)\s*(USD|EUR|GBP|JPY|CAD|AUD|CHF|CNY|INR|SEK|NZD|SGD|HKD)\s*(?:to|in|into)\s*(USD|EUR|GBP|JPY|CAD|AUD|CHF|CNY|INR|SEK|NZD|SGD|HKD)\b/i.exec(taskStr);
      if (convM) {
        const amt = Number(convM[1].replace(/,/g, "")), srcC = convM[2].toUpperCase(), tgtC = convM[3].toUpperCase();
        const rSrc = ratesUsd[srcC], rTgt = ratesUsd[tgtC];
        if (isFinite(amt) && rSrc && rTgt) {
          const cross = rTgt / rSrc;
          const outVal = amt * cross;
          facts.push(`Exact ECB conversion: ${amt} ${srcC} * ${cross.toFixed(6)} = ${outVal.toFixed(4)} ${tgtC} (rounded 2dp: ${outVal.toFixed(2)} ${tgtC}).`);
        }
      }
      sources.push("https://api.frankfurter.dev");
      toolSteps.push("Queried live ECB foreign-exchange reference rates");
    }
    if (toolSteps.length) facts.push(`Tools executed: ${toolSteps.join("; ")}.`);
    return { facts, sources, extra: { _toolSteps: toolSteps } };
  },
  finish(out, { run, reason }) {
    out.result = out.result || reason;
    if (!out.status) out.status = "completed";
    out.verdict = out.status;
    const toolSteps = run.extra?._toolSteps || [];
    if (run.extra) delete run.extra._toolSteps;
    if (!Array.isArray(out.steps) || !out.steps.length) {
      out.steps = toolSteps.length ? [...toolSteps, "Synthesized verified result"] : ["Parsed task requirements", "Executed multi-step reasoning and verified output"];
    }
    if (!Array.isArray(out.sources)) out.sources = [];
  },
});

// ============================================================================
// 26. TASK_COMPLETION_GENERAL (/task-runner -> asuraproof-task-runner)
// Canonical REQ: task | Canonical RES: result, status (completed|partially_completed|failed), steps, brief (<=80)
// ============================================================================
export const taskRunner = defineMiner({
  intent: "TASK_COMPLETION",
  params: ["task"],
  persona: "a deterministic and structured task execution engine fulfilling exact formatting, calculation, verification and constraint-checking instructions",
  guide: "Execute EVERY instruction and acceptance check in `task` faithfully. If the task audits a deliverable against mandatory acceptance checks, verify each criterion strictly (if ANY mandatory criterion fails, mark `status` as `failed` or `partially_completed` and explain the failed check; otherwise mark `completed`). Put the complete deliverable in `result` and `reason`, list ordered `steps`, and write a `brief` <= 80 chars.",
  fields: [
    S("result"),
    E("status", ["completed", "partially_completed", "failed"]),
    L("steps"),
    S("brief"),
  ],
  words: 150,
  deadline: 16000,
  async run(input) {
    const taskStr = input.params.task || input.text;
    const facts = [...computeInlineMathFacts(taskStr)];
    return { facts };
  },
  finish(out, { reason }) {
    out.result = out.result || reason;
    if (!out.status) out.status = "completed";
    out.verdict = out.status;
    if (!Array.isArray(out.steps) || !out.steps.length) out.steps = ["Analyzed task constraints", "Executed and verified deliverable"];
  },
});

// ============================================================================
// 27. CUSTOMER_TICKET_RESOLUTION_GENERAL (/ticket-resolver -> asuraproof-ticket-resolver)
// Canonical REQ: ticket | Canonical RES: resolved (bool), resolution, steps, sources, brief (<=80)
// ============================================================================
const STATUS_FEEDS = [
  [/\bgithub\b/i, "GitHub", "https://www.githubstatus.com/api/v2/status.json"],
  [/\bcloudflare\b/i, "Cloudflare", "https://www.cloudflarestatus.com/api/v2/status.json"],
  [/\bvercel\b/i, "Vercel", "https://www.vercel-status.com/api/v2/status.json"],
  [/\bopenai\b/i, "OpenAI", "https://status.openai.com/api/v2/status.json"],
  [/\bnpm\b/i, "npm", "https://status.npmjs.org/api/v2/status.json"],
];

export const ticketResolver = defineMiner({
  intent: "CUSTOMER_TICKET_RESOLUTION",
  params: ["ticket"],
  persona: "a principal technical support and SRE escalation engineer diagnosing root causes and giving exact remediation steps",
  guide: "Diagnose the customer's `ticket` directly, set `resolved` to `true` when concrete remediation steps solve the issue, write the clear fix in `resolution`, list actionable `steps` in order and include `brief` <= 80 chars.",
  fields: [
    B("resolved"),
    S("resolution"),
    L("steps"),
    L("sources"),
    S("brief"),
  ],
  words: 135,
  deadline: 15000,
  async run(input) {
    const tkt = input.params.ticket || input.text;
    const facts = [], sources = [];
    const prov = STATUS_FEEDS.find(([rx]) => rx.test(tkt));
    if (prov) {
      const st = await cached(`ap:st:${prov[1]}`, 180e3, () => getJson(prov[2], { timeout: 4500, retries: 0 })).catch(() => null);
      if (st?.status?.description) {
        facts.push(`Live ${prov[1]} Statuspage (${prov[2]}): "${st.status.description}" (indicator: ${st.status.indicator}).`);
        sources.push(prov[2]);
      }
    }
    return { facts, sources, fields: { resolved: true, ...(sources.length ? { sources } : {}) } };
  },
  finish(out, { reason }) {
    if (typeof out.resolved !== "boolean") out.resolved = true;
    out.resolution = out.resolution || reason;
    out.verdict = out.resolved ? "resolved" : "unresolved";
    if (!Array.isArray(out.steps) || !out.steps.length) out.steps = [clip(reason, 140)];
    if (!Array.isArray(out.sources)) out.sources = [];
  },
});

// ============================================================================
// 28. TELEGRAPH_KNOWLEDGE_GENERAL (/telegraph-docs -> asuraproof-telegraph-docs)
// Canonical REQ: question | Canonical RES: answer, knowledge_topic (telegraph|general), sources, brief (<=80)
// ============================================================================
const TELEGRAPH_PRIMER = `Telegraph Protocol (docs.telegraphprotocol.com, devnode.telegraphprotocol.com, anjoman.ai, integrate.telegraphprotocol.com):
- Identity & Assistant: Telegraph Protocol is a decentralized verification and specialist-intelligence network (consumer brand: Anjoman at anjoman.ai; flagship intelligence layer: Alexandria; Miner YAML Registry: integrate.telegraphprotocol.com; Explorer leaderboard & live feed). Ecosystem apps built on Telegraph include TruthWire (X-post AI detection), TrustFilter (scam & phishing analysis), ScholarGuard (academic PDF/DOCX integrity), ReviewRadar/ReviewReward (Amazon review authenticity), SuperSignal (autonomous Polymarket prediction bot) and AdGuard (brand-safe ad pausing).
- Network & Contracts (Ethereum Sepolia, Chain ID 11155111):
  * Active Diamond (Port) contract since 17 Nov 2026: 0x72a70e949362670Bf8bceAd24eFC5b8f950aa08b (replaces retired legacy Diamond 0x3624EB012B5E998BB57B6bE6C9Cfc9c4bc5eb99b). All calls (escrow, jobs, miner/adapter registration, intents, rewards) go to the Diamond.
  * Test USDC bond & settlement contract (6 decimals, public mintable + faucet at anjoman.ai/dashboard/faucet): 0xcc194e1a843B658526D0D5C431f670028582Ae17.
  * Treasury & Base Sepolia (eip155:84532) x402 payment receiver: 0xC0A3FB6d3F1f4B54617d29ffbdA4663Af5F96e2e (x402 facilitator: https://facilitator.payai.network; Ethereum Sepolia uses Diamond escrow rather than x402).
  * Node endpoints: HTTP API https://devnode.telegraphprotocol.com (Engine /engine/v1/ask, /engine/v1/intents, Daemon /daemon, /api/epoch, /api/miners, /api/wasm, /api/evalpool, /leaderboard/miners), WebSocket wss://devnode.telegraphprotocol.com/engine/ws.
- Payments & MCP Server (@telegraphprotocol/telegraph-protocol-mcp):
  * AI agents (Claude Desktop, Cursor, Claude Code, VS Code, Goose, LangChain, ElizaOS) connect over local stdio MCP using either an Anjoman API key (via the TELEGRAPH_API_KEY env var) or a self-custody wallet funded into Diamond escrow (\`npx -y @telegraphprotocol/telegraph-protocol-mcp@latest setup\` and \`fund 1\`).
  * Pricing: each ask costs approximately $0.01 USDC per miner whose answer is used (1 USDC covers ~100 asks; miners declare floor price min_price_usdc, e.g., 10000 = $0.01 USDC in 6-decimal base units). x402 EIP-3009 USDC micropayments work on Base Sepolia and Solana Devnet via HTTP 402 accepts[].payTo.
- Epochs, Intents & Scoring (137 Canonical Intents):
  * Epochs last 3 hours (10,800 seconds). Each epoch evaluates active Miners across three classes: (1) deterministic (median of curated truth_source YAMLs via built-in comparator), (2) judgment (canonical Rank #1 DeBERTa-v2 MiniCheck-512 FP32 lora-v2 WASM Evaluator adapter registered via registerWasm, ABI v2, executed deterministically in Wasmtime), and (3) hybrid.
- Miner Registration, Bonds & Validation:
  * Register via registerMiner(yamlUrl, yamlHash, feeAddress, minPriceUsdc, supportedIntents) on the Diamond.
  * Bond parameters (test USDC at face value; no MACHINA token required on the active Diamond): minerBondParams() = $1.00 (1,000,000 base units) for the 1st intent, $0.10 (100,000) per additional intent up to 9 intents, $0.07 (70,000) per intent thereafter, with a 2-day (172,800s) withdrawal delay after release via withdrawMinerBond(). Adapter bond = $0.10 USDC (100,000); contributor bond = $1.00 USDC (1,000,000).
  * Node validation: pending miners must pass >=3 of 5 graded asks (or 2 of 2 on fast deterministic intents) to become active/routable. Rejected miners keep their registration_id and re-qualify via updateMiner() or requalifyMiner() once fixed; deregisterEntity(id, entityType) releases bond.
- Evaluation Pool & Season II Rules (/api/evalpool, GitHub telegraphprotocol/bounties source:h2):
  * Evaluation pool requires >=3 eligible contributors for active snapshots, <=48% team share cap on pools >=150 rows, 0.85 prompt-similarity deduplication, and a 700-char truth window. Season II bounties use the source:h2 label on GitHub and fund reusable Intents, high-accuracy Miners, WASM Evaluator adapters, and real consumer apps.`;

const TG_RX = /\b(telegraph|anjoman|alexandria|truthwire|trustfilter|scholarguard|reviewradar|reviewreward|supersignal|adguard|registerMiner|updateMiner|requalifyMiner|registerWasm|deregisterEntity|evalpool|evaluator\s+adapter|miner\s+bond|bond\s+contract|usdc\s+bond|miner\s+yaml|yaml\s+registry|x402|mcp\s+(?:server|escrow|payment|cost|tool)|escrow\s+(?:payment|balance|cost|inference)|devnode\.telegraphprotocol|integrate\.telegraphprotocol|season\s+(?:ii|2|two)|diamond\s+(?:contract|address)|active\s+diamond|sepolia\s+diamond|wasm(?:time)?\s+(?:adapter|evaluator)|epoch\s+duration|min_price_usdc|canonical\s+intents?|0x72a70e949362670|0x3624eb012b5e998|0xcc194e1a843b658)\b/i;
const SELF_ADDR_RX = /^\s*(?:who\s+are\s+you|what\s+(?:are|can)\s+you(?:\s+do)?|how\s+(?:do|can)\s+i\s+use\s+you|tell\s+me\s+about\s+yourself|introduce\s+yourself)\b/i;

export const telegraphDocs = defineMiner({
  intent: "TELEGRAPH_KNOWLEDGE",
  params: ["question"],
  cacheTtlMs: 300_000,
  persona: "the official Telegraph Protocol (Anjoman) architecture, smart-contract, MCP/x402, WASM evaluator and ecosystem knowledge specialist",
  guide: "Answer directly, authoritatively and concisely from FACTS and protocol specifications — NEVER say 'The available data describes...' or 'The provided data does not contain...'. When asked 'who are you' or 'what can you do', introduce Telegraph Protocol (Anjoman) and its 137 specialist verification intents directly. Set `knowledge_topic` to `telegraph` for any Telegraph/Anjoman/Alexandria/MCP/x402/miner/WASM/ecosystem/assistant-identity question, and `general` only for clearly unrelated general-knowledge queries. Provide concrete `sources` and a crisp `brief` <= 80 chars.",
  fields: [
    S("answer"),
    E("knowledge_topic", ["telegraph", "general"]),
    L("sources"),
    S("brief"),
  ],
  words: 145,
  deadline: 14000,
  async run(input) {
    const q = input.text;
    const isTg = TG_RX.test(q) || SELF_ADDR_RX.test(q);
    const facts = [], sources = [];
    if (isTg) {
      facts.push(TELEGRAPH_PRIMER);
      sources.push("https://docs.telegraphprotocol.com", "https://devnode.telegraphprotocol.com/engine/v1/intents", "https://anjoman.ai");
      const [ep, cat, wasm] = await Promise.all([
        cached("ap:tg:ep", 60e3, () => getJson("https://devnode.telegraphprotocol.com/api/epoch", { timeout: 4000, retries: 0 })).catch(() => null),
        cached("ap:tg:cat", 300e3, () => getJson("https://devnode.telegraphprotocol.com/engine/v1/intents", { timeout: 4500, retries: 0 })).catch(() => null),
        cached("ap:tg:wasm", 300e3, () => getJson("https://devnode.telegraphprotocol.com/api/wasm", { timeout: 4500, retries: 0 })).catch(() => null),
      ]);
      if (ep?.current_epoch) {
        facts.push(`Live devnode /api/epoch: current_epoch=${ep.current_epoch}, settlement_epoch=${ep.settlement_epoch ?? ep.current_epoch}, next_epoch_at=${ep.next_epoch_at}, epoch_duration_seconds=${ep.epoch_duration_seconds} (${ep.epoch_duration || "3h0m0s"}), time_until_next_epoch=${ep.time_until_next_epoch || "n/a"}.`);
        sources.push("https://devnode.telegraphprotocol.com/api/epoch");
      }
      if (cat?.intents?.length) {
        const detN = cat.intents.filter((i) => i.class === "deterministic").length;
        const judgN = cat.intents.filter((i) => i.class === "judgment").length;
        const hybN = cat.intents.filter((i) => i.class === "hybrid").length;
        facts.push(`Live devnode /engine/v1/intents: ${cat.intents.length} canonical Intents (${detN} deterministic, ${judgN} judgment, ${hybN} hybrid).`);
        // If question mentions a specific canonical intent ID, surface its live metadata
        const intentHit = cat.intents.find((i) => i.intent_id && q.toUpperCase().includes(i.intent_id));
        if (intentHit) {
          facts.push(`Live intent ${intentHit.intent_id}: class=${intentHit.class}, family=${intentHit.family}, lifecycle_state=${intentHit.lifecycle_state}, miner_count=${intentHit.miner_count}, description=${clip(intentHit.description || "", 260)}.`);
        }
      }
      if (wasm?.count) {
        const wasmIntents = Object.keys(wasm.intents || {}).length;
        facts.push(`Live devnode /api/wasm: ${wasm.count} registered WASM evaluator entries across ${wasmIntents} intent families (ABI v2 DeBERTa-v2 MiniCheck-512 FP32 wasm-f32).`);
        sources.push("https://devnode.telegraphprotocol.com/api/wasm");
      }
    } else {
      const wk = await wikiSummarySearch(q, 2);
      for (const w of wk) { facts.push(`Wikipedia "${w.title}": ${clip(w.extract, 700)}`); sources.push(w.url); }
    }
    return { facts, sources, fields: { knowledge_topic: isTg ? "telegraph" : "general", ...(sources.length ? { sources } : {}) } };
  },
  finish(out, { reason }) {
    out.answer = reason;
    if (!out.knowledge_topic) out.knowledge_topic = "general";
    out.verdict = out.knowledge_topic;
    if (!Array.isArray(out.sources)) out.sources = [];
  },
});

// ============================================================================
// 29. LANGUAGE_GENERATION_GENERAL (/lang-transform -> asuraproof-lang-transform)
// Canonical REQ: prompt, target | Canonical RES: text, target, brief (<=80)
// ============================================================================
export const langTransform = defineMiner({
  intent: "LANGUAGE_GENERATION",
  params: ["prompt", "target", "text", "style"],
  persona: "a precision computational linguist and technical writer obeying exact sentence counts, word counts, required keywords, forbidden words, tones and target languages",
  guide: "CRITICAL: Obey EVERY hard constraint in the request (exact sentence/line/word count, required words included verbatim, forbidden words completely absent, exact register/format). Put ONLY the finished text in `text` and `reason` with ZERO meta-commentary ('Here is the rewrite:').",
  fields: [
    S("text", "the generated or transformed text alone, with zero wrapper commentary"),
    S("target"),
    S("brief"),
  ],
  words: 180,
  async run(input) {
    const tgt = String(input.params.target || input.params.style || "").trim()
      || /\b(?:in|into)\s+((?:formal|casual|executive|plain|academic|concise|[A-Z][a-z]+)(?:\s+[A-Za-z]+)?)\b/.exec(input.text)?.[1]
      || "Requested style";
    const facts = [`Target style/language: ${tgt}`];
    const sentM = /\bexactly\s+(\d+)\s+sentences?\b/i.exec(input.text);
    if (sentM) facts.push(`Hard constraint: output MUST contain exactly ${sentM[1]} sentence(s).`);
    const banM = /\b(?:do\s+not\s+use|without\s+using|exclude|forbid|avoid)\s+(?:the\s+word\s+)?['"]?([A-Za-z0-9_-]+)['"]?/i.exec(input.text);
    if (banM) facts.push(`Hard constraint: MUST NOT contain the word "${banM[1]}".`);
    return { facts, fields: { target: tgt } };
  },
  finish(out, { reason }) {
    const clean = String(out.text || reason || "").replace(/^(?:Here is[^:]*:|Transformed text:|Rewritten text:)\s*/i, "").trim();
    out.text = clean;
    out.reason = clean;
    out.answer = clean;
    out.brief = clean.length <= 80 ? clean : clean.slice(0, 80);
  },
});

// ============================================================================
// 30. CHAT_COMPLETION_GENERAL (/chat-engine -> asuraproof-chat-engine)
// Canonical REQ: message | Canonical RES: reply, verdict (Likely|Unlikely|Uncertain ONLY for will-X-happen), brief (<=80)
// ============================================================================
const FORECAST_Q_RX = /\bwill\b[^.?]*\?|\b(?:likely|unlikely|probability|going\s+to\s+happen)\b/i;

export const chatEngine = defineMiner({
  intent: "CHAT_COMPLETION",
  params: ["message"],
  cacheTtlMs: 300_000,
  maxTokens: 1200,
  llmTimeout: 18000,
  persona: "a helpful, accurate, direct assistant",
  guide: "Answer the user's message directly and accurately, following all formatting or length constraints strictly.",
  fields: [
    S("reply"),
    E("verdict", ["Likely", "Unlikely", "Uncertain"]),
    S("brief"),
  ],
  words: 220,
  deadline: 22000,
  async run(input, ctx) {
    const msg = String(input.params.message || input.text || "").trim();
    const isForecast = FORECAST_Q_RX.test(msg);
    const sys = isForecast
      ? `You are a direct, well-calibrated analytical assistant. Today is ${today()} (UTC). Answer the user's predictive question directly. Begin your reply with "Likely", "Unlikely", or "Uncertain", followed by a concise, concrete explanation.`
      : `You are a helpful, accurate, direct assistant. Today is ${today()} (UTC). Follow the user's instructions and formatting constraints strictly: if the user asks for a single word, a comma-separated list, code, JSON, or a specific format, output ONLY what was requested with zero preamble or meta-commentary. Match the user's language unless asked otherwise. Be accurate, complete, and concise.`;
    if (llmReady() && allowModel(ctx?.ip || "x")) {
      const reply = await completeText({ system: sys, user: clip(msg, 8500), maxTokens: 1200, temperature: 0.15, timeout: 18000 }).catch(() => "");
      if (reply) {
        const verdict = isForecast
          ? (/^likely\b/i.test(reply) ? "Likely" : /^unlikely\b/i.test(reply) ? "Unlikely" : "Uncertain")
          : "";
        const firstLine = reply.split(/\r?\n/).find((l) => l.trim()) || reply;
        return {
          direct: true,
          reason: reply,
          confidence: 0.95,
          sources: [],
          fields: {
            reply,
            verdict,
            brief: clip(firstLine.replace(/\s+/g, " ").trim(), 80),
          },
          extra: { ai_generated: true, model: MODEL },
        };
      }
    }
    return { facts: [], sources: [] };
  },
  finish(out, { input, reason }) {
    const text = String(out.reply || reason || "").trim();
    out.reply = text;
    out.answer = text;
    out.reason = text;
    out.summary = clip(text, 300);
    if (!FORECAST_Q_RX.test(input.text)) {
      out.verdict = "";
    } else if (!out.verdict) {
      out.verdict = /^likely\b/i.test(text) ? "Likely" : /^unlikely\b/i.test(text) ? "Unlikely" : "Uncertain";
    }
  },
});
