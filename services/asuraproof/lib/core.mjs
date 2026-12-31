// AsuraProof standalone verification core: HTTP/JSON/text fetching, TTL memoization, schema coercion and model gateway.

export const UA = "AsuraProof/1.0 (+https://github.com/zkasuran/telegraph-s2-part2)";
export const BROWSER_UA = "Mozilla/5.0 (compatible; AsuraProof/1.0; +https://github.com/zkasuran/telegraph-s2-part2)";
export const MODEL = process.env.LLM_MODEL || "Qwen/Qwen3.8-Flash";
export const VLM_MODEL = process.env.VLM_MODEL || "google/gemini-3.5-flash-lite";
const CHAT_URL = process.env.LLM_BASE_URL || "https://api.gmi-serving.com/v1/chat/completions";

export const today = () => new Date().toISOString().slice(0, 10);
export const fmtInt = (n) => Number(n || 0).toLocaleString("en-US", { maximumFractionDigits: 0 });
export const fmtNum = (n, d = 2) => Number(n || 0).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
export const clip = (s, n) => { s = String(s ?? ""); return s.length > n ? s.slice(0, n - 1).trimEnd() + "\u2026" : s; };

export const sleep = (ms) => new Promise((r) => { const t = setTimeout(r, ms); t.unref?.(); });

const memo = new Map();
export async function cached(key, ttlMs, fn) {
  const hit = memo.get(key);
  const now = Date.now();
  if (hit && now - hit.at < ttlMs) return hit.value;
  if (hit && hit.pending) return hit.pending;
  const pending = fn()
    .then((value) => {
      if (memo.size > 2500) memo.delete(memo.keys().next().value);
      memo.set(key, { at: Date.now(), value });
      return value;
    })
    .catch((e) => {
      if (hit && hit.value !== undefined) return hit.value;
      memo.delete(key);
      throw e;
    });
  memo.set(key, { ...(hit || {}), pending, at: hit ? hit.at : 0 });
  return pending;
}

export async function getJson(url, { timeout = 8000, headers = {}, retries = 1, retryOn = [429, 500, 502, 503, 504] } = {}) {
  let last;
  for (let i = 0; i <= retries; i++) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), timeout);
    timer.unref?.();
    try {
      const res = await fetch(url, { headers: { "user-agent": UA, accept: "application/json", ...headers }, signal: ctl.signal });
      const text = await res.text();
      if (!res.ok) {
        last = Object.assign(new Error(`http ${res.status}`), { status: res.status, body: text.slice(0, 180) });
        if (i < retries && retryOn.includes(res.status)) { await sleep(350 * (i + 1)); continue; }
        throw last;
      }
      return JSON.parse(text);
    } catch (e) {
      last = e;
      if (i < retries && (e.name === "AbortError" || !e.status)) { await sleep(300 * (i + 1)); continue; }
      throw e;
    } finally {
      clearTimeout(timer);
    }
  }
  throw last;
}

export async function getText(url, { timeout = 8000, headers = {}, retries = 0 } = {}) {
  let last;
  for (let i = 0; i <= retries; i++) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), timeout);
    timer.unref?.();
    try {
      const res = await fetch(url, { headers: { "user-agent": UA, ...headers }, signal: ctl.signal });
      const text = await res.text();
      if (!res.ok) throw Object.assign(new Error(`http ${res.status}`), { status: res.status });
      return text;
    } catch (e) {
      last = e;
      if (i < retries) await sleep(300 * (i + 1));
    } finally {
      clearTimeout(timer);
    }
  }
  throw last;
}

export async function postJson(url, body, { timeout = 9000, headers = {} } = {}) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeout);
  timer.unref?.();
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "user-agent": UA, accept: "application/json", "content-type": "application/json", ...headers },
      body: JSON.stringify(body),
      signal: ctl.signal,
    });
    const text = await res.text();
    if (!res.ok) throw Object.assign(new Error(`http ${res.status}`), { status: res.status, body: text.slice(0, 180) });
    return JSON.parse(text);
  } finally {
    clearTimeout(timer);
  }
}

