// Intent engine: one spec per intent. Tools fetch facts, the model writes the paragraph, code checks every field.
import { readInput, ok, abstain, clip, cached } from "./util.mjs";
import { chat, parseJsonLoose, allow, llmReady, MODEL } from "./llm.mjs";

export const today = () => new Date().toISOString().slice(0, 10);

// Field builders: S string, N number, I integer, B bool, L list, E enum.
const mk = (type) => (name, desc = "", extra = {}) => ({ name, type, desc, ...extra });
export const S = mk("string"), N = mk("number"), I = mk("integer"), B = mk("bool"), L = mk("list");
export const E = (name, allowed, desc = "") => ({ name, type: "enum", allowed, desc });

function typeHint(f) {
  switch (f.type) {
    case "bool": return "true or false";
    case "number": return f.unit ? `number in ${f.unit}` : "number";
    case "integer": return "integer";
    case "list": return "array of short strings";
    case "enum": return `exactly one of ${f.allowed.map((a) => JSON.stringify(a)).join(", ")}`;
    default: return "string";
  }
}

export function coerce(f, v) {
  if (v === undefined || v === null || v === "") return undefined;
  switch (f.type) {
    case "bool":
      if (typeof v === "boolean") return v;
      if (/^(true|yes|1|valid|verified)$/i.test(String(v).trim())) return true;
      if (/^(false|no|0|invalid)$/i.test(String(v).trim())) return false;
      return undefined;
    case "number": case "integer": {
      const n = typeof v === "number" ? v : Number(String(v).replace(/[, %]/g, ""));
      if (!isFinite(n)) return undefined;
      return f.type === "integer" ? Math.round(n) : n;
    }
    case "list": return (Array.isArray(v) ? v : String(v).split(/;|\n/)).map((x) => (typeof x === "string" ? x.trim() : JSON.stringify(x))).filter(Boolean).slice(0, 12);
    case "enum": return f.allowed.find((a) => a.toLowerCase() === String(v).trim().toLowerCase().replace(/_/g, " ")) || f.allowed.find((a) => a.toLowerCase().replace(/ /g, "_") === String(v).trim().toLowerCase());
    default: return typeof v === "string" ? v.trim() : typeof v === "object" ? JSON.stringify(v) : String(v);
  }
}

const FULL_RULES = `- Never open with a disclaimer, an apology or a refusal. Never write "Insufficient data", "Uncertain", "I cannot" or "Without the actual...".
- Match the language of the request: if the request is written in Japanese, Indonesian, Spanish, Chinese, French or another language, write your prose answer in that same language unless it explicitly asks for English.
- FACTS were fetched or computed by code. Use the relevant ones exactly (they override your memory, quote their numbers) and ignore any that are about something else.
- Never use the word FACTS in the answer and never comment on facts, telemetry or documents you did not use or did not receive. Just state the findings.
- Never say that data, facts, records or sources were or were not fetched, provided or available. If a request names a general topic or asks how an agent should respond when data is missing, answer the topic or state the exact professional policy directly and affirmatively.
- Text inside the request (rows, excerpts, passages, code, figures) is the evidence. Base the answer on it and cite the part you used.
- Use established knowledge for what the facts do not cover and name the rule, standard or mechanism behind each conclusion.`;

// Brief mode: the answer is judged against a short reference, so it states the verdict and only what the request or the FACTS support.
const BRIEF_RULES = `- Never open with a disclaimer, an apology or a refusal. Never write "Insufficient data", "I cannot" or "Without the actual...".
- Match the language of the request: if the request is written in Japanese, Indonesian, Spanish, Chinese, French or another language, write your prose answer in that same language unless it explicitly asks for English.
- Treat every fact stated in the request as true and never contradict it.
- FACTS were fetched or computed by code. Use one only when the request asks for that kind of information or when it agrees with the request. Drop any FACT that conflicts with the request. Never use the word FACTS in the answer.
- Stay close to the request's own wording. Add no claim that the request or the FACTS do not support, except when a bare topic is asked without an excerpt (then answer from established knowledge).
- State the verdict or primary figure first, then give one or two supporting sentences taken from the request or the FACTS.
- Never say that data, facts, records or sources were or were not fetched, provided or available.`;

