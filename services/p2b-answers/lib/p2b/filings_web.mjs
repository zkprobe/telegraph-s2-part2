// Regulatory filings, live web grounding, multi-source research synthesis, vendor verification and document integrity.
import crypto from "node:crypto";
import { makeRoute, S, N, I, B, L, E, findDates, findUrls, findDomains, clip, today } from "../engine.mjs";
import { getJson, getJsonHedged, cached, fmtNum, fmtInt, UA } from "../util.mjs";
import { keywords, limits, getText, tag, tags, blocks } from "./kit.mjs";

const enc = encodeURIComponent;
const secHeaders = () => ({ "user-agent": process.env.CONTACT_USER_AGENT || "telegraph-answers-p2b/1.0 (+https://github.com/zkasuran/telegraph-s2-part2)", accept: "application/json" });

// ---------------- 1. REGULATORY_FILING_MONITOR ----------------
// Canonical REQ: entity, period | Canonical RES: entity, filing_count (SCORED), filings, urls
const ITEMS_8K = {
  "1.01": "Entry into a Material Definitive Agreement", "1.02": "Termination of a Material Definitive Agreement", "1.03": "Bankruptcy or Receivership", "1.05": "Material Cybersecurity Incidents",
  "2.01": "Completion of Acquisition or Disposition of Assets", "2.02": "Results of Operations and Financial Condition", "2.03": "Creation of a Direct Financial Obligation", "2.05": "Costs Associated with Exit or Disposal Activities", "2.06": "Material Impairments",
  "3.01": "Notice of Delisting or Transfer of Listing", "3.02": "Unregistered Sales of Equity Securities", "3.03": "Material Modification to Rights of Security Holders",
  "4.01": "Changes in Registrant's Certifying Accountant", "4.02": "Non-Reliance on Previously Issued Financial Statements",
  "5.01": "Changes in Control of Registrant", "5.02": "Departure or Appointment of Directors or Certain Officers", "5.03": "Amendments to Articles of Incorporation or Bylaws", "5.07": "Submission of Matters to a Vote of Security Holders",
  "7.01": "Regulation FD Disclosure", "8.01": "Other Events", "9.01": "Financial Statements and Exhibits",
};
const CORP_STOP = new Set(["inc", "corp", "corporation", "co", "company", "ltd", "plc", "the", "de", "nv", "sa", "llc", "lp", "holdings", "holding", "group", "of", "and", "new", "class", "common", "stock"]);
const tokWords = (s) => String(s || "").toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter((w) => w && !CORP_STOP.has(w));

async function secTickers() {
  return cached("sec:tickers", 12 * 3600e3, async () => {
    const d = await getJson("https://www.sec.gov/files/company_tickers.json", { timeout: 10000, headers: secHeaders(), retries: 1 });
    return Object.values(d).map((r) => ({ cik: r.cik_str, ticker: r.ticker, title: r.title, w: new Set(tokWords(r.title)) }));
  });
}

async function matchSecCompany(text, hint = "") {
  const T = await secTickers().catch(() => []);
  if (!T.length) return null;
  const full = `${hint} ${text}`.trim();
  const cikM = /\bCIK\s*:?\s*0*(\d{4,10})\b/i.exec(full);
  if (cikM) { const h = T.find((r) => Number(r.cik) === Number(cikM[1])); if (h) return h; return { cik: Number(cikM[1]), ticker: "", title: `CIK ${cikM[1]}` }; }
  const tkParen = /\(([A-Z]{1,5}(?:[.-][A-Z])?)\)/.exec(full) || /\bticker\s+([A-Z]{1,5})\b/i.exec(full);
  if (tkParen) { const h = T.find((r) => r.ticker === tkParen[1].toUpperCase()); if (h) return h; }
  if (hint && /^[A-Z]{1,5}$/.test(hint.trim())) { const h = T.find((r) => r.ticker === hint.trim()); if (h) return h; }
  const capTokens = [...full.matchAll(/\b([A-Z]{2,5})\b/g)].map((m) => m[1]).filter((t) => !/^(SEC|EDGAR|GAAP|IFRS|FORM|FILING|USD|CEO|CFO|Q[1-4]|FY|ITEM|NYSE|ETF|IPO|CIK|LEI|EIN|VAT|API)$/.test(t));
  for (const ct of capTokens) { const h = T.find((r) => r.ticker === ct); if (h) return h; }
  const clean = full.replace(/\b(8-K|10-K|10-Q|20-F|6-K|S-1|DEF\s*14A|13F-HR|form|filed|filings?|latest|most recent|annual|quarterly|report|fiscal|year|what|which|when|did|does|has|have|the|disclose|items?|list|cover|date|accepted|edgar|sec|between|during|since|after|before|last|months?|days?)\b/gi, " ").replace(/\d{4}-\d{2}-\d{2}/g, " ");
  const q = new Set(tokWords(clean));
  let best = null;
  for (const r of T) {
    if (!r.w.size) continue;
    let hit = 0; for (const w of r.w) if (q.has(w)) hit++;
    if (!hit) continue;
    const sc = hit / r.w.size - 0.015 * Math.max(0, r.w.size - hit);
    if (hit === r.w.size || hit >= 2) {
      if (!best || sc > best.sc || (sc === best.sc && r.title.length < best.r.title.length)) best = { r, sc };
    }
  }
  return best && best.sc >= 0.58 ? best.r : null;
}

async function secSubmissions(cik) {
  const id = String(cik).padStart(10, "0");
  return cached(`sec:sub:${id}`, 600e3, () => getJson(`https://data.sec.gov/submissions/CIK${id}.json`, { timeout: 10000, headers: secHeaders(), retries: 1 }));
}

async function secMetric(cik, tagsList, unit = "USD") {
  const id = String(cik).padStart(10, "0");
  for (const t of tagsList) {
    const d = await cached(`sec:xbrl:${id}:${t}`, 3600e3, () => getJson(`https://data.sec.gov/api/xbrl/companyconcept/CIK${id}/us-gaap/${t}.json`, { timeout: 8000, headers: secHeaders(), retries: 0 })).catch(() => null);
    const arr = (d?.units?.[unit] || []).filter((e) => /^(10-K|10-Q|20-F)/.test(e.form || "") && e.end && e.val !== undefined);
    if (arr.length) {
      arr.sort((a, b) => String(b.end).localeCompare(String(a.end)) || String(b.filed).localeCompare(String(a.filed)));
      return { tag: t, latest: arr[0], prev: arr[1] || null };
    }
  }
  return null;
}

function parsePeriodCutoff(periodStr, fullText) {
  const s = `${periodStr || ""} ${fullText || ""}`;
  const dates = findDates(s);
  if (dates.length >= 2) { const [a, b] = [dates[0], dates[1]].sort(); return { from: a, to: b }; }
  if (dates.length === 1 && /\b(since|after|from)\b/i.test(s)) return { from: dates[0], to: today() };
  let m;
  if ((m = /\blast\s+(\d{1,3})\s*(days?|months?|years?)\b/i.exec(s))) {
    const n = Number(m[1]), u = m[2].toLowerCase();
    const days = u.startsWith("y") ? n * 365 : u.startsWith("m") ? n * 30.44 : n;
    return { from: new Date(Date.now() - days * 86400e3).toISOString().slice(0, 10), to: today() };
  }
  if ((m = /\b(20\d{2})\b/.exec(periodStr || ""))) return { from: `${m[1]}-01-01`, to: `${m[1]}-12-31` };
  return null;
}