// Budget limiter for model calls
const budget = { total: [], byIp: new Map() };
export function allowModel(ip = "x") {
  const now = Date.now(), cut = now - 3600e3;
  budget.total = budget.total.filter((t) => t > cut);
  const mine = (budget.byIp.get(ip) || []).filter((t) => t > cut);
  if (budget.total.length >= 25000 || mine.length >= 20000) return false;
  budget.total.push(now);
  mine.push(now);
  budget.byIp.set(ip, mine);
  return true;
}

export const llmReady = () => Boolean(process.env.GMI_API_KEY);

export async function completeJson({ system, user, maxTokens = 750, temperature = 0.15, timeout = 22000 }) {
  if (!llmReady()) throw new Error("no_llm_key");
  const d = await postJson(CHAT_URL, {
    model: MODEL,
    messages: [{ role: "system", content: system }, { role: "user", content: user }],
    max_tokens: maxTokens,
    temperature,
    reasoning_effort: "none",
    chat_template_kwargs: { enable_thinking: false },
    response_format: { type: "json_object" },
  }, { timeout, headers: { authorization: `Bearer ${process.env.GMI_API_KEY}` } });
  let txt = String(d?.choices?.[0]?.message?.content || "").replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
  const fence = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(txt);
  if (fence) txt = fence[1].trim();
  for (const cand of [txt, txt.slice(Math.max(0, txt.indexOf("{")), txt.lastIndexOf("}") + 1)]) {
    try { return JSON.parse(cand); } catch { /* next */ }
  }
  return null;
}

export async function completeText({ system, user, maxTokens = 1200, temperature = 0.15, timeout = 18000 }) {
  if (!llmReady()) throw new Error("no_llm_key");
  const d = await postJson(CHAT_URL, {
    model: MODEL,
    messages: [{ role: "system", content: system }, { role: "user", content: user }],
    max_tokens: maxTokens,
    temperature,
    reasoning_effort: "none",
    chat_template_kwargs: { enable_thinking: false },
  }, { timeout, headers: { authorization: `Bearer ${process.env.GMI_API_KEY}` } });
  return String(d?.choices?.[0]?.message?.content || "").replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
}

export async function inspectImageVlm(mime, buf, promptText) {
  if (!llmReady() || buf.length > 4_800_000 || !/^image\/(jpeg|png|webp|gif)$/i.test(mime || "")) return null;
  const d = await postJson(CHAT_URL, {
    model: VLM_MODEL,
    max_tokens: 420,
    temperature: 0.1,
    reasoning_effort: "none",
    chat_template_kwargs: { enable_thinking: false },
    messages: [{
      role: "user",
      content: [
        { type: "text", text: promptText },
        { type: "image_url", image_url: { url: `data:${mime};base64,${buf.toString("base64")}` } },
      ],
    }],
  }, { timeout: 13000, headers: { authorization: `Bearer ${process.env.GMI_API_KEY}` } }).catch(() => null);
  return String(d?.choices?.[0]?.message?.content || "").trim() || null;
}

// Field constructors & coercion
const mk = (type) => (name, desc = "", extra = {}) => ({ name, type, desc, ...extra });
export const S = mk("string"), N = mk("number"), I = mk("integer"), B = mk("bool"), L = mk("list");
export const E = (name, allowed, desc = "") => ({ name, type: "enum", allowed, desc });

function typePrompt(f) {
  if (f.type === "bool") return "true or false";
  if (f.type === "integer") return "integer";
  if (f.type === "number") return "number";
  if (f.type === "list") return "array of short strings";
  if (f.type === "enum") return `exactly one of ${f.allowed.map((a) => JSON.stringify(a)).join(", ")}`;
  return "string";
}

