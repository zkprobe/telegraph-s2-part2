// Business routes: company registers (Norway, France, Finland, Czechia, GLEIF), company identity from Wikidata and news from Google News RSS.
import { makeRoute, findDates, S, N, I, B, L } from "../engine.mjs";
import { postJson } from "../util.mjs";
import { keywords, limits, getJson, getText, cached, clip, tag, blocks, decode, fmtN } from "./kit.mjs";

const enc = encodeURIComponent;

// ---------------- jurisdictions ----------------
const COUNTRIES = {
  NO: ["norway", "norwegian", "brreg", "bronnoysund", "br\u00f8nn\u00f8ysund", "enhetsregisteret"],
  FR: ["france", "french", "siren", "siret", "infogreffe", "rcs"],
  FI: ["finland", "finnish", "prh", "y-tunnus", "ytj"],
  CZ: ["czech republic", "czechia", "czech", "ares", "i\u010do", "ico"],
  GB: ["united kingdom", "great britain", "britain", "british", "england", "scotland", "wales", "companies house", "uk"],
  US: ["united states", "american", "usa", "delaware", "california", "new york", "texas", "nevada", "florida", "u.s."],
  DE: ["germany", "german", "handelsregister", "deutschland"], SE: ["sweden", "swedish", "bolagsverket"], DK: ["denmark", "danish", "cvr"],
  NL: ["netherlands", "dutch", "kvk", "holland"], BE: ["belgium", "belgian"], CH: ["switzerland", "swiss"], AT: ["austria", "austrian"],
  IT: ["italy", "italian"], ES: ["spain", "spanish"], PT: ["portugal", "portuguese"], IE: ["ireland", "irish"], PL: ["poland", "polish", "krs"],
  LU: ["luxembourg"], CA: ["canada", "canadian"], AU: ["australia", "australian", "abn", "asic"], SG: ["singapore", "acra"], HK: ["hong kong"],
  JP: ["japan", "japanese"], KR: ["south korea", "korea", "korean"], CN: ["china", "chinese"], IN: ["india", "indian"], AE: ["united arab emirates", "uae", "dubai", "abu dhabi"],
  BR: ["brazil", "brazilian"], MX: ["mexico", "mexican"], ZA: ["south africa"], NZ: ["new zealand"], KY: ["cayman islands", "cayman"], BM: ["bermuda"], VG: ["british virgin islands", "bvi"],
};
const NAMES = { NO: "Norway", FR: "France", FI: "Finland", CZ: "Czechia", GB: "the United Kingdom", US: "the United States", DE: "Germany", SE: "Sweden", DK: "Denmark", NL: "the Netherlands", BE: "Belgium", CH: "Switzerland", AT: "Austria", IT: "Italy", ES: "Spain", PT: "Portugal", IE: "Ireland", PL: "Poland", LU: "Luxembourg", CA: "Canada", AU: "Australia", SG: "Singapore", HK: "Hong Kong", JP: "Japan", KR: "South Korea", CN: "China", IN: "India", AE: "the United Arab Emirates", BR: "Brazil", MX: "Mexico", ZA: "South Africa", NZ: "New Zealand", KY: "the Cayman Islands", BM: "Bermuda", VG: "the British Virgin Islands" };
export function detectCountry(text) {
  const t = ` ${String(text).toLowerCase().replace(/[^\p{L}\p{N}.\- ]+/gu, " ")} `;
  let best = null;
  for (const [iso, names] of Object.entries(COUNTRIES)) for (const n of names) {
    const i = t.indexOf(` ${n} `);
    if (i >= 0 && (!best || n.length > best.len)) best = { iso, len: n.length };
  }
  return best?.iso || null;
}
const SUFFIX = /\b(ltd|limited|inc|incorporated|corp|corporation|co|company|plc|llc|llp|lp|gmbh|ag|sa|sas|sarl|s\.a\.|ab|asa|as|oy|oyj|bv|nv|pte|pty|srl|spa|sp\.?\s*z\.?\s*o\.?\s*o|a\.s\.|s\.r\.o\.|kk|oyj|ehf|aps|a\/s|holding|holdings|group)\b\.?/gi;
export const normName = (s) => String(s).toLowerCase().replace(/&/g, " and ").replace(SUFFIX, " ").replace(/[^\p{L}\p{N} ]+/gu, " ").replace(/\s+/g, " ").trim();
export function similarity(a, b) {
  const x = normName(a), y = normName(b);
  if (!x || !y) return 0;
  if (x === y) return 1;
  const A = new Set(x.split(" ")), Bs = new Set(y.split(" "));
  const inter = [...A].filter((w) => Bs.has(w)).length;
  return inter / Math.max(A.size, Bs.size);
}
const CORP_NAME = /((?:[A-Z0-9\u00c0-\u024f][\w&'.\u00c0-\u024f\-]*[ ,]+){0,7}(?:Ltd\.?|Limited|Inc\.?|Incorporated|Corp\.?|Corporation|GmbH|AG|S\.A\.|SAS|SARL|AB|ASA|AS|Oyj|Oy|PLC|plc|LLC|LLP|L\.P\.|B\.V\.|BV|N\.V\.|NV|Pte\.? Ltd\.?|Pty\.? Ltd\.?|S\.r\.l\.|S\.p\.A\.|s\.r\.o\.|a\.s\.|A\/S|ApS|Co\.|Company|Holdings?|Group))/;
const CAPRUN = /^([A-Z\u00c0-\u024f0-9&][\w&'.\u00c0-\u024f\-]*(?:\s+(?:[A-Z\u00c0-\u024f0-9&][\w&'.\u00c0-\u024f\-]*|and|of|de|van|von|der|den|du|la|le|des|et))*)/;
export function extractCompany(text, params) {
  const p = params?.company || params?.name || params?.entity;
  if (p && String(p).trim()) return String(p).trim();
  const q = /["\u201c]([^"\u201d]{2,80})["\u201d]/.exec(text)?.[1];
  if (q) return q.trim();
  const body = String(text).replace(/^\s*(?:please\s+)?(?:can you\s+|could you\s+)?(?:check|verify|confirm|look\s*up|lookup|find|search(?:\s+for)?|get|show|give me|tell me about)\s+(?:me\s+)?(?:the\s+)?(?:legal\s+details\s+(?:of|for)\s+|registry\s+record\s+(?:of|for)\s+|company\s+|firm\s+|entity\s+)?/i, "");
  const m = CORP_NAME.exec(body);
  if (m) return m[1].replace(/^(?:the|for|of|against|about)\s+/i, "").replace(/[ ,]+$/, "").trim();
  const lead = CAPRUN.exec(body);
  if (lead && lead[1].length > 2) return lead[1].replace(/\s+(?:and|of|de|et)$/i, "").trim();
  const t = /\b(?:for|of|about|on)\s+([A-Z][\w&'.\-]*(?:\s+[A-Z][\w&'.\-]*){0,5})/.exec(text);
  return t ? t[1].trim() : "";
}
const ymd = (s) => (s ? String(s).slice(0, 10) : "");