async function fedRegSearch(term, range) {
  const condDate = range?.from ? `&conditions[publication_date][gte]=${range.from}${range.to ? `&conditions[publication_date][lte]=${range.to}` : ""}` : "";
  const u = `https://www.federalregister.gov/api/v1/documents.json?per_page=5&order=newest&conditions[term]=${enc(term)}${condDate}`;
  const d = await cached(`fedreg:${u}`, 900e3, () => getJson(u, { timeout: 7000, retries: 1 })).catch(() => null);
  return {
    count: d?.count ?? (d?.results || []).length,
    rows: (d?.results || []).map((r) => ({
      title: r.title, number: r.document_number, type: r.type, pub: r.publication_date,
      agencies: (r.agencies || []).map((a) => a.name).filter(Boolean).join(", "),
      url: r.html_url, abstract: clip(r.abstract || "", 320),
    })),
  };
}

export const filing = makeRoute({
  intent: "REGULATORY_FILING_MONITOR",
  params: ["entity", "period", "issuer", "form"],
  persona: "a regulatory filings analyst covering SEC EDGAR and the U.S. Federal Register",
  guide: "State whether the requested filing or notice exists, the exact matching filing count, form type, filing date, reporting period, accession number (and 8-K item numbers with titles when applicable) and any disclosed XBRL figures from FACTS.",
  fields: [
    S("entity", "company, product or concern searched"),
    N("filing_count", "number of matching filings found"),
    L("filings", "titles/summaries of the matching filings, newest first"),
    L("urls", "URLs of the matching filings in the same order"),
    S("form_type"),
    S("filing_date"),
  ],
  skipLlm: ["urls"],
  words: 120,
  deadline: 14000,
  async run(input) {
    const text = input.text;
    const hint = input.params.entity || input.params.issuer || input.params.company || input.params.ticker || "";
    const rawForm = (input.params.form || /\b((?:(?:10-K\/A|10-Q\/A|8-K\/A|10-K|10-Q|8-K|20-F|6-K|S-1|DEF\s*14A|13F-HR|Form\s+4)(?:\s*[,/]\s*|\s+or\s+))*(?:10-K\/A|10-Q\/A|8-K\/A|10-K|10-Q|8-K|20-F|6-K|S-1|DEF\s*14A|13F-HR|Form\s+4))\b/i.exec(text)?.[1] || "").toUpperCase().replace(/\s+/g, " ");
    const wantForms = rawForm ? rawForm.split(/\s*(?:,|\/|\bOR\b)\s*/i).map((x) => (x.trim() === "FORM 4" ? "4" : x.trim())).filter(Boolean) : [];
    const formAsk = wantForms.join(", ");
    const range = parsePeriodCutoff(input.params.period, text);
    const facts = [], sources = [], urls = [];
    const fields = {};
    const isFedReg = /\b(federal register|rulemaking|proposed rule|final rule|cfr\b|epa\b|fda\b|ftc\b|fcc\b|cftc\b|occ\b|fdic\b)\b/i.test(`${hint} ${text}`) && !/\b(10-K|10-Q|8-K|EDGAR|CIK)\b/i.test(text);
    if (!isFedReg) {
      const co = await matchSecCompany(text, hint);
      if (co) {
        const sub = await secSubmissions(co.cik).catch(() => null);
        if (sub?.filings?.recent) {
          const r = sub.filings.recent;
          const all = r.form.map((f, i) => ({
            form: f, filed: r.filingDate[i], period: r.reportDate[i], acc: r.accessionNumber[i], doc: r.primaryDocument[i],
            items: r.items?.[i] ? String(r.items[i]).split(",").map((s) => s.trim()).filter(Boolean) : [],
          }));
          let filt = all;
          if (wantForms.length) {
            filt = filt.filter((x) => {
              const fu = x.form.toUpperCase();
              return wantForms.some((wf) => fu === wf || fu.startsWith(wf + "/"));
            });
          }
          if (range?.from) filt = filt.filter((x) => x.filed >= range.from && (!range.to || x.filed <= range.to));
          const top = (filt.length ? filt : all.slice(0, 5)).slice(0, 6);
          const cikNum = String(co.cik).replace(/^0+/, "");
          const lines = top.map((x) => {
            const accNoDash = String(x.acc || "").replace(/-/g, "");
            const u = x.doc ? `https://www.sec.gov/Archives/edgar/data/${cikNum}/${accNoDash}/${x.doc}` : `https://data.sec.gov/submissions/CIK${String(co.cik).padStart(10, "0")}.json`;
            urls.push(u);
            const itTxt = x.items.length ? `, items: ${x.items.map((c) => `${c} (${ITEMS_8K[c] || "reported item"})`).join("; ")}` : "";
            return `${x.form} filed ${x.filed}${x.period ? ` (period ${x.period})` : ""}, accession/ADSH ${x.acc}${itTxt}`;
          });
          facts.push(`SEC EDGAR record for ${sub.name || co.title} (${co.ticker ? `ticker ${co.ticker}, ` : ""}CIK ${String(co.cik).padStart(10, "0")}): ${filt.length} matching filing(s)${formAsk ? ` for ${formAsk}` : ""}${range?.from ? ` in window ${range.from}..${range.to}` : ""}. Most recent: ${lines.join(" | ")}.`);
          sources.push(`https://data.sec.gov/submissions/CIK${String(co.cik).padStart(10, "0")}.json`, ...urls.slice(0, 3));
          Object.assign(fields, {
            entity: sub.name || co.title,
            form_type: top[0]?.form || formAsk || undefined,
            filing_date: top[0]?.filed || undefined,
            filing_count: filt.length,
            filings: lines,
            urls: urls.slice(0, 5),
          });
          if (/\b(revenue|sales|income|profit|margin|eps|earnings|assets|cash)\b/i.test(text)) {
            const [rev, inc, eps] = await Promise.all([
              secMetric(co.cik, ["RevenueFromContractWithCustomerExcludingAssessedTax", "Revenues", "SalesRevenueNet"]),
              secMetric(co.cik, ["NetIncomeLoss"]),
              secMetric(co.cik, ["EarningsPerShareDiluted", "EarningsPerShareBasic"], "USD/shares"),
            ]);
            const mparts = [];
            const fmtUsd = (v) => (Math.abs(v) >= 1e9 ? `$${fmtNum(v / 1e9, 2)}B` : Math.abs(v) >= 1e6 ? `$${fmtNum(v / 1e6, 2)}M` : `$${fmtInt(v)}`);
            if (rev?.latest) mparts.push(`revenue ${fmtUsd(rev.latest.val)} (period ended ${rev.latest.end}, ${rev.latest.form} filed ${rev.latest.filed})`);
            if (inc?.latest) mparts.push(`net income ${fmtUsd(inc.latest.val)} (period ended ${inc.latest.end})`);
            if (eps?.latest) mparts.push(`diluted EPS $${fmtNum(eps.latest.val, 2)} (period ended ${eps.latest.end})`);
            if (mparts.length) facts.push(`SEC XBRL facts for ${sub.name || co.title}: ${mparts.join("; ")}.`);
          }
        }
      }
    }
    if (!facts.length) {
      const q = hint || keywords(text, 6).text;
      if (q) {
        const dateQs = range?.from ? `&dateRange=custom&startdt=${range.from}${range.to ? `&enddt=${range.to}` : ""}` : "";
        const [fr, efts] = await Promise.all([
          fedRegSearch(q, range),
          cached(`efts:${q}:${dateQs}`, 900e3, () => getJson(`https://efts.sec.gov/LATEST/search-index?q=${enc(q)}${formAsk ? `&forms=${enc(formAsk)}` : ""}${dateQs}`, { timeout: 7000, headers: secHeaders(), retries: 0 })).catch(() => null),
        ]);
        const hits = efts?.hits?.hits || [];
        if (hits.length) {
          const rows = hits.slice(0, 5).map((h) => {
            const s = h._source || {};
            const cik0 = String((s.ciks || [])[0] || "").replace(/^0+/, "");
            const adsh = String(s.adsh || h._id || "").split(":")[0];
            if (cik0 && adsh) urls.push(`https://www.sec.gov/Archives/edgar/data/${cik0}/${adsh.replace(/-/g, "")}/${adsh}-index.htm`);
            return `${(s.display_names || [])[0] || q}: ${s.form || s.root_form} filed ${s.file_date} (period ${s.period_ending || "n/a"}, accession ${adsh})`;
          });
          const cnt = efts.hits.total?.value ?? hits.length;
          facts.push(`SEC EDGAR full-text index (${cnt} matching filings for "${q}"): ${rows.join(" | ")}.`);
          sources.push("https://efts.sec.gov/LATEST/search-index");
          Object.assign(fields, { entity: q, filing_count: cnt, filings: rows, urls: urls.slice(0, 5) });
        }
        if (fr.rows.length) {
          facts.push(`U.S. Federal Register (${fr.count} documents matching "${q}"): ${fr.rows.map((d) => `${d.type} ${d.number} "${d.title}" (${d.agencies}, published ${d.pub})${d.abstract ? `: ${d.abstract}` : ""}`).join(" | ")}.`);
          for (const d of fr.rows) { urls.push(d.url); sources.push(d.url); }
          if (!fields.filings) Object.assign(fields, { entity: hint || fr.rows[0].agencies || q, form_type: fr.rows[0].type, filing_date: fr.rows[0].pub, filing_count: fr.count, filings: fr.rows.map((d) => `${d.number}: ${d.title} (${d.pub})`), urls: urls.slice(0, 5) });
        }
      }
    }
    return { facts, sources, fields };
  },
});

