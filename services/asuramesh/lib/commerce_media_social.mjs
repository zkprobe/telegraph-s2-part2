// AsuraProof Module 2 (10 Sports, News, Product Authenticity, Travel, Social Bot, Text & Media Provenance Routes)
import crypto from "node:crypto";
import zlib from "node:zlib";
import {
  defineMiner, S, N, I, B, L, E, getJson, getText, cached,
  fmtNum, clip, today, findDates, findUrls, findDomains, inspectImageVlm, allowModel, UA, BROWSER_UA, stripHtmlToText,
} from "./core.mjs";

const enc = encodeURIComponent;

function shiftDay(iso, delta) {
  const ms = Date.parse(`${iso}T00:00:00Z`);
  return isFinite(ms) ? new Date(ms + delta * 86400e3).toISOString().slice(0, 10) : iso;
}

// ============================================================================
// Shared ESPN Official Multi-League Scoreboard Matcher (GAME_RESULT & SPORTS_SCORE)
// ============================================================================
const LEAGUES_MAIN = [
  "football/nfl", "basketball/nba", "baseball/mlb", "hockey/nhl",
  "soccer/eng.1", "soccer/esp.1", "soccer/ger.1", "soccer/ita.1",
  "soccer/fra.1", "soccer/usa.1", "soccer/uefa.champions",
];
const LEAGUES_EXT = [
  "basketball/wnba", "soccer/uefa.europa", "soccer/eng.2", "soccer/eng.fa",
  "soccer/ned.1", "soccer/por.1", "soccer/mex.1", "soccer/bra.1", "soccer/fifa.world",
  "football/college-football", "basketball/mens-college-basketball",
];

const normTeam = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();

async function fetchEspnBoard(league, iso) {
  const ymd = iso.replace(/-/g, "");
  const extra = /college/.test(league) ? (league.includes("football") ? "&groups=80&limit=400" : "&groups=50&limit=400") : "";
  return cached(`ap:espn:${league}:${ymd}`, 300e3, () => getJson(`https://site.api.espn.com/apis/site/v2/sports/${league}/scoreboard?dates=${ymd}${extra}`, { timeout: 7500, retries: 1 })).catch(() => null);
}

async function lookupEspnFixture(text, dateHint) {
  const nt = ` ${normTeam(text)} `;
  const baseDate = dateHint || today();
  const passes = [
    [LEAGUES_MAIN, [baseDate]],
    [LEAGUES_MAIN, [shiftDay(baseDate, -1), shiftDay(baseDate, 1)]],
    [LEAGUES_EXT, [baseDate, shiftDay(baseDate, -1)]],
  ];
  for (const [leagues, days] of passes) {
    const boards = await Promise.all(days.flatMap((d) => leagues.map((lg) => fetchEspnBoard(lg, d).then((b) => ({ lg, b })))));
    for (const { lg, b } of boards) {
      for (const ev of b?.events || []) {
        const comp = ev.competitions?.[0];
        const cs = comp?.competitors || [];
        if (cs.length !== 2) continue;
        const matchOne = (c) => [c.team?.displayName, c.team?.shortDisplayName, c.team?.name, c.team?.location]
          .some((n) => { const x = normTeam(n); return x.length >= 4 && nt.includes(` ${x} `); });
        if (matchOne(cs[0]) && matchOne(cs[1])) {
          const home = cs.find((c) => c.homeAway === "home") || cs[0];
          const away = cs.find((c) => c.homeAway === "away") || cs[1];
          const st = ev.status?.type || {};
          const hs = Number(home.score ?? 0), as = Number(away.score ?? 0);
          const done = Boolean(st.completed);
          const inProg = st.state === "in";
          return {
            league: lg,
            date: (ev.date || baseDate).slice(0, 10),
            completed: done,
            status: done ? "final" : inProg ? "in progress" : "scheduled",
            detail: st.detail || st.description || "Final",
            home_team: home.team.displayName,
            away_team: away.team.displayName,
            home_score: hs,
            away_score: as,
            winner: !done ? "not final" : hs > as ? home.team.displayName : as > hs ? away.team.displayName : "draw",
            venue: comp.venue?.fullName || "",
          };
        }
      }
    }
  }
  return null;
}

// ============================================================================
// 11. GAME_RESULT_GENERAL (/game-result -> asuraproof-game-result)
// Canonical REQ: game | Canonical RES: winner, home_team, away_team, home_score (SCORED), away_score, date
// ============================================================================
export const gameResult = defineMiner({
  intent: "GAME_RESULT",
  params: ["game", "date"],
  persona: "a sports record statistician verifying official final game scores and winners from ESPN scoreboards",
  guide: "State the `winner`, final score (`home_team` `home_score` vs `away_team` `away_score`) and `date` in the first sentence.",
  fields: [
    S("winner"),
    S("home_team"),
    S("away_team"),
    I("home_score", "home team final score"),
    I("away_score", "away team final score"),
    S("date"),
  ],
  words: 95,
  deadline: 15000,
  async run(input) {
    const text = `${input.params.game || ""} ${input.text}`.trim();
    const date = input.params.date || findDates(text)[0] || "";
    const g = await lookupEspnFixture(text, date);
    if (!g) return { facts: [] };
    const effectiveDate = date && Math.abs(Date.parse(g.date) - Date.parse(date)) <= 86400e3 ? date : g.date;
    const reason = g.winner === "draw"
      ? `${g.away_team} and ${g.home_team} drew ${g.home_score}-${g.away_score} on ${effectiveDate} (${g.detail}).`
      : g.completed
        ? `${g.winner} defeated ${g.winner === g.home_team ? g.away_team : g.home_team}, with ${g.home_team} (home) scoring ${g.home_score} and ${g.away_team} (away) scoring ${g.away_score} on ${effectiveDate} (${g.detail}${g.venue ? ` at ${g.venue}` : ""}).`
        : `${g.away_team} at ${g.home_team} on ${effectiveDate} is ${g.detail}: ${g.home_team} ${g.home_score}, ${g.away_team} ${g.away_score}.`;
    return {
      direct: true, reason, confidence: 0.97,
      sources: [`https://site.api.espn.com/apis/site/v2/sports/${g.league}/scoreboard`],
      fields: {
        winner: g.winner,
        home_team: g.home_team,
        away_team: g.away_team,
        home_score: g.home_score,
        away_score: g.away_score,
        date: effectiveDate,
      },
    };
  },
});

// ============================================================================
// 12. SPORTS_SCORE_GENERAL (/sports-score -> asuraproof-sports-score)
// Canonical REQ: game | Canonical RES: home_team, away_team, home_score (SCORED), away_score, status, date
// ============================================================================
export const sportsScore = defineMiner({
  intent: "SPORTS_SCORE",
  params: ["game", "date"],
  persona: "a live and historical sports scoreboard reporter reading official ESPN fixtures",
  guide: "State `home_team`, `home_score`, `away_team`, `away_score`, `status` (`final`, `in progress` or `scheduled`) and `date`.",
  fields: [
    S("home_team"),
    S("away_team"),
    I("home_score"),
    I("away_score"),
    S("status"),
    S("date"),
  ],
  words: 95,
  deadline: 15000,
  async run(input) {
    const text = `${input.params.game || ""} ${input.text}`.trim();
    const date = input.params.date || findDates(text)[0] || "";
    const g = await lookupEspnFixture(text, date);
    if (!g) return { facts: [] };
    const effectiveDate = date && Math.abs(Date.parse(g.date) - Date.parse(date)) <= 86400e3 ? date : g.date;
    const reason = `${g.home_team} (home) ${g.home_score} vs ${g.away_team} (away) ${g.away_score} on ${effectiveDate}, status: ${g.status} (${g.detail}, ESPN ${g.league}).`;
    return {
      direct: true, reason, confidence: 0.97,
      sources: [`https://site.api.espn.com/apis/site/v2/sports/${g.league}/scoreboard`],
      fields: {
        home_team: g.home_team,
        away_team: g.away_team,
        home_score: g.home_score,
        away_score: g.away_score,
        status: g.status,
        date: effectiveDate,
      },
    };
  },
});

// ============================================================================
// 13. NEWS_HEADLINES_GENERAL (/news-headlines -> asuraproof-news-headlines)
// Canonical REQ: topic | Canonical RES: topic, headlines (list), urls (list), window, top_headline
// ============================================================================
function parseRssItems(xml) {
  const items = [];
  for (const m of String(xml || "").matchAll(/<item>([\s\S]*?)<\/item>/gi)) {
    const b = m[1];
    const title = /<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/i.exec(b)?.[1]?.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim() || "";
    const link = /<link>([\s\S]*?)<\/link>/i.exec(b)?.[1]?.trim() || "";
    const pub = /<pubDate>([\s\S]*?)<\/pubDate>/i.exec(b)?.[1]?.trim() || "";
    if (title && link) items.push({ title, link, pub });
  }
  return items;
}

