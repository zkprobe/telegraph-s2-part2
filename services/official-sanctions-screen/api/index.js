import { loadSearch } from "../lib/load.mjs";
import { screen, compact } from "../lib/answer.mjs";
import { maritimeWalletAudit } from "../lib/maritime_wallet.mjs";

export const config = { maxDuration: 30 };

const SCREEN_CACHE = new Map();
const SCREEN_CACHE_TTL_MS = 300_000;

let SEARCH = null;
function search() {
  if (!SEARCH) {
    const t0 = Date.now();
    const { S, via } = loadSearch(new URL("../data/", import.meta.url));
    SEARCH = S;
    console.log(JSON.stringify({ boot_ms: Date.now() - t0, via, entries: S.entries.length }));
  }
  return SEARCH;
}

function pick(obj, keys) {
  for (const k of keys) {
    const v = obj?.[k];
    if (v !== undefined && v !== null && String(v).trim() !== "") return Array.isArray(v) ? v.join(" ") : String(v);
  }
  return "";
}

async function readBody(req) {
  if (req.body && typeof req.body === "object") return req.body;
  if (typeof req.body === "string" && req.body) { try { return JSON.parse(req.body); } catch { return { name: req.body }; } }
  return {};
}

export default async function handler(req, res) {
  const t0 = Date.now();
  const url = new URL(req.url, "https://x.test");
  const route = (url.searchParams.get("__sanc_route") || url.searchParams.get("route") || url.pathname).replace(/^\/?(api\/)?(index)?/, "").replace(/^\/+|\/+$/g, "");
  url.searchParams.delete("__sanc_route");
  url.searchParams.delete("route");
  res.statusCode = 200;
  res.setHeader("content-type", "application/json; charset=utf-8");
  res.setHeader("cache-control", "no-store");
  let out;
  try {
    const S = search();
    if (route === "health" || route === "") {
      out = { ok: true, service: "official-sanctions-screen", index_built: S.built_at, entries: S.entries.length, lists: S.lists.map((L) => ({ list: L.name, published: L.published, records: L.records })) };
    } else if (route === "lists") {
      out = { lists: S.lists.map((L) => ({ code: L.code, list: L.name, full_name: L.full, authority: L.authority, published: L.published, records: L.records, source: L.url, licence: L.licence, ...(L.note ? { note: L.note } : {}) })) };
    } else if (route === "screen" || route === "compact" || route === "maritime-wallet-audit") {
      const q = Object.fromEntries(url.searchParams.entries());
      const body = req.method === "POST" ? await readBody(req) : {};
      const src = { ...q, ...body };
      const input = {
        name: pick(src, ["name", "entity_name", "full_name", "subject_name", "entity", "party", "subject", "target", "address", "wallet", "q", "counterparty"]),
        question: pick(src, ["question", "query", "prompt", "text", "request"]),
        dob: pick(src, ["dob", "date_of_birth", "birth_date", "birth_year", "birthDate", "dateOfBirth"]),
        country: pick(src, ["country", "nationality", "jurisdiction", "citizenship", "country_code"]),
      };
      if (!input.name && !input.question) {
        out = { answer: "No name was given. Send name=<person, company, vessel or wallet address>.", brief: "No name given", label: "REVIEW", matched: false, match_score: 0, confidence: 0, name: "", matches: [], lists: [] };
        if (route !== "screen") out = compact(out);
      } else if (route === "maritime-wallet-audit") {
        out = await maritimeWalletAudit(S, input);
      } else {
        const cacheKey = `${route}|${input.name}|${input.question}|${input.dob}|${input.country}`.replace(/\s+/g, " ").trim().toLowerCase();
        const hit = SCREEN_CACHE.get(cacheKey);
        const now = Date.now();
        if (hit && now - hit.at < SCREEN_CACHE_TTL_MS) {
          out = hit.value;
        } else {
          out = screen(S, input);
          if (route === "compact") out = compact(out);
          if (SCREEN_CACHE.size > 2000) SCREEN_CACHE.delete(SCREEN_CACHE.keys().next().value);
          SCREEN_CACHE.set(cacheKey, { at: now, value: out });
        }
      }
      console.log(JSON.stringify({ route, m: req.method, ms: Date.now() - t0, name: (input.name || "").slice(0, 120), q: (input.question || "").slice(0, 160), label: out.label, matched: out.matched, score: out.match_score, n: out.matches?.length, ua: String(req.headers["user-agent"] || "").slice(0, 40) }));
    } else {
      out = { error: "unknown_route", routes: ["/screen", "/compact", "/maritime-wallet-audit", "/lists", "/health"] };
    }
  } catch (e) {
    out = { answer: "The screening service could not complete this request.", brief: "Service error", label: "REVIEW", matched: false, match_score: 0, confidence: 0, error: String(e?.message || e).slice(0, 160) };
    console.log(JSON.stringify({ route, error: out.error }));
  }
  res.end(JSON.stringify(out));
}