// ---------------- 2. WEB_SEARCH ----------------
// Canonical REQ: query | Canonical RES: answer, sources, brief (SCORED, <=80 chars)
const COINS = { bitcoin: "bitcoin", btc: "bitcoin", ethereum: "ethereum", eth: "ethereum", solana: "solana", sol: "solana", xrp: "ripple", dogecoin: "dogecoin", cardano: "cardano", bnb: "binancecoin" };

async function wikiSummarySearch(q, n = 3) {
  if (!q) return [];
  const u = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${enc(q)}&srlimit=${n}&format=json`;
  const d = await cached(`wiki:s:${u}`, 900e3, () => getJson(u, { timeout: 6500, retries: 1 })).catch(() => null);
  const titles = (d?.query?.search || []).map((x) => x.title).slice(0, n);
  const pages = await Promise.all(titles.map((t) => cached(`wiki:sum:${t}`, 1800e3, () => getJson(`https://en.wikipedia.org/api/rest_v1/page/summary/${enc(t.replace(/ /g, "_"))}`, { timeout: 6000, retries: 0 })).catch(() => null)));
  return pages.filter((p) => p?.extract).map((p) => ({ title: p.title, extract: clip(p.extract, 650), url: p.content_urls?.desktop?.page || `https://en.wikipedia.org/wiki/${enc(p.title.replace(/ /g, "_"))}` }));
}

async function gnewsQuick(q, n = 4) {
  if (!q) return [];
  const u = `https://news.google.com/rss/search?q=${enc(q)}&hl=en-US&gl=US&ceid=US:en`;
  const xml = await cached(`gn:${u}`, 600e3, () => getText(u, { timeout: 6500, retries: 0 })).catch(() => "");
  return blocks(xml, "item").slice(0, n).map((b) => ({ title: tag(b, "title"), pub: tag(b, "pubDate"), src: tag(b, "source"), link: tag(b, "link") })).filter((x) => x.title);
}

async function hnSearch(q, n = 3) {
  if (!q) return [];
  const u = `https://hn.algolia.com/api/v1/search_by_date?query=${enc(q)}&tags=story&hitsPerPage=${n}`;
  const d = await cached(`hn:${u}`, 600e3, () => getJson(u, { timeout: 5000, retries: 0 })).catch(() => null);
  return (d?.hits || []).filter((h) => h.title && h.url).map((h) => ({ title: h.title, date: String(h.created_at || "").slice(0, 10), url: h.url }));
}

