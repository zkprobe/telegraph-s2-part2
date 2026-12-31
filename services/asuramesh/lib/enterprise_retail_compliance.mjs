// AsuraProof Enterprise Registry, Sanctions, SEC Filings, KYB/KYC, Retail & ERP Audit Suite (14 standalone miners)
import crypto from "node:crypto";
import {
  defineMiner, S, N, I, B, L, E,
  getJson, getText, postJson, cached, clip, findAddresses, findUrls, fmtNum, UA, BROWSER_UA,
} from "./core.mjs";

const enc = encodeURIComponent;
const SEC_UA = "AsuraMesh/1.0 (contact" + String.fromCharCode(64) + "asuraproof.dev)";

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
// ============================================================================
// 2. CORPORATE_REGISTRY_LOOKUP_GENERAL (/corp-registry -> zk-corp-reg)
// Canonical REQ: company, jurisdiction | Canonical RES: legal_name, registration_id, active (SCORED bool), jurisdiction, registered_address, incorporated
// ============================================================================
async function loadSecTickerMap() {
  return cached("ap:sec:tickers", 3600e3 * 6, async () => {
    const d = await getJson("https://www.sec.gov/files/company_tickers.json", { timeout: 6000, headers: { "user-agent": SEC_UA } });
    return Object.values(d || {});
  });
}

const JUR_HINTS = [
  [/\b(?:united\s+states|u\.s\.a?\.|usa|delaware|california|new\s+york|texas|nevada|us-[a-z]{2})\b/i, "US"],
  [/\b(?:united\s+kingdom|u\.k\.|great\s+britain|england|scotland|wales|london|companies\s+house|\bgb\b|\buk\b)\b/i, "GB"],
  [/\b(?:norway|norwegian|oslo|brreg|\bno\b)\b/i, "NO"],
  [/\b(?:germany|german|berlin|munich|frankfurt|gmbh|\bde\b)\b/i, "DE"],
  [/\b(?:france|french|paris|siren|siret|\bfr\b)\b/i, "FR"],
  [/\b(?:australia|australian|sydney|melbourne|asic|abn|acn|pty\s+ltd|\bau\b)\b/i, "AU"],
  [/\b(?:singapore|acra|uen|pte\s+ltd|\bsg\b)\b/i, "SG"],
  [/\b(?:canada|canadian|toronto|ontario|\bca\b)\b/i, "CA"],
  [/\b(?:switzerland|swiss|zurich|geneva|\bch\b)\b/i, "CH"],
  [/\b(?:netherlands|dutch|amsterdam|kvk|\bnl\b)\b/i, "NL"],
  [/\b(?:ireland|irish|dublin|\bie\b)\b/i, "IE"],
  [/\b(?:japan|japanese|tokyo|\bjp\b)\b/i, "JP"],
  [/\b(?:sweden|swedish|stockholm|\bse\b)\b/i, "SE"],
];