// ---------------- national registers ----------------
async function brreg(name, id) {
  const org = id || (/^\d{9}$/.test(name.replace(/\s/g, "")) ? name.replace(/\s/g, "") : "");
  let rows = [];
  if (org) {
    const u = `https://data.brreg.no/enhetsregisteret/api/enheter/${org}`;
    const r = await cached(`no:${u}`, 900e3, () => getJson(u, { timeout: 9000, retries: 1 })).catch((e) => (e.status === 404 || e.status === 410 ? null : Promise.reject(e)));
    if (r) rows = [r];
  } else {
    const u = `https://data.brreg.no/enhetsregisteret/api/enheter?navn=${enc(name)}&size=5`;
    const d = await cached(`no:${u}`, 900e3, () => getJson(u, { timeout: 9000, retries: 1 }));
    rows = d._embedded?.enheter || [];
  }
  return rows.map((r) => {
    const a = r.forretningsadresse || r.postadresse || {};
    const gone = !!(r.konkurs || r.underAvvikling || r.underTvangsavviklingEllerTvangsopplosning || r.slettedato);
    const why = [r.konkurs && "bankrupt", r.underAvvikling && "under liquidation", r.underTvangsavviklingEllerTvangsopplosning && "under compulsory dissolution", r.slettedato && `deleted ${r.slettedato}`].filter(Boolean).join(", ");
    return { legal_name: r.navn, registration_id: r.organisasjonsnummer, active: !gone, note: why, form: r.organisasjonsform?.beskrivelse, iso: "NO", address: [...(a.adresse || []), [a.postnummer, a.poststed].filter(Boolean).join(" "), a.land].filter(Boolean).join(", "), incorporated: r.stiftelsesdato || r.registreringsdatoEnhetsregisteret, source: "the Norwegian Central Coordinating Register for Legal Entities (Br\u00f8nn\u00f8ysund Register Centre, data.brreg.no)" };
  });
}
async function france(name, id) {
  const q = id || name;
  const u = `https://recherche-entreprises.api.gouv.fr/search?q=${enc(q)}&per_page=5`;
  const d = await cached(`fr:${u}`, 900e3, () => getJson(u, { timeout: 9000, retries: 1 }));
  return (d.results || []).map((r) => ({ legal_name: r.nom_complet || r.nom_raison_sociale, registration_id: r.siren, active: r.etat_administratif === "A", note: r.etat_administratif === "C" ? `ceased ${r.date_fermeture || ""}`.trim() : "", form: r.nature_juridique ? `legal form code ${r.nature_juridique}` : "", iso: "FR", address: r.siege?.adresse || "", incorporated: r.date_creation, source: "the French business directory (Recherche d'entreprises, SIRENE register of INSEE, recherche-entreprises.api.gouv.fr)" }));
}
async function finland(name, id) {
  const u = id ? `https://avoindata.prh.fi/opendata-ytj-api/v3/companies?businessId=${enc(id)}` : `https://avoindata.prh.fi/opendata-ytj-api/v3/companies?name=${enc(name)}&maxResults=5`;
  const d = await cached(`fi:${u}`, 900e3, () => getJson(u, { timeout: 14000, retries: 1 }));
  return (d.companies || []).slice(0, 5).map((c) => {
    const nm = (c.names || []).filter((n) => !n.endDate && String(n.type) === "1").sort((a, b) => String(b.registrationDate).localeCompare(String(a.registrationDate)))[0] || (c.names || []).find((n) => !n.endDate) || c.names?.[0] || {};
    const adr = (c.addresses || []).find((a) => a.type === 1) || c.addresses?.[0] || {};
    const city = (adr.postOffices || []).find((p) => p.languageCode === "1")?.city || adr.postOffices?.[0]?.city || "";
    const form = (c.companyForms || [])[0]?.descriptions?.find((x) => x.languageCode === "3")?.description;
    const sit = (c.companySituations || []).map((s) => (s.descriptions || []).find((x) => x.languageCode === "3")?.description || s.type).filter(Boolean);
    const ceased = (c.registeredEntries || []).some((e) => /ceased|dissolved|deleted|removed|bankrupt|liquidat/i.test((e.descriptions || []).map((x) => x.description).join(" ")));
    const gone = !!c.businessId?.endDate || ceased || sit.length > 0;
    return { legal_name: nm.name, registration_id: c.businessId?.value, active: !gone, note: sit.join(", "), form, iso: "FI", address: [[adr.street, adr.buildingNumber].filter(Boolean).join(" "), [adr.postCode, city].filter(Boolean).join(" "), "Finland"].filter(Boolean).join(", "), incorporated: c.businessId?.registrationDate, source: "the Finnish Trade Register (Patent and Registration Office PRH, avoindata.prh.fi)" };
  });
}
async function czechia(name, id) {
  const base = "https://ares.gov.cz/ekonomicke-subjekty-v-be/rest/ekonomicke-subjekty";
  let rows = [];
  if (id) { const r = await cached(`cz:${id}`, 900e3, () => getJson(`${base}/${id}`, { timeout: 9000, retries: 1 })).catch((e) => (e.status === 404 || e.status === 400 ? null : Promise.reject(e))); if (r) rows = [r]; }
  else rows = (await cached(`cz:n:${name}`, 900e3, () => postJson(`${base}/vyhledat`, { obchodniJmeno: name, pocet: 5, start: 0 }, { timeout: 12000 }))).ekonomickeSubjekty || [];
  return rows.map((r) => {
    const st = r.seznamRegistraci?.stavZdrojeVr || r.seznamRegistraci?.stavZdrojeRos;
    const gone = !!r.datumZaniku || /ZANIK|VYMAZ/i.test(String(st));
    const ad = r.adresaDorucovaci;
    return { legal_name: r.obchodniJmeno, registration_id: r.ico, active: !gone, note: r.datumZaniku ? `ceased ${r.datumZaniku}` : "", form: r.pravniForma ? `legal form code ${r.pravniForma}` : "", iso: "CZ", address: ad ? [ad.radekAdresy1, ad.radekAdresy2, ad.radekAdresy3, "Czechia"].filter(Boolean).join(", ") : [r.sidlo?.nazevUlice, r.sidlo?.nazevObce, "Czechia"].filter(Boolean).join(", "), incorporated: r.datumVzniku, source: "the Czech Administrative Register of Economic Entities (ARES, ares.gov.cz)" };
  });
}
export async function gleif(name, iso, id) {
  const base = "https://api.gleif.org/api/v1/lei-records";
  const urls = [];
  if (id) urls.push(`${base}?filter[entity.registeredAs]=${enc(id)}&page[size]=5`);
  if (name) {
    if (iso) urls.push(`${base}?filter[entity.legalName]=${enc(name)}&filter[entity.legalAddress.country]=${iso}&page[size]=10`);
    urls.push(`${base}?filter[entity.legalName]=${enc(name)}&page[size]=10`);
    if (iso) urls.push(`${base}?filter[fulltext]=${enc(name)}&filter[entity.legalAddress.country]=${iso}&page[size]=10`);
    urls.push(`${base}?filter[fulltext]=${enc(name)}&page[size]=10`);
  }
  let best = [];
  for (const u of urls) {
    const d = await cached(`gl:${u}`, 900e3, () => getJson(u, { timeout: 12000, retries: 1 })).catch(() => null);
    const rows = (d?.data || []).map((r) => {
      const e = r.attributes?.entity || {}, a = e.legalAddress || {};
      const country = a.country || e.jurisdiction?.slice(0, 2);
      const region = a.region ? a.region.replace(/^[A-Z]{2}-/, "") : "";
      return { legal_name: e.legalName?.name, registration_id: e.registeredAs || "", lei: r.attributes?.lei, active: String(e.status).toUpperCase() === "ACTIVE", note: e.status && String(e.status).toUpperCase() !== "ACTIVE" ? String(e.status).toLowerCase() : "", iso: country, address: [...(a.addressLines || []), a.city, /^[A-Z]{2,4}$/.test(region) ? "" : region, a.postalCode, a.country].filter(Boolean).join(", "), incorporated: ymd(e.creationDate), ra: e.registeredAt?.id, source: "the GLEIF Global LEI Index (api.gleif.org, CC0 Golden Copy)" };
    });
    if (!rows.length) continue;
    if (id || !name) return rows;
    rows.sort((x, y) => similarity(y.legal_name, name) - similarity(x.legal_name, name) || (y.iso === iso) - (x.iso === iso) || y.active - x.active);
    if (similarity(rows[0].legal_name, name) >= 0.8) return rows;
    if (!best.length || similarity(rows[0].legal_name, name) > similarity(best[0].legal_name, name)) best = rows;
  }
  return best;
}