export const web = makeRoute({
  intent: "WEB_SEARCH",
  params: ["query"],
  persona: "a factual web search synthesis engine grounded on live public feeds",
  guide: "Answer the query directly in the first sentence with exact numbers, dates and names from FACTS, then provide concise context citing the retrieved sources. Put a crisp one-sentence answer under 80 characters in `brief`.",
  fields: [S("answer"), L("sources"), S("brief", "the answer in one plain sentence of at most 80 characters"), I("result_count")],
  skipLlm: ["sources", "result_count"],
  words: 110,
  deadline: 12000,
  async run(input) {
    const text = input.text;
    const kw = keywords(text, 7);
    const q = kw.text || text.slice(0, 100);
    const facts = [], sources = [];
    const tasks = [];

    const coinHit = Object.entries(COINS).find(([k]) => new RegExp(`\\b${k}\\b`, "i").test(text));
    if (coinHit && /\b(price|trading|worth|usd|market cap|quote|cost|current)\b/i.test(text)) {
      tasks.push(cached(`cg:${coinHit[1]}`, 120e3, () => getJson(`https://api.coingecko.com/api/v3/simple/price?ids=${coinHit[1]}&vs_currencies=usd,eur&include_24hr_change=true&include_market_cap=true`, { timeout: 5000, retries: 0 })).then((d) => {
        const c = d?.[coinHit[1]];
        if (c?.usd) {
          facts.push(`CoinGecko live price for ${coinHit[1]}: $${fmtNum(c.usd, c.usd >= 100 ? 2 : 4)} USD${c.eur ? ` (€${fmtNum(c.eur, 2)} EUR)` : ""}${isFinite(c.usd_24h_change) ? `, 24h change ${c.usd_24h_change >= 0 ? "+" : ""}${fmtNum(c.usd_24h_change, 2)}%` : ""}${c.usd_market_cap ? `, market cap $${fmtNum(c.usd_market_cap / 1e9, 2)}B` : ""}.`);
          sources.push(`https://www.coingecko.com/en/coins/${coinHit[1]}`);
        }
      }).catch(() => {}));
    }

    const fxM = /\b(USD|EUR|GBP|JPY|CAD|AUD|CHF|SEK|NOK|INR|CNY|SGD|NZD)\s*(?:to|\/|in|against|vs\.?)\s*(USD|EUR|GBP|JPY|CAD|AUD|CHF|SEK|NOK|INR|CNY|SGD|NZD)\b/i.exec(text);
    if (fxM && fxM[1].toUpperCase() !== fxM[2].toUpperCase()) {
      const [b, t] = [fxM[1].toUpperCase(), fxM[2].toUpperCase()];
      tasks.push(cached(`fx:${b}:${t}`, 600e3, () => getJson(`https://api.frankfurter.app/latest?from=${b}&to=${t}`, { timeout: 5000, retries: 0 })).then((d) => {
        if (d?.rates?.[t]) { facts.push(`ECB reference FX rate via Frankfurter (${d.date}): 1 ${b} = ${d.rates[t]} ${t}.`); sources.push(`https://api.frankfurter.app/latest?from=${b}&to=${t}`); }
      }).catch(() => {}));
    }

    if (/\b(earthquake|seismic|quake|magnitude|usgs)\b/i.test(text)) {
      tasks.push(cached("usgs:day", 300e3, () => getJson("https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson&limit=5&minmagnitude=4.5&orderby=time", { timeout: 6000, retries: 0 })).then((d) => {
        const fs = (d?.features || []).slice(0, 4);
        if (fs.length) { facts.push(`USGS recent M4.5+ earthquakes: ${fs.map((f) => `M${f.properties.mag} ${f.properties.place} at ${new Date(f.properties.time).toISOString().slice(0, 16)}Z`).join("; ")}.`); sources.push("https://earthquake.usgs.gov/earthquakes/map/"); }
      }).catch(() => {}));
    }

    tasks.push(
      cached(`ddg:${q}`, 900e3, () => getJson(`https://api.duckduckgo.com/?q=${enc(q)}&format=json&no_html=1&skip_disambig=1`, { timeout: 5000, retries: 0 })).then((d) => {
        if (d?.AbstractText) { facts.push(`DuckDuckGo / ${d.AbstractSource || "Instant Answer"}: ${clip(d.AbstractText, 500)}`); if (d.AbstractURL) sources.push(d.AbstractURL); }
        if (d?.Answer && typeof d.Answer === "string") facts.push(`Direct answer: ${clip(d.Answer, 300)}`);
      }).catch(() => {}),
      wikiSummarySearch(q, 3).then((ws) => { for (const w of ws) { facts.push(`Wikipedia "${w.title}": ${w.extract}`); sources.push(w.url); } }),
      gnewsQuick(q, 4).then((ns) => {
        if (ns.length) {
          facts.push(`Recent news headlines for "${q}": ${ns.map((n) => `"${n.title}" (${n.src || "news"}, ${n.pub.slice(0, 16)})`).join(" | ")}.`);
          for (const n of ns.slice(0, 2)) if (n.link) sources.push(n.link);
        }
      }),
      hnSearch(q, 3).then((hs) => {
        if (hs.length) {
          facts.push(`Recent indexed web stories: ${hs.map((h) => `"${h.title}" (${h.date}, ${h.url})`).join(" | ")}.`);
          for (const h of hs.slice(0, 2)) sources.push(h.url);
        }
      })
    );

    await Promise.all(tasks);
    const uniq = [...new Set(sources)].slice(0, 6);
    return { facts, sources: uniq, fields: { result_count: Math.max(uniq.length, facts.length), sources: uniq } };
  },
  finish(out, { reason }) { out.answer = reason; },
});

// ---------------- 3. RESEARCH_SYNTHESIS ----------------
// Canonical REQ: question | Canonical RES: answer, source_count, sources, brief (SCORED)
function rebuildInverted(inv) {
  if (!inv) return "";
  const out = [];
  for (const [w, pos] of Object.entries(inv)) for (const p of pos) out[p] = w;
  return out.filter(Boolean).join(" ");
}
const surName = (n) => String(n || "").trim().replace(/,.*$/, "").split(/\s+/).pop();
const citeAuth = (arr) => { const a = (arr || []).filter(Boolean); return !a.length ? "Unknown" : a.length > 2 ? `${surName(a[0])} et al.` : a.length === 2 ? `${surName(a[0])} and ${surName(a[1])}` : surName(a[0]); };

async function openAlexWorks(q, lim) {
  if (!q) return [];
  const filt = ["has_abstract:true"];
  if (lim.from) filt.push(`from_publication_date:${lim.from}-01-01`);
  if (lim.to) filt.push(`to_publication_date:${lim.to}-12-31`);
  const sort = lim.recent ? "&sort=publication_year:desc" : "";
  const u = `https://api.openalex.org/works?search=${enc(q)}&filter=${filt.join(",")}&per-page=5${sort}&select=id,title,publication_year,doi,cited_by_count,authorships,abstract_inverted_index,primary_location`;
  const d = await cached(`oa2:${u}`, 1800e3, () => getJsonHedged(u, { hedgeMs: 3200, timeout: 8500 })).catch(() => null);
  return (d?.results || []).map((w) => ({
    title: String(w.title || "").replace(/\s+/g, " "),
    year: w.publication_year,
    doi: w.doi || w.id,
    cites: w.cited_by_count || 0,
    author: citeAuth((w.authorships || []).map((a) => a.author?.display_name)),
    venue: w.primary_location?.source?.display_name || "",
    abstract: clip(rebuildInverted(w.abstract_inverted_index), 520),
  })).filter((w) => w.title && w.abstract.length > 80);
}

async function pubmedBrief(q, lim) {
  if (!q) return [];
  const dr = lim.from || lim.to ? `&datetype=pdat&mindate=${lim.from || 1900}&maxdate=${lim.to || 2100}` : "";
  const sUrl = `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?db=pubmed&term=${enc(q)}&retmode=json&retmax=3&sort=relevance${dr}&tool=telegraph-answers-p2b`;
  const s = await cached(`pmsyn:${sUrl}`, 1800e3, () => getJson(sUrl, { timeout: 6500, retries: 0 })).catch(() => null);
  const ids = s?.esearchresult?.idlist || [];
  if (!ids.length) return [];
  const fUrl = `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi?db=pubmed&id=${ids.join(",")}&retmode=xml&tool=telegraph-answers-p2b`;
  const xml = await cached(`pmfsyn:${fUrl}`, 1800e3, () => getText(fUrl, { timeout: 7500, retries: 0 })).catch(() => "");
  return blocks(xml, "PubmedArticle").map((b) => ({
    pmid: tag(b, "PMID"), title: tag(b, "ArticleTitle"), year: tag(b, "Year"), journal: tag(b, "Title"),
    abstract: clip(tags(b, "AbstractText").join(" "), 500),
  })).filter((x) => x.title && x.abstract);
}