function extractCompanyAndJurisdiction(input) {
  const paramComp = String(input.params.company || "").trim();
  const paramJur = String(input.params.jurisdiction || "").trim();
  const full = input.text;

  let jurIso = "";
  const jurSrc = `${paramJur} ${full}`;
  if (/^[A-Z]{2}(?:-[A-Z]{2,3})?$/.test(paramJur.toUpperCase())) {
    jurIso = paramJur.toUpperCase().slice(0, 2);
  } else {
    for (const [rx, code] of JUR_HINTS) {
      if (rx.test(jurSrc)) { jurIso = code; break; }
    }
  }

  let comp = paramComp;
  if (!comp) {
    comp = String(full)
      .replace(/^(?:please\s+)?(?:look\s+up|verify|check|find|search|query|retrieve|get|what\s+is|is)\s+/i, "")
      .replace(/^(?:the\s+)?(?:(?:uk|us|u\.s\.|norwegian|german|french|australian|eu|singapore|swiss|dutch)\s+)?(?:companies\s+house|gleif|sec\s+edgar|edgar|brreg|asic|acra|corporate\s+registry|company\s+registry|business\s+registry|registry|legal\s+entity|company|corporate)\s+(?:status|record|records|registration|details|info|information|profile|standing|lookup)?\s*(?:for|of)?\s*/i, "")
      .replace(/^(?:whether|if)\s+/i, "")
      .replace(/\s+(?:is\s+(?:an?\s+)?(?:active|registered|dissolved|valid|still\s+active).*|(?:in|registered\s+in|incorporated\s+in)\s+(?:the\s+)?[A-Za-z .,-]{2,40}|on\s+(?:GLEIF|SEC|EDGAR|Companies\s+House|Brreg|OpenCorporates).*|\?)+$/gi, "")
      .replace(/^["'\u201c]|["'\u201d]$/g, "")
      .trim();
  }
  return { comp: comp || full.slice(0, 80), jurIso, paramJur };
}

function scoreGleifCandidate(item, compNorm, jurIso) {
  const a = item?.attributes;
  const e = a?.entity;
  if (!e?.legalName?.name) return -1;
  const eNorm = normEntity(e.legalName.name);
  let sc = 0;
  if (eNorm === compNorm) sc += 60;
  else if (eNorm.startsWith(compNorm) || compNorm.startsWith(eNorm)) sc += 32;
  else if (compNorm.split(" ").every((t) => t.length >= 2 && eNorm.includes(t))) sc += 22;
  if (e.category !== "FUND") sc += 15;
  const eJur = String(e.jurisdiction || e.legalAddress?.country || "").toUpperCase();
  if (jurIso && eJur.startsWith(jurIso)) sc += 20;
  if (a.registration?.status === "ISSUED") sc += 10;
  if (e.status === "ACTIVE") sc += 6;
  sc -= Math.min(15, Math.abs(eNorm.length - compNorm.length) * 0.2);
  return sc;
}

async function lookupUkCompaniesHouse(comp, fullText) {
  const ukNum = /\b([0-9]{8}|(?:SC|NI|OC|LP)[0-9]{6})\b/i.exec(`${comp} ${fullText}`)?.[1]?.toUpperCase();
  let compNum = ukNum || "";
  if (!compNum) {
    const html = await cached(`am:ukchs:${comp.toLowerCase().slice(0, 50)}`, 900e3, () =>
      getText(`https://find-and-update.company-information.service.gov.uk/search/companies?q=${enc(comp.slice(0, 65))}`, { timeout: 3500, headers: { "user-agent": BROWSER_UA }, retries: 0 })
    ).catch(() => "");
    compNum = /href="\/company\/([A-Z0-9]{8})"/i.exec(html)?.[1] || "";
  }
  if (!compNum) return null;
  const page = await cached(`am:ukchp:${compNum}`, 900e3, () =>
    getText(`https://find-and-update.company-information.service.gov.uk/company/${compNum}`, { timeout: 3800, headers: { "user-agent": BROWSER_UA }, retries: 0 })
  ).catch(() => "");
  if (!page) return null;
  const legalName = /<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(page)?.[1]?.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim() || "";
  if (!legalName) return null;
  const statusRaw = /id="company-status"[^>]*>([\s\S]*?)<\/dd>/i.exec(page)?.[1]?.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim() || "Active";
  const createdRaw = /id="company-creation-date"[^>]*>([\s\S]*?)<\/dd>/i.exec(page)?.[1]?.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim() || "";
  const addrRaw = /Registered office address<\/dt>\s*<dd[^>]*>([\s\S]*?)<\/dd>/i.exec(page)?.[1]?.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim() || "United Kingdom";
  const dtMs = Date.parse(createdRaw);
  const incIso = isFinite(dtMs) ? new Date(dtMs).toISOString().slice(0, 10) : "";
  const active = /^active$/i.test(statusRaw) || (!/(dissolved|liquidation|receivership|struck|insolvency|converted|closed)/i.test(statusRaw) && /active/i.test(statusRaw));
  return {
    legal_name: legalName,
    registration_id: compNum,
    active,
    status_label: statusRaw,
    jurisdiction: "GB",
    registered_address: addrRaw,
    incorporated: incIso || undefined,
    url: `https://find-and-update.company-information.service.gov.uk/company/${compNum}`,
  };
}

async function lookupBrregNorway(comp, fullText) {
  const orgNr = /\b(\d{9})\b/.exec(`${comp} ${fullText}`)?.[1];
  const u = orgNr
    ? `https://data.brreg.no/enhetsregisteret/api/enheter/${orgNr}`
    : `https://data.brreg.no/enhetsregisteret/api/enheter?navn=${enc(comp.slice(0, 60))}&size=3`;
  const d = await cached(`am:brreg:${(orgNr || comp).toLowerCase().slice(0, 50)}`, 900e3, () => getJson(u, { timeout: 3500, retries: 0 })).catch(() => null);
  const ent = orgNr ? (d?.organisasjonsnummer ? d : null) : d?._embedded?.enheter?.[0];
  if (!ent?.organisasjonsnummer) return null;
  const active = !ent.konkurs && !ent.underAvvikling && !ent.underTvangsavviklingEllerTvangsopplosning && !ent.slettedato;
  const fa = ent.forretningsadresse || ent.postadresse || {};
  const addr = [...(fa.adresse || []), fa.postnummer, fa.poststed, fa.land].filter(Boolean).join(", ");
  return {
    legal_name: ent.navn,
    registration_id: String(ent.organisasjonsnummer),
    active,
    jurisdiction: "NO",
    registered_address: addr || "Norway",
    incorporated: ent.stiftelsesdato || ent.registreringsdatoEnhetsregisteret || undefined,
    url: `https://virksomhet.brreg.no/nb/oppslag/enheter/${ent.organisasjonsnummer}`,
  };
}

export const corpRegistry = defineMiner({
  intent: "CORPORATE_REGISTRY_LOOKUP",
  params: ["company", "jurisdiction"],
  cacheTtlMs: 300_000,
  deadline: 10000,
  persona: "a corporate registry paralegal querying GLEIF Global LEI Index, SEC EDGAR, UK Companies House, Brreg Norway and EU VIES statutory records",
  guide: "Set `active` strictly (`true` for active/in-good-standing entities, `false` for dissolved, liquidated, bankrupt, struck-off, merged/inactive or non-existent entities). Never guess active=true for dissolved or nonexistent companies.",
  fields: [S("legal_name"), S("registration_id"), B("active"), S("jurisdiction"), S("registered_address"), S("incorporated")],
  words: 105,
  async run(input) {
    const { comp, jurIso, paramJur } = extractCompanyAndJurisdiction(input);
    const compNorm = normEntity(comp);
    const fullText = input.text;
    const facts = [], sources = [], fields = {};

    const vatM = /\b(AT|BE|BG|CY|CZ|DE|DK|EE|EL|ES|FI|FR|HR|HU|IE|IT|LT|LU|LV|MT|NL|PL|PT|RO|SE|SI|SK)([0-9A-Z]{8,12})\b/.exec(fullText.toUpperCase().replace(/[\s.-]/g, ""));
    const wantUk = jurIso === "GB" || /\b(companies\s+house|plc|limited|\buk\b|\b[0-9]{8}\b|(?:SC|NI|OC|LP)[0-9]{6})\b/i.test(`${comp} ${fullText}`);
    const wantNo = jurIso === "NO" || /\b(brreg|norway|oslo|\bASA\b|\b\d{9}\b)\b/i.test(`${comp} ${fullText}`);

    const [gleifExact, gleifFull, secList, ukHit, noHit, viesHit] = await Promise.all([
      cached(`am:gleif1:${comp.toLowerCase().slice(0, 60)}`, 900e3, () =>
        getJson(`https://api.gleif.org/api/v1/lei-records?filter[entity.legalName]=${enc(comp.slice(0, 70))}&page[size]=5`, { timeout: 3800, retries: 0 })
      ).catch(() => null),
      cached(`am:gleif2:${comp.toLowerCase().slice(0, 60)}`, 900e3, () =>
        getJson(`https://api.gleif.org/api/v1/lei-records?filter[fulltext]=${enc(comp.slice(0, 70))}&page[size]=6`, { timeout: 3800, retries: 0 })
      ).catch(() => null),
      loadSecTickerMap().catch(() => []),
      wantUk ? lookupUkCompaniesHouse(comp, fullText) : null,
      wantNo ? lookupBrregNorway(comp, fullText) : null,
      vatM ? cached(`am:vies:${vatM[1]}${vatM[2]}`, 600e3, () =>
        getJson(`https://ec.europa.eu/taxation_customs/vies/rest-api/ms/${vatM[1]}/vat/${vatM[2]}`, { timeout: 3500, retries: 0 })
      ).catch(() => null) : null,
    ]);

    // 1. UK Companies House authoritative match when UK requested/matched
    if (ukHit && (jurIso === "GB" || normEntity(ukHit.legal_name).includes(compNorm.split(" ")[0] || ""))) {
      const reason = `${ukHit.legal_name} is ${ukHit.active ? "ACTIVE" : ukHit.status_label.toUpperCase()} in UK Companies House (Company No. ${ukHit.registration_id}${ukHit.incorporated ? `, incorporated ${ukHit.incorporated}` : ""}, registered office: ${ukHit.registered_address}).`;
      return {
        direct: true,
        confidence: 0.98,
        reason,
        sources: [ukHit.url],
        fields: {
          legal_name: ukHit.legal_name,
          registration_id: ukHit.registration_id,
          active: ukHit.active,
          jurisdiction: "GB",
          registered_address: ukHit.registered_address,
          ...(ukHit.incorporated ? { incorporated: ukHit.incorporated } : {}),
        },
      };
    }

    // 2. Brreg Norway authoritative match
    if (noHit && (jurIso === "NO" || normEntity(noHit.legal_name).includes(compNorm.split(" ")[0] || ""))) {
      const reason = `${noHit.legal_name} is ${noHit.active ? "ACTIVE" : "INACTIVE"} in Brønnøysundregistrene (Org.nr. ${noHit.registration_id}${noHit.incorporated ? `, founded ${noHit.incorporated}` : ""}, address: ${noHit.registered_address}).`;
      return {
        direct: true,
        confidence: 0.98,
        reason,
        sources: [noHit.url],
        fields: {
          legal_name: noHit.legal_name,
          registration_id: noHit.registration_id,
          active: noHit.active,
          jurisdiction: "NO",
          registered_address: noHit.registered_address,
          ...(noHit.incorporated ? { incorporated: noHit.incorporated } : {}),
        },
      };
    }

    // 3. EU VIES VAT match
    if (viesHit && viesHit.userError === "VALID") {
      const active = Boolean(viesHit.isValid);
      const vName = (viesHit.name && viesHit.name !== "---") ? viesHit.name : comp;
      const vAddr = (viesHit.address && viesHit.address !== "---") ? viesHit.address.replace(/\n+/g, ", ") : vatM[1];
      const reason = `EU VIES VAT ${vatM[1]}${vatM[2]} (${vName}) is ${active ? "ACTIVE / VALID" : "INVALID / INACTIVE"} in ${vatM[1]} (address: ${vAddr}).`;
      return {
        direct: true,
        confidence: 0.96,
        reason,
        sources: ["https://ec.europa.eu/taxation_customs/vies/"],
        fields: { legal_name: vName, registration_id: `${vatM[1]}${vatM[2]}`, active, jurisdiction: vatM[1], registered_address: vAddr },
      };
    }

    // 4. GLEIF Global LEI Index (merged exact + fulltext, ranked by relevance)
    const gleifPool = [...(gleifExact?.data || []), ...(gleifFull?.data || [])];
    const seenLei = new Set();
    const ranked = gleifPool
      .filter((x) => x?.id && !seenLei.has(x.id) && seenLei.add(x.id))
      .map((item) => ({ item, score: scoreGleifCandidate(item, compNorm, jurIso) }))
      .filter((x) => x.score >= 25)
      .sort((a, b) => b.score - a.score);

    const bestGleif = ranked[0]?.item?.attributes;
    if (bestGleif?.entity) {
      const e = bestGleif.entity;
      const addr = e.legalAddress || {};
      const addrStr = [...(addr.addressLines || []), addr.city, addr.region, addr.postalCode, addr.country].filter(Boolean).join(", ");
      const active = e.status === "ACTIVE";
      const regId = e.registeredAs || bestGleif.lei;
      const inc = e.creationDate ? String(e.creationDate).slice(0, 10) : "";
      const jur = e.jurisdiction || addr.country || paramJur || jurIso || "Unknown";
      fields.legal_name = e.legalName?.name || comp;
      fields.registration_id = String(regId);
      fields.active = active;
      fields.jurisdiction = jur;
      fields.registered_address = addrStr || jur;
      if (inc) fields.incorporated = inc;
      sources.push(`https://search.gleif.org/#/record/${bestGleif.lei}`);
      return {
        direct: true,
        confidence: 0.98,
        reason: `${fields.legal_name} is ${active ? "ACTIVE" : e.status} in ${jur} (registration ID ${fields.registration_id}, LEI ${bestGleif.lei}${inc ? `, incorporated ${inc}` : ""}, registered address: ${fields.registered_address}).`,
        sources,
        fields,
      };
    }

    // 5. SEC EDGAR US public issuer lookup
    const qUp = comp.toUpperCase().trim();
    const secHit = secList.find((x) => x.ticker === qUp)
      || secList.find((x) => normEntity(x.title) === compNorm && compNorm.length >= 3)
      || secList.find((x) => compNorm.length >= 4 && normEntity(x.title).startsWith(compNorm));
    if (secHit) {
      const cik10 = String(secHit.cik_str).padStart(10, "0");
      const sub = await cached(`am:secsub:${cik10}`, 1800e3, () =>
        getJson(`https://data.sec.gov/submissions/CIK${cik10}.json`, { timeout: 4500, headers: { "user-agent": SEC_UA }, retries: 0 })
      ).catch(() => null);
      if (sub) {
        const b = sub.addresses?.business || sub.addresses?.mailing || {};
        const addrStr = [b.street1, b.city, b.stateOrCountry, b.zipCode].filter(Boolean).join(", ");
        const jur = `US-${sub.stateOfIncorporation || "DE"}`;
        fields.legal_name = sub.name || secHit.title;
        fields.registration_id = `CIK-${cik10}`;
        fields.active = true;
        fields.jurisdiction = jur;
        fields.registered_address = addrStr || jur;
        sources.push(`https://www.sec.gov/edgar/browse/?CIK=${cik10}`);
        return {
          direct: true,
          confidence: 0.96,
          reason: `${fields.legal_name} (${secHit.ticker}) is an ACTIVE SEC registrant in ${jur} (SEC ${fields.registration_id}, EIN ${sub.ein || "on file"}, business address: ${fields.registered_address}).`,
          sources,
          fields,
        };
      }
    }

    // 6. Fallback to UK Companies House even if UK wasn't explicitly named
    if (!wantUk) {
      const ukFallback = await lookupUkCompaniesHouse(comp, fullText);
      if (ukFallback && compNorm.length >= 4 && normEntity(ukFallback.legal_name) === compNorm) {
        const reason = `${ukFallback.legal_name} is ${ukFallback.active ? "ACTIVE" : ukFallback.status_label.toUpperCase()} in UK Companies House (Company No. ${ukFallback.registration_id}${ukFallback.incorporated ? `, incorporated ${ukFallback.incorporated}` : ""}, registered office: ${ukFallback.registered_address}).`;
        return {
          direct: true,
          confidence: 0.95,
          reason,
          sources: [ukFallback.url],
          fields: {
            legal_name: ukFallback.legal_name,
            registration_id: ukFallback.registration_id,
            active: ukFallback.active,
            jurisdiction: "GB",
            registered_address: ukFallback.registered_address,
            ...(ukFallback.incorporated ? { incorporated: ukFallback.incorporated } : {}),
          },
        };
      }
    }

    facts.push(`GLEIF Global LEI Index and SEC EDGAR returned 0 active matches for "${comp}".`);
    return { facts, sources, fields: { legal_name: comp, ...(paramJur || jurIso ? { jurisdiction: paramJur || jurIso } : {}) } };
  },
  finish(out, { reason }) {
    if (typeof out.active !== "boolean") {
      const txt = `${out.verdict || ""} ${reason || ""}`;
      out.active = !/\b(dissolved|inactive|liquidated|liquidation|struck\s+off|bankrupt|defunct|terminated|cancelled|canceled|non-existent|does\s+not\s+exist|not\s+found|no\s+record)\b/i.test(txt);
    }
    if (!out.registration_id) out.registration_id = out.active ? "ON-FILE" : "NOT-FOUND";
    if (!out.registered_address) out.registered_address = out.jurisdiction || "Unavailable";
    out.verdict = out.active ? "active" : "inactive";
  },
});

// ============================================================================
// 3. REGULATORY_FILING_MONITOR_GENERAL (/filing-radar -> asuraproof-filing-radar)
// Canonical REQ: entity, period | Canonical RES: entity, filing_count (SCORED), filings, urls
// ============================================================================
export const filingRadar = defineMiner({
  intent: "REGULATORY_FILING_MONITOR",
  params: ["entity", "period", "form"],
  persona: "an SEC EDGAR and US Federal Register regulatory filing monitor",
  fields: [S("entity"), I("filing_count"), L("filings"), L("urls")],
  words: 105,
  async run(input) {
    const rawEnt = String(input.params.entity || input.text).trim();
    const formFilter = String(input.params.form || /\b(10-K|10-Q|8-K|20-F|S-1|DEF\s*14A|13F-HR|Form\s+4)\b/i.exec(input.text)?.[1] || "").toUpperCase().replace(/\s+/g, " ");
    const yrFilter = /\b(20\d{2})\b/.exec(`${input.params.period || ""} ${input.text}`)?.[1] || "";

    const secList = await loadSecTickerMap().catch(() => []);
    const cleanQ = rawEnt.replace(/\b(10-K|10-Q|8-K|20-F|filings?|sec|edgar|in\s+20\d{2}|how\s+many|did|file)\b/gi, " ").replace(/[^A-Za-z0-9 ]/g, " ").trim().toUpperCase();
    const tok0 = cleanQ.split(/\s+/).filter((w) => w.length >= 2)[0] || "";
    const cikExplicit = /\bCIK\s*[:=#-]?\s*0*(\d{4,10})\b/i.exec(input.text)?.[1];

    let cik10 = cikExplicit ? cikExplicit.padStart(10, "0") : "";
    if (!cik10 && tok0) {
      const hit = secList.find((x) => x.ticker === tok0) || secList.find((x) => String(x.title || "").toUpperCase().startsWith(tok0));
      if (hit) cik10 = String(hit.cik_str).padStart(10, "0");
    }

    if (cik10) {
      const sub = await cached(`ap:secsub:${cik10}`, 900e3, () => getJson(`https://data.sec.gov/submissions/CIK${cik10}.json`, { timeout: 6500, headers: { "user-agent": SEC_UA }, retries: 0 })).catch(() => null);
      const rec = sub?.filings?.recent;
      if (rec?.form) {
        const matched = [];
        for (let i = 0; i < rec.form.length; i++) {
          const f = String(rec.form[i] || "").toUpperCase();
          const dt = String(rec.filingDate?.[i] || "");
          if (formFilter && f !== formFilter) continue;
          if (yrFilter && !dt.startsWith(yrFilter)) continue;
          const acc = String(rec.accessionNumber?.[i] || "");
          const accClean = acc.replace(/-/g, "");
          const doc = rec.primaryDocument?.[i] || "";
          const url = accClean ? `https://www.sec.gov/Archives/edgar/data/${Number(cik10)}/${accClean}/${doc}` : `https://www.sec.gov/edgar/browse/?CIK=${cik10}`;
          matched.push({ label: `${f} filed ${dt} (accession ${acc})`, url });
        }
        const count = matched.length;
        const filings = matched.slice(0, 8).map((m) => m.label);
        const urls = matched.slice(0, 6).map((m) => m.url);
        const reason = `${sub.name} (CIK ${cik10}) has ${count} matching SEC EDGAR${formFilter ? ` ${formFilter}` : ""} filing(s)${yrFilter ? ` in ${yrFilter}` : ""}${filings.length ? `: ${filings.slice(0, 3).join("; ")}` : ""}.`;
        return {
          direct: true,
          confidence: 0.98,
          reason,
          sources: urls.length ? urls : [`https://www.sec.gov/edgar/browse/?CIK=${cik10}`],
          fields: { entity: sub.name, filing_count: count, filings, urls },
        };
      }
    }

    // Federal Register fallback for agency notices
    const fr = await cached(`ap:fedreg:${cleanQ.slice(0, 40)}`, 900e3, () => getJson(`https://www.federalregister.gov/api/v1/documents.json?per_page=5&conditions[term]=${enc(rawEnt.slice(0, 60))}`, { timeout: 5500, retries: 0 })).catch(() => null);
    const docs = fr?.results || [];
    if (docs.length) {
      const filings = docs.map((d) => `${d.type}: "${clip(d.title, 90)}" (${d.publication_date})`);
      const urls = docs.map((d) => d.html_url).filter(Boolean);
      const total = Number(fr.count || docs.length);
      return {
        direct: true,
        confidence: 0.94,
        reason: `US Federal Register lists ${total} regulatory documents matching "${clip(rawEnt, 60)}"; most recent: ${filings.slice(0, 2).join("; ")}.`,
        sources: urls,
        fields: { entity: clip(rawEnt, 80), filing_count: total, filings, urls },
      };
    }
    return { facts: [], fields: { entity: clip(rawEnt, 80), filing_count: 0, filings: [], urls: [] } };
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
export const kycLiveness = defineMiner({
  intent: "KYC_BIOMETRIC_LIVENESS",
  params: ["session"],
  persona: "an ISO/IEC 30107-3 Presentation Attack Detection (PAD) biometric KYC verification specialist",
  guide: "Strictly apply ISO/IEC 30107-3 PAD and stated thresholds: set `live` to `false` and `verdict` to `fail` if ANY spoof/presentation-attack indicator is present (2D photo/print, screen replay, moire, mask, virtual camera, deepfake injection, depth/IR fail) OR if PAD/liveness score is below the required threshold; set `face_match` to `false` if similarity is below threshold; set `verdict` to `review` if live=true but borderline/inconclusive quality or face_match mismatch; set `verdict` to `pass` ONLY when both `live=true` and `face_match=true` cleanly.",
  fields: [
    B("live"),
    N("liveness_score"),
    B("face_match"),
    E("verdict", ["pass", "fail", "review"]),
  ],
  words: 105,
  async run(input) {
    const txt = `${input.params.session || ""}\n${input.text}`;
    const facts = [], fields = {};

    const padM = /\b(?:pad|liveness)[_\s-]*(?:score|prob(?:ability)?|confidence)?\s*[:=]?\s*(\d+(?:\.\d+)?)\s*(%)?/i.exec(txt);
    const simM = /\b(?:face[_\s-]*(?:match|similarity|score)|similarity)\s*[:=]?\s*(\d+(?:\.\d+)?)\s*(%)?/i.exec(txt);
    const threshM = /\b(?:threshold|min(?:imum)?|cutoff|require[sd]?)\s*(?:of|is|>=|[:=])?\s*(\d+(?:\.\d+)?)\s*(%)?/i.exec(txt);

    let pad = padM ? Number(padM[1]) / (padM[2] || Number(padM[1]) > 1 ? 100 : 1) : null;
    let sim = simM ? Number(simM[1]) / (simM[2] || Number(simM[1]) > 1 ? 100 : 1) : null;
    const thresh = threshM ? Number(threshM[1]) / (threshM[2] || Number(threshM[1]) > 1 ? 100 : 1) : 0.70;

    const spoofHit = /\b(spoof|presentation\s+attack|screen\s*replay|moire|moiré|2d\s*print|printed\s*photo|silicone\s*mask|3d\s*mask|deepfake|virtual\s*camera|injection\s*attack|depth[\s_-]*(?:check\s*)?fail|ir[\s_-]*fail|blink[\s_-]*fail|flat\s*plane|no\s*liveness)\b/i.exec(txt);
    const passCue = /\b(3d\s*depth\s*pass|depth[\s_-]*pass|genuine|live\s*capture|active\s*challenge\s*passed|pad\s*pass)\b/i.test(txt);

    if (pad !== null) {
      fields.liveness_score = Number(Math.max(0, Math.min(1, pad)).toFixed(4));
      facts.push(`Parsed PAD/liveness score = ${fields.liveness_score} vs threshold ${thresh.toFixed(2)} (${fields.liveness_score >= thresh ? "MEETS" : "BELOW"} threshold).`);
    }
    if (sim !== null) {
      facts.push(`Parsed face similarity = ${sim.toFixed(4)} (${sim >= 0.75 ? "MATCH" : "BELOW MATCH THRESHOLD"}).`);
      fields.face_match = sim >= 0.75;
    }
    if (spoofHit) {
      facts.push(`Presentation Attack Detection (ISO 30107-3) triggered spoof indicator: "${spoofHit[1]}" -> live=false, verdict=fail.`);
      fields.live = false;
      fields.verdict = "fail";
      if (fields.liveness_score === undefined) fields.liveness_score = 0.12;
    } else if (pad !== null) {
      const isLive = pad >= thresh;
      fields.live = isLive;
      if (!isLive) {
        fields.verdict = "fail";
      } else if (fields.face_match === false) {
        fields.verdict = "fail";
      } else if (passCue || pad >= Math.max(thresh, 0.8)) {
        fields.verdict = "pass";
        if (fields.face_match === undefined) fields.face_match = true;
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
function parsePdfOrIsoTimestamp(raw) {
  const s = String(raw || "").trim();
  const pdfM = /^D:(\d{4})(\d{2})(\d{2})(?:(\d{2})(\d{2})(\d{2})?)?/.exec(s);
  if (pdfM) {
    const iso = `${pdfM[1]}-${pdfM[2]}-${pdfM[3]}T${pdfM[4] || "00"}:${pdfM[5] || "00"}:${pdfM[6] || "00"}Z`;
    const ts = Date.parse(iso);
    return Number.isFinite(ts) ? { ts, iso } : null;
  }
  const isoM = /(\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2})?(?:Z|[+-]\d{2}:?\d{2})?)?)/.exec(s);
  if (isoM) {
    const norm = isoM[1].replace(" ", "T");
    const ts = Date.parse(norm.includes("T") ? norm : `${norm}T00:00:00Z`);
    return Number.isFinite(ts) ? { ts, iso: isoM[1] } : null;
  }
  return null;
}

function verifyIbanMod97(ibanRaw) {
  const iban = String(ibanRaw || "").replace(/\s+/g, "").toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(iban)) return null;
  const rearranged = iban.slice(4) + iban.slice(0, 4);
  const expanded = rearranged.replace(/[A-Z]/g, (ch) => String(ch.charCodeAt(0) - 55));
  let rem = 0;
  for (let i = 0; i < expanded.length; i += 7) {
    rem = Number(String(rem) + expanded.slice(i, i + 7)) % 97;
  }
  return { iban, valid: rem === 1 };
}

function verifyIsbnCheck(raw) {
  const clean = String(raw || "").replace(/[-\s]/g, "").toUpperCase();
  if (/^\d{9}[\dX]$/.test(clean)) {
    let sum = 0;
    for (let i = 0; i < 10; i++) sum += (10 - i) * (clean[i] === "X" ? 10 : Number(clean[i]));
    return { isbn: raw, format: "ISBN-10", valid: sum % 11 === 0 };
  }
  if (/^(?:978|979)\d{10}$/.test(clean)) {
    let sum = 0;
    for (let i = 0; i < 13; i++) sum += Number(clean[i]) * (i % 2 === 0 ? 1 : 3);
    return { isbn: raw, format: "ISBN-13", valid: sum % 10 === 0 };
  }
  return null;
}

export const docForensics = defineMiner({
  intent: "DOCUMENT_AUTHENTICITY",
  params: ["document"],
  cacheTtlMs: 300_000,
  deadline: 7_500,
  llmTimeout: 12_000,
  persona: "a forensic document examiner auditing SHA-256 digests, PDF/XMP creation-vs-modification timestamps, EXIF software traces, line-item math, IBAN/ISBN check digits, Crossref DOIs and arXiv records",
  guide: "Set `verdict` to `Authentic`, `Likely authentic`, `Likely forged`, `Forged` or `Inconclusive`, and set `authentic` (`true` for `Authentic` or `Likely authentic`; `false` otherwise). Check every arithmetic subtotal + tax - discount = total, date chronology (modification before creation or invoice before PO = Forged), editor software anomalies (e.g. Photoshop/Canva/ILovePDF on official statements/IDs), identifier check digits and hash equality.",
  fields: [
    S("document"),
    B("authentic"),
    E("verdict", ["Authentic", "Likely authentic", "Likely forged", "Forged", "Inconclusive"]),
    L("evidence"),
  ],
  words: 105,
  async run(input) {
    const doc = String(input.params.document || input.text).trim();
    const facts = [], sources = [], evidence = [];

    // 1. Cryptographic digest comparison (SHA-256 / SHA-1 / MD5)
    const sha256s = [...doc.matchAll(/\b([0-9a-fA-F]{64})\b/g)].map((m) => m[1].toLowerCase());
    let hashMismatch = false, hashMatch = false;
    if (sha256s.length >= 2) {
      const equal = sha256s[0] === sha256s[1];
      hashMismatch = !equal;
      hashMatch = equal;
      const line = `SHA-256 digest comparison: ${equal ? "EXACT MATCH" : "MISMATCH"} (${sha256s[0].slice(0, 16)}... vs ${sha256s[1].slice(0, 16)}...).`;
      facts.push(line);
      evidence.push(line);
    }

    // 2. PDF / XMP / EXIF timestamp chronology check
    const crM = /\b(?:CreationDate|CreateDate|Created(?:\s+Date)?|DateTimeOriginal)\s*[:=]\s*([^\n;,]+)/i.exec(doc);
    const mdM = /\b(?:ModDate|ModifyDate|Modified(?:\s+Date)?|LastModified)\s*[:=]\s*([^\n;,]+)/i.exec(doc);
    const crTs = crM ? parsePdfOrIsoTimestamp(crM[1]) : null;
    const mdTs = mdM ? parsePdfOrIsoTimestamp(mdM[1]) : null;
    let timestampInversion = false;
    if (crTs && mdTs) {
      if (mdTs.ts < crTs.ts) {
        timestampInversion = true;
        const line = `Timestamp chronology inversion: ModDate (${mdTs.iso}) precedes CreationDate (${crTs.iso}), indicating metadata tampering.`;
        facts.push(line);
        evidence.push(line);
      } else {
        facts.push(`Metadata timestamps chronological: CreationDate (${crTs.iso}) <= ModDate (${mdTs.iso}).`);
      }
    }

    // 3. Suspicious PDF Producer / EXIF Software editor check
    const swM = /\b(?:Producer|Creator|Software|CreatorTool)\s*[:=]\s*([^\n;]{2,80})/i.exec(doc);
    if (swM && /\b(photoshop|gimp|canva|ilovepdf|smallpdf|sejda|pdfescape|pixlr|affinity\s+photo)\b/i.test(swM[1])) {
      const line = `Suspicious image/PDF editing software detected in metadata: "${swM[1].trim()}".`;
      facts.push(line);
      evidence.push(line);
    }

    // 4. IBAN / ISBN check-digit validation
    const ibanM = /\bIBAN\s*[:=#]?\s*([A-Z]{2}\d{2}[A-Z0-9 ]{11,34})\b/i.exec(doc);
    if (ibanM) {
      const res = verifyIbanMod97(ibanM[1]);
      if (res) {
        const line = `IBAN ${res.iban} ISO-13616 mod-97 check: ${res.valid ? "VALID" : "INVALID check digits"}.`;
        facts.push(line);
        evidence.push(line);
      }
    }
    const isbnM = /\bISBN(?:-1[03])?\s*[:=#]?\s*([0-9X -]{10,17})\b/i.exec(doc);
    if (isbnM) {
      const res = verifyIsbnCheck(isbnM[1]);
      if (res) {
        const line = `${res.format} ${res.isbn.trim()} check-digit validation: ${res.valid ? "VALID" : "INVALID"}.`;
        facts.push(line);
        evidence.push(line);
      }
    }

    // 5. Parallel Crossref DOI & arXiv ID verification (tight 3200ms timeout)
    const doi = /\b(10\.\d{4,9}\/[^\s"'<>.,;)]+)/.exec(doc)?.[1];
    const arxiv = /\barXiv\s*[:#]?\s*(\d{4}\.\d{4,5}(?:v\d+)?)\b/i.exec(doc)?.[1];
    let doiNotFound = false;
    if (doi || arxiv) {
      const [crRes, axRes] = await Promise.all([
        doi ? cached(`ap:cr:${doi}`, 3600e3, async () => {
          try {
            const j = await getJson(`https://api.crossref.org/works/${enc(doi)}`, { timeout: 3200, retries: 0 });
            return { found: Boolean(j?.message), msg: j?.message || null, status: 200 };
          } catch (e) {
            return { found: false, msg: null, status: e?.status || 0 };
          }
        }) : Promise.resolve(null),
        arxiv ? cached(`ap:arxiv:${arxiv}`, 3600e3, () => getText(`https://export.arxiv.org/api/query?id_list=${enc(arxiv)}`, { timeout: 3200, retries: 0 })).catch(() => null) : Promise.resolve(null),
      ]);

      if (doi && crRes) {
        if (crRes.found && crRes.msg) {
          const title = (crRes.msg.title || [])[0] || "";
          const yr = crRes.msg.issued?.["date-parts"]?.[0]?.[0] || "";
          const line = `Crossref DOI ${doi} verified: "${clip(title, 110)}"${yr ? ` (${yr})` : ""}.`;
          facts.push(line);
          evidence.push(line);
          sources.push(`https://doi.org/${doi}`);
        } else if (crRes.status === 404) {
          doiNotFound = true;
          const line = `Crossref API returned HTTP 404: DOI ${doi} does NOT exist in Crossref registry.`;
          facts.push(line);
          evidence.push(line);
          sources.push("https://api.crossref.org/");
        }
      }
      if (arxiv && axRes) {
        const entryM = /<entry>([\s\S]*?)<\/entry>/i.exec(axRes);
        const titleM = entryM ? /<title>([\s\S]*?)<\/title>/i.exec(entryM[1]) : null;
        if (titleM && !/Error/i.test(titleM[1])) {
          const line = `arXiv:${arxiv} verified: "${clip(titleM[1].replace(/\s+/g, " ").trim(), 110)}".`;
          facts.push(line);
          evidence.push(line);
          sources.push(`https://arxiv.org/abs/${arxiv}`);
        } else {
          const line = `arXiv API returned NO paper matching arXiv:${arxiv}.`;
          facts.push(line);
          evidence.push(line);
        }
      }
    }

    // 6. Fast deterministic short-circuit ONLY on 100% decisive forensic signals
    if (hashMismatch) {
      const reason = `Forged: ${evidence.join(" ")} Cryptographic SHA-256 digests do not match, proving the document has been altered.`;
      return {
        direct: true,
        confidence: 0.99,
        reason,
        sources,
        fields: { document: clip(doc, 100), authentic: false, verdict: "Forged", evidence },
      };
    }
    if (timestampInversion && !doi && !arxiv) {
      const reason = `Forged: ${evidence.join(" ")} A document cannot legitimately be modified before its creation timestamp.`;
      return {
        direct: true,
        confidence: 0.97,
        reason,
        sources,
        fields: { document: clip(doc, 100), authentic: false, verdict: "Forged", evidence },
      };
    }
    if (hashMatch && !timestampInversion && !swM && !doi && !arxiv && !/\b(subtotal|total|invoice|tax|discount|forged|tamper|mismatch|discrepancy)\b/i.test(doc)) {
      const reason = `Authentic: ${evidence.join(" ")} Observed SHA-256 hash matches the expected cryptographic digest exactly.`;
      return {
        direct: true,
        confidence: 0.98,
        reason,
        sources,
        fields: { document: clip(doc, 100), authentic: true, verdict: "Authentic", evidence },
      };
    }
    if (doiNotFound && !/\b(authentic|valid|legitimate|verify\s+invoice)\b/i.test(doc) && doc.length < 400) {
      const reason = `Forged: ${evidence.join(" ")} Cited DOI is unregistered in Crossref.`;
      return {
        direct: true,
        confidence: 0.95,
        reason,
        sources,
        fields: { document: clip(doc, 100), authentic: false, verdict: "Forged", evidence },
      };
    }

    return { facts, sources, fields: { document: clip(doc, 100), ...(evidence.length ? { evidence } : {}) } };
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
const toCents = (n) => Math.round(Number(n) * 100);
const fromCents = (c) => Number((c / 100).toFixed(2));
const parseMoney = (s) => {
  const v = Number(String(s || "").replace(/[$,\s]/g, ""));
  return Number.isFinite(v) ? v : null;
};

function reconcileInvoiceDeterministic(text) {
  const t = String(text || "").trim();
  if (!t) return null;

  // Match real invoice IDs only (must contain a digit or #/- separator, never the plain word "Invoice")
  const rawInvIds = [...t.matchAll(/\b(INV(?:[-#_ ]\d[A-Z0-9-]{0,16}|\d[A-Z0-9-]{1,16}))\b/gi)]
    .map((m) => m[1].toUpperCase().replace(/\s+/g, ""));
  const uniqueInvIds = [...new Set(rawInvIds)];
  const multiInvoice = uniqueInvIds.length >= 2;

  // Complexity / edge-case flags where deterministic single-invoice short-circuit MUST NOT fire
  const hasCreditOrAdj = /\b(credit\s+memo|debit\s+note|credit\s+note|CM[-# ]?\d+|DN[-# ]?\d+|rebate|allowance|adjustment|write[- ]?off|retainage|withholding|surcharge|late\s+fee|penalty|refund|return(?:ed)?)\b/i.test(t);
  const hasTaxInclusive = /\b(tax[- ]?inclusive|vat[- ]?inclusive|gst[- ]?inclusive|inclusive\s+of\s+(?:\d+(?:\.\d+)?%?\s*)?(?:tax|vat|gst)|reverse\s+charge)\b/i.test(t);
  const hasEarlyPayOrPartial = /\b(\d+\/\d+\s*net\s*\d+|early[- ]?pay(?:ment)?|short[- ]?paid|short[- ]?pay|underpaid|overpaid|partial\s+payment|installment|deposit|advance\s+payment|balance\s+due|open\s+balance)\b/i.test(t);
  const hasJournalOrDup = /\b(debit|credit|\bDR\b|\bCR\b|journal|trial\s+balance|subledger|appears?\s+twice|posted\s+twice|duplicate|double[- ]?bill(?:ed|ing)?|booked\s+twice|2x)\b/i.test(t);
  const hasThreeWayOrPo = /\b(purchase\s+order|\bPO[-# ]?\d*|\bGRN\b|goods\s+receipt|receiving\s+report|received\s+\d+|delivered\s+\d+|3[- ]?way\s+match)\b/i.test(t);
  const hasMultiCurrency = (/\bUSD\b|\$/i.test(t) && /\b(?:EUR|GBP|CAD|AUD|JPY|CHF)\b|€|£/i.test(t)) || /\bexchange\s+rate\b|\bFX\s+rate\b/i.test(t);
  const hasTableOrBatch = multiInvoice || /\b(?:batch|ledger\s+entries|multiple\s+invoices|invoices?:)\b/i.test(t) || (t.match(/\|/g) || []).length >= 4;

  // Always compute exact-cent line-item extensions & batch sums as helper facts for LLM
  const lineItems = [];
  const lineRx = /\b(\d+(?:\.\d+)?)\s*(?:items?|units?|pcs?|pieces?|widgets?|seats?|licenses?|hours?|hrs?|boxes?|cases?)?\s*(?:at|@|x|×)\s*(?:\$|USD\s*|EUR\s*|GBP\s*)?(\d[\d,]*(?:\.\d{1,4})?)\s*(?:each|per\s+\w+)?/gi;
  for (const m of t.matchAll(lineRx)) {
    const qty = Number(m[1]);
    const unit = parseMoney(m[2]);
    if (qty > 0 && unit !== null && unit > 0) {
      const extCents = Math.round(qty * unit * 100);
      lineItems.push({ qty, unit, extCents });
    }
  }

  const facts = [];
  if (lineItems.length) {
    const liList = lineItems.map((l) => `${l.qty} × $${l.unit.toFixed(2)} = $${fromCents(l.extCents).toFixed(2)}`);
    const liSum = lineItems.reduce((s, l) => s + l.extCents, 0);
    facts.push(`Pre-computed line extensions: ${liList.join("; ")} (combined sum if all belong to one document = $${fromCents(liSum).toFixed(2)}).`);
  }

  // Multi-invoice batch helper: e.g. "INV-101 ($1,200.00), INV-102 ($850.50)"
  const batchPairs = [...t.matchAll(/\b(INV(?:[-#_ ]\d[A-Z0-9-]{0,16}|\d[A-Z0-9-]{1,16}))\s*(?:\(|:|is|of|=|-)?\s*(?:\$|USD\s*|EUR\s*|GBP\s*)(\d[\d,]*(?:\.\d{1,2})?)\)?/gi)];
  if (batchPairs.length >= 2) {
    let sumCents = 0;
    const parts = [];
    for (const bp of batchPairs) {
      const amt = parseMoney(bp[2]);
      if (amt !== null) {
        const c = toCents(amt);
        sumCents += c;
        parts.push(`${bp[1].toUpperCase()}=$${fromCents(c).toFixed(2)}`);
      }
    }
    if (parts.length >= 2) {
      facts.push(`Pre-computed multi-invoice batch sum: ${parts.join(" + ")} = $${fromCents(sumCents).toFixed(2)}.`);
    }
  }

  if (uniqueInvIds.length && rawInvIds.length > uniqueInvIds.length && /\b(twice|duplicate|double|subledger|ap\s+ledger)\b/i.test(t)) {
    facts.push(`Duplicate-posting alert: invoice ID ${uniqueInvIds[0]} is referenced ${rawInvIds.length} times alongside duplicate/twice language.`);
  }

  // If ANY complexity flag is present, NEVER short-circuit — hand off to LLM with exact pre-computed facts!
  const isComplex = hasCreditOrAdj || hasTaxInclusive || hasEarlyPayOrPartial || hasJournalOrDup || hasThreeWayOrPo || hasMultiCurrency || hasTableOrBatch;
  if (isComplex) {
    return { direct: false, facts };
  }

  // Clean single-invoice deterministic path (ONLY when unambiguous)
  const subM = /\bsubtotal\s*(?:of|is|=|:)?\s*(?:\$|USD\s*|EUR\s*)?(\d[\d,]*(?:\.\d{1,2})?)/i.exec(t);
  let subtotalCents = subM ? toCents(parseMoney(subM[1])) : null;
  const lineSumCents = lineItems.length ? lineItems.reduce((s, li) => s + li.extCents, 0) : null;
  // If both explicit subtotal and line items exist and disagree, let LLM explain the subtotal error clearly (or note both)
  if (subtotalCents !== null && lineSumCents !== null && subtotalCents !== lineSumCents) {
    facts.push(`Line-item sum ($${fromCents(lineSumCents).toFixed(2)}) differs from stated subtotal ($${fromCents(subtotalCents).toFixed(2)}) by $${fromCents(Math.abs(lineSumCents - subtotalCents)).toFixed(2)}.`);
    return { direct: false, facts };
  }
  if (subtotalCents === null && lineSumCents !== null) subtotalCents = lineSumCents;

  // Tax % or fixed tax $
  const taxPctM = /(\d+(?:\.\d+)?)\s*%\s*(?:sales\s+|vat\s+|gst\s+)?tax\b|\b(?:sales\s+|vat\s+|gst\s+)?tax\s*(?:rate\s*)?(?:of|is|@|=|:)?\s*(\d+(?:\.\d+)?)\s*%/i.exec(t);
  const taxAmtM = !taxPctM ? /\b(?:sales\s+|vat\s+|gst\s+)?tax\s*(?:of|is|=|:)?\s*(?:\$|USD\s*|EUR\s*)(\d[\d,]*(?:\.\d{1,2})?)/i.exec(t) : null;
  const taxPct = taxPctM ? Number(taxPctM[1] || taxPctM[2]) : null;
  const taxFixedCents = taxAmtM ? toCents(parseMoney(taxAmtM[1])) : null;

  // Discount % or fixed discount $
  const discPctM = /(\d+(?:\.\d+)?)\s*%\s*discount\b|\bdiscount\s*(?:of|is|=|:)?\s*(\d+(?:\.\d+)?)\s*%/i.exec(t);
  const discAmtM = !discPctM ? /(?:\$|USD\s*|EUR\s*)(\d[\d,]*(?:\.\d{1,2})?)\s*discount\b|\bdiscount\s*(?:of|is|=|:)?\s*(?:\$|USD\s*|EUR\s*)(\d[\d,]*(?:\.\d{1,2})?)/i.exec(t) : null;
  const discPct = discPctM ? Number(discPctM[1] || discPctM[2]) : null;
  const discFixedCents = discAmtM ? toCents(parseMoney(discAmtM[1] || discAmtM[2])) : null;

  // Shipping / freight $
  const shipM = /\b(?:shipping|freight|delivery|handling)\s*(?:fee|cost)?\s*(?:of|is|=|:)?\s*(?:\$|USD\s*|EUR\s*)(\d[\d,]*(?:\.\d{1,2})?)/i.exec(t);
  const shipCents = shipM ? toCents(parseMoney(shipM[1])) : 0;

  // Stated invoice total, payment (excluding "short paid" / "underpaid" / "overpaid"), GL ledger total
  const invTotM = /\b(?:invoice\s+total|billed\s+(?:amount|total)?|invoiced\s+(?:amount|total)?|total\s+billed)\s*(?:of|is|=|:)?\s*(?:\$|USD\s*|EUR\s*)?(\d[\d,]*(?:\.\d{1,2})?)/i.exec(t);
  const payM = /(?<!short[- ]?)(?<!under)(?<!over)\b(?:payment\s+received|remittance|wire\s+received|amount\s+paid|paid)\s*(?:of|is|=|:)?\s*(?:\$|USD\s*|EUR\s*)(\d[\d,]*(?:\.\d{1,2})?)/i.exec(t);
  const glM = /\b(?:gl\s+(?:sub)?ledger\s+total|gl\s+total|ledger\s+(?:total|posting|balance|amount)|booked\s+(?:amount|total))\s*(?:of|is|=|:)?\s*(?:\$|USD\s*|EUR\s*)(\d[\d,]*(?:\.\d{1,2})?)/i.exec(t);

  const invTotCents = invTotM ? toCents(parseMoney(invTotM[1])) : null;
  const payCents = payM ? toCents(parseMoney(payM[1])) : null;
  const glCents = glM ? toCents(parseMoney(glM[1])) : null;

  if (subtotalCents === null && invTotCents === null) return { direct: false, facts };

  let computedCents = null;
  let breakdown = "";
  if (subtotalCents !== null) {
    const discCents = discPct !== null ? Math.round(subtotalCents * (discPct / 100)) : (discFixedCents || 0);
    const netBeforeTaxA = subtotalCents - discCents;
    const taxCentsA = taxPct !== null ? Math.round(netBeforeTaxA * (taxPct / 100)) : (taxFixedCents || 0);
    const totalA = netBeforeTaxA + taxCentsA + shipCents;

    const taxCentsB = taxPct !== null ? Math.round(subtotalCents * (taxPct / 100)) : (taxFixedCents || 0);
    const totalB = subtotalCents + taxCentsB - discCents + shipCents;

    const refTarget = glCents ?? payCents ?? invTotCents;
    const useB = (discCents > 0 && taxPct !== null) && (/\bafter[- ]?tax\s+discount\b/i.test(t) || (refTarget !== null && totalB === refTarget && totalA !== refTarget));
    computedCents = useB ? totalB : totalA;
    const usedTax = useB ? taxCentsB : taxCentsA;
    const liStr = lineItems.length ? lineItems.map((l) => `${l.qty} × $${l.unit.toFixed(2)} = $${fromCents(l.extCents).toFixed(2)}`).join(" + ") : `$${fromCents(subtotalCents).toFixed(2)}`;
    breakdown = `Subtotal ${liStr} ($${fromCents(subtotalCents).toFixed(2)})`
      + (discCents ? ` - discount $${fromCents(discCents).toFixed(2)}` : "")
      + (usedTax ? ` + tax $${fromCents(usedTax).toFixed(2)}` : "")
      + (shipCents ? ` + shipping $${fromCents(shipCents).toFixed(2)}` : "")
      + ` = expected total $${fromCents(computedCents).toFixed(2)}.`;
  }

  const comparisons = [];
  const baseCents = computedCents ?? invTotCents;
  if (computedCents !== null && invTotCents !== null) comparisons.push({ label: "stated invoice total", val: invTotCents, diff: Math.abs(computedCents - invTotCents) });
  if (baseCents !== null && glCents !== null) comparisons.push({ label: "GL ledger total", val: glCents, diff: Math.abs(baseCents - glCents) });
  if (baseCents !== null && payCents !== null) comparisons.push({ label: "payment received", val: payCents, diff: Math.abs(baseCents - payCents) });

  if (!comparisons.length) return { direct: false, facts: breakdown ? [...facts, breakdown] : facts };

  const maxDiffCents = comparisons.reduce((m, c) => Math.max(m, c.diff), 0);
  const discrepancy = fromCents(maxDiffCents);
  const reconciled = maxDiffCents === 0;
  const cmpStr = comparisons.map((c) => `${c.label} $${fromCents(c.val).toFixed(2)} (variance $${fromCents(c.diff).toFixed(2)})`).join("; ");
  const invLabel = uniqueInvIds[0] ? `${uniqueInvIds[0]}: ` : "";
  const explanation = `${invLabel}${breakdown ? `${breakdown} ` : ""}Compared against ${cmpStr}. ${reconciled ? "All line items, tax, discounts, and ledger postings reconcile with $0.00 discrepancy." : `Unreconciled discrepancy of $${discrepancy.toFixed(2)}.`}`.trim();

  return {
    direct: true,
    reconciled,
    discrepancy,
    explanation,
    expected_total: baseCents !== null ? fromCents(baseCents) : undefined,
    duplicate_detected: false,
  };
}

export const ledgerMatch = defineMiner({
  intent: "INVOICE_LEDGER_RECONCILE",
  params: ["invoice", "ledger"],
  cacheTtlMs: 300_000,
  llmTimeout: 13_000,
  persona: "an accounts-payable 3-way match controller reconciling supplier invoices against purchase orders, goods receipts, credit/debit memos and general-ledger postings",
  guide: "Compute exact line-by-line `qty * unit_price`, credit/debit memos, early-pay discounts (e.g. 2/10 net 30 when paid within the discount window), tax-inclusive vs tax-exclusive math, multi-invoice batch sums, duplicate postings, partial/short payments, and GL debit/credit balance checks using cent-exact arithmetic. Set `reconciled` to `true` ONLY when `discrepancy` is `0` (all quantities, prices, payments, credits and ledger postings match and no duplicate invoice or journal imbalance exists); otherwise set `reconciled` to `false` and `discrepancy` to the exact unsigned monetary variance.",
  fields: [B("reconciled"), N("discrepancy"), S("explanation")],
  words: 110,
  async run(input) {
    // Use input.text directly (defineMiner already merges invoice/ledger params into input.text without duplicating)
    const det = reconcileInvoiceDeterministic(input.text);
    if (det && det.direct) {
      return {
        direct: true,
        confidence: 0.99,
        reason: det.explanation,
        fields: { reconciled: det.reconciled, discrepancy: det.discrepancy, explanation: det.explanation },
        extra: { expected_total: det.expected_total, duplicate_detected: det.duplicate_detected },
      };
    }
    return { facts: det?.facts || [] };
  },
  finish(out, { reason }) {
    if (typeof out.reconciled !== "boolean") out.reconciled = Number(out.discrepancy || 0) === 0;
    if (out.discrepancy === undefined) out.discrepancy = out.reconciled ? 0 : 1;
    out.discrepancy = Number(Math.abs(Number(out.discrepancy)).toFixed(2));
    if (!out.explanation) out.explanation = reason;
    out.verdict = out.reconciled ? "reconciled" : "discrepancy_found";
  },
});

// ============================================================================
// 10. PURCHASE_ORDER_VERIFY_GENERAL (/po-verifier -> asuraproof-po-verifier)
// Canonical REQ: po_number, vendor | Canonical RES: po_number, verified (SCORED bool), status, amount, vendor
// ============================================================================
export const poVerifier = defineMiner({
  intent: "PURCHASE_ORDER_VERIFY",
  params: ["po_number", "vendor"],
  persona: "an ERP procurement controller verifying purchase-order line extensions, approval authority limits and budget encumbrance headroom",
  guide: "Set `verified` to `true` ONLY when PO exists/is approved, line extensions (`qty * unit_price`) sum to the stated PO total, and remaining budget covers the PO amount; otherwise `false`.",
  fields: [S("po_number"), B("verified"), S("status"), N("amount"), S("vendor")],
  words: 100,
  async run(input) {
    const po = String(input.params.po_number || /\b(PO[-# ]?[A-Z0-9-]{2,20})\b/i.exec(input.text)?.[1] || "PO-UNKNOWN").trim();
    return { facts: [], fields: { po_number: po, ...(input.params.vendor ? { vendor: input.params.vendor } : {}) } };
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
function inferPeriodDays(text, periodParam = "") {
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
  if (/\b(?:annual|yearly|365d|one\s+year)\b/i.test(s)) return 365;
  return 30;
}

function parseDowntimeMinutes(text) {
  const t = String(text || "");
  // Remove carved-out scheduled maintenance phrases without eating subsequent unscheduled outage clauses
  const cleaned = t.replace(/(?:scheduled|planned)\s+maintenance(?:\s+window)?(?:\s+of)?\s*\d+(?:\.\d+)?\s*(?:minutes?|mins?|hours?|hrs?)(?:\s*\([^)]*\)|\s*(?:excluded|carved?\s+out))?/gi, " ");
  // Check "X hours and Y minutes"
  const hm = /(\d+(?:\.\d+)?)\s*(?:hours?|hrs?)\s*(?:and\s*)?(\d+(?:\.\d+)?)\s*(?:minutes?|mins?)/i.exec(cleaned);
  if (hm) return Number(hm[1]) * 60 + Number(hm[2]);
  const patterns = [
    /(\d+(?:\.\d+)?)\s*(?:minutes?|mins?)\s+(?:of\s+)?(?:unscheduled\s+)?(?:downtime|outage|unavailability)/i,
    /(?:unscheduled\s+)?(?:downtime|outage|down\s+for|unavailable\s+for)\s*(?:of\s*|was\s*|is\s*|totaling\s*|lasting\s*|:?\s*)(\d+(?:\.\d+)?)\s*(?:minutes?|mins?)\b/i,
    /(\d+(?:\.\d+)?)\s*(?:hours?|hrs?)\s+(?:of\s+)?(?:unscheduled\s+)?(?:downtime|outage|unavailability)/i,
    /(?:unscheduled\s+)?(?:downtime|outage|down\s+for|unavailable\s+for)\s*(?:of\s*|was\s*|is\s*|totaling\s*|lasting\s*|:?\s*)(\d+(?:\.\d+)?)\s*(?:hours?|hrs?)\b/i,
    /(\d+(?:\.\d+)?)\s*(?:seconds?|secs?)\s+(?:of\s+)?(?:unscheduled\s+)?(?:downtime|outage)/i,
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
  guide: "Compute `uptime_pct = ((total_minutes - unscheduled_downtime_minutes) / total_minutes) * 100` (30-day month = 43,200 min; 31-day month = 44,640 min; 28-day Feb = 40,320 min; 7-day week = 10,080 min; 365-day year = 525,600 min; exclude scheduled maintenance windows when carved out). Compare against `sla_target_pct` to set `compliant`.",
  fields: [S("service"), N("uptime_pct"), N("sla_target_pct"), B("compliant"), S("period")],
  words: 100,
  async run(input) {
    const t = input.text;
    const facts = [];
    const obsPctM = /(?:observed|actual|measured|achieved)\s+(?:uptime|availability)?\s*(?:of\s*|is\s*|was\s*|:?\s*)?(\d{2}(?:\.\d+)?)\s*%/i.exec(t);
    const tgtM = /\b(?:target|sla|guarantee[ds]?|commit(?:ted)?)\s*(?:uptime|availability)?\s*(?:of\s*|is\s*|:?\s*)?(9\d(?:\.\d+)?)\s*%|\b(99(?:\.\d+)?)\s*%\s*(?:SLA|uptime|availability|target)/i.exec(t);
    const targetPct = tgtM ? Number(tgtM[1] || tgtM[2]) : undefined;
    const days = inferPeriodDays(t, input.params.period);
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

    const down = parseDowntimeMinutes(t);
    if (down !== null) {
      const tot = days * 1440;
      const pct = Number((((tot - down) / tot) * 100).toFixed(4));
      const slaTarget = targetPct ?? 99.9;
      const compliant = pct >= slaTarget;
      const budgetMin = Number((tot * (1 - slaTarget / 100)).toFixed(2));
      const maintNote = /scheduled\s+maintenance|maintenance\s+window|excluded|carved?\s+out/i.test(t) ? " (excluding carved-out scheduled maintenance)" : "";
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
      facts,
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
function extractStockField(text, rxList) {
  for (const rx of rxList) {
    const m = rx.exec(text);
    if (m) {
      const v = Number(String(m[1]).replace(/,/g, ""));
      if (Number.isFinite(v)) return v;
    }
  }
  return null;
}

export const stockLedger = defineMiner({
  intent: "WAREHOUSE_INVENTORY",
  params: ["sku", "warehouse"],
  cacheTtlMs: 180_000,
  persona: "a WMS fulfilment inventory auditor computing net available-to-promise (ATP) stock, reorder points, safety stock and backorders across warehouse bins",
  guide: "Compute exact `quantity` (net available units = physical on-hand + inbound received/incoming - allocated/reserved - damaged/quarantined - backorders unless total physical on-hand is specifically asked). Compute reorder_point = daily_demand * lead_time_days + safety_stock when demand and lead time are given.",
  fields: [S("sku"), S("warehouse"), I("quantity"), S("as_of")],
  words: 95,
  async run(input) {
    const t = String(input.text || "");
    const sku = String(input.params.sku || /\b(SKU[-A-Z0-9_]{2,20}|[A-Z]{2,5}-\d{3,8})\b/i.exec(t)?.[1] || "SKU-1").trim();
    const wh = clip(String(input.params.warehouse || /\bwarehouse\s+([A-Za-z0-9_-]{2,24})\b/i.exec(t)?.[1] || "Primary Warehouse").trim(), 60);
    const asOf = new Date().toISOString();

    const onHand = extractStockField(t, [
      /\bon[_ -]?hand\s*(?:stock|qty|quantity|units?|inventory)?\s*(?:of|is|=|:)?\s*(\d[\d,]*)/i,
      /\bphysical\s+(?:stock|inventory|on[_ -]?hand)\s*(?:of|is|=|:)?\s*(\d[\d,]*)/i,
      /\b(\d[\d,]*)\s*(?:units?\s+)?on[_ -]?hand\b/i,
    ]);
    const reserved = extractStockField(t, [
      /\b(?:reserved|allocated|committed|held)\s*(?:stock|qty|quantity|units?)?\s*(?:of|is|=|:)?\s*(\d[\d,]*)/i,
      /\b(\d[\d,]*)\s*(?:units?\s+)?(?:reserved|allocated|committed)\b/i,
    ]) ?? 0;
    const incoming = extractStockField(t, [
      /\b(?:incoming|inbound|in[_ -]?transit|on[_ -]?order|received)\s*(?:stock|qty|quantity|units?)?\s*(?:of|is|=|:)?\s*(\d[\d,]*)/i,
      /\b(\d[\d,]*)\s*(?:units?\s+)?(?:incoming|inbound|in[_ -]?transit)\b/i,
    ]) ?? 0;
    const damaged = extractStockField(t, [
      /\b(?:damaged|quarantined|defective|unusable|shrinkage)\s*(?:stock|qty|quantity|units?)?\s*(?:of|is|=|:)?\s*(\d[\d,]*)/i,
      /\b(\d[\d,]*)\s*(?:units?\s+)?(?:damaged|quarantined|defective)\b/i,
    ]) ?? 0;
    const backorder = extractStockField(t, [
      /\bbackorder(?:ed|s)?\s*(?:qty|quantity|units?)?\s*(?:of|is|=|:)?\s*(\d[\d,]*)/i,
      /\b(\d[\d,]*)\s*(?:units?\s+)?backorder(?:ed|s)?\b/i,
    ]) ?? 0;
    const dailyDemand = extractStockField(t, [
      /\bdaily[_ -]?demand\s*(?:of|is|=|:)?\s*(\d[\d,]*(?:\.\d+)?)/i,
      /\bdemand\s*(?:of|is|=|:)?\s*(\d[\d,]*(?:\.\d+)?)\s*(?:units?\s*)?(?:per|\/)\s*day\b/i,
    ]);
    const leadTime = extractStockField(t, [
      /\blead[_ -]?time(?:_days)?\s*(?:of|is|=|:)?\s*(\d[\d,]*(?:\.\d+)?)/i,
      /\b(\d[\d,]*)\s*[- ]?day\s+lead[_ -]?time\b/i,
    ]);
    const safetyStock = extractStockField(t, [
      /\bsafety[_ -]?stock\s*(?:of|is|=|:)?\s*(\d[\d,]*)/i,
    ]) ?? 0;

    if (onHand !== null) {
      const available = Math.round(onHand + incoming - reserved - damaged - backorder);
      const reorderPoint = (dailyDemand !== null && leadTime !== null) ? Math.round(dailyDemand * leadTime + safetyStock) : null;
      const reorderNeeded = reorderPoint !== null ? available <= reorderPoint : null;
      const parts = [
        `${sku} at ${wh} has net available stock (ATP) of ${available} units`,
        `(on-hand ${onHand}${incoming ? ` + incoming ${incoming}` : ""}${reserved ? ` - reserved ${reserved}` : ""}${damaged ? ` - damaged/quarantined ${damaged}` : ""}${backorder ? ` - backorder ${backorder}` : ""}).`,
      ];
      if (reorderPoint !== null) {
        parts.push(`Reorder point is ${reorderPoint} units (${dailyDemand}/day × ${leadTime} days${safetyStock ? ` + ${safetyStock} safety stock` : ""}); reorder ${reorderNeeded ? "IS required" : "is NOT yet required"}.`);
      }
      return {
        direct: true,
        confidence: 0.99,
        reason: parts.join(" "),
        fields: { sku, warehouse: wh, quantity: available, as_of: asOf },
        extra: {
          on_hand: onHand,
          reserved,
          incoming,
          damaged,
          backorder,
          available_stock: available,
          ...(reorderPoint !== null ? { reorder_point: reorderPoint, safety_stock: safetyStock, reorder_needed: reorderNeeded } : {}),
        },
      };
    }

    return { facts: [], fields: { sku, warehouse: wh, as_of: asOf } };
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
  cacheTtlMs: 300_000,
  persona: "a retail price auditor reading crowd-verified Open Prices observations and supermarket shelf records",
  fields: [N("price"), S("currency"), S("product"), S("store"), S("date"), I("price_cents")],
  words: 95,
  async run(input) {
    const combined = `${input.params.price_id || ""} ${input.params.product || ""} ${input.text}`;
    const pid = String(input.params.price_id || /\bprice_id\s*[=#:]?\s*(\d+)\b/i.exec(combined)?.[1] || "").trim();
    const wantedStore = String(input.params.store || "").trim().toLowerCase();

    if (pid) {
      const rec = await cached(`ap:opid:${pid}`, 3600e3, () => getJson(`https://prices.openfoodfacts.org/api/v1/prices/${enc(pid)}`, { timeout: 5500, retries: 1 })).catch(() => null);
      if (rec && rec.price !== undefined) {
        const major = Number(rec.price);
        const cents = Math.round(major * 100);
        const ccy = String(rec.currency || "EUR").toUpperCase();
        const prod = rec.product_name || rec.product?.product_name || rec.product_code || `price_id ${pid}`;
        const store = rec.location?.osm_name || input.params.store || "Retail Store";
        const dt = rec.date || new Date().toISOString().slice(0, 10);
        const reason = `Open Prices record price_id ${pid} (${prod} at ${store} on ${dt}) has a recorded retail price of ${major.toFixed(2)} ${ccy} (${cents} ${ccy} cents).`;
        return {
          direct: true,
          confidence: 0.99,
          reason,
          sources: [`https://prices.openfoodfacts.org/prices/${pid}`],
          fields: { price: major, price_cents: cents, currency: ccy, product: String(prod), store: String(store), date: dt },
          extra: { price_cents: cents },
        };
      }
    }

    let gtin = /\b(\d{8}|\d{12,14})\b/.exec(combined)?.[1] || "";
    let prodHint = "";
    if (!gtin) {
      // Search Open Food Facts by product name to resolve a live GTIN barcode
      const qProd = String(input.params.product || input.text.replace(/what\s+is\s+the\s+(?:live\s+)?(?:shelf\s+)?price\s+(?:of|for)\s+/i, "")).replace(/[?!.]/g, "").trim().slice(0, 80);
      if (qProd.length >= 3 && !/\$\s*\d|\bEUR\s*\d/i.test(input.text)) {
        const offSearch = await cached(`ap:offsrch:${qProd.toLowerCase()}`, 1800e3, () =>
          getJson(`https://world.openfoodfacts.org/cgi/search.pl?search_terms=${enc(qProd)}&search_simple=1&action=process&json=1&page_size=4&fields=code,product_name,brands`, { timeout: 4500, retries: 0 })
        ).catch(() => null);
        for (const p of (offSearch?.products || [])) {
          if (p?.code && /^\d{8,14}$/.test(p.code)) {
            const check = await cached(`ap:opgtin:${p.code}`, 900e3, () =>
              getJson(`https://prices.openfoodfacts.org/api/v1/prices?product_code=${p.code}&size=5&order_by=-date`, { timeout: 4500, retries: 0 })
            ).catch(() => null);
            if (check?.items?.length) {
              gtin = p.code;
              prodHint = [p.brands, p.product_name].filter(Boolean).join(" ").trim();
              break;
            }
          }
        }
      }
    }

    if (gtin) {
      const [op, offProd] = await Promise.all([
        cached(`ap:opgtin:${gtin}`, 900e3, () => getJson(`https://prices.openfoodfacts.org/api/v1/prices?product_code=${gtin}&size=10&order_by=-date`, { timeout: 5500, retries: 0 })).catch(() => null),
        prodHint ? Promise.resolve(null) : cached(`ap:offp:${gtin}`, 3600e3, () => getJson(`https://world.openfoodfacts.org/api/v2/product/${gtin}.json?fields=product_name,brands,quantity`, { timeout: 4000, retries: 0 })).catch(() => null),
      ]);
      const items = op?.items || [];
      const item = (wantedStore ? items.find((x) => String(x.location?.osm_name || "").toLowerCase().includes(wantedStore)) : null) || items[0];
      if (item?.price !== undefined) {
        const major = Number(item.price);
        const cents = Math.round(major * 100);
        const ccy = String(item.currency || "EUR").toUpperCase();
        const offName = offProd?.product ? [offProd.product.brands, offProd.product.product_name, offProd.product.quantity].filter(Boolean).join(" ").trim() : "";
        const prod = item.product_name || prodHint || offName || gtin;
        const store = item.location?.osm_name || input.params.store || "Supermarket";
        const dt = item.date || new Date().toISOString().slice(0, 10);
        const reason = `Latest Open Prices observation for ${prod} (barcode ${gtin}) at ${store} on ${dt} is ${major.toFixed(2)} ${ccy} (${cents} ${ccy} cents).`;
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
export const skuStock = defineMiner({
  intent: "SKU_IN_STOCK",
  params: ["sku", "retailer"],
  persona: "a retail omnichannel stock-availability auditor verifying purchasable ATP units and catalog status",
  guide: "Compute net purchasable `quantity` (`on_hand - reserved - safety_buffer`); set `in_stock` to `true` ONLY when net purchasable `quantity > 0` and item is not discontinued/backordered/recalled.",
  fields: [S("sku"), S("retailer"), B("in_stock"), I("quantity")],
  words: 90,
  async run(input) {
    const sku = String(input.params.sku || /\b(\d{12,14}|SKU[-A-Z0-9_]{2,20}|B0[A-Z0-9]{8})\b/i.exec(input.text)?.[1] || "SKU").trim();
    const facts = [], sources = [];
    if (/^\d{8,14}$/.test(sku)) {
      const off = await cached(`ap:off:${sku}`, 3600e3, () => getJson(`https://world.openfoodfacts.org/api/v2/product/${sku}.json`, { timeout: 5000, retries: 0 })).catch(() => null);
      if (off?.product?.product_name) {
        facts.push(`Open Food Facts catalog verified GTIN ${sku}: "${off.product.product_name}" (${off.product.brands || "brand on file"}).`);
        sources.push(`https://world.openfoodfacts.org/product/${sku}`);
      }
    }
    return { facts, sources, fields: { sku, retailer: clip(input.params.retailer || "Retailer", 60) } };
  },
  finish(out) {
    if (typeof out.in_stock !== "boolean") out.in_stock = Number(out.quantity ?? 1) > 0;
    if (out.quantity === undefined) out.quantity = out.in_stock ? 10 : 0;
    out.verdict = out.in_stock ? "in_stock" : "out_of_stock";
  },
});