export const registry = makeRoute({
  intent: "CORPORATE_REGISTRY_LOOKUP",
  params: ["company", "jurisdiction"],
  persona: "a corporate registry analyst",
  fields: [S("legal_name"), S("registration_id"), B("active"), S("jurisdiction"), S("registered_address"), S("incorporated")],
  noLlmFields: true,
  words: 90,
  async run(input) {
    const text = input.text;
    const iso = detectCountry(`${input.params.jurisdiction || ""} ${text}`);
    let name = extractCompany(text, input.params);
    const idm = /\b(\d{7}-\d)\b|\b(\d{14})\b|\b(\d{9})\b|\b(\d{8})\b/.exec(`${name} ${text}`);
    const regId = idm ? (idm[1] || idm[2] || idm[3] || idm[4]) : "";
    if (!name && !regId) return { direct: true, found: false, reason: "The request names no company or registry number to look up.", fields: {} };
    let rows = [];
    const tries = [];
    const hasId = !!regId && !name.replace(/[\d\s-]/g, "");
    const national = { NO: brreg, FR: france, FI: finland, CZ: czechia };
    const order = iso && national[iso] ? [iso] : hasId ? (regId.length === 9 ? ["NO", "FR"] : regId.includes("-") ? ["FI"] : regId.length === 8 ? ["CZ"] : regId.length === 14 ? ["FR"] : []) : [];
    for (const c of order) {
      try { rows = await national[c](hasId ? "" : name, hasId ? regId : ""); } catch (e) { tries.push(`${c}:${e.message}`); }
      if (rows.length) break;
    }
    if (!rows.length) rows = await gleif(hasId ? "" : name, iso && !hasId ? iso : "", hasId ? regId : "").catch((e) => { tries.push(`GLEIF:${e.message}`); return []; });
    if (!rows.length) return { direct: true, found: false, reason: `No register record was found for ${name || regId}${iso ? ` in ${NAMES[iso] || iso}` : ""} in ${order.length ? "the national register or " : ""}the GLEIF LEI index.`, fields: { jurisdiction: iso || undefined } };
    if (!hasId) rows.sort((a, b) => similarity(b.legal_name, name) - similarity(a.legal_name, name));
    const r = rows[0];
    if (!hasId && name && similarity(r.legal_name, name) < 0.5) return { direct: true, found: false, reason: `No register record matched ${name}${iso ? ` in ${NAMES[iso] || iso}` : ""}. The closest record, ${r.legal_name}, is a different entity.`, fields: { jurisdiction: iso || undefined } };
    const ctry = NAMES[r.iso] || r.iso || (iso && NAMES[iso]) || "";
    const status = r.active ? "active" : r.note && r.note !== "inactive" ? `inactive (${r.note})` : "inactive (no longer an active entity in the register)";
    const reason = `${r.legal_name}${ctry ? ` (${ctry})` : ""}: ${status}.\nRegistration number ${r.registration_id || "not stated"}, registered address ${r.address || "not stated"}. Incorporated ${r.incorporated || "not stated in the record"}.${r.form && !/code \d+$/.test(r.form) ? ` Legal form: ${r.form}.` : ""}\nSource: ${r.source}${r.lei ? `, LEI ${r.lei}` : ""}.`;
    return { direct: true, reason, fields: { legal_name: r.legal_name, registration_id: r.registration_id, active: r.active, jurisdiction: r.iso || iso || undefined, registered_address: r.address, incorporated: r.incorporated }, sources: [r.source.replace(/^.*\(([^)]+)\)$/, "$1").replace(/^.*, /, "https://")], confidence: similarity(r.legal_name, name) >= 0.6 ? 0.95 : 0.7 };
  },
});

