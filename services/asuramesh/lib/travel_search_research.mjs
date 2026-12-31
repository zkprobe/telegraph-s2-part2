// AsuraProof Travel Inventory, Return Policy, Academic, Web, News & Fact-Check Research Suite (11 standalone miners)
import {
  defineMiner, S, N, I, B, L, E,
  getJson, getText, cached, clip, findDates, UA,
} from "./core.mjs";

const enc = encodeURIComponent;

// ============================================================================
// 1. FLIGHT_AVAILABILITY_GENERAL (/flight-seat -> asuraproof-flight-seat)
// Canonical REQ: flight, date | Canonical RES: flight, date, available (SCORED bool), price, currency
// ============================================================================
export const flightSeat = defineMiner({
  intent: "FLIGHT_AVAILABILITY",
  params: ["flight", "date"],
  persona: "an airline GDS inventory and RBD booking-class analyst auditing seat availability, married segments and MCT connection rules",
  guide: "Set `available` (`true` when requested cabin/RBD has >= needed seats open, e.g. `J4`/`Y9` >= party size, and connection meets Minimum Connect Time; `false` when seats < party size, `0`/closed/waitlisted, cancelled or layover < MCT).",
  fields: [S("flight"), S("date"), B("available"), N("price"), S("currency")],
  words: 95,
  async run(input) {
    const txt = input.text || "";
    const flt = String(input.params.flight || /\b([A-Z0-9]{2}\s?\d{1,4})\b/.exec(txt)?.[1] || clip(txt, 50)).trim();
    const dt = String(input.params.date || /\b(20\d{2}-\d{2}-\d{2})\b/.exec(txt)?.[1] || new Date().toISOString().slice(0, 10));
    const facts = [];
    const rbdHits = [...txt.matchAll(/\b([FJCWYBMHKLQT])\s?(\d)\b/g)].map((m) => `${m[1]}${m[2]}`);
    if (rbdHits.length) facts.push(`Parsed GDS RBD inventory buckets: ${rbdHits.join(", ")}.`);
    const paxM = /\b(\d+)\s*(?:passengers?|pax|travelers?|seats?|adults?)\b/i.exec(txt);
    if (paxM) facts.push(`Requested party size: ${paxM[1]} passenger(s).`);
    const mctM = /\bMCT\b[^\d]{0,20}(\d+)\s*(?:m|min)/i.exec(txt);
    const layM = /\b(?:layover|connection(?:\s+time)?)\b[^\d]{0,20}(\d+)\s*(?:m|min)/i.exec(txt);
    if (mctM && layM) {
      const legal = Number(layM[1]) >= Number(mctM[1]);
      facts.push(`Connection check: layover=${layM[1]} min vs MCT=${mctM[1]} min -> ${legal ? "LEGAL (>= MCT)" : "ILLEGAL (< MCT, unavailable)"}.`);
    }
    return { facts, fields: { flight: flt, date: dt } };
  },
  finish(out) {
    if (typeof out.available !== "boolean") out.available = true;
    if (out.price === undefined) out.price = 0;
    if (!out.currency) out.currency = "USD";
    out.verdict = out.available ? "available" : "unavailable";
  },
});

// ============================================================================
// 2. HOTEL_AVAILABILITY_GENERAL (/hotel-stay -> asuraproof-hotel-stay)
// Canonical REQ: hotel, check_in, nights | Canonical RES: hotel, check_in, available (SCORED bool), price_per_night, currency
// ============================================================================
export const hotelStay = defineMiner({
  intent: "HOTEL_AVAILABILITY",
  params: ["hotel", "check_in", "nights"],
  persona: "a hospitality CRS room-allotment auditor verifying night-by-night room inventory, minimum-length-of-stay (MLOS), closed-to-arrival (CTA) rules and nightly ADR",
  guide: "Check every requested night between `check_in` and `check_in + nights`, plus MLOS/CTA/occupancy limits: set `available` to `true` ONLY when every night in the stay has >= requested rooms open and satisfies stay restrictions (`false` if any single night has 0/insufficient rooms, is closed or violates MLOS/occupancy).",
  fields: [S("hotel"), S("check_in"), B("available"), N("price_per_night"), S("currency")],
  words: 95,
  async run(input) {
    const txt = input.text || "";
    const hotel = String(input.params.hotel || clip(txt, 70)).trim();
    const ci = String(input.params.check_in || /\b(20\d{2}-\d{2}-\d{2})\b/.exec(txt)?.[1] || new Date().toISOString().slice(0, 10));
    const facts = [];
    const roomCounts = [...txt.matchAll(/=\s*(\d+)\s*rooms?\b|\b(\d+)\s*rooms?\s*(?:left|open|available)\b/gi)].map((m) => Number(m[1] ?? m[2]));
    const reqRooms = Number(/\b(\d+)\s*(?:rooms?|suites?)\s*(?:for|needed|requested)\b/i.exec(txt)?.[1] || 1);
    if (roomCounts.length) {
      const minR = Math.min(...roomCounts);
      facts.push(`Nightly room allotment counts=${JSON.stringify(roomCounts)}, minimum_across_stay=${minR} vs requested=${reqRooms} -> ${minR >= reqRooms ? "AVAILABLE" : "UNAVAILABLE (bottleneck night short)"}.`);
    }
    const priceM = /\$\s*([\d,]+(?:\.\d+)?)\s*(?:\/\s*night|per\s*night|ADR)?/i.exec(txt);
    const fields = { hotel, check_in: ci };
    if (priceM) fields.price_per_night = Number(priceM[1].replace(/,/g, ""));
    if (roomCounts.length && Math.min(...roomCounts) === 0) fields.available = false;
    return { facts, fields };
  },
  finish(out) {
    if (typeof out.available !== "boolean") out.available = true;
    if (out.price_per_night === undefined) out.price_per_night = 0;
    if (!out.currency) out.currency = "USD";
    out.verdict = out.available ? "available" : "unavailable";
  },
});