export const newsHeadlines = defineMiner({
  intent: "NEWS_HEADLINES",
  params: ["topic", "region"],
  persona: "a wire-desk news editor aggregating verified live headlines and source URLs from Google News RSS and Hacker News",
  guide: "Lead with `top_headline` verbatim, list the top 5 `headlines` and matching `urls` in exact order, and state the `window` covered.",
  fields: [
    S("topic"),
    L("headlines"),
    L("urls"),
    S("window"),
    S("top_headline"),
  ],
  words: 115,
  deadline: 13000,
  async run(input) {
    const rawTopic = String(input.params.topic || input.params.region || "").trim()
      || input.text.replace(/^(?:what\s+are\s+the\s+)?(?:latest|top|recent|breaking|current)\s+(?:news\s+)?headlines?\s*(?:on|about|for|in)?\s*/i, "").replace(/[?.!]+$/, "").trim()
      || "World news";

    const rssUrl = `https://news.google.com/rss/search?q=${enc(rawTopic)}&hl=en-US&gl=US&ceid=US:en`;
    const hnUrl = `https://hn.algolia.com/api/v1/search_by_date?query=${enc(rawTopic)}&tags=story&hitsPerPage=5`;

    const [rssXml, hn] = await Promise.all([
      cached(`ap:gnrss:${rawTopic.toLowerCase()}`, 300e3, () => getText(rssUrl, { timeout: 6500, retries: 1 })).catch(() => ""),
      cached(`ap:hn:${rawTopic.toLowerCase()}`, 300e3, () => getJson(hnUrl, { timeout: 5500, retries: 0 })).catch(() => null),
    ]);

    let items = parseRssItems(rssXml).slice(0, 6);
    if (!items.length && hn?.hits?.length) {
      items = hn.hits.filter((h) => h.title && (h.url || h.objectID)).slice(0, 6).map((h) => ({
        title: h.title,
        link: h.url || `https://news.ycombinator.com/item?id=${h.objectID}`,
        pub: h.created_at || today(),
      }));
    }
    if (!items.length) return { facts: [`No recent headlines found for "${rawTopic}".`], found: false };

    const headlines = items.map((x) => x.title);
    const urls = items.map((x) => x.link);
    const topHeadline = headlines[0];
    const windowStr = `Latest 24-72 hours as of ${today()} UTC`;
    const reason = `Top headline for "${rawTopic}": "${topHeadline}". Recent headlines (${windowStr}): ${headlines.map((h, i) => `${i + 1}) ${h}`).join(" | ")}.`;
    return {
      direct: true, reason, confidence: 0.95, sources: urls.slice(0, 5),
      fields: { topic: rawTopic, headlines, urls, window: windowStr, top_headline: topHeadline },
    };
  },
});

// ============================================================================
// 14. PRODUCT_AUTHENTICITY_GENERAL (/product-auth -> asuraproof-product-auth)
// Canonical REQ: product | Canonical RES: product, verdict (Authentic|Likely authentic|Likely counterfeit|Counterfeit|Inconclusive), authentic (SCORED bool), evidence
// ============================================================================
function checkGtinBarcode(raw) {
  const d = String(raw || "").replace(/\D/g, "");
  if (![8, 12, 13, 14].includes(d.length)) return null;
  let sum = 0;
  [...d.slice(0, -1)].reverse().forEach((c, i) => { sum += Number(c) * (i % 2 === 0 ? 3 : 1); });
  const expected = (10 - (sum % 10)) % 10;
  const valid = Number(d.at(-1)) === expected;
  const p3 = Number(d.padStart(13, "0").slice(0, 3));
  const restricted = (p3 >= 20 && p3 <= 29) || (p3 >= 200 && p3 <= 299);
  return { code: d, len: d.length, valid, expected, restricted };
}

export const productAuth = defineMiner({
  intent: "PRODUCT_AUTHENTICITY",
  params: ["product", "barcode"],
  persona: "a brand-protection and regulatory pharmaceutical investigator auditing GTIN barcodes, GS1 prefixes, openFDA recalls, Open Food Facts and NAFDAC alerts",
  guide: "Set `verdict` to `Authentic`, `Likely authentic`, `Likely counterfeit`, `Counterfeit` or `Inconclusive`, and set `authentic` to `true` ONLY for `Authentic` or `Likely authentic` (`false` otherwise). Cite concrete `evidence` from GTIN check digits, regulator notices, pricing anomalies or serial/lot checks.",
  fields: [
    S("product"),
    E("verdict", ["Authentic", "Likely authentic", "Likely counterfeit", "Counterfeit", "Inconclusive"]),
    B("authentic", "whether the product is judged authentic"),
    L("evidence"),
  ],
  words: 115,
  deadline: 18000,
  async run(input) {
    const text = `${input.params.product || ""} ${input.params.barcode || ""} ${input.text}`.trim();
    const facts = [], sources = [], evidence = [];

    for (const m of text.replace(/https?:\/\/\S+/g, " ").matchAll(/\b(\d{8}|\d{12,14})\b/g)) {
      const g = checkGtinBarcode(m[1]);
      if (!g) continue;
      const msg = `GTIN-${g.len} ${g.code}: check digit is ${g.valid ? "VALID" : `INVALID (expected ${g.expected})`}${g.restricted ? "; GS1 restricted internal-store prefix (never assigned to a brand manufacturer)" : ""}.`;
      facts.push(msg);
      evidence.push(msg);
      const off = await cached(`ap:off:${g.code}`, 3600e3, () => getJson(`https://world.openfoodfacts.org/api/v2/product/${g.code}.json?fields=code,product_name,brands`, { timeout: 4500, retries: 0 })).catch(() => null);
      if (off?.product?.product_name) {
        const rec = `Open Food Facts registry match for ${g.code}: "${off.product.product_name}" by ${off.product.brands || "listed brand"}`;
        facts.push(rec);
        evidence.push(rec);
        sources.push(`https://world.openfoodfacts.org/product/${g.code}`);
      }
    }

    if (/nafdac/i.test(text)) {
      const alertNo = /\b(\d{2,4}\/20\d{2})\b/.exec(text)?.[1];
      if (alertNo) {
        const posts = await cached(`ap:nafdac:${alertNo}`, 3600e3 * 4, () => getJson(`https://nafdac.gov.ng/wp-json/wp/v2/posts?search=${enc(`Public Alert No. ${alertNo}`)}&per_page=3&_fields=link,title,date,content`, { timeout: 9000, retries: 0 })).catch(() => null);
        const p = posts?.[0];
        if (p) {
          const plain = stripHtmlToText(p.content?.rendered || "");
          facts.push(`NAFDAC Public Alert (${p.link}, ${p.date?.slice(0, 10)}): ${clip(plain.text, 2000)}`);
          evidence.push(`NAFDAC Public Alert ${alertNo} retrieved (${p.link})`);
          sources.push(p.link);
        }
      }
    }

    return { facts, sources, fields: { product: clip(input.params.product || input.text, 120), ...(evidence.length ? { evidence } : {}) } };
  },
  finish(out, { reason }) {
    if (!out.verdict) out.verdict = "Inconclusive";
    out.authentic = out.verdict === "Authentic" || out.verdict === "Likely authentic";
    if (!Array.isArray(out.evidence) || !out.evidence.length) out.evidence = [clip(reason, 160)];
  },
});

// ============================================================================
// 15. FARE_RULE_VERIFY_GENERAL (/fare-rules -> asuraproof-fare-rules)
// Canonical REQ: fare | Canonical RES: fare, refundable (SCORED bool), change_fee, rules
// ============================================================================
export const fareRules = defineMiner({
  intent: "FARE_RULE_VERIFY",
  params: ["fare", "carrier", "cabin"],
  persona: "an airline ATPCO tariff and fare-rules specialist auditing booking classes, refundability, change fees and DOT/EU261 passenger rights",
  guide: "Set `refundable` (`true` or `false`), `change_fee` (0 when changes are free, or the exact fee in fare currency) and `rules` (concise list). ATPCO standard: First/Business (F, A, J, C, D) and Full-Fare Economy (Y) are refundable unless marked restricted; Basic Economy (N, B on JetBlue/Delta/AA/UA light fares) and discounted economy (K, L, Q, T, V, X, G, O, E, S, W) are non-refundable unless explicitly sold as Refundable/Flex. US DOT 24-hour rule mandates full refund within 24h of booking when booked >=7 days before departure.",
  fields: [
    S("fare"),
    B("refundable", "whether the ticket or fare is refundable"),
    N("change_fee", "fee to change the ticket, 0 when free"),
    L("rules"),
  ],
  brief: true,
  words: 85,
  async run(input) {
    const fareStr = String(input.params.fare || input.text).trim();
    const facts = [];
    const feeM = /\bchange\s+fee(?:\s+of|\s*[:=])?\s*[$€£]?\s*(\d+(?:\.\d+)?)\b/i.exec(fareStr);
    const noChangeFee = /\bno\s+change\s+fees?\b|\bfree\s+changes?\b|\$0\s+change\s+fee\b/i.test(fareStr);
    const nonRef = /\bnon[- ]?refundable\b|\bbasic\s+economy\b|\blight\s+fare\b|\bsaver\s+fare\b/i.test(fareStr);
    const fullRef = /\bfully\s+refundable\b|\brefundable\s+(?:fare|main|business|first|economy)\b|\bflex(?:ible)?\s+plus\b/i.test(fareStr);
    if (nonRef && !fullRef) facts.push("Explicit fare condition: non-refundable.");
    else if (fullRef) facts.push("Explicit fare condition: refundable.");
    if (feeM) facts.push(`Explicit change fee stated: ${feeM[1]}.`);
    else if (noChangeFee) facts.push("Explicit change fee stated: 0.");
    return {
      facts,
      fields: {
        fare: clip(fareStr, 120),
        ...(nonRef && !fullRef ? { refundable: false } : fullRef ? { refundable: true } : {}),
        ...(feeM ? { change_fee: Number(feeM[1]) } : noChangeFee ? { change_fee: 0 } : {}),
      },
    };
  },
  finish(out) {
    if (typeof out.refundable !== "boolean") out.refundable = false;
    if (out.change_fee === undefined) out.change_fee = out.refundable ? 0 : 0;
    if (!Array.isArray(out.rules)) out.rules = [];
  },
});