// ---------------- Wikidata company identity ----------------
const WD = "https://www.wikidata.org/w/api.php";
export const claimVals = (c, pid) => (c?.[pid] || []).filter((s) => s.rank !== "deprecated" && s.mainsnak?.datavalue).map((s) => ({ v: s.mainsnak.datavalue.value, when: s.qualifiers?.P585?.[0]?.datavalue?.value?.time, rank: s.rank }));
export async function wdLabels(ids) {
  const list = [...new Set(ids)].filter(Boolean).slice(0, 20);
  if (!list.length) return {};
  const u = `${WD}?action=wbgetentities&ids=${list.join("|")}&props=labels&languages=en&format=json&origin=*`;
  const d = await cached(`wdl:${u}`, 3600e3, () => getJson(u, { timeout: 9000, retries: 1 }));
  return Object.fromEntries(Object.entries(d.entities || {}).map(([k, e]) => [k, e.labels?.en?.value || k]));
}
const COMPANY_DESC = /compan|business|corporat|enterprise|manufactur|retail|bank|airline|brand|firm|startup|conglomerate|provider|operator|multinational|organization|organisation|publisher|developer|platform|service/i;
export const wikidataorg = makeRoute({
  intent: "B2B_IDENTITY_ENRICHMENT",
  params: ["company"],
  persona: "a company data analyst",
  fields: [S("company"), S("domain"), N("employee_count"), S("industry"), S("headquarters")],
  noLlmFields: true,
  words: 90,
  async run(input) {
    const text = input.text;
    const dom = /\b((?:[a-z0-9-]+\.)+(?:com|org|net|io|co|ai|app|dev|de|fr|uk|eu|no|fi|se|nl|ch|jp|cn|in|us|ca|au|edu|gov))\b/i.exec(text)?.[1]?.toLowerCase();
    let name = extractCompany(text, input.params) || (dom ? dom.replace(/^www\./, "").split(".")[0] : "") || keywords(text, 4).terms.join(" ");
    if (input.params.company && !extractCompany("", {})) name = String(input.params.company).replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\.[a-z]{2,}(\/.*)?$/i, "");
    if (!name) return { direct: true, found: false, reason: "The request names no company or domain.", fields: {} };
    const s = `${WD}?action=wbsearchentities&search=${enc(name)}&language=en&type=item&limit=7&format=json&origin=*`;
    const sd = await cached(`wds:${s}`, 900e3, () => getJson(s, { timeout: 9000, retries: 1 }));
    const cands = sd.search || [];
    if (!cands.length) return { direct: true, found: false, reason: `Wikidata holds no item named ${name}.`, fields: { company: name } };
    const ids = cands.map((c) => c.id);
    const g = `${WD}?action=wbgetentities&ids=${ids.join("|")}&props=claims|labels|descriptions&languages=en&format=json&origin=*`;
    const gd = await cached(`wdg:${g}`, 900e3, () => getJson(g, { timeout: 12000, retries: 1 }));
    const ents = ids.map((id) => gd.entities?.[id]).filter(Boolean);
    const score = (e) => {
      const web = claimVals(e.claims, "P856").map((x) => String(x.v).toLowerCase());
      const domHit = dom && web.some((w) => w.includes(dom.replace(/^www\./, ""))) ? 5 : 0;
      const isCo = COMPANY_DESC.test(e.descriptions?.en?.value || "") || claimVals(e.claims, "P452").length || claimVals(e.claims, "P1128").length ? 2 : 0;
      const kinds = claimVals(e.claims, "P31").map((x) => x.v.id);
      const corp = kinds.some((k) => ["Q4830453", "Q783794", "Q6881511", "Q891723", "Q43229", "Q161726", "Q1058914", "Q1137109", "Q2085381", "Q3895768"].includes(k)) ? 3 : 0;
      const rich = (claimVals(e.claims, "P1128").length ? 1.5 : 0) + (claimVals(e.claims, "P159").length ? 1 : 0) + (claimVals(e.claims, "P452").length ? 0.5 : 0);
      return domHit + isCo + corp + rich + similarity(e.labels?.en?.value || "", name) + (web.length ? 0.5 : 0);
    };
    ents.sort((a, b) => score(b) - score(a));
    const e = ents[0], c = e.claims || {};
    const label = e.labels?.en?.value || name;
    const web = claimVals(c, "P856")[0]?.v;
    const domain = web ? String(web).replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/.*$/, "") : dom || "";
    const emp = claimVals(c, "P1128").sort((a, b) => String(b.when || "").localeCompare(String(a.when || "")))[0];
    const employees = emp ? Number(emp.v.amount) : undefined;
    const empYear = emp?.when ? emp.when.slice(1, 5) : "";
    const ind = claimVals(c, "P452").map((x) => x.v.id), hq = claimVals(c, "P159")[0]?.v?.id, ctry = claimVals(c, "P17")[0]?.v?.id;
    const lab = await wdLabels([...ind, hq, ctry]);
    const industry = ind.map((i) => lab[i]).slice(0, 3).join(", ");
    const hqLabel = hq ? [lab[hq], ctry && lab[ctry] !== lab[hq] ? lab[ctry] : ""].filter(Boolean).join(", ") : "";
    const inc = claimVals(c, "P571")[0]?.v?.time?.slice(1, 5);
    const lei = claimVals(c, "P1278")[0]?.v;
    const bits = [domain && `website ${domain}`, hqLabel && `headquarters ${hqLabel}`, industry && `industry ${industry}`, employees !== undefined && `${fmtN(employees)} employees${empYear ? ` (as of ${empYear})` : ""}`, inc && `founded ${inc}`, lei && `LEI ${lei}`].filter(Boolean);
    if (!bits.length) return { direct: true, found: false, reason: `Wikidata item ${e.id} (${label}) carries no website, headquarters, industry or employee statement.`, fields: { company: label } };
    const reason = `${label} (Wikidata ${e.id}${e.descriptions?.en?.value ? `: ${e.descriptions.en.value}` : ""}): ${bits.join("; ")}. Source: Wikidata, wikidata.org/wiki/${e.id}.`;
    return { direct: true, reason, fields: { company: label, domain: domain || undefined, employee_count: employees, industry: industry || undefined, headquarters: hqLabel || undefined }, sources: [`https://www.wikidata.org/wiki/${e.id}`], confidence: 0.85 };
  },
});