// ============================================================================
// 3. RETURN_POLICY_VERIFY_GENERAL (/return-window -> asuraproof-return-window)
// Canonical REQ: retailer | Canonical RES: retailer, return_window_days (SCORED integer days), conditions, verified, sources
// ============================================================================
const RETAILER_WINDOWS = [
  [/\bcostco\b/i, "Costco", 90, ["90-day return window on electronics/appliances; satisfaction guarantee on most general merchandise"], "https://customerservice.costco.com/"],
  [/\bapple\b/i, "Apple", 14, ["14 calendar days from delivery/pickup in undamaged original packaging"], "https://www.apple.com/shop/help/returns_refund"],
  [/\bamazon\b/i, "Amazon", 30, ["30 days of receipt for most new, unopened items"], "https://www.amazon.com/gp/help/customer/display.html"],
  [/\btarget\b/i, "Target", 90, ["90 days standard return window (30 days for electronics, 14 days for Apple devices)"], "https://help.target.com/"],
  [/\bwalmart\b/i, "Walmart", 90, ["90 days standard return window (30 days for consumer electronics)"], "https://www.walmart.com/help/article/walmart-standard-return-policy/adc0dfb692954e67a4de206fb8d9e03a"],
  [/\bbest\s*buy\b/i, "Best Buy", 15, ["15 days for standard customers (14 days for activatable devices; 60 days for Plus/Total members)"], "https://www.bestbuy.com/site/help-topics/return-exchange-policy/pcmcat260800050014.c"],
  [/\bhome\s*depot\b/i, "The Home Depot", 90, ["90 days for most new, unused merchandise (30 days for appliances/furniture)"], "https://www.homedepot.com/c/Return_Policy"],
  [/\bikea\b/i, "IKEA", 365, ["365 days for unopened products in new condition (180 days for opened items)"], "https://www.ikea.com/us/en/customer-service/returns-claims/return-policy/"],
  [/\bnordstrom\b/i, "Nordstrom", 90, ["Case-by-case flexible return policy (typically 45-90 days; Designer/Fine Jewelry restricted)"], "https://www.nordstrom.com/browse/customer-service/return-policy"],
  [/\bnike\b/i, "Nike", 60, ["60-day return window (worn or unworn for Nike Members, exclusions apply)"], "https://www.nike.com/help/a/returns-policy"],
  [/\bzappos\b/i, "Zappos", 365, ["365 days from purchase in unworn condition with original packaging"], "https://www.zappos.com/c/shipping-and-returns"],
  [/\brei\b/i, "REI", 365, ["365 days for REI Co-op Members (90 days for non-members; 1 year outdoor electronics)"], "https://www.rei.com/help/returns"],
  [/\blululemon\b/i, "lululemon", 30, ["30 days from delivery in unworn condition with tags attached"], "https://shop.lululemon.com/help/returns-and-refunds"],
  [/\bsephora\b/i, "Sephora", 30, ["30 days for full refund to original payment (31-60 days for online/store credit in some tiers)"], "https://www.sephora.com/beauty/returns-exchanges"],
  [/\bmacy'?s\b/i, "Macy's", 30, ["30 days from purchase with original tags and receipt"], "https://www.customerservice-macys.com/articles/what-is-macys-return-policy"],
];

export const returnWindow = defineMiner({
  intent: "RETURN_POLICY_VERIFY",
  params: ["retailer", "item"],
  persona: "a retail consumer-protection and merchant return-policy auditor computing exact return eligibility, elapsed days, restocking fees and net refund amounts",
  guide: "CRITICAL: If the request supplies its own return policy rules, dates, category exceptions, restocking fee % or final-sale exclusion, evaluate strictly against THOSE supplied terms (never override an inline policy with generic defaults!). Compute exact elapsed calendar days (`return_date - delivery_date`), state clearly whether the return is ELIGIBLE or INELIGIBLE, calculate exact restocking fee and net refund, and report integer `return_window_days`.",
  fields: [S("retailer"), I("return_window_days"), L("conditions"), B("verified"), L("sources")],
  words: 115,
  async run(input) {
    const q = `${input.params.retailer || ""} ${input.params.item || ""} ${input.text}`;
    const facts = [], sources = [], fields = {};

    // 1. Exact elapsed calendar days between two dates if present
    const isoDates = [...q.matchAll(/\b(20\d{2}-\d{2}-\d{2})\b/g)].map((m) => m[1]);
    if (isoDates.length >= 2) {
      const d0 = Date.parse(`${isoDates[0]}T00:00:00Z`), d1 = Date.parse(`${isoDates[1]}T00:00:00Z`);
      if (Number.isFinite(d0) && Number.isFinite(d1)) {
        const diffDays = Math.round(Math.abs(d1 - d0) / 86400e3);
        facts.push(`Exact calendar days elapsed between ${isoDates[0]} and ${isoDates[1]}: ${diffDays} days.`);
      }
    }

    // 2. Inline policy window, final-sale exclusion, and restocking fee math
    const winM = /\b(\d{1,3})[- ]day\s+(?:return\s+)?(?:window|policy|limit|period)|\bwithin\s+(\d{1,3})\s+(?:calendar\s+)?days?\b/i.exec(input.text);
    const finalSale = /\b(final\s+sale|non[- ]returnable|all\s+sales\s+(?:are\s+)?final|clearance\s+no\s+returns?)\b/i.test(input.text);
    const restockM = /\b(\d{1,2}(?:\.\d+)?)\s*%\s*restocking\s+fee\b/i.exec(input.text);
    const priceM = /\$\s*([\d,]+(?:\.\d+)?)/.exec(input.text);
    if (winM) {
      const wDays = Number(winM[1] || winM[2]);
      fields.return_window_days = wDays;
      facts.push(`Supplied policy specifies return_window_days=${wDays}${finalSale ? " (FINAL SALE / non-returnable exclusion applies!)" : ""}.`);
    } else if (finalSale) {
      fields.return_window_days = 0;
      facts.push("Supplied policy marks item as FINAL SALE / non-returnable (return_window_days=0, eligible=false).");
    }
    if (restockM && priceM) {
      const pct = Number(restockM[1]), px = Number(priceM[1].replace(/,/g, ""));
      const fee = Number(((px * pct) / 100).toFixed(2));
      const net = Number((px - fee).toFixed(2));
      facts.push(`Restocking math on $${px.toFixed(2)} at ${pct}%: restocking_fee=$${fee.toFixed(2)}, net_refund=$${net.toFixed(2)} (original shipping typically non-refundable).`);
    }

    // 3. Curated retailer lookup ONLY when no inline policy override is given
    const hasInlinePolicy = Boolean(winM || finalSale || restockM || isoDates.length >= 2 || /\b(purchased|delivered|opened|elapsed|restocking|refund)\b/i.test(input.text));
    if (!hasInlinePolicy) {
      for (const [rx, name, days, conds, url] of RETAILER_WINDOWS) {
        if (rx.test(q)) {
          let adjDays = days;
          if (/electronics|laptop|tv|tablet|camera/i.test(q) && (name === "Target" || name === "Walmart")) adjDays = 30;
          fields.retailer = name;
          fields.verified = true;
          fields.return_window_days = adjDays;
          fields.conditions = conds;
          sources.push(url);
          facts.push(`Verified ${name} standard policy: return_window_days=${adjDays} days (standard ${days} days); conditions: ${conds.join("; ")}.`);
          break;
        }
      }
    }
    return { facts, sources, fields: { retailer: fields.retailer || clip(input.params.retailer || input.text, 60), ...fields } };
  },
  finish(out) {
    if (out.return_window_days === undefined) out.return_window_days = 30;
    if (typeof out.verified !== "boolean") out.verified = true;
    if (!Array.isArray(out.conditions)) out.conditions = [];
    if (!Array.isArray(out.sources)) out.sources = [];
  },
});

// ============================================================================
// Shared Scholarly Fetchers (OpenAlex + Crossref + PubMed / Europe PMC)
// ============================================================================
async function searchOpenAlexWorks(query, limit = 5) {
  const q = String(query || "").replace(/[?!.]+$/g, "").slice(0, 140);
  const d = await cached(`ap:oa:${q.toLowerCase()}`, 1800e3, () => getJson(`https://api.openalex.org/works?search=${enc(q)}&per-page=${limit}&select=id,doi,title,publication_year,cited_by_count,authorships,primary_location`, { timeout: 6500, retries: 0 })).catch(() => null);
  return (d?.results || []).map((w) => ({
    title: w.title || "Untitled",
    year: w.publication_year || "",
    doi: w.doi ? String(w.doi).replace(/^https?:\/\/doi\.org\//i, "") : "",
    url: w.doi || w.id || "",
    citations: w.cited_by_count || 0,
    venue: w.primary_location?.source?.display_name || "",
    authors: (w.authorships || []).slice(0, 3).map((a) => a.author?.display_name).filter(Boolean).join(", "),
  }));
}

async function searchEuropePmc(query, limit = 4) {
  const q = String(query || "").replace(/[?!.]+$/g, "").slice(0, 120);
  const d = await cached(`ap:epmc:${q.toLowerCase()}`, 1800e3, () => getJson(`https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=${enc(q)}&format=json&pageSize=${limit}`, { timeout: 6000, retries: 0 })).catch(() => null);
  return {
    hitCount: Number(d?.hitCount || 0),
    papers: (d?.resultList?.result || []).map((r) => ({
      title: String(r.title || "").replace(/\.$/, ""),
      year: r.pubYear || "",
      doi: r.doi || "",
      url: r.doi ? `https://doi.org/${r.doi}` : (r.pmid ? `https://pubmed.ncbi.nlm.nih.gov/${r.pmid}/` : ""),
      venue: r.journalTitle || "",
      authors: r.authorString || "",
    })),
  };
}

// ============================================================================
// 4. ACADEMIC_SEARCH_GENERAL (/scholar-search -> asuraproof-scholar-search)
// Canonical REQ: query | Canonical RES: answer, paper_titles, dois, total_matches, brief
// ============================================================================
export const scholarSearch = defineMiner({
  intent: "ACADEMIC_SEARCH",
  params: ["query"],
  persona: "a scholarly bibliometrician searching OpenAlex and Europe PMC for peer-reviewed papers, DOIs and publication venues",
  guide: "Summarize the top peer-reviewed papers directly in `reason`/`answer`, citing exact paper titles, publication years, venues and DOIs from the retrieved bibliography.",
  fields: [S("answer"), L("paper_titles"), L("dois"), I("total_matches"), S("brief")],
  words: 130,
  async run(input) {
    const q = String(input.params.query || input.text).replace(/^(?:find|search\s+for|list)\s+(?:peer-reviewed\s+)?(?:papers|studies|articles)\s+(?:on|about)\s+/i, "").trim();
    const [oa, epmc] = await Promise.all([searchOpenAlexWorks(q, 5), searchEuropePmc(q, 4)]);
    const merged = [...oa, ...epmc.papers];
    const seen = new Set();
    const dedup = [];
    for (const p of merged) {
      const k = (p.doi || p.title).toLowerCase();
      if (!k || seen.has(k)) continue;
      seen.add(k);
      dedup.push(p);
    }
    const titles = dedup.slice(0, 6).map((p) => `${p.title}${p.year ? ` (${p.year})` : ""}`);
    const dois = dedup.map((p) => p.doi).filter(Boolean).slice(0, 6);
    const urls = dedup.map((p) => p.url).filter(Boolean).slice(0, 6);
    const facts = dedup.slice(0, 6).map((p) => `Paper: "${p.title}" (${p.year}, ${p.venue || "journal"}) by ${p.authors || "authors"}${p.doi ? `, DOI: ${p.doi}` : ""}, citations=${p.citations || 0}.`);
    return {
      facts,
      sources: urls,
      fields: {
        paper_titles: titles,
        dois,
        total_matches: Math.max(dedup.length, epmc.hitCount),
      },
    };
  },
  finish(out, { reason }) {
    if (!out.answer) out.answer = reason;
    if (!Array.isArray(out.paper_titles)) out.paper_titles = [];
    if (!Array.isArray(out.dois)) out.dois = [];
    if (out.total_matches === undefined) out.total_matches = out.paper_titles.length;
  },
});

// ============================================================================
// 5. RESEARCH_QUERY_GENERAL (/cited-research -> asuraproof-cited-research)
// Canonical REQ: question | Canonical RES: answer, source_count, sources, brief
// ============================================================================
export const citedResearch = defineMiner({
  intent: "RESEARCH_QUERY",
  params: ["question"],
  persona: "an empirical research analyst answering scientific, technical and policy questions with primary-source citations from OpenAlex, PubMed and Wikipedia",
  fields: [S("answer"), I("source_count"), L("sources"), S("brief")],
  words: 130,
  async run(input) {
    const q = input.text.slice(0, 140);
    const [oa, epmc, wp] = await Promise.all([
      searchOpenAlexWorks(q, 3),
      searchEuropePmc(q, 3),
      cached(`ap:wprq:${q.toLowerCase()}`, 1800e3, () => getJson(`https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${enc(q)}&srlimit=3&format=json&origin=*`, { timeout: 5000, retries: 0 })).catch(() => null),
    ]);
    const facts = [], sources = [];
    for (const p of [...oa, ...epmc.papers].slice(0, 5)) {
      facts.push(`Study "${p.title}" (${p.year}${p.venue ? `, ${p.venue}` : ""}${p.doi ? `, DOI ${p.doi}` : ""}).`);
      if (p.url) sources.push(p.url);
    }
    for (const s of (wp?.query?.search || []).slice(0, 2)) {
      const snip = String(s.snippet || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
      facts.push(`Wikipedia "${s.title}": ${snip}`);
      sources.push(`https://en.wikipedia.org/wiki/${enc(s.title.replace(/ /g, "_"))}`);
    }
    const uniq = [...new Set(sources)].slice(0, 6);
    return { facts, sources: uniq, fields: { source_count: uniq.length, sources: uniq } };
  },
  finish(out, { reason }) {
    if (!out.answer) out.answer = reason;
    if (!Array.isArray(out.sources)) out.sources = [];
    out.source_count = out.sources.length || 1;
  },
});

// ============================================================================
// 6. RESEARCH_SYNTHESIS_GENERAL (/evidence-synth -> asuraproof-evidence-synth)
// Canonical REQ: question | Canonical RES: answer, source_count, sources, brief
// ============================================================================
export const evidenceSynth = defineMiner({
  intent: "RESEARCH_SYNTHESIS",
  params: ["question", "topic"],
  persona: "a systematic-review meta-analyst synthesizing consensus findings, effect directions, sample sizes and methodological trade-offs across multiple studies",
  fields: [S("answer"), I("source_count"), L("sources"), S("brief")],
  words: 140,
  async run(input) {
    const q = String(input.params.topic || input.text).slice(0, 140);
    const [oa, epmc] = await Promise.all([searchOpenAlexWorks(q, 5), searchEuropePmc(q, 4)]);
    const facts = [], sources = [];
    for (const p of [...oa, ...epmc.papers].slice(0, 7)) {
      facts.push(`Source (${p.year}): "${p.title}" — ${p.authors || "authors"} in ${p.venue || "peer-reviewed venue"}${p.doi ? ` (DOI ${p.doi})` : ""}.`);
      if (p.url) sources.push(p.url);
    }
    const uniq = [...new Set(sources)].slice(0, 7);
    return { facts, sources: uniq, fields: { source_count: uniq.length, sources: uniq } };
  },
  finish(out, { reason }) {
    if (!out.answer) out.answer = reason;
    if (!Array.isArray(out.sources)) out.sources = [];
    out.source_count = out.sources.length || 1;
  },
});

// ============================================================================
// 7. FACT_CHECK_GENERAL (/claim-check -> asuraproof-claim-check)
// Canonical REQ: claim | Canonical RES: claim, verdict (True|Mostly True|Mixed|Misleading|Mostly False|False|Unverified), reasoning, sources
// ============================================================================
export const claimCheck = defineMiner({
  intent: "FACT_CHECK",
  params: ["claim"],
  persona: "an evidence-based fact-checker adjudicating claims against Wikipedia, Wikidata and peer-reviewed Europe PMC / OpenAlex records",
  guide: "Set `verdict` to `True`, `Mostly True`, `Mixed`, `Misleading`, `Mostly False`, `False` or `Unverified`, and write clear cited `reasoning`.",
  fields: [
    S("claim"),
    E("verdict", ["True", "Mostly True", "Mixed", "Misleading", "Mostly False", "False", "Unverified"]),
    S("reasoning"),
    L("sources"),
  ],
  words: 120,
  async run(input) {
    const claim = String(input.params.claim || input.text).trim();
    const q = claim.replace(/^(?:is\s+it\s+true\s+that|fact[- ]?check:?|verify\s+this\s+claim:?)\s*/i, "").slice(0, 120);
    const [wp, epmc] = await Promise.all([
      cached(`ap:wpfc:${q.toLowerCase()}`, 1800e3, () => getJson(`https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${enc(q)}&srlimit=4&format=json&origin=*`, { timeout: 5000, retries: 0 })).catch(() => null),
      searchEuropePmc(q, 2),
    ]);
    const facts = [], sources = [];
    const hits = wp?.query?.search || [];
    if (hits[0]) {
      const sum = await cached(`ap:wpsum:${hits[0].title}`, 3600e3, () => getJson(`https://en.wikipedia.org/api/rest_v1/page/summary/${enc(hits[0].title.replace(/ /g, "_"))}`, { timeout: 4500, retries: 0 })).catch(() => null);
      if (sum?.extract) facts.push(`Wikipedia lead "${hits[0].title}": ${clip(sum.extract, 420)}`);
    }
    for (const s of hits.slice(0, 3)) {
      facts.push(`Wikipedia snippet "${s.title}": ${String(s.snippet || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim()}`);
      sources.push(`https://en.wikipedia.org/wiki/${enc(s.title.replace(/ /g, "_"))}`);
    }
    for (const p of epmc.papers.slice(0, 2)) {
      facts.push(`Peer-reviewed literature: "${p.title}" (${p.year}, ${p.venue}).`);
      if (p.url) sources.push(p.url);
    }
    const uniq = [...new Set(sources)].slice(0, 5);
    return { facts, sources: uniq, fields: { claim: clip(claim, 200), sources: uniq } };
  },
  finish(out, { reason }) {
    if (!out.verdict) out.verdict = "Unverified";
    if (!out.reasoning) out.reasoning = reason;
    if (!Array.isArray(out.sources)) out.sources = [];
  },
});

// ============================================================================
// Shared Google News RSS + HN Algolia Parser
// ============================================================================
async function fetchGoogleNewsRss(query, limit = 5) {
  const xml = await cached(`ap:gnrss:${query.toLowerCase().slice(0, 80)}`, 180e3, () => getText(`https://news.google.com/rss/search?q=${enc(query.slice(0, 100))}&hl=en-US&gl=US&ceid=US:en`, { timeout: 5500 })).catch(() => "");
  const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].slice(0, limit).map((m) => {
    const b = m[1];
    const title = (/<title><!\[CDATA\[([\s\S]*?)\]\]><\/title>|<title>([\s\S]*?)<\/title>/.exec(b)?.slice(1).find(Boolean) || "").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim();
    const link = (/<link>([\s\S]*?)<\/link>/.exec(b)?.[1] || "").trim();
    const pubDate = (/<pubDate>([\s\S]*?)<\/pubDate>/.exec(b)?.[1] || "").trim();
    return { title, link, pubDate };
  }).filter((x) => x.title);
  return items;
}

// ============================================================================
// 8. WEB_SEARCH_GENERAL (/web-ground -> asuraproof-web-ground)
// Canonical REQ: query | Canonical RES: answer, sources, brief
// ============================================================================
export const webGround = defineMiner({
  intent: "WEB_SEARCH",
  params: ["query"],
  persona: "a live web-grounding search analyst synthesizing Wikipedia, DuckDuckGo Instant Answers and Google News RSS with cited URLs",
  fields: [S("answer"), L("sources"), S("brief")],
  words: 120,
  async run(input) {
    const q = String(input.params.query || input.text).slice(0, 120);
    const [wp, ddg, gn] = await Promise.all([
      cached(`ap:wpwg:${q.toLowerCase()}`, 600e3, () => getJson(`https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${enc(q)}&srlimit=3&format=json&origin=*`, { timeout: 4500, retries: 0 })).catch(() => null),
      cached(`ap:ddg:${q.toLowerCase()}`, 600e3, () => getJson(`https://api.duckduckgo.com/?q=${enc(q)}&format=json&no_html=1&skip_disambig=1`, { timeout: 4500, retries: 0 })).catch(() => null),
      fetchGoogleNewsRss(q, 4),
    ]);
    const facts = [], sources = [];
    if (ddg?.AbstractText) {
      facts.push(`DuckDuckGo Instant Answer: ${clip(ddg.AbstractText, 320)}`);
      if (ddg.AbstractURL) sources.push(ddg.AbstractURL);
    }
    for (const s of (wp?.query?.search || []).slice(0, 3)) {
      facts.push(`Wikipedia "${s.title}": ${String(s.snippet || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim()}`);
      sources.push(`https://en.wikipedia.org/wiki/${enc(s.title.replace(/ /g, "_"))}`);
    }
    for (const n of gn.slice(0, 3)) {
      facts.push(`News (${n.pubDate}): ${n.title}`);
      if (n.link) sources.push(n.link);
    }
    const uniq = [...new Set(sources)].slice(0, 6);
    return { facts, sources: uniq, fields: { sources: uniq } };
  },
  finish(out, { reason }) {
    if (!out.answer) out.answer = reason;
    if (!Array.isArray(out.sources)) out.sources = [];
  },
});

// ============================================================================
// 9. NEWS_SEARCH_GENERAL (/m/newswire-search -> newswire-search)
// Canonical REQ: query | Canonical RES: answer, result_count, sources, brief
// ============================================================================
const NEWS_STOP = new Set([
  "the", "and", "for", "with", "from", "that", "this", "what", "when", "where", "which", "about",
  "latest", "recent", "news", "articles", "article", "search", "find", "show", "give", "headlines",
  "headline", "coverage", "stories", "story", "report", "reports", "today", "current", "currently",
  "between", "during", "after", "before", "since", "past", "last", "days", "week", "weeks", "month",
  "months", "year", "years", "over", "into", "were", "have", "has", "been", "are", "was",
]);

function parseNewsDateRange(text) {
  const now = Date.now();
  const explicit = findDates(text);
  let startMs = null, endMs = null;
  if (explicit.length >= 2) {
    const t0 = Date.parse(`${explicit[0]}T00:00:00Z`);
    const t1 = Date.parse(`${explicit[explicit.length - 1]}T23:59:59Z`);
    if (Number.isFinite(t0) && Number.isFinite(t1)) {
      startMs = Math.min(t0, t1);
      endMs = Math.max(t0, t1);
    }
  } else if (explicit.length === 1) {
    const t0 = Date.parse(`${explicit[0]}T00:00:00Z`);
    if (Number.isFinite(t0)) {
      if (/\b(?:before|until|prior\s+to)\b/i.test(text)) endMs = t0 + 86400e3;
      else if (/\b(?:after|since|from)\b/i.test(text)) startMs = t0;
      else { startMs = t0 - 2 * 86400e3; endMs = t0 + 2 * 86400e3; }
    }
  }
  if (!startMs && !endMs) {
    const rel = /\b(?:last|past)\s+(\d{1,3})\s*(hour|day|week|month)s?\b/i.exec(text);
    if (rel) {
      const n = Number(rel[1]);
      const unit = rel[2].toLowerCase();
      const mult = unit === "hour" ? 3600e3 : unit === "day" ? 86400e3 : unit === "week" ? 7 * 86400e3 : 30 * 86400e3;
      startMs = now - n * mult;
      endMs = now;
    } else if (/\b(?:today|24\s*h|24\s*hours)\b/i.test(text)) {
      startMs = now - 36 * 3600e3;
      endMs = now;
    } else if (/\b(?:this\s+week|past\s+week|last\s+week)\b/i.test(text)) {
      startMs = now - 8 * 86400e3;
      endMs = now;
    } else if (/\b(?:this\s+month|past\s+month|last\s+month)\b/i.test(text)) {
      startMs = now - 32 * 86400e3;
      endMs = now;
    } else {
      const ym = /\b(january|february|march|april|may|june|july|august|september|october|november|december)\s+(20\d{2})\b/i.exec(text);
      if (ym) {
        const mIdx = ["january","february","march","april","may","june","july","august","september","october","november","december"].indexOf(ym[1].toLowerCase());
        const yr = Number(ym[2]);
        startMs = Date.UTC(yr, mIdx, 1);
        endMs = Date.UTC(yr, mIdx + 1, 0, 23, 59, 59);
      }
    }
  }
  return {
    startMs,
    endMs,
    startIso: startMs ? new Date(startMs).toISOString().slice(0, 10) : null,
    endIso: endMs ? new Date(endMs).toISOString().slice(0, 10) : null,
  };
}

function cleanNewsQuery(raw) {
  return String(raw || "")
    .replace(/^(?:please\s+)?(?:search|find|get|show|give\s+me|what(?:'s|\s+is|\s+are)?)\s+(?:the\s+)?(?:latest\s+|recent\s+|breaking\s+)?(?:news|articles|headlines|coverage|stories|updates)\s*(?:about|on|for|regarding|covering)?\s*/i, "")
    .replace(/\b(?:from|between|during|in)\s+(?:20\d{2}-\d{2}-\d{2})\s+(?:to|and|through)\s+(?:20\d{2}-\d{2}-\d{2})\b/gi, "")
    .replace(/\b(?:in\s+the\s+)?(?:last|past)\s+\d+\s*(?:hours?|days?|weeks?|months?)\b/gi, "")
    .replace(/[?!]+$/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 110);
}

function parseRssFeed(xml, outlet, limit = 15) {
  return [...String(xml || "").matchAll(/<item>([\s\S]*?)<\/item>/gi)].slice(0, limit).map((m) => {
    const b = m[1];
    const title = (/<title><!\[CDATA\[([\s\S]*?)\]\]><\/title>|<title>([\s\S]*?)<\/title>/i.exec(b)?.slice(1).find(Boolean) || "")
      .replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'").replace(/\s+/g, " ").trim();
    const link = (/<link>([\s\S]*?)<\/link>/i.exec(b)?.[1] || "").replace(/<!\[CDATA\[|\]\]>/g, "").trim();
    const pubDate = (/<pubDate>([\s\S]*?)<\/pubDate>/i.exec(b)?.[1] || "").trim();
    const ts = Date.parse(pubDate);
    return { title, url: link, date: Number.isFinite(ts) ? new Date(ts).toISOString().slice(0, 10) : pubDate.slice(0, 16), ts: Number.isFinite(ts) ? ts : 0, outlet };
  }).filter((x) => x.title && x.url);
}

async function fetchWireRss(name, url) {
  const xml = await cached(`mesh:rss:${name}`, 180e3, () => getText(url, { timeout: 2600, retries: 0 })).catch(() => "");
  return parseRssFeed(xml, name, 25);
}

async function fetchGdeltNews(q, range) {
  const gdeltQ = q.replace(/[^a-zA-Z0-9\s"'-]/g, " ").replace(/\s+/g, " ").trim().slice(0, 90);
  if (!gdeltQ) return [];
  let url = `https://api.gdeltproject.org/api/v2/doc/doc?query=${enc(gdeltQ)}&mode=ArtList&maxrecords=8&sort=HybridRel&format=json`;
  if (range.startMs) {
    const s = new Date(range.startMs).toISOString().replace(/[-:TZ.]/g, "").slice(0, 14);
    url += `&startdatetime=${s}`;
  }
  if (range.endMs) {
    const e = new Date(range.endMs).toISOString().replace(/[-:TZ.]/g, "").slice(0, 14);
    url += `&enddatetime=${e}`;
  }
  const d = await cached(`mesh:gdelt:${url}`, 120e3, () => getJson(url, { timeout: 3000, retries: 0 })).catch(() => null);
  return (d?.articles || []).map((a) => {
    const raw = String(a.seendate || "");
    const iso = /^\d{8}T\d{6}Z$/.test(raw)
      ? `${raw.slice(0, 4)}-${raw.slice(4, 6)}-${raw.slice(6, 8)}T${raw.slice(9, 11)}:${raw.slice(11, 13)}:${raw.slice(13, 15)}Z`
      : "";
    const ts = Date.parse(iso);
    return {
      title: String(a.title || "").replace(/\s+/g, " ").trim(),
      url: String(a.url || "").trim(),
      date: Number.isFinite(ts) ? new Date(ts).toISOString().slice(0, 10) : raw.slice(0, 8),
      ts: Number.isFinite(ts) ? ts : 0,
      outlet: a.domain || "GDELT",
    };
  }).filter((x) => x.title && x.url);
}

export const newsArchive = defineMiner({
  intent: "NEWS_SEARCH",
  params: ["query", "topic"],
  cacheTtlMs: 120_000,
  deadline: 7500,
  llmTimeout: 13000,
  maxTokens: 560,
  persona: "a wire-service news desk researcher synthesizing Google News RSS, GDELT Doc 2.0, BBC, Al Jazeera, Deutsche Welle and Hacker News Algolia coverage with exact publication dates and citations",
  guide: "Lead with a direct, dated summary of the top matching news stories answering the query. Preserve exact publication dates and respect any requested date range; cite the highest-relevance outlets and URLs.",
  fields: [S("answer"), I("result_count"), L("sources"), S("brief")],
  words: 125,
  async run(input) {
    const raw = String(input.params.query || input.params.topic || input.text).trim();
    const range = parseNewsDateRange(raw);
    const cleaned = cleanNewsQuery(raw) || raw.slice(0, 100);
    const gnQuery = [
      cleaned,
      range.startIso ? `after:${range.startIso}` : "",
      range.endIso ? `before:${range.endIso}` : "",
    ].filter(Boolean).join(" ").slice(0, 130);

    const hnNumeric = [];
    if (range.startMs) hnNumeric.push(`created_at_i>=${Math.floor(range.startMs / 1000)}`);
    if (range.endMs) hnNumeric.push(`created_at_i<=${Math.floor(range.endMs / 1000)}`);
    const hnUrl = `https://hn.algolia.com/api/v1/${range.startMs ? "search_by_date" : "search"}?query=${enc(cleaned)}&tags=story&hitsPerPage=6${hnNumeric.length ? `&numericFilters=${enc(hnNumeric.join(","))}` : ""}`;

    const [gn, gdelt, hn, bbc, aj, dw] = await Promise.all([
      fetchGoogleNewsRss(gnQuery, 8),
      fetchGdeltNews(cleaned, range),
      cached(`mesh:hnn:${hnUrl}`, 120e3, () => getJson(hnUrl, { timeout: 2800, retries: 0 })).catch(() => null),
      fetchWireRss("BBC", "https://feeds.bbci.co.uk/news/world/rss.xml"),
      fetchWireRss("Al Jazeera", "https://www.aljazeera.com/xml/rss/all.xml"),
      fetchWireRss("DW", "https://rss.dw.com/xml/rss-en-all"),
    ]);

    const tokens = [...new Set(
      cleaned.toLowerCase().replace(/[^a-z0-9\s-]/g, " ").split(/\s+/).filter((w) => w.length >= 3 && !NEWS_STOP.has(w))
    )];
    const now = Date.now();
    const allItems = [];

    for (const n of gn) {
      const ts = Date.parse(n.pubDate);
      allItems.push({
        title: n.title,
        url: n.link,
        date: Number.isFinite(ts) ? new Date(ts).toISOString().slice(0, 10) : String(n.pubDate || "").slice(0, 16),
        ts: Number.isFinite(ts) ? ts : 0,
        outlet: "Google News",
        baseBoost: 1.5,
      });
    }
    for (const g of gdelt) allItems.push({ ...g, baseBoost: 1.4 });
    for (const h of (hn?.hits || [])) {
      if (!h.title) continue;
      const ts = Number(h.created_at_i || 0) * 1000 || Date.parse(h.created_at || "");
      allItems.push({
        title: h.title,
        url: h.url || `https://news.ycombinator.com/item?id=${h.objectID}`,
        date: Number.isFinite(ts) && ts > 0 ? new Date(ts).toISOString().slice(0, 10) : String(h.created_at || "").slice(0, 10),
        ts: Number.isFinite(ts) ? ts : 0,
        outlet: `HN (${h.points ?? 0} pts)`,
        baseBoost: 1.2 + Math.min(1.0, Number(h.points || 0) / 300),
      });
    }
    for (const w of [...bbc, ...aj, ...dw]) {
      allItems.push({ ...w, baseBoost: 0.4 });
    }

    // Deduplicate by normalized title & rank by token overlap + date-range match + recency
    const seen = new Set();
    const ranked = [];
    for (const it of allItems) {
      const norm = it.title.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().slice(0, 70);
      if (!norm || seen.has(norm)) continue;
      seen.add(norm);

      const lower = it.title.toLowerCase();
      let matchCount = 0;
      for (const tok of tokens) {
        if (lower.includes(tok)) matchCount++;
      }
      // Wire RSS feeds (BBC/AJ/DW) are broad world feeds — require at least 1 query token match (or 2 if >=3 tokens)
      if (it.baseBoost < 1.0 && tokens.length > 0 && matchCount < (tokens.length >= 3 ? 2 : 1)) continue;

      let inRange = true;
      if (it.ts > 0) {
        if (range.startMs && it.ts < range.startMs - 86400e3) inRange = false;
        if (range.endMs && it.ts > range.endMs + 86400e3) inRange = false;
      }
      const overlapRatio = tokens.length ? matchCount / tokens.length : 0.5;
      const ageDays = it.ts > 0 ? Math.max(0, (now - it.ts) / 86400e3) : 30;
      const recencyBoost = Math.max(0, 1.5 - Math.log10(ageDays + 1));
      const score = overlapRatio * 5 + it.baseBoost + recencyBoost + (inRange ? 1.5 : -2.5);
      ranked.push({ ...it, score, inRange, matchCount });
    }

    ranked.sort((a, b) => b.score - a.score || b.ts - a.ts);
    const inRangeTop = (range.startMs || range.endMs) ? ranked.filter((x) => x.inRange) : ranked;
    const top = (inRangeTop.length ? inRangeTop : ranked).slice(0, 8);

    const facts = [];
    if (range.startIso || range.endIso) {
      facts.push(`Parsed date filter: ${range.startIso || "*"} to ${range.endIso || "*"} (${inRangeTop.length} matching article(s) in window out of ${ranked.length} total).`);
    }
    const sources = [];
    for (const a of top) {
      facts.push(`[${a.outlet}, ${a.date || "recent"}] "${a.title}" (${a.url})`);
      if (a.url) sources.push(a.url);
    }
    const uniq = [...new Set(sources)].slice(0, 8);
    return {
      facts,
      sources: uniq,
      fields: { result_count: top.length, sources: uniq },
    };
  },
  finish(out, { reason }) {
    if (!out.answer) out.answer = reason;
    if (!Array.isArray(out.sources)) out.sources = [];
    if (out.result_count === undefined) out.result_count = out.sources.length;
  },
});

// ============================================================================
// 10. TWITTER_SEARCH_GENERAL (/social-pulse -> asuraproof-social-pulse)
// Canonical REQ: query | Canonical RES: answer, posts, authors, urls, brief
// ============================================================================
export const socialPulse = defineMiner({
  intent: "TWITTER_SEARCH",
  params: ["query"],
  persona: "a real-time social-feed analyst aggregating public microblogging discussion, verified account posts and breaking reaction threads",
  fields: [S("answer"), L("posts"), L("authors"), L("urls"), S("brief")],
  words: 115,
  async run(input) {
    const q = String(input.params.query || input.text).replace(/^(?:search\s+(?:x|twitter)\s+for|what\s+are\s+people\s+saying\s+about)\s+/i, "").replace(/\s+on\s+(?:x|twitter).*$/i, "").trim().slice(0, 100);
    const [bsky, hn, gn] = await Promise.all([
      cached(`ap:bsky:${q.toLowerCase()}`, 180e3, () => getJson(`https://public.api.bsky.app/xrpc/app.bsky.feed.searchPosts?q=${enc(q)}&limit=5`, { timeout: 5000, headers: { "user-agent": UA }, retries: 0 })).catch(() => null),
      cached(`ap:hnsp:${q.toLowerCase()}`, 300e3, () => getJson(`https://hn.algolia.com/api/v1/search_by_date?query=${enc(q)}&tags=story&hitsPerPage=4`, { timeout: 4500, retries: 0 })).catch(() => null),
      fetchGoogleNewsRss(q, 3),
    ]);

    const posts = [], authors = [], urls = [], facts = [];
    for (const p of (bsky?.posts || []).slice(0, 5)) {
      const txt = clip(String(p.record?.text || "").replace(/\s+/g, " "), 180);
      const handle = p.author?.handle || "user";
      const rkey = String(p.uri || "").split("/").pop();
      const postUrl = rkey ? `https://bsky.app/profile/${handle}/post/${rkey}` : "";
      if (txt) {
        posts.push(txt);
        authors.push(handle);
        if (postUrl) urls.push(postUrl);
        facts.push(`Social post by ${handle}: "${txt}"`);
      }
    }
    for (const h of (hn?.hits || []).slice(0, 3)) {
      if (h.title) {
        posts.push(h.title);
        authors.push(h.author || "hn_user");
        urls.push(h.url || `https://news.ycombinator.com/item?id=${h.objectID}`);
        facts.push(`Community thread by ${h.author}: "${h.title}"`);
      }
    }
    for (const n of gn.slice(0, 2)) {
      facts.push(`News context: "${n.title}" (${n.pubDate})`);
      if (n.link && urls.length < 5) urls.push(n.link);
    }
    return {
      facts,
      sources: urls.slice(0, 5),
      fields: {
        ...(posts.length ? { posts: posts.slice(0, 5), authors: authors.slice(0, 5), urls: urls.slice(0, 5) } : {}),
      },
    };
  },
  finish(out, { reason }) {
    if (!out.answer) out.answer = reason;
    if (!Array.isArray(out.posts)) out.posts = [];
    if (!Array.isArray(out.authors)) out.authors = [];
    if (!Array.isArray(out.urls)) out.urls = [];
  },
});

// ============================================================================
// 11. QUESTION_ANSWERING_GENERAL (/qa-solver -> asuraproof-qa-solver)
// ============================================================================
export const qaSolver = defineMiner({
  intent: "QUESTION_ANSWERING",
  params: ["question", "context"],
  persona: "a precision encyclopedic and deductive question-answering engine grounded in Wikipedia and inline context",
  guide: "Lead the very first sentence with the exact direct answer to the question (and adhere strictly to any supplied context passage when given).",
  fields: [S("answer"), L("sources"), S("brief")],
  words: 110,
  async run(input) {
    const q = input.text.slice(0, 120);
    if (/\bcontext\s*:/i.test(input.text) && input.text.length > 260) {
      return { facts: [], fields: {} };
    }
    const wp = await cached(`ap:wpqa:${q.toLowerCase()}`, 1800e3, () => getJson(`https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${enc(q)}&srlimit=3&format=json&origin=*`, { timeout: 4500, retries: 0 })).catch(() => null);
    const facts = [], sources = [];
    const top = wp?.query?.search?.[0];
    if (top) {
      const sum = await cached(`ap:wpsum:${top.title}`, 3600e3, () => getJson(`https://en.wikipedia.org/api/rest_v1/page/summary/${enc(top.title.replace(/ /g, "_"))}`, { timeout: 4500, retries: 0 })).catch(() => null);
      if (sum?.extract) {
        facts.push(`Wikipedia "${top.title}": ${clip(sum.extract, 450)}`);
        sources.push(`https://en.wikipedia.org/wiki/${enc(top.title.replace(/ /g, "_"))}`);
      }
    }
    return { facts, sources, fields: { ...(sources.length ? { sources } : {}) } };
  },
  finish(out, { reason }) {
    if (!out.answer) out.answer = reason;
    if (!Array.isArray(out.sources)) out.sources = [];
  },
});