// ============================================================================
// 16. COMMERCE_PURCHASE_VERIFY_GENERAL (/commerce-order -> zk-purchase-paid)
// Canonical REQ: order_id, merchant | Canonical RES: order_id, verified (SCORED bool), status, amount, currency
// ============================================================================
function cmCents(str) {
  if (str == null) return null;
  const cleaned = String(str).replace(/[$€£,\s]/g, "");
  if (!/^-?\d+(?:\.\d+)?$/.test(cleaned)) return null;
  return Math.round(Number(cleaned) * 100);
}

function cmFmtUsd(cents) {
  const neg = cents < 0;
  const abs = Math.abs(Math.round(cents));
  const dollars = Math.floor(abs / 100).toLocaleString("en-US");
  const rem = String(abs % 100).padStart(2, "0");
  return `${neg ? "-" : ""}$${dollars}.${rem}`;
}

function cmRoundTaxCents(baseCents, ratePct) {
  // Exact decimal ROUND_HALF_UP to the nearest cent: baseCents * ratePct / 100
  const rStr = String(ratePct).trim();
  const [rp, rf = ""] = rStr.split(".");
  const scale = 10n ** BigInt(rf.length);
  const rateInt = BigInt(rp + rf);
  const num = BigInt(Math.max(0, baseCents)) * rateInt;
  const den = 100n * scale;
  const q = num / den;
  const rem = num % den;
  return Number(rem * 2n >= den ? q + 1n : q);
}

function parseClaimItems(text) {
  const claimSec = /Customer's claim:\s*([\s\S]*?)(?=\n\s*\n|$)/i.exec(text)?.[1] || "";
  if (!claimSec) return null;
  const items = [];
  for (const m of claimSec.matchAll(/(\d+)\s*x\s+([^(\n;]+?)\s*\(([A-Z0-9-]{3,16})\)\s+at\s+\$([\d,]+\.\d{2})/gi)) {
    items.push({
      qty: Number(m[1]),
      name: m[2].trim(),
      sku: m[3].toUpperCase(),
      unitCents: cmCents(m[4]),
    });
  }
  const totalM = /Claimed\s+total\s+\$([\d,]+\.\d{2})/i.exec(claimSec);
  const authM = /authorization\s+([A-Z0-9-]{4,24})/i.exec(claimSec);
  return {
    items,
    claimedTotalCents: totalM ? cmCents(totalM[1]) : null,
    claimedAuth: authM ? authM[1] : null,
  };
}

function parseRegisterSection(text) {
  const hdrM = /\n([^\n]+?)\s+order\s+register,\s*orders\s+placed\s+([^\n;]+?)(?:;\s*snapshot\s+([^\n.]+))?\.[^\n]*\n([\s\S]+)$/i.exec(text);
  if (!hdrM) return null;
  const merchant = hdrM[1].trim();
  const windowStr = hdrM[2].trim();
  const snapshot = hdrM[3]?.trim() || null;
  const body = hdrM[4].trim();
  const lines = body.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const rows = [];

  for (const line of lines) {
    if (/^(?:\|?\s*Order\s+id\b|[-+| ]+$|Total\s+orders|Footer|Note:)/i.test(line)) continue;
    // Style 1: Line N: Order id=...; Placed=...; Total=$...; Status=...
    let m = /^Line\s+\d+:\s*Order\s+id=([^;]+);\s*Placed=([^;]+);\s*Total=\$([\d,]+\.\d{2});\s*Status=([a-z_ -]+)/i.exec(line);
    if (m) {
      rows.push({ orderId: m[1].trim(), placed: m[2].trim(), totalCents: cmCents(m[3]), status: m[4].trim().toLowerCase() });
      continue;
    }
    // Style 2: Markdown or ASCII pipe table
    if (line.includes("|")) {
      const cols = line.replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());
      if (cols.length >= 4 && /^\$[\d,]+\.\d{2}$/.test(cols[2])) {
        rows.push({ orderId: cols[0], placed: cols[1], totalCents: cmCents(cols[2]), status: cols[3].toLowerCase() });
      }
      continue;
    }
    // Style 3: CSV: id,placed,$total,status
    m = /^([^,]+),([^,]+),\$([\d,]+\.\d{2}),([a-z_ -]+)$/i.exec(line);
    if (m) {
      rows.push({ orderId: m[1].trim(), placed: m[2].trim(), totalCents: cmCents(m[3]), status: m[4].trim().toLowerCase() });
    }
  }
  return { merchant, windowStr, snapshot, rows };
}

function parseMerchantRecord(text) {
  const hdrM = /Merchant\s+record,\s*([^,\n]+),\s*order\s+(#?[A-Z0-9-]+),\s*placed\s+([^;\n]+);\s*record\s+snapshot\s+([^;\n]+);\s*amounts\s+in\s+([A-Z]{3})/i.exec(text);
  if (!hdrM) return null;
  const merchant = hdrM[1].trim();
  const orderId = hdrM[2].trim();
  const placed = hdrM[3].trim();
  const snapshot = hdrM[4].trim();
  const currency = hdrM[5].toUpperCase();

  const taxRuleLine = /Tax\s+rule:\s*([^\n]+)/i.exec(text)?.[1]?.trim() || "";
  const taxRateM = /([\d.]+)%\s*(?:sales\s+)?tax/i.exec(taxRuleLine);
  const taxRate = taxRateM ? Number(taxRateM[1]) : null;
  const shippingTaxed = /plus\s+shipping/i.test(taxRuleLine) && !/shipping\s+is\s+not\s+taxed/i.test(taxRuleLine);
  const afterDiscounts = !/before\s+discounts/i.test(taxRuleLine);

  const items = [];
  const recStart = text.indexOf(hdrM[0]);
  const recText = text.slice(recStart);
  const lines = recText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

  for (const line of lines) {
    if (/^(?:Merchant\s+record|Tax\s+rule|\|?\s*SKU\b|[-+| ]+$|Subtotal:|Payment:)/i.test(line)) continue;
    // Style 1: Line N: SKU=...; Item=...; Qty=...; Unit price=$...; Line total=$...
    let m = /^Line\s+\d+:\s*SKU=([^;]+);\s*Item=([^;]+);\s*Qty=(\d+);\s*Unit\s+price=\$([\d,]+\.\d{2});\s*Line\s+total=\$([\d,]+\.\d{2})/i.exec(line);
    if (m) {
      items.push({ sku: m[1].trim().toUpperCase(), name: m[2].trim(), qty: Number(m[3]), unitCents: cmCents(m[4]), lineCents: cmCents(m[5]) });
      continue;
    }
    // Style 2: Pipe table
    if (line.includes("|")) {
      const cols = line.replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());
      if (cols.length >= 5 && /^\d+$/.test(cols[2]) && /^\$[\d,]+\.\d{2}$/.test(cols[3])) {
        items.push({ sku: cols[0].toUpperCase(), name: cols[1], qty: Number(cols[2]), unitCents: cmCents(cols[3]), lineCents: cmCents(cols[4]) });
      }
      continue;
    }
    // Style 3: CSV (item description may contain commas, so anchor from start and end!)
    m = /^([A-Z0-9-]{3,16}),(.+),(\d+),\$([\d,]+\.\d{2}),\$([\d,]+\.\d{2})$/.exec(line);
    if (m) {
      items.push({ sku: m[1].trim().toUpperCase(), name: m[2].trim(), qty: Number(m[3]), unitCents: cmCents(m[4]), lineCents: cmCents(m[5]) });
    }
  }

  const subM = /Subtotal:\s*\$([\d,]+\.\d{2})/i.exec(recText);
  const discM = /Discount[^:]*:\s*-\$([\d,]+\.\d{2})/i.exec(recText);
  const shipM = /Shipping:\s*\$([\d,]+\.\d{2})/i.exec(recText);
  const taxM = /Tax\s*\(([\d.]+)%\):\s*\$([\d,]+\.\d{2})/i.exec(recText);
  const totM = /Record\s+total:\s*\$([\d,]+\.\d{2})/i.exec(recText);
  const payM = /Payment:\s*([^,\n]+),\s*authorization\s+([A-Z0-9-]+)\s+dated\s+(.+?),\s*authorized\s+amount\s+\$([\d,]+\.\d{2}),\s*status\s+([a-z_ -]+?)\.?$/im.exec(recText);

  return {
    merchant,
    orderId,
    placed,
    snapshot,
    currency,
    taxRuleLine,
    taxRate: taxRate ?? (taxM ? Number(taxM[1]) : 0),
    shippingTaxed,
    afterDiscounts,
    items,
    statedSubCents: subM ? cmCents(subM[1]) : null,
    discCents: discM ? cmCents(discM[1]) : 0,
    shipCents: shipM ? cmCents(shipM[1]) : 0,
    statedTaxCents: taxM ? cmCents(taxM[2]) : 0,
    statedTotCents: totM ? cmCents(totM[1]) : null,
    payment: payM ? {
      method: payM[1].trim(),
      auth: payM[2].trim(),
      dated: payM[3].trim(),
      authCents: cmCents(payM[4]),
      status: payM[5].trim().toLowerCase(),
    } : null,
  };
}