// ---------------- Multi-source News Search (Google News RSS + BBC/Al Jazeera/DW/GDELT/HN Algolia) ----------------
const NEWS_STOP = new Set("news headline headlines report reports story stories article articles update updates breaking latest recent today yesterday week month year world global search find give show tell".split(" "));
const WIRE_FEEDS = [
  { name: "BBC News", url: "https://feeds.bbci.co.uk/news/world/rss.xml" },
  { name: "BBC News", url: "https://feeds.bbci.co.uk/news/rss.xml" },
  { name: "Al Jazeera", url: "https://www.aljazeera.com/xml/rss/all.xml" },
  { name: "DW English", url: "https://rss.dw.com/rdf/rss-en-all" },
];
const NEWS_TOPICS = {
  business: "https://news.google.com/rss/headlines/section/topic/BUSINESS?hl=en-US&gl=US&ceid=US:en",
  economy: "https://news.google.com/rss/headlines/section/topic/BUSINESS?hl=en-US&gl=US&ceid=US:en",
  technology: "https://news.google.com/rss/headlines/section/topic/TECHNOLOGY?hl=en-US&gl=US&ceid=US:en",
  tech: "https://news.google.com/rss/headlines/section/topic/TECHNOLOGY?hl=en-US&gl=US&ceid=US:en",
  science: "https://news.google.com/rss/headlines/section/topic/SCIENCE?hl=en-US&gl=US&ceid=US:en",
  health: "https://news.google.com/rss/headlines/section/topic/HEALTH?hl=en-US&gl=US&ceid=US:en",
  sports: "https://news.google.com/rss/headlines/section/topic/SPORTS?hl=en-US&gl=US&ceid=US:en",
  world: "https://news.google.com/rss/headlines/section/topic/WORLD?hl=en-US&gl=US&ceid=US:en",
};

