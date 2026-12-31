// Wave F high-precision routes targeting 18 non-Rank-1 Intents:
// 51. CRYPTO_PRICE_USD (/cryptoprice)
// 52. STOCK_PRICE_US_EQUITY (/stockprice)
// 53. FX_NOW_CAD (/fxcad)
// 54. LIQUIDITY_DEPTH_VERIFY_GENERAL (/liqdepth)
// 55. VESSEL_TELEMETRY_VERIFY_GENERAL (/vessel)
// 56. MINING_HASHPRICE_VERIFY_GENERAL (/hashprice)
// 57. EVENT_OUTCOME_RESOLUTION_GENERAL (/eventoutcome)
// 58. WEATHER_FORECAST_GENERAL (/forecast)
// 59. WEATHER_FORECAST_VERIFY_GENERAL (/wxverify)
// 60. IP_GEOLOCATION_GENERAL (/ipgeo)
// 61. VULNERABILITY_TRIAGE_GENERAL (/vulntriage)
// 62. URL_SAFE_GENERAL (/urlsafe)
// 63. THREAT_INTELLIGENCE_INDICATOR (/threatioc)
// 64. MALWARE_DETECTION_HASH (/malwarehash)
// 65. SENTIMENT_ANALYSIS_GENERAL (/sentiment)
// 66. CRYPTO_YIELD_RATE_GENERAL (/yieldrate)
// 67. EMAIL_SECURITY_GENERAL (/emailsec)
// 68. OPTIMAL_EXECUTION_ROUTE_GENERAL (/swaproute)

import { makeRoute, S, N, I, B, L, E, findDates, findUrls, findIps, findDomains, findAddresses, clip, today } from "../engine.mjs";
import { getJson, postJson, cached, fmtNum, fmtInt, UA } from "../util.mjs";
import { getText } from "./kit.mjs";

const enc = encodeURIComponent;