export const commerceOrder = defineMiner({
  intent: "COMMERCE_PURCHASE_VERIFY",
  params: ["order_id", "merchant"],
  cacheTtlMs: 180_000,
  persona: "an e-commerce payment and order-ledger auditor verifying purchase confirmation, line-item math, tax rules, payment authorization and merchant registers",
  guide: "Set `verified` to `true` ONLY when the order exists in the supplied ledger/receipt and its merchant, line items, tax, total cross-footing and captured payment authorization all hold (`false` when missing from register, cancelled/voided/refunded/pending/unpaid, shortfall in authorization, item/price/qty mismatch, wrong tax base, or arithmetic error). Report `order_id`, `status`, `amount` and `currency`.",
  fields: [
    S("order_id"),
    B("verified", "whether the purchase or order is confirmed and valid"),
    S("status"),
    N("amount"),
    S("currency"),
  ],
  words: 110,
  deadline: 12000,
  async run(input) {
    const text = input.text || "";
    const lead = text.split(/\n\s*\n/)[0] || text;
    const claim = parseClaimItems(text);

    // 1. Register snapshot check (phantom / missing order check)
    const reg = parseRegisterSection(text);
    if (reg) {
      const targetId = String(
        input.params.order_id
        || /\b(?:order|purchase)\s+(#?[A-Z0-9][A-Z0-9-]{3,28})\b/i.exec(lead)?.[1]
        || ""
      ).trim();
      const normId = (s) => String(s || "").trim().toUpperCase();
      const hit = reg.rows.find((r) => normId(r.orderId) === normId(targetId));
      const snapTag = reg.snapshot ? `, snapshot ${reg.snapshot}` : "";
      if (!hit) {
        const reason = `Order ${targetId} is not found in the ${reg.merchant} register${snapTag}: the snapshot lists ${reg.rows.length} orders from ${reg.windowStr} (counting order rows only), and ${targetId} is not among them, so no claimed items, total or payment authorization can be verified.`;
        return {
          direct: true,
          confidence: 0.98,
          reason,
          fields: {
            order_id: targetId,
            verified: false,
            status: "not_found",
            amount: claim?.claimedTotalCents != null ? Number((claim.claimedTotalCents / 100).toFixed(2)) : 0,
            currency: "USD",
          },
        };
      }
      const isCaptured = hit.status === "captured" || hit.status === "paid" || hit.status === "settled";
      const amtMatches = claim?.claimedTotalCents == null || claim.claimedTotalCents === hit.totalCents;
      const verified = isCaptured && amtMatches;
      const reason = `Order ${hit.orderId} is present in the ${reg.merchant} register${snapTag} (${reg.rows.length} orders from ${reg.windowStr}): placed ${hit.placed}, total ${cmFmtUsd(hit.totalCents)}, status ${hit.status}.${!isCaptured ? " Payment is not captured." : ""}${!amtMatches ? ` Record total ${cmFmtUsd(hit.totalCents)} differs from claimed ${cmFmtUsd(claim.claimedTotalCents)}.` : ""}`;
      return {
        direct: true,
        confidence: 0.98,
        reason,
        fields: {
          order_id: hit.orderId,
          verified,
          status: hit.status,
          amount: Number((hit.totalCents / 100).toFixed(2)),
          currency: "USD",
        },
      };
    }

    // 2. Full merchant record audit (line items, arithmetic, tax rule, payment authorization)
    const rec = parseMerchantRecord(text);
    if (rec && rec.items.length > 0 && rec.statedTotCents != null) {
      const issues = [];
      let sumItemsCents = 0;
      const lineExtErrors = [];
      for (const it of rec.items) {
        const expectedExt = it.qty * it.unitCents;
        sumItemsCents += expectedExt;
        if (it.lineCents !== expectedExt) {
          lineExtErrors.push(`${it.sku} extension is ${cmFmtUsd(it.lineCents)} vs ${it.qty} x ${cmFmtUsd(it.unitCents)} = ${cmFmtUsd(expectedExt)}`);
        }
      }
      if (lineExtErrors.length) issues.push(`line extension mismatch (${lineExtErrors.join("; ")})`);
      if (rec.statedSubCents != null && rec.statedSubCents !== sumItemsCents) {
        issues.push(`stated subtotal ${cmFmtUsd(rec.statedSubCents)} does not match sum of lines ${cmFmtUsd(sumItemsCents)}`);
      }

      const goodsCents = sumItemsCents;
      const netGoodsCents = rec.afterDiscounts ? (goodsCents - rec.discCents) : goodsCents;
      const taxBaseCents = netGoodsCents + (rec.shippingTaxed ? rec.shipCents : 0);
      const expectedTaxCents = cmRoundTaxCents(taxBaseCents, rec.taxRate);
      const expectedTotCents = goodsCents - rec.discCents + rec.shipCents + expectedTaxCents;
      const statedPlusStatedTaxCents = goodsCents - rec.discCents + rec.shipCents + rec.statedTaxCents;

      const isTaxQuestion = /\b(tax\s+base|correct\s+base|sales\s+tax|tax\s+amount|computed\s+on\s+the\s+correct\s+base|what\s+base\s+applies)\b/i.test(lead);
      const isArithQuestion = /\b(recompute\s+the\s+total|audit\s+the\s+arithmetic|what\s+should\s+the\s+total\s+be|does\s+the\s+stated\s+total\s+hold|extensions,\s+discount)\b/i.test(lead);
      const isPayQuestion = /\b(fully\s+paid|authorization\s+amount\s+and\s+status)\b/i.test(lead);

      // Compare claimed items vs record items
      const itemDiffs = [];
      if (claim?.items?.length) {
        const recBySku = new Map(rec.items.map((x) => [x.sku, x]));
        const clmBySku = new Map(claim.items.map((x) => [x.sku, x]));
        for (const [sku, ri] of recBySku) {
          const ci = clmBySku.get(sku);
          if (!ci) {
            itemDiffs.push(`record includes ${ri.qty} of ${sku} at ${cmFmtUsd(ri.unitCents)} not in customer's claim`);
          } else if (ci.qty !== ri.qty || ci.unitCents !== ri.unitCents) {
            itemDiffs.push(`${sku}: record shows ${ri.qty} units at ${cmFmtUsd(ri.unitCents)} versus ${ci.qty} at ${cmFmtUsd(ci.unitCents)} claimed`);
          }
        }
        for (const [sku, ci] of clmBySku) {
          if (!recBySku.has(sku)) {
            itemDiffs.push(`claimed ${ci.qty} of ${sku} at ${cmFmtUsd(ci.unitCents)} is missing from the record`);
          }
        }
      }

      const taxWrongBase = rec.statedTaxCents !== expectedTaxCents && rec.statedTotCents === statedPlusStatedTaxCents && rec.statedTotCents !== expectedTotCents;
      const totMismatch = rec.statedTotCents !== expectedTotCents && !taxWrongBase;
      const pay = rec.payment;
      const authStatusOk = pay ? (pay.status === "captured" || pay.status === "paid" || pay.status === "settled") : false;
      const authAmtOk = pay ? (pay.authCents === expectedTotCents) : false;

      // Identify specific arithmetic cause when stated total != expected total
      let arithExplain = "";
      if (totMismatch) {
        const diffCents = rec.statedTotCents - expectedTotCents;
        const absDiff = Math.abs(diffCents);
        const dupItem = rec.items.find((it) => it.lineCents === absDiff);
        if (diffCents > 0 && dupItem) {
          arithExplain = `the ${cmFmtUsd(absDiff)} gap equals the ${dupItem.sku} line extension added twice`;
        } else if (diffCents > 0 && rec.shipCents > 0 && absDiff === rec.shipCents) {
          arithExplain = `shipping of ${cmFmtUsd(rec.shipCents)} is counted twice`;
        } else if (diffCents > 0 && rec.discCents > 0 && absDiff === rec.discCents) {
          arithExplain = `the ${cmFmtUsd(rec.discCents)} discount was omitted from the total`;
        } else {
          arithExplain = `a ${cmFmtUsd(absDiff)} ${diffCents > 0 ? "overstatement" : "understatement"}`;
        }
      }

      const goodsDesc = `${cmFmtUsd(goodsCents)} goods${rec.discCents ? ` less ${cmFmtUsd(rec.discCents)} discount` : ""}${rec.shipCents ? ` plus ${cmFmtUsd(rec.shipCents)} shipping` : ""} and ${cmFmtUsd(expectedTaxCents)} tax`;
      const authDesc = pay ? `${pay.auth} (${pay.status} for ${cmFmtUsd(pay.authCents)})` : "no payment authorization";

      let verified = true;
      let reason = "";

      if (taxWrongBase) {
        verified = false;
        const diffCents = rec.statedTotCents - expectedTotCents;
        const baseDesc = rec.shippingTaxed
          ? `merchandise ${cmFmtUsd(goodsCents)}${rec.discCents ? ` less the ${cmFmtUsd(rec.discCents)} discount` : ""} plus ${cmFmtUsd(rec.shipCents)} shipping`
          : `merchandise ${cmFmtUsd(goodsCents)}${rec.discCents ? ` less the ${cmFmtUsd(rec.discCents)} discount` : ""} with shipping ${cmFmtUsd(rec.shipCents)} untaxed`;
        reason = `Order ${rec.orderId} at ${rec.merchant} taxes the wrong base: under the printed rule (${rec.taxRate}% on ${baseDesc}), the tax should be ${cmFmtUsd(expectedTaxCents)}, not the stated ${cmFmtUsd(rec.statedTaxCents)}. With the correct tax, the order total should be ${cmFmtUsd(expectedTotCents)}, not ${cmFmtUsd(rec.statedTotCents)} (a ${cmFmtUsd(Math.abs(diffCents))} difference); authorization ${authDesc}.`;
      } else if (totMismatch) {
        verified = false;
        const dir = rec.statedTotCents > expectedTotCents ? "overstates" : "understates";
        reason = `Order ${rec.orderId} at ${rec.merchant} ${dir} its total: recomputing ${goodsDesc} gives ${cmFmtUsd(expectedTotCents)}, not the stated ${cmFmtUsd(rec.statedTotCents)} (${arithExplain}); payment ${authDesc}.`;
      } else if (itemDiffs.length > 0) {
        verified = false;
        reason = `Order ${rec.orderId} at ${rec.merchant} does not match the customer's claim: ${itemDiffs.join("; ")}. The merchant record total is ${cmFmtUsd(rec.statedTotCents)} (${goodsDesc}) and payment ${authDesc}.`;
      } else if (pay && (!authStatusOk || !authAmtOk)) {
        verified = false;
        if (!authAmtOk) {
          const gap = expectedTotCents - pay.authCents;
          reason = `The payment authorization on order ${rec.orderId} at ${rec.merchant} falls short: ${pay.auth} authorizes ${cmFmtUsd(pay.authCents)} against the ${cmFmtUsd(expectedTotCents)} total (a ${cmFmtUsd(Math.abs(gap))} ${gap > 0 ? "shortfall" : "excess"}), and its status is ${pay.status}${!authStatusOk ? ", not captured" : ""}.`;
        } else {
          reason = `Order ${rec.orderId} at ${rec.merchant} is not yet paid: ${pay.auth} authorizes ${cmFmtUsd(pay.authCents)} against the ${cmFmtUsd(expectedTotCents)} total, but the payment status is ${pay.status}, not captured, so no charge has settled.`;
        }
      } else if (isTaxQuestion && rec.statedTaxCents !== expectedTaxCents) {
        verified = false;
        reason = `Tax on order ${rec.orderId} at ${rec.merchant} differs from the printed rule: expected ${cmFmtUsd(expectedTaxCents)} at ${rec.taxRate}% vs stated ${cmFmtUsd(rec.statedTaxCents)}, while the order total ties to ${cmFmtUsd(expectedTotCents)} under ${authDesc}.`;
      } else {
        verified = true;
        const capPart = pay ? `, with a captured charge of ${cmFmtUsd(pay.authCents)} under ${pay.auth}` : "";
        if (isArithQuestion) {
          reason = `Order ${rec.orderId} at ${rec.merchant} ties out: ${goodsDesc} give the stated total ${cmFmtUsd(expectedTotCents)}${capPart}.`;
        } else if (isPayQuestion) {
          reason = `Order ${rec.orderId} at ${rec.merchant} is fully paid: the total recomputes to ${cmFmtUsd(expectedTotCents)}${pay ? ` and ${pay.auth} shows a captured charge of ${cmFmtUsd(pay.authCents)}` : ""}.`;
        } else {
          reason = `Order ${rec.orderId} at ${rec.merchant} checks out and confirms the claim: all ${rec.items.length} line items match the record, ${goodsDesc} recompute to ${cmFmtUsd(expectedTotCents)}${pay ? `, and payment ${pay.auth} is captured for ${cmFmtUsd(pay.authCents)}` : ""}.`;
        }
      }

      return {
        direct: true,
        confidence: 0.98,
        reason,
        fields: {
          order_id: rec.orderId,
          verified,
          status: pay?.status || (verified ? "captured" : "mismatch"),
          amount: Number((expectedTotCents / 100).toFixed(2)),
          currency: rec.currency,
        },
        extra: {
          verdict: verified ? "verified" : "unverified",
          stated_total: Number((rec.statedTotCents / 100).toFixed(2)),
          computed_total: Number((expectedTotCents / 100).toFixed(2)),
          computed_tax: Number((expectedTaxCents / 100).toFixed(2)),
          authorization: pay?.auth || null,
        },
      };
    }

    // 3. Fallback for unstructured / simple commerce prompts
    const ordId = String(input.params.order_id || /\b(?:order|ord|purchase|receipt)\s*[#:= -]?\s*([A-Z0-9][A-Z0-9\-_]{3,28})\b/i.exec(text)?.[1] || "").trim();
    const amtM = /(?:total|amount|paid|charged)\s*[:=]?\s*(?:([$€£])\s*(\d[\d,]*(?:\.\d+)?)|(\d[\d,]*(?:\.\d+)?)\s*(USD|EUR|GBP|CAD|AUD))/i.exec(text);
    const symMap = { $: "USD", "€": "EUR", "£": "GBP" };
    const fields = {};
    if (ordId) fields.order_id = ordId;
    if (amtM) {
      fields.amount = Number((amtM[2] || amtM[3]).replace(/,/g, ""));
      fields.currency = amtM[4] ? amtM[4].toUpperCase() : (symMap[amtM[1]] || "USD");
    }
    return { facts: [], fields };
  },
  finish(out) {
    if (typeof out.verified !== "boolean") {
      out.verified = !/\b(not\s+found|unverified|unconfirmed|cancelled|canceled|voided|declined|failed|mismatch|refunded|chargeback|shortfall|pending)\b/i.test(`${out.status || ""} ${out.reason || ""}`);
    }
    out.verdict = out.verified ? "verified" : "unverified";
  },
});

// ============================================================================
// 17. TRAVEL_TRANSIT_LOCK_GENERAL (/transit-lock -> asuraproof-transit-lock)
// Canonical REQ: booking | Canonical RES: route, locked (SCORED bool), price, currency, expires_at
// ============================================================================
export const transitLock = defineMiner({
  intent: "TRAVEL_TRANSIT_LOCK",
  params: ["booking", "route"],
  persona: "a GDS airline/rail ticketing and PNR hold auditor verifying whether fare/seat locks remain active or have expired",
  guide: "Compare the fare/seat lock `expires_at` timestamp and PNR status (`HK`/`TK` confirmed vs `HX`/`UC`/`NO`/`XX` cancelled/expired) against the reference check time in the prompt. Set `locked` to `true` only when the booking/fare hold is active and unexpired (`false` when expired, released, cancelled or unheld).",
  fields: [
    S("route"),
    B("locked", "whether the fare, seat or booking hold is currently locked and confirmed"),
    N("price"),
    S("currency"),
    S("expires_at"),
  ],
  words: 95,
  deadline: 12000,
  async run(input) {
    const text = `${input.params.booking || ""} ${input.params.route || ""} ${input.text}`.trim();
    const facts = [];
    const isoTimes = [...text.matchAll(/\b(20\d{2}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?(?:Z|[+-]\d{2}:?\d{2})?)\b/g)].map((m) => m[1]);
    const routeM = /\b([A-Z]{3}\s*(?:->|-|to|\/)\s*[A-Z]{3})\b/.exec(text);
    const pxM = /(?:([$€£])\s*(\d[\d,]*(?:\.\d+)?)|(\d[\d,]*(?:\.\d+)?)\s*(USD|EUR|GBP|CAD|AUD))/i.exec(text);
    const symMap = { $: "USD", "€": "EUR", "£": "GBP" };
    const route = routeM ? routeM[1] : (input.params.booking || input.params.route || undefined);
    const price = pxM ? Number((pxM[2] || pxM[3]).replace(/,/g, "")) : undefined;
    const currency = pxM ? (pxM[4] ? pxM[4].toUpperCase() : (symMap[pxM[1]] || "USD")) : undefined;

    if (isoTimes.length >= 2) {
      const t0 = Date.parse(isoTimes[0]), t1 = Date.parse(isoTimes[1]);
      if (isFinite(t0) && isFinite(t1)) {
        facts.push(`Parsed timestamps: first=${isoTimes[0]} (${t0}), second=${isoTimes[1]} (${t1}), delta_minutes=${((t1 - t0) / 60000).toFixed(1)}.`);
      }
    }
    const expM = /\b(?:expires?(?:_at)?|valid\s+until|hold\s+until|deadline)[:\s]+(20\d{2}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?(?:Z|[+-]\d{2}:?\d{2})?)/i.exec(text);
    const nowM = /\b(?:checked?_at|current\s+time|as\s+of|checked\s+at|now)[:\s]+(20\d{2}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?(?:Z|[+-]\d{2}:?\d{2})?)/i.exec(text);
    const hasCancelledPnr = /\b(?:HX|UC|NO|XX|UN)\b|cancelled|canceled|released|voided/i.test(text);
    if (expM && nowM) {
      const expT = Date.parse(expM[1]), nowT = Date.parse(nowM[1]);
      if (isFinite(expT) && isFinite(nowT)) {
        const locked = !hasCancelledPnr && expT > nowT;
        return {
          direct: true,
          confidence: 0.97,
          reason: `Fare/seat hold${route ? ` for ${route}` : ""} expires at ${expM[1]} vs check time ${nowM[1]} (${locked ? "active and locked" : hasCancelledPnr ? "cancelled/released" : "expired"}).`,
          fields: {
            ...(route ? { route } : {}),
            locked,
            ...(price !== undefined ? { price, currency } : {}),
            expires_at: expM[1],
          },
        };
      }
    }
    return {
      facts,
      fields: {
        ...(route ? { route } : {}),
        ...(price !== undefined ? { price, currency } : {}),
        ...(expM ? { expires_at: expM[1] } : {}),
      },
    };
  },
  finish(out) {
    if (typeof out.locked !== "boolean") {
      out.locked = !/\b(expired|unlocked|released|cancelled|canceled|lapsed|void)\b/i.test(out.reason || "");
    }
    out.verdict = out.locked ? "locked" : "expired";
  },
});

// ============================================================================
// 18. SOCIAL_BOT_DETECTION_GENERAL (/bot-detector -> asuraproof-bot-detector)
// Canonical REQ: account | Canonical RES: account, verdict (bot|likely_bot|inconclusive|likely_human|human), bot_score (0..1), signals
// ============================================================================
export const botDetector = defineMiner({
  intent: "SOCIAL_BOT_DETECTION",
  params: ["account", "handle", "username"],
  persona: "a platform trust-and-safety investigator detecting automated bots across Wikipedia, GitHub, Bluesky and behavioral telemetry",
  guide: "Set `verdict` to `bot` (>=0.80), `likely_bot` (0.60-0.79), `inconclusive` (0.40-0.59), `likely_human` (0.20-0.39) or `human` (<0.20) with `bot_score` in [0, 1] and concrete `signals` (official bot flag, 24/7 sub-second posting intervals, high URL/repost ratio, zero circadian pause vs irregular human replies).",
  fields: [
    S("account"),
    E("verdict", ["bot", "likely_bot", "inconclusive", "likely_human", "human"]),
    N("bot_score", "0 to 1"),
    L("signals"),
  ],
  words: 100,
  deadline: 14000,
  async run(input) {
    const rawAcc = String(input.params.account || input.params.handle || input.params.username || "").trim();
    const text = `${rawAcc} ${input.text}`.trim();
    const facts = [], sources = [], signals = [];

    // 1. Wikipedia usergroup check if Wikipedia user is named
    const wikiUserM = /(?:wikipedia|wikimedia|enwiki|User:)[:/\s]+([A-Za-z0-9_ -]{2,50}?)(?:[.,;?\n]|$)/i.exec(text);
    if (wikiUserM || /bot\b/i.test(rawAcc)) {
      const uname = (wikiUserM ? wikiUserM[1] : rawAcc).trim();
      if (uname && !/\s{2}/.test(uname)) {
        const wu = await cached(`ap:wku:${uname.toLowerCase()}`, 1800e3, () => getJson(`https://en.wikipedia.org/w/api.php?action=query&list=users&ususers=${enc(uname)}&usprop=groups|editcount|registration&format=json&origin=*`, { timeout: 5000, retries: 0 })).catch(() => null);
        const u = wu?.query?.users?.[0];
        if (u && u.userid !== undefined) {
          const isBotGroup = (u.groups || []).includes("bot");
          facts.push(`English Wikipedia user "${u.name}": editcount=${u.editcount}, registered=${u.registration || "early"}, groups=[${(u.groups || []).join(", ")}], official_bot_flag=${isBotGroup}.`);
          sources.push(`https://en.wikipedia.org/wiki/User:${enc(u.name)}`);
          if (isBotGroup) {
            signals.push(`Official Wikipedia 'bot' usergroup flag (${u.editcount} edits)`);
            return { direct: true, reason: `Wikipedia account "${u.name}" is a confirmed automated bot (verdict: bot, bot_score: 0.99), holding the official 'bot' usergroup flag with ${u.editcount} edits.`, confidence: 0.99, sources, fields: { account: u.name, verdict: "bot", bot_score: 0.99, signals } };
          }
        }
      }
    }

    // 2. GitHub user type check if GitHub account is referenced
    const ghM = /(?:github\.com\/|github\s+(?:user|account)\s+)([A-Za-z0-9-]+(?:\[bot\])?)/i.exec(text);
    if (ghM) {
      const login = ghM[1].replace(/\[bot\]$/i, "");
      const gu = await cached(`ap:ghu:${login.toLowerCase()}`, 1800e3, () => getJson(`https://api.github.com/users/${enc(login)}`, { timeout: 5000, retries: 0 })).catch(() => null);
      if (gu?.login) {
        const isBot = gu.type === "Bot" || /\[bot\]/i.test(ghM[1]);
        facts.push(`GitHub account "${gu.login}": type=${gu.type}, followers=${gu.followers}, public_repos=${gu.public_repos}, created_at=${gu.created_at}.`);
        sources.push(gu.html_url || `https://github.com/${gu.login}`);
        if (isBot) {
          signals.push(`GitHub account type is officially "Bot"`);
          return { direct: true, reason: `GitHub account "${gu.login}" has official type="Bot" (verdict: bot, bot_score: 0.99).`, confidence: 0.99, sources, fields: { account: gu.login, verdict: "bot", bot_score: 0.99, signals } };
        }
      }
    }

    return { facts, sources, fields: { account: rawAcc || clip(input.text, 60) } };
  },
  finish(out) {
    if (out.bot_score !== undefined) {
      out.bot_score = Number(Math.max(0, Math.min(1, out.bot_score)).toFixed(4));
    } else {
      out.bot_score = { bot: 0.93, likely_bot: 0.72, inconclusive: 0.50, likely_human: 0.25, human: 0.08 }[out.verdict] ?? 0.50;
    }
    if (!out.verdict) {
      const s = out.bot_score;
      out.verdict = s >= 0.80 ? "bot" : s >= 0.60 ? "likely_bot" : s >= 0.40 ? "inconclusive" : s >= 0.20 ? "likely_human" : "human";
    }
    if (!Array.isArray(out.signals)) out.signals = [];
  },
});

// ============================================================================
// 19. TEXT_AUTHENTICITY_CHECK_GENERAL (/text-auth -> asuraproof-text-auth)
// Canonical REQ: text | Canonical RES: verdict (Authentic|Likely authentic|Likely fabricated|Fabricated|Unverifiable), reasons, confidence
// ============================================================================
async function searchWikiProject(host, phrase) {
  const u = `https://${host}/w/api.php?action=query&list=search&srsearch=${enc(`"${phrase}"`)}&srlimit=3&format=json&origin=*`;
  const d = await cached(`ap:ws:${host}:${phrase.toLowerCase()}`, 3600e3, () => getJson(u, { timeout: 5500, retries: 0 })).catch(() => null);
  return (d?.query?.search || []).map((x) => ({
    title: x.title,
    snippet: String(x.snippet || "").replace(/<[^>]+>/g, "").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim(),
    url: `https://${host}/wiki/${enc(x.title.replace(/ /g, "_"))}`,
  }));
}

export const textAuth = defineMiner({
  intent: "TEXT_AUTHENTICITY_CHECK",
  params: ["text"],
  persona: "a forensic text-provenance and fact-verification analyst judging whether a quotation, citation, press release, review or written passage is authentic, misattributed or fabricated",
  guide: `Judge the supplied text rigorously across both external archival evidence and internal forensic consistency:
- For quotations or attributed statements, verify who actually wrote or spoke the words using Wikiquote, Wikisource and Wikipedia evidence: any quote listed under "Misattributed", "Disputed" or absent from primary records while attributed to a famous figure is \`Fabricated\` or \`Likely fabricated\`; verbatim primary-source matches are \`Authentic\`.
- For academic citations, DOIs, RFCs, statutes or named studies, check Crossref/OpenAlex records: non-existent DOIs, invented journal issues or mismatched authors/years are \`Fabricated\`.
- For essays, customer reviews, press releases, letters or passages without a famous quote, inspect internal consistency, anachronisms (dates, technologies, prices or titles that did not exist at the stated time), impossible numerical claims, templated synthetic filler versus grounded specific detail, and named-entity accuracy: mark clearly genuine grounded writing \`Authentic\` or \`Likely authentic\`, internally contradictory or anachronistic passages \`Fabricated\` or \`Likely fabricated\`, and reserve \`Unverifiable\` strictly when a passage contains no checkable claims or signals either way.
Provide concrete \`reasons\` (short specific strings) and calibrated \`confidence\` (0 to 1).`,
  fields: [
    E("verdict", ["Authentic", "Likely authentic", "Likely fabricated", "Fabricated", "Unverifiable"]),
    L("reasons"),
    N("confidence", "0 to 1"),
  ],
  words: 135,
  deadline: 16000,
  async run(input) {
    const text = input.text;
    const rawPassage = input.params.text || text;
    const facts = [], sources = [];
    const quoted = /["\u201c\u201d]([^"\u201c\u201d]{12,240})["\u201c\u201d]/.exec(text)?.[1]
      || (rawPassage.length < 280 ? rawPassage.replace(/^(?:is this|did|who said|verify\s+(?:whether|quote|text)|check\s+authenticity[^:]*)\s*:?\s*/i, "") : "");
    if (quoted && quoted.trim().split(/\s+/).length >= 4) {
      const phrase = quoted.trim().split(/\s+/).slice(0, 10).join(" ").replace(/[",]/g, "");
      const [wq, ws, wp] = await Promise.all([
        searchWikiProject("en.wikiquote.org", phrase),
        searchWikiProject("en.wikisource.org", phrase),
        searchWikiProject("en.wikipedia.org", phrase),
      ]);
      if (wq.length) {
        facts.push(`Wikiquote phrase search ("${clip(phrase, 80)}"): ${wq.map((x) => `"${x.title}" (${clip(x.snippet, 220)})`).join(" | ")}.`);
        sources.push(wq[0].url);
      } else {
        facts.push(`Wikiquote has no page containing the exact opening phrase "${clip(phrase, 80)}".`);
      }
      if (ws.length) { facts.push(`Wikisource matches: ${ws.map((x) => `"${x.title}" (${clip(x.snippet, 200)})`).join(" | ")}.`); sources.push(ws[0].url); }
      if (wp.length) { facts.push(`Wikipedia phrase matches: ${wp.map((x) => `"${x.title}" (${clip(x.snippet, 200)})`).join(" | ")}.`); sources.push(wp[0].url); }
    }
    const entityM = /\b(?:attributed to|by|from|said by|wrote|author(?:ed)? by)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z.]+){0,3})/.exec(text);
    if (entityM) {
      const ent = entityM[1].trim();
      const [wqPerson, wpPerson] = await Promise.all([
        cached(`ap:wqp:${ent.toLowerCase()}`, 3600e3, () => getJson(`https://en.wikiquote.org/api/rest_v1/page/summary/${enc(ent.replace(/ /g, "_"))}`, { timeout: 4500, retries: 0 })).catch(() => null),
        cached(`ap:wpp:${ent.toLowerCase()}`, 3600e3, () => getJson(`https://en.wikipedia.org/api/rest_v1/page/summary/${enc(ent.replace(/ /g, "_"))}`, { timeout: 4500, retries: 0 })).catch(() => null),
      ]);
      if (wpPerson?.extract) {
        facts.push(`Wikipedia biography for ${wpPerson.title}: ${clip(wpPerson.extract, 320)}`);
        if (wpPerson.content_urls?.desktop?.page) sources.push(wpPerson.content_urls.desktop.page);
      }
      if (wqPerson?.extract) {
        facts.push(`Wikiquote summary for ${wqPerson.title}: ${clip(wqPerson.extract, 240)}`);
      }
    }
    const doi = /\b(10\.\d{4,9}\/[^\s"'<>.,;)]+)/.exec(text)?.[1];
    if (doi) {
      const cr = await cached(`ap:cr:${doi}`, 3600e3, () => getJson(`https://api.crossref.org/works/${enc(doi)}`, { timeout: 6000, retries: 0 })).catch(() => null);
      if (cr?.message) {
        const authors = (cr.message.author || []).slice(0, 3).map((a) => a.family || a.name).filter(Boolean).join(", ");
        facts.push(`Crossref verified DOI ${doi}: title "${(cr.message.title || [])[0]}"${authors ? ` by ${authors}` : ""}, published ${(cr.message.issued?.["date-parts"] || [[]])[0].join("-")}.`);
        sources.push(`https://doi.org/${doi}`);
      } else {
        facts.push(`Crossref holds NO record for DOI ${doi} (unregistered or fabricated DOI).`);
      }
    }
    const rfcM = /\bRFC\s*(\d{3,5})\b/i.exec(text);
    if (rfcM) {
      const rfc = await cached(`ap:rfc:${rfcM[1]}`, 3600e3, () => getJson(`https://datatracker.ietf.org/doc/rfc${rfcM[1]}/doc.json`, { timeout: 5000, retries: 0 })).catch(() => null);
      if (rfc?.title) {
        facts.push(`IETF Datatracker RFC ${rfcM[1]}: "${rfc.title}" (${rfc.std_level || "RFC"}).`);
        sources.push(`https://www.rfc-editor.org/rfc/rfc${rfcM[1]}`);
      } else {
        facts.push(`IETF Datatracker has no published RFC ${rfcM[1]}.`);
      }
    }
    return { facts, sources };
  },
  finish(out, { reason }) {
    if (!out.verdict) out.verdict = "Unverifiable";
    if (!Array.isArray(out.reasons) || !out.reasons.length) out.reasons = [clip(reason, 160)];
  },
});

// ============================================================================
// 20. MEDIA_AUTHENTICITY_CHECK_GENERAL (/media-auth -> asuraproof-media-auth)
// Canonical REQ: media_url | Canonical RES: verdict (Authentic|Likely authentic|Manipulated|Likely manipulated|Synthetic|Inconclusive), confidence, evidence, summary
// ============================================================================
async function commonsFileInfo(url) {
  if (!/wikimedia\.org|wikipedia\.org/i.test(url)) return null;
  const wf = /(?:\/wiki\/|[?&]title=)File:([^/?#&]+)/i.exec(url);
  const df = /\/([^/?#]+\.(?:jpe?g|png|webp|gif|svg|tiff?|mp4|webm|og[gv]|opus|flac|mp3|wav))(?:\?|$)/i.exec(url);
  const raw = wf ? wf[1] : df ? df[1] : "";
  if (!raw) return null;
  const fn = decodeURIComponent(raw).replace(/^File:/i, "").replace(/^\d+px-/, "").replace(/_/g, " ").trim();
  const d = await cached(`ap:wmc:${fn}`, 1800e3, () => getJson(`https://commons.wikimedia.org/w/api.php?action=query&titles=File:${enc(fn)}&prop=imageinfo|categories&cllimit=20&iiprop=timestamp|user|url|sha1|size|mime|extmetadata&format=json&origin=*`, { timeout: 5500, retries: 0 })).catch(() => null);
  const page = Object.values(d?.query?.pages || {})[0];
  const ii = page?.imageinfo?.[0];
  if (!ii) return null;
  const cats = (page?.categories || []).map((c) => String(c.title || "").replace(/^Category:/i, ""));
  const ext = ii.extmetadata || {};
  const clean = (v) => String(v?.value || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  return {
    fact: `Wikimedia Commons "File:${fn}": uploaded ${ii.timestamp} by ${ii.user}, ${ii.size} bytes, MIME ${ii.mime}, SHA-1 ${ii.sha1}${ext.DateTimeOriginal ? `, DateTimeOriginal="${clean(ext.DateTimeOriginal)}"` : ""}${ext.Artist ? `, Artist="${clip(clean(ext.Artist), 80)}"` : ""}${cats.length ? `, Categories=[${cats.slice(0, 10).join("; ")}]` : ""}.`,
    originalUrl: ii.url || "",
  };
}

function inspectBinaryHeader(buf, ct) {
  if (buf.length < 12) return { mime: null, kind: "unknown", notes: [] };
  if (buf[0] === 0xff && buf[1] === 0xd8) {
    const latin = buf.subarray(0, Math.min(buf.length, 65536)).toString("latin1");
    return { mime: "image/jpeg", kind: "image", notes: [`JPEG container, EXIF=${latin.includes("Exif")}, XMP=${latin.includes("ns.adobe.com/xap")}, C2PA=${/c2pa|jumb/i.test(latin)}`] };
  }
  if (buf.subarray(1, 4).toString("ascii") === "PNG") {
    const notes = [`PNG container ${buf.readUInt32BE(16)}x${buf.readUInt32BE(20)} px`];
    let off = 8;
    while (off + 12 <= buf.length) {
      const len = buf.readUInt32BE(off);
      const ty = buf.subarray(off + 4, off + 8).toString("ascii");
      if (off + 12 + len > buf.length) break;
      const chunk = buf.subarray(off + 8, off + 8 + len);
      if ((ty === "tEXt" || ty === "iTXt") && len < 16384) notes.push(`${ty}: ${clip(chunk.toString("latin1").replace(/\0+/g, ": "), 160)}`);
      if (ty === "zTXt" && len > 2 && len < 32768) {
        const nul = chunk.indexOf(0);
        if (nul > 0 && chunk[nul + 1] === 0) {
          try { notes.push(`zTXt[${chunk.subarray(0, nul).toString("latin1")}]: ${clip(zlib.inflateSync(chunk.subarray(nul + 2)).toString("utf8"), 160)}`); } catch { /* skip */ }
        }
      }
      if (ty === "caBX" || ty === "jumb") notes.push("C2PA Content Credentials chunk present");
      if (ty === "IEND") break;
      off += 12 + len;
    }
    return { mime: "image/png", kind: "image", notes };
  }
  if (buf.subarray(0, 4).toString("ascii") === "RIFF" && buf.subarray(8, 12).toString("ascii") === "WEBP") {
    return { mime: "image/webp", kind: "image", notes: ["WebP container"] };
  }
  if (buf.subarray(4, 8).toString("ascii") === "ftyp") {
    return { mime: "video/mp4", kind: "video", notes: [`ISO-BMFF (${buf.subarray(8, 12).toString("ascii").trim()}) container`] };
  }
  if (buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) {
    return { mime: "video/webm", kind: "video", notes: ["WebM/Matroska container"] };
  }
  return { mime: /^image\//.test(ct) ? ct.split(";")[0] : null, kind: "unknown", notes: [] };
}

export const mediaAuth = defineMiner({
  intent: "MEDIA_AUTHENTICITY_CHECK",
  params: ["media_url", "url"],
  cacheTtlMs: 300_000,
  persona: "a digital media provenance and C2PA forensics investigator checking images, videos, audio, SHA-256 chain-of-custody and archival records",
  guide: "Set `verdict` strictly from verifiable provenance: `Authentic`/`Likely authentic` when archival Commons metadata/EXIF/C2PA hash chain matches untouched capture; `Synthetic`/`Manipulated` when AI-generation tags, CGI/3D render tags (e.g. POV-Ray, Blender, Midjourney, DALL-E, Stable Diffusion), tampered SHA-256/PTS jumps or spliced metadata appear; `Inconclusive` (with confidence <= 0.50) whenever no cryptographic proof or binary/provenance record can confirm authenticity. Never fabricate EXIF, C2PA or edit history.",
  fields: [
    E("verdict", ["Authentic", "Likely authentic", "Manipulated", "Likely manipulated", "Synthetic", "Inconclusive"]),
    N("confidence", "0 to 1"),
    L("evidence"),
    S("summary"),
  ],
  words: 120,
  deadline: 14000,
  async run(input, ctx) {
    const rawU = input.params.media_url || input.params.url || findUrls(input.text)[0] || "";
    const facts = [], sources = [], evidence = [];
    const hashes = [...input.text.matchAll(/\b([0-9a-fA-F]{64})\b/g)].map((m) => m[1].toLowerCase());
    let deterministicVerdict = null;
    if (hashes.length >= 2) {
      const match = hashes[0] === hashes[1];
      facts.push(`Inline SHA-256 comparison: ${match ? "EXACT MATCH (untampered)" : "MISMATCH (altered/tampered bytes)"}.`);
      evidence.push(`SHA-256 match=${match}`);
      if (!match) deterministicVerdict = "Manipulated";
    }
    if (rawU) {
      const wmc = await commonsFileInfo(rawU);
      let hasDefinitiveMeta = false;
      if (wmc?.fact) {
        facts.push(wmc.fact);
        evidence.push(clip(wmc.fact, 180));
        if (/AI[- ]generated|Midjourney|DALL-E|Stable\s*Diffusion|ComfyUI|Adobe\s*Firefly/i.test(wmc.fact)) {
          facts.push("Wikimedia Commons metadata/categories explicitly identify this file as AI-generated / synthetic.");
          deterministicVerdict = "Synthetic";
          hasDefinitiveMeta = true;
        } else if (/POV-Ray|Blender|Cinema\s*4D|computer[- ]generated|rendered\s+in/i.test(wmc.fact)) {
          facts.push("Wikimedia Commons metadata identifies this file as a computer-generated (CGI) render rather than a camera capture.");
          deterministicVerdict = "Synthetic";
          hasDefinitiveMeta = true;
        } else if (/Canon|Nikon|Sony|Fujifilm|Leica|Hasselblad|iPhone|Pixel|EXIF|photograph|camera/i.test(wmc.fact)) {
          hasDefinitiveMeta = true;
        }
      }
      const fetchTarget = wmc?.originalUrl || rawU;
      try {
        const res = await fetch(fetchTarget, { headers: { "user-agent": /wikimedia|wikipedia/i.test(fetchTarget) ? UA : BROWSER_UA }, signal: AbortSignal.timeout(5500) });
        const ct = res.headers.get("content-type") || "";
        if (res.ok) {
          const buf = Buffer.from((await res.arrayBuffer()).slice(0, 4_000_000));
          sources.push(res.url || fetchTarget);
          if (/^(?:text\/html|application\/json|text\/plain)/i.test(ct) && buf[0] !== 0xff && buf.subarray(1, 4).toString("ascii") !== "PNG") {
            const doc = stripHtmlToText(buf.toString("utf8"));
            facts.push(`Fetched metadata page (${res.url || fetchTarget}${doc.title ? `, "${doc.title}"` : ""}): ${clip(doc.text, 2200)}`);
            evidence.push(`Provenance document "${clip(doc.title || fetchTarget, 120)}"`);
          } else {
            const sha = crypto.createHash("sha256").update(buf).digest("hex");
            const parsed = inspectBinaryHeader(buf, ct);
            facts.push(`Binary artifact (${buf.length} bytes, ${parsed.mime || ct}, SHA-256 ${sha}): ${parsed.notes.join("; ")}.`);
            evidence.push(`SHA-256 ${sha.slice(0, 16)}... (${parsed.mime || ct})`, ...parsed.notes);
            if (hashes.length === 1) {
              const match = hashes[0] === sha;
              facts.push(`Expected SHA-256 vs fetched artifact SHA-256: ${match ? "EXACT MATCH (untampered)" : "MISMATCH (tampered/altered bytes)"}.`);
              evidence.push(`Fetched SHA-256 match=${match}`);
              deterministicVerdict = match ? "Authentic" : "Manipulated";
              hasDefinitiveMeta = true;
            }
            const notesStr = parsed.notes.join(" ");
            if (/AI|Midjourney|DALL-E|Stable\s*Diffusion|ComfyUI|POV-Ray|Blender/i.test(notesStr)) {
              deterministicVerdict = "Synthetic";
              hasDefinitiveMeta = true;
            }
            // Only invoke slow VLM when binary + archival metadata didn't already establish provenance
            if (!hasDefinitiveMeta && parsed.kind === "image" && parsed.mime && allowModel(ctx.ip || "x")) {
              const vlm = await inspectImageVlm(parsed.mime, buf, `Examine this image and metadata (${facts.join(" | ").slice(0, 400)}) for AI synthesis, manipulation or authentic camera/archival provenance. Reply in 2 factual sentences. Request: ${clip(input.text, 300)}`);
              if (vlm) { facts.push(`Visual inspection: ${vlm}`); evidence.push(clip(vlm, 180)); }
            }
          }
        }
      } catch (e) {
        facts.push(`Fetch of ${fetchTarget} failed: ${String(e?.message || e).slice(0, 60)}.`);
      }
    }
    if (deterministicVerdict && facts.length) {
      const summary = `${deterministicVerdict}: ${facts.slice(0, 3).join(" ")}`;
      return {
        direct: true,
        confidence: 0.95,
        reason: summary,
        sources,
        fields: { verdict: deterministicVerdict, confidence: 0.95, evidence: evidence.slice(0, 8), summary: clip(summary, 280) },
      };
    }
    return { facts, sources, fields: evidence.length ? { evidence: evidence.slice(0, 8) } : {} };
  },
  finish(out, { reason }) {
    if (!out.verdict) out.verdict = "Inconclusive";
    if (!Array.isArray(out.evidence) || !out.evidence.length) out.evidence = [clip(reason, 160)];
  },
});