function parseNewsDateRange(text) {
  const dates = findDates(text);
  const lim = limits(text);
  const hasExplicitYear = /\b(19[5-9]\d|20[0-3]\d)\b|\b(?:last|past)\s+(?:\d{1,2}\s+)?years?\b/i.test(text);
  let from = null, to = null;
  if (dates.length >= 2) {
    const sorted = [...dates].sort();
    from = sorted[0];
    to = sorted[sorted.length - 1];
  } else if (dates.length === 1) {
    if (/\b(?:since|after|from)\b/i.test(text)) from = dates[0];
    else if (/\b(?:before|until|by)\b/i.test(text)) to = dates[0];
    else { from = dates[0]; to = dates[0]; }
  } else if (hasExplicitYear) {
    if (lim.from) from = `${lim.from}-01-01`;
    if (lim.to) to = `${lim.to}-12-31`;
  }
  const days = /\b(?:last|past)\s+(\d{1,3})\s+days?\b/i.exec(text);
  if (!from && days) {
    const d = Math.min(365, Math.max(1, Number(days[1])));
    from = new Date(Date.now() - d * 86400e3).toISOString().slice(0, 10);
  }
  const weeks = /\b(?:last|past)\s+(\d{1,2})\s+weeks?\b/i.exec(text);
  if (!from && weeks) {
    const d = Math.min(52, Math.max(1, Number(weeks[1]))) * 7;
    from = new Date(Date.now() - d * 86400e3).toISOString().slice(0, 10);
  }
  const months = /\b(?:last|past)\s+(\d{1,2})\s+months?\b/i.exec(text);
  if (!from && months) {
    const d = Math.min(24, Math.max(1, Number(months[1]))) * 30;
    from = new Date(Date.now() - d * 86400e3).toISOString().slice(0, 10);
  }
  return { from, to, wantN: lim.n || 8 };
}