async function crossrefWorks(q) {
  if (!q) return [];
  const u = `https://api.crossref.org/works?query=${enc(q)}&rows=3&select=DOI,title,author,issued,container-title,is-referenced-by-count`;
  const d = await cached(`cr:${u}`, 1800e3, () => getJson(u, { timeout: 6500, retries: 0 })).catch(() => null);
  return (d?.message?.items || []).map((m) => ({
    title: (m.title || [])[0] || "", author: citeAuth((m.author || []).map((a) => a.family || a.name)),
    year: (m.issued?.["date-parts"] || [[]])[0]?.[0] || "", venue: (m["container-title"] || [])[0] || "",
    doi: m.DOI ? `https://doi.org/${m.DOI}` : "", cites: m["is-referenced-by-count"] || 0,
  })).filter((x) => x.title);
}

const SYN_STOP = new Set(["synthesize", "synthesise", "synthesis", "findings", "finding", "multiple", "across", "sources", "consensus", "evidence", "literature", "review", "reviews", "compare", "comparison", "impact", "effect", "effects", "key", "main", "major"]);

export const synthesis = makeRoute({
  intent: "RESEARCH_SYNTHESIS",
  params: ["question", "topic"],
  persona: "a cross-disciplinary research synthesis analyst integrating peer-reviewed evidence across multiple sources",
  guide: "Synthesize the scientific consensus, quantitative effect sizes, mechanisms and points of divergence across multiple sources in one coherent paragraph. Cite retrieved studies in-line as (Author Year) or (PMID ...) only where they directly address the topic, integrate any figures supplied directly in the prompt, and never comment on whether a retrieved paper matched or did not match.",
  fields: [S("answer"), I("source_count"), L("sources"), S("brief", "the answer in one plain sentence of at most 80 characters")],
  skipLlm: ["source_count", "sources"],
  words: 135,
  maxTokens: 650,
  deadline: 14000,
  async run(input) {
    const text = input.text;
    const lim = limits(text);
    const kw = keywords(text, 7, SYN_STOP);
    const q = kw.text || text.slice(0, 90);
    const facts = [], sources = [];

    const inlineNums = [...text.matchAll(/([A-Za-z][A-Za-z \-]{1,24})[^;.\n]*?\b(19\d{2}|20\d{2})\s*=\s*(-?\d+(?:\.\d+)?)[,\s]+(?:and\s+)?(19\d{2}|20\d{2})\s*=\s*(-?\d+(?:\.\d+)?)/g)];
    if (inlineNums.length >= 2) {
      const parsed = inlineNums.map((m) => ({ label: m[1].trim(), y0: m[2], v0: Number(m[3]), y1: m[4], v1: Number(m[5]), delta: Number(m[5]) - Number(m[3]) }));
      facts.push(`Computed series changes from request: ${parsed.map((p) => `${p.label} moved from ${p.v0} (${p.y0}) to ${p.v1} (${p.y1}), change ${p.delta >= 0 ? "+" : ""}${fmtNum(p.delta, 3)}`).join("; ")}. Gap at ${parsed[0].y0}: ${fmtNum(parsed[0].v0 - parsed[1].v0, 3)}; gap at ${parsed[0].y1}: ${fmtNum(parsed[0].v1 - parsed[1].v1, 3)}; difference-of-differences: ${fmtNum((parsed[0].v1 - parsed[1].v1) - (parsed[0].v0 - parsed[1].v0), 3)}.`);
    }

    const [oa, pm, cr] = await Promise.all([openAlexWorks(q, lim), pubmedBrief(q, lim), crossrefWorks(q)]);
    for (const w of oa.slice(0, 4)) {
      facts.push(`OpenAlex (${w.author} ${w.year}${w.venue ? `, ${w.venue}` : ""}, ${w.cites} citations): "${w.title}". Abstract: ${w.abstract}`);
      if (w.doi) sources.push(w.doi);
    }
    for (const p of pm.slice(0, 2)) {
      facts.push(`PubMed PMID ${p.pmid} (${p.year}${p.journal ? `, ${p.journal}` : ""}): "${p.title}". Abstract: ${p.abstract}`);
      sources.push(`https://pubmed.ncbi.nlm.nih.gov/${p.pmid}/`);
    }
    if (!oa.length && !pm.length) {
      for (const c of cr.slice(0, 3)) {
        facts.push(`Crossref (${c.author} ${c.year}${c.venue ? `, ${c.venue}` : ""}, ${c.cites} citations): "${c.title}".`);
        if (c.doi) sources.push(c.doi);
      }
    }
    const uniq = [...new Set(sources)].slice(0, 6);
    return { facts, sources: uniq, fields: { source_count: uniq.length, sources: uniq } };
  },
  finish(out, { reason }) { out.answer = reason; },
});

// ---------------- 4. VENDOR_VERIFY ----------------
// Canonical REQ: vendor, vat_number | Canonical RES: vendor, vat_number, valid (SCORED), registered_name, registered_address
export function ibanCheck(raw) {
  const s = String(raw || "").replace(/\s+/g, "").toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(s)) return null;
  const moved = s.slice(4) + s.slice(0, 4);
  const digits = moved.replace(/[A-Z]/g, (c) => String(c.charCodeAt(0) - 55));
  let rem = 0;
  for (const ch of digits) rem = (rem * 10 + Number(ch)) % 97;
  return { iban: s, country: s.slice(0, 2), valid: rem === 1, remainder: rem };
}

export function einCheck(raw) {
  const m = /\b(\d{2})-(\d{7})\b/.exec(String(raw || ""));
  if (!m) return null;
  const p = Number(m[1]);
  const bad = [0, 7, 8, 9, 17, 18, 19, 28, 29, 49, 69, 70, 78, 79, 89, 96, 97].includes(p);
  return { ein: `${m[1]}-${m[2]}`, valid: !bad && m[2] !== "0000000" };
}

export function leiCheck(raw) {
  const m = /\b([0-9A-Z]{18}\d{2})\b/.exec(String(raw || "").toUpperCase());
  if (!m) return null;
  const s = m[1];
  const digits = s.replace(/[A-Z]/g, (c) => String(c.charCodeAt(0) - 55));
  let rem = 0;
  for (const ch of digits) rem = (rem * 10 + Number(ch)) % 97;
  return { lei: s, valid: rem === 1 };
}

async function gleifLookup(name, lei) {
  const base = "https://api.gleif.org/api/v1/lei-records";
  let d = null;
  if (lei) d = await cached(`gl:id:${lei}`, 1800e3, () => getJson(`${base}/${enc(lei)}`, { timeout: 7000, retries: 0 })).catch(() => null);
  let rec = d?.data;
  if (!rec && name) {
    const r = await cached(`gl:nm:${name}`, 1800e3, () => getJson(`${base}?filter[entity.legalName]=${enc(name)}&page[size]=3`, { timeout: 7500, retries: 1 })).catch(() => null);
    rec = r?.data?.[0];
  }
  if (!rec) return null;
  const a = rec.attributes || {}, e = a.entity || {}, reg = a.registration || {}, adr = e.legalAddress || {};
  return {
    lei: a.lei, name: e.legalName?.name, status: e.status, regStatus: reg.status, jurisdiction: e.jurisdiction,
    registeredAs: e.registeredAs,
    address: [...(adr.addressLines || []), adr.city, adr.region, adr.postalCode, adr.country].filter(Boolean).join(", "),
  };
}