function medianNum(xs) {
  const s = xs.filter((x) => typeof x === "number" && isFinite(x) && x > 0).sort((a, b) => a - b);
  if (!s.length) return null;
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

function addDaysIso(isoDate, days) {
  const ms = Date.parse(`${isoDate}T00:00:00Z`);
  return isFinite(ms) ? new Date(ms + days * 86400e3).toISOString().slice(0, 10) : isoDate;
}

const WMO_TEXT = {
  0: "Clear sky", 1: "Mainly clear", 2: "Partly cloudy", 3: "Overcast",
  45: "Fog", 48: "Depositing rime fog", 51: "Light drizzle", 53: "Moderate drizzle", 55: "Dense drizzle",
  61: "Slight rain", 63: "Moderate rain", 65: "Heavy rain", 66: "Light freezing rain", 67: "Heavy freezing rain",
  71: "Slight snowfall", 73: "Moderate snowfall", 75: "Heavy snowfall", 77: "Snow grains",
  80: "Slight rain showers", 81: "Moderate rain showers", 82: "Violent rain showers",
  85: "Slight snow showers", 86: "Heavy snow showers",
  95: "Thunderstorm", 96: "Thunderstorm with slight hail", 99: "Thunderstorm with heavy hail",
};

async function geocodePlace(placeStr) {
  const q = String(placeStr || "").trim();
  if (!q || q.length < 2) return null;
  const d = await cached(`omgeo:${q.toLowerCase()}`, 3600e3 * 6, () => getJson(`https://geocoding-api.open-meteo.com/v1/search?name=${enc(q)}&count=3&language=en&format=json`, { timeout: 5500, retries: 1 })).catch(() => null);
  const r = d?.results?.[0];
  if (!r) return null;
  return { name: [r.name, r.admin1, r.country].filter(Boolean).join(", "), short: r.name, lat: r.latitude, lon: r.longitude, cc: r.country_code };
}

function extractPlaceFromText(text, params = {}) {
  for (const k of ["location", "city", "place", "area"]) {
    if (params[k] && String(params[k]).trim()) return String(params[k]).trim();
  }
  const clean = String(text || "").replace(/\b20\d{2}-\d{2}-\d{2}\b/g, " ").replace(/\b(?:next|over|for)\s+\d+\s*(?:hours?|days?)\b/gi, " ");
  const m = /\b(?:in|for|at|around|near)\s+([A-Z\u00C0-\u017F][A-Za-z\u00C0-\u017F.'\-]*(?:\s+[A-Z\u00C0-\u017F][A-Za-z\u00C0-\u017F.'\-]*){0,3}(?:,\s*[A-Z][A-Za-z.'\- ]{1,24})?)/.exec(clean);
  return m ? m[1].replace(/\s+(?:on|today|tomorrow|yesterday)$/i, "").trim() : "";
}

async function dohResolve(resolverUrl, name, typeStr) {
  const u = `${resolverUrl}?name=${enc(name)}&type=${enc(typeStr)}`;
  const d = await getJson(u, { timeout: 4500, retries: 1, headers: { accept: "application/dns-json" } });
  const status = Number(d.Status ?? 0);
  const rcode = { 0: "NOERROR", 1: "FORMERR", 2: "SERVFAIL", 3: "NXDOMAIN", 4: "NOTIMP", 5: "REFUSED" }[status] || String(status);
  return { status, rcode, ad: Boolean(d.AD), answers: d.Answer || [], authority: d.Authority || [] };
}

// ============================================================================
// 51. CRYPTO_PRICE_USD (/cryptoprice)
// Canonical REQ: symbol | Canonical RES: price_usd (SCORED USD)
// ============================================================================
const COINGECKO_IDS = {
  BTC: "bitcoin", XBT: "bitcoin", BITCOIN: "bitcoin", ETH: "ethereum", ETHER: "ethereum", ETHEREUM: "ethereum",
  SOL: "solana", SOLANA: "solana", BNB: "binancecoin", XRP: "ripple", RIPPLE: "ripple",
  ADA: "cardano", CARDANO: "cardano", DOGE: "dogecoin", DOGECOIN: "dogecoin", AVAX: "avalanche-2", AVALANCHE: "avalanche-2",
  DOT: "polkadot", POLKADOT: "polkadot", LINK: "chainlink", CHAINLINK: "chainlink", UNI: "uniswap", UNISWAP: "uniswap",
  AAVE: "aave", LTC: "litecoin", LITECOIN: "litecoin", BCH: "bitcoin-cash", NEAR: "near",
  APT: "aptos", APTOS: "aptos", SUI: "sui", ARB: "arbitrum", ARBITRUM: "arbitrum", OP: "optimism", OPTIMISM: "optimism",
  POL: "polygon-ecosystem-token", MATIC: "matic-network", POLYGON: "matic-network", ATOM: "cosmos",
  SHIB: "shiba-inu", PEPE: "pepe", TRX: "tron", TRON: "tron", TON: "the-open-network",
  USDC: "usd-coin", USDT: "tether", TETHER: "tether", DAI: "dai", WBTC: "wrapped-bitcoin",
  WETH: "weth", STETH: "staked-ether", MKR: "maker", LDO: "lido-dao", CRV: "curve-dao-token",
  PENDLE: "pendle", ENA: "ethena", ONDO: "ondo-finance", RENDER: "render-token", FET: "fetch-ai",
  INJ: "injective-protocol", TIA: "celestia", SEI: "sei-network", JUP: "jupiter-exchange-solana",
  BONK: "bonk", WIF: "dogwifcoin", HYPE: "hyperliquid", TAO: "bittensor",
};

const KRAKEN_PAIRS = {
  BTC: "XXBTZUSD", ETH: "XETHZUSD", SOL: "SOLUSD", XRP: "XXRPZUSD", ADA: "ADAUSD",
  DOGE: "XDGUSD", AVAX: "AVAXUSD", DOT: "DOTUSD", LINK: "LINKUSD", UNI: "UNIUSD",
  AAVE: "AAVEUSD", LTC: "XLTCZUSD", USDC: "USDCUSD", USDT: "USDTZUSD", DAI: "DAIUSD",
  ATOM: "ATOMUSD", NEAR: "NEARUSD", SUI: "SUIUSD", ARB: "ARBUSD", OP: "OPUSD", POL: "POLUSD",
};

export const cryptoprice = makeRoute({
  intent: "CRYPTO_PRICE_USD",
  params: ["symbol", "asset", "coin"],
  persona: "a digital-asset market data desk quoting live USD spot prices across Coinbase Exchange, Kraken, DefiLlama and CoinGecko",
  guide: "State the exact `price_usd` in US dollars in the first sentence, naming the asset symbol and the corroborated venue quotes.",
  fields: [
    N("price_usd", "current spot price in US dollars"),
    S("symbol"),
    S("as_of"),
  ],
  words: 85,
  deadline: 12000,
  async run(input) {
    const rawSym = String(input.params.symbol || input.params.asset || input.params.coin || "").trim();
    const text = `${rawSym} ${input.text}`.trim();
    const nowIso = new Date().toISOString();

    // Support DefiLlama chain:0x... contract keys directly
    const chainAddrM = /\b([a-z0-9_-]+:0x[0-9a-fA-F]{40})\b/.exec(text);
    if (chainAddrM) {
      const key = chainAddrM[1];
      const dl = await getJson(`https://coins.llama.fi/prices/current/${enc(key)}`, { timeout: 5500, retries: 1 }).catch(() => null);
      const c = dl?.coins?.[key] || Object.values(dl?.coins || {})[0];
      if (c?.price != null) {
        const px = Number(c.price);
        return {
          direct: true,
          reason: `${c.symbol || key} trades at $${px >= 1 ? fmtNum(px, 4) : px.toPrecision(6)} USD (price_usd: ${px}) as of ${nowIso} via DefiLlama Coins API.`,
          confidence: 0.96, sources: [`https://coins.llama.fi/prices/current/${key}`],
          fields: { price_usd: px, symbol: c.symbol || key, as_of: nowIso },
        };
      }
    }

    let tok = rawSym.toUpperCase().replace(/[-/]USD.*$/i, "").trim();
    if (!tok) {
      const m = /\b(BTC|ETH|SOL|BNB|XRP|ADA|DOGE|AVAX|DOT|LINK|UNI|AAVE|LTC|BCH|NEAR|APT|SUI|ARB|OP|POL|MATIC|ATOM|SHIB|PEPE|TRX|TON|USDC|USDT|DAI|WBTC|WETH|STETH|MKR|LDO|CRV|PENDLE|ENA|ONDO|INJ|TIA|SEI|JUP|BONK|WIF|HYPE|TAO|BITCOIN|ETHEREUM|SOLANA|CARDANO|DOGECOIN|AVALANCHE|POLKADOT|CHAINLINK|UNISWAP|LITECOIN|RIPPLE|TETHER)\b/i.exec(text);
      if (m) tok = m[1].toUpperCase();
    }
    const cgId = COINGECKO_IDS[tok] || (rawSym ? rawSym.toLowerCase() : "");
    const sym = Object.entries(COINGECKO_IDS).find(([k, v]) => v === cgId && k.length <= 5)?.[0] || tok || rawSym.toUpperCase();
    const krPair = KRAKEN_PAIRS[sym];

    const [cb, kr, dl] = await Promise.all([
      sym ? getJson(`https://api.exchange.coinbase.com/products/${enc(sym)}-USD/ticker`, { timeout: 4500, retries: 0 }).catch(() => null) : null,
      krPair ? getJson(`https://api.kraken.com/0/public/Ticker?pair=${krPair}`, { timeout: 4500, retries: 0 }).catch(() => null) : null,
      cgId ? getJson(`https://coins.llama.fi/prices/current/coingecko:${enc(cgId)}`, { timeout: 5000, retries: 1 }).catch(() => null) : null,
    ]);

    const quotes = [];
    if (cb?.price && isFinite(Number(cb.price))) quotes.push(["Coinbase", Number(cb.price)]);
    const krObj = kr?.result ? Object.values(kr.result)[0] : null;
    if (krObj?.c?.[0] && isFinite(Number(krObj.c[0]))) quotes.push(["Kraken", Number(krObj.c[0])]);
    const dlCoin = dl?.coins?.[`coingecko:${cgId}`];
    if (dlCoin?.price != null && isFinite(Number(dlCoin.price))) quotes.push(["DefiLlama", Number(dlCoin.price)]);

    if (!quotes.length && (sym || rawSym)) {
      const s = await cached(`cgs:px:${(rawSym || sym).toLowerCase()}`, 600e3, () => getJson(`https://api.coingecko.com/api/v3/search?query=${enc(rawSym || sym)}`, { timeout: 5000, retries: 0 })).catch(() => null);
      const id2 = s?.coins?.[0]?.id;
      if (id2) {
        const dl2 = await getJson(`https://coins.llama.fi/prices/current/coingecko:${enc(id2)}`, { timeout: 5000, retries: 0 }).catch(() => null);
        const c2 = dl2?.coins?.[`coingecko:${id2}`];
        if (c2?.price != null) quotes.push(["DefiLlama/CoinGecko", Number(c2.price)]);
      }
    }

    if (!quotes.length) return { facts: [`No live USD spot quote was found for "${rawSym || text}".`], found: false };
    const med = medianNum(quotes.map(([, v]) => v));
    const px = Number(med.toPrecision(8));
    const breakdown = quotes.map(([n, v]) => `${n} $${v >= 1 ? fmtNum(v, 2) : v.toPrecision(6)}`).join(", ");
    const reason = `The current USD price of ${sym} is $${px >= 1 ? fmtNum(px, 2) : px} (price_usd: ${px}), corroborated across ${breakdown} as of ${nowIso}.`;
    return {
      direct: true, reason, confidence: 0.98,
      sources: ["https://api.exchange.coinbase.com", "https://coins.llama.fi"],
      fields: { price_usd: px, symbol: sym, as_of: nowIso },
    };
  },
});

// ============================================================================
// 52. STOCK_PRICE_US_EQUITY (/stockprice)
// Canonical REQ: ticker | Canonical RES: price_usd (SCORED USD)
// ============================================================================
export const stockprice = makeRoute({
  intent: "STOCK_PRICE_US_EQUITY",
  params: ["ticker", "symbol", "company"],
  persona: "a US equities market data analyst quoting real-time and last-sale share prices in USD from CNBC and Yahoo Finance",
  guide: "State the exact `price_usd` share price in US dollars in the first sentence, naming the `ticker`, company name and exchange.",
  fields: [
    N("price_usd", "current US equity share price in US dollars"),
    S("ticker"),
    S("name"),
    S("exchange"),
    S("as_of"),
  ],
  words: 85,
  deadline: 12000,
  async run(input) {
    let ticker = String(input.params.ticker || input.params.symbol || "").trim().toUpperCase().replace(/^\$/, "");
    const text = input.text;
    if (!ticker || ticker.length > 6 || /\s/.test(ticker)) {
      const m = /\$([A-Z]{1,5})\b/.exec(text) || /\(([A-Z]{1,5})\)/.exec(text) || /\bticker\s+([A-Z]{1,5})\b/i.exec(text) || /^\s*([A-Z]{1,5})\s*$/.exec(text.trim());
      if (m) ticker = m[1].toUpperCase();
    }
    if (!ticker) {
      const qClean = (input.params.company || text).replace(/\b(what|is|the|current|stock|share|price|of|for|in|usd|on|nasdaq|nyse)\b/gi, " ").replace(/[?.,!]/g, " ").trim();
      const ys = await cached(`yfs:eq:${qClean.toLowerCase()}`, 1800e3, () => getJson(`https://query2.finance.yahoo.com/v1/finance/search?q=${enc(qClean)}&quotesCount=5&newsCount=0`, { timeout: 5000, retries: 0, headers: { "user-agent": "Mozilla/5.0" } })).catch(() => null);
      const eq = (ys?.quotes || []).find((q) => (q.quoteType === "EQUITY" || q.quoteType === "ETF") && q.symbol && !q.symbol.includes("."));
      if (eq?.symbol) ticker = eq.symbol.toUpperCase();
    }
    if (!ticker) return { facts: ["No US equity ticker symbol could be resolved from the request."], found: false };

    const cnbcUrl = `https://quote.cnbc.com/quote-html-webservice/restQuote/symbolType/symbol?symbols=${enc(ticker)}&requestMethod=itv&noform=1&partnerId=2&fund=1&exthrs=1&output=json&events=1`;
    const yfUrl = `https://query1.finance.yahoo.com/v8/finance/chart/${enc(ticker)}?interval=1d&range=1d`;

    const [cnbc, yf] = await Promise.all([
      getJson(cnbcUrl, { timeout: 5500, retries: 1, headers: { "user-agent": "Mozilla/5.0" } }).catch(() => null),
      getJson(yfUrl, { timeout: 5500, retries: 1, headers: { "user-agent": "Mozilla/5.0" } }).catch(() => null),
    ]);

    const cq = cnbc?.FormattedQuoteResult?.FormattedQuote?.[0];
    const ym = yf?.chart?.result?.[0]?.meta;
    const cnbcPx = cq?.last ? Number(String(cq.last).replace(/,/g, "")) : null;
    const yfPx = ym?.regularMarketPrice != null ? Number(ym.regularMarketPrice) : null;

    const vals = [cnbcPx, yfPx].filter((v) => typeof v === "number" && isFinite(v) && v > 0);
    if (!vals.length) return { facts: [`No live US equity quote returned for ticker ${ticker}.`], found: false };

    const px = Number((cnbcPx && isFinite(cnbcPx) ? cnbcPx : vals[0]).toFixed(4));
    const name = cq?.name || ym?.longName || ym?.shortName || ticker;
    const exch = cq?.exchange || ym?.exchangeName || "US Equity";
    const asOf = ym?.regularMarketTime ? new Date(ym.regularMarketTime * 1000).toISOString() : new Date().toISOString();
    const srcs = [cnbcPx ? `CNBC $${fmtNum(cnbcPx, 2)}` : "", yfPx ? `Yahoo Finance $${fmtNum(yfPx, 2)}` : ""].filter(Boolean).join(", ");
    const reason = `${name} (${ticker} on ${exch}) is trading at $${fmtNum(px, 2)} USD per share (price_usd: ${px}, corroborated via ${srcs}) as of ${asOf}.`;
    return {
      direct: true, reason, confidence: 0.98,
      sources: [`https://www.cnbc.com/quotes/${ticker}`, `https://finance.yahoo.com/quote/${ticker}`],
      fields: { price_usd: px, ticker, name, exchange: exch, as_of: asOf },
    };
  },
});

// ============================================================================
// 53. FX_NOW_CAD (/fxcad)
// Canonical REQ: currency | Canonical RES: rate (SCORED: units of currency per 1 USD)
// ============================================================================
export const fxcad = makeRoute({
  intent: "FX_NOW_CAD",
  params: ["currency", "to", "symbol"],
  persona: "an FX spot desk quoting live mid-market exchange rates per 1 US dollar across Coinbase, Bank of Canada Valet and ECB Frankfurter",
  guide: "State the exact `rate` (how many units of the target currency 1 USD buys, e.g. ~1.39 CAD per 1 USD) in the first sentence.",
  fields: [
    N("rate", "how many units of target currency 1 USD buys"),
    S("currency"),
    S("as_of"),
  ],
  words: 80,
  deadline: 11000,
  async run(input) {
    let cur = String(input.params.currency || input.params.to || "").trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(cur) || cur === "USD") {
      const m = /\bUSD\s*\/\s*([A-Z]{3})\b/i.exec(input.text) || /\b(CAD|EUR|SEK|GBP|JPY|CHF|AUD|NZD|NOK|MXN|SGD|HKD|INR|BRL|KRW)\b/i.exec(input.text);
      cur = m ? m[1].toUpperCase() : "CAD";
    }
    const nowIso = new Date().toISOString();
    const [cb, fk, boc] = await Promise.all([
      getJson("https://api.coinbase.com/v2/exchange-rates?currency=USD", { timeout: 4500, retries: 1 }).catch(() => null),
      getJson(`https://api.frankfurter.dev/v1/latest?base=USD&symbols=${enc(cur)}`, { timeout: 4500, retries: 1 }).catch(() => null),
      cur === "CAD" ? getJson("https://www.bankofcanada.ca/valet/observations/FXUSDCAD/json?recent=1", { timeout: 4500, retries: 0 }).catch(() => null) : null,
    ]);

    const quotes = [];
    const cbRate = Number(cb?.data?.rates?.[cur]);
    if (isFinite(cbRate) && cbRate > 0) quotes.push(["Coinbase", cbRate]);
    const fkRate = Number(fk?.rates?.[cur]);
    if (isFinite(fkRate) && fkRate > 0) quotes.push(["ECB Frankfurter", fkRate]);
    const bocRate = Number(boc?.observations?.[0]?.FXUSDCAD?.v);
    if (isFinite(bocRate) && bocRate > 0) quotes.push(["Bank of Canada", bocRate]);

    if (!quotes.length) return { facts: [`No live USD/${cur} FX spot quote returned.`], found: false };
    const med = Number(medianNum(quotes.map(([, v]) => v)).toFixed(6));
    const detail = quotes.map(([n, v]) => `${n} ${v.toFixed(4)}`).join(", ");
    const reason = `1 USD buys ${med} ${cur} (USD/${cur} mid-market rate: ${med}, corroborated across ${detail}) as of ${nowIso}.`;
    return {
      direct: true, reason, confidence: 0.98,
      sources: ["https://api.coinbase.com/v2/exchange-rates?currency=USD", "https://api.frankfurter.dev"],
      fields: { rate: med, currency: cur, as_of: nowIso },
    };
  },
});

// ============================================================================
// 54. LIQUIDITY_DEPTH_VERIFY_GENERAL (/liqdepth)
// Canonical REQ: pool, chain | Canonical RES: liquidity_usd (SCORED USD)
// ============================================================================
const LIQ_NETS = {
  ethereum: "eth", eth: "eth", mainnet: "eth", base: "base", arbitrum: "arbitrum", arb: "arbitrum",
  optimism: "optimism", op: "optimism", polygon: "polygon_pos", matic: "polygon_pos",
  bsc: "bsc", bnb: "bsc", avalanche: "avax", avax: "avax", solana: "solana", sol: "solana",
};

function normDexChain(raw, text) {
  const s = `${raw || ""} ${text || ""}`.toLowerCase();
  if (/\bsolana\b|\bsol\b/.test(s)) return ["solana", "solana"];
  if (/\bbase\b/.test(s)) return ["base", "base"];
  if (/\barbitrum\b|\barb\b|\beip155:42161\b/.test(s)) return ["arbitrum", "arbitrum"];
  if (/\boptimism\b|\bop\s+mainnet\b|\beip155:10\b/.test(s)) return ["optimism", "optimism"];
  if (/\bpolygon\b|\bmatic\b|\beip155:137\b/.test(s)) return ["polygon", "polygon_pos"];
  if (/\bbsc\b|\bbnb\b|\beip155:56\b/.test(s)) return ["bsc", "bsc"];
  if (/\bavalanche\b|\bavax\b|\beip155:43114\b/.test(s)) return ["avalanche", "avax"];
  return ["ethereum", "eth"];
}

export const liqdepth = makeRoute({
  intent: "LIQUIDITY_DEPTH_VERIFY",
  params: ["pool", "chain", "address", "pair"],
  persona: "a DeFi AMM liquidity analyst verifying live pool reserves in USD across GeckoTerminal and DEXScreener",
  guide: "State the exact `liquidity_usd` total reserve in US dollars in the first sentence, naming the DEX pool pair, pool address and chain.",
  fields: [
    N("liquidity_usd", "total DEX pool reserve in US dollars"),
    S("pool"),
    S("chain"),
    S("as_of"),
  ],
  words: 95,
  deadline: 14000,
  async run(input) {
    const rawPool = String(input.params.pool || input.params.address || input.params.pair || "").trim();
    const text = `${rawPool} ${input.text}`.trim();
    const [chain, gtNet] = normDexChain(input.params.chain, text);
    const nowIso = new Date().toISOString();

    const evmPool = /\b(0x[0-9a-fA-F]{40}|0x[0-9a-fA-F]{64})\b/.exec(text)?.[1]?.toLowerCase() || "";
    const solPool = chain === "solana" ? (/\b([1-9A-HJ-NP-Za-km-z]{32,44})\b/.exec(rawPool || text)?.[1] || "") : "";
    const poolAddr = chain === "solana" ? solPool : evmPool;

    if (poolAddr) {
      const gtUrl = `https://api.geckoterminal.com/api/v2/networks/${gtNet}/pools/${enc(poolAddr)}`;
      const dxUrl = `https://api.dexscreener.com/latest/dex/pairs/${chain}/${enc(poolAddr)}`;
      const [gt, dx] = await Promise.all([
        cached(`gt:pool:${gtNet}:${poolAddr}`, 25e3, () => getJson(gtUrl, { timeout: 6000, retries: 1 })).catch(() => null),
        cached(`dx:pair:${chain}:${poolAddr}`, 25e3, () => getJson(dxUrl, { timeout: 6000, retries: 1 })).catch(() => null),
      ]);
      const gtLiq = Number(gt?.data?.attributes?.reserve_in_usd);
      const dxPair = (dx?.pairs || [])[0] || dx?.pair;
      const dxLiq = Number(dxPair?.liquidity?.usd);
      const vals = [gtLiq, dxLiq].filter((v) => isFinite(v) && v >= 1);
      if (vals.length) {
        const liq = Number(medianNum(vals).toFixed(2));
        const name = gt?.data?.attributes?.name || (dxPair ? `${dxPair.baseToken?.symbol}/${dxPair.quoteToken?.symbol}` : poolAddr);
        const srcs = [isFinite(gtLiq) && gtLiq > 0 ? `GeckoTerminal $${fmtNum(gtLiq, 2)}` : "", isFinite(dxLiq) && dxLiq > 0 ? `DEXScreener $${fmtNum(dxLiq, 2)}` : ""].filter(Boolean).join(", ");
        const reason = `DEX pool ${name} (${poolAddr}) on ${chain} holds $${fmtNum(liq, 2)} USD in total liquidity reserves (liquidity_usd: ${liq}, ${srcs}) as of ${nowIso}.`;
        return {
          direct: true, reason, confidence: 0.98,
          sources: [gtUrl, dxUrl],
          fields: { liquidity_usd: liq, pool: `${name} (${poolAddr})`, chain, as_of: nowIso },
        };
      }
    }

    // Search by pool name / pair on DEXScreener
    const qStr = rawPool || /\b([A-Z0-9]{2,10}\s*[/\-]\s*[A-Z0-9]{2,10})\b/i.exec(text)?.[1] || text.slice(0, 60);
    const ds = await cached(`dx:s:${chain}:${qStr.toLowerCase()}`, 60e3, () => getJson(`https://api.dexscreener.com/latest/dex/search?q=${enc(qStr)}`, { timeout: 6000, retries: 1 })).catch(() => null);
    const cands = (ds?.pairs || []).filter((p) => p.chainId === chain && Number(p.liquidity?.usd) > 0).sort((a, b) => Number(b.liquidity.usd) - Number(a.liquidity.usd));
    const pick = cands[0] || (ds?.pairs || []).find((p) => Number(p.liquidity?.usd) > 0);
    if (pick) {
      const liq = Number(Number(pick.liquidity.usd).toFixed(2));
      const label = `${pick.baseToken?.symbol}/${pick.quoteToken?.symbol} (${pick.dexId})`;
      const reason = `DEX pool ${label} (${pick.pairAddress}) on ${pick.chainId} holds $${fmtNum(liq, 2)} USD in total liquidity reserves (liquidity_usd: ${liq}) as of ${nowIso}.`;
      return {
        direct: true, reason, confidence: 0.92,
        sources: [pick.url || "https://dexscreener.com"],
        fields: { liquidity_usd: liq, pool: `${label} ${pick.pairAddress}`, chain: pick.chainId, as_of: nowIso },
      };
    }
    return { facts: ["No matching DEX liquidity pool was found on GeckoTerminal or DEXScreener."], found: false };
  },
});

// ============================================================================
// 55. VESSEL_TELEMETRY_VERIFY_GENERAL (/vessel)
// Canonical REQ: vessel | Canonical RES: vessel, speed_knots (SCORED), latitude, longitude, course_deg, observed_at
// ============================================================================
async function wikidataVessel(imoOrName) {
  const isImo = /^\d{7}$/.test(imoOrName);
  const sr = isImo ? `haswbstatement:P458=${imoOrName}` : `${imoOrName} ship OR vessel`;
  const s = await cached(`wdv:${sr.toLowerCase()}`, 3600e3 * 6, () => getJson(`https://www.wikidata.org/w/api.php?action=query&list=search&srsearch=${enc(sr)}&srlimit=3&format=json&origin=*`, { timeout: 6000, retries: 0 })).catch(() => null);
  const qid = s?.query?.search?.[0]?.title;
  if (!qid) return null;
  const e = await cached(`wdve:${qid}`, 3600e3 * 6, () => getJson(`https://www.wikidata.org/wiki/Special:EntityData/${qid}.json`, { timeout: 6000, retries: 0 })).catch(() => null);
  const ent = e?.entities?.[qid];
  if (!ent) return null;
  const claim = (p) => ent.claims?.[p]?.[0]?.mainsnak?.datavalue?.value;
  return {
    qid,
    name: ent.labels?.en?.value || imoOrName,
    desc: ent.descriptions?.en?.value || "",
    imo: claim("P458") || (isImo ? imoOrName : ""),
    mmsi: claim("P587") || "",
    callsign: claim("P2317") || "",
  };
}

export const vessel = makeRoute({
  intent: "VESSEL_TELEMETRY_VERIFY",
  params: ["vessel", "mmsi", "imo"],
  persona: "a maritime AIS telemetry analyst verifying vessel position, speed over ground in knots, course over ground and registry identity",
  guide: "State the `vessel`, `speed_knots` (in knots), `latitude`, `longitude`, `course_deg` and `observed_at` from AIS telemetry in FACTS or the request. Never fabricate coordinates or speeds when no AIS position report is present.",
  fields: [
    S("vessel"),
    N("speed_knots", "speed over ground in knots"),
    N("latitude"),
    N("longitude"),
    N("course_deg"),
    S("observed_at"),
  ],
  words: 105,
  deadline: 14000,
  async run(input) {
    const rawV = String(input.params.vessel || "").trim();
    const text = `${rawV} ${input.text}`.trim();

    // 1. Parse inline AIS report if coordinates & speed are supplied in prompt
    const sogM = /\b(?:SOG|speed(?:\s+over\s+ground)?)\s*[:=]?\s*(\d+(?:\.\d+)?)\s*(?:knots?|kn|kts)\b/i.exec(text);
    const latM = /\blat(?:itude)?\s*[:=]?\s*(-?\d{1,2}\.\d+)\s*([NS])?/i.exec(text);
    const lonM = /\blon(?:gitude)?\s*[:=]?\s*(-?\d{1,3}\.\d+)\s*([EW])?/i.exec(text);
    const cogM = /\b(?:COG|course(?:\s+over\s+ground)?|heading)\s*[:=]?\s*(\d{1,3}(?:\.\d+)?)\s*(?:deg|°)?/i.exec(text);
    if (sogM && latM && lonM) {
      const spd = Number(sogM[1]);
      const lat = Number(latM[1]) * (latM[2]?.toUpperCase() === "S" ? -1 : 1);
      const lon = Number(lonM[1]) * (lonM[2]?.toUpperCase() === "W" ? -1 : 1);
      const cog = cogM ? Number(cogM[1]) : 0;
      const ts = /\b(20\d{2}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?Z?)\b/.exec(text)?.[1] || new Date().toISOString();
      const vLabel = rawV || "Reported vessel";
      return {
        facts: [`Supplied AIS telemetry for ${vLabel}: speed_knots=${spd}, lat=${lat}, lon=${lon}, course_deg=${cog}, observed_at=${ts}.`],
        brief: true, words: 85,
        fields: { vessel: vLabel, speed_knots: spd, latitude: lat, longitude: lon, course_deg: cog, observed_at: ts },
      };
    }

    let mmsi = String(input.params.mmsi || /\bMMSI\s*[:#]?\s*(\d{9})\b/i.exec(text)?.[1] || (/^\d{9}$/.test(rawV) ? rawV : "")).trim();
    const imo = String(input.params.imo || /\bIMO\s*[:#]?\s*(\d{7})\b/i.exec(text)?.[1] || (/^\d{7}$/.test(rawV) ? rawV : "")).trim();

    let wd = null;
    if (imo || (!mmsi && rawV)) {
      wd = await wikidataVessel(imo || rawV);
      if (wd?.mmsi && !mmsi) mmsi = String(wd.mmsi);
    }

    if (mmsi) {
      const [loc, meta] = await Promise.all([
        getJson(`https://meri.digitraffic.fi/api/ais/v1/locations?mmsi=${enc(mmsi)}`, { timeout: 6500, retries: 1 }).catch(() => null),
        getJson(`https://meri.digitraffic.fi/api/ais/v1/vessels/${enc(mmsi)}`, { timeout: 5500, retries: 0 }).catch(() => null),
      ]);
      const feat = loc?.features?.[0];
      if (feat?.geometry?.coordinates) {
        const lon = Number(feat.geometry.coordinates[0].toFixed(6));
        const lat = Number(feat.geometry.coordinates[1].toFixed(6));
        const sog = Number(feat.properties.sog ?? 0);
        const cog = Number(feat.properties.cog ?? 0);
        const obs = feat.properties.timestampExternal ? new Date(feat.properties.timestampExternal).toISOString() : new Date().toISOString();
        const vName = meta?.name || wd?.name || rawV || `MMSI ${mmsi}`;
        const reason = `Live Fintraffic Digitraffic AIS report for ${vName} (MMSI ${mmsi}${wd?.imo ? `, IMO ${wd.imo}` : ""}): speed over ground ${sog} knots, position ${lat}, ${lon}, course ${cog} degrees, observed at ${obs}.`;
        return {
          direct: true, reason, confidence: 0.97,
          sources: ["https://meri.digitraffic.fi/api/ais/v1/locations"],
          fields: { vessel: vName, speed_knots: sog, latitude: lat, longitude: lon, course_deg: cog, observed_at: obs },
        };
      }
    }

    const facts = [];
    const sources = [];
    if (wd) {
      facts.push(`Wikidata vessel registry (${wd.qid}): "${wd.name}" (${wd.desc})${wd.imo ? `, IMO ${wd.imo}` : ""}${wd.mmsi ? `, MMSI ${wd.mmsi}` : ""}${wd.callsign ? `, callsign ${wd.callsign}` : ""}. Open Baltic AIS (Digitraffic) holds no current position report in range.`);
      sources.push(`https://www.wikidata.org/wiki/${wd.qid}`);
    }
    return { facts, sources, fields: { vessel: wd?.name || rawV || clip(input.text, 60) } };
  },
});

// ============================================================================
// 56. MINING_HASHPRICE_VERIFY_GENERAL (/hashprice)
// Canonical REQ: block_height | Canonical RES: hashprice_sats_per_ph_day (SCORED), block_height, hashrate_eh_s, hashprice_usd_per_ph_day
// ============================================================================
function btcSubsidyAt(height) {
  return height < 0 ? 0 : 50 / Math.pow(2, Math.floor(height / 210000));
}

export const hashprice = makeRoute({
  intent: "MINING_HASHPRICE_VERIFY",
  params: ["block_height", "height", "hashrate_eh_s", "btc_price_usd"],
  persona: "a Bitcoin mining economics analyst computing exact block-level hashprice in satoshis per PH/s per day from block reward and difficulty",
  guide: "State the exact `hashprice_sats_per_ph_day` (in satoshis per PH/s per day) first, along with `block_height`, difficulty-implied `hashrate_eh_s` and `hashprice_usd_per_ph_day`.",
  fields: [
    N("hashprice_sats_per_ph_day", "Bitcoin hashprice in satoshis per PH/s per day"),
    I("block_height"),
    N("hashrate_eh_s", "implied network hashrate in EH/s"),
    N("hashprice_usd_per_ph_day"),
  ],
  words: 95,
  deadline: 14000,
  async run(input) {
    const text = input.text;
    const rawH = input.params.block_height ?? input.params.height ?? "";
    const hMatch = String(rawH).trim() ? Number(String(rawH).replace(/[,_]/g, "")) : (() => {
      const m = /\b(?:block(?:\s+height)?|height)\s*[#:=]?\s*(\d[\d,]{0,9})\b/i.exec(text);
      return m ? Number(m[1].replace(/,/g, "")) : null;
    })();

    // Inline explicit hashrate calculation when network EH/s is given without a block lookup
    const ehM = /(\d[\d,]*(?:\.\d+)?)\s*EH\s*\/?\s*s\b/i.exec(text);
    if (ehM && hMatch === null) {
      const eh = Number(ehM[1].replace(/,/g, ""));
      const sub = 3.125;
      const feeM = /fees?[^.\n]{0,30}?(\d+(?:\.\d+)?)\s*BTC/i.exec(text);
      const fees = feeM ? Number(feeM[1]) : 0;
      const pxM = /\$\s*(\d[\d,]*(?:\.\d+)?)/i.exec(text);
      const px = pxM ? Number(pxM[1].replace(/,/g, "")) : null;
      const satsPhDay = Number((((sub + fees) * 144 * 1e8) / (eh * 1000)).toFixed(6));
      const usdPhDay = px ? Number((((sub + fees) * 144 * px) / (eh * 1000)).toFixed(4)) : undefined;
      const reason = `At network hashrate ${eh} EH/s and block reward ${sub + fees} BTC (${sub} subsidy + ${fees} fees), Bitcoin hashprice is ${fmtNum(satsPhDay, 2)} sats/PH/s/day${usdPhDay ? ` ($${fmtNum(usdPhDay, 2)} USD/PH/s/day at $${fmtInt(px)} BTC)` : ""}.`;
      return {
        direct: true, reason, confidence: 0.97,
        fields: { hashprice_sats_per_ph_day: satsPhDay, hashrate_eh_s: eh, ...(usdPhDay ? { hashprice_usd_per_ph_day: usdPhDay } : {}) },
      };
    }

    const height = hMatch !== null && isFinite(hMatch) && hMatch >= 0
      ? Math.round(hMatch)
      : Number((await getText("https://mempool.space/api/blocks/tip/height", { timeout: 5500 })).trim());

    const hash = (await cached(`btchash:${height}`, 3600e3, () => getText(`https://mempool.space/api/block-height/${height}`, { timeout: 6000 }).catch(() => getText(`https://blockstream.info/api/block-height/${height}`, { timeout: 6000 })))).trim();
    const [mpBlk, bsBlk] = await Promise.all([
      cached(`mpblk:${hash}`, 3600e3, () => getJson(`https://mempool.space/api/v1/block/${hash}`, { timeout: 6500, retries: 1 })).catch(() => null),
      cached(`bsblk:${hash}`, 3600e3, () => getJson(`https://blockstream.info/api/block/${hash}`, { timeout: 6000, retries: 0 })).catch(() => null),
    ]);
    const blk = mpBlk || bsBlk;
    if (!blk || !blk.difficulty) return { facts: [`Bitcoin block ${height} could not be read from mempool.space or Blockstream.`], found: false };

    const difficulty = Number(blk.difficulty);
    const hashrateEh = (difficulty * Math.pow(2, 32)) / 600 / 1e18;
    const subsidySats = Math.round(btcSubsidyAt(height) * 1e8);
    let feeSats = blk.extras?.totalFees != null ? Number(blk.extras.totalFees) : null;
    if (feeSats === null) {
      const bc = await cached(`bcblk:${hash}`, 3600e3, () => getJson(`https://blockchain.info/rawblock/${hash}`, { timeout: 6000, retries: 0 })).catch(() => null);
      if (bc?.fee != null) feeSats = Number(bc.fee);
    }
    const subsidyOnly = /\b(subsidy[- ]only|excluding\s+fees|without\s+fees)\b/i.test(text);
    const rewardBtc = (subsidySats + (subsidyOnly ? 0 : (feeSats || 0))) / 1e8;
    const satsPerPhDay = Number(((rewardBtc * 144 * 1e8) / (hashrateEh * 1000)).toFixed(6));

    const pxData = blk.timestamp
      ? await cached(`btchist:${blk.timestamp}`, 3600e3, () => getJson(`https://coins.llama.fi/prices/historical/${blk.timestamp}/coingecko:bitcoin`, { timeout: 5000, retries: 0 })).catch(() => null)
      : null;
    const btcPx = Number(pxData?.coins?.["coingecko:bitcoin"]?.price);
    const usdPerPhDay = isFinite(btcPx) && btcPx > 0 ? Number(((satsPerPhDay / 1e8) * btcPx).toFixed(4)) : undefined;

    const reason = `At Bitcoin block ${height} (${hash.slice(0, 14)}...), hashprice is ${fmtNum(satsPerPhDay, 2)} satoshis per PH/s per day (hashprice_sats_per_ph_day: ${satsPerPhDay}), computed from block reward ${rewardBtc.toFixed(8)} BTC (${btcSubsidyAt(height)} BTC subsidy + ${((feeSats || 0) / 1e8).toFixed(8)} BTC fees) and difficulty-implied hashrate ${hashrateEh.toFixed(4)} EH/s${usdPerPhDay ? ` ($${fmtNum(usdPerPhDay, 2)} USD/PH/s/day)` : ""}.`;
    return {
      direct: true, reason, confidence: 0.99,
      sources: [`https://mempool.space/block/${hash}`, `https://blockstream.info/block/${hash}`],
      fields: {
        hashprice_sats_per_ph_day: satsPerPhDay,
        block_height: height,
        hashrate_eh_s: Number(hashrateEh.toFixed(6)),
        ...(usdPerPhDay !== undefined ? { hashprice_usd_per_ph_day: usdPerPhDay } : {}),
      },
    };
  },
});

// ============================================================================
// 57. EVENT_OUTCOME_RESOLUTION_GENERAL (/eventoutcome)
// Canonical REQ: event | Canonical RES: event, outcome (yes|no|unresolved), resolved_yes (SCORED bool), winner, resolved_at, sources
// ============================================================================
const SPORTS_LEAGUES = ["football/nfl", "basketball/nba", "baseball/mlb", "hockey/nhl", "soccer/eng.1", "soccer/esp.1", "soccer/ger.1", "soccer/ita.1", "soccer/fra.1", "soccer/uefa.champions"];

async function espnResolveGame(text, dateIso) {
  const norm = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
  const nt = ` ${norm(text)} `;
  for (const day of [dateIso, addDaysIso(dateIso, -1), addDaysIso(dateIso, 1)]) {
    const ymd = day.replace(/-/g, "");
    const boards = await Promise.all(SPORTS_LEAGUES.map((lg) => cached(`espn2:${lg}:${ymd}`, 600e3, () => getJson(`https://site.api.espn.com/apis/site/v2/sports/${lg}/scoreboard?dates=${ymd}`, { timeout: 6000, retries: 0 })).then((d) => ({ lg, d })).catch(() => ({ lg, d: null }))));
    for (const { lg, d } of boards) {
      for (const ev of d?.events || []) {
        const comp = ev.competitions?.[0];
        const cs = comp?.competitors || [];
        if (cs.length !== 2) continue;
        const matchTeam = (c) => [c.team?.displayName, c.team?.shortDisplayName, c.team?.name].some((n) => { const x = norm(n); return x.length >= 4 && nt.includes(` ${x} `); });
        if (matchTeam(cs[0]) && matchTeam(cs[1])) {
          const home = cs.find((c) => c.homeAway === "home") || cs[0];
          const away = cs.find((c) => c.homeAway === "away") || cs[1];
          const done = Boolean(ev.status?.type?.completed);
          const hs = Number(home.score), as = Number(away.score);
          const win = !done ? "" : hs > as ? home.team.displayName : as > hs ? away.team.displayName : "Draw";
          return { lg, done, date: (ev.date || day).slice(0, 10), summary: `${away.team.displayName} ${as} at ${home.team.displayName} ${hs} (${ev.status?.type?.detail || "Final"}, winner: ${win || "unresolved"})`, winner: win };
        }
      }
    }
  }
  return null;
}

export const eventoutcome = makeRoute({
  intent: "EVENT_OUTCOME_RESOLUTION",
  params: ["event"],
  persona: "a prediction-market resolution adjudicator settling binary and multi-outcome propositions from official scoreboards, exchange candles and Wikipedia records",
  guide: "Set `outcome` to `yes`, `no` or `unresolved`, and `resolved_yes` to `true` when the proposition happened/won and `false` when it did not. Lead with Yes, No or Unresolved and cite the exact date, score or official record from FACTS.",
  fields: [
    S("event"),
    E("outcome", ["yes", "no", "unresolved"]),
    B("resolved_yes", "whether the event resolved YES"),
    S("winner"),
    S("resolved_at"),
    L("sources"),
  ],
  words: 105,
  deadline: 16000,
  async run(input) {
    const evText = String(input.params.event || input.text).trim();
    const facts = [], sources = [];
    const date = findDates(evText)[0];

    if (date) {
      const gm = await espnResolveGame(evText, date).catch(() => null);
      if (gm) {
        facts.push(`ESPN official scoreboard (${gm.lg}) around ${date}: ${gm.summary}, completed=${gm.done}.`);
        sources.push(`https://site.api.espn.com/apis/site/v2/sports/${gm.lg}/scoreboard`);
      }
    }

    const qClean = evText.replace(/Resolution criteria[\s\S]*$/i, "").replace(/^(?:will|did|has|was|is|does)\s+/i, "").replace(/[?"]/g, " ").trim().slice(0, 120);
    const [wikiSearch, pmSearch] = await Promise.all([
      qClean ? cached(`wk:ev:${qClean.toLowerCase()}`, 1800e3, () => getJson(`https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${enc(qClean)}&srlimit=3&format=json&origin=*`, { timeout: 5000, retries: 0 })).catch(() => null) : null,
      qClean ? cached(`pm:ev:${qClean.toLowerCase()}`, 900e3, () => getJson(`https://gamma-api.polymarket.com/markets?limit=3&closed=true&_q=${enc(qClean)}`, { timeout: 5000, retries: 0 })).catch(() => null) : null,
    ]);

    if (Array.isArray(pmSearch)) {
      for (const m of pmSearch.slice(0, 2)) {
        if (m.question && m.outcomePrices) {
          facts.push(`Polymarket settled market "${m.question}" (endDate ${m.endDate || "n/a"}): outcomes=${m.outcomes}, outcomePrices=${m.outcomePrices}.`);
          sources.push("https://polymarket.com");
        }
      }
    }

    const titles = (wikiSearch?.query?.search || []).slice(0, 2).map((x) => x.title);
    if (titles.length) {
      const ex = await Promise.all(titles.map((t) => cached(`wksum:${t}`, 3600e3, () => getJson(`https://en.wikipedia.org/api/rest_v1/page/summary/${enc(t.replace(/ /g, "_"))}`, { timeout: 4500, retries: 0 })).catch(() => null)));
      for (const p of ex.filter(Boolean)) {
        if (p.extract) {
          facts.push(`Wikipedia "${p.title}": ${clip(p.extract, 900)}`);
          if (p.content_urls?.desktop?.page) sources.push(p.content_urls.desktop.page);
        }
      }
    }

    return { facts, sources, fields: { event: clip(evText, 200), ...(sources.length ? { sources: sources.slice(0, 5) } : {}) } };
  },
  finish(out) {
    if (out.outcome === "yes") out.resolved_yes = true;
    else if (out.outcome === "no") out.resolved_yes = false;
    else if (out.resolved_yes !== undefined && !out.outcome) out.outcome = out.resolved_yes ? "yes" : "no";
    if (!Array.isArray(out.sources)) out.sources = [];
  },
});

// ============================================================================
// 58. WEATHER_FORECAST_GENERAL (/forecast)
// Canonical REQ: location, window_hours | Canonical RES: location, when, temp_max_c (SCORED), temp_min_c, precipitation_probability_pct, condition
// ============================================================================
export const forecast = makeRoute({
  intent: "WEATHER_FORECAST",
  params: ["location", "window_hours", "date"],
  persona: "a synoptic meteorologist reporting numerical weather forecasts from Open-Meteo",
  guide: "State the forecast high `temp_max_c` and low `temp_min_c` in degrees Celsius, `precipitation_probability_pct` and `condition` for `location` and `when`.",
  fields: [
    S("location"),
    S("when"),
    N("temp_max_c", "forecast high temperature in degrees Celsius"),
    N("temp_min_c", "forecast low temperature in degrees Celsius"),
    N("precipitation_probability_pct", "peak precipitation probability in percent"),
    S("condition"),
  ],
  words: 95,
  deadline: 13000,
  async run(input) {
    const text = input.text;
    const place = extractPlaceFromText(text, input.params);
    if (!place) return { facts: ["No city or location was found in the forecast request."], found: false };
    const geo = await geocodePlace(place);
    if (!geo) return { facts: [`Location "${place}" could not be geocoded.`], found: false };

    let hours = Number(input.params.window_hours || 0);
    if (!hours) {
      const hm = /\b(\d{1,3})\s*[- ]?(?:hours?|hrs?)\b/i.exec(text);
      const dm = /\b(\d{1,2})\s*[- ]?days?\b/i.exec(text);
      hours = hm ? Number(hm[1]) : dm ? Number(dm[1]) * 24 : 24;
    }
    hours = Math.max(1, Math.min(240, Math.round(hours)));

    const explicitDate = input.params.date || findDates(text)[0] || (/\btomorrow\b/i.test(text) ? addDaysIso(today(), 1) : "");
    const u = `https://api.open-meteo.com/v1/forecast?latitude=${geo.lat}&longitude=${geo.lon}&hourly=temperature_2m,precipitation_probability,weather_code&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max,weather_code&forecast_days=16&timezone=auto`;
    const d = await cached(`omfc:${geo.lat.toFixed(3)},${geo.lon.toFixed(3)}`, 600e3, () => getJson(u, { timeout: 8000, retries: 1 }));

    if (explicitDate && !input.params.window_hours && d?.daily?.time?.includes(explicitDate)) {
      const i = d.daily.time.indexOf(explicitDate);
      const tmax = Number(d.daily.temperature_2m_max[i]);
      const tmin = Number(d.daily.temperature_2m_min[i]);
      const pprob = Number(d.daily.precipitation_probability_max?.[i] ?? 0);
      const cond = WMO_TEXT[d.daily.weather_code?.[i]] || "Variable cloudiness";
      const reason = `Forecast for ${geo.name} on ${explicitDate}: high ${tmax}°C, low ${tmin}°C, peak precipitation probability ${pprob}%, ${cond.toLowerCase()} (Open-Meteo).`;
      return {
        direct: true, reason, confidence: 0.96, sources: ["https://open-meteo.com/"],
        fields: { location: geo.name, when: explicitDate, temp_max_c: tmax, temp_min_c: tmin, precipitation_probability_pct: pprob, condition: cond },
      };
    }

    const nowMs = Date.now();
    const times = d?.hourly?.time || [];
    const startIdx = Math.max(0, times.findIndex((t) => Date.parse(t + "Z") >= nowMs - 3600e3));
    const sliceLen = Math.max(1, Math.min(hours, times.length - startIdx));
    const temps = d.hourly.temperature_2m.slice(startIdx, startIdx + sliceLen).filter((x) => typeof x === "number");
    const probs = (d.hourly.precipitation_probability || []).slice(startIdx, startIdx + sliceLen).filter((x) => typeof x === "number");
    const codes = (d.hourly.weather_code || []).slice(startIdx, startIdx + sliceLen).filter((x) => typeof x === "number");
    if (!temps.length) return { facts: [`No forecast slice returned for ${geo.name}.`], found: false };

    const tmax = Number(Math.max(...temps).toFixed(2));
    const tmin = Number(Math.min(...temps).toFixed(2));
    const pprob = probs.length ? Math.max(...probs) : 0;
    const worstCode = codes.length ? Math.max(...codes) : 0;
    const cond = WMO_TEXT[worstCode] || "Clear to partly cloudy";
    const whenStr = `next ${hours} hours`;
    const reason = `Over the ${whenStr} in ${geo.name}, the forecast high is ${tmax}°C and low is ${tmin}°C, with ${pprob}% peak precipitation probability and ${cond.toLowerCase()} conditions (Open-Meteo).`;
    return {
      direct: true, reason, confidence: 0.96, sources: ["https://open-meteo.com/"],
      fields: { location: geo.name, when: whenStr, temp_max_c: tmax, temp_min_c: tmin, precipitation_probability_pct: pprob, condition: cond },
    };
  },
});

// ============================================================================
// 59. WEATHER_FORECAST_VERIFY_GENERAL (/wxverify)
// Canonical REQ: location, date | Canonical RES: location, date, temp_max_c (SCORED), temp_min_c, precipitation_mm, condition
// ============================================================================
export const wxverify = makeRoute({
  intent: "WEATHER_FORECAST_VERIFY",
  params: ["location", "date"],
  persona: "a climate verification analyst checking historical daily temperatures and precipitation from Open-Meteo ERA5 and NOAA NCEI GHCN-Daily",
  guide: "State the recorded high `temp_max_c` (°C), low `temp_min_c` (°C), `precipitation_mm` and `condition` for `location` on `date`.",
  fields: [
    S("location"),
    S("date"),
    N("temp_max_c", "recorded high temperature in degrees Celsius"),
    N("temp_min_c", "recorded low temperature in degrees Celsius"),
    N("precipitation_mm", "recorded precipitation in mm"),
    S("condition"),
  ],
  words: 100,
  deadline: 15000,
  async run(input) {
    const text = input.text;
    const date = (input.params.date && /^\d{4}-\d{2}-\d{2}$/.test(input.params.date))
      ? input.params.date
      : findDates(text)[0] || (/\byesterday\b/i.test(text) ? addDaysIso(today(), -1) : addDaysIso(today(), -2));

    // 1. NOAA NCEI GHCND station ID if provided
    const stn = /\b(?:GHCND:)?([A-Z]{2}[CW0-9][A-Z0-9]{8})\b/.exec(text)?.[1];
    if (stn) {
      const nd = await cached(`ncei:${stn}:${date}`, 3600e3 * 6, () => getJson(`https://www.ncei.noaa.gov/access/services/data/v1?dataset=daily-summaries&stations=${stn}&startDate=${date}&endDate=${date}&format=json&dataTypes=TMAX,TMIN,PRCP&units=metric&includeStationName=true`, { timeout: 8500, retries: 1 })).catch(() => null);
      const r = nd?.[0];
      if (r && r.TMAX !== undefined) {
        const tmax = Number(r.TMAX), tmin = Number(r.TMIN ?? r.TMAX), prcp = Number(r.PRCP ?? 0);
        const cond = prcp > 0.2 ? "Precipitation recorded" : "Dry";
        const loc = r.NAME || stn;
        const reason = `NOAA NCEI GHCN-Daily station ${loc} (${stn}) on ${date} recorded a high of ${tmax}°C, low of ${tmin}°C and ${prcp} mm of precipitation.`;
        return {
          direct: true, reason, confidence: 0.98, sources: ["https://www.ncei.noaa.gov/"],
          fields: { location: loc, date, temp_max_c: tmax, temp_min_c: tmin, precipitation_mm: prcp, condition: cond },
        };
      }
    }

    const place = extractPlaceFromText(text, input.params);
    if (!place) return { facts: ["No location or weather station was provided."], found: false };
    const geo = await geocodePlace(place);
    if (!geo) return { facts: [`Location "${place}" could not be geocoded.`], found: false };

    const isRecent = date >= addDaysIso(today(), -5);
    const apiUrl = isRecent
      ? `https://api.open-meteo.com/v1/forecast?latitude=${geo.lat}&longitude=${geo.lon}&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,weather_code&past_days=7&forecast_days=3&timezone=auto`
      : `https://archive-api.open-meteo.com/v1/archive?latitude=${geo.lat}&longitude=${geo.lon}&start_date=${date}&end_date=${date}&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,weather_code&timezone=auto`;

    const d = await cached(`omwxv:${apiUrl}`, 3600e3, () => getJson(apiUrl, { timeout: 9500, retries: 1 }));
    const idx = (d?.daily?.time || []).indexOf(date);
    if (idx < 0 || d.daily.temperature_2m_max[idx] == null) return { facts: [`No ERA5/Open-Meteo daily observation found for ${geo.name} on ${date}.`], found: false };

    const tmax = Number(d.daily.temperature_2m_max[idx]);
    const tmin = Number(d.daily.temperature_2m_min[idx]);
    const prcp = Number(d.daily.precipitation_sum[idx] ?? 0);
    const cond = WMO_TEXT[d.daily.weather_code?.[idx]] || (prcp > 0.2 ? "Precipitation recorded" : "Dry");
    const reason = `On ${date} in ${geo.name} (${geo.lat.toFixed(2)}, ${geo.lon.toFixed(2)}), the recorded high was ${tmax}°C and the low was ${tmin}°C, with ${prcp} mm of precipitation (${cond.toLowerCase()}) via Open-Meteo ERA5.`;
    return {
      direct: true, reason, confidence: 0.97, sources: ["https://archive-api.open-meteo.com/"],
      fields: { location: geo.name, date, temp_max_c: tmax, temp_min_c: tmin, precipitation_mm: prcp, condition: cond },
    };
  },
});

// ============================================================================
// 60. IP_GEOLOCATION_GENERAL (/ipgeo)
// Canonical REQ: ip | Canonical RES: ip, country, city, latitude (SCORED), longitude, isp
// ============================================================================
export const ipgeo = makeRoute({
  intent: "IP_GEOLOCATION",
  params: ["ip", "address"],
  persona: "a network routing and IP geolocation engineer resolving IPv4/IPv6 coordinates, cities, countries and ASNs across ipwho.is, GeoJS and RIPEstat",
  guide: "State the `country`, `city`, `latitude`, `longitude` and `isp` (ASN holder) for `ip`.",
  fields: [
    S("ip"),
    S("country"),
    S("city"),
    N("latitude", "latitude in decimal degrees"),
    N("longitude", "longitude in decimal degrees"),
    S("isp"),
  ],
  words: 85,
  deadline: 11000,
  async run(input) {
    const rawIp = String(input.params.ip || input.params.address || "").trim();
    const ipv6M = /\b([0-9a-fA-F]{1,4}(?::[0-9a-fA-F]{0,4}){2,7})\b/.exec(`${rawIp} ${input.text}`);
    const ip = findIps(`${rawIp} ${input.text}`)[0] || (ipv6M && ipv6M[1].includes(":") ? ipv6M[1] : "");
    if (!ip) return { facts: ["No valid IPv4 or IPv6 address was supplied."], found: false };

    const [iw, gj, ripe] = await Promise.all([
      cached(`ipw:${ip}`, 1800e3, () => getJson(`https://ipwho.is/${enc(ip)}`, { timeout: 5000, retries: 1 })).catch(() => null),
      cached(`geojs:${ip}`, 1800e3, () => getJson(`https://get.geojs.io/v1/ip/geo/${enc(ip)}.json`, { timeout: 5000, retries: 1 })).catch(() => null),
      cached(`ripe:${ip}`, 1800e3, () => getJson(`https://stat.ripe.net/data/prefix-overview/data.json?resource=${enc(ip)}`, { timeout: 4500, retries: 0 })).catch(() => null),
    ]);

    if (iw && iw.success === false && /reserved|private|bogon|loopback/i.test(iw.message || "")) {
      return { facts: [`IP ${ip} is a reserved/private non-routable address (${iw.message}).`], found: false };
    }

    const lat = iw?.latitude != null ? Number(iw.latitude) : gj?.latitude != null ? Number(gj.latitude) : null;
    const lon = iw?.longitude != null ? Number(iw.longitude) : gj?.longitude != null ? Number(gj.longitude) : null;
    if (lat === null || lon === null || !isFinite(lat) || !isFinite(lon)) {
      return { facts: [`Geolocation providers returned no coordinates for ${ip}.`], found: false };
    }

    const country = iw?.country || gj?.country || "Unknown";
    const city = iw?.city || gj?.city || iw?.region || "";
    const ripeAsn = ripe?.data?.asns?.[0];
    const isp = iw?.connection?.isp || iw?.connection?.org || gj?.organization_name || (ripeAsn ? `AS${ripeAsn.asn} ${ripeAsn.holder}` : "Unknown");
    const reason = `IP address ${ip} geolocates to ${city ? `${city}, ` : ""}${country} at coordinates ${lat.toFixed(4)}, ${lon.toFixed(4)}, operated by ${isp}.`;
    return {
      direct: true, reason, confidence: 0.96,
      sources: ["https://ipwho.is", "https://get.geojs.io", "https://stat.ripe.net"],
      fields: { ip, country, city, latitude: Number(lat.toFixed(6)), longitude: Number(lon.toFixed(6)), isp },
    };
  },
});

// ============================================================================
// 61. VULNERABILITY_TRIAGE_GENERAL (/vulntriage)
// Canonical REQ: cve_id | Canonical RES: cvss_base_score (SCORED: NVD primary CVSS v3.1 0..10)
// ============================================================================
async function loadCisaKevSet() {
  return cached("cisa:kevset", 3600e3 * 4, async () => {
    const d = await getJson("https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json", { timeout: 8000, retries: 1 });
    return new Map((d?.vulnerabilities || []).map((v) => [String(v.cveID).toUpperCase(), v]));
  });
}

const KNOWN_VULN_ALIASES = [
  [/\blog4shell\b|\blog4j2?\s+rce\b/i, "CVE-2021-44228"],
  [/\bxz\s+utils?\b|\bliblzma\s+backdoor\b/i, "CVE-2024-3094"],
  [/\bheartbleed\b/i, "CVE-2014-0160"],
  [/\beternalblue\b|\bwannacry\b/i, "CVE-2017-0144"],
  [/\bbluekeep\b/i, "CVE-2019-0708"],
  [/\bshellshock\b/i, "CVE-2014-6271"],
  [/\bmoveit\b/i, "CVE-2023-34362"],
  [/\bproxylogon\b/i, "CVE-2021-26855"],
  [/\bproxyshell\b/i, "CVE-2021-34473"],
  [/\bspring4shell\b/i, "CVE-2022-22965"],
  [/\bprintnightmare\b/i, "CVE-2021-34527"],
  [/\bcitrix\s*bleed\b/i, "CVE-2023-4966"],
  [/\bregresshion\b/i, "CVE-2024-6387"],
  [/\bdirty\s*cow\b/i, "CVE-2016-5195"],
  [/\bdirty\s*pipe\b/i, "CVE-2022-0847"],
  [/\bfollina\b/i, "CVE-2022-30190"],
  [/\bzerologon\b/i, "CVE-2020-1472"],
  [/\bpoodle\b/i, "CVE-2014-3566"],
  [/\bequifax\s+struts\b/i, "CVE-2017-5638"],
  [/\bspectre\b/i, "CVE-2017-5753"],
  [/\bmeltdown\b/i, "CVE-2017-5754"],
];

function cvssSeverityLabel(score) {
  if (score == null || !isFinite(score)) return "MEDIUM";
  if (score >= 9.0) return "CRITICAL";
  if (score >= 7.0) return "HIGH";
  if (score >= 4.0) return "MEDIUM";
  if (score > 0) return "LOW";
  return "NONE";
}

async function fetchCveCvssRecord(cveId) {
  const [nvd, cveOrg, circl, osv] = await Promise.all([
    cached(`nvd:vt:${cveId}`, 3600e3 * 4, () => getJson(`https://services.nvd.nist.gov/rest/json/cves/2.0?cveId=${cveId}`, { timeout: 6500, retries: 1 })).catch(() => null),
    cached(`cveorg:vt:${cveId}`, 3600e3 * 4, () => getJson(`https://cveawg.mitre.org/api/cve/${cveId}`, { timeout: 5500, retries: 0 })).catch(() => null),
    cached(`circl:vt:${cveId}`, 3600e3 * 4, () => getJson(`https://cve.circl.lu/api/cve/${cveId}`, { timeout: 5000, retries: 0 })).catch(() => null),
    cached(`osv:vt:${cveId}`, 3600e3 * 4, () => getJson(`https://api.osv.dev/v1/vulns/${cveId}`, { timeout: 4500, retries: 0 })).catch(() => null),
  ]);

  let cvss = null, sev = "", vec = "", desc = "", version = "3.1", src = "NVD";
  const c = nvd?.vulnerabilities?.[0]?.cve;
  if (c) {
    desc = (c.descriptions || []).find((x) => x.lang === "en")?.value || "";
    for (const [k, ver] of [["cvssMetricV31", "3.1"], ["cvssMetricV30", "3.0"], ["cvssMetricV40", "4.0"], ["cvssMetricV2", "2.0"]]) {
      const list = c.metrics?.[k];
      if (list?.length) {
        const p = list.find((x) => x.type === "Primary") || list[0];
        if (p?.cvssData?.baseScore != null) {
          cvss = Number(p.cvssData.baseScore);
          sev = String(p.cvssData.baseSeverity || p.baseSeverity || "").toUpperCase();
          vec = p.cvssData.vectorString || "";
          version = ver;
          src = "NVD";
          break;
        }
      }
    }
  }
  if (cvss === null && cveOrg) {
    desc = desc || (cveOrg.containers?.cna?.descriptions || []).find((x) => /^en/i.test(x.lang))?.value || "";
    for (const cont of [cveOrg.containers?.cna, ...(cveOrg.containers?.adp || [])].filter(Boolean)) {
      for (const met of cont.metrics || []) {
        const pair = met.cvssV3_1 ? [met.cvssV3_1, "3.1"] : met.cvssV3_0 ? [met.cvssV3_0, "3.0"] : met.cvssV4_0 ? [met.cvssV4_0, "4.0"] : met.cvssV2_0 ? [met.cvssV2_0, "2.0"] : null;
        if (pair && pair[0]?.baseScore != null) {
          cvss = Number(pair[0].baseScore);
          sev = String(pair[0].baseSeverity || "").toUpperCase();
          vec = pair[0].vectorString || "";
          version = pair[1];
          src = "MITRE CNA/ADP";
          break;
        }
      }
      if (cvss !== null) break;
    }
  }
  if (cvss === null && circl) {
    desc = desc || String(circl.summary || circl.containers?.cna?.descriptions?.[0]?.value || "");
    const rawScore = circl.cvss3 ?? circl.cvss ?? null;
    if (rawScore != null && isFinite(Number(rawScore))) {
      cvss = Number(rawScore);
      vec = String(circl["cvss-vector"] || "");
      src = "CIRCL";
    }
  }
  if (!desc && osv?.summary) desc = String(osv.summary);
  if (cvss !== null && !sev) sev = cvssSeverityLabel(cvss);
  return { cveId, cvss, sev, vec, desc, version, src };
}

export const vulntriage = makeRoute({
  intent: "VULNERABILITY_TRIAGE",
  params: ["cve_id", "cve"],
  cacheTtlMs: 180_000,
  persona: "a vulnerability management and SecOps triage lead combining NVD primary CVSS v3.1/v4.0/v3.0 base scores, FIRST EPSS exploitation probabilities and CISA KEV active-exploitation status",
  guide: "Report the exact NVD/CNA CVSS base score in `cvss_base_score` (0.0 to 10.0, NEVER put EPSS into `cvss_base_score`), alongside EPSS probability/percentile, CISA KEV active exploitation status and remediation priority.",
  fields: [
    N("cvss_base_score", "NVD primary CVSS base score 0.0 to 10.0"),
    S("cve_id"),
    S("severity"),
    N("epss_score"),
    B("in_cisa_kev"),
  ],
  words: 115,
  deadline: 15000,
  async run(input) {
    const raw = `${input.params.cve_id || ""} ${input.params.cve || ""} ${input.text}`;
    let cves = [...new Set([...raw.matchAll(/\bCVE[-\u2010-\u2015 ](\d{4})[-\u2010-\u2015 ](\d{4,7})\b/gi)].map((m) => `CVE-${m[1]}-${m[2]}`))];
    if (!cves.length) {
      for (const [rx, id] of KNOWN_VULN_ALIASES) {
        if (rx.test(raw)) cves.push(id);
      }
      cves = [...new Set(cves)];
    }
    if (!cves.length) return { facts: [] };

    const primaryId = cves[0];
    const targetIds = cves.slice(0, 4);
    const [records, epss, kevMap] = await Promise.all([
      Promise.all(targetIds.map((id) => fetchCveCvssRecord(id))),
      cached(`epss:${cves.slice(0, 8).join(",")}`, 1800e3, () => getJson(`https://api.first.org/data/v1/epss?cve=${cves.slice(0, 8).join(",")}`, { timeout: 6000, retries: 1 })).catch(() => null),
      loadCisaKevSet().catch(() => new Map()),
    ]);

    const primary = records[0];
    const cvss = primary?.cvss ?? null;
    const sev = primary?.sev || (cvss !== null ? cvssSeverityLabel(cvss) : "");
    const vec = primary?.vec || "";
    const desc = primary?.desc || "";
    const epssRow = (epss?.data || []).find((r) => r.cve?.toUpperCase() === primaryId);
    const epssVal = epssRow?.epss != null ? Number(epssRow.epss) : null;
    const epssPct = epssRow?.percentile != null ? Number((Number(epssRow.percentile) * 100).toFixed(2)) : null;
    const kev = kevMap.get(primaryId);

    // Single-CVE deterministic triage fast path (only for straightforward lookups; context-rich triage questions use LLM with locked NVD/EPSS/KEV fields)
    const isRichTriageAsk = raw.length >= 180 || /\b(patch|fix|mitigat|upgrade|version|compensat|air[- ]?gap|internal|sla|hours?|days?|compare|versus|vs\b|why|explain|remediat|workaround|exploit\s+chain|affected)\b/i.test(raw);
    if (cves.length === 1 && cvss !== null) {
      const priority = kev ? "P1 Immediate (CISA KEV actively exploited)" : (cvss >= 9 && (epssVal ?? 0) >= 0.2) ? "P1 Critical" : cvss >= 7 ? "P2 High" : cvss >= 4 ? "P3 Medium" : "P4 Low";
      const reason = `${primaryId} has a ${primary.src} CVSS v${primary.version} base score of ${cvss.toFixed(1)} (${sev}${vec ? `, ${vec}` : ""})${epssVal !== null ? `, FIRST EPSS 30-day exploitation probability ${(epssVal * 100).toFixed(2)}% (${epssPct}th percentile)` : ""}, and is ${kev ? `LISTED in CISA KEV (added ${kev.dateAdded}, due ${kev.dueDate})` : "not listed in CISA KEV"} -> Triage priority: ${priority}. ${clip(desc, 220)}`;
      return {
        direct: !isRichTriageAsk,
        reason,
        facts: [reason],
        confidence: 0.98,
        sources: [`https://nvd.nist.gov/vuln/detail/${primaryId}`, "https://api.first.org/data/v1/epss", "https://www.cisa.gov/known-exploited-vulnerabilities-catalog"],
        fields: { cvss_base_score: cvss, cve_id: primaryId, severity: sev, ...(epssVal !== null ? { epss_score: epssVal } : {}), in_cisa_kev: Boolean(kev) },
      };
    }

    // Multi-CVE comparison table mode
    const recMap = new Map(records.map((r) => [r.cveId, r]));
    const facts = [];
    for (const id of cves.slice(0, 8)) {
      const r = recMap.get(id);
      const er = (epss?.data || []).find((x) => x.cve?.toUpperCase() === id);
      const kv = kevMap.get(id);
      facts.push(`${id}: ${r?.cvss != null ? `${r.src} CVSS v${r.version}=${r.cvss.toFixed(1)} (${r.sev}), ` : ""}${er ? `EPSS=${(Number(er.epss) * 100).toFixed(2)}% (percentile ${(Number(er.percentile) * 100).toFixed(1)}%), ` : ""}CISA_KEV=${kv ? `YES (added ${kv.dateAdded}, due ${kv.dueDate})` : "NO"}.`);
    }
    return {
      facts,
      sources: ["https://nvd.nist.gov", "https://api.first.org/data/v1/epss", "https://www.cisa.gov/known-exploited-vulnerabilities-catalog"],
      fields: { ...(cvss !== null ? { cvss_base_score: cvss } : {}), cve_id: primaryId, ...(sev ? { severity: sev } : {}), ...(epssVal !== null ? { epss_score: epssVal } : {}), in_cisa_kev: Boolean(kev) },
    };
  },
  finish(out) {
    if (out.cvss_base_score !== undefined) {
      out.cvss_base_score = Number(Math.max(0, Math.min(10, Number(out.cvss_base_score))).toFixed(1));
      if (!out.severity) out.severity = cvssSeverityLabel(out.cvss_base_score);
    }
  },
});

// ============================================================================
// 62. URL_SAFE_GENERAL (/urlsafe) & Shared Threat Feed Helpers
// Canonical REQ: url | Canonical RES: url, verdict (Safe|Suspicious|Malicious|Unknown), detections (SCORED int), summary
// ============================================================================
async function loadUrlAndIpThreatFeeds() {
  return cached("wf:threatfeeds", 1800e3, async () => {
    const [op, uh, ss, feodo, drop] = await Promise.all([
      getText("https://openphish.com/feed.txt", { timeout: 6500, retries: 0 }).catch(() => ""),
      getText("https://urlhaus.abuse.ch/downloads/text_online/", { timeout: 6500, retries: 0 }).catch(() => ""),
      getText("https://raw.githubusercontent.com/scamsniffer/scam-database/main/blacklist/domains.json", { timeout: 7000, retries: 0 }).catch(() => ""),
      getText("https://feodotracker.abuse.ch/downloads/ipblocklist.txt", { timeout: 6000, retries: 0 }).catch(() => ""),
      getText("https://www.spamhaus.org/drop/drop.txt", { timeout: 6000, retries: 0 }).catch(() => ""),
    ]);
    const opUrls = new Set(), opHosts = new Set();
    for (const l of op.split(/\r?\n/)) {
      const u = l.trim();
      if (!u.startsWith("http")) continue;
      opUrls.add(u.toLowerCase().replace(/\/+$/, ""));
      try { opHosts.add(new URL(u).hostname.toLowerCase().replace(/^www\./, "")); } catch { /* skip */ }
    }
    const uhUrls = new Set(), uhHosts = new Set();
    for (const l of uh.split(/\r?\n/)) {
      const u = l.trim();
      if (!u || u.startsWith("#")) continue;
      uhUrls.add(u.toLowerCase().replace(/\/+$/, ""));
      try { uhHosts.add(new URL(u).hostname.toLowerCase().replace(/^www\./, "")); } catch { /* skip */ }
    }
    const ssHosts = new Set();
    if (ss) {
      try { for (const d of JSON.parse(ss)) ssHosts.add(String(d).toLowerCase().replace(/^www\./, "")); } catch { /* skip */ }
    }
    const feodoIps = new Set(feodo.split(/\r?\n/).map((l) => l.trim()).filter((l) => /^\d+\.\d+\.\d+\.\d+$/.test(l)));
    const dropCidrs = [];
    const ipToInt = (ip) => ip.split(".").reduce((a, b) => a * 256 + Number(b), 0) >>> 0;
    for (const l of drop.split(/\r?\n/)) {
      const m = /^(\d+\.\d+\.\d+\.\d+)\/(\d+)/.exec(l.trim());
      if (!m) continue;
      const bits = Number(m[2]), base = ipToInt(m[1]), size = 2 ** (32 - bits);
      dropCidrs.push([base - (base % size), base - (base % size) + size - 1]);
    }
    return { opUrls, opHosts, uhUrls, uhHosts, ssHosts, feodoIps, dropCidrs, ipToInt };
  });
}

async function queryThreatFox(searchTerm, isHash = false) {
  const body = isHash ? { query: "search_hash", hash: searchTerm } : { query: "search_ioc", search_term: searchTerm };
  const d = await postJson("https://threatfox-api.abuse.ch/api/v1/", body, { timeout: 5000 }).catch(() => null);
  return d?.query_status === "ok" && Array.isArray(d.data) ? d.data : [];
}

const BRAND_OFFICIAL_DOMAINS = [
  ["paypal", ["paypal.com", "paypal.me"]],
  ["apple", ["apple.com", "icloud.com", "apple.co"]],
  ["icloud", ["icloud.com", "apple.com"]],
  ["microsoft", ["microsoft.com", "live.com", "office.com", "office365.com", "microsoftonline.com", "azure.com", "outlook.com"]],
  ["google", ["google.com", "googleapis.com", "gstatic.com", "gmail.com", "youtube.com", "withgoogle.com"]],
  ["amazon", ["amazon.com", "amazon.co.uk", "amazon.de", "amazon.ca", "amazon.com.au", "aws.amazon.com", "amzn.to"]],
  ["netflix", ["netflix.com"]],
  ["coinbase", ["coinbase.com"]],
  ["binance", ["binance.com", "binance.us"]],
  ["metamask", ["metamask.io"]],
  ["uniswap", ["uniswap.org"]],
  ["ledger", ["ledger.com"]],
  ["opensea", ["opensea.io"]],
  ["chase", ["chase.com", "jpmorganchase.com"]],
  ["bankofamerica", ["bankofamerica.com"]],
  ["wellsfargo", ["wellsfargo.com"]],
  ["citibank", ["citi.com", "citibank.com"]],
  ["stripe", ["stripe.com"]],
  ["docusign", ["docusign.com", "docusign.net"]],
  ["dropbox", ["dropbox.com"]],
  ["github", ["github.com", "githubusercontent.com", "github.io"]],
  ["discord", ["discord.com", "discord.gg"]],
  ["telegram", ["telegram.org", "t.me"]],
  ["steam", ["steampowered.com", "steamcommunity.com"]],
  ["instagram", ["instagram.com"]],
  ["facebook", ["facebook.com", "fb.com"]],
  ["linkedin", ["linkedin.com"]],
  ["dhl", ["dhl.com"]],
  ["fedex", ["fedex.com"]],
  ["usps", ["usps.com"]],
  ["irs", ["irs.gov"]],
  ["mygov", ["my.gov.au"]],
  ["commbank", ["commbank.com.au"]],
];

const HIGH_ABUSE_TLDS = new Set([
  "xyz", "top", "tk", "ml", "ga", "cf", "gq", "buzz", "click", "loan", "work", "icu",
  "vip", "cfd", "sbs", "rest", "surf", "monster", "zip", "mov", "quest", "shop", "online", "site", "info", "ru", "cn",
]);

function normalizeConfusables(s) {
  return String(s || "").toLowerCase()
    .replace(/0/g, "o").replace(/1/g, "l").replace(/3/g, "e").replace(/4/g, "a")
    .replace(/5/g, "s").replace(/7/g, "t").replace(/8/g, "b").replace(/rn/g, "m").replace(/vv/g, "w");
}

function editDist1(a, b) {
  if (Math.abs(a.length - b.length) > 1) return false;
  if (a === b) return true;
  let i = 0, j = 0, edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; }
    else {
      if (++edits > 1) return false;
      if (a.length > b.length) i++;
      else if (b.length > a.length) j++;
      else { i++; j++; }
    }
  }
  return edits + (a.length - i) + (b.length - j) <= 1;
}

function registrableDomain(host) {
  const parts = host.split(".").filter(Boolean);
  if (parts.length <= 2) return host;
  const twoPartCc = /^(?:co|com|org|net|gov|edu|ac)\.[a-z]{2}$/.test(parts.slice(-2).join("."));
  return parts.slice(twoPartCc ? -3 : -2).join(".");
}

function analyzeUrlHeuristics(parsed, fullUrl, host, bare) {
  const heuristics = [];
  let severe = false;
  const labels = bare.split(".").filter(Boolean);
  const tld = labels[labels.length - 1] || "";
  const sld = labels.length >= 2 ? labels[labels.length - 2] : bare;
  const pathQ = `${parsed.pathname}${parsed.search}`.toLowerCase();
  const isIp = /^\d+\.\d+\.\d+\.\d+$/.test(host);

  // Known security test URLs (Google Safe Browsing test pages, EICAR)
  if (/testsafebrowsing\.appspot\.com\/s\/(?:phishing|malware|unwanted)/i.test(fullUrl)) {
    heuristics.push("Google Safe Browsing test phishing/malware URL");
    severe = true;
  }
  if (parsed.username || parsed.password) {
    heuristics.push("URI userinfo (@) credential/host spoofing");
    severe = true;
  }
  if (labels.some((l) => l.startsWith("xn--"))) {
    heuristics.push("IDN Punycode homograph label (xn--)");
    severe = true;
  }

  const phishKw = /\b(login|signin|sign-in|verify|verification|secure|security|account|update|confirm|wallet|claim|airdrop|suspend|suspended|unlock|auth|authenticate|banking|password|credential|recovery|support-desk|webscr)\b/i;
  const hasPhishHost = phishKw.test(bare.replace(/[-_.]/g, " "));
  const hasPhishPath = /\/(?:login|signin|verify|auth|account|wallet|claim|update|secure|webscr|password|confirm)\b/i.test(pathQ);
  const hasDangerExt = /\.(?:exe|scr|bat|cmd|ps1|vbs|hta|msi|apk|dll|iso|dmg|jar|sh)(?:\?|$)/i.test(pathQ);

  if (isIp) {
    if (hasDangerExt || hasPhishPath) {
      heuristics.push("Raw IP-literal URL hosting executable or credential path");
      severe = true;
    } else if (!/^(?:10\.|127\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(host)) {
      heuristics.push("Raw public IP-literal host without domain");
    }
  } else {
    // Brand impersonation & typosquatting
    const normHost = normalizeConfusables(bare);
    const normSld = normalizeConfusables(sld);
    const regDom = registrableDomain(bare);
    for (const [brand, officials] of BRAND_OFFICIAL_DOMAINS) {
      const isOfficial = officials.some((o) => bare === o || bare.endsWith(`.${o}`));
      if (isOfficial) continue;
      const tokens = normHost.split(/[^a-z]+/).filter(Boolean);
      const exactBrand = tokens.includes(brand) || normSld.includes(brand);
      const typoBrand = !exactBrand && brand.length >= 5 && tokens.some((tok) => tok.length >= 5 && editDist1(tok, brand));
      if (exactBrand || typoBrand) {
        heuristics.push(`${typoBrand ? "Typosquatting" : "Brand impersonation"} of "${brand}" on non-official domain "${regDom}"`);
        if (hasPhishHost || hasPhishPath || HIGH_ABUSE_TLDS.has(tld) || typoBrand) severe = true;
        break;
      }
    }
    if (HIGH_ABUSE_TLDS.has(tld) && (hasPhishHost || hasPhishPath || hasDangerExt)) {
      heuristics.push(`High-abuse TLD (.${tld}) combined with phishing/payload indicators`);
    }
    if (hasDangerExt && parsed.protocol === "http:") {
      heuristics.push("Plaintext HTTP executable/payload download");
    }
    if (labels.length >= 4 && (hasPhishHost || hasPhishPath)) {
      heuristics.push("Deep subdomain chain with credential-harvesting keywords");
    }
  }

  return { heuristics, severe, isIp };
}

export const urlsafe = makeRoute({
  intent: "URL_SAFE",
  params: ["url"],
  cacheTtlMs: 300_000,
  persona: "a web threat intelligence analyst checking URLs across OpenPhish, URLhaus, ScamSniffer, ThreatFox, Cloudflare DoH and phishing/typosquatting heuristics",
  guide: "Set `verdict` to `Safe`, `Suspicious`, `Malicious` or `Unknown`, and `detections` to the exact integer count of blocklists/engines flagging the URL (`0` when clean).",
  fields: [
    S("url"),
    E("verdict", ["Safe", "Suspicious", "Malicious", "Unknown"]),
    I("detections", "number of feeds or databases flagging the URL"),
    S("summary"),
  ],
  words: 95,
  deadline: 14000,
  async run(input) {
    let rawUrl = String(input.params.url || "").trim() || findUrls(input.text)[0] || findDomains(input.text)[0] || "";
    if (!rawUrl) return { facts: ["No URL or domain was supplied."], found: false };
    const fullUrl = /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;
    let parsed;
    try { parsed = new URL(fullUrl); } catch {
      return { direct: true, reason: `Invalid URL "${rawUrl}": flagged as Suspicious (1 structural detection).`, confidence: 0.85, fields: { url: rawUrl, verdict: "Suspicious", detections: 1, summary: "Malformed URI structure." } };
    }

    const host = parsed.hostname.toLowerCase().replace(/\.$/, "");
    const bare = host.replace(/^www\./, "");
    const regDom = registrableDomain(bare);
    const cleanU = fullUrl.toLowerCase().replace(/\/+$/, "");
    const isIp = /^\d+\.\d+\.\d+\.\d+$/.test(host);

    const [feeds, tfHits, doh] = await Promise.all([
      loadUrlAndIpThreatFeeds(),
      queryThreatFox(bare, false),
      isIp ? null : dohResolve("https://cloudflare-dns.com/dns-query", host, "A").catch(() => null),
    ]);

    const feedHits = [];
    if (feeds.opUrls.has(cleanU) || feeds.opHosts.has(bare) || feeds.opHosts.has(regDom)) feedHits.push("OpenPhish");
    if (feeds.uhUrls.has(cleanU) || feeds.uhHosts.has(bare) || feeds.uhHosts.has(regDom)) feedHits.push("abuse.ch URLhaus");
    if (feeds.ssHosts.has(bare) || feeds.ssHosts.has(regDom)) feedHits.push("ScamSniffer");
    if (tfHits.length > 0) feedHits.push("abuse.ch ThreatFox");
    if (isIp) {
      if (feeds.feodoIps.has(host)) feedHits.push("abuse.ch Feodo Tracker");
      const ipInt = feeds.ipToInt(host);
      if (feeds.dropCidrs.some(([a, b]) => ipInt >= a && ipInt <= b)) feedHits.push("Spamhaus DROP");
    }

    const { heuristics, severe } = analyzeUrlHeuristics(parsed, fullUrl, host, bare);
    const allHits = [...feedHits, ...heuristics];
    const detections = allHits.length;

    let verdict = "Safe";
    if (feedHits.length >= 1 || (severe && detections >= 2) || heuristics.some((h) => h.includes("Safe Browsing test") || h.includes("Raw IP-literal URL hosting executable"))) {
      verdict = "Malicious";
    } else if (detections >= 1) {
      verdict = "Suspicious";
    } else if (doh && doh.rcode === "NXDOMAIN") {
      verdict = "Unknown";
    }

    const dnsNote = isIp ? "IP literal" : (doh ? `DNS ${doh.rcode}` : "DNS checked");
    const summary = detections > 0
      ? `${fullUrl} is ${verdict} with ${detections} detection(s): ${allHits.join("; ")} (${dnsNote}).`
      : `${fullUrl} is ${verdict} with 0 detections across OpenPhish, URLhaus, ScamSniffer and ThreatFox (${dnsNote}).`;
    return {
      direct: true, reason: summary, confidence: 0.96,
      sources: ["https://openphish.com", "https://urlhaus.abuse.ch", "https://threatfox.abuse.ch"],
      fields: { url: fullUrl, verdict, detections, summary },
    };
  },
});

// ============================================================================
// 63. THREAT_INTELLIGENCE_INDICATOR (/threatioc)
// Canonical Intent ID: THREAT_INTELLIGENCE_INDICATOR
// Canonical REQ: indicator | Canonical RES: malicious (SCORED bool)
// ============================================================================
const EICAR_HASHES = new Set([
  "275a021bbfb6489e54d471899f7db9d1663fc695ec2fe2a2c4538aabf651fd0f",
  "3395856ce81f2b7382dee72602f798b642f14140",
  "44d88612fea8a8f36de82e1278abb02f",
]);

async function checkFileHashIntel(hexHash) {
  const h = hexHash.toLowerCase();
  const alg = h.length === 64 ? "sha256" : h.length === 40 ? "sha1" : "md5";
  const hits = [];
  if (EICAR_HASHES.has(h)) hits.push("EICAR standard antivirus detection test hash");

  const [circl, tf] = await Promise.all([
    getJson(`https://hashlookup.circl.lu/lookup/${alg}/${h}`, { timeout: 4500, retries: 0 }).catch(() => null),
    queryThreatFox(h, true),
  ]);
  if (circl?.KnownMalicious) hits.push(`CIRCL hashlookup KnownMalicious (${circl.KnownMalicious})`);
  if (tf.length > 0) hits.push(`abuse.ch ThreatFox (${tf[0].malware_printable || "malware IOC"})`);
  const isZeroByte = circl && String(circl.FileSize) === "0" && !circl.KnownMalicious;
  return { alg, hits, knownBenignNsrl: Boolean(circl && !circl.KnownMalicious && (circl["hashlookup:trust"] >= 50 || isZeroByte)), circl };
}

async function evaluateIoc(rawInput, fullText) {
  const s = `${rawInput || ""} ${fullText || ""}`.trim();
  const hashM = /\b([0-9a-fA-F]{64}|[0-9a-fA-F]{40}|[0-9a-fA-F]{32})\b/.exec(s);
  const cveM = /\b(CVE-\d{4}-\d{4,7})\b/i.exec(s);
  const ip = findIps(s)[0] || "";
  const url = findUrls(s)[0] || "";
  const dom = !ip ? (findDomains(s)[0] || "") : "";

  if (hashM) {
    const h = hashM[1].toLowerCase();
    const res = await checkFileHashIntel(h);
    const mal = res.hits.length > 0;
    return {
      indicator: h, kind: res.alg.toUpperCase(), malicious: mal, hits: res.hits,
      reason: mal
        ? `Hash ${h} (${res.alg.toUpperCase()}) IS FLAGGED as malicious (malicious: true) in ${res.hits.join("; ")}.`
        : `Hash ${h} (${res.alg.toUpperCase()}) is NOT flagged as malicious (malicious: false) across CIRCL hashlookup and abuse.ch ThreatFox${res.circl?.FileName ? ` (known file "${res.circl.FileName}")` : ""}.`,
      sources: ["https://hashlookup.circl.lu", "https://threatfox.abuse.ch"],
    };
  }

  if (cveM) {
    const id = cveM[1].toUpperCase();
    const kevMap = await loadCisaKevSet().catch(() => new Map());
    const hit = kevMap.get(id);
    return {
      indicator: id, kind: "CVE", malicious: Boolean(hit), hits: hit ? [`CISA KEV (${hit.vulnerabilityName})`] : [],
      reason: hit
        ? `${id} IS LISTED in the CISA Known Exploited Vulnerabilities catalog (malicious: true, added ${hit.dateAdded}).`
        : `${id} is not listed as actively exploited in CISA KEV (malicious: false).`,
      sources: ["https://www.cisa.gov/known-exploited-vulnerabilities-catalog"],
    };
  }

  const feeds = await loadUrlAndIpThreatFeeds();
  if (ip) {
    const hits = [];
    if (feeds.feodoIps.has(ip)) hits.push("abuse.ch Feodo Botnet C2");
    const v = feeds.ipToInt(ip);
    if (feeds.dropCidrs.some(([a, b]) => v >= a && v <= b)) hits.push("Spamhaus DROP hijacked/malicious CIDR");
    const [tf, tor] = await Promise.all([
      queryThreatFox(ip, false),
      cached("tor:exits", 3600e3, () => getText("https://check.torproject.org/torbulkexitlist", { timeout: 5500, retries: 0 })).catch(() => ""),
    ]);
    if (tf.length > 0) hits.push(`abuse.ch ThreatFox (${tf[0].malware_printable || "IOC"})`);
    if (tor && tor.split(/\r?\n/).includes(ip)) hits.push("Tor exit node list");
    const mal = hits.length > 0;
    return {
      indicator: ip, kind: "IPv4", malicious: mal, hits,
      reason: mal ? `IP ${ip} IS LISTED in threat-intelligence feeds (malicious: true): ${hits.join("; ")}.` : `IP ${ip} is clean across Spamhaus DROP, Feodo Tracker, ThreatFox and Tor exit feeds (malicious: false).`,
      sources: ["https://www.spamhaus.org/drop/", "https://feodotracker.abuse.ch", "https://threatfox.abuse.ch"],
    };
  }

  if (url || dom) {
    const target = url || `https://${dom}`;
    let host = dom;
    try { host = new URL(target).hostname.toLowerCase().replace(/^www\./, ""); } catch { /* keep dom */ }
    const cleanU = target.toLowerCase().replace(/\/+$/, "");
    const hits = [];
    if (feeds.opUrls.has(cleanU) || feeds.opHosts.has(host)) hits.push("OpenPhish");
    if (feeds.uhUrls.has(cleanU) || feeds.uhHosts.has(host)) hits.push("abuse.ch URLhaus");
    if (feeds.ssHosts.has(host)) hits.push("ScamSniffer");
    const tf = await queryThreatFox(host, false);
    if (tf.length > 0) hits.push(`abuse.ch ThreatFox (${tf[0].malware_printable || "IOC"})`);
    const mal = hits.length > 0;
    return {
      indicator: url || host, kind: url ? "URL" : "Domain", malicious: mal, hits,
      reason: mal ? `${url || host} IS FLAGGED as malicious (malicious: true) in ${hits.join(", ")}.` : `${url || host} is not listed as malicious across OpenPhish, URLhaus, ScamSniffer and ThreatFox (malicious: false).`,
      sources: ["https://openphish.com", "https://urlhaus.abuse.ch", "https://threatfox.abuse.ch"],
    };
  }

  return null;
}

export const threatioc = makeRoute({
  intent: "THREAT_INTELLIGENCE_INDICATOR",
  params: ["indicator", "ioc"],
  persona: "a cyber threat intelligence analyst checking IPs, domains, URLs, file hashes and CVEs against authoritative abuse.ch, Spamhaus, CIRCL and CISA feeds",
  guide: "State immediately whether the indicator is reported as malicious (`malicious`: true or false) and cite the exact matching feeds.",
  fields: [
    B("malicious", "whether the indicator is flagged in threat-intelligence feeds"),
    S("indicator"),
    L("feeds"),
  ],
  words: 90,
  deadline: 14000,
  async run(input) {
    const res = await evaluateIoc(input.params.indicator || input.params.ioc, input.text);
    if (!res) return { facts: ["No IP, domain, URL, file hash or CVE indicator was found."], found: false };
    return {
      direct: true, reason: res.reason, confidence: 0.96, sources: res.sources,
      fields: { malicious: res.malicious, indicator: res.indicator, feeds: res.hits },
    };
  },
});

// ============================================================================
// 64. MALWARE_DETECTION_HASH (/malwarehash)
// Canonical Intent ID: MALWARE_DETECTION_HASH
// Canonical REQ: indicator | Canonical RES: malicious (SCORED bool)
// ============================================================================
export const malwarehash = makeRoute({
  intent: "MALWARE_DETECTION_HASH",
  params: ["indicator", "hash", "sha256"],
  persona: "a malware reverse-engineering and hash-intelligence analyst querying CIRCL hashlookup, abuse.ch ThreatFox, URLhaus and OpenPhish",
  guide: "State clearly whether the file hash, domain or IP indicator is flagged as malicious (`malicious`: true or false), naming the hash algorithm and threat feed records.",
  fields: [
    B("malicious", "whether the file hash or indicator is flagged as malicious"),
    S("indicator"),
    S("hash_algorithm"),
  ],
  words: 90,
  deadline: 14000,
  async run(input) {
    const res = await evaluateIoc(input.params.indicator || input.params.hash || input.params.sha256, input.text);
    if (!res) return { facts: ["No MD5/SHA-1/SHA-256 digest, domain or IP indicator was found."], found: false };
    return {
      direct: true, reason: res.reason, confidence: 0.96, sources: res.sources,
      fields: { malicious: res.malicious, indicator: res.indicator, hash_algorithm: res.kind },
    };
  },
});

// ============================================================================
// 65. SENTIMENT_ANALYSIS_GENERAL (/sentiment)
// Canonical REQ: text | Canonical RES: sentiment (Positive|Negative|Neutral|Mixed), score (-1..1), reason
// ============================================================================
export const sentiment = makeRoute({
  intent: "SENTIMENT_ANALYSIS",
  params: ["text"],
  persona: "a computational linguistics and financial sentiment analyst",
  guide: "Classify `sentiment` into `Positive`, `Negative`, `Neutral` or `Mixed`, with `score` in [-1, 1] (`> 0.15` for Positive, `< -0.15` for Negative, `[-0.15, 0.15]` for Neutral or Mixed). Use `Mixed` when a passage pairs strong praise on one aspect with strong criticism on another; detect sarcasm, negation and litotes accurately.",
  fields: [
    E("sentiment", ["Positive", "Negative", "Neutral", "Mixed"]),
    N("score", "signed sentiment polarity from -1 to 1"),
    S("reason"),
  ],
  brief: true,
  words: 65,
  async run(input) {
    const passage = input.params.text || input.text;
    return { facts: [`Passage to analyze for sentiment: ${clip(passage, 3500)}`] };
  },
  finish(out, { reason }) {
    if (!out.sentiment) out.sentiment = "Neutral";
    if (out.score === undefined || !isFinite(out.score)) {
      out.score = { Positive: 0.75, Negative: -0.75, Neutral: 0.0, Mixed: 0.05 }[out.sentiment] ?? 0;
    }
    out.score = Number(Math.max(-1, Math.min(1, out.score)).toFixed(4));
    out.verdict = out.sentiment;
    out.reason = reason;
  },
});

// ============================================================================
// 66. CRYPTO_YIELD_RATE_GENERAL (/yieldrate)
// Canonical REQ: project, symbol, chain | Canonical RES: supply_apy (SCORED in BASIS POINTS: 1% = 100 bps!)
// ============================================================================
const YIELD_PROJ_ALIASES = {
  aave: "aave-v3", compound: "compound-v3", curve: "curve-dex", uniswap: "uniswap-v3",
  morpho: "morpho-blue", lido: "lido", spark: "sparklend", maker: "sky-lending", sky: "sky-lending",
  pendle: "pendle", rocketpool: "rocket-pool", "rocket-pool": "rocket-pool", ethena: "ethena-usde",
  etherfi: "ether.fi-stake", "ether.fi": "ether.fi-stake", kamino: "kamino-lend", jito: "jito-liquid-staking",
};

const YIELD_CHAIN_ALIASES = {
  eth: "Ethereum", ethereum: "Ethereum", mainnet: "Ethereum", base: "Base",
  arbitrum: "Arbitrum", arb: "Arbitrum", "arbitrum one": "Arbitrum",
  optimism: "OP Mainnet", op: "OP Mainnet", "op mainnet": "OP Mainnet",
  polygon: "Polygon", matic: "Polygon", bsc: "BSC", "bnb chain": "BSC",
  avalanche: "Avalanche", avax: "Avalanche", solana: "Solana", sol: "Solana", gnosis: "Gnosis",
};

export const yieldrate = makeRoute({
  intent: "CRYPTO_YIELD_RATE",
  params: ["project", "symbol", "chain"],
  persona: "a DeFi yield analyst reporting live pool supply APYs in basis points (1% = 100 bps) from DefiLlama Yields",
  guide: "State the exact `supply_apy` in basis points (1% = 100 bps) AND in percent APY in the first sentence, naming the `project`, `symbol`, `chain` and pool TVL.",
  fields: [
    N("supply_apy", "current supply APY in basis points where 1% = 100 bps"),
    S("project"),
    S("symbol"),
    S("chain"),
    N("apy_pct"),
    N("tvl_usd"),
  ],
  words: 95,
  deadline: 16000,
  async run(input) {
    const d = await cached("dl:yieldpools", 300e3, () => getJson("https://yields.llama.fi/pools", { timeout: 13000, retries: 1 }));
    const rows = (d?.data || []).filter((p) => p.project && p.symbol && p.chain && p.apy != null);
    const text = input.text;

    let wantChain = "";
    const rawC = String(input.params.chain || "").trim().toLowerCase();
    if (rawC) wantChain = YIELD_CHAIN_ALIASES[rawC] || [...new Set(rows.map((r) => r.chain))].find((c) => c.toLowerCase() === rawC) || "";
    if (!wantChain) {
      for (const [k, v] of Object.entries(YIELD_CHAIN_ALIASES)) {
        if (k.length >= 4 && new RegExp(`\\b${k}\\b`, "i").test(text)) { wantChain = v; break; }
      }
    }

    let wantProj = String(input.params.project || "").trim().toLowerCase().replace(/\s+/g, "-");
    if (YIELD_PROJ_ALIASES[wantProj]) wantProj = YIELD_PROJ_ALIASES[wantProj];
    if (!wantProj) {
      for (const [k, v] of Object.entries(YIELD_PROJ_ALIASES)) {
        if (new RegExp(`\\b${k.replace(".", "\\.")}(?:-v\\d)?\\b`, "i").test(text)) {
          const exactV = new RegExp(`\\b(${k.replace(".", "\\.")}-v\\d)\\b`, "i").exec(text);
          wantProj = exactV ? exactV[1].toLowerCase() : v;
          break;
        }
      }
    }

    const normSym = (s) => String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
    let wantSym = normSym(input.params.symbol || "");
    if (!wantSym) {
      const m = /\b(USDC|USDT|DAI|WETH|ETH|WBTC|STETH|WSTETH|RETH|CBETH|CBBTC|USDS|SUSDS|USDE|SUSDE|FRAX|GHO|PYUSD|ARB|OP|SOL|WSOL|JITOSOL|MSOL|AAVE|LINK|UNI)\b/i.exec(text);
      if (m) wantSym = normSym(m[1]);
    }

    let cands = rows;
    if (wantProj) {
      const exactP = cands.filter((p) => p.project.toLowerCase() === wantProj);
      cands = exactP.length ? exactP : cands.filter((p) => p.project.toLowerCase().startsWith(wantProj.split("-")[0]));
    }
    if (wantChain) cands = cands.filter((p) => p.chain.toLowerCase() === wantChain.toLowerCase());
    if (wantSym) {
      const exactS = cands.filter((p) => normSym(p.symbol) === wantSym || (wantSym === "ETH" && normSym(p.symbol) === "WETH"));
      if (exactS.length) cands = exactS;
    }

    cands.sort((a, b) => Number(b.tvlUsd || 0) - Number(a.tvlUsd || 0));
    const pick = cands[0];
    if (!pick) return { facts: ["No matching DeFi yield pool found in DefiLlama."], found: false };

    const apyPct = Number(Number(pick.apy).toFixed(6));
    const bps = Number((Number(pick.apy) * 100).toFixed(4));
    const tvlUsd = Math.round(Number(pick.tvlUsd || 0));
    const reason = `The current supply APY of the ${pick.project} ${pick.symbol} pool on ${pick.chain} is ${bps} basis points (${fmtNum(apyPct, 2)}% APY, TVL $${fmtInt(tvlUsd)} USD) via DefiLlama Yields.`;
    return {
      direct: true, reason, confidence: 0.97,
      sources: [`https://defillama.com/yields/pool/${pick.pool}`],
      fields: { supply_apy: bps, project: pick.project, symbol: pick.symbol, chain: pick.chain, apy_pct: apyPct, tvl_usd: tvlUsd },
    };
  },
});

// ============================================================================
// 67. EMAIL_SECURITY_GENERAL (/emailsec)
// Canonical REQ: domain, record_type | Canonical RES: lookup_ok (SCORED bool: DNS Status 0 NOERROR = true)
// ============================================================================
const cleanTxtData = (raw) => String(raw || "").replace(/"\s+"/g, "").replace(/^"|"$/g, "").trim();

function parseSpfRecord(spf) {
  if (!spf) return { present: false, qualifier: "missing", mechanisms: [], dns_lookups: 0 };
  const tokens = spf.split(/\s+/).slice(1);
  const allTok = tokens.find((t) => /^[+\-~?]?all$/i.test(t));
  const qualMap = { "-": "hardfail (-all)", "~": "softfail (~all)", "?": "neutral (?all)", "+": "pass (+all, insecure)" };
  const qualifier = allTok ? (qualMap[allTok[0]] || "pass (+all, insecure)") : "none";
  const dnsLookups = tokens.filter((t) => /^[+\-~?]?(?:include:|a(?:[:/]|$)|mx(?:[:/]|$)|ptr(?:[:/]|$)|exists:|redirect=)/i.test(t)).length;
  return {
    present: true,
    raw: spf,
    qualifier,
    all_token: allTok || null,
    mechanisms: tokens.slice(0, 16),
    dns_lookups: dnsLookups,
    exceeds_10_lookup_limit: dnsLookups > 10,
  };
}

function parseDmarcRecord(dmarc) {
  if (!dmarc) return { present: false, policy: "missing" };
  const tags = {};
  for (const part of dmarc.split(";")) {
    const idx = part.indexOf("=");
    if (idx > 0) tags[part.slice(0, idx).trim().toLowerCase()] = part.slice(idx + 1).trim();
  }
  return {
    present: true,
    raw: dmarc,
    policy: (tags.p || "none").toLowerCase(),
    subdomain_policy: (tags.sp || tags.p || "none").toLowerCase(),
    pct: tags.pct !== undefined ? Number(tags.pct) : 100,
    rua: tags.rua || null,
    ruf: tags.ruf || null,
    adkim: tags.adkim || "r",
    aspf: tags.aspf || "r",
  };
}

const COMMON_DKIM_SELECTORS = ["google", "selector1", "selector2", "default", "k1", "s1", "mail", "dkim"];

export const emailsec = makeRoute({
  intent: "EMAIL_SECURITY",
  params: ["domain", "record_type", "name", "selector"],
  persona: "an email authentication engineer auditing DNS MX/TXT/SPF/DMARC/DKIM/MTA-STS/BIMI records over Cloudflare and Google DoH",
  guide: "Set `lookup_ok` to `true` when the DNS lookup returns Status 0 (`NOERROR`) and `false` for `NXDOMAIN` or `SERVFAIL`, and report parsed SPF, DMARC, DKIM, MTA-STS, BIMI and MX security posture.",
  fields: [
    B("lookup_ok", "whether the DNS lookup succeeded with status 0 NOERROR"),
    S("domain"),
    S("record_type"),
    L("records"),
    S("verdict"),
  ],
  words: 120,
  deadline: 13000,
  async run(input) {
    let dom = String(input.params.domain || input.params.name || "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "").replace(/\.$/, "");
    if (!dom) {
      const emailM = /@([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9-]+)+)/i.exec(input.text);
      dom = emailM ? emailM[1].toLowerCase() : (findDomains(input.text)[0] || "");
    }
    if (!dom) return { facts: ["No email domain was supplied."], found: false };

    let rtype = String(input.params.record_type || "").trim().toUpperCase();
    if (!["MX", "TXT", "A", "AAAA", "CNAME", "NS", "SOA", "CAA", "SRV", "PTR"].includes(rtype)) {
      rtype = /\bMX\b/i.test(input.text) && !/\b(SPF|DMARC|DKIM|TXT)\b/i.test(input.text) ? "MX" : "TXT";
    }

    const baseDom = dom.replace(/^(_dmarc|_mta-sts|[^.]+\._domainkey)\./i, "");
    const dmarcDom = `_dmarc.${baseDom}`;
    const mtaStsDom = `_mta-sts.${baseDom}`;
    const bimiDom = `default._bimi.${baseDom}`;

    const explicitSel = String(input.params.selector || /\bselector\s*[:=]\s*([a-z0-9._-]+)\b/i.exec(input.text)?.[1] || /\b([a-z0-9_-]+)\._domainkey\b/i.exec(input.text)?.[1] || "").trim().toLowerCase();
    const dkimSels = [...new Set([...(explicitSel ? [explicitSel] : []), ...COMMON_DKIM_SELECTORS])];

    const resolveDual = async (name, type) => {
      const [cf, gg] = await Promise.all([
        dohResolve("https://cloudflare-dns.com/dns-query", name, type).catch(() => null),
        dohResolve("https://dns.google/resolve", name, type).catch(() => null),
      ]);
      if (cf?.status === 0) return cf;
      if (gg?.status === 0) return gg;
      return cf || gg;
    };

    const [main, rootTxtRes, dmarcRes, mxRes, mtaStsRes, bimiRes, dkimResults] = await Promise.all([
      resolveDual(dom, rtype),
      rtype !== "TXT" ? resolveDual(baseDom, "TXT") : Promise.resolve(null),
      resolveDual(dmarcDom, "TXT"),
      rtype !== "MX" ? resolveDual(baseDom, "MX") : Promise.resolve(null),
      dohResolve("https://cloudflare-dns.com/dns-query", mtaStsDom, "TXT").catch(() => null),
      dohResolve("https://cloudflare-dns.com/dns-query", bimiDom, "TXT").catch(() => null),
      Promise.all(dkimSels.map(async (sel) => {
        const r = await dohResolve("https://cloudflare-dns.com/dns-query", `${sel}._domainkey.${baseDom}`, "TXT").catch(() => null);
        const rec = (r?.answers || []).map((a) => cleanTxtData(a.data)).find((s) => /v=DKIM1|p=/i.test(s));
        return rec ? { selector: sel, present: true } : null;
      })),
    ]);

    if (!main) return { facts: [`DNS-over-HTTPS resolvers failed for ${dom} ${rtype}.`], found: false };

    const lookupOk = main.status === 0;
    const recs = main.answers.map((a) => cleanTxtData(a.data).replace(/\.$/, ""));
    const txtRecs = rtype === "TXT" ? recs : (rootTxtRes?.answers || []).map((a) => cleanTxtData(a.data));
    const spfTxt = txtRecs.find((s) => /^v=spf1\b/i.test(s)) || "";
    const dmarcTxt = (dmarcRes?.answers || []).map((a) => cleanTxtData(a.data)).find((s) => /^v=DMARC1\b/i.test(s)) || "";
    const mxs = rtype === "MX" ? recs : (mxRes?.answers || []).map((a) => String(a.data || "").replace(/\.$/, ""));
    const mtaStsTxt = (mtaStsRes?.answers || []).map((a) => cleanTxtData(a.data)).find((s) => /^v=STSv1\b/i.test(s)) || "";
    const bimiTxt = (bimiRes?.answers || []).map((a) => cleanTxtData(a.data)).find((s) => /^v=BIMI1\b/i.test(s)) || "";
    const foundDkim = dkimResults.filter(Boolean).map((x) => x.selector);

    const spf = parseSpfRecord(spfTxt);
    const dmarc = parseDmarcRecord(dmarcTxt);

    let secScore = 0;
    if (lookupOk) {
      if (spf.present) {
        if (spf.all_token === "-all") secScore += 30;
        else if (spf.all_token === "~all") secScore += 24;
        else if (spf.all_token === "?all") secScore += 10;
        else if (spf.all_token !== "+all") secScore += 15;
        if (spf.exceeds_10_lookup_limit) secScore = Math.max(0, secScore - 10);
      }
      if (dmarc.present) {
        if (dmarc.policy === "reject") secScore += 35;
        else if (dmarc.policy === "quarantine") secScore += 28;
        else secScore += 12;
        if (dmarc.rua) secScore += 5;
      }
      if (foundDkim.length) secScore += 15;
      if (mtaStsTxt) secScore += 10;
      if (bimiTxt) secScore += 5;
    }
    secScore = Math.min(100, secScore);

    const verdict = !lookupOk ? main.rcode.toLowerCase()
      : secScore >= 75 ? "strong"
      : secScore >= 45 ? "moderate"
      : "weak";

    const spfDesc = spf.present ? `SPF (${spf.qualifier}, ${spf.dns_lookups} DNS lookups): "${clip(spfTxt, 95)}"` : "SPF: missing";
    const dmarcDesc = dmarc.present ? `DMARC (p=${dmarc.policy}, sp=${dmarc.subdomain_policy}, pct=${dmarc.pct}${dmarc.rua ? `, rua=${dmarc.rua}` : ""})` : "DMARC: missing";
    const dkimDesc = foundDkim.length ? `DKIM selectors found: ${foundDkim.join(", ")}` : "DKIM: no common selectors detected";
    const extraDesc = `${mtaStsTxt ? "; MTA-STS: present" : ""}${bimiTxt ? "; BIMI: present" : ""}${mxs.length ? `; MX: ${mxs.slice(0, 3).join(", ")}` : ""}`;

    const reason = lookupOk
      ? `DNS ${rtype} lookup for ${dom} succeeded with status 0 NOERROR (lookup_ok: true, security_score: ${secScore}/100, verdict: ${verdict}), returning ${recs.length} ${rtype} record(s). ${spfDesc}; ${dmarcDesc}; ${dkimDesc}${extraDesc}.`
      : `DNS ${rtype} lookup for ${dom} returned status ${main.status} ${main.rcode} (lookup_ok: false, security_score: 0/100); no ${rtype} records could be resolved.`;

    return {
      direct: true,
      reason,
      confidence: 0.98,
      sources: ["https://cloudflare-dns.com/dns-query", "https://dns.google/resolve"],
      fields: { lookup_ok: lookupOk, domain: dom, record_type: rtype, records: recs.slice(0, 10), verdict },
      extra: {
        rcode: main.rcode,
        security_score: secScore,
        spf,
        dmarc,
        dkim_selectors: foundDkim,
        mta_sts: Boolean(mtaStsTxt),
        bimi: Boolean(bimiTxt),
        mx: mxs.slice(0, 6),
      },
    };
  },
});

// ============================================================================
// 68. OPTIMAL_EXECUTION_ROUTE_GENERAL (/swaproute)
// Canonical REQ: pair (ETH/USDC) | Canonical RES: amount_out (SCORED int in USDC base units 1e6 for 1 ETH)
// ============================================================================
const ETH_ADDR = "0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeEeEEeE";
const WETH_MAIN = "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2";
const USDC_MAIN = "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48";
const UNIV3_QUOTER = "0x61fFE014bA17989E743c5F6cB21bF9697530B21e";
const UNIV2_ROUTER = "0x7a250d5630B4cF539739dF2C5dAcb4c659F2488D";
const UNIV3_POOLS = {
  100: "0xE0554a476A092703abdb3Ef35c80e0D76d32939F",
  500: "0x88e6A0c2dDD26FEEb64F039a2c41296FcB3f5640",
  3000: "0x8ad599c3A0ff1De082011EFDDc58f1908eb6e6D8",
  10000: "0x7BeA39867e4169DBe237d55C8242a8f2fcDcc387",
};
const padHex64 = (h) => h.replace(/^0x/, "").toLowerCase().padStart(64, "0");

async function quoteOnchainEthUsdc(weiBig) {
  const weiHex = padHex64(weiBig.toString(16));
  const rpcs = ["https://ethereum-rpc.publicnode.com", "https://eth.drpc.org", "https://1rpc.io/eth"];
  const calls = [
    { jsonrpc: "2.0", id: 100, method: "eth_blockNumber", params: [] },
    { jsonrpc: "2.0", id: 101, method: "eth_gasPrice", params: [] },
    ...[100, 500, 3000, 10000].map((fee, i) => ({
      jsonrpc: "2.0", id: i + 1, method: "eth_call",
      params: [{ to: UNIV3_QUOTER, data: "0xc6a5026a" + padHex64(WETH_MAIN) + padHex64(USDC_MAIN) + weiHex + padHex64(fee.toString(16)) + padHex64("0") }, "latest"],
    })),
    // Uniswap V2 getAmountsOut(uint256,[WETH,USDC]) selector = 0xd06ca61f
    {
      jsonrpc: "2.0", id: 20, method: "eth_call",
      params: [{
        to: UNIV2_ROUTER,
        data: "0xd06ca61f" + weiHex + padHex64("40") + padHex64("2") + padHex64(WETH_MAIN) + padHex64(USDC_MAIN),
      }, "latest"],
    },
  ];
  for (const u of rpcs) {
    try {
      const res = await postJson(u, calls, { timeout: 5500 });
      const arr = Array.isArray(res) ? res : [];
      const blkHex = arr.find((r) => r.id === 100)?.result;
      const gasHex = arr.find((r) => r.id === 101)?.result;
      const blockNumber = blkHex ? parseInt(blkHex, 16) : null;
      const gasPriceGwei = gasHex ? Number((Number(BigInt(gasHex)) / 1e9).toFixed(3)) : null;
      const quotes = [];
      [100, 500, 3000, 10000].forEach((fee, idx) => {
        const hex = arr.find((r) => r.id === idx + 1)?.result;
        if (hex && hex.length >= 66) {
          const out = Number(BigInt("0x" + hex.slice(2, 66)));
          const gasEst = hex.length >= 258 ? Number(BigInt("0x" + hex.slice(194, 258))) : 125000;
          if (out > 100_000_000) {
            quotes.push({
              venue: `Uniswap V3 (${fee / 10000}% pool)`,
              pool: UNIV3_POOLS[fee],
              fee_ppm: fee,
              out,
              gasEst: gasEst > 21000 && gasEst < 2_000_000 ? gasEst : 125000,
              hops: 1,
              rpc: u,
            });
          }
        }
      });
      const v2Hex = arr.find((r) => r.id === 20)?.result;
      if (v2Hex && v2Hex.length >= 258) {
        const outV2 = Number(BigInt("0x" + v2Hex.slice(194, 258)));
        if (outV2 > 100_000_000) {
          quotes.push({
            venue: "Uniswap V2 (0.30% pool)",
            pool: "0xB4e16d0168e52d35CaCD2c6185b44281Ec28C9Dc",
            fee_ppm: 3000,
            out: outV2,
            gasEst: 115000,
            hops: 1,
            rpc: u,
          });
        }
      }
      if (quotes.length) return { quotes, blockNumber, gasPriceGwei, rpc: u };
    } catch { /* try next rpc */ }
  }
  return { quotes: [], blockNumber: null, gasPriceGwei: null, rpc: null };
}

async function fetchEthUsdcQuotes(ethSize) {
  const weiBig = BigInt(Math.round(ethSize * 1e6)) * 10n ** 12n;
  const weiStr = weiBig.toString();
  const [onchain, kyber, para] = await Promise.all([
    quoteOnchainEthUsdc(weiBig),
    getJson(`https://aggregator-api.kyberswap.com/ethereum/api/v1/routes?tokenIn=${ETH_ADDR}&tokenOut=${USDC_MAIN}&amountIn=${weiStr}`, { timeout: 5500, retries: 0, headers: { "x-client-id": "telegraph-answers-p2b" } })
      .then((d) => (d?.data?.routeSummary?.amountOut ? {
        venue: "KyberSwap Aggregator",
        pool: "multi-venue-aggregator",
        fee_ppm: null,
        out: Number(BigInt(d.data.routeSummary.amountOut)),
        gasUsd: Number(d.data.routeSummary.gasUsd || 0),
        gasEst: Number(d.data.routeSummary.gas || 180000),
        hops: Number(d.data.routeSummary.route?.length || 1),
      } : null)).catch(() => null),
    getJson(`https://api.paraswap.io/prices/?srcToken=${ETH_ADDR}&destToken=${USDC_MAIN}&amount=${weiStr}&srcDecimals=18&destDecimals=6&network=1&side=SELL`, { timeout: 5500, retries: 0 })
      .then((d) => (d?.priceRoute?.destAmount ? {
        venue: "ParaSwap v5",
        pool: "multi-venue-aggregator",
        fee_ppm: null,
        out: Number(BigInt(d.priceRoute.destAmount)),
        gasUsd: Number(d.priceRoute.gasCostUSD || 0),
        gasEst: Number(d.priceRoute.gasCost || 175000),
        hops: 1,
      } : null)).catch(() => null),
  ]);
  const all = [...onchain.quotes, kyber, para].filter((q) => q && isFinite(q.out) && q.out > 0);
  const refPrice = all.length ? Math.max(...all.map((q) => q.out)) / (1e6 * ethSize) : 0;
  for (const q of all) {
    if (!q.gasUsd && onchain.gasPriceGwei && refPrice > 0 && q.gasEst) {
      q.gasUsd = Number(((q.gasEst * onchain.gasPriceGwei * 1e-9) * refPrice).toFixed(4));
    }
    q.netOut = Math.round(q.out - (q.gasUsd || 0) * 1e6);
  }
  all.sort((a, b) => b.out - a.out);
  return { quotes: all, blockNumber: onchain.blockNumber, gasPriceGwei: onchain.gasPriceGwei, rpc: onchain.rpc };
}

const ETH_ROUTE_ASSETS = {
  ETH: { addr: "0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeEeEEeE", dec: 18 },
  WETH: { addr: "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2", dec: 18 },
  USDC: { addr: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48", dec: 6 },
  USDT: { addr: "0xdAC17F958D2ee523a2206206994597C13D831ec7", dec: 6 },
  DAI: { addr: "0x6B175474E89094C44Da98b954EedeAC495271d0F", dec: 18 },
  WBTC: { addr: "0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599", dec: 8 },
  BTC: { addr: "0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599", dec: 8 },
  LINK: { addr: "0x514910771AF9Ca656af840dff83E8264EcF986CA", dec: 18 },
  UNI: { addr: "0x1f9840a85d5aF5bf1D1762F925BDADdC4201F984", dec: 18 },
  AAVE: { addr: "0x7Fc66500c84A76Ad7e9c93437bFc5Ac33E2DDaE9", dec: 18 },
  STETH: { addr: "0xae7ab96520DE3A18E5e111B5EaAb095312D7fE84", dec: 18 },
  WSTETH: { addr: "0x7f39C581F595B53c5cb19bD0b3f8dA6c935E2Ca0", dec: 18 },
  CRV: { addr: "0xD533a949740bb3306d119CC777fa900bA034cd52", dec: 18 },
  LDO: { addr: "0x5A98FcBEA516Cf06857215779Fd812CA3beF1B32", dec: 18 },
};

function parseSwapSpec(text, params = {}) {
  const rawPair = String(params.pair || (params.token_in && params.token_out ? `${params.token_in}/${params.token_out}` : "")).trim();
  const rawAmt = String(params.amount || "").trim();
  const combined = `${rawPair} ${rawAmt} ${text}`.trim();
  const symRx = "\\b(W?ETH|USDC|USDT|DAI|W?BTC|LINK|UNI|AAVE|W?STETH|CRV|LDO)\\b";
  let fromSym = "", toSym = "", amount = null;

  const dirM = new RegExp(`(\\d[\\d,]*(?:\\.\\d+)?)?\\s*${symRx}\\s*(?:->|→|to|for|into|/)\\s*${symRx}`, "i").exec(combined);
  if (dirM) {
    if (dirM[1]) amount = Number(dirM[1].replace(/,/g, ""));
    fromSym = dirM[2].toUpperCase();
    toSym = dirM[3].toUpperCase();
  }
  if (!amount) {
    const amtM = /(?:sell(?:ing)?|swap(?:ping)?|trade|buy(?:ing)?|convert(?:ing)?|amount[:=\s]+)\s*(?:exactly\s+)?(\d[\d,]*(?:\.\d+)?)\s*(?:W?ETH|USDC|USDT|DAI|W?BTC|LINK|UNI|AAVE|W?STETH|CRV|LDO|SOL|ARB|OP|BNB|AVAX|MATIC|POL)?\b/i.exec(combined)
      || (rawAmt && /^\d[\d,]*(?:\.\d+)?$/.test(rawAmt) ? [null, rawAmt] : null);
    if (amtM && amtM[1]) amount = Number(amtM[1].replace(/,/g, ""));
  }
  if (!fromSym && rawPair) {
    const pm = /^([A-Za-z0-9]+)\s*[/\-_>→]\s*([A-Za-z0-9]+)$/.exec(rawPair);
    if (pm) { fromSym = pm[1].toUpperCase(); toSym = pm[2].toUpperCase(); }
  }
  const hasOtherAsset = /\b(SOL|SOLANA|ARB|ARBITRUM|OPTIMISM|POLYGON|MATIC|POL|BNB|BSC|AVAX|AVALANCHE|SUI|APT|TON|XRP|DOGE|ADA|SHIB|PEPE|AAPL|TSLA|SPY|QQQ|NVDA|MSFT|EUR|GBP|JPY|CHF|GOLD|XAU|TWAP|VWAP|POV|ICEBERG|DARK\s*POOL|NYSE|NASDAQ)\b/i.test(combined)
    || /\b(?:on\s+base|base\s+(?:chain|network|mainnet|l2)|on\s+op\s+mainnet|op\s+mainnet)\b/i.test(combined);
  return { fromSym, toSym, amount, hasOtherAsset };
}

async function fetchKyberGenericQuote(fromSym, toSym, amount) {
  const src = ETH_ROUTE_ASSETS[fromSym], dst = ETH_ROUTE_ASSETS[toSym];
  if (!src || !dst || src.addr === dst.addr || !isFinite(amount) || amount <= 0) return null;
  const scale = 10n ** BigInt(Math.min(6, src.dec));
  const rem = 10n ** BigInt(Math.max(0, src.dec - 6));
  const amtIn = (BigInt(Math.max(1, Math.round(amount * Number(scale)))) * rem).toString();
  const d = await getJson(
    `https://aggregator-api.kyberswap.com/ethereum/api/v1/routes?tokenIn=${src.addr}&tokenOut=${dst.addr}&amountIn=${amtIn}`,
    { timeout: 5500, retries: 0, headers: { "x-client-id": "telegraph-answers-p2b" } }
  ).catch(() => null);
  const rs = d?.data?.routeSummary;
  if (!rs?.amountOut) return null;
  const outUnits = Number(BigInt(rs.amountOut));
  const outHuman = Number(rs.amountOut) / (10 ** dst.dec);
  return {
    venue: "KyberSwap Aggregator",
    outUnits,
    outHuman,
    outDecimals: dst.dec,
    gasUsd: Number(rs.gasUsd || 0),
    gasEst: Number(rs.gas || 180000),
    amountInUsd: Number(rs.amountInUsd || 0),
    amountOutUsd: Number(rs.amountOutUsd || 0),
    hops: Number(rs.route?.length || 1),
  };
}

export const swaproute = makeRoute({
  intent: "OPTIMAL_EXECUTION_ROUTE",
  params: ["pair", "amount", "token_in", "token_out"],
  persona: "a quantitative execution router optimizing net-of-gas, fee, and price-impact execution across DEX liquidity pools, aggregators, CEX order books, and multi-venue split routes",
  guide: "Always optimize NET execution output (or lowest total implementation shortfall / cost) after fees, slippage/price impact, and gas/commission costs. When the request supplies specific venues, quotes, fee tiers, slippage curves, order-book depths, gas fees, or split-order scenarios, compute each venue's (and any optimal split's) exact net output with explicit arithmetic and name the winning route in the first sentence. When a live Ethereum ETH/USDC swap is requested, report the winning venue, exact integer USDC base units (`amount_out`, 1 USDC = 1,000,000), whole USDC received, and net-of-gas comparison. NEVER substitute a 1 ETH/USDC quote when the request asks about a different pair, asset, chain, or supplied venue scenario.",
  fields: [
    I("amount_out", "output amount in base units for live 1 ETH->USDC (6-decimal USDC units, 1 USDC = 1000000) or exact output quantity for the requested trade"),
    S("best_venue", "recommended optimal execution venue or split route"),
    N("amount_out_usdc", "estimated output value in USDC or quote units"),
  ],
  words: 130,
  deadline: 15000,
  async run(input) {
    const text = input.text;
    const spec = parseSwapSpec(text, input.params);
    const hasInlineVenues = /\b((?:venue|pool|route|exchange|dex|option)\s+[A-Z0-9]\b|gas\s*(?:cost|fee)\s*(?:of|is|=|:|\$)|slippage\s*(?:of|is|=|:|\d)|price\s+impact\s*(?:of|is|=|:|\d)|\d+(?:\.\d+)?\s*(?:bps|basis\s+points)|fee\s+tier\s*(?:of|is|=|:|\d)|split\s+(?:order|route)|twap|vwap|order\s*book|limit\s+order|liquidity\s*[:=]|quotes?\s+\$?\d)/i.test(text) && /\d/.test(text) && text.length > 65;

    const isEthUsdcAsk = (!spec.hasOtherAsset)
      && ((spec.fromSym === "ETH" || spec.fromSym === "WETH") && spec.toSym === "USDC"
        || (!spec.fromSym && !spec.toSym && /\b(?:W?ETH|ether)\b/i.test(text) && /\bUSDC\b/i.test(text))
        || (!spec.fromSym && !spec.toSym && !hasInlineVenues && /\b(?:1\s*ETH|ETH\s*[/\-]\s*USDC)\b/i.test(text)));

    // 1. Live non-ETH/USDC Ethereum ERC-20 pair quote via KyberSwap
    if (!hasInlineVenues && !isEthUsdcAsk && spec.fromSym && spec.toSym && ETH_ROUTE_ASSETS[spec.fromSym] && ETH_ROUTE_ASSETS[spec.toSym] && !spec.hasOtherAsset) {
      const sz = spec.amount && isFinite(spec.amount) && spec.amount > 0 ? Math.min(1e9, spec.amount) : 1;
      const kq = await fetchKyberGenericQuote(spec.fromSym, spec.toSym, sz);
      if (kq) {
        const outFmt = kq.outHuman >= 100 ? kq.outHuman.toFixed(2) : kq.outHuman.toFixed(6);
        const facts = [
          `Live Ethereum mainnet KyberSwap quote for ${sz} ${spec.fromSym} -> ${spec.toSym}: ${outFmt} ${spec.toSym} (${kq.outUnits} base units, ${kq.outDecimals} decimals; ~$${kq.amountOutUsd.toFixed(2)} USD; est gas ~$${kq.gasUsd.toFixed(4)} across ${kq.hops} split/hop route(s)).`,
        ];
        return {
          facts,
          sources: ["https://aggregator-api.kyberswap.com"],
          fields: {
            amount_out: kq.outUnits,
            best_venue: kq.venue,
            amount_out_usdc: Number((kq.amountOutUsd || kq.outHuman).toFixed(6)),
          },
        };
      }
    }

    // 2. Inline venue comparison or non-Ethereum execution routing (TWAP/VWAP/multi-venue math): let LLM solve directly without injecting irrelevant 1 ETH quotes
    if (hasInlineVenues && !isEthUsdcAsk) {
      return { facts: [], sources: [], fields: {} };
    }
    if (!isEthUsdcAsk && (spec.hasOtherAsset || (spec.fromSym && spec.fromSym !== "ETH" && spec.fromSym !== "WETH") || (spec.toSym && spec.toSym !== "USDC"))) {
      return { facts: [], sources: [], fields: {} };
    }

    // 3. Live Ethereum mainnet ETH -> USDC multi-venue quote
    const ethSize = spec.amount && isFinite(spec.amount) ? Math.min(50000, Math.max(0.001, spec.amount)) : 1;
    const [r1, rSize] = await Promise.all([
      cached("p2b:swap:1eth", 15_000, () => fetchEthUsdcQuotes(1)),
      ethSize !== 1 ? fetchEthUsdcQuotes(ethSize) : null,
    ]);
    const q1 = r1.quotes;
    const qSize = rSize?.quotes || [];

    const facts = [];
    const sources = [r1.rpc, "https://aggregator-api.kyberswap.com", "https://api.paraswap.io", "https://app.uniswap.org"].filter(Boolean);
    const fields = {};
    if (q1.length) {
      const bestGross = q1[0];
      const byNet = [...q1].sort((a, b) => (b.netOut || b.out) - (a.netOut || a.out));
      const bestNet = byNet[0];
      const bestDirect = q1.find((q) => q.pool && q.pool.startsWith("0x")) || bestGross;
      const breakEvenUsdc = Number(((bestGross.out - bestDirect.out) / 1e6).toFixed(6));
      const med1 = Math.round(medianNum(q1.map((q) => q.out)));
      facts.push(`Live Ethereum mainnet${r1.blockNumber ? ` (block ${r1.blockNumber}${r1.gasPriceGwei !== null ? `, gas ${r1.gasPriceGwei} gwei` : ""})` : ""} 1 ETH -> USDC quotes: ${q1.map((q) => `${q.venue} ${(q.out / 1e6).toFixed(6)} USDC (${q.out} base units${q.gasUsd ? `, est gas $${q.gasUsd.toFixed(4)}, net ${(q.netOut / 1e6).toFixed(4)} USDC` : ""})`).join("; ")}; best_gross=${bestGross.venue} (${bestGross.out} base units), best_net=${bestNet.venue}, median=${(med1 / 1e6).toFixed(2)} USDC (${med1} base units).`);
      if (!hasInlineVenues && ethSize === 1 && isEthUsdcAsk) {
        fields.amount_out = bestGross.out;
        fields.best_venue = bestGross.venue;
        fields.amount_out_usdc = Number((bestGross.out / 1e6).toFixed(6));
        const reason = `Selling exactly 1 ETH (1000000000000000000 wei) for USDC on Ethereum mainnet${r1.blockNumber ? ` at block ${r1.blockNumber}` : ""} yields ${fields.amount_out_usdc.toFixed(6)} USDC (${fields.amount_out} USDC base units, 6 decimals) via ${bestGross.venue}; pool fees and price impact are included while network gas is itemized separately (est. gas ~$${(bestGross.gasUsd || 0).toFixed(4)} at ${r1.gasPriceGwei ?? "N/A"} gwei; best single-pool direct quote is ${bestDirect.venue} at ${(bestDirect.out / 1e6).toFixed(6)} USDC, break-even extra gas margin ${breakEvenUsdc.toFixed(6)} USDC). Venues compared: ${q1.slice(0, 5).map((q) => `${q.venue} ${(q.out / 1e6).toFixed(4)} USDC`).join(", ")}.`;
        return {
          direct: true,
          reason,
          confidence: 0.98,
          sources,
          fields,
          extra: {
            pair: "ETH/USDC",
            chain_id: 1,
            amount_in_wei: "1000000000000000000",
            block_number: r1.blockNumber,
            gas_price_gwei: r1.gasPriceGwei,
            selected_route: {
              venue: bestGross.venue,
              pool: bestGross.pool,
              fee_ppm: bestGross.fee_ppm,
              token_in: "WETH",
              token_out: "USDC",
              amount_in_wei: "1000000000000000000",
              amount_out: bestGross.out,
              estimated_gas_usd: bestGross.gasUsd || 0,
              net_amount_out_usdc: Number(((bestGross.netOut || bestGross.out) / 1e6).toFixed(6)),
            },
            venue_quotes: q1.slice(0, 6).map((q) => ({
              venue: q.venue,
              pool: q.pool,
              fee_ppm: q.fee_ppm,
              amount_out: q.out,
              amount_out_usdc: Number((q.out / 1e6).toFixed(6)),
              estimated_gas_usd: q.gasUsd || 0,
              net_amount_out: q.netOut || q.out,
            })),
            gas_comparison: {
              best_direct_venue: bestDirect.venue,
              best_direct_amount_out: bestDirect.out,
              break_even_extra_gas_usdc: breakEvenUsdc,
              best_net_venue: bestNet.venue,
            },
          },
        };
      }
    }
    if (qSize.length) {
      facts.push(`Live Ethereum mainnet ${ethSize} ETH -> USDC quotes: ${qSize.map((q) => `${q.venue} ${(q.out / 1e6).toFixed(2)} USDC (${q.out} base units${q.gasUsd ? `, gas ~$${q.gasUsd.toFixed(2)}` : ""})`).join("; ")}.`);
      if (!hasInlineVenues) {
        fields.amount_out = qSize[0].out;
        fields.best_venue = qSize[0].venue;
        fields.amount_out_usdc = Number((qSize[0].out / 1e6).toFixed(6));
      }
    }

    return { facts, sources, fields };
  },
});