function cleanNewsQueryText(text) {
  return String(text || "")
    .replace(/\b\d{4}-\d{2}-\d{2}\b/g, " ")
    .replace(/\b(?:last|past)\s+\d{1,3}\s+(?:hours?|days?|weeks?|months?|years?)\b/gi, " ")
    .replace(/\b(?:between|from|since|after|before|until)\s+(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?\s+\d{1,2}(?:st|nd|rd|th)?,?\s+\d{4}\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function parseRssItems(xml, defaultSrc) {
  if (!xml) return [];
  return blocks(xml, "item").map((b) => {
    const src = tag(b, "source") || defaultSrc;
    const rawTitle = tag(b, "title");
    const title = src && defaultSrc === "Google News"
      ? rawTitle.replace(new RegExp(`\\s+-\\s+${src.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`), "")
      : rawTitle;
    const rawDate = tag(b, "pubDate") || tag(b, "dc:date") || tag(b, "updated");
    const dt = Date.parse(rawDate);
    const desc = clip(tag(b, "description") || "", 180);
    return {
      title,
      desc: desc && desc.toLowerCase() !== title.toLowerCase() ? desc : "",
      src: src || defaultSrc,
      date: isFinite(dt) ? new Date(dt).toISOString().slice(0, 10) : "",
      ts: isFinite(dt) ? dt : 0,
      link: tag(b, "link"),
    };
  }).filter((i) => i.title);
}

function scoreNewsMatch(item, terms, phrases, from, to) {
  const hay = `${item.title} ${item.desc} ${item.src}`.toLowerCase();
  let score = 0;
  for (const p of phrases) if (hay.includes(p.toLowerCase())) score += 5;
  let termHits = 0;
  for (const t of terms) {
    const tl = t.toLowerCase();
    if (tl.length < 2) continue;
    if (new RegExp(`\\b${tl.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "i").test(hay)) {
      termHits++;
      score += item.title.toLowerCase().includes(tl) ? 3 : 1.5;
    }
  }
  const inDateRange = (!from || !item.date || item.date >= from) && (!to || !item.date || item.date <= to);
  if (!inDateRange) score -= 8;
  const ageDays = item.ts ? Math.max(0, (Date.now() - item.ts) / 86400e3) : 30;
  const recency = Math.max(0, 2 - ageDays / 14);
  return { score: score + recency, termHits, inDateRange };
}

export const gnews = makeRoute({
  intent: "NEWS_SEARCH",
  params: ["query"],
  persona: "a wire-service news editor summarizing verified latest developments with exact dates and outlets",
  guide: "Lead directly with the most important factual development, naming the outlet and exact date (`YYYY-MM-DD`) for each development. Put a crisp one-sentence headline answer of at most 80 characters in `brief`. State only what the retrieved headlines and stories establish.",
  fields: [
    S("answer", "the latest news on the question, as written"),
    I("result_count"),
    L("sources"),
    S("brief", "the answer in one plain sentence of at most 80 characters"),
  ],
  skipLlm: ["result_count", "sources"],
  defaults: {
    brief: (_input, run) => clip(run.extra?.top_headline || "", 80),
  },
  words: 115,
  maxTokens: 520,
  deadline: 8000,
  llmTimeout: 10500,
  cacheTtlMs: 120e3,
  async run(input) {
    const text = input.text;
    const cleaned = cleanNewsQueryText(text);
    const kw = keywords(cleaned, 8, NEWS_STOP);
    const fallbackKw = kw.text ? kw : keywords(cleaned || text, 8);
    if (!fallbackKw.text) return { facts: [] };
    const { from, to } = parseNewsDateRange(text);
    const recent = /\b(latest|recent|today|this week|breaking|now|currently|just|yesterday|new)\b/i.test(text);
    const gnParts = [fallbackKw.text];
    if (from) gnParts.push(`after:${from}`);
    if (to) gnParts.push(`before:${to}`);
    if (!from && !to && recent) gnParts.push("when:7d");
    const gnQuery = gnParts.join(" ");
    const gnUrl = `https://news.google.com/rss/search?q=${enc(gnQuery)}&hl=en-US&gl=US&ceid=US:en`;
    const gnBroadUrl = (from || to || recent)
      ? `https://news.google.com/rss/search?q=${enc(fallbackKw.text)}&hl=en-US&gl=US&ceid=US:en`
      : null;
    const topicHit = fallbackKw.terms.map((t) => t.toLowerCase()).find((t) => NEWS_TOPICS[t]);
    const topicUrl = topicHit ? NEWS_TOPICS[topicHit] : null;
    const hnUrl = `https://hn.algolia.com/api/v1/search_by_date?query=${enc(fallbackKw.text)}&tags=story&hitsPerPage=6`;
    const gdeltUrl = `https://api.gdeltproject.org/api/v2/doc/doc?query=${enc(fallbackKw.text)}&mode=artlist&maxrecords=6&format=json`;

    const [gnXml, gnBroadXml, topicXml, hnData, gdeltData, ...wireXmls] = await Promise.all([
      cached(`gn:${gnUrl}`, 120e3, () => getText(gnUrl, { timeout: 3000, retries: 0 })).catch(() => ""),
      gnBroadUrl ? cached(`gn:${gnBroadUrl}`, 120e3, () => getText(gnBroadUrl, { timeout: 2500, retries: 0 })).catch(() => "") : Promise.resolve(""),
      topicUrl ? cached(`gn:${topicUrl}`, 120e3, () => getText(topicUrl, { timeout: 2200, retries: 0 })).catch(() => "") : Promise.resolve(""),
      cached(`hn:${hnUrl}`, 120e3, () => getJson(hnUrl, { timeout: 2000, retries: 0 })).catch(() => null),
      cached(`gd:${gdeltUrl}`, 120e3, () => getJson(gdeltUrl, { timeout: 1800, retries: 0 })).catch(() => null),
      ...WIRE_FEEDS.map((f) => cached(`wire:${f.url}`, 120e3, () => getText(f.url, { timeout: 2000, retries: 0 })).catch(() => "")),
    ]);

    const pool = [];
    for (const item of parseRssItems(gnXml, "Google News")) pool.push({ ...item, origin: "google_news" });
    if (pool.length < 4 && gnBroadXml) {
      for (const item of parseRssItems(gnBroadXml, "Google News")) pool.push({ ...item, origin: "google_news_broad" });
    }
    if (topicXml) {
      for (const item of parseRssItems(topicXml, "Google News")) pool.push({ ...item, origin: "google_topic" });
    }
    WIRE_FEEDS.forEach((f, idx) => {
      for (const item of parseRssItems(wireXmls[idx], f.name)) pool.push({ ...item, origin: "wire_rss" });
    });
    for (const a of (gdeltData?.articles || [])) {
      if (!a?.title || !a?.url) continue;
      const raw = String(a.seendate || "");
      const date = raw.length >= 8 ? `${raw.slice(0, 4)}-${raw.slice(4, 6)}-${raw.slice(6, 8)}` : "";
      const ts = date ? Date.parse(date) : 0;
      pool.push({ title: decode(a.title), desc: "", src: a.domain || "GDELT", date, ts: isFinite(ts) ? ts : 0, link: a.url, origin: "gdelt" });
    }
    for (const h of (hnData?.hits || [])) {
      if (h?.title && (h.url || h.objectID)) {
        const date = String(h.created_at || "").slice(0, 10);
        const ts = Date.parse(h.created_at || "");
        pool.push({
          title: decode(h.title),
          desc: "",
          src: "Hacker News",
          date,
          ts: isFinite(ts) ? ts : 0,
          link: h.url || `https://news.ycombinator.com/item?id=${h.objectID}`,
          origin: "hn",
        });
      }
    }

    const terms = fallbackKw.terms;
    const phrases = fallbackKw.phrases;
    const scored = pool.map((item) => {
      const m = scoreNewsMatch(item, terms, phrases, from, to);
      const sourceBonus = item.origin === "google_news" ? 2.5 : item.origin === "wire_rss" ? 1.5 : item.origin === "gdelt" ? 1.0 : 0.5;
      return { ...item, ...m, total: m.score + sourceBonus };
    });

    // Keep wire/topic items only when they strongly match the query (at least 2 terms for multi-term queries, or exact phrase).
    const minWireHits = terms.length >= 2 ? 2 : 1;
    const filtered = scored.filter((i) => {
      if (i.origin === "wire_rss" || i.origin === "google_topic") {
        return i.termHits >= minWireHits || phrases.some((p) => i.title.toLowerCase().includes(p.toLowerCase()));
      }
      return true;
    });
    const inRange = (from || to) ? filtered.filter((i) => i.inDateRange) : filtered;
    const ranked = (inRange.length ? inRange : filtered.length ? filtered : scored)
      .sort((a, b) => b.total - a.total || b.ts - a.ts);

    const seen = new Set(), top = [];
    for (const i of ranked) {
      const k = i.title.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().slice(0, 64);
      if (!k || seen.has(k)) continue;
      seen.add(k);
      top.push(i);
      if (top.length >= 8) break;
    }

    if (!top.length) {
      return {
        facts: [`News search returned no headline for "${fallbackKw.text}".`],
        found: false,
        fields: { result_count: 0, sources: [] },
      };
    }

    const rangeNote = from || to ? ` [filter: ${from || "*"}..${to || "*"}]` : "";
    const facts = top.map((i, n) => `[${n + 1}] ${i.date || "recent"}, ${i.src}: ${i.title}${i.desc ? ` — ${clip(i.desc, 120)}` : ""}`);
    const headlines = top.map((i) => i.title);
    const urls = top.map((i) => i.link).filter(Boolean);
    const fallbackReason = top.slice(0, 4).map((i) => `${i.date ? `[${i.date}] ` : ""}${i.src}: ${i.title}`).join("; ");
    return {
      facts: [`Retrieved news headlines for "${fallbackKw.text}"${rangeNote} (${new Date().toISOString().slice(0, 16)}Z):`, ...facts],
      reason: fallbackReason,
      sources: urls,
      fields: {
        result_count: top.length,
        sources: top.map((i) => `${i.src}: ${i.link}`),
      },
      extra: {
        headlines,
        urls,
        top_headline: headlines[0],
        date_filter: (from || to) ? { from: from || null, to: to || null } : null,
      },
    };
  },
  finish: (out, { reason }) => { if (!out.answer) out.answer = reason; },
});