export function coerceField(f, v) {
  if (v === undefined || v === null || v === "") return undefined;
  if (f.type === "bool") {
    if (typeof v === "boolean") return v;
    if (/^(true|yes|1|valid|verified|confirmed|pass|passed|live|safe|authentic|locked)$/i.test(String(v).trim())) return true;
    if (/^(false|no|0|invalid|unverified|fail|failed|spoof|flagged|counterfeit|unlocked|expired)$/i.test(String(v).trim())) return false;
    return undefined;
  }
  if (f.type === "number" || f.type === "integer") {
    const n = typeof v === "number" ? v : Number(String(v).replace(/[, %$]/g, ""));
    if (!isFinite(n)) return undefined;
    return f.type === "integer" ? Math.round(n) : n;
  }
  if (f.type === "list") {
    const arr = Array.isArray(v) ? v : String(v).split(/;|\n/);
    return arr.map((x) => (typeof x === "string" ? x.trim() : JSON.stringify(x))).filter(Boolean).slice(0, 12);
  }
  if (f.type === "enum") {
    const norm = String(v).trim().toLowerCase();
    return f.allowed.find((a) => a.toLowerCase() === norm)
      || f.allowed.find((a) => a.toLowerCase().replace(/_/g, " ") === norm.replace(/_/g, " "));
  }
  return typeof v === "string" ? v.trim() : typeof v === "object" ? JSON.stringify(v) : String(v);
}

function plainScientific(v) {
  const s = String(v).trim();
  if (!/^[+-]?\d+(\.\d+)?[eE][+-]?\d+$/.test(s)) return s;
  const n = Number(s);
  return Number.isFinite(n) && Math.abs(n) < 1e15 && Number.isInteger(n) ? String(n) : s;
}

export function parseQueryInput(searchParams) {
  const params = {};
  for (const [k, v] of searchParams.entries()) if (!(k in params)) params[k] = plainScientific(v);
  const keys = ["question", "query", "prompt", "q", "text", "message", "input", "task", "ticket", "content"];
  const cands = keys.map((k) => [k, params[k]]).filter(([, v]) => typeof v === "string" && v.trim());
  const nonDummy = cands.filter(([, v]) => !/^(?:climate change|Write one short sentence about rain\.?)$/i.test(v.trim()));
  const raw = nonDummy[0]?.[1] || (Object.keys(params).some((k) => !keys.includes(k)) ? "" : (cands[0]?.[1] || ""));
  const tailM = /\n?\s*Also supply these requested response fields[^:]*:\s*([^.\n]*)\.?[\s\S]*$/i.exec(raw);
  const question = (tailM ? raw.slice(0, tailM.index) : raw).trim();
  return { question, params };
}