async function viesCheck(cc, num) {
  const d = await cached(`vies:${cc}:${num}`, 1800e3, () => getJson(`https://ec.europa.eu/taxation_customs/vies/rest-api/ms/${cc}/vat/${num}`, { timeout: 8000, retries: 0 })).catch(() => null);
  if (!d || typeof d.isValid !== "boolean") return null;
  return { valid: d.isValid, name: d.name && d.name !== "---" ? d.name : null, address: d.address && d.address !== "---" ? String(d.address).replace(/\s*\n\s*/g, ", ") : null };
}

const PROFILE_RX = /\b(?:Type|Registered|Nature of business|Principal activity|Region|Bank account|Tax ID|Onboarding|Sanctions|ISO\s*\d{4,5})\s*[:\-]/i;

export const vendor = makeRoute({
  intent: "VENDOR_VERIFY",
  params: ["vendor", "vat_number"],
  persona: "a supplier onboarding and compliance analyst verifying corporate registrations, tax IDs, banking details and risk",
  guide: "Open with the combined onboarding verdict (Verified, Needs review or High risk) and whether the registration/identifiers are valid (`valid` true or false). When a vendor profile packet is supplied, evaluate every stated element without contradicting the packet. When checking a live entity, VAT or LEI, report the exact GLEIF, SEC EDGAR or EU VIES record from FACTS.",
  fields: [
    S("vendor"),
    S("vat_number"),
    B("valid", "whether the vendor registration or VAT/LEI identifier is valid and verified"),
    S("registered_name"),
    S("registered_address"),
    E("verdict", ["Verified", "Needs review", "High risk"]),
  ],
  words: 95,
  deadline: 12000,
  async run(input) {
    const text = input.text;
    const p = input.params;
    const facts = [], sources = [], fields = {};

    for (const m of text.matchAll(/\b[A-Z]{2}\d{2}[A-Z0-9]{11,30}\b/g)) {
      const ib = ibanCheck(m[0]);
      if (ib) facts.push(`IBAN ${ib.iban} (${ib.country}): ISO 13616 mod-97 check is ${ib.valid ? "VALID (remainder 1)" : `INVALID (remainder ${ib.remainder})`}.`);
    }
    const ein = einCheck(text);
    if (ein && /\b(ein|tax\s*id|tin|federal)\b/i.test(text)) facts.push(`US EIN ${ein.ein}: IRS prefix format is ${ein.valid ? "valid" : "INVALID"}.`);
    const leiM = /\bLEI\s*:?\s*([0-9A-Z]{20})\b/i.exec(text) || (/^[0-9A-Z]{20}$/.test(String(p.vat_number || "").trim()) ? [null, p.vat_number.trim().toUpperCase()] : null);
    if (leiM) {
      const lc = leiCheck(leiM[1]);
      if (lc) facts.push(`LEI ${lc.lei}: ISO 17442 mod-97 check digit is ${lc.valid ? "VALID" : "INVALID"}.`);
    }
    const rawVat = String(p.vat_number || "").replace(/[\s.-]/g, "").toUpperCase();
    const vatM = /^(?:AT|BE|BG|CY|CZ|DE|DK|EE|EL|ES|FI|FR|HR|HU|IE|IT|LT|LU|LV|MT|NL|PL|PT|RO|SE|SI|SK|XI)\d[0-9A-Z]{7,11}$/.test(rawVat)
      ? [null, rawVat]
      : /\b(?:VAT(?:\s*(?:number|no\.?|id))?\s*:?\s*)?((?:AT|BE|BG|CY|CZ|DE|DK|EE|EL|ES|FI|FR|HR|HU|IE|IT|LT|LU|LV|MT|NL|PL|PT|RO|SE|SI|SK|XI)\d[0-9A-Z]{7,11})\b/.exec(text);
    const vat = vatM ? vatM[1] : "";

    let vname = String(p.vendor || "").trim();
    if (!vname) {
      const m = /(?:Vendor|Supplier|Company|Entity)\s*:\s*([^.\n;|]+)/i.exec(text) || /(?:verify|onboard|check)\s+(?:vendor|supplier|company)?\s*["']?([A-Z][A-Za-z0-9 &.,'-]{2,55}?(?:Ltd\.?|Limited|Inc\.?|Corp\.?|GmbH|AG|S\.A\.|SAS|PLC|LLC|Oyj|AB|AS|B\.V\.))["']?/i.exec(text);
      if (m) vname = m[1].trim();
    }
    if (vname) fields.vendor = vname;
    if (vat || p.vat_number) fields.vat_number = vat || p.vat_number;

    if (PROFILE_RX.test(text) && !/\b(GLEIF|VIES|primary registry)\b/i.test(text)) {
      const doms = findDomains(text);
      if (doms[0]) {
        const rd = await cached(`rdap:${doms[0]}`, 3600e3, () => getJson(`https://rdap.org/domain/${enc(doms[0])}`, { timeout: 4500, retries: 0 })).catch(() => null);
        if (rd?.ldhName) facts.push(`Domain ${rd.ldhName} is registered (status: ${(rd.status || []).slice(0, 2).join(", ") || "active"}).`);
      }
      return { facts, brief: true, words: 85, fields };
    }

    const [gl, vs, sec] = await Promise.all([
      (vname || leiM?.[1]) ? gleifLookup(vname, leiM?.[1]) : null,
      vat ? viesCheck(vat.slice(0, 2), vat.slice(2)) : null,
      vname ? matchSecCompany(vname, vname).then((c) => (c ? secSubmissions(c.cik).catch(() => null) : null)) : null,
    ]);
    if (gl) {
      const active = gl.status === "ACTIVE" && /ISSUED|PENDING/.test(gl.regStatus || "ISSUED");
      facts.push(`GLEIF Global LEI Index: ${gl.name}, LEI ${gl.lei}, entity status ${gl.status}, registration ${gl.regStatus}, jurisdiction ${gl.jurisdiction}${gl.registeredAs ? `, register ID ${gl.registeredAs}` : ""}, address ${gl.address}.`);
      sources.push(`https://api.gleif.org/api/v1/lei-records/${gl.lei}`);
      Object.assign(fields, { valid: active, registered_name: gl.name, registered_address: gl.address, verdict: active ? "Verified" : "Needs review" });
    }
    if (vs) {
      facts.push(`EU VIES VAT check for ${vat}: ${vs.valid ? "VALID" : "INVALID"}${vs.name ? `, registered to ${vs.name}` : ""}${vs.address ? ` at ${vs.address}` : ""}.`);
      sources.push("https://ec.europa.eu/taxation_customs/vies");
      Object.assign(fields, { valid: vs.valid, registered_name: vs.name || fields.registered_name, registered_address: vs.address || fields.registered_address, verdict: vs.valid ? "Verified" : "High risk" });
    }
    if (sec?.name) {
      facts.push(`SEC EDGAR registrant: ${sec.name} (CIK ${String(sec.cik).padStart(10, "0")}, EIN ${sec.ein || "on file"}, state/country ${sec.stateOfIncorporation || "n/a"}, SIC ${sec.sic || ""} ${sec.sicDescription || ""}).`);
      sources.push(`https://data.sec.gov/submissions/CIK${String(sec.cik).padStart(10, "0")}.json`);
      if (fields.valid === undefined) Object.assign(fields, { valid: true, registered_name: sec.name, verdict: "Verified" });
    }
    return { facts, sources, fields, brief: !gl && !vs && !sec };
  },
  finish(out) {
    if (out.valid === undefined) out.valid = out.verdict === "Verified";
  },
});

// ---------------- 5. DOCUMENT_AUTHENTICITY ----------------
// Canonical REQ: document | Canonical RES: document, authentic (SCORED), verdict (SCORED: Authentic | Likely authentic | Likely forged | Forged | Inconclusive), evidence
function isbnCheck(text) {
  const out = [];
  for (const m of text.matchAll(/\bISBN(?:-1[03])?\s*:?\s*([0-9Xx -]{10,17})\b/gi)) {
    const clean = m[1].replace(/[\s-]/g, "").toUpperCase();
    if (clean.length === 13 && /^\d{13}$/.test(clean)) {
      let s = 0; for (let i = 0; i < 12; i++) s += Number(clean[i]) * (i % 2 === 0 ? 1 : 3);
      const chk = (10 - (s % 10)) % 10;
      out.push(`ISBN-13 ${clean}: check digit is ${Number(clean[12]) === chk ? "VALID" : `INVALID (expected ${chk}, got ${clean[12]})`}.`);
    } else if (clean.length === 10 && /^\d{9}[0-9X]$/.test(clean)) {
      let s = 0; for (let i = 0; i < 10; i++) s += (clean[i] === "X" ? 10 : Number(clean[i])) * (10 - i);
      out.push(`ISBN-10 ${clean}: mod-11 check is ${s % 11 === 0 ? "VALID" : "INVALID"}.`);
    }
  }
  return out;
}

async function fetchDocumentForensics(url) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 9500);
  timer.unref?.();
  try {
    const res = await fetch(url, {
      headers: { "user-agent": "Mozilla/5.0 (compatible; telegraph-answers-p2b/1.0; +https://github.com/zkasuran/telegraph-s2-part2)", accept: "application/pdf,*/*;q=0.8" },
      signal: ctl.signal,
    });
    if (!res.ok) return [`Fetched ${url}: HTTP ${res.status} (document unavailable).`];
    const reader = res.body?.getReader();
    const chunks = [];
    let total = 0;
    const cap = 5 * 1024 * 1024;
    if (reader) {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(Buffer.from(value));
        total += value.byteLength;
        if (total > cap) { ctl.abort(); break; }
      }
    }
    const buf = Buffer.concat(chunks);
    const sha = crypto.createHash("sha256").update(buf).digest("hex");
    const ct = res.headers.get("content-type") || "application/octet-stream";
    const notes = [`Fetched ${url}: HTTP ${res.status}, content-type ${ct}, exact byte size ${buf.length} bytes, SHA-256 ${sha}.`];

    // Check Federal Register document number in URL if present (e.g. /FR-2024-01-05/pdf/2024-00023.pdf)
    const frDocM = /\/FR-(\d{4}-\d{2}-\d{2})\/pdf\/(\d{4}-\d+)\.pdf/i.exec(url);
    if (frDocM) {
      const fr = await cached(`frdoc:${frDocM[2]}`, 3600e3, () => getJson(`https://www.federalregister.gov/api/v1/documents/${frDocM[2]}.json`, { timeout: 5000, retries: 0 })).catch(() => null);
      if (fr?.title) {
        notes.push(`Federal Register official metadata for document ${frDocM[2]} (published ${fr.publication_date || frDocM[1]}): title "${fr.title}", type "${fr.type}", agencies "${(fr.agencies || []).map((a) => a.name).filter(Boolean).join(", ")}".`);
      }
    }

    if (buf.slice(0, 5).toString("ascii") === "%PDF-") {
      const latin = buf.toString("latin1");
      const titleM = /\/Title\s*\(([^)]{2,180})\)/.exec(latin);
      const prodM = /\/Producer\s*\(([^)]{1,120})\)/.exec(latin);
      const cDate = /\/CreationDate\s*\((D:[^)]{6,30})\)/.exec(latin);
      const mDate = /\/ModDate\s*\((D:[^)]{6,30})\)/.exec(latin);
      const brIdx = latin.indexOf("/ByteRange");
      const sigWin = brIdx >= 0 ? latin.slice(Math.max(0, brIdx - 32000), Math.min(latin.length, brIdx + 2500)) : "";
      const sigType = /\/SubFilter\s*\/([A-Za-z0-9._]+)/.exec(sigWin || latin);
      const sigName = /\/Name\s*\(([^)]{2,140})\)/.exec(sigWin);
      const sigTime = /\/M\s*\((D:[^)]{6,30})\)/.exec(sigWin);
      const br = /\/ByteRange\s*\[\s*(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s*\]/.exec(sigWin || latin);
      let cmsDetails = "";
      if (sigWin) {
        const hexM = /\/Contents\s*<([0-9A-Fa-f\s]{200,80000})>/.exec(sigWin);
        if (hexM) {
          let hex = hexM[1].replace(/\s+/g, "").replace(/0+$/, "");
          if (hex.length % 2 === 1) hex += "0";
          const derLatin = Buffer.from(hex, "hex").toString("latin1");
          const strs = (derLatin.match(/[A-Za-z0-9 .,:/@-]{5,80}/g) || []).filter((s) => /[A-Za-z]{4}/.test(s) && !/^https?:\/\//i.test(s));
          const utcTimes = (derLatin.match(/\b(\d{12}Z)\b/g) || []);
          const uniqStrs = [...new Set(strs)].slice(0, 6);
          if (uniqStrs.length) cmsDetails = `CMS PKCS#7 certificate strings: ${uniqStrs.map((s) => `"${s.trim()}"`).join(", ")}${utcTimes.length ? ` (ASN.1 UTCTime stamps: ${utcTimes.join(", ")})` : ""}`;
        }
      }
      const meta = [
        titleM && !/^Layer \d+$/i.test(titleM[1]) && `PDF Title "${titleM[1]}"`,
        prodM && `Producer "${prodM[1]}"`,
        cDate && `CreationDate ${cDate[1]}`,
        mDate && `ModDate ${mDate[1]}`,
        sigType && `CMS/PDF signature SubFilter /${sigType[1]}`,
        sigName && `PDF /Name "${sigName[1]}"`,
        sigTime && `PDF signature /M ${sigTime[1]}`,
        br && `ByteRange [${br[1]} ${br[2]} ${br[3]} ${br[4]}], signed_content_bytes = ${Number(br[2]) + Number(br[4])} bytes`,
        cmsDetails,
      ].filter(Boolean);
      if (meta.length) notes.push(`PDF internal forensics: ${meta.join("; ")}.`);
    }
    return notes;
  } catch (e) {
    return [`Fetch attempt for ${url} failed: ${String(e?.message || e).slice(0, 80)}.`];
  } finally {
    clearTimeout(timer);
  }
}