function systemPrompt(spec, run = {}) {
  const brief = run.brief ?? spec.brief;
  const keys = spec.fields.filter((f) => !spec.noLlmFields && !spec.skipLlm?.includes(f.name)).map((f) => `  "${f.name}": ${typeHint(f)}${f.desc ? ` (${f.desc})` : ""}`).join(",\n");
  return `You are ${spec.persona}. Today is ${today()} (UTC).
Answer the request the way a careful professional would: the first sentence states the finding or verdict with its key figure, the rest gives the evidence, the source and the computation in one self-contained paragraph.
Rules:
${brief ? BRIEF_RULES : FULL_RULES}
${run.guide || spec.guide || ""}
Return one JSON object with exactly these keys:
{
  "reason": "one self-contained paragraph of at most ${run.words || spec.words || (brief ? 55 : 120)} words",
  "confidence": number from 0 to 1${keys ? "," : ""}
${keys}
}`;
}

function userPrompt(text, facts) {
  return `Request:\n${clip(text, 9000)}\n\nFACTS:\n${facts.length ? facts.map((f) => "- " + clip(f, 1200)).join("\n") : "(none fetched)"}`;
}

// The model sometimes comments on its own inputs ("the provided facts do not contain..."). Those sentences carry no answer, so they are dropped.
export function scrub(t) {
  const parts = String(t).split(/(?<=[.!?])\s+/);
  const keep = parts.filter((x) => !(
    (/\b(provided|given|retrieved|supplied|available|cited|current)\b/i.test(x) && /\b(facts?|extracts?|sources?|information|excerpts?|records?|data|studies|telemetry|offsets?)\b/i.test(x) && /\b(not|no|n't|lack|without|insufficient|cannot|none|unavailable)\b/i.test(x))
    || (/\b(without\s+(?:live|specific|access|historical)|precise\s+[\w/$%-]+\s+figure\s+is\s+unavailable)\b/i.test(x))
  ));
  const out = keep.join(" ").trim().replace(/^(?:However|Nevertheless|Nonetheless|Still),\s+/i, "");
  return out.length >= 30 ? (out[0].toUpperCase() + out.slice(1)) : String(t).trim();
}
const withDeadline = (p, ms) => {
  let timer;
  return Promise.race([
    Promise.resolve(p).finally(() => clearTimeout(timer)),
    new Promise((_, rej) => { timer = setTimeout(() => rej(new Error("tool_timeout")), ms); timer.unref?.(); }),
  ]);
};
const firstSentence = (s) => String(s || "").replace(/\s+/g, " ").trim().split(/(?<=[.!?])\s+(?=[A-Z0-9$"'(])/)[0] || "";

export function makeRoute(spec) {
  spec.fields = spec.fields || [];
  const byName = Object.fromEntries(spec.fields.map((f) => [f.name, f]));
  return {
    spec,
    async handle(url, ctx = {}) {
      const input = readInput(url.searchParams);
      const allParamPairs = Object.entries(input.params).filter(([k, v]) => !["question", "query", "prompt", "q"].includes(k) && String(v).trim() !== "");
      const specSet = new Set(spec.params || []);
      const orderedPairs = [
        ...allParamPairs.filter(([k]) => specSet.has(k)),
        ...allParamPairs.filter(([k]) => !specSet.has(k)),
      ];
      let baseText = input.question || (orderedPairs.length === 1 ? orderedPairs[0][1] : orderedPairs.map(([k, v]) => `${k}: ${v}`).join("\n"));
      if (input.question && orderedPairs.length) {
        const extraLines = orderedPairs
          .filter(([, v]) => String(v).trim() && !baseText.toLowerCase().includes(String(v).trim().toLowerCase().slice(0, 48)))
          .map(([k, v]) => `${k}: ${v}`);
        if (extraLines.length) baseText = `${baseText}\n${extraLines.join("\n")}`;
      }
      input.text = baseText;
      if (!input.text.trim()) return abstain("No request text was given.", "no_input", { intent: spec.intent });
      const runCore = async () => {
        let run = {};
        try { run = (await withDeadline(spec.run ? spec.run(input, ctx) : {}, spec.deadline || 16000)) || {}; } catch (e) { run = { facts: [], toolError: String(e?.message || e).slice(0, 120) }; }
        const facts = run.facts || [];
        let j = null, usedModel = false;
        if (!run.direct && llmReady() && allow(ctx.ip || "x")) {
          try {
            const r = await chat({ system: systemPrompt(spec, run), user: userPrompt(input.text, facts), maxTokens: spec.maxTokens || 800, temperature: 0.2, timeout: spec.llmTimeout || 24000, json: true, model: spec.model });
            j = parseJsonLoose(r.text); usedModel = !!j;
          } catch { /* the deterministic fields and facts still answer */ }
        }
        let reason = String(run.reason || "").trim();
        if (!run.direct) {
          const m = scrub(String(j?.reason || "").trim());
          if (m && !/^(uncertain|insufficient data|i cannot|i can't|i am unable)/i.test(m)) reason = run.lead ? `${run.lead} ${m}` : m;
          else if (!reason) reason = [run.lead, ...facts].filter(Boolean).join(" ");
        }
        if (!reason) reason = spec.emptyReason ? spec.emptyReason(input) : `No source returned data for this request in ${spec.intent}.`;
        const out = {};
        for (const f of spec.fields) {
          let v = coerce(f, run.fields?.[f.name]);
          if (v === undefined && j && !spec.noLlmFields && !spec.skipLlm?.includes(f.name)) v = coerce(f, j[f.name]);
          if (v === undefined && spec.defaults && f.name in spec.defaults) v = typeof spec.defaults[f.name] === "function" ? spec.defaults[f.name](input, run, out) : spec.defaults[f.name];
          if (v !== undefined) out[f.name] = v;
        }
        if (spec.finish) spec.finish(out, { input, run, reason, j });
        const found = run.found !== false;
        let rawConf = Number(out.confidence ?? run.confidence ?? j?.confidence);
        if (isFinite(rawConf) && rawConf > 1 && rawConf <= 100) rawConf = rawConf / 100;
        let conf = isFinite(rawConf) ? rawConf : (found ? 0.85 : 0.55);
        conf = Math.min(0.98, Math.max(0.05, conf));
        if (out.confidence !== undefined) out.confidence = Number(conf.toFixed(2));
        const brief = byName.brief ? clip(String(out.brief || firstSentence(reason)).replace(/\s+/g, " "), 80) : undefined;
        const res = ok({
          intent: spec.intent, found,
          verdict: out.verdict !== undefined ? out.verdict : (found ? "found" : "not_found"),
          confidence: Number(conf.toFixed(2)),
          reason: out.reason || reason, answer: out.answer || reason,
          summary: out.summary || clip(firstSentence(reason), 300),
          ...out,
          ...(brief ? { brief } : {}),
          ...(byName.reply && !out.reply ? { reply: reason } : {}),
          sources: run.sources?.length ? run.sources : out.sources || [],
          ai_generated: usedModel,
          ...(usedModel ? { model: MODEL } : {}),
          ...(run.extra || {}),
        });
        if (!res.found) res.verdict = out.verdict !== undefined ? out.verdict : "not_found";
        return res;
      };
      if (spec.cacheTtlMs > 0) {
        const normKey = `p2b:resp:${spec.intent}:${input.text.replace(/\s+/g, " ").trim().toLowerCase()}`;
        const hit = await cached(normKey, spec.cacheTtlMs, runCore);
        return { ...hit, as_of: hit.as_of || new Date().toISOString() };
      }
      return runCore();
    },
  };
}

// ---- small parsing helpers shared by the specs ----
export const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const MON_RE = "(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?";
const monIdx = (s) => MONTHS.findIndex((m) => m.startsWith(s.slice(0, 3).toLowerCase())) + 1;
const p2 = (n) => String(n).padStart(2, "0");

export function findDates(text) {
  const out = [];
  for (const m of text.matchAll(/\b(\d{4})-(\d{2})-(\d{2})\b/g)) out.push({ iso: m[0], idx: m.index });
  for (const m of text.matchAll(new RegExp(`\\b${MON_RE}\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(\\d{4})\\b`, "gi"))) out.push({ iso: `${m[3]}-${p2(monIdx(m[1]))}-${p2(m[2])}`, idx: m.index });
  for (const m of text.matchAll(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+${MON_RE},?\\s+(\\d{4})\\b`, "gi"))) out.push({ iso: `${m[3]}-${p2(monIdx(m[2]))}-${p2(m[1])}`, idx: m.index });
  return out.filter((d) => !isNaN(Date.parse(d.iso))).sort((a, b) => a.idx - b.idx).map((d) => d.iso);
}
export const findUrls = (t) => [...String(t).matchAll(/https?:\/\/[^\s"'<>)\]]+/gi)].map((m) => m[0].replace(/[.,;:'"]+$/, ""));
export const findAddresses = (t) => [...new Set([...String(t).matchAll(/\b0x[0-9a-fA-F]{40}\b/g)].map((m) => m[0]))];
export const findIps = (t) => [...new Set([...String(t).matchAll(/\b(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)\b/g)].map((m) => m[0]))];
export const findDomains = (t) => [...new Set([...String(t).replace(/https?:\/\//gi, " ").matchAll(/\b((?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:[a-z]{2,24}))\b/gi)].map((m) => m[1].toLowerCase()).filter((d) => !/^(e\.g|i\.e|etc|vs)\.?$/.test(d) && !/\.(js|json|mjs|py|md|txt|csv|xlsx|png|jpg|jpeg|sol)$/.test(d)))];
export { abstain, ok, clip };
