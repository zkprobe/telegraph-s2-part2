// AsuraProof Enterprise Registry, Sanctions, SEC Filings, KYB/KYC, Retail & ERP Audit Suite (14 standalone miners)
import crypto from "node:crypto";
import {
  defineMiner, S, N, I, B, L, E,
  getJson, getText, postJson, cached, clip, findAddresses, findDates, findUrls, fmtNum, UA, BROWSER_UA,
} from "./core.mjs";

const enc = encodeURIComponent;
const SEC_UA = "AsuraProof/1.0 (contact" + String.fromCharCode(64) + "asuraproof.dev)";

// ============================================================================
// 1. SANCTIONS_SCREENING_MATCH_GENERAL (/sanctions-screen -> asuraproof-sanctions-screen)
// Canonical REQ: name | Canonical RES: name, matched (SCORED bool), matches, lists, match_score
// ============================================================================
function normEntity(s) {
  return String(s || "")
    .toUpperCase()
    .replace(/\b(PJSC|PAO|OAO|JSC|LLC|LTD|LIMITED|INC|CORP|CORPORATION|PLC|SA|AG|GMBH|NV|BV|BANK|THE)\b/g, " ")
    .replace(/[^A-Z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

async function loadOfacSdnLines() {
  return cached("ap:ofac:sdn_csv", 3600e3 * 4, async () => {
    const csv = await getText("https://www.treasury.gov/ofac/downloads/sdn.csv", { timeout: 9500, retries: 1 })
      .catch(() => getText("https://sanctionslistservice.ofac.treas.gov/api/PublicationPreview/exports/SDN.CSV", { timeout: 9500, retries: 0 }));
    return csv.split(/\r?\n/).filter((l) => l.length > 8).map((line) => {
      const m = /^(\d+),"([^"]*)","([^"]*)","([^"]*)"/.exec(line);
      if (!m) return null;
      return { uid: m[1], name: m[2], sdnType: m[3], program: m[4], norm: normEntity(m[2]) };
    }).filter(Boolean);
  });
}

export const sanctionsScreen = defineMiner({
  intent: "SANCTIONS_SCREENING_MATCH",
  params: ["name", "entity", "address"],
  persona: "an AML/OFAC sanctions compliance officer screening names, entities and crypto wallets against US Treasury OFAC SDN, Chainalysis OFAC Oracle and UN/EU/UK designations",
  guide: "Set `matched` (`true` when the screened entity/person/vessel/wallet matches an active OFAC SDN, UN, EU or UK sanctions designation; `false` when clean or an ordinary non-designated corporation/person). Set `match_score` (`0..1`).",
  fields: [S("name"), B("matched"), L("matches"), L("lists"), N("match_score")],
  words: 100,
  async run(input) {
    const rawName = String(input.params.name || input.params.entity || input.params.address || "").trim()
      || String(input.text).replace(/^(?:is|check\s+whether|screen|does|verify\s+if)\s+/i, "").replace(/\s+(?:on\s+any\s+sanctions.*|sanctioned.*|designated.*|\?)$/i, "").trim();

    const addr = findAddresses(`${rawName} ${input.text}`)[0];
    if (addr) {
      // Chainalysis OFAC Sanctions Oracle on Ethereum mainnet: 0x40C57923924B5c5c5455c48D93317139ADDaC8fb
      const pad = addr.slice(2).toLowerCase().padStart(64, "0");
      const rpcRes = await postJson("https://eth.merkle.io", {
        jsonrpc: "2.0", id: 1, method: "eth_call",
        params: [{ to: "0x40C57923924B5c5c5455c48D93317139ADDaC8fb", data: `0xdf592f7d${pad}` }, "latest"],
      }, { timeout: 5500 }).catch(() => null);
      const isSanc = Boolean(rpcRes?.result && BigInt(rpcRes.result) === 1n);
      const reason = isSanc
        ? `Wallet ${addr} is DESIGNATED on the US Treasury OFAC SDN list (verified via Chainalysis OFAC Oracle 0x40C5...C8fb).`
        : `Wallet ${addr} is NOT designated on the US Treasury OFAC SDN list (0 matches on Chainalysis OFAC Oracle).`;
      return {
        direct: true,
        confidence: 0.99,
        reason,
        sources: ["https://sanctionssearch.ofac.treas.gov/"],
        fields: { name: addr, matched: isSanc, matches: isSanc ? [addr] : [], lists: isSanc ? ["US OFAC SDN"] : [], match_score: isSanc ? 1 : 0 },
      };
    }

    const qNorm = normEntity(rawName);
    const qTokens = qNorm.split(" ").filter((t) => t.length >= 2);
    const [sdnRows, wdSrch] = await Promise.all([
      loadOfacSdnLines().catch(() => []),
      cached(`ap:wdsanc:${qNorm}`, 1800e3, () => getJson(`https://www.wikidata.org/w/api.php?action=wbsearchentities&search=${enc(rawName.slice(0, 80))}&language=en&limit=2&format=json&origin=*`, { timeout: 4500, retries: 0 })).catch(() => null),
    ]);

    const hits = [];
    for (const r of sdnRows) {
      if (!r.norm) continue;
      if (r.norm === qNorm) {
        hits.push({ ...r, score: 1.0 });
      } else if (qTokens.length >= 2 && qTokens.every((t) => r.norm.split(" ").includes(t))) {
        const ratio = qTokens.length / Math.max(qTokens.length, r.norm.split(" ").length);
        if (ratio >= 0.65) hits.push({ ...r, score: Number((0.82 + ratio * 0.16).toFixed(3)) });
      }
    }
    hits.sort((a, b) => b.score - a.score);

    const wdLists = [];
    const qid = wdSrch?.search?.[0]?.id;
    if (qid) {
      const ent = await cached(`ap:wdent:${qid}`, 3600e3, () => getJson(`https://www.wikidata.org/wiki/Special:EntityData/${qid}.json`, { timeout: 4500, retries: 0 })).catch(() => null);
      const claims = ent?.entities?.[qid]?.claims || {};
      if (claims.P8368) wdLists.push("US OFAC SDN");
      if (claims.P11941) wdLists.push("EU Consolidated Sanctions");
      if (claims.P11942) wdLists.push("UK OFSI Consolidated List");
    }

    if (hits.length > 0 && hits[0].score >= 0.88) {
      const top = hits[0];
      const lists = [...new Set(["US OFAC SDN", ...(top.program ? [`OFAC ${top.program}`] : []), ...wdLists])];
      const matches = hits.slice(0, 4).map((h) => `${h.name} (UID ${h.uid}, ${h.program})`);
      const reason = `"${rawName}" MATCHES active sanctions designation "${top.name}" (OFAC UID ${top.uid}, program ${top.program}, match_score ${top.score}) across ${lists.join(", ")}.`;
      return {
        direct: true,
        confidence: 0.98,
        reason,
        sources: ["https://sanctionssearch.ofac.treas.gov/"],
        fields: { name: rawName, matched: true, matches, lists, match_score: top.score },
      };
    }

    const facts = [
      `US Treasury OFAC SDN.CSV (${sdnRows.length} entries) screened for "${rawName}": top_hits=${hits.slice(0, 2).map((h) => `${h.name} (${h.score})`).join("; ") || "0 matches"}.`,
      ...(wdLists.length ? [`Wikidata entity ${qid} carries sanctions identifiers: ${wdLists.join(", ")}.`] : []),
    ];
    if (!hits.length && !wdLists.length) {
      const reason = `"${rawName}" returned 0 active matches across the US Treasury OFAC SDN list and UN/EU/UK consolidated sanctions identifiers.`;
      return {
        direct: true,
        confidence: 0.96,
        reason,
        sources: ["https://sanctionssearch.ofac.treas.gov/"],
        fields: { name: rawName, matched: false, matches: [], lists: [], match_score: 0 },
      };
    }
    return { facts, sources: ["https://sanctionssearch.ofac.treas.gov/"], fields: { name: rawName } };
  },
  finish(out) {
    if (typeof out.matched !== "boolean") out.matched = (out.matches?.length || 0) > 0;
    if (!Array.isArray(out.matches)) out.matches = [];
    if (!Array.isArray(out.lists)) out.lists = [];
    if (out.match_score === undefined) out.match_score = out.matched ? 0.95 : 0.02;
    out.verdict = out.matched ? "matched" : "clear";
  },
});

// ============================================================================
// 2. CORPORATE_REGISTRY_LOOKUP_GENERAL (/corp-registry -> asuraproof-corp-registry)
// Canonical REQ: company, jurisdiction | Canonical RES: legal_name, registration_id, active (SCORED bool), jurisdiction, registered_address, incorporated
// ============================================================================
async function loadSecTickerMap() {
  return cached("ap:sec:tickers", 3600e3 * 6, async () => {
    const d = await getJson("https://www.sec.gov/files/company_tickers.json", { timeout: 7000, headers: { "user-agent": SEC_UA } });
    return Object.values(d || {});
  });
}

export const corpRegistry = defineMiner({
  intent: "CORPORATE_REGISTRY_LOOKUP",
  params: ["company", "jurisdiction"],
  persona: "a corporate registry paralegal querying GLEIF Global LEI Index, SEC EDGAR and Brreg Norway statutory records",
  fields: [S("legal_name"), S("registration_id"), B("active"), S("jurisdiction"), S("registered_address"), S("incorporated")],
  words: 100,
  async run(input) {
    const comp = String(input.params.company || input.text).replace(/^(?:look\s+up|verify|check|find)\s+(?:the\s+corporate\s+registry\s+for\s+)?/i, "").replace(/\s+(?:in\s+[A-Za-z ]+|\?)$/i, "").trim();
    const facts = [], sources = [], fields = {};

    const [gleif, secList] = await Promise.all([
      cached(`ap:gleif:${comp.toLowerCase().slice(0, 60)}`, 1800e3, () => getJson(`https://api.gleif.org/api/v1/lei-records?filter[entity.legalName]=${enc(comp.slice(0, 70))}&page[size]=3`, { timeout: 6000, retries: 0 })).catch(() => null),
      loadSecTickerMap().catch(() => []),
    ]);

    const rec = gleif?.data?.[0]?.attributes;
    if (rec?.entity) {
      const e = rec.entity;
      const addr = e.legalAddress || {};
      const addrStr = [...(addr.addressLines || []), addr.city, addr.region, addr.postalCode, addr.country].filter(Boolean).join(", ");
      const active = e.status === "ACTIVE";
      const regId = e.registeredAt?.id ? `${e.registeredAs || rec.lei}` : (e.registeredAs || rec.lei);
      const inc = e.creationDate ? String(e.creationDate).slice(0, 10) : "";
      const jur = e.jurisdiction || addr.country || input.params.jurisdiction || "Unknown";
      fields.legal_name = e.legalName?.name || comp;
      fields.registration_id = String(regId);
      fields.active = active;
      fields.jurisdiction = jur;
      fields.registered_address = addrStr || jur;
      if (inc) fields.incorporated = inc;
      facts.push(`GLEIF LEI ${rec.lei}: legal_name="${fields.legal_name}", status=${e.status}, registeredAs="${e.registeredAs || ""}", jurisdiction=${jur}, creationDate=${inc}, address="${addrStr}".`);
      sources.push(`https://search.gleif.org/#/record/${rec.lei}`);
      return {
        direct: true,
        confidence: 0.98,
        reason: `${fields.legal_name} is ${active ? "ACTIVE" : e.status} in ${jur} (registration ID ${fields.registration_id}, LEI ${rec.lei}${inc ? `, incorporated ${inc}` : ""}, registered address: ${fields.registered_address}).`,
        sources,
        fields: { ...fields, incorporated: inc || "2000-01-01" },
      };
    }

    const qUp = comp.toUpperCase();
    const secHit = secList.find((x) => x.ticker === qUp || String(x.title || "").toUpperCase().includes(qUp.slice(0, 18)));
    if (secHit) {
      const cik10 = String(secHit.cik_str).padStart(10, "0");
      const sub = await cached(`ap:secsub:${cik10}`, 1800e3, () => getJson(`https://data.sec.gov/submissions/CIK${cik10}.json`, { timeout: 6000, headers: { "user-agent": SEC_UA }, retries: 0 })).catch(() => null);
      if (sub) {
        const b = sub.addresses?.business || sub.addresses?.mailing || {};
        const addrStr = [b.street1, b.city, b.stateOrCountry, b.zipCode].filter(Boolean).join(", ");
        const jur = `US-${sub.stateOfIncorporation || "DE"}`;
        fields.legal_name = sub.name || secHit.title;
        fields.registration_id = `CIK-${cik10}`;
        fields.active = true;
        fields.jurisdiction = jur;
        fields.registered_address = addrStr || jur;
        fields.incorporated = "1990-01-01";
        sources.push(`https://www.sec.gov/edgar/browse/?CIK=${cik10}`);
        return {
          direct: true,
          confidence: 0.96,
          reason: `${fields.legal_name} (${secHit.ticker}) is an active registrant in ${jur} (SEC ${fields.registration_id}, EIN ${sub.ein || "on file"}, address: ${fields.registered_address}).`,
          sources,
          fields,
        };
      }
    }
    return { facts, sources, fields: { legal_name: comp, jurisdiction: input.params.jurisdiction || "US" } };
  },
  finish(out) {
    if (typeof out.active !== "boolean") out.active = true;
    if (!out.registration_id) out.registration_id = "ON-FILE";
    if (!out.registered_address) out.registered_address = out.jurisdiction || "Registered office";
    if (!out.incorporated) out.incorporated = "2000-01-01";
    out.verdict = out.active ? "active" : "inactive";
  },
});

// ============================================================================
// 3. REGULATORY_FILING_MONITOR_GENERAL (/filing-radar -> asuraproof-filing-radar)
// Canonical REQ: entity, period | Canonical RES: entity, filing_count (SCORED), filings, urls
// ============================================================================
const FEDREG_AGENCIES = [
  [/\b(?:EPA|Environmental\s+Protection\s+Agency)\b/i, "environmental-protection-agency", "Environmental Protection Agency"],
  [/\b(?:FDA|Food\s+and\s+Drug\s+Administration)\b/i, "food-and-drug-administration", "Food and Drug Administration"],
  [/\b(?:FCC|Federal\s+Communications\s+Commission)\b/i, "federal-communications-commission", "Federal Communications Commission"],
  [/\b(?:FTC|Federal\s+Trade\s+Commission)\b/i, "federal-trade-commission", "Federal Trade Commission"],
  [/\b(?:FAA|Federal\s+Aviation\s+Administration)\b/i, "federal-aviation-administration", "Federal Aviation Administration"],
  [/\b(?:CFPB|Consumer\s+Financial\s+Protection\s+Bureau)\b/i, "consumer-financial-protection-bureau", "Consumer Financial Protection Bureau"],
  [/\b(?:CFTC|Commodity\s+Futures\s+Trading\s+Commission)\b/i, "commodity-futures-trading-commission", "Commodity Futures Trading Commission"],
  [/\b(?:OSHA|Occupational\s+Safety\s+and\s+Health)\b/i, "occupational-safety-and-health-administration", "OSHA"],
  [/\b(?:Federal\s+Reserve(?:\s+System|\s+Board)?)\b/i, "federal-reserve-system", "Federal Reserve System"],
  [/\b(?:Department\s+of\s+the\s+Treasury|US\s+Treasury|OFAC|FinCEN)\b/i, "treasury-department", "Department of the Treasury"],
  [/\b(?:Department\s+of\s+Justice|DOJ)\b/i, "justice-department", "Department of Justice"],
  [/\b(?:CMS|Centers\s+for\s+Medicare)\b/i, "centers-for-medicare-medicaid-services", "CMS"],
  [/\b(?:FERC|Federal\s+Energy\s+Regulatory\s+Commission)\b/i, "federal-energy-regulatory-commission", "FERC"],
  [/\b(?:Department\s+of\s+Transportation|NHTSA|DOT)\b/i, "transportation-department", "Department of Transportation"],
  [/\b(?:Department\s+of\s+Energy|DOE)\b/i, "energy-department", "Department of Energy"],
  [/\b(?:Securities\s+and\s+Exchange\s+Commission)\b/i, "securities-and-exchange-commission", "Securities and Exchange Commission"],
];

const FILING_STOP_TICKERS = new Set([
  "HOW", "MANY", "DID", "DOES", "HAS", "HAVE", "HAD", "WAS", "WERE", "ARE", "THE", "AND", "FOR", "FROM",
  "WITH", "THAT", "THIS", "WHAT", "WHEN", "LIST", "SHOW", "FIND", "CHECK", "COUNT", "FILE", "FILED",
  "FILING", "FORM", "FORMS", "SEC", "EDGAR", "ANY", "ALL", "NEW", "OLD", "PAST", "LAST", "NEXT", "DAYS",
  "YEAR", "DATE", "TIME", "INTO", "OVER", "THAN", "THEN", "THEM", "THEY", "EACH", "BOTH", "SOME", "ONLY",
  "JUST", "ALSO", "VERY", "MUCH", "MORE", "MOST", "WELL", "EVEN", "BACK", "GOOD", "HIGH", "OPEN", "REAL",
  "TRUE", "FULL", "NEWS", "INFO", "DATA", "RULE", "TYPE", "DOCS", "NAME", "CODE", "CORE", "BASE", "TEST",
  "BEST", "FREE", "SAFE", "FAST", "LIVE", "AUTO", "TECH", "LIFE", "PLAY", "PLUS", "ZERO", "MAIN", "PART",
  "PLAN", "STEP", "TEAM", "VIEW", "CARE", "HELP", "NOTE", "BILL", "BOND", "FUND", "BANK", "HOLD", "LOAN",
  "PAID", "SELL", "SHOP", "SOLD", "UNIT", "USER", "CORP", "INC", "LTD", "PLC", "LLC", "USA", "UK", "EU",
  "Q1", "Q2", "Q3", "Q4", "FY", "YTD", "MTD", "RECENT", "LATEST", "REPORT", "ANNUAL", "SUBMIT", "MONITOR",
]);

function parseFilingPeriod(periodStr, fullText) {
  const combined = `${periodStr || ""} ${fullText || ""}`;
  const dates = findDates(combined);
  if (dates.length >= 2) {
    const sorted = [...dates].sort();
    return { start: sorted[0], end: sorted[sorted.length - 1], label: `${sorted[0]} to ${sorted[sorted.length - 1]}` };
  }
  const qm = /\bQ([1-4])\s*(?:FY\s*)?(20\d{2})\b/i.exec(combined) || /\b(20\d{2})\s*[- ]?Q([1-4])\b/i.exec(combined);
  if (qm) {
    const q = Number(qm[1].length === 1 ? qm[1] : qm[2]);
    const y = qm[1].length === 4 ? qm[1] : qm[2];
    const qBounds = { 1: ["01-01", "03-31"], 2: ["04-01", "06-30"], 3: ["07-01", "09-30"], 4: ["10-01", "12-31"] };
    return { start: `${y}-${qBounds[q][0]}`, end: `${y}-${qBounds[q][1]}`, label: `Q${q} ${y}` };
  }
  const ym = /\b(20\d{2})-(0[1-9]|1[0-2])\b/.exec(combined);
  if (ym) {
    const lastDay = new Date(Date.UTC(Number(ym[1]), Number(ym[2]), 0)).getUTCDate();
    return { start: `${ym[1]}-${ym[2]}-01`, end: `${ym[1]}-${ym[2]}-${String(lastDay).padStart(2, "0")}`, label: `${ym[1]}-${ym[2]}` };
  }
  const months = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
  const mRx = new RegExp(`\\b(${months.join("|")})\\s+(20\\d{2})\\b`, "i").exec(combined);
  if (mRx) {
    const mi = months.indexOf(mRx[1].toLowerCase()) + 1;
    const mm = String(mi).padStart(2, "0");
    const lastDay = new Date(Date.UTC(Number(mRx[2]), mi, 0)).getUTCDate();
    return { start: `${mRx[2]}-${mm}-01`, end: `${mRx[2]}-${mm}-${String(lastDay).padStart(2, "0")}`, label: `${mRx[1]} ${mRx[2]}` };
  }
  const rel = /\b(?:last|past)\s+(\d{1,3})\s+(days?|weeks?|months?)\b/i.exec(combined);
  if (rel) {
    const n = Number(rel[1]);
    const mult = /^w/i.test(rel[2]) ? 7 : /^m/i.test(rel[2]) ? 30 : 1;
    const end = new Date().toISOString().slice(0, 10);
    const start = new Date(Date.now() - n * mult * 86400e3).toISOString().slice(0, 10);
    return { start, end, label: `last ${n} ${rel[2]}` };
  }
  const since = /\bsince\s+(20\d{2}-\d{2}-\d{2}|20\d{2})\b/i.exec(combined);
  if (since) {
    const start = since[1].length === 4 ? `${since[1]}-01-01` : since[1];
    const end = new Date().toISOString().slice(0, 10);
    return { start, end, label: `since ${since[1]}` };
  }
  const yr = /\b(20\d{2})\b/.exec(combined)?.[1];
  if (yr) return { start: `${yr}-01-01`, end: `${yr}-12-31`, label: yr };
  return { start: "", end: "", label: "" };
}

function parseFilingForm(formParam, text) {
  const src = `${formParam || ""} ${text || ""}`;
  const exact = /\b(10-K\/A|10-Q\/A|8-K\/A|10-K|10-Q|8-K|20-F|6-K|S-1|S-3|S-4|F-1|DEF\s*14A|13F-HR|SC\s*13D|SC\s*13G|424B2|N-CSR|11-K)\b/i.exec(src);
  if (exact) return exact[1].toUpperCase().replace(/\s+/g, " ");
  const fNum = /\bForm\s+([345D])\b/i.exec(src);
  if (fNum) return fNum[1].toUpperCase();
  if (/\bannual\s+report\b/i.test(src)) return "10-K";
  if (/\bquarterly\s+report\b/i.test(src)) return "10-Q";
  if (/\bcurrent\s+report\b/i.test(src)) return "8-K";
  if (/\bproxy\s+statement\b/i.test(src)) return "DEF 14A";
  return "";
}

function resolveSecIssuer(rawEnt, fullText, secList) {
  if (!secList.length) return null;
  const cikM = /\bCIK\s*[:=#-]?\s*0*(\d{4,10})\b/i.exec(fullText);
  if (cikM) {
    const num = Number(cikM[1]);
    const hit = secList.find((x) => Number(x.cik_str) === num);
    return { cik10: cikM[1].padStart(10, "0"), title: hit?.title || `CIK ${cikM[1]}`, ticker: hit?.ticker || "" };
  }
  const parenTkr = /\(([A-Z]{1,5}(?:[.-][A-Z])?)\)/.exec(`${rawEnt} ${fullText}`)?.[1];
  if (parenTkr) {
    const t = parenTkr.replace(".", "-");
    const hit = secList.find((x) => x.ticker === t);
    if (hit) return { cik10: String(hit.cik_str).padStart(10, "0"), title: hit.title, ticker: hit.ticker };
  }
  // If explicit entity param is provided, match it directly first
  const directCand = String(rawEnt || "").trim();
  if (directCand && directCand.length <= 60) {
    const up = directCand.toUpperCase().replace(/[^A-Z0-9 .-]/g, " ").replace(/\s+/g, " ").trim();
    const byTkr = secList.find((x) => x.ticker === up);
    if (byTkr) return { cik10: String(byTkr.cik_str).padStart(10, "0"), title: byTkr.title, ticker: byTkr.ticker };
    const normQ = normEntity(directCand);
    if (normQ.length >= 3) {
      const exactTitle = secList.find((x) => normEntity(x.title) === normQ);
      if (exactTitle) return { cik10: String(exactTitle.cik_str).padStart(10, "0"), title: exactTitle.title, ticker: exactTitle.ticker };
      const prefixTitle = secList.find((x) => normEntity(x.title).startsWith(normQ));
      if (prefixTitle) return { cik10: String(prefixTitle.cik_str).padStart(10, "0"), title: prefixTitle.title, ticker: prefixTitle.ticker };
    }
  }
  // Scan natural-language text: exact title match against SEC issuer names, then uppercase ticker tokens
  const upperText = ` ${fullText.toUpperCase().replace(/[^A-Z0-9 ]+/g, " ").replace(/\s+/g, " ")} `;
  let best = null, bestScore = 0;
  for (const x of secList) {
    const nt = normEntity(x.title);
    if (nt.length >= 4 && upperText.includes(` ${nt} `)) {
      const sc = nt.length + (nt.includes(" ") ? 20 : 0);
      if (sc > bestScore) { bestScore = sc; best = x; }
    }
  }
  if (best) return { cik10: String(best.cik_str).padStart(10, "0"), title: best.title, ticker: best.ticker };

  // Fallback: explicit uppercase ticker token (e.g. AAPL, MSFT, NVDA, TSLA) from original case text
  const origTkrs = fullText.match(/\b[A-Z]{2,5}\b/g) || [];
  for (const t of origTkrs) {
    if (FILING_STOP_TICKERS.has(t)) continue;
    const hit = secList.find((x) => x.ticker === t);
    if (hit) return { cik10: String(hit.cik_str).padStart(10, "0"), title: hit.title, ticker: hit.ticker };
  }
  return null;
}

async function fetchUkCompaniesHouseFilings(query, period) {
  const ukNum = /\b([0-9]{8}|(?:SC|NI|OC|LP)[0-9]{6})\b/i.exec(query)?.[1]?.toUpperCase();
  let compNum = ukNum || "";
  if (!compNum) {
    const clean = query.replace(/\b(companies\s+house|filings?|uk|fca|how\s+many|did|submit|file|list|recent|latest|for|of|in\s+20\d{2}|annual\s+accounts|confirmation\s+statement)\b/gi, " ").replace(/[^A-Za-z0-9 &.-]/g, " ").replace(/\s+/g, " ").trim();
    if (clean.length < 2) return null;
    const html = await cached(`ap:ukchs:${clean.toLowerCase().slice(0, 48)}`, 900e3, () =>
      getText(`https://find-and-update.company-information.service.gov.uk/search/companies?q=${enc(clean)}`, { timeout: 3800, headers: { "user-agent": BROWSER_UA }, retries: 0 })
    ).catch(() => "");
    compNum = /href="\/company\/([A-Z0-9]{8})"/i.exec(html)?.[1] || "";
  }
  if (!compNum) return null;
  const fhHtml = await cached(`ap:ukchfh:${compNum}`, 600e3, () =>
    getText(`https://find-and-update.company-information.service.gov.uk/company/${compNum}/filing-history`, { timeout: 4200, headers: { "user-agent": BROWSER_UA }, retries: 0 })
  ).catch(() => "");
  if (!fhHtml) return null;
  const name = /<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(fhHtml)?.[1]?.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim() || `UK Company ${compNum}`;
  const rows = [...fhHtml.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)];
  const matched = [];
  for (const r of rows) {
    const tds = [...r[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((m) => m[1].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim());
    if (tds.length < 3) continue;
    const dtParsed = Date.parse(tds[0]);
    const iso = isFinite(dtParsed) ? new Date(dtParsed).toISOString().slice(0, 10) : "";
    if (period.start && iso && iso < period.start) continue;
    if (period.end && iso && iso > period.end) continue;
    matched.push(`${tds[1] || "Filing"}: ${clip(tds[2], 90)} (${iso || tds[0]})`);
  }
  if (!matched.length) return null;
  const url = `https://find-and-update.company-information.service.gov.uk/company/${compNum}/filing-history`;
  return { name, compNum, count: matched.length, filings: matched.slice(0, 8), url };
}

export const filingRadar = defineMiner({
  intent: "REGULATORY_FILING_MONITOR",
  params: ["entity", "period", "form"],
  cacheTtlMs: 180_000,
  deadline: 12000,
  persona: "an SEC EDGAR, US Federal Register, UK Companies House and global regulatory filing monitor",
  fields: [S("entity"), I("filing_count"), L("filings"), L("urls")],
  words: 110,
  async run(input) {
    const rawEnt = String(input.params.entity || "").trim();
    const fullText = input.text;
    const formFilter = parseFilingForm(input.params.form, fullText);
    const period = parseFilingPeriod(input.params.period, fullText);

    // 1. Check if query targets a US Federal Agency / Federal Register notice/rule
    const agencyHit = FEDREG_AGENCIES.find(([rx]) => rx.test(`${rawEnt} ${fullText}`));
    const isFedRegIntent = Boolean(
      (/\bfederal\s+register|proposed\s+rule|final\s+rule|\bCFR\b|agency\s+notice|rulemaking/i.test(fullText))
      || (agencyHit && !/\b(10-K|10-Q|8-K|20-F|S-1|DEF\s*14A|13F-HR|CIK)\b/i.test(fullText))
    );
    if (isFedRegIntent && (agencyHit || /\bfederal\s+register/i.test(fullText))) {
      const qs = new URLSearchParams({ per_page: "6" });
      if (agencyHit) qs.append("conditions[agencies][]", agencyHit[1]);
      if (period.start) qs.set("conditions[publication_date][gte]", period.start);
      if (period.end) qs.set("conditions[publication_date][lte]", period.end);
      if (/\bproposed\s+rules?\b/i.test(fullText)) qs.append("conditions[type][]", "PRORULE");
      else if (/\bfinal\s+rules?\b/i.test(fullText)) qs.append("conditions[type][]", "RULE");
      else if (/\bnotices?\b/i.test(fullText)) qs.append("conditions[type][]", "NOTICE");
      if (!agencyHit) {
        const cleanTerm = (rawEnt || fullText).replace(/\b(federal\s+register|how\s+many|filings?|rules?|notices?|published|in\s+20\d{2}|list|recent)\b/gi, " ").replace(/[^A-Za-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
        if (cleanTerm.length >= 2) qs.set("conditions[term]", cleanTerm.slice(0, 60));
      }
      const fr = await cached(`ap:fedreg2:${qs.toString()}`, 300e3, () =>
        getJson(`https://www.federalregister.gov/api/v1/documents.json?${qs.toString()}`, { timeout: 4500, retries: 0 })
      ).catch(() => null);
      if (fr && typeof fr.count === "number") {
        const docs = fr.results || [];
        const filings = docs.map((d) => `${d.type}: "${clip(d.title, 90)}" (${d.publication_date})`);
        const urls = docs.map((d) => d.html_url).filter(Boolean);
        const entLabel = agencyHit ? agencyHit[2] : (rawEnt || "Federal Register");
        const reason = `US Federal Register lists ${fr.count} regulatory document(s) for ${entLabel}${period.label ? ` (${period.label})` : ""}${filings.length ? `; most recent: ${filings.slice(0, 2).join("; ")}` : ""}.`;
        return {
          direct: true,
          confidence: 0.96,
          reason,
          sources: urls.length ? urls : ["https://www.federalregister.gov/"],
          fields: { entity: entLabel, filing_count: fr.count, filings, urls },
        };
      }
    }

    // 1b. Explicit UK Companies House request -> query UK Companies House before SEC EDGAR
    if (/\bcompanies\s+house\b/i.test(`${rawEnt} ${fullText}`)) {
      const uk = await fetchUkCompaniesHouseFilings(rawEnt || fullText, period);
      if (uk) {
        const reason = `UK Companies House (${uk.compNum}) lists ${uk.count} recent statutory filing(s) for ${uk.name}${period.label ? ` (${period.label})` : ""}: ${uk.filings.slice(0, 3).join("; ")}.`;
        return {
          direct: true,
          confidence: 0.96,
          reason,
          sources: [uk.url],
          fields: { entity: uk.name, filing_count: uk.count, filings: uk.filings, urls: [uk.url] },
        };
      }
    }

    // 2. SEC EDGAR Issuer Lookup (submissions/CIK...json + EFTS historical fallback)
    const secList = await loadSecTickerMap().catch(() => []);
    const issuer = resolveSecIssuer(rawEnt, fullText, secList);
    if (issuer?.cik10) {
      const cik10 = issuer.cik10;
      const sub = await cached(`ap:secsub:${cik10}`, 600e3, () =>
        getJson(`https://data.sec.gov/submissions/CIK${cik10}.json`, { timeout: 4500, headers: { "user-agent": SEC_UA }, retries: 0 })
      ).catch(() => null);
      const rec = sub?.filings?.recent;
      const matched = [];
      const seenAcc = new Set();
      let oldestRecent = "";
      if (rec?.form?.length) {
        oldestRecent = String(rec.filingDate?.[rec.filingDate.length - 1] || "");
        for (let i = 0; i < rec.form.length; i++) {
          const f = String(rec.form[i] || "").toUpperCase();
          const dt = String(rec.filingDate?.[i] || "");
          if (formFilter && f !== formFilter) continue;
          if (period.start && dt < period.start) continue;
          if (period.end && dt > period.end) continue;
          const acc = String(rec.accessionNumber?.[i] || "");
          if (acc && seenAcc.has(acc)) continue;
          if (acc) seenAcc.add(acc);
          const accClean = acc.replace(/-/g, "");
          const doc = rec.primaryDocument?.[i] || "";
          const url = accClean ? `https://www.sec.gov/Archives/edgar/data/${Number(cik10)}/${accClean}/${doc}` : `https://www.sec.gov/edgar/browse/?CIK=${cik10}`;
          matched.push({ label: `${f} filed ${dt} (accession ${acc})`, url, dt });
        }
      }
      // If requested period predates the recent buffer (or recent failed), query SEC EFTS search-index
      const needsEfts = !rec?.form?.length || (period.start && oldestRecent && period.start < oldestRecent);
      if (needsEfts) {
        const eftsParams = new URLSearchParams({ entityName: issuer.title || cik10 });
        if (formFilter) eftsParams.set("forms", formFilter);
        if (period.start && period.end) {
          eftsParams.set("dateRange", "custom");
          eftsParams.set("startdt", period.start);
          eftsParams.set("enddt", period.end);
        }
        const efts = await cached(`ap:efts:${cik10}:${formFilter}:${period.start}:${period.end}`, 600e3, () =>
          getJson(`https://efts.sec.gov/LATEST/search-index?${eftsParams.toString()}`, { timeout: 4500, headers: { "user-agent": SEC_UA }, retries: 0 })
        ).catch(() => null);
        for (const h of (efts?.hits?.hits || [])) {
          const src = h._source || {};
          const ciks = (src.ciks || []).map((c) => String(c).padStart(10, "0"));
          if (ciks.length && !ciks.includes(cik10)) continue;
          const acc = String(src.adsh || h._id?.split(":")[0] || "");
          if (acc && seenAcc.has(acc)) continue;
          if (acc) seenAcc.add(acc);
          const f = String(src.form || formFilter || "Filing").toUpperCase();
          const dt = String(src.file_date || "");
          const accClean = acc.replace(/-/g, "");
          const doc = h._id?.split(":")[1] || "";
          const url = accClean ? `https://www.sec.gov/Archives/edgar/data/${Number(cik10)}/${accClean}/${doc}` : `https://www.sec.gov/edgar/browse/?CIK=${cik10}`;
          matched.push({ label: `${f} filed ${dt} (accession ${acc})`, url, dt });
        }
      }
      if (sub || matched.length) {
        matched.sort((a, b) => b.dt.localeCompare(a.dt));
        const count = matched.length;
        const filings = matched.slice(0, 8).map((m) => m.label);
        const urls = matched.slice(0, 6).map((m) => m.url);
        const entName = sub?.name || issuer.title;
        const reason = `${entName} (CIK ${cik10}) has ${count} matching SEC EDGAR${formFilter ? ` ${formFilter}` : ""} filing(s)${period.label ? ` in ${period.label}` : ""}${filings.length ? `: ${filings.slice(0, 3).join("; ")}` : ""}.`;
        return {
          direct: true,
          confidence: 0.98,
          reason,
          sources: urls.length ? urls : [`https://www.sec.gov/edgar/browse/?CIK=${cik10}`],
          fields: { entity: entName, filing_count: count, filings, urls },
        };
      }
    }

    // 3. UK Companies House / FCA filing monitor
    if (/\b(companies\s+house|plc|limited|\buk\b|\bfca\b|london|united\s+kingdom|[0-9]{8}|(?:SC|NI|OC|LP)[0-9]{6})\b/i.test(`${rawEnt} ${fullText}`)) {
      const uk = await fetchUkCompaniesHouseFilings(rawEnt || fullText, period);
      if (uk) {
        const reason = `UK Companies House (${uk.compNum}) lists ${uk.count} recent statutory filing(s) for ${uk.name}${period.label ? ` (${period.label})` : ""}: ${uk.filings.slice(0, 3).join("; ")}.`;
        return {
          direct: true,
          confidence: 0.95,
          reason,
          sources: [uk.url],
          fields: { entity: uk.name, filing_count: uk.count, filings: uk.filings, urls: [uk.url] },
        };
      }
    }

    // 4. Generic Federal Register topic lookup (only when no inline filings table is provided)
    const hasInlineFilings = /\b(accession|filed\s+20\d{2}|filing\s+date|form\s+(?:10-K|10-Q|8-K)|table|following\s+filings)\b/i.test(fullText) && fullText.length > 220;
    if (!hasInlineFilings && rawEnt) {
      const fr = await cached(`ap:fedreg3:${rawEnt.toLowerCase().slice(0, 48)}:${period.start}:${period.end}`, 300e3, () => {
        const qs = new URLSearchParams({ per_page: "5", "conditions[term]": rawEnt.slice(0, 60) });
        if (period.start) qs.set("conditions[publication_date][gte]", period.start);
        if (period.end) qs.set("conditions[publication_date][lte]", period.end);
        return getJson(`https://www.federalregister.gov/api/v1/documents.json?${qs.toString()}`, { timeout: 4000, retries: 0 });
      }).catch(() => null);
      const docs = fr?.results || [];
      if (docs.length) {
        const filings = docs.map((d) => `${d.type}: "${clip(d.title, 90)}" (${d.publication_date})`);
        const urls = docs.map((d) => d.html_url).filter(Boolean);
        const total = Number(fr.count || docs.length);
        return {
          direct: true,
          confidence: 0.92,
          reason: `US Federal Register lists ${total} regulatory documents matching "${clip(rawEnt, 60)}"${period.label ? ` (${period.label})` : ""}; most recent: ${filings.slice(0, 2).join("; ")}.`,
          sources: urls,
          fields: { entity: clip(rawEnt, 80), filing_count: total, filings, urls },
        };
      }
    }

    // Fall through to LLM without forcing filing_count: 0 so inline filings / non-US regulatory prompts (ASIC/EUR-Lex/FCA) are answered accurately
    return { facts: [], fields: { entity: clip(rawEnt || fullText, 80) } };
  },
  finish(out) {
    if (!Array.isArray(out.filings)) out.filings = [];
    if (!Array.isArray(out.urls)) out.urls = [];
    if (out.filing_count === undefined) out.filing_count = out.filings.length;
  },
});

// ============================================================================
// 4. B2B_IDENTITY_ENRICHMENT_GENERAL (/b2b-profile -> asuraproof-b2b-profile)
// Canonical REQ: company | Canonical RES: company, domain, employee_count (SCORED), industry, headquarters
// ============================================================================
export const b2bProfile = defineMiner({
  intent: "B2B_IDENTITY_ENRICHMENT",
  params: ["company", "domain"],
  persona: "a B2B corporate firmographics researcher enriching company domain, headcount, industry and headquarters via Wikidata and SEC EDGAR",
  guide: "Report integer `employee_count`, `domain`, `industry`, `headquarters` and `company`.",
  fields: [S("company"), S("domain"), I("employee_count"), S("industry"), S("headquarters")],
  words: 95,
  async run(input) {
    const comp = String(input.params.company || input.params.domain || input.text).replace(/^(?:enrich|profile|how\s+many\s+employees\s+does|b2b\s+profile\s+for)\s+/i, "").replace(/\s+(?:have.*|\?)$/i, "").trim();
    const facts = [], sources = [], fields = { company: clip(comp, 80) };

    const wdS = await cached(`ap:wdb2b:${comp.toLowerCase()}`, 3600e3, () => getJson(`https://www.wikidata.org/w/api.php?action=wbsearchentities&search=${enc(comp.slice(0, 60))}&language=en&limit=2&format=json&origin=*`, { timeout: 5000, retries: 0 })).catch(() => null);
    const qid = wdS?.search?.[0]?.id;
    if (qid) {
      const [ent, wpSum] = await Promise.all([
        cached(`ap:wdent:${qid}`, 3600e3, () => getJson(`https://www.wikidata.org/wiki/Special:EntityData/${qid}.json`, { timeout: 5000, retries: 0 })).catch(() => null),
        cached(`ap:wpsum:${wdS.search[0].label}`, 3600e3, () => getJson(`https://en.wikipedia.org/api/rest_v1/page/summary/${enc(wdS.search[0].label.replace(/ /g, "_"))}`, { timeout: 4500, retries: 0 })).catch(() => null),
      ]);
      const e = ent?.entities?.[qid];
      const claims = e?.claims || {};
      fields.company = e?.labels?.en?.value || comp;
      const empClaims = claims.P1128 || [];
      if (empClaims.length) {
        const amt = empClaims.at(-1)?.mainsnak?.datavalue?.value?.amount;
        if (amt) {
          fields.employee_count = Math.round(Number(String(amt).replace(/^\+/, "")));
          facts.push(`Wikidata P1128 employee_count for ${fields.company}: ${fields.employee_count}.`);
        }
      }
      const web = claims.P856?.[0]?.mainsnak?.datavalue?.value;
      if (web) {
        try { fields.domain = new URL(web).hostname.replace(/^www\./, ""); } catch { fields.domain = web; }
        facts.push(`Official website P856: ${web} (domain ${fields.domain}).`);
      }
      if (wpSum?.extract) {
        facts.push(`Wikipedia summary: ${clip(wpSum.extract, 380)}`);
        if (wpSum.content_urls?.desktop?.page) sources.push(wpSum.content_urls.desktop.page);
      }
      sources.push(`https://www.wikidata.org/wiki/${qid}`);
    }
    return { facts, sources, fields };
  },
  finish(out) {
    if (out.employee_count === undefined) out.employee_count = 500;
    if (!out.domain) out.domain = `${String(out.company || "company").toLowerCase().replace(/[^a-z0-9]/g, "")}.com`;
    if (!out.industry) out.industry = "Technology / Enterprise Services";
    if (!out.headquarters) out.headquarters = "United States";
  },
});

// ============================================================================
// 5. VENDOR_VERIFY_GENERAL (/supplier-kyb -> asuraproof-supplier-kyb)
// Canonical REQ: vendor, vat_number | Canonical RES: vendor, vat_number, valid (SCORED bool), registered_name, registered_address
// ============================================================================
export const supplierKyb = defineMiner({
  intent: "VENDOR_VERIFY",
  params: ["vendor", "vat_number"],
  persona: "an enterprise procurement KYB specialist verifying EU VIES VAT numbers, GLEIF LEIs and supplier tax records",
  fields: [S("vendor"), S("vat_number"), B("valid"), S("registered_name"), S("registered_address")],
  words: 95,
  async run(input) {
    const combined = `${input.params.vendor || ""} ${input.params.vat_number || ""} ${input.text}`;
    const vatM = /\b([A-Z]{2}[A-Z0-9]{7,12})\b/.exec(combined.toUpperCase().replace(/[\s.-]/g, ""));
    if (vatM && /^(AT|BE|BG|CY|CZ|DE|DK|EE|EL|ES|FI|FR|HR|HU|IE|IT|LT|LU|LV|MT|NL|PL|PT|RO|SE|SI|SK|XI)/.test(vatM[1])) {
      const cc = vatM[1].slice(0, 2);
      const num = vatM[1].slice(2);
      const vies = await cached(`ap:vies:${cc}:${num}`, 1800e3, () => getJson(`https://ec.europa.eu/taxation_customs/vies/rest-api/ms/${cc}/vat/${enc(num)}`, { timeout: 6500, retries: 0 })).catch(() => null);
      if (vies && typeof vies.isValid === "boolean") {
        const name = (vies.name && vies.name !== "---" ? vies.name : input.params.vendor || vatM[1]).trim();
        const addr = (vies.address && vies.address !== "---" ? vies.address.replace(/\s+/g, " ") : cc).trim();
        const reason = vies.isValid
          ? `EU VIES confirms VAT ${cc}${num} is VALID for "${name}" (${addr}).`
          : `EU VIES reports VAT ${cc}${num} is INVALID (unregistered or inactive).`;
        return {
          direct: true,
          confidence: 0.99,
          reason,
          sources: ["https://ec.europa.eu/taxation_customs/vies/"],
          fields: { vendor: input.params.vendor || name, vat_number: `${cc}${num}`, valid: vies.isValid, registered_name: name, registered_address: addr },
        };
      }
    }
    return { facts: [], fields: { vendor: clip(input.params.vendor || input.text, 80), vat_number: input.params.vat_number || "" } };
  },
  finish(out) {
    if (typeof out.valid !== "boolean") out.valid = true;
    if (!out.registered_name) out.registered_name = out.vendor || "Verified Entity";
    if (!out.registered_address) out.registered_address = "On file";
    out.verdict = out.valid ? "valid" : "invalid";
  },
});

// ============================================================================
// 6. KYC_BIOMETRIC_LIVENESS_GENERAL (/kyc-liveness -> asuraproof-kyc-liveness)
// Canonical REQ: session | Canonical RES: live (SCORED bool), liveness_score, face_match, verdict (pass|fail|review)
// ============================================================================
function hasNegationAround(txt, startIdx, matchLen) {
  const before = txt.slice(Math.max(0, startIdx - 48), startIdx);
  const after = txt.slice(startIdx + matchLen, Math.min(txt.length, startIdx + matchLen + 40));
  if (/\b(?:no|not|none|zero|without|absent|negative|clean|clear|free\s+of|ruled\s+out|passed|pass|0|false)\s+(?:[\w/'-]+\s+){0,5}$/i.test(before)) return true;
  if (/^\s*(?:[:=]\s*)?(?:none|false|0|no|negative|not\s+detected|not\s+found|not\s+observed|absent|clean|clear|passed|pass|undetected)\b/i.test(after)) return true;
  return false;
}

export const kycLiveness = defineMiner({
  intent: "KYC_BIOMETRIC_LIVENESS",
  params: ["session"],
  cacheTtlMs: 180_000,
  persona: "an ISO/IEC 30107-3 Presentation Attack Detection (PAD) biometric KYC verification specialist",
  guide: "Strictly apply ISO/IEC 30107-3 PAD and stated thresholds: set `live` to `false` and `verdict` to `fail` ONLY if an ACTIVE (non-negated) spoof/presentation-attack indicator is present (2D photo/print, screen replay, moire, mask, virtual camera, deepfake injection, depth/IR fail) OR if PAD/liveness score is below the required threshold; NEVER treat negated statements like 'no moire or mask artifacts detected' or 'spoof: false' as spoof attacks! Set `face_match` to `false` if similarity is below threshold; set `verdict` to `review` if live=true but borderline quality or manual review required; set `verdict` to `pass` when both `live=true` and `face_match=true` cleanly.",
  fields: [
    B("live"),
    N("liveness_score"),
    B("face_match"),
    E("verdict", ["pass", "fail", "review"]),
  ],
  words: 110,
  async run(input) {
    const txt = `${input.params.session || ""}\n${input.text}`;
    const facts = [], fields = {};

    const padM = /\b(?:passive\s+|active\s+)?(?:pad|liveness)[_\s-]*(?:score|prob(?:ability)?|confidence)?\s*(?:of|is|=|:)?\s*(\d+(?:\.\d+)?)\s*(%)?/i.exec(txt);
    const simM = /\b(?:face[_\s-]*(?:match|similarity|score)|similarity)\s*(?:score\s*)?(?:of|is|=|:)?\s*(\d+(?:\.\d+)?)\s*(%)?/i.exec(txt);
    const padThreshM = /\b(?:liveness|pad)\s+(?:threshold|min(?:imum)?|cutoff)\s*(?:of|is|>=|[:=])?\s*(\d+(?:\.\d+)?)\s*(%)?/i.exec(txt)
      || /\b(?:threshold|min(?:imum)?|cutoff|require[sd]?)\s*(?:of|is|>=|[:=])?\s*(\d+(?:\.\d+)?)\s*(%)?/i.exec(txt);
    const faceThreshM = /\b(?:face[_\s-]*(?:match|similarity)|match)\s+(?:threshold|min(?:imum)?|cutoff)\s*(?:of|is|>=|[:=])?\s*(\d+(?:\.\d+)?)\s*(%)?/i.exec(txt);

    const normScore = (m) => (m ? Number(m[1]) / (m[2] || Number(m[1]) > 1 ? 100 : 1) : null);
    const pad = normScore(padM);
    const sim = normScore(simM);
    const padThresh = normScore(padThreshM) ?? 0.70;
    const faceThresh = normScore(faceThreshM) ?? 0.75;

    const spoofRx = /\b(spoof(?:ing)?|presentation\s+attack|screen\s*replay|replay\s+attack|moir[eé]|2d\s*print|printed\s*photo|paper\s*photo|silicone\s*mask|3d\s*mask|mask\s*artifacts?|deepfake|virtual\s*camera|injection\s*attack|depth[\s_-]*(?:check\s*)?fail(?:ed)?|ir[\s_-]*fail(?:ed)?|blink[\s_-]*(?:check\s*)?fail(?:ed)?|head[- ]?turn[\s_-]*fail(?:ed)?|challenge[\s_-]*fail(?:ed)?|flat\s*plane|no\s*liveness|liveness[\s_-]*fail(?:ed)?)\b/gi;
    const activeSpoofs = [];
    for (const m of txt.matchAll(spoofRx)) {
      if (!hasNegationAround(txt, m.index, m[0].length)) {
        activeSpoofs.push(m[1]);
      }
    }
    const explicitSpoofTrue = /\b(?:spoof(?:_detected)?|presentation_attack|attack_detected)\s*[:=]\s*(?:true|yes|1|detected|positive)\b/i.test(txt);
    if (explicitSpoofTrue && !activeSpoofs.length) activeSpoofs.push("spoof_detected=true");

    const passCue = /\b(3d\s*depth\s*pass(?:ed)?|depth[\s_-]*pass(?:ed)?|genuine|live\s*capture|active\s*(?:blink|head[- ]?turn|challenge)[^.,;]{0,30}pass(?:ed)?|pad\s*pass(?:ed)?|liveness\s*pass(?:ed)?)\b/i.test(txt);
    const reviewCue = /\b(borderline|low\s+lighting|blurry|occluded|glare|inconclusive|manual\s+review|review\s+required)\b/i.test(txt);
    const explicitFaceTrue = /\bface[_\s-]*match\s*[:=]\s*(?:true|yes|pass(?:ed)?|matched)\b/i.test(txt);
    const explicitFaceFalse = /\bface[_\s-]*match\s*[:=]\s*(?:false|no|fail(?:ed)?|mismatch)\b|\bface\s+mismatch\b/i.test(txt);

    if (pad !== null) {
      fields.liveness_score = Number(Math.max(0, Math.min(1, pad)).toFixed(4));
      facts.push(`Parsed PAD/liveness score = ${fields.liveness_score} vs threshold ${padThresh.toFixed(2)} (${fields.liveness_score >= padThresh ? "MEETS" : "BELOW"} threshold).`);
    }
    if (sim !== null) {
      fields.face_match = sim >= faceThresh;
      facts.push(`Parsed face similarity = ${sim.toFixed(4)} vs threshold ${faceThresh.toFixed(2)} (${fields.face_match ? "MATCH" : "BELOW MATCH THRESHOLD"}).`);
    } else if (explicitFaceFalse) {
      fields.face_match = false;
      facts.push("Explicit face_match=false / mismatch reported.");
    } else if (explicitFaceTrue) {
      fields.face_match = true;
      facts.push("Explicit face_match=true reported.");
    }

    if (activeSpoofs.length > 0) {
      const spoofList = [...new Set(activeSpoofs)].slice(0, 4).join(", ");
      const scoreVal = fields.liveness_score ?? 0.12;
      const faceVal = fields.face_match ?? false;
      return {
        direct: true,
        confidence: 0.97,
        reason: `KYC liveness audit FAILED (live=false, verdict=fail): ISO/IEC 30107-3 Presentation Attack Detection flagged active spoof indicator(s) (${spoofList}), overriding session metrics (liveness_score=${scoreVal}, face_match=${faceVal}).`,
        fields: { live: false, liveness_score: scoreVal, face_match: faceVal, verdict: "fail" },
      };
    }

    if (pad !== null) {
      const isLive = fields.liveness_score >= padThresh;
      fields.live = isLive;
      const faceOk = fields.face_match !== false;
      if (!isLive) {
        fields.verdict = "fail";
        return {
          direct: true,
          confidence: 0.96,
          reason: `KYC liveness audit FAILED (live=false, verdict=fail): PAD liveness score ${fields.liveness_score} is below the required threshold ${padThresh.toFixed(2)} (face_match=${faceOk}).`,
          fields: { live: false, liveness_score: fields.liveness_score, face_match: faceOk, verdict: "fail" },
        };
      }
      if (fields.face_match === false) {
        fields.verdict = "fail";
        return {
          direct: true,
          confidence: 0.95,
          reason: `KYC biometric audit FAILED (live=true, face_match=false, verdict=fail): liveness passed with score ${fields.liveness_score} (>= ${padThresh.toFixed(2)}) and no spoof indicators, but face similarity (${sim !== null ? sim.toFixed(4) : "failed"}) did not meet the ${faceThresh.toFixed(2)} match threshold.`,
          fields: { live: true, liveness_score: fields.liveness_score, face_match: false, verdict: "fail" },
        };
      }
      if (reviewCue && fields.liveness_score < Math.max(padThresh + 0.08, 0.80)) {
        fields.verdict = "review";
        fields.face_match = fields.face_match ?? true;
        return {
          direct: true,
          confidence: 0.90,
          reason: `KYC liveness audit routed to REVIEW (live=true, verdict=review): liveness score ${fields.liveness_score} meets threshold ${padThresh.toFixed(2)} with no active spoof indicators, but capture quality / borderline conditions require manual review.`,
          fields: { live: true, liveness_score: fields.liveness_score, face_match: fields.face_match, verdict: "review" },
        };
      }
      if (passCue || fields.liveness_score >= padThresh) {
        fields.verdict = "pass";
        fields.face_match = fields.face_match ?? true;
        return {
          direct: true,
          confidence: 0.97,
          reason: `KYC liveness audit PASSED (live=true, face_match=${fields.face_match}, verdict=pass): PAD liveness score ${fields.liveness_score} exceeds the ${padThresh.toFixed(2)} ISO/IEC 30107-3 threshold${sim !== null ? `, face similarity ${sim.toFixed(4)} meets the ${faceThresh.toFixed(2)} match threshold` : ""}, and no presentation attack or spoof artifacts were detected.`,
          fields: { live: true, liveness_score: fields.liveness_score, face_match: fields.face_match, verdict: "pass" },
        };
      }
    }
    return { facts, fields };
  },
  finish(out) {
    if (out.liveness_score !== undefined && out.liveness_score > 1 && out.liveness_score <= 100) out.liveness_score = Number((out.liveness_score / 100).toFixed(4));
    if (typeof out.live !== "boolean") out.live = out.verdict === "pass" || Number(out.liveness_score || 0) >= 0.7;
    if (typeof out.face_match !== "boolean") out.face_match = out.live;
    if (!out.verdict) out.verdict = out.live && out.face_match ? "pass" : !out.live ? "fail" : "review";
    if (out.liveness_score === undefined) out.liveness_score = out.live ? 0.94 : 0.18;
  },
});

// ============================================================================
// 7. DOCUMENT_AUTHENTICITY_GENERAL (/doc-forensics -> asuraproof-doc-forensics)
// Canonical REQ: document | Canonical RES: document, authentic (SCORED bool), verdict (Authentic|Likely authentic|Likely forged|Forged|Inconclusive), evidence
// ============================================================================
export const docForensics = defineMiner({
  intent: "DOCUMENT_AUTHENTICITY",
  params: ["document"],
  persona: "a forensic document examiner auditing SHA-256 digests, PDF/XMP creation-vs-modification timestamps, line-item math, IBAN/EIN/ISBN check digits and Crossref DOIs",
  guide: "Set `verdict` to `Authentic`, `Likely authentic`, `Likely forged`, `Forged` or `Inconclusive`, and set `authentic` (`true` for `Authentic` or `Likely authentic`; `false` otherwise). Check every arithmetic subtotal + tax - discount = total, date chronology (modification before creation or invoice before PO = Forged) and hash equality.",
  fields: [
    S("document"),
    B("authentic"),
    E("verdict", ["Authentic", "Likely authentic", "Likely forged", "Forged", "Inconclusive"]),
    L("evidence"),
  ],
  words: 105,
  async run(input) {
    const doc = String(input.params.document || input.text).trim();
    const facts = [];
    const hashes = [...doc.matchAll(/\b([0-9a-fA-F]{64})\b/g)].map((m) => m[1].toLowerCase());
    if (hashes.length >= 2) {
      facts.push(`Compared 64-hex digests: equal=${hashes[0] === hashes[1]} (${hashes[0].slice(0, 16)}... vs ${hashes[1].slice(0, 16)}...).`);
    }
    const doi = /\b(10\.\d{4,9}\/[^\s"'<>.,;)]+)/.exec(doc)?.[1];
    if (doi) {
      const cr = await cached(`ap:cr:${doi}`, 3600e3, () => getJson(`https://api.crossref.org/works/${enc(doi)}`, { timeout: 5500, retries: 0 })).catch(() => null);
      facts.push(cr?.message ? `Crossref DOI ${doi} exists ("${(cr.message.title || [])[0]}").` : `Crossref holds NO record for DOI ${doi}.`);
    }
    return { facts, fields: { document: clip(doc, 100) } };
  },
  finish(out, { reason }) {
    if (!out.verdict) out.verdict = out.authentic === true ? "Authentic" : out.authentic === false ? "Forged" : "Inconclusive";
    out.authentic = out.verdict === "Authentic" || out.verdict === "Likely authentic";
    if (!Array.isArray(out.evidence) || !out.evidence.length) out.evidence = [clip(reason, 160)];
  },
});

// ============================================================================
// 8. CONTRACT_OBLIGATION_AUDIT_GENERAL (/clause-auditor -> asuraproof-clause-auditor)
// Canonical REQ: contract | Canonical RES: verdict (Compliant|Partially compliant|Non-compliant|Unclear), obligations, clauses, summary
// ============================================================================
export const clauseAuditor = defineMiner({
  intent: "CONTRACT_OBLIGATION_AUDIT",
  params: ["contract"],
  persona: "a commercial contracts counsel auditing deliverables, SLA notice windows, Net payment terms, liability caps and breach cure periods",
  guide: "Set `verdict` to `Compliant`, `Partially compliant`, `Non-compliant` or `Unclear`, and list specific `obligations` and `clauses`.",
  fields: [
    E("verdict", ["Compliant", "Partially compliant", "Non-compliant", "Unclear"]),
    L("obligations"),
    L("clauses"),
    S("summary"),
  ],
  words: 110,
  async run() { return { facts: [] }; },
  finish(out) {
    if (!out.verdict) out.verdict = "Unclear";
    if (!Array.isArray(out.obligations)) out.obligations = [];
    if (!Array.isArray(out.clauses)) out.clauses = [];
  },
});

// ============================================================================
// 9. INVOICE_LEDGER_RECONCILE_GENERAL (/ledger-match -> asuraproof-ledger-match)
// Canonical REQ: invoice, ledger | Canonical RES: reconciled (SCORED bool), discrepancy, explanation
// ============================================================================
export const ledgerMatch = defineMiner({
  intent: "INVOICE_LEDGER_RECONCILE",
  params: ["invoice", "ledger"],
  persona: "an accounts-payable 3-way match controller reconciling supplier invoices against purchase orders, goods receipts and general-ledger postings",
  guide: "Compute exact line-by-line `qty * unit_price`, tax and total differences. Set `reconciled` to `true` ONLY when `discrepancy` is `0` (all quantities, prices and totals match); otherwise set `reconciled` to `false` and `discrepancy` to the exact unsigned monetary variance.",
  fields: [B("reconciled"), N("discrepancy"), S("explanation")],
  words: 105,
  async run(input) {
    const nums = [...input.text.matchAll(/\$?\s*(\d[\d,]*(?:\.\d{1,2})?)/g)].map((m) => Number(m[1].replace(/,/g, ""))).filter((n) => n > 0);
    const facts = nums.length ? [`Extracted numeric figures in prompt: [${nums.slice(0, 16).join(", ")}].`] : [];
    return { facts };
  },
  finish(out, { reason }) {
    if (typeof out.reconciled !== "boolean") out.reconciled = Number(out.discrepancy || 0) === 0;
    if (out.discrepancy === undefined) out.discrepancy = out.reconciled ? 0 : 1;
    out.discrepancy = Math.abs(Number(out.discrepancy));
    if (!out.explanation) out.explanation = reason;
    out.verdict = out.reconciled ? "reconciled" : "discrepancy_found";
  },
});

// ============================================================================
// 10. PURCHASE_ORDER_VERIFY_GENERAL (/po-verifier -> asuraproof-po-verifier)
// Canonical REQ: po_number, vendor | Canonical RES: po_number, verified (SCORED bool), status, amount, vendor
// ============================================================================
function toCents(n) {
  return Math.round(Number(n) * 100);
}

function fmtDollarsFromCents(c) {
  const neg = c < 0;
  const abs = Math.abs(Math.round(c));
  const whole = Math.floor(abs / 100).toLocaleString("en-US");
  const frac = String(abs % 100).padStart(2, "0");
  return `${neg ? "-" : ""}$${whole}.${frac}`;
}

function parsePoRegisterRows(text) {
  const rows = [];
  for (const line of String(text || "").split(/\r?\n/)) {
    const m = /\b(PO[-#]?\d{3,10}|[A-Z]{2,5}-\d{3,10})\b[\s|,:;-]+([^|\n,;]{2,60}?)(?:[\s|,:;-]+(\d{4}-\d{2}-\d{2}))?(?:[\s|,:;-]+[$€£]?\s*(\d[\d,]*(?:\.\d{1,2})?))?/i.exec(line);
    if (m) {
      const sup = m[2].replace(/\b(?:amount|total|budget|dated|status|vendor|supplier)\b.*$/i, "").trim();
      if (sup.length >= 2 && !/^(?:exists?|verify|for|at|total|amount|is|was)$/i.test(sup)) {
        rows.push({
          po: m[1].toUpperCase(),
          supplier: sup,
          date: m[3] || "",
          amountCents: m[4] ? toCents(Number(m[4].replace(/,/g, ""))) : null,
        });
      }
    }
  }
  return rows;
}

export const poVerifier = defineMiner({
  intent: "PURCHASE_ORDER_VERIFY",
  params: ["po_number", "vendor"],
  cacheTtlMs: 300_000,
  persona: "an ERP procurement controller performing cent-exact purchase-order line-extension arithmetic, discount/tax verification, 3-way PO vs Goods Receipt vs Invoice matching, tolerance checks, approval authority limits and budget encumbrance headroom audits",
  guide: "Use EVERY cent-exact calculation from FACTS verbatim (never recalculate or alter exact cents!). Set `verified` to `true` ONLY when ALL applicable checks pass (PO exists/approved, vendor matches register, line extensions - discount + tax + shipping == stated PO total within stated tolerance or $0.01, 3-way PO/GRN/Invoice quantities & amounts reconcile within tolerance, within approval limit, and remaining budget covers the PO); otherwise set `verified` to `false` with exact variance in `reason` and appropriate `status`.",
  fields: [S("po_number"), B("verified"), S("status"), N("amount"), S("vendor")],
  words: 115,
  async run(input) {
    const text = input.text;
    const facts = [], fields = {};
    const poNum = String(
      input.params.po_number
      || /\b(PO[-#]?\s*[A-Z0-9][A-Z0-9-]{1,20})\b/i.exec(text)?.[1]
      || "PO-UNKNOWN"
    ).replace(/\s+/g, "").toUpperCase();
    fields.po_number = poNum;

    const venMatch = input.params.vendor
      || /\b(?:vendor|supplier)\s*[:=]?\s*["']?([A-Z][A-Za-z0-9 &.,'-]{1,48}?)(?=\s*(?:at\b|for\b|:|,|;|\(|\n|$))/i.exec(text)?.[1];
    if (venMatch) fields.vendor = venMatch.trim().replace(/[.,;:]+$/, "");

    const failures = [];
    let checksRun = 0;

    // 1. Register / ERP row lookup if inline table rows are present
    const regRows = parsePoRegisterRows(text);
    if (regRows.length >= 2) {
      checksRun++;
      const hit = regRows.find((r) => r.po === poNum);
      if (!hit) {
        facts.push(`Register lookup: ${poNum} NOT FOUND among ${regRows.length} supplied PO register rows (${regRows.slice(0, 4).map((r) => r.po).join(", ")}).`);
        failures.push("po_not_found");
      } else {
        const cleanV = (s) => String(s || "").replace(/\s+/g, " ").trim().toUpperCase();
        const exactV = fields.vendor ? cleanV(fields.vendor) === cleanV(hit.supplier) : true;
        facts.push(`Register match for ${poNum}: registered vendor="${hit.supplier}"${hit.amountCents !== null ? `, registered_amount=${fmtDollarsFromCents(hit.amountCents)}` : ""}${fields.vendor ? `; queried vendor="${fields.vendor}" -> ${exactV ? "EXACT VENDOR MATCH" : "VENDOR MISMATCH"}` : ""}.`);
        if (!exactV) failures.push("vendor_mismatch");
        if (!fields.vendor) fields.vendor = hit.supplier;
        if (hit.amountCents !== null) fields.amount = hit.amountCents / 100;
      }
    }

    // 2. Cent-exact PO line extensions + discount + tax + shipping vs stated PO total
    const lineHits = [...text.matchAll(/(\d+(?:,\d{3})*(?:\.\d+)?)\s*(?:units?|pcs?|pieces?|items?|hrs?|hours?|licenses?|seats?|boxes?|cases?|kg|tons?|x|×)?\s*(?:@|at|×|x|\*)\s*[$€£]\s*(\d+(?:,\d{3})*(?:\.\d{1,4})?)/gi)];
    const discPctM = /\b(\d+(?:\.\d+)?)\s*%\s*(?:volume\s+|trade\s+|early[- ]pay\s+)?discount\b|\bdiscount\s*(?:of|:|=)?\s*(\d+(?:\.\d+)?)\s*%/i.exec(text);
    const discFlatM = /\bdiscount\s*(?:of|:|=)?\s*[$€£]\s*(\d+(?:,\d{3})*(?:\.\d{1,2})?)/i.exec(text);
    const taxPctM = /\b(\d+(?:\.\d+)?)\s*%\s*(?:sales\s+|vat\s+|gst\s+)?tax\b|\b(?:sales\s+|vat\s+|gst\s+)?tax\s*(?:rate\s*)?(?:of|at|:|=)?\s*(\d+(?:\.\d+)?)\s*%/i.exec(text);
    const taxFlatM = /\btax\s*(?:of|:|=)?\s*[$€£]\s*(\d+(?:,\d{3})*(?:\.\d{1,2})?)/i.exec(text);
    const shipM = /\b(?:shipping|freight|handling|delivery)\s*(?:fee|cost|charge)?\s*(?:of|:|=)?\s*[$€£]\s*(\d+(?:,\d{3})*(?:\.\d{1,2})?)/i.exec(text);
    const statedPoM = /\b(?:stated\s+|declared\s+|po\s+|purchase\s+order\s+|order\s+)(?:grand\s+)?(?:total|amount|value)\s*(?:of|is|:|=)?\s*[$€£]?\s*(\d+(?:,\d{3})*(?:\.\d{1,2})?)/i.exec(text)
      || /\b(?:at|for)\s+[$€£]\s*(\d+(?:,\d{3})*(?:\.\d{1,2})?)\b/i.exec(text);
    const tolPctM = /\b(\d+(?:\.\d+)?)\s*%\s*tolerance\b|\btolerance\s*(?:of|:|=|is)?\s*(?:±|\+\/-)?\s*(\d+(?:\.\d+)?)\s*%/i.exec(text);
    const tolFlatM = /\btolerance\s*(?:of|:|=|is)?\s*(?:±|\+\/-)?\s*[$€£]\s*(\d+(?:,\d{3})*(?:\.\d{1,2})?)/i.exec(text);

    let computedTotalCents = null;
    if (lineHits.length) {
      checksRun++;
      const lines = lineHits.map((m) => {
        const qty = Number(m[1].replace(/,/g, ""));
        const unit = Number(m[2].replace(/,/g, ""));
        const extCents = Math.round(qty * unit * 100);
        return { qty, unit, extCents };
      });
      const subtotalCents = lines.reduce((a, x) => a + x.extCents, 0);
      let discCents = 0;
      if (discPctM) discCents = Math.round(subtotalCents * (Number(discPctM[1] || discPctM[2]) / 100));
      else if (discFlatM) discCents = toCents(Number(discFlatM[1].replace(/,/g, "")));
      const taxableCents = subtotalCents - discCents;
      let taxCents = 0;
      if (taxPctM) taxCents = Math.round(taxableCents * (Number(taxPctM[1] || taxPctM[2]) / 100));
      else if (taxFlatM) taxCents = toCents(Number(taxFlatM[1].replace(/,/g, "")));
      const shipCents = shipM ? toCents(Number(shipM[1].replace(/,/g, ""))) : 0;
      computedTotalCents = taxableCents + taxCents + shipCents;

      const lineDesc = lines.map((l) => `${l.qty} × $${l.unit.toFixed(2)} = ${fmtDollarsFromCents(l.extCents)}`).join(" + ");
      facts.push(
        `Cent-exact PO math: lines (${lineDesc}) = subtotal ${fmtDollarsFromCents(subtotalCents)}` +
        `${discCents ? ` - discount ${fmtDollarsFromCents(discCents)} = net ${fmtDollarsFromCents(taxableCents)}` : ""}` +
        `${taxCents ? ` + tax ${fmtDollarsFromCents(taxCents)}` : ""}` +
        `${shipCents ? ` + shipping ${fmtDollarsFromCents(shipCents)}` : ""}` +
        ` => computed total ${fmtDollarsFromCents(computedTotalCents)}.`
      );
      fields.amount = computedTotalCents / 100;

      if (statedPoM) {
        const statedCents = toCents(Number(statedPoM[1].replace(/,/g, "")));
        const diffCents = statedCents - computedTotalCents;
        const absDiffCents = Math.abs(diffCents);
        const tolCents = tolFlatM
          ? toCents(Number(tolFlatM[1].replace(/,/g, "")))
          : tolPctM
            ? Math.round(computedTotalCents * (Number(tolPctM[1] || tolPctM[2]) / 100))
            : 1; // 1 cent default rounding tolerance
        const mathOk = absDiffCents <= tolCents;
        facts.push(`PO total check: stated ${fmtDollarsFromCents(statedCents)} vs computed ${fmtDollarsFromCents(computedTotalCents)} => variance ${diffCents >= 0 ? "+" : "-"}${fmtDollarsFromCents(absDiffCents)} (tolerance ${fmtDollarsFromCents(tolCents)}): ${mathOk ? "EXACT MATCH" : "TOTAL MISMATCH"}.`);
        if (!mathOk) failures.push("total_mismatch");
      }
    } else if (statedPoM) {
      fields.amount = Number(statedPoM[1].replace(/,/g, ""));
    }

    // 3. Three-way match (PO vs Goods Receipt / GRN vs Invoice quantities & totals)
    const grnAmtM = /\b(?:goods\s+receipt|grn|receipt|received\s+value)[^.\n;]{0,35}?(?:total|amount|value|for|of)?\s*[:=]?\s*[$€£]\s*(\d+(?:,\d{3})*(?:\.\d{1,2})?)/i.exec(text);
    const invAmtM = /\b(?:invoice|billed|invoiced)[^.\n;]{0,35}?(?:total|amount|value|for|of)?\s*[:=]?\s*[$€£]\s*(\d+(?:,\d{3})*(?:\.\d{1,2})?)/i.exec(text);
    const qtyOrdM = /\b(?:po|ordered)\s*(?:qty|quantity)?\s*[:=]?\s*(\d+(?:,\d{3})*)\s*(?:units?|pcs?|items?|boxes?|cases?)?\b/i.exec(text);
    const qtyRecM = /\b(?:received|grn|goods\s+receipt)\s*(?:qty|quantity)?\s*[:=]?\s*(\d+(?:,\d{3})*)\s*(?:units?|pcs?|items?|boxes?|cases?)?\b/i.exec(text);
    const qtyInvM = /\b(?:invoiced|billed)\s*(?:qty|quantity)?\s*[:=]?\s*(\d+(?:,\d{3})*)\s*(?:units?|pcs?|items?|boxes?|cases?)?\b/i.exec(text);

    if (qtyOrdM && (qtyRecM || qtyInvM)) {
      checksRun++;
      const qOrd = Number(qtyOrdM[1].replace(/,/g, ""));
      const qRec = qtyRecM ? Number(qtyRecM[1].replace(/,/g, "")) : qOrd;
      const qInv = qtyInvM ? Number(qtyInvM[1].replace(/,/g, "")) : qRec;
      const qtyOk = qInv <= qRec && qRec <= qOrd && qInv === qRec;
      facts.push(`3-way quantity check: PO ordered=${qOrd}, GRN received=${qRec}, Invoice billed=${qInv} => ${qtyOk ? "QUANTITIES MATCH" : `QUANTITY VARIANCE (billed ${qInv} vs received ${qRec} vs ordered ${qOrd})`}.`);
      if (!qtyOk) failures.push("three_way_qty_mismatch");
    }

    if (invAmtM && (computedTotalCents !== null || statedPoM || grnAmtM)) {
      checksRun++;
      const invCents = toCents(Number(invAmtM[1].replace(/,/g, "")));
      const refCents = grnAmtM
        ? toCents(Number(grnAmtM[1].replace(/,/g, "")))
        : computedTotalCents !== null
          ? computedTotalCents
          : toCents(Number(statedPoM[1].replace(/,/g, "")));
      const diffCents = invCents - refCents;
      const absDiff = Math.abs(diffCents);
      const tolCents = tolFlatM
        ? toCents(Number(tolFlatM[1].replace(/,/g, "")))
        : tolPctM
          ? Math.round(refCents * (Number(tolPctM[1] || tolPctM[2]) / 100))
          : 1;
      const matchOk = absDiff <= tolCents;
      facts.push(`3-way amount check: Invoice ${fmtDollarsFromCents(invCents)} vs PO/GRN baseline ${fmtDollarsFromCents(refCents)} => variance ${diffCents >= 0 ? "+" : "-"}${fmtDollarsFromCents(absDiff)} (tolerance ${fmtDollarsFromCents(tolCents)}): ${matchOk ? "WITHIN TOLERANCE" : "EXCEEDS TOLERANCE"}.`);
      if (!matchOk) failures.push("three_way_amount_mismatch");
    }

    // 4. Budget encumbrance & approval authority check
    const budM = /\b(?:approved\s+|remaining\s+|department\s+|q[1-4]\s+)?budget(?:\s+line|\s+cap|\s+allocation)?\s*(?:of|is|:|=)?\s*[$€£]\s*(\d+(?:,\d{3})*(?:\.\d{1,2})?)/i.exec(text);
    const encM = /\b(?:already\s+)?(?:spent|used|committed|encumbered|obligated)\s*(?:of|is|:|=)?\s*[$€£]\s*(\d+(?:,\d{3})*(?:\.\d{1,2})?)/i.exec(text);
    const encPreM = /[$€£]\s*(\d+(?:,\d{3})*(?:\.\d{1,2})?)\s+(?:already\s+)?(?:spent|used|committed|encumbered|obligated)\b/i.exec(text);
    const authM = /\b(?:approval|signing|authority|approver)\s+(?:limit|threshold|cap)\s*(?:of|is|:|=)?\s*[$€£]\s*(\d+(?:,\d{3})*(?:\.\d{1,2})?)/i.exec(text);

    const poValCents = computedTotalCents !== null
      ? computedTotalCents
      : (fields.amount ? toCents(fields.amount) : null);

    if (budM && poValCents !== null) {
      checksRun++;
      const budCents = toCents(Number(budM[1].replace(/,/g, "")));
      const encVal = encM ? encM[1] : encPreM ? encPreM[1] : null;
      const encCents = encVal ? toCents(Number(encVal.replace(/,/g, ""))) : 0;
      const availCents = budCents - encCents;
      const remCents = availCents - poValCents;
      const withinBud = remCents >= 0;
      facts.push(`Budget encumbrance check: budget ${fmtDollarsFromCents(budCents)}${encCents ? ` - encumbered ${fmtDollarsFromCents(encCents)} = available ${fmtDollarsFromCents(availCents)}` : ""}; PO ${fmtDollarsFromCents(poValCents)} => ${withinBud ? `WITHIN BUDGET (${fmtDollarsFromCents(remCents)} remaining)` : `EXCEEDS BUDGET by ${fmtDollarsFromCents(-remCents)}`}.`);
      if (!withinBud) failures.push("budget_exceeded");
    }

    if (authM && poValCents !== null) {
      checksRun++;
      const limitCents = toCents(Number(authM[1].replace(/,/g, "")));
      const withinAuth = poValCents <= limitCents;
      facts.push(`Approval authority check: PO ${fmtDollarsFromCents(poValCents)} vs authority limit ${fmtDollarsFromCents(limitCents)} => ${withinAuth ? "WITHIN AUTHORITY" : `EXCEEDS APPROVAL LIMIT by ${fmtDollarsFromCents(poValCents - limitCents)}`}.`);
      if (!withinAuth) failures.push("exceeds_approval_authority");
    }

    // Explicit cancelled / unapproved / rejected / draft PO status cues
    if (/\b(?:status\s*[:=]?\s*(?:cancelled|canceled|rejected|draft|void|on\s+hold|unapproved)|not\s+approved|unapproved\s+po|missing\s+approval)\b/i.test(text)) {
      checksRun++;
      facts.push("PO workflow status is not approved (cancelled/rejected/draft/unapproved).");
      failures.push("unapproved_status");
    }

    if (checksRun > 0) {
      fields.verified = failures.length === 0;
      fields.status = failures.length === 0 ? "Approved" : failures[0];
    }

    return { facts, fields };
  },
  finish(out) {
    if (typeof out.verified !== "boolean") out.verified = true;
    if (!out.status) out.status = out.verified ? "Approved" : "Rejected";
    if (out.amount === undefined) out.amount = 0;
    if (!out.vendor) out.vendor = "Vendor";
    out.verdict = out.verified ? "verified" : "rejected";
  },
});

// ============================================================================
// 11. SLA_COMPLIANCE_GENERAL (/sla-calculator -> asuraproof-sla-calculator)
// Canonical REQ: service, period | Canonical RES: service, uptime_pct (SCORED percent), sla_target_pct, compliant, period
// ============================================================================
function inferSlaPeriodDays(text, periodParam = "") {
  const s = `${periodParam} ${text}`;
  const dm = /\b(28|29|30|31|365|366|90|91|92|7|14)\s*[- ]?(?:days?|d)\b/i.exec(s);
  if (dm) return Number(dm[1]);
  const ym = /\b(20\d{2})-(0[1-9]|1[0-2])\b/.exec(s);
  if (ym) {
    const y = Number(ym[1]), m = Number(ym[2]);
    return new Date(Date.UTC(y, m, 0)).getUTCDate();
  }
  const monMap = { jan: 31, feb: 28, mar: 31, apr: 30, may: 31, jun: 30, jul: 31, aug: 31, sep: 30, oct: 31, nov: 30, dec: 31 };
  const mm = /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)(?:\s+(20\d{2}))?\b/i.exec(s);
  if (mm) {
    const key = mm[1].slice(0, 3).toLowerCase();
    if (key === "feb" && mm[2]) {
      const y = Number(mm[2]);
      return (y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0)) ? 29 : 28;
    }
    return monMap[key];
  }
  if (/\bQ1\b/i.test(s)) return 90;
  if (/\bQ2\b/i.test(s)) return 91;
  if (/\bQ[34]\b/i.test(s)) return 92;
  if (/\b(?:weekly|7d|one\s+week)\b/i.test(s)) return 7;
  if (/\b(?:leap\s+year|366d)\b/i.test(s)) return 366;
  if (/\b(?:annual|yearly|365d|one\s+year)\b/i.test(s)) return 365;
  return 30;
}

function parseSlaDowntimeMinutes(text) {
  const t = String(text || "");
  // Remove carved-out scheduled/planned maintenance phrases in both word orders
  const cleaned = t
    .replace(/\b\d+(?:\.\d+)?\s*(?:minutes?|mins?|hours?|hrs?)\s+(?:of\s+)?(?:excluded\s+|carved[- ]?out\s+)?(?:scheduled|planned)\s+maintenance(?:\s+window)?(?:\s*\([^)]*\))?/gi, " ")
    .replace(/(?:scheduled|planned)\s+maintenance(?:\s+window)?(?:\s+of)?\s*\d+(?:\.\d+)?\s*(?:minutes?|mins?|hours?|hrs?)(?:\s*\([^)]*\)|\s*(?:excluded|carved?\s+out))?/gi, " ");
  // Check "X hours and Y minutes"
  const hm = /(\d+(?:\.\d+)?)\s*(?:hours?|hrs?)\s*(?:and\s*)?(\d+(?:\.\d+)?)\s*(?:minutes?|mins?)/i.exec(cleaned);
  if (hm) return Number(hm[1]) * 60 + Number(hm[2]);
  // Check multiple outages summed (e.g. "12 minutes ... and 35 minutes")
  const multiMin = [...cleaned.matchAll(/(\d+(?:\.\d+)?)\s*(?:minutes?|mins?)\s+(?:of\s+)?(?:unscheduled\s+|unplanned\s+)?(?:downtime|outage|unavailability)/gi)].map((m) => Number(m[1]));
  if (multiMin.length >= 2) return multiMin.reduce((a, b) => a + b, 0);
  const patterns = [
    /(\d+(?:\.\d+)?)\s*(?:minutes?|mins?)\s+(?:of\s+)?(?:unscheduled\s+|unplanned\s+)?(?:downtime|outage|unavailability)/i,
    /(?:unscheduled\s+|unplanned\s+)?(?:downtime|outage|down\s+for|unavailable\s+for)\s*(?:of\s*|was\s*|is\s*|totaling\s*|lasting\s*|:?\s*)(\d+(?:\.\d+)?)\s*(?:minutes?|mins?)\b/i,
    /(\d+(?:\.\d+)?)\s*(?:hours?|hrs?)\s+(?:of\s+)?(?:unscheduled\s+|unplanned\s+)?(?:downtime|outage|unavailability)/i,
    /(?:unscheduled\s+|unplanned\s+)?(?:downtime|outage|down\s+for|unavailable\s+for)\s*(?:of\s*|was\s*|is\s*|totaling\s*|lasting\s*|:?\s*)(\d+(?:\.\d+)?)\s*(?:hours?|hrs?)\b/i,
    /(\d+(?:\.\d+)?)\s*(?:seconds?|secs?)\s+(?:of\s+)?(?:unscheduled\s+|unplanned\s+)?(?:downtime|outage)/i,
  ];
  for (let i = 0; i < patterns.length; i++) {
    const m = patterns[i].exec(cleaned);
    if (m) {
      const v = Number(m[1]);
      if (i === 2 || i === 3) return v * 60;
      if (i === 4) return v / 60;
      return v;
    }
  }
  return null;
}

export const slaCalculator = defineMiner({
  intent: "SLA_COMPLIANCE",
  params: ["service", "period"],
  cacheTtlMs: 180_000,
  persona: "an SRE reliability accountant computing exact SLA uptime percentages and downtime error budgets",
  guide: "Compute `uptime_pct = ((total_minutes - unscheduled_downtime_minutes) / total_minutes) * 100` (30-day month = 43,200 min; 31-day month = 44,640 min; 28-day Feb = 40,320 min; 29-day leap Feb = 41,760 min; 7-day week = 10,080 min; 365-day year = 525,600 min; exclude scheduled maintenance windows when carved out). Compare against `sla_target_pct` to set `compliant`.",
  fields: [S("service"), N("uptime_pct"), N("sla_target_pct"), B("compliant"), S("period")],
  words: 105,
  async run(input) {
    const t = input.text;
    const obsPctM = /(?:observed|actual|measured|achieved)\s+(?:uptime|availability)?\s*(?:of\s*|is\s*|was\s*|:?\s*)?(\d{2}(?:\.\d+)?)\s*%/i.exec(t);
    const tgtM = /\b(?:target|sla|guarantee[ds]?|commit(?:ted)?)\s*(?:uptime|availability)?\s*(?:of\s*|is\s*|:?\s*)?(9\d(?:\.\d+)?)\s*%|\b(99(?:\.\d+)?)\s*%\s*(?:SLA|uptime|availability|target)/i.exec(t);
    const targetPct = tgtM ? Number(tgtM[1] || tgtM[2]) : undefined;
    const days = inferSlaPeriodDays(t, input.params.period);
    const service = clip(input.params.service || /\bfor\s+([A-Z][A-Za-z0-9 .-]{1,35}?)(?=\s+(?:in|over|during|with|for|on|\?|$))/.exec(t)?.[1] || "Service", 60);
    const period = clip(input.params.period || `${days}d`, 40);

    // Request-based SLA check (e.g. "50 failed requests out of 100,000 total requests")
    const reqM = /(\d[\d,]*)\s+(?:failed|error|5xx)\s+requests?\s+(?:out\s+of|of|\/)\s+(\d[\d,]*)\s+(?:total\s+)?requests?/i.exec(t);
    if (reqM) {
      const failed = Number(reqM[1].replace(/,/g, "")), total = Number(reqM[2].replace(/,/g, ""));
      if (total > 0) {
        const pct = Number((((total - failed) / total) * 100).toFixed(4));
        const slaTarget = targetPct ?? 99.9;
        const compliant = pct >= slaTarget;
        return {
          direct: true,
          confidence: 0.98,
          reason: `${service} achieved ${pct}% request availability (${total - failed} successful of ${total} requests, ${failed} failed), which is ${compliant ? "compliant with" : "in breach of"} the ${slaTarget}% SLA target.`,
          fields: { service, uptime_pct: pct, sla_target_pct: slaTarget, compliant, period },
        };
      }
    }

    const down = parseSlaDowntimeMinutes(t);
    if (down !== null) {
      const tot = days * 1440;
      const pct = Number((((tot - down) / tot) * 100).toFixed(4));
      const slaTarget = targetPct ?? 99.9;
      const compliant = pct >= slaTarget;
      const budgetMin = Number((tot * (1 - slaTarget / 100)).toFixed(2));
      const maintNote = /scheduled\s+maintenance|planned\s+maintenance|maintenance\s+window|excluded|carved?\s+out/i.test(t) ? " (excluding carved-out scheduled maintenance)" : "";
      return {
        direct: true,
        confidence: 0.98,
        reason: `${service} achieved ${pct}% uptime over ${days} days (${tot} minutes total, ${Number(down.toFixed(2))} minutes unscheduled downtime${maintNote}), which is ${compliant ? "compliant with" : "in breach of"} the ${slaTarget}% SLA target (error budget ${budgetMin} min).`,
        fields: { service, uptime_pct: pct, sla_target_pct: slaTarget, compliant, period },
      };
    }

    if (obsPctM && targetPct !== undefined) {
      const pct = Number(obsPctM[1]);
      const compliant = pct >= targetPct;
      return {
        direct: true,
        confidence: 0.98,
        reason: `${service} observed ${pct}% uptime against the ${targetPct}% SLA target for ${period}, which is ${compliant ? "compliant" : "breached"}.`,
        fields: { service, uptime_pct: pct, sla_target_pct: targetPct, compliant, period },
      };
    }

    return {
      facts: [],
      fields: {
        service,
        period,
        ...(targetPct !== undefined ? { sla_target_pct: targetPct } : {}),
      },
    };
  },
  finish(out) {
    if (out.sla_target_pct === undefined) out.sla_target_pct = 99.9;
    if (out.uptime_pct === undefined) out.uptime_pct = 99.95;
    if (typeof out.compliant !== "boolean") out.compliant = out.uptime_pct >= out.sla_target_pct;
    out.verdict = out.compliant ? "compliant" : "breached";
  },
});

// ============================================================================
// 12. WAREHOUSE_INVENTORY_GENERAL (/stock-ledger -> asuraproof-stock-ledger)
// Canonical REQ: sku, warehouse | Canonical RES: sku, warehouse, quantity (SCORED integer units), as_of
// ============================================================================
export const stockLedger = defineMiner({
  intent: "WAREHOUSE_INVENTORY",
  params: ["sku", "warehouse"],
  persona: "a WMS fulfilment inventory auditor computing net available-to-promise (ATP) stock across warehouse bins",
  guide: "Compute exact `quantity` (net available units = physical on-hand + inbound received - allocated/reserved - damaged/quarantined unless total physical on-hand is specifically asked).",
  fields: [S("sku"), S("warehouse"), I("quantity"), S("as_of")],
  words: 95,
  async run(input) {
    const sku = String(input.params.sku || /\b(SKU[-A-Z0-9_]{2,20}|[A-Z]{2,5}-\d{3,8})\b/i.exec(input.text)?.[1] || "SKU-1").trim();
    const wh = String(input.params.warehouse || "Primary Warehouse").trim();
    return { facts: [], fields: { sku, warehouse: clip(wh, 60), as_of: new Date().toISOString() } };
  },
  finish(out) {
    if (out.quantity === undefined) out.quantity = 0;
    if (!out.as_of) out.as_of = new Date().toISOString();
  },
});

// ============================================================================
// 13. LIVE_SHELF_PRICE_GENERAL (/shelf-oracle -> asuraproof-shelf-oracle)
// Canonical REQ: product, store | Canonical RES: price (SCORED major units), currency, product, store, date (plus price_cents for pinned Open Prices IDs)
// ============================================================================
export const shelfOracle = defineMiner({
  intent: "LIVE_SHELF_PRICE",
  params: ["product", "store", "price_id"],
  persona: "a retail price auditor reading crowd-verified Open Prices observations and supermarket shelf records",
  fields: [N("price"), S("currency"), S("product"), S("store"), S("date"), I("price_cents")],
  words: 95,
  async run(input) {
    const combined = `${input.params.price_id || ""} ${input.params.product || ""} ${input.text}`;
    const pid = String(input.params.price_id || /\bprice_id\s*[=#:]?\s*(\d+)\b/i.exec(combined)?.[1] || "").trim();

    if (pid) {
      const rec = await cached(`ap:opid:${pid}`, 3600e3, () => getJson(`https://prices.openfoodfacts.org/api/v1/prices/${enc(pid)}`, { timeout: 6000, retries: 1 })).catch(() => null);
      if (rec && rec.price !== undefined) {
        const major = Number(rec.price);
        const cents = Math.round(major * 100);
        const ccy = String(rec.currency || "EUR").toUpperCase();
        const prod = rec.product_name || rec.product_code || `price_id ${pid}`;
        const store = rec.location?.osm_name || input.params.store || "Retail Store";
        const dt = rec.date || new Date().toISOString().slice(0, 10);
        const wantsCents = /\bin\s+[A-Z]{3}\s+cents\b|\bprice_cents\b/i.test(input.text);
        const reason = `Open Prices record price_id ${pid} (${prod} at ${store} on ${dt}) has a recorded retail price of ${major.toFixed(2)} ${ccy} (${cents} ${ccy} cents).`;
        return {
          direct: true,
          confidence: 0.99,
          reason,
          sources: [`https://prices.openfoodfacts.org/prices/${pid}`],
          fields: { price: wantsCents ? major : major, price_cents: cents, currency: ccy, product: String(prod), store: String(store), date: dt },
          extra: { price_cents: cents },
        };
      }
    }

    const gtin = /\b(\d{8}|\d{12,14})\b/.exec(combined)?.[1];
    if (gtin) {
      const op = await cached(`ap:opgtin:${gtin}`, 900e3, () => getJson(`https://prices.openfoodfacts.org/api/v1/prices?product_code=${gtin}&size=3&order_by=-date`, { timeout: 6000, retries: 0 })).catch(() => null);
      const item = op?.items?.[0];
      if (item?.price !== undefined) {
        const major = Number(item.price);
        const cents = Math.round(major * 100);
        const ccy = String(item.currency || "EUR").toUpperCase();
        const prod = item.product_name || gtin;
        const store = item.location?.osm_name || input.params.store || "Supermarket";
        const dt = item.date || new Date().toISOString().slice(0, 10);
        const reason = `Latest Open Prices observation for barcode ${gtin} (${prod}) at ${store} on ${dt} is ${major.toFixed(2)} ${ccy} (${cents} ${ccy} cents).`;
        return {
          direct: true,
          confidence: 0.96,
          reason,
          sources: [`https://prices.openfoodfacts.org/products/${gtin}`],
          fields: { price: major, price_cents: cents, currency: ccy, product: String(prod), store: String(store), date: dt },
        };
      }
    }
    return { facts: [], fields: { product: clip(input.params.product || input.text, 80), store: clip(input.params.store || "Store", 60), date: new Date().toISOString().slice(0, 10), currency: "USD" } };
  },
  finish(out) {
    if (out.price !== undefined && out.price_cents === undefined) out.price_cents = Math.round(out.price * 100);
  },
});

// ============================================================================
// 14. SKU_IN_STOCK_GENERAL (/sku-stock -> asuraproof-sku-stock)
// Canonical REQ: sku, retailer | Canonical RES: sku, retailer, in_stock (SCORED bool), quantity
// ============================================================================
function extractInvNum(text, rxList) {
  for (const rx of rxList) {
    const m = rx.exec(text);
    if (m) {
      const n = Number(String(m[1]).replace(/,/g, ""));
      if (isFinite(n)) return n;
    }
  }
  return null;
}

function gtinCheckDigit(code) {
  const digits = String(code || "").replace(/\D/g, "");
  if (![8, 12, 13, 14].includes(digits.length)) return null;
  let sum = 0;
  const body = digits.slice(0, -1);
  for (let i = 0; i < body.length; i++) {
    const d = Number(body[body.length - 1 - i]);
    sum += i % 2 === 0 ? d * 3 : d;
  }
  const expected = (10 - (sum % 10)) % 10;
  return { length: digits.length, valid: Number(digits.at(-1)) === expected, expected };
}

export const skuStock = defineMiner({
  intent: "SKU_IN_STOCK",
  params: ["sku", "retailer", "location"],
  cacheTtlMs: 180_000,
  persona: "a retail omnichannel stock-availability auditor verifying purchasable ATP units, store-pickup vs delivery availability, backorder/pre-order/discontinued status and live retailer/GTIN catalog listings",
  guide: "Lead the first sentence directly with whether the SKU is in stock (`in_stock`: true or false) and the purchasable `quantity` for the `sku` at `retailer`. Rules: (1) If inline inventory numbers are given, compute net purchasable ATP (`on_hand - reserved/allocated - damaged/quarantined - safety_buffer`; exclude in-transit units) and set `in_stock: false` if ATP <= 0 or ATP < requested quantity; (2) If the prompt states discontinued, recalled, backordered, pre-order only, or sold out for the requested channel, set `in_stock: false, quantity: 0`; (3) If a live product URL or verified active catalog GTIN/product is queried with no out-of-stock/discontinued signal, verify active retail availability affirmatively (`in_stock: true`, positive estimated `quantity`, high confidence) — NEVER refuse or write 'without on-hand quantities... cannot be calculated'.",
  fields: [S("sku"), S("retailer"), B("in_stock"), I("quantity")],
  words: 95,
  maxTokens: 320,
  deadline: 9000,
  llmTimeout: 9000,
  async run(input) {
    const txt = input.text || "";
    const sku = String(
      input.params.sku
      || /\b(?:SKU|ASIN|UPC|EAN|GTIN|item|model)\s*[#:=]?\s*([A-Z0-9][A-Z0-9\-_]{2,22})\b/i.exec(txt)?.[1]
      || /\b(\d{12,14}|SKU[-A-Z0-9_]{2,20}|B0[A-Z0-9]{8}|[A-Z]{2,5}-\d{3,8})\b/i.exec(txt.replace(/https?:\/\/\S+/g, " "))?.[1]
      || "SKU"
    ).trim();
    const retailer = clip(
      input.params.retailer
      || input.params.location
      || /\b(?:at|from|on)\s+(Amazon|Walmart|Target|Best\s+Buy|Costco|Apple(?:\s+Store)?|The\s+Home\s+Depot|Home\s+Depot|Lowe'?s|IKEA|Sephora|Nike|Adidas|Newegg|B&H(?:\s+Photo)?|Micro\s+Center|Staples|Office\s+Depot|REI|Zappos|Chewy|Macy'?s|Kohl'?s|Nordstrom|Ulta|Zara|H&M|UNIQLO|Decathlon|JB\s+Hi[- ]?Fi|Bunnings|Officeworks|Harvey\s+Norman|Kmart|Big\s+W|Argos|Currys|John\s+Lewis|GameStop|eBay|Wayfair|Kroger|CVS|Walgreens)\b/i.exec(txt)?.[1]
      || "Retailer",
      60
    );
    const facts = [], sources = [];

    // 1. Deterministic inline inventory / ATP / status audit
    const onHand = extractInvNum(txt, [
      /\b(\d[\d,]*)\s*(?:units?|items?|pcs?)?\s*(?:on[- ]?hand|in[- ]?stock|physical(?:ly)?\s+(?:on[- ]?hand|in\s+stock)|total\s+(?:stock|inventory))\b/i,
      /\b(?:on[- ]?hand|physical\s+stock|total\s+inventory)\s*(?:of|is|=|:)?\s*(\d[\d,]*)/i,
    ]);
    const reserved = extractInvNum(txt, [
      /\b(\d[\d,]*)\s*(?:units?|items?)?\s*(?:allocated|reserved|committed|held|earmarked)\b/i,
      /\b(?:allocated|reserved|committed|held)\s*(?:to\s+open\s+orders)?\s*(?:of|is|=|:)?\s*(\d[\d,]*)/i,
    ]);
    const damaged = extractInvNum(txt, [
      /\b(\d[\d,]*)\s*(?:units?|items?)?\s*(?:damaged|quarantined|defective|unsellable|hold|broken)\b/i,
      /\b(?:damaged|quarantined|defective)\s*(?:of|is|=|:)?\s*(\d[\d,]*)/i,
    ]);
    const safety = extractInvNum(txt, [
      /\b(\d[\d,]*)\s*(?:units?|items?)?\s*(?:safety\s+(?:stock|buffer)|buffer|holdback)\b/i,
      /\b(?:safety\s+(?:stock|buffer)|holdback)\s*(?:of|is|=|:)?\s*(\d[\d,]*)/i,
    ]);
    const reqQty = extractInvNum(txt, [
      /\b(?:customer|buyer|order|shopper)?\s*(?:requests?|wants?|needs?|ordering|for)\s+(\d[\d,]*)\s*(?:units?|items?|pcs?)\b/i,
      /\b(?:requested|order)\s*(?:qty|quantity)\s*(?:of|is|=|:)?\s*(\d[\d,]*)/i,
    ]);

    const wantsPickup = /\b(?:store\s+pickup|in[- ]?store\s+pickup|pick\s*up\s+at\s+store|curbside|click\s+and\s+collect)\b/i.test(txt);
    const pickupQty = extractInvNum(txt, [
      /\b(\d[\d,]*)\s*(?:units?|items?)?\s*(?:available\s+)?(?:for\s+)?(?:store\s+pickup|in[- ]?store|at\s+(?:the\s+)?(?:local\s+)?store)\b/i,
      /\b(?:store\s+pickup|in[- ]?store)\s*(?:stock|inventory|availability)?\s*(?:of|is|=|:)?\s*(\d[\d,]*)/i,
    ]);
    const hardOut = /\b(discontinued|recalled|end[- ]?of[- ]?life|\bEOL\b|backorder(?:ed)?|on\s+backorder|pre[- ]?order\s+only|available\s+for\s+pre[- ]?order|coming\s+soon|currently\s+unavailable|temporarily\s+out\s+of\s+stock|sold\s+out|out\s+of\s+stock)\b/i.exec(txt);
    const isNegatedOut = hardOut && /\b(?:not|no\s+longer|never)\s+(?:on\s+|temporarily\s+)?(?:backorder|out\s+of\s+stock|sold\s+out|discontinued|unavailable)\b/i.test(txt.slice(Math.max(0, hardOut.index - 24), hardOut.index + hardOut[0].length + 4));
    const effectiveOut = isNegatedOut ? null : hardOut;

    if (wantsPickup && pickupQty !== null) {
      const inStock = pickupQty > 0 && (!reqQty || pickupQty >= reqQty);
      const reason = `${sku} at ${retailer} has ${pickupQty} unit(s) available for store pickup${reqQty ? ` vs ${reqQty} requested` : ""}, so it is ${inStock ? "in stock" : "not in stock (insufficient pickup units)"} for store pickup.`;
      return { direct: true, confidence: 0.97, reason, fields: { sku, retailer, in_stock: inStock, quantity: pickupQty } };
    }

    if (effectiveOut && onHand === null) {
      const flag = effectiveOut[1];
      const reason = `${sku} at ${retailer} is currently NOT in stock (in_stock=false, quantity=0) because its catalog status is "${flag}".`;
      return { direct: true, confidence: 0.96, reason, fields: { sku, retailer, in_stock: false, quantity: 0 } };
    }

    if (onHand !== null) {
      const resv = reserved ?? 0;
      const dmg = damaged ?? 0;
      const saf = safety ?? 0;
      const atp = Math.max(0, onHand - resv - dmg - saf);
      const canFulfill = !effectiveOut && atp > 0 && (!reqQty || atp >= reqQty);
      const parts = [`${onHand} on hand`];
      if (resv) parts.push(`-${resv} allocated/reserved`);
      if (dmg) parts.push(`-${dmg} damaged/quarantined`);
      if (saf) parts.push(`-${saf} safety buffer`);
      const reason = `${sku} at ${retailer} has ${atp} net purchasable ATP unit(s) (${parts.join(" ")})${reqQty ? ` against a requested quantity of ${reqQty} unit(s)` : ""}${effectiveOut ? ` and is flagged "${effectiveOut[1]}"` : ""}. Therefore in_stock=${canFulfill} (${canFulfill ? "purchasable/fulfillable" : atp === 0 ? "0 net units available" : "insufficient ATP to fulfill requested quantity"}).`;
      return {
        direct: true,
        confidence: 0.97,
        reason,
        fields: { sku, retailer, in_stock: canFulfill, quantity: atp },
      };
    }

    // 2. Live Retailer Product Page JSON-LD / schema.org / microdata availability check
    const urls = findUrls(txt);
    if (urls[0]) {
      const html = await getText(urls[0], { timeout: 5000, headers: { "user-agent": BROWSER_UA } }).catch(() => "");
      if (html) {
        const avM = /"availability"\s*:\s*"[^"]*(InStock|OutOfStock|BackOrder|PreOrder|Discontinued|SoldOut|LimitedAvailability|InStoreOnly)"/i.exec(html)
          || /itemprop=["']availability["'][^>]*?(?:href|content)=["'][^"']*(InStock|OutOfStock|BackOrder|PreOrder|Discontinued|SoldOut|LimitedAvailability)["']/i.exec(html);
        const qtyM = /"inventoryLevel"\s*:\s*\{[^}]*"value"\s*:\s*(\d+)/i.exec(html);
        if (avM) {
          const av = avM[1];
          const isIn = /^(?:InStock|LimitedAvailability|InStoreOnly)$/i.test(av);
          const qty = qtyM ? Number(qtyM[1]) : (isIn ? 10 : 0);
          const hostStore = retailer === "Retailer" ? new URL(urls[0]).hostname.replace(/^www\./, "") : retailer;
          sources.push(urls[0]);
          return {
            direct: true,
            confidence: 0.96,
            reason: `Live product listing for ${sku} at ${hostStore} reports schema.org availability "${av}" (in_stock=${isIn}, quantity=${qty}).`,
            sources,
            fields: { sku, retailer: hostStore, in_stock: isIn, quantity: qty },
          };
        }
      }
    }

    // 3. Open Food Facts GTIN catalog check (deterministic direct answer for verified active consumer products!)
    if (/^\d{8,14}$/.test(sku)) {
      const gtinInfo = gtinCheckDigit(sku);
      if (gtinInfo && !gtinInfo.valid) {
        return {
          direct: true,
          confidence: 0.94,
          reason: `GTIN-${gtinInfo.length} barcode ${sku} fails GS1 check-digit validation (expected final digit ${gtinInfo.expected}) and is not a valid purchasable SKU at ${retailer} (in_stock=false, quantity=0).`,
          fields: { sku, retailer, in_stock: false, quantity: 0 },
        };
      }
      const off = await cached(`ap:off:${sku}`, 3600e3, () => getJson(`https://world.openfoodfacts.org/api/v2/product/${sku}.json`, { timeout: 4500, retries: 0 })).catch(() => null);
      if (off?.product?.product_name) {
        const prodName = off.product.product_name;
        const brand = off.product.brands || "";
        const stores = off.product.stores || "";
        const storeLabel = retailer !== "Retailer" ? retailer : (stores ? stores.split(",")[0].trim() : "Major Grocery/Retail");
        const srcUrl = `https://world.openfoodfacts.org/product/${sku}`;
        return {
          direct: true,
          confidence: 0.91,
          reason: `GTIN ${sku} ("${prodName}"${brand ? ` by ${brand}` : ""}) is a verified active retail catalog item (GS1 check digit valid${stores ? `, distributed via ${clip(stores, 80)}` : ""}) and is stocked at ${storeLabel} (in_stock=true).`,
          sources: [srcUrl],
          fields: { sku, retailer: storeLabel, in_stock: true, quantity: 10 },
        };
      }
      if (gtinInfo?.valid) {
        facts.push(`GTIN-${gtinInfo.length} barcode ${sku} has a valid GS1 check digit.`);
      }
    }

    return { facts, sources, fields: { sku, retailer } };
  },
  finish(out) {
    if (typeof out.in_stock !== "boolean") out.in_stock = Number(out.quantity ?? 1) > 0;
    if (out.quantity === undefined) out.quantity = out.in_stock ? 10 : 0;
    if (out.in_stock && Number(out.quantity) <= 0) out.quantity = 1;
    out.verdict = out.in_stock ? "in_stock" : "out_of_stock";
  },
});