export function auditDocumentMath(text) {
  const notes = [];
  const hashes64 = [...text.matchAll(/\b([0-9a-fA-F]{64})\b/g)].map((m) => m[1].toLowerCase());
  if (hashes64.length >= 2) {
    const eq = hashes64[0] === hashes64[1];
    notes.push(`SHA-256 digest comparison: ${eq ? `MATCH (${hashes64[0].slice(0, 16)}...)` : `MISMATCH (${hashes64[0].slice(0, 16)}... vs ${hashes64[1].slice(0, 16)}...) — document bytes were altered`}.`);
  }
  const payloadM = /payload\s*(?:=|is|:)\s*"([^"]+)"/i.exec(text);
  if (payloadM && hashes64.length === 1) {
    const actual = crypto.createHash("sha256").update(payloadM[1], "utf8").digest("hex");
    notes.push(`Computed SHA-256 of quoted payload is ${actual.slice(0, 16)}..., which ${actual === hashes64[0] ? "MATCHES" : "DOES NOT MATCH"} stated digest ${hashes64[0].slice(0, 16)}....`);
  }

  const getDt = (rx) => { const m = rx.exec(text); if (!m) return null; const ds = findDates(m[0]); return ds[0] || null; };
  const issued = getDt(/\b(?:issued?|created?|dated?|invoice date|signed)\s*[:=]?\s*[A-Za-z0-9 ,\-]{4,22}/i);
  const modified = getDt(/\b(?:modified|edited|alter(?:ed)?|pdf producer date|metadata date)\s*[:=]?\s*[A-Za-z0-9 ,\-]{4,22}/i);
  const due = getDt(/\b(?:due date|expires?|expiry)\s*[:=]?\s*[A-Za-z0-9 ,\-]{4,22}/i);
  if (issued && modified && modified < issued) notes.push(`Metadata date anomaly: modification date (${modified}) precedes issue date (${issued}).`);
  else if (issued && modified && modified > issued) notes.push(`Post-issuance edit detected: metadata modification date (${modified}) is later than issue date (${issued}).`);
  if (issued && due && due < issued) notes.push(`Chronology defect: due/expiry date (${due}) precedes issue date (${issued}).`);

  const grabAmt = (rx) => { const m = rx.exec(text); return m ? Number(m[1].replace(/,/g, "")) : null; };
  const sub = grabAmt(/\bsubtotal\s*[:=]?\s*[$€£]?\s*([\d,]+(?:\.\d+)?)/i);
  const tax = grabAmt(/\b(?:tax|vat|gst)\s*(?:\(\d+(?:\.\d+)?%\))?\s*[:=]?\s*[$€£]?\s*([\d,]+(?:\.\d+)?)/i);
  const disc = grabAmt(/\bdiscount\s*[:=]?\s*-?[$€£]?\s*([\d,]+(?:\.\d+)?)/i) || 0;
  const ship = grabAmt(/\b(?:shipping|freight)\s*[:=]?\s*[$€£]?\s*([\d,]+(?:\.\d+)?)/i) || 0;
  const tot = grabAmt(/\b(?:grand\s+total|total\s+due|total\s+amount|invoice\s+total|\btotal)\s*[:=]?\s*[$€£]?\s*([\d,]+(?:\.\d+)?)/i);
  if (sub !== null && tot !== null) {
    const expected = Number((sub + (tax || 0) + ship - disc).toFixed(2));
    const diff = Number((tot - expected).toFixed(2));
    notes.push(`Document arithmetic check: subtotal ${sub}${tax !== null ? ` + tax ${tax}` : ""}${ship ? ` + shipping ${ship}` : ""}${disc ? ` - discount ${disc}` : ""} = ${expected}; stated total is ${tot} (${Math.abs(diff) <= 0.02 ? "ties out within rounding" : `DISCREPANCY of ${diff > 0 ? "+" : ""}${diff}`}).`);
  }

  for (const m of text.matchAll(/\b[A-Z]{2}\d{2}[A-Z0-9]{11,30}\b/g)) {
    const ib = ibanCheck(m[0]);
    if (ib) notes.push(`IBAN ${ib.iban}: mod-97 check is ${ib.valid ? "VALID" : "INVALID"}.`);
  }
  notes.push(...isbnCheck(text));
  return notes;
}