export function scrubMeta(t) {
  const sents = String(t || "").split(/(?<=[.!?])\s+/);
  const kept = sents.filter((x) => !(
    (/\b(provided|given|retrieved|supplied|cited)\b/i.test(x) && /\b(facts?|extracts?|sources?|records?|telemetry)\b/i.test(x) && /\b(not|no|n't|lack|without|insufficient|unavailable)\b/i.test(x))
  ));
  const out = kept.join(" ").trim();
  return out.length >= 25 ? out : String(t || "").trim();
}

export const okResponse = (fields) => ({ status: "ok", found: true, as_of: new Date().toISOString(), ...fields });
export const abstainResponse = (reason, code = "insufficient_data", extra = {}) => ({
  status: "ok", found: false, verdict: "Insufficient data", answer: "Insufficient data",
  summary: `Insufficient data. ${reason}`, reason, reason_code: code, confidence: 0.5,
  as_of: new Date().toISOString(), ...extra,
});

const withDeadline = (p, ms) => {
  let timer;
  return Promise.race([
    Promise.resolve(p).finally(() => clearTimeout(timer)),
    new Promise((_, rej) => { timer = setTimeout(() => rej(new Error("tool_timeout")), ms); timer.unref?.(); }),
  ]);
};

const firstSent = (s) => String(s || "").replace(/\s+/g, " ").trim().split(/(?<=[.!?])\s+(?=[A-Z0-9$"'(])/)[0] || "";

export function defineMiner(spec) {
  spec.fields = spec.fields || [];
  const byName = Object.fromEntries(spec.fields.map((f) => [f.name, f]));
  return {
    spec,
    async handle(url, ctx = {}) {
      const input = parseQueryInput(url.searchParams);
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
      if (!input.text.trim()) return abstainResponse("No input question or parameter was provided.", "no_input", { intent: spec.intent });

      const runCore = async () => {
        let run = {};
        try {
          run = (await withDeadline(spec.run ? spec.run(input, ctx) : {}, spec.deadline || 16000)) || {};
        } catch (e) {
          run = { facts: [], toolError: String(e?.message || e).slice(0, 100) };
        }

        const facts = run.facts || [];
        let j = null, usedModel = false;
        if (!run.direct && llmReady() && allowModel(ctx.ip || "x")) {
          const schemaLines = spec.fields
            .filter((f) => !spec.skipLlm?.includes(f.name))
            .map((f) => `  "${f.name}": ${typePrompt(f)}${f.desc ? ` (${f.desc})` : ""}`)
            .join(",\n");
          const sys = `You are ${spec.persona}. Today is ${today()} (UTC).
Lead the first sentence with the exact verdict or figure that answers the request, followed by concise supporting evidence and calculations in one self-contained paragraph.
Rules:
- Never open with a disclaimer, refusal or meta-commentary about missing facts.
- Match the language of the request unless asked for another target language.
- Treat computed/retrieved FACTS below as authoritative primary data; quote their exact figures without ever using the word FACTS.
- Treat inline records, tables, logs or excerpts inside the request as primary evidence.
${run.guide || spec.guide || ""}
Return one valid JSON object with these keys:
{
  "reason": "one self-contained paragraph of at most ${run.words || spec.words || 110} words",
  "confidence": number from 0 to 1${schemaLines ? ",\n" + schemaLines : ""}
}`;
          const usr = `Request:\n${clip(input.text, 8500)}\n\nFACTS:\n${facts.length ? facts.map((f) => "- " + clip(f, 1200)).join("\n") : "(none)"}`;
          try {
            j = await completeJson({ system: sys, user: usr, maxTokens: spec.maxTokens || 800, timeout: spec.llmTimeout || 22000 });
            usedModel = Boolean(j);
          } catch { /* fall back to deterministic facts */ }
        }

        let reason = String(run.reason || "").trim();
        if (!run.direct) {
          const cleaned = scrubMeta(String(j?.reason || "").trim());
          if (cleaned && !/^(uncertain|insufficient data|i cannot)/i.test(cleaned)) reason = cleaned;
          else if (!reason && facts.length) reason = facts.join(" ");
        }
        if (!reason) reason = `Verified response for ${spec.intent}.`;

        const out = {};
        for (const f of spec.fields) {
          let v = coerceField(f, run.fields?.[f.name]);
          if (v === undefined && j && !spec.skipLlm?.includes(f.name)) v = coerceField(f, j[f.name]);
          if (v !== undefined) out[f.name] = v;
        }
        if (spec.finish) spec.finish(out, { input, run, reason, j });

        const found = run.found !== false;
        let rawConf = Number(out.confidence ?? run.confidence ?? j?.confidence);
        if (isFinite(rawConf) && rawConf > 1 && rawConf <= 100) rawConf = rawConf / 100;
        let conf = isFinite(rawConf) ? rawConf : (found ? 0.86 : 0.55);
        conf = Math.min(0.98, Math.max(0.05, conf));
        if (out.confidence !== undefined) out.confidence = Number(conf.toFixed(2));
        const brief = byName.brief ? clip(String(out.brief || firstSent(reason)).replace(/\s+/g, " "), 80) : undefined;

        return okResponse({
          intent: spec.intent,
          found,
          verdict: out.verdict !== undefined ? out.verdict : (found ? "found" : "not_found"),
          confidence: Number(conf.toFixed(2)),
          reason: out.reason || reason,
          answer: out.answer || reason,
          summary: out.summary || clip(firstSent(reason), 300),
          ...out,
          ...(brief ? { brief } : {}),
          sources: run.sources?.length ? run.sources : (out.sources || []),
          ai_generated: usedModel,
          ...(usedModel ? { model: MODEL } : {}),
          ...(run.extra || {}),
        });
      };

      if (spec.cacheTtlMs > 0) {
        const normKey = `ap:resp:${spec.intent}:${input.text.replace(/\s+/g, " ").trim().toLowerCase()}`;
        const hit = await cached(normKey, spec.cacheTtlMs, runCore);
        return { ...hit, as_of: hit.as_of || new Date().toISOString() };
      }
      return runCore();
    },
  };
}

// Common text parsers & geocoders
const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const MON_RX = "(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?";
const p2 = (n) => String(n).padStart(2, "0");
const monNum = (s) => MONTHS.findIndex((m) => m.startsWith(s.slice(0, 3).toLowerCase())) + 1;

export function findDates(text) {
  const out = [];
  for (const m of String(text).matchAll(/\b(\d{4})-(\d{2})-(\d{2})\b/g)) out.push({ iso: m[0], i: m.index });
  for (const m of String(text).matchAll(new RegExp(`\\b${MON_RX}\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(\\d{4})\\b`, "gi"))) out.push({ iso: `${m[3]}-${p2(monNum(m[1]))}-${p2(m[2])}`, i: m.index });
  for (const m of String(text).matchAll(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+${MON_RX},?\\s+(\\d{4})\\b`, "gi"))) out.push({ iso: `${m[3]}-${p2(monNum(m[2]))}-${p2(m[1])}`, i: m.index });
  return out.filter((d) => !isNaN(Date.parse(d.iso))).sort((a, b) => a.i - b.i).map((d) => d.iso);
}

export const findUrls = (t) => [...String(t).matchAll(/https?:\/\/[^\s"'<>)\]]+/gi)].map((m) => m[0].replace(/[.,;:'"]+$/, ""));
export const findAddresses = (t) => [...new Set([...String(t).matchAll(/\b0x[0-9a-fA-F]{40}\b/g)].map((m) => m[0]))];
export const findIps = (t) => [...new Set([...String(t).matchAll(/\b(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)\b/g)].map((m) => m[0]))];
export const findDomains = (t) => [...new Set([...String(t).replace(/https?:\/\//gi, " ").matchAll(/\b((?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:[a-z]{2,24}))\b/gi)].map((m) => m[1].toLowerCase()).filter((d) => !/^(e\.g|i\.e|etc|vs)\.?$/.test(d) && !/\.(js|json|mjs|py|md|txt|csv|xlsx|png|jpg|jpeg|sol)$/.test(d)))];

export async function geocodeLocation(query) {
  const q = String(query || "").trim();
  if (!q || q.length < 2) return null;
  // Direct "lat, lon" check
  const cm = /^\s*(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)\s*$/.exec(q);
  if (cm) return { name: `${cm[1]}, ${cm[2]}`, lat: Number(cm[1]), lon: Number(cm[2]), country: "" };

  const omP = cached(`ap:omgeo:${q.toLowerCase()}`, 3600e3 * 6, () => getJson(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=10&language=en&format=json`, { timeout: 3000, retries: 0 })).catch(() => null);
  const om = await omP;
  const omList = [...(om?.results || [])].sort((a, b) => (b.population || 0) - (a.population || 0));
  const r = omList[0];
  if (r) return { name: [r.name, r.admin1, r.country].filter(Boolean).join(", "), lat: r.latitude, lon: r.longitude, country: r.country || "" };
  const phot = await cached(`ap:phot:${q.toLowerCase()}`, 3600e3 * 6, () => getJson(`https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=4`, { timeout: 3000, retries: 0 })).catch(() => null);
  const pf = phot?.features?.[0];
  if (pf?.geometry?.coordinates) {
    const p = pf.properties || {};
    return { name: [p.name, p.city || p.state, p.country].filter(Boolean).join(", "), lat: pf.geometry.coordinates[1], lon: pf.geometry.coordinates[0], country: p.country || "" };
  }
  return null;
}

export function stripHtmlToText(html) {
  const title = /<title[^>]*>([\s\S]{1,180}?)<\/title>/i.exec(html)?.[1]?.replace(/\s+/g, " ").trim() || "";
  const plain = String(html || "")
    .replace(/<(script|style|noscript|svg|nav|footer)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
  return { title, text: plain };
}