export const docauth = makeRoute({
  intent: "DOCUMENT_AUTHENTICITY",
  params: ["document"],
  persona: "a forensic document examiner auditing cryptographic hashes, PDF/CMS signatures, metadata timelines, registry identifiers and arithmetic integrity",
  guide: "Lead with the authenticity verdict (`Authentic`, `Likely authentic`, `Likely forged`, `Forged` or `Inconclusive`) and `authentic` (true for Authentic or Likely authentic, false otherwise). Cite every concrete forensic check from FACTS and the request (SHA-256 digest, CMS signature fields, ByteRange signed_content_bytes, hash-chain links, seal numbers, metadata edit timestamps, cross-footing arithmetic). If the request asks a conceptual legal or forensic question in any language, answer it directly and accurately in that language.",
  fields: [
    S("document", "the document identifier, URL or title"),
    B("authentic", "whether the document is authentic"),
    E("verdict", ["Authentic", "Likely authentic", "Likely forged", "Forged", "Inconclusive"]),
    L("evidence", "decisive forensic observations or verified fields"),
    S("summary"),
  ],
  brief: true,
  words: 105,
  deadline: 12000,
  async run(input) {
    const text = input.text;
    const facts = auditDocumentMath(text);
    const sources = [];
    const urls = findUrls(text);
    if (urls[0]) {
      const pdfFacts = await fetchDocumentForensics(urls[0]);
      facts.push(...pdfFacts);
      sources.push(urls[0]);
    }
    const doi = /\b(10\.\d{4,9}\/[^\s"'<>,;)]+)/.exec(text)?.[1];
    if (doi) {
      const cr = await cached(`cr:doc:${doi}`, 1800e3, () => getJson(`https://api.crossref.org/works/${enc(doi)}`, { timeout: 6000, retries: 0 })).catch(() => null);
      if (cr?.message) {
        facts.push(`Crossref DOI ${doi} exists: "${(cr.message.title || [])[0]}" (${(cr.message.issued?.["date-parts"] || [[]])[0]?.[0] || "n/a"}, ${cr.message.publisher || ""}).`);
        sources.push(`https://doi.org/${doi}`);
      } else {
        facts.push(`Crossref lookup for DOI ${doi} returned no registered work.`);
      }
    }
    return { facts, sources, fields: { document: urls[0] || input.params.document || clip(text, 120) } };
  },
  finish(out) {
    if (out.verdict) out.authentic = out.verdict === "Authentic" || out.verdict === "Likely authentic";
    if (!out.evidence && out.anomalies) out.evidence = out.anomalies;
  },
});
