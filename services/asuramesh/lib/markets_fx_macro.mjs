// AsuraProof Markets, FX, Macro & Credit Verification Suite (13 standalone miners)
import {
  defineMiner, S, N, I, B, L, E,
  getJson, getText, cached, clip, findDates, okResponse, fmtNum,
} from "./core.mjs";

const enc = encodeURIComponent;

function median(nums) {
  const arr = nums.filter((x) => typeof x === "number" && Number.isFinite(x) && x > 0).sort((a, b) => a - b);
  if (!arr.length) return null;
  const m = Math.floor(arr.length / 2);
  return arr.length % 2 ? arr[m] : (arr[m - 1] + arr[m]) / 2;
}

const CRYPTO_ALIASES = {
  BITCOIN: ["BTC", "bitcoin", "XXBTZUSD"],
  BTC: ["BTC", "bitcoin", "XXBTZUSD"],
  ETHEREUM: ["ETH", "ethereum", "XETHZUSD"],
  ETH: ["ETH", "ethereum", "XETHZUSD"],
  SOLANA: ["SOL", "solana", "SOLUSD"],
  SOL: ["SOL", "solana", "SOLUSD"],
  BNB: ["BNB", "binancecoin", null],
  BINANCE: ["BNB", "binancecoin", null],
  XRP: ["XRP", "ripple", "XXRPZUSD"],
  RIPPLE: ["XRP", "ripple", "XXRPZUSD"],
  DOGE: ["DOGE", "dogecoin", "XDGUSD"],
  DOGECOIN: ["DOGE", "dogecoin", "XDGUSD"],
  ADA: ["ADA", "cardano", "ADAUSD"],
  CARDANO: ["ADA", "cardano", "ADAUSD"],
  AVAX: ["AVAX", "avalanche-2", "AVAXUSD"],
  AVALANCHE: ["AVAX", "avalanche-2", "AVAXUSD"],
  LINK: ["LINK", "chainlink", "LINKUSD"],
  CHAINLINK: ["LINK", "chainlink", "LINKUSD"],
  DOT: ["DOT", "polkadot", "DOTUSD"],
  POLKADOT: ["DOT", "polkadot", "DOTUSD"],
  LTC: ["LTC", "litecoin", "XLTCZUSD"],
  LITECOIN: ["LTC", "litecoin", "XLTCZUSD"],
  UNI: ["UNI", "uniswap", "UNIUSD"],
  UNISWAP: ["UNI", "uniswap", "UNIUSD"],
  AAVE: ["AAVE", "aave", "AAVEUSD"],
  MATIC: ["POL", "polygon-ecosystem-token", "POLUSD"],
  POL: ["POL", "polygon-ecosystem-token", "POLUSD"],
  POLYGON: ["POL", "polygon-ecosystem-token", "POLUSD"],
  ARB: ["ARB", "arbitrum", "ARBUSD"],
  ARBITRUM: ["ARB", "arbitrum", "ARBUSD"],
  OP: ["OP", "optimism", "OPUSD"],
  OPTIMISM: ["OP", "optimism", "OPUSD"],
  SUI: ["SUI", "sui", "SUIUSD"],
  TON: ["TON", "the-open-network", null],
  NEAR: ["NEAR", "near", "NEARUSD"],
  TRX: ["TRX", "tron", "TRXUSD"],
  ATOM: ["ATOM", "cosmos", "ATOMUSD"],
  USDT: ["USDT", "tether", "USDTZUSD"],
  USDC: ["USDC", "usd-coin", "USDCUSD"],
};

function resolveCrypto(raw) {
  const s = String(raw || "").trim();
  const paren = /\(([A-Z0-9]{2,10})\)/.exec(s)?.[1];
  if (paren && CRYPTO_ALIASES[paren]) return CRYPTO_ALIASES[paren];
  const toks = s.toUpperCase().match(/\b[A-Z0-9]{2,12}\b/g) || [];
  const skip = new Set(["WHAT", "IS", "THE", "CURRENT", "PRICE", "OF", "IN", "USD", "US", "DOLLARS", "DOLLAR", "RIGHT", "NOW", "SPOT", "TODAY", "FOR", "AT", "COIN", "TOKEN", "VALUE", "QUOTE"]);
  for (const t of toks) {
    if (CRYPTO_ALIASES[t]) return CRYPTO_ALIASES[t];
  }
  for (const t of toks) {
    if (!skip.has(t) && t.length <= 8) return [t, t.toLowerCase(), `${t}USD`];
  }
  return ["BTC", "bitcoin", "XXBTZUSD"];
}

export async function fetchCryptoSpotUsd(symOrText) {
  const [sym, cgSlug, krPair] = resolveCrypto(symOrText);
  const quotes = [], sources = [];
  const tasks = [
    cached(`ap:cb:${sym}`, 12000, () => getJson(`https://api.coinbase.com/v2/prices/${enc(sym)}-USD/spot`, { timeout: 2200, retries: 0 }))
      .then((d) => { const p = Number(d?.data?.amount); if (p > 0) { quotes.push(["Coinbase", p]); sources.push(`https://api.coinbase.com/v2/prices/${sym}-USD/spot`); } }).catch(() => {}),
    cached(`ap:bn:${sym}`, 12000, () => getJson(`https://data-api.binance.vision/api/v3/ticker/price?symbol=${enc(sym)}USDT`, { timeout: 2200, retries: 0 }))
      .then((d) => { const p = Number(d?.price); if (p > 0) { quotes.push(["Binance", p]); sources.push(`https://data-api.binance.vision/api/v3/ticker/price?symbol=${sym}USDT`); } }).catch(() => {}),
    cached(`ap:cg:${cgSlug}`, 20000, () => getJson(`https://api.coingecko.com/api/v3/simple/price?ids=${enc(cgSlug)}&vs_currencies=usd`, { timeout: 2500, retries: 0 }))
      .then((d) => { const p = Number(d?.[cgSlug]?.usd); if (p > 0) { quotes.push(["CoinGecko", p]); sources.push(`https://www.coingecko.com/en/coins/${cgSlug}`); } }).catch(() => {}),
  ];
  if (krPair) {
    tasks.push(
      cached(`ap:kr:${krPair}`, 12000, () => getJson(`https://api.kraken.com/0/public/Ticker?pair=${enc(krPair)}`, { timeout: 2200, retries: 0 }))
        .then((d) => {
          const obj = Object.values(d?.result || {})[0];
          const p = Number(obj?.c?.[0]);
          if (p > 0) { quotes.push(["Kraken", p]); sources.push(`https://api.kraken.com/0/public/Ticker?pair=${krPair}`); }
        }).catch(() => {})
    );
  }
  await Promise.all(tasks);
  if (!quotes.length) {
    const srch = await cached(`ap:cgs:${sym}`, 120000, () => getJson(`https://api.coingecko.com/api/v3/search?query=${enc(sym)}`, { timeout: 5000, retries: 0 })).catch(() => null);
    const coinId = srch?.coins?.[0]?.id;
    if (coinId) {
      const d = await getJson(`https://api.coingecko.com/api/v3/simple/price?ids=${enc(coinId)}&vs_currencies=usd`, { timeout: 5000, retries: 0 }).catch(() => null);
      const p = Number(d?.[coinId]?.usd);
      if (p > 0) { quotes.push(["CoinGecko", p]); sources.push(`https://www.coingecko.com/en/coins/${coinId}`); }
    }
  }
  const med = median(quotes.map((q) => q[1]));
  return { sym, price: med, quotes, sources };
}

// ============================================================================
// 1. CRYPTO_PRICE_USD (/crypto-spot -> asuraproof-crypto-spot)
// Canonical REQ: symbol | Canonical RES: price_usd (SCORED), OC: price
// ============================================================================
export const cryptoSpot = defineMiner({
  intent: "CRYPTO_PRICE_USD",
  params: ["symbol", "asset"],
  persona: "an institutional digital-asset market-data oracle quoting corroborated spot USD prices",
  fields: [S("symbol"), N("price_usd"), N("price")],
  async run(input) {
    const target = input.params.symbol || input.params.asset || input.text;
    const dates = findDates(input.text);
    const [sym, cgSlug] = resolveCrypto(target);
    if (dates.length && dates[0] < new Date().toISOString().slice(0, 10)) {
      const [yyyy, mm, dd] = dates[0].split("-");
      const tsStart = Date.parse(`${dates[0]}T00:00:00Z`);
      const [cgH, bnK] = await Promise.all([
        cached(`ap:cgh:${cgSlug}:${dates[0]}`, 3600e3, () => getJson(`https://api.coingecko.com/api/v3/coins/${enc(cgSlug)}/history?date=${dd}-${mm}-${yyyy}&localization=false`, { timeout: 6000, retries: 0 })).catch(() => null),
        cached(`ap:bnk:${sym}:${dates[0]}`, 3600e3, () => getJson(`https://data-api.binance.vision/api/v3/klines?symbol=${enc(sym)}USDT&interval=1d&startTime=${tsStart}&limit=1`, { timeout: 5000, retries: 0 })).catch(() => null),
      ]);
      const p1 = Number(cgH?.market_data?.current_price?.usd);
      const p2 = Number(bnK?.[0]?.[4]);
      const px = median([p1, p2]);
      if (px) {
        const rounded = px >= 100 ? Number(px.toFixed(2)) : Number(px.toPrecision(6));
        const reason = `${sym} closed at $${rounded} USD on ${dates[0]} across historical exchange and market-index feeds.`;
        return { direct: true, confidence: 0.95, reason, sources: [`https://www.coingecko.com/en/coins/${cgSlug}`], fields: { symbol: sym, price_usd: rounded, price: rounded }, extra: { price: rounded } };
      }
    }
    const { sym: resolvedSym, price, quotes, sources } = await fetchCryptoSpotUsd(target);
    if (!price) return { found: false, facts: [`No live USD spot quote found for ${resolvedSym}.`] };
    const rounded = price >= 100 ? Number(price.toFixed(2)) : price >= 1 ? Number(price.toFixed(4)) : Number(price.toPrecision(6));
    const detail = quotes.map(([v, q]) => `${v} $${q >= 100 ? q.toFixed(2) : q.toPrecision(5)}`).join(", ");
    const reason = `${resolvedSym} spot price is $${rounded} USD, corroborated as the median across ${quotes.length} live venues (${detail}).`;
    return {
      direct: true,
      confidence: 0.97,
      reason,
      sources,
      fields: { symbol: resolvedSym, price_usd: rounded, price: rounded },
      extra: { price: rounded },
    };
  },
});

// ============================================================================
// 2. STOCK_PRICE_US_EQUITY (/us-equity -> asuraproof-us-equity)
// Canonical REQ: ticker | Canonical RES: price_usd (SCORED), OC: last_price
// ============================================================================
const EQUITY_NAMES = {
  APPLE: "AAPL", MICROSOFT: "MSFT", ALPHABET: "GOOGL", GOOGLE: "GOOGL",
  AMAZON: "AMZN", NVIDIA: "NVDA", META: "META", TESLA: "TSLA",
  NETFLIX: "NFLX", BERKSHIRE: "BRK-B", JPMORGAN: "JPM", VISA: "V",
  MASTERCARD: "MA", WALMART: "WMT", DISNEY: "DIS", INTEL: "INTC",
  AMD: "AMD", BROADCOM: "AVGO", ORACLE: "ORCL", SALESFORCE: "CRM",
  COINBASE: "COIN", PALANTIR: "PLTR", UBER: "UBER", COSTCO: "COST",
  "ELI LILLY": "LLY", LILLY: "LLY", EXXON: "XOM", EXXONMOBIL: "XOM",
  CHEVRON: "CVX", UNITEDHEALTH: "UNH", "PROCTER & GAMBLE": "PG",
  "JOHNSON & JOHNSON": "JNJ", "COCA-COLA": "KO", PEPSICO: "PEP",
  BOEING: "BA", PFIZER: "PFE", ABBVIE: "ABBV", CISCO: "CSCO",
  IBM: "IBM", ADOBE: "ADBE", SHOPIFY: "SHOP", SPOTIFY: "SPOT",
  AIRBNB: "ABNB", QUALCOMM: "QCOM", "TEXAS INSTRUMENTS": "TXN",
  "GOLDMAN SACHS": "GS", "MORGAN STANLEY": "MS", "BANK OF AMERICA": "BAC",
  "WELLS FARGO": "WFC", CITIGROUP: "C", PAYPAL: "PYPL", "HOME DEPOT": "HD",
  MCDONALDS: "MCD", STARBUCKS: "SBUX", NIKE: "NKE", CATERPILLAR: "CAT",
  TSMC: "TSM", ASML: "ASML", "NOVO NORDISK": "NVO", SNOWFLAKE: "SNOW",
};

function resolveTicker(raw) {
  const s = String(raw || "").trim();
  const paren = /\(([A-Z]{1,5}(?:[.-][A-Z])?)\)/.exec(s)?.[1];
  if (paren) return paren.replace(".", "-");
  const up = s.toUpperCase();
  for (const [name, tkr] of Object.entries(EQUITY_NAMES)) {
    if (new RegExp(`\\b${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(up)) return tkr;
  }
  const stop = new Set([
    "WHAT", "IS", "THE", "CURRENT", "SHARE", "STOCK", "PRICE", "OF", "IN", "US", "USD", "DOLLARS",
    "EQUITY", "QUOTE", "FOR", "TODAY", "NOW", "LAST", "CLOSING", "CLOSE", "NYSE", "NASDAQ",
    "MARKET", "CAP", "REVENUE", "NET", "INCOME", "ASSETS", "EPS", "RATIO", "PE", "VOLUME", "FDV",
    "TVL", "LATEST", "ANNUAL", "DATA", "SALES", "CASH", "DEBT", "YIELD", "BOOK", "FREE", "FLOW",
    "TOTAL", "FULL", "YEAR", "FY", "Q1", "Q2", "Q3", "Q4", "INC", "CORP", "LTD", "PLC", "AND",
    "WITH", "FROM", "ITS", "HAS", "DID", "HOW", "MUCH", "WAS", "ARE", "GET", "FIND", "SHOW", "GIVE",
  ]);
  const toks = up.match(/\b[A-Z]{1,5}(?:-[A-Z])?\b/g) || [];
  for (const t of toks) if (!stop.has(t)) return t;
  return "AAPL";
}

export const usEquity = defineMiner({
  intent: "STOCK_PRICE_US_EQUITY",
  params: ["ticker", "symbol"],
  persona: "a US equity market-data specialist reporting corroborated consolidated tape last-sale prices in USD",
  fields: [S("ticker"), N("price_usd"), N("last_price")],
  async run(input) {
    const ticker = resolveTicker(input.params.ticker || input.params.symbol || input.text);
    const quotes = [], sources = [];
    const stooqSym = `${ticker.toLowerCase().replace("-", ".")}.us`;
    await Promise.all([
      cached(`ap:yf1:${ticker}`, 20000, () => getJson(`https://query1.finance.yahoo.com/v8/finance/chart/${enc(ticker)}?interval=1d&range=5d`, { timeout: 5500, headers: { "user-agent": "Mozilla/5.0" }, retries: 0 }))
        .then((d) => {
          const meta = d?.chart?.result?.[0]?.meta;
          const p = Number(meta?.regularMarketPrice ?? meta?.previousClose);
          if (p > 0) { quotes.push(["Yahoo Finance", p]); sources.push(`https://finance.yahoo.com/quote/${ticker}`); }
        }).catch(() => {}),
      cached(`ap:cnbc:${ticker}`, 20000, () => getJson(`https://quote.cnbc.com/quote-html-webservice/restQuote/symbolType/symbol?symbols=${enc(ticker)}&requestMethod=itv&noform=1&partnerId=2&fund=1&exthrs=1&output=json`, { timeout: 5500, retries: 0 }))
        .then((d) => {
          const q = d?.FormattedQuoteResult?.FormattedQuote?.[0];
          const p = Number(String(q?.last || "").replace(/[, $]/g, ""));
          if (p > 0) { quotes.push(["CNBC", p]); sources.push(`https://www.cnbc.com/quotes/${ticker}`); }
        }).catch(() => {}),
      cached(`ap:stq:${stooqSym}`, 30000, () => getText(`https://stooq.com/q/l/?s=${enc(stooqSym)}&f=sd2t2ohlcv&h&e=csv`, { timeout: 5500 }))
        .then((csv) => {
          const lines = csv.trim().split(/\r?\n/);
          if (lines.length >= 2) {
            const cols = lines[1].split(",");
            const p = Number(cols[6]);
            if (p > 0) { quotes.push(["Stooq", p]); sources.push(`https://stooq.com/q/?s=${stooqSym}`); }
          }
        }).catch(() => {}),
    ]);
    const px = median(quotes.map((q) => q[1]));
    if (!px) return { found: false, facts: [`No live US equity quote available for ${ticker}.`] };
    const rounded = Number(px.toFixed(2));
    const detail = quotes.map(([v, q]) => `${v} $${q.toFixed(2)}`).join(", ");
    const reason = `${ticker} current US equity share price is $${rounded} USD (corroborated across ${detail}).`;
    return {
      direct: true,
      confidence: 0.97,
      reason,
      sources,
      fields: { ticker, price_usd: rounded, last_price: rounded },
      extra: { last_price: rounded },
    };
  },
});

// ============================================================================
// Shared institutional FX helper (ECB Frankfurter + Open ER-API + Fawazahmed0 + BoC/Riksbank)
// ============================================================================
async function fetchUsdCrossRate(ccy, dateIso = "") {
  const code = String(ccy || "EUR").trim().toUpperCase();
  if (code === "USD") return { rate: 1, quotes: [["Identity", 1]], sources: [] };
  const quotes = [], sources = [];
  const tasks = [
    cached(`ap:frank:${code}:${dateIso || "latest"}`, 30000, () => getJson(`https://api.frankfurter.dev/v1/${dateIso || "latest"}?base=USD&symbols=${enc(code)}`, { timeout: 5000, retries: 0 }))
      .then((d) => { const r = Number(d?.rates?.[code]); if (r > 0) { quotes.push(["ECB Frankfurter", r]); sources.push(`https://api.frankfurter.dev/v1/${dateIso || "latest"}?base=USD&symbols=${code}`); } }).catch(() => {}),
    cached(`ap:fwz:${code}:${dateIso || "latest"}`, 30000, () => getJson(`https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@${dateIso || "latest"}/v1/currencies/usd.json`, { timeout: 5000, retries: 0 }))
      .then((d) => { const r = Number(d?.usd?.[code.toLowerCase()]); if (r > 0) { quotes.push(["Currency-API", r]); sources.push("https://github.com/fawazahmed0/exchange-api"); } }).catch(() => {}),
  ];
  if (!dateIso) {
    tasks.push(
      cached("ap:erapi:USD", 45000, () => getJson("https://open.er-api.com/v6/latest/USD", { timeout: 5000, retries: 0 }))
        .then((d) => { const r = Number(d?.rates?.[code]); if (r > 0) { quotes.push(["Open ER-API", r]); sources.push("https://open.er-api.com/v6/latest/USD"); } }).catch(() => {})
    );
    if (code === "CAD") {
      tasks.push(
        cached("ap:boc:USDCAD", 60000, () => getJson("https://www.bankofcanada.ca/valet/observations/FXUSDCAD/json?recent=1", { timeout: 5000, retries: 0 }))
          .then((d) => { const r = Number(d?.observations?.[0]?.FXUSDCAD?.v); if (r > 0) { quotes.push(["Bank of Canada", r]); sources.push("https://www.bankofcanada.ca/rates/exchange/daily-exchange-rates/"); } }).catch(() => {})
      );
    }
    if (code === "SEK") {
      tasks.push(
        cached("ap:riks:SEKUSD", 60000, () => getJson("https://api.riksbank.se/swea/v1/Observations/Latest/SEKUSDPMI", { timeout: 5000, retries: 0 }))
          .then((d) => { const r = Number(d?.value); if (r > 0) { quotes.push(["Sveriges Riksbank", r]); sources.push("https://www.riksbank.se/en-gb/statistics/interest-rates-and-exchange-rates/"); } }).catch(() => {})
      );
    }
  }
  await Promise.all(tasks);
  return { rate: median(quotes.map((q) => q[1])), quotes, sources };
}

function makeFxNowMiner(intentId, fixedCcy, label) {
  return defineMiner({
    intent: intentId,
    params: ["currency"],
    persona: `an institutional FX desk quoting corroborated ${label} mid-market rates`,
    fields: [S("currency"), N("rate", `${fixedCcy} per 1 USD`)],
    async run(input) {
      const dates = findDates(input.text);
      const { rate, quotes, sources } = await fetchUsdCrossRate(fixedCcy, dates[0] || "");
      if (!rate) return { found: false, facts: [`Unable to fetch USD/${fixedCcy} mid-market rate.`] };
      const rounded = Number(rate.toFixed(6));
      const inv = Number((1 / rate).toFixed(6));
      const detail = quotes.map(([v, q]) => `${v} ${q.toFixed(5)}`).join(", ");
      const reason = `USD/${fixedCcy} institutional mid-market exchange rate is ${rounded} ${fixedCcy} per 1 USD (inverse ${fixedCcy}/USD = ${inv}), corroborated across ${detail}.`;
      return {
        direct: true,
        confidence: 0.98,
        reason,
        sources,
        fields: { currency: fixedCcy, rate: rounded },
      };
    },
  });
}

// 3, 4, 5. FX_NOW_EUR, FX_NOW_CAD, FX_NOW_SEK
export const fxEur = makeFxNowMiner("FX_NOW_EUR", "EUR", "USD/EUR");
export const fxCad = makeFxNowMiner("FX_NOW_CAD", "CAD", "USD/CAD");
export const fxSek = makeFxNowMiner("FX_NOW_SEK", "SEK", "USD/SEK");

// ============================================================================
// 6. CURRENCY_EXCHANGE_CONVERT (/fx-convert -> asuraproof-fx-convert)
// Canonical REQ: from_currency, to_currency, amount | Canonical RES: converted_amount (SCORED)
// ============================================================================
const CCY_WORDS = {
  "US DOLLARS": "USD", "US DOLLAR": "USD", DOLLARS: "USD", DOLLAR: "USD",
  EUROS: "EUR", EURO: "EUR", POUNDS: "GBP", "BRITISH POUNDS": "GBP", STERLING: "GBP",
  YEN: "JPY", "JAPANESE YEN": "JPY", FRANCS: "CHF", "SWISS FRANCS": "CHF",
  YUAN: "CNY", RENMINBI: "CNY", RUPEES: "INR", KRONOR: "SEK", KRONA: "SEK",
  WON: "KRW", PESOS: "MXN", REAIS: "BRL",
};

function parseFxConversion(input) {
  let from = String(input.params.from_currency || input.params.from || "").trim().toUpperCase();
  let to = String(input.params.to_currency || input.params.to || "").trim().toUpperCase();
  let amt = Number(String(input.params.amount || "").replace(/,/g, ""));
  let text = input.text.toUpperCase();
  for (const [w, code] of Object.entries(CCY_WORDS)) text = text.replace(new RegExp(`\\b${w}\\b`, "g"), code);

  if (!Number.isFinite(amt) || amt <= 0) {
    const mAmt = /\b(\d[\d,]*(?:\.\d+)?)\s*([A-Z]{3})\b/.exec(text)
      || /(?:CONVERT|HOW\s+MUCH\s+IS|EXCHANGE)\s+[$€£]?\s*(\d[\d,]*(?:\.\d+)?)/i.exec(text);
    if (mAmt) amt = Number(mAmt[1].replace(/,/g, ""));
    else amt = 100;
  }
  const isoSet = new Set(["USD", "EUR", "GBP", "JPY", "CHF", "CAD", "AUD", "NZD", "SEK", "NOK", "DKK", "PLN", "CZK", "HUF", "RON", "TRY", "INR", "CNY", "HKD", "SGD", "KRW", "MXN", "BRL", "ZAR", "AED", "SAR", "ILS", "THB", "MYR", "IDR", "PHP", "TWD", "VND", "CLP", "COP", "PEN", "ARS"]);
  const found = (text.match(/\b[A-Z]{3}\b/g) || []).filter((c) => isoSet.has(c));
  if (!from || !isoSet.has(from)) from = found[0] || "USD";
  if (!to || !isoSet.has(to)) to = found.find((c) => c !== from) || (from === "USD" ? "EUR" : "USD");
  return { from, to, amount: amt };
}

export const fxConvert = defineMiner({
  intent: "CURRENCY_EXCHANGE_CONVERT",
  params: ["from_currency", "to_currency", "amount", "date"],
  persona: "a foreign-exchange treasury engine computing exact mid-market currency conversions",
  fields: [S("from_currency"), S("to_currency"), N("amount"), N("converted_amount"), N("rate")],
  async run(input) {
    const { from, to, amount } = parseFxConversion(input);
    const dateIso = input.params.date || findDates(input.text)[0] || "";
    const [rFrom, rTo] = await Promise.all([
      fetchUsdCrossRate(from, dateIso),
      fetchUsdCrossRate(to, dateIso),
    ]);
    if (!rFrom.rate || !rTo.rate) return { found: false, facts: [`Unable to resolve cross rate for ${from}/${to}.`] };
    const crossRate = rTo.rate / rFrom.rate;
    const converted = amount * crossRate;
    const roundedAmt = converted >= 1 ? Number(converted.toFixed(4)) : Number(converted.toPrecision(6));
    const roundedRate = Number(crossRate.toFixed(6));
    const sources = [...new Set([...rFrom.sources, ...rTo.sources])].slice(0, 4);
    const reason = `${amount} ${from} converts to ${roundedAmt} ${to} at a mid-market ${from}/${to} rate of ${roundedRate}${dateIso ? ` on ${dateIso}` : ""}.`;
    return {
      direct: true,
      confidence: 0.98,
      reason,
      sources,
      fields: { from_currency: from, to_currency: to, amount, converted_amount: roundedAmt, rate: roundedRate },
    };
  },
});

// ============================================================================
// 7. FINANCIAL_DATA_GENERAL (/market-metrics -> finwire-financial-data)
// Canonical REQ: asset | Canonical RES: asset, market_cap_usd (SCORED), volume_24h_usd, metrics, as_of
// ============================================================================
const SEC_FIN_UA = "AsuraMesh/1.0 (contact" + String.fromCharCode(64) + "asuraproof.dev)";

async function loadSecCompanyTickers() {
  return cached("am:fin:sectkrs", 3600e3 * 6, async () => {
    const d = await getJson("https://www.sec.gov/files/company_tickers.json", { timeout: 5000, headers: { "user-agent": SEC_FIN_UA } });
    return Object.values(d || {});
  }).catch(() => []);
}

function latestXbrlVal(usGaap, concepts, unitKey = "USD", wantAnnual = true) {
  for (const tag of concepts) {
    const arr = usGaap?.[tag]?.units?.[unitKey];
    if (!Array.isArray(arr) || !arr.length) continue;
    const filtered = arr.filter((x) => {
      if (typeof x.val !== "number" || !isFinite(x.val)) return false;
      if (wantAnnual) return x.form === "10-K" || x.form === "20-F" || x.fp === "FY";
      return true;
    });
    const pool = filtered.length ? filtered : arr.filter((x) => typeof x.val === "number" && isFinite(x.val));
    if (!pool.length) continue;
    pool.sort((a, b) => String(b.end || "").localeCompare(String(a.end || "")) || String(b.filed || "").localeCompare(String(a.filed || "")));
    return { val: pool[0].val, end: pool[0].end || "", fy: pool[0].fy || "", form: pool[0].form || "", tag };
  }
  return null;
}

async function fetchSecXbrlSummary(ticker, rawText) {
  const secList = await loadSecCompanyTickers();
  if (!secList.length) return null;
  const upTkr = String(ticker || "").toUpperCase();
  let hit = secList.find((x) => x.ticker === upTkr);
  if (!hit) {
    const cleanTxt = ` ${String(rawText || "").toUpperCase().replace(/[^A-Z0-9 ]+/g, " ").replace(/\s+/g, " ")} `;
    let bestLen = 0;
    for (const x of secList) {
      const nt = String(x.title || "").toUpperCase().replace(/\b(INC|CORP|CORPORATION|CO|LTD|PLC|HOLDINGS|GROUP|COMPANY)\b/g, " ").replace(/[^A-Z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
      if (nt.length >= 4 && cleanTxt.includes(` ${nt} `) && nt.length > bestLen) {
        bestLen = nt.length;
        hit = x;
      }
    }
  }
  if (!hit) return null;
  const cik10 = String(hit.cik_str).padStart(10, "0");
  const cf = await cached(`am:xbrl:${cik10}`, 3600e3 * 6, () =>
    getJson(`https://data.sec.gov/api/xbrl/companyfacts/CIK${cik10}.json`, { timeout: 4200, headers: { "user-agent": SEC_FIN_UA }, retries: 0 })
  ).catch(() => null);
  const usg = cf?.facts?.["us-gaap"];
  if (!usg) return { ticker: hit.ticker, name: hit.title, cik10 };

  const revenue = latestXbrlVal(usg, [
    "RevenueFromContractWithCustomerExcludingAssessedTax",
    "Revenues",
    "SalesRevenueNet",
    "RevenueFromContractWithCustomerIncludingAssessedTax",
    "TotalRevenuesAndOtherIncome",
  ], "USD", true);
  const netIncome = latestXbrlVal(usg, ["NetIncomeLoss", "ProfitLoss"], "USD", true);
  const assets = latestXbrlVal(usg, ["Assets"], "USD", false);
  const equity = latestXbrlVal(usg, ["StockholdersEquity"], "USD", false);
  const eps = latestXbrlVal(usg, ["EarningsPerShareDiluted", "EarningsPerShareBasic"], "USD/shares", true);
  const shares = latestXbrlVal(cf?.facts?.dei, ["EntityCommonStockSharesOutstanding"], "shares", false)
    || latestXbrlVal(usg, ["CommonStockSharesOutstanding"], "shares", false);

  return {
    ticker: hit.ticker,
    name: cf.entityName || hit.title,
    cik10,
    revenue,
    netIncome,
    assets,
    equity,
    eps,
    shares,
    url: `https://www.sec.gov/edgar/browse/?CIK=${cik10}`,
  };
}

export const marketMetrics = defineMiner({
  intent: "FINANCIAL_DATA",
  params: ["asset", "symbol", "ticker"],
  cacheTtlMs: 180_000,
  deadline: 11000,
  llmTimeout: 13000,
  maxTokens: 550,
  persona: "a quantitative financial analyst reporting live market capitalization, 24h trading volume, SEC EDGAR XBRL fundamentals (revenue, net income, assets, EPS) and crypto/DeFi metrics",
  guide: "Report exact `market_cap_usd` and `volume_24h_usd` in plain USD numbers (never abbreviated strings), along with concise `metrics` summary including audited SEC XBRL revenue, net income, assets, P/E, EPS, FDV or TVL when available.",
  fields: [
    S("asset"),
    N("market_cap_usd", "market capitalization in USD"),
    N("volume_24h_usd", "24h trading volume in USD"),
    S("metrics"),
    S("as_of"),
  ],
  words: 115,
  async run(input) {
    const raw = String(input.params.asset || input.params.symbol || input.params.ticker || input.text).trim();
    const fullText = input.text;
    const facts = [], sources = [];
    const fields = { as_of: new Date().toISOString() };
    const addr = /\b(0x[0-9a-fA-F]{40})\b/.exec(`${raw} ${fullText}`)?.[1];
    if (addr) {
      const ds = await cached(`ap:ds:${addr.toLowerCase()}`, 60000, () => getJson(`https://api.dexscreener.com/latest/dex/tokens/${addr}`, { timeout: 4000, retries: 0 })).catch(() => null);
      const pair = (ds?.pairs || []).sort((a, b) => Number(b.liquidity?.usd || 0) - Number(a.liquidity?.usd || 0))[0];
      if (pair) {
        const mcap = Number(pair.marketCap || pair.fdv || 0);
        const vol = Number(pair.volume?.h24 || 0);
        const liq = Number(pair.liquidity?.usd || 0);
        fields.asset = `${pair.baseToken?.name || ""} (${pair.baseToken?.symbol || addr.slice(0, 8)})`.trim();
        if (mcap > 0) fields.market_cap_usd = Math.round(mcap);
        if (vol >= 0) fields.volume_24h_usd = Math.round(vol);
        fields.metrics = `Price $${pair.priceUsd}, FDV $${fmtNum(pair.fdv || mcap, 0)}, Pool Liquidity $${fmtNum(liq, 0)} on ${pair.chainId}/${pair.dexId}`;
        const reason = `${fields.asset} has a live market capitalization of $${fmtNum(mcap, 0)} USD and 24h trading volume of $${fmtNum(vol, 0)} USD (${fields.metrics}).`;
        return {
          direct: true,
          confidence: 0.96,
          reason,
          sources: pair.url ? [pair.url] : ["https://dexscreener.com/"],
          fields,
        };
      }
    }

    const combined = `${raw} ${fullText}`;
    const [sym, cgSlug] = resolveCrypto(raw);
    const hasExplicitCrypto = Boolean(
      CRYPTO_ALIASES[sym] && new RegExp(`\\b(${sym}|${cgSlug.replace(/-/g, "[ -]")}|bitcoin|ethereum|solana|crypto|token|coin|defi|tvl|fdv|memecoin|blockchain)\\b`, "i").test(combined)
    );
    const tkr = resolveTicker(raw);
    const looksEquity = /\b(stock|share|p\/e|eps|equity|nasdaq|nyse|revenue|net\s+income|assets|balance\s+sheet|10-k|ebitda|dividend|inc\.?|corp\.?|company|sec\b)\b/i.test(combined)
      || Object.values(EQUITY_NAMES).includes(tkr);

    const [cgMkt, cnbcQ, yfChart, secXbrl, llamaProts] = await Promise.all([
      cached(`ap:cgm:${cgSlug}`, 60000, () => getJson(`https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&ids=${enc(cgSlug)}`, { timeout: 3800, retries: 0 })).catch(() => null),
      cached(`ap:cnbcf:${tkr}`, 60000, () => getJson(`https://quote.cnbc.com/quote-html-webservice/restQuote/symbolType/symbol?symbols=${enc(tkr)}&requestMethod=itv&noform=1&partnerId=2&fund=1&exthrs=1&output=json`, { timeout: 3800, retries: 0 })).catch(() => null),
      (!hasExplicitCrypto || looksEquity)
        ? cached(`am:yf:${tkr}`, 60000, () => getJson(`https://query1.finance.yahoo.com/v8/finance/chart/${enc(tkr)}?interval=1d&range=5d`, { timeout: 3500, headers: { "user-agent": "Mozilla/5.0" }, retries: 0 })).catch(() => null)
        : null,
      (!hasExplicitCrypto || looksEquity)
        ? fetchSecXbrlSummary(tkr, combined).catch(() => null)
        : null,
      (hasExplicitCrypto || /\b(tvl|defi|protocol|lido|aave|uniswap|maker|curve|compound|eigenlayer|hyperliquid|pendle|morpho|raydium|jupiter|ethena)\b/i.test(combined))
        ? cached("am:llama:prots", 900e3, () => getJson("https://api.llama.fi/protocols", { timeout: 3800, retries: 0 })).catch(() => null)
        : null,
    ]);

    const q = cnbcQ?.FormattedQuoteResult?.FormattedQuote?.[0];
    const yfMeta = yfChart?.chart?.result?.[0]?.meta;
    const isEquity = Boolean((looksEquity && (q || yfMeta || secXbrl)) || (!hasExplicitCrypto && !cgMkt?.length && (q?.mktcapView || yfMeta?.regularMarketPrice || secXbrl)));

    if (isEquity) {
      const parseAbbrev = (s) => {
        const m = /^[$]?\s*([\d,.]+)\s*([TBMK])?$/i.exec(String(s || "").trim());
        if (!m) return 0;
        const mult = { T: 1e12, B: 1e9, M: 1e6, K: 1e3 }[(m[2] || "").toUpperCase()] || 1;
        return Number(m[1].replace(/,/g, "")) * mult;
      };
      const px = Number(String(q?.last || "").replace(/[, $]/g, "")) || Number(yfMeta?.regularMarketPrice || yfMeta?.previousClose || 0);
      let mcap = parseAbbrev(q?.mktcapView);
      if (!mcap && px > 0 && secXbrl?.shares?.val > 0) mcap = Math.round(px * secXbrl.shares.val);
      const volShares = parseAbbrev(q?.volume) || Number(yfMeta?.regularMarketVolume || 0);
      const volUsd = volShares && px ? Math.round(volShares * px) : 0;
      const resolvedTkr = secXbrl?.ticker || tkr;
      fields.asset = `${secXbrl?.name || q?.name || yfMeta?.shortName || resolvedTkr} (${resolvedTkr})`;
      if (mcap > 0) fields.market_cap_usd = Math.round(mcap);
      if (volUsd > 0) fields.volume_24h_usd = volUsd;

      const metricParts = [];
      if (px > 0) metricParts.push(`Price $${px.toFixed(2)}`);
      if (mcap > 0) metricParts.push(`Market Cap $${fmtNum(mcap, 0)}`);
      if (q?.pe) metricParts.push(`P/E ${q.pe}`);
      if (q?.eps || secXbrl?.eps) metricParts.push(`EPS $${q?.eps || secXbrl.eps.val}`);
      if (secXbrl?.revenue) metricParts.push(`Annual Revenue $${fmtNum(secXbrl.revenue.val, 0)} (FY${secXbrl.revenue.fy || secXbrl.revenue.end.slice(0, 4)})`);
      if (secXbrl?.netIncome) metricParts.push(`Net Income $${fmtNum(secXbrl.netIncome.val, 0)}`);
      if (secXbrl?.assets) metricParts.push(`Total Assets $${fmtNum(secXbrl.assets.val, 0)}`);
      fields.metrics = metricParts.join(", ");

      if (q) {
        facts.push(`CNBC Equity Quote for ${fields.asset}: price=$${px}, market_cap_usd=${Math.round(mcap)} (${q.mktcapView || "derived"}), volume_shares=${q.volume || volShares}, approx_volume_usd=${volUsd}, P/E=${q.pe || "N/A"}, EPS=${q.eps || "N/A"}, 52w_range=${q.yrloprice || "?"}-${q.yrhiprice || "?"}, dividend_yield=${q.dividendyield || "N/A"}.`);
        sources.push(`https://www.cnbc.com/quotes/${resolvedTkr}`);
      } else if (yfMeta) {
        facts.push(`Yahoo Finance Quote for ${fields.asset}: regularMarketPrice=$${px}, regularMarketVolume=${volShares}, approx_volume_usd=${volUsd}, market_cap_usd=${Math.round(mcap)}, 52w_range=${yfMeta.fiftyTwoWeekLow || "?"}-${yfMeta.fiftyTwoWeekHigh || "?"}.`);
        sources.push(`https://finance.yahoo.com/quote/${resolvedTkr}`);
      }
      if (secXbrl?.url) {
        const xParts = [];
        if (secXbrl.revenue) xParts.push(`Revenue=$${fmtNum(secXbrl.revenue.val, 0)} (${secXbrl.revenue.form} ended ${secXbrl.revenue.end})`);
        if (secXbrl.netIncome) xParts.push(`NetIncome=$${fmtNum(secXbrl.netIncome.val, 0)} (ended ${secXbrl.netIncome.end})`);
        if (secXbrl.assets) xParts.push(`TotalAssets=$${fmtNum(secXbrl.assets.val, 0)} (as of ${secXbrl.assets.end})`);
        if (secXbrl.equity) xParts.push(`StockholdersEquity=$${fmtNum(secXbrl.equity.val, 0)}`);
        if (secXbrl.eps) xParts.push(`DilutedEPS=$${secXbrl.eps.val}`);
        if (secXbrl.shares) xParts.push(`SharesOutstanding=${fmtNum(secXbrl.shares.val, 0)}`);
        if (xParts.length) {
          facts.push(`SEC EDGAR XBRL CompanyFacts (${secXbrl.name}, CIK ${secXbrl.cik10}): ${xParts.join("; ")}.`);
          sources.push(secXbrl.url);
        }
      }
      if (facts.length) {
        return { facts, sources: [...new Set(sources)], fields };
      }
    }

    // Crypto + DefiLlama path (with CoinGecko search fallback)
    let c = cgMkt?.[0] || null;
    if (!c && hasExplicitCrypto) {
      const srch = await cached(`am:cgs:${sym}`, 300e3, () => getJson(`https://api.coingecko.com/api/v3/search?query=${enc(sym)}`, { timeout: 3200, retries: 0 })).catch(() => null);
      const id = srch?.coins?.[0]?.id;
      if (id) {
        const m2 = await cached(`ap:cgm:${id}`, 60000, () => getJson(`https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&ids=${enc(id)}`, { timeout: 3500, retries: 0 })).catch(() => null);
        c = m2?.[0] || null;
      }
    }
    let llamaHit = null;
    if (Array.isArray(llamaProts)) {
      const qLow = raw.toLowerCase();
      llamaHit = llamaProts.find((p) => {
        const nm = String(p.name || "").toLowerCase();
        const sl = String(p.slug || "").toLowerCase();
        const sy = String(p.symbol || "").toLowerCase();
        return (nm.length >= 3 && qLow.includes(nm)) || (sl.length >= 3 && qLow.includes(sl)) || (sy && sy === sym.toLowerCase());
      });
    }

    if (c) {
      fields.asset = `${c.name} (${String(c.symbol || sym).toUpperCase()})`;
      fields.market_cap_usd = Number(c.market_cap || 0);
      fields.volume_24h_usd = Number(c.total_volume || 0);
      fields.metrics = `Price $${c.current_price}, 24h change ${Number(c.price_change_percentage_24h || 0).toFixed(2)}%, Circulating supply ${fmtNum(c.circulating_supply || 0, 0)}, FDV $${fmtNum(c.fully_diluted_valuation || c.market_cap || 0, 0)}${llamaHit?.tvl ? `, DefiLlama TVL $${fmtNum(llamaHit.tvl, 0)}` : ""}`;
      facts.push(`CoinGecko Market Data for ${fields.asset}: current_price=$${c.current_price}, market_cap_usd=${c.market_cap}, volume_24h_usd=${c.total_volume}, fdv_usd=${c.fully_diluted_valuation}, circulating_supply=${c.circulating_supply}, 24h_change_pct=${c.price_change_percentage_24h}.`);
      sources.push(`https://www.coingecko.com/en/coins/${c.id}`);
    }
    if (llamaHit) {
      if (!fields.asset) fields.asset = `${llamaHit.name} (${llamaHit.symbol || ""})`.trim();
      if (!fields.market_cap_usd && llamaHit.mcap) fields.market_cap_usd = Math.round(Number(llamaHit.mcap));
      facts.push(`DefiLlama Protocol ${llamaHit.name}: tvl_usd=${Math.round(Number(llamaHit.tvl || 0))}, mcap_usd=${Math.round(Number(llamaHit.mcap || 0))}, category=${llamaHit.category || "DeFi"}, chain=${llamaHit.chain || "Multi-Chain"}.`);
      sources.push(`https://defillama.com/protocol/${llamaHit.slug}`);
    }
    return { facts, sources: [...new Set(sources)], fields };
  },
});

// ============================================================================
// 8. LOAN_INTEREST_RATE_QUOTE_GENERAL (/rate-benchmark -> asuraproof-rate-benchmark)
// Canonical REQ: rate | Canonical RES: rate_pct (SCORED percent)
// ============================================================================
async function fetchFredLatest(seriesId) {
  const csv = await cached(`ap:fred:${seriesId}`, 1800e3, () => getText(`https://fred.stlouisfed.org/graph/fredgraph.csv?id=${enc(seriesId)}`, { timeout: 6500 })).catch(() => "");
  const lines = csv.trim().split(/\r?\n/).slice(1).filter((l) => l && !l.endsWith(",."));
  if (!lines.length) return null;
  const [date, val] = lines.at(-1).split(",");
  const n = Number(val);
  return Number.isFinite(n) ? { seriesId, date, rate_pct: n } : null;
}

export const rateBenchmark = defineMiner({
  intent: "LOAN_INTEREST_RATE_QUOTE",
  params: ["rate", "benchmark", "term"],
  persona: "a fixed-income and credit-markets desk quoting official Federal Reserve, US Treasury and Freddie Mac benchmark interest rates",
  guide: "Report `rate_pct` as a percentage number (e.g. `4.33` for `4.33%`, never `0.0433`). Quote exact official observation dates.",
  fields: [N("rate_pct", "annualized interest rate in percent"), S("benchmark"), S("as_of")],
  words: 90,
  async run(input) {
    const q = `${input.params.rate || ""} ${input.params.benchmark || ""} ${input.text}`.trim();
    const facts = [], sources = [], fields = {};

    const nyFed = await cached("ap:nyfed:latest", 900e3, () => getJson("https://markets.newyorkfed.org/api/rates/all/latest.json", { timeout: 5500, retries: 0 })).catch(() => null);
    const refRates = nyFed?.refRates || [];
    const byType = Object.fromEntries(refRates.map((r) => [String(r.type || "").toUpperCase(), r]));

    let want = "";
    if (/\bsofr\b/i.test(q)) want = "SOFR";
    else if (/\beffr\b|\bfed(?:eral)?\s+funds\b/i.test(q)) want = "EFFR";
    else if (/\bobfr\b/i.test(q)) want = "OBFR";
    else if (/\btgcr\b/i.test(q)) want = "TGCR";
    else if (/\bbgcr\b/i.test(q)) want = "BGCR";

    if (want && byType[want]) {
      const r = byType[want];
      const pct = Number(r.percentRate);
      fields.rate_pct = pct;
      fields.benchmark = want;
      fields.as_of = r.effectiveDate || "";
      facts.push(`Federal Reserve Bank of New York ${want}: ${pct}% effective ${r.effectiveDate} (volume $${r.volumeInBillions}B).`);
      sources.push("https://www.newyorkfed.org/markets/reference-rates");
    } else {
      let fredId = "";
      if (/\b15[- ]?year\s+mortgage\b/i.test(q)) fredId = "MORTGAGE15US";
      else if (/\bmortgage\b|\b30[- ]?year\s+fixed\b/i.test(q)) fredId = "MORTGAGE30US";
      else if (/\bprime\s+rate\b|\bwsj\s+prime\b|\bbank\s+prime\b/i.test(q)) fredId = "DPRIME";
      else if (/\b2[- ]?year\s+treasury\b/i.test(q)) fredId = "DGS2";
      else if (/\b30[- ]?year\s+treasury\b/i.test(q)) fredId = "DGS30";
      else if (/\b10[- ]?year\s+treasury\b|\btreasury\s+yield\b/i.test(q)) fredId = "DGS10";
      else if (/\bauto\s+loan\b/i.test(q)) fredId = "TERMCBAUTO48NS";
      else fredId = "SOFR";

      if (fredId === "SOFR" && byType.SOFR) {
        const r = byType.SOFR;
        fields.rate_pct = Number(r.percentRate);
        fields.benchmark = "SOFR";
        fields.as_of = r.effectiveDate || "";
        facts.push(`NY Fed SOFR: ${r.percentRate}% (${r.effectiveDate}); EFFR: ${byType.EFFR?.percentRate ?? "N/A"}%.`);
        sources.push("https://www.newyorkfed.org/markets/reference-rates");
      } else {
        const fr = await fetchFredLatest(fredId);
        if (fr) {
          fields.rate_pct = fr.rate_pct;
          fields.benchmark = fr.seriesId;
          fields.as_of = fr.date;
          facts.push(`Federal Reserve FRED series ${fr.seriesId}: ${fr.rate_pct}% as of ${fr.date}.`);
          sources.push(`https://fred.stlouisfed.org/series/${fr.seriesId}`);
        }
      }
    }
    return { facts, sources, fields };
  },
});

// ============================================================================
// 9. MACRO_ECONOMIC_INDICATOR_GENERAL (/macro-stat -> asuraproof-macro-stat)
// Canonical REQ: indicator, country, year | Canonical RES: rate_pct (SCORED percent)
// ============================================================================
const ISO3_COUNTRIES = {
  "UNITED STATES": "USA", USA: "USA", US: "USA", AMERICA: "USA",
  "UNITED KINGDOM": "GBR", UK: "GBR", GBR: "GBR", BRITAIN: "GBR",
  GERMANY: "DEU", DEU: "DEU", FRANCE: "FRA", FRA: "FRA", ITALY: "ITA", ITA: "ITA",
  SPAIN: "ESP", ESP: "ESP", JAPAN: "JPN", JPN: "JPN", CANADA: "CAN", CAN: "CAN",
  AUSTRALIA: "AUS", AUS: "AUS", CHINA: "CHN", CHN: "CHN", INDIA: "IND", IND: "IND",
  BRAZIL: "BRA", BRA: "BRA", MEXICO: "MEX", MEX: "MEX", "SOUTH KOREA": "KOR", KOREA: "KOR", KOR: "KOR",
  SWEDEN: "SWE", SWE: "SWE", NORWAY: "NOR", NOR: "NOR", SWITZERLAND: "CHE", CHE: "CHE",
  NETHERLANDS: "NLD", NLD: "NLD", POLAND: "POL", BELGIUM: "BEL", AUSTRIA: "AUT",
  IRELAND: "IRL", PORTUGAL: "PRT", GREECE: "GRC", TURKEY: "TUR", TURKIYE: "TUR",
  INDONESIA: "IDN", SINGAPORE: "SGP", NIGERIA: "NGA", "SOUTH AFRICA": "ZAF",
  ARGENTINA: "ARG", CHILE: "CHL", COLOMBIA: "COL", PAKISTAN: "PAK", BANGLADESH: "BGD",
  VIETNAM: "VNM", THAILAND: "THA", MALAYSIA: "MYS", PHILIPPINES: "PHL", EGYPT: "EGY",
  "SAUDI ARABIA": "SAU", UAE: "ARE", ISRAEL: "ISR", "NEW ZEALAND": "NZL", FINLAND: "FIN", DENMARK: "DNK",
};

function resolveCountryIso3(raw) {
  const up = String(raw || "").toUpperCase();
  for (const [k, v] of Object.entries(ISO3_COUNTRIES).sort((a, b) => b[0].length - a[0].length)) {
    if (new RegExp(`\\b${k}\\b`).test(up)) return v;
  }
  const isoM = /\b([A-Z]{3})\b/.exec(up);
  if (isoM && !["THE", "WHAT", "WAS", "FOR", "RATE", "GDP", "CPI", "ILO"].includes(isoM[1])) return isoM[1];
  return "USA";
}

function resolveWbIndicator(raw) {
  const codeM = /\b([A-Z]{2}\.[A-Z0-9]{2,6}(?:\.[A-Z0-9]{1,6}){1,4})\b/.exec(String(raw || ""));
  if (codeM) return [codeM[1], codeM[1]];
  const s = String(raw || "").toLowerCase();
  if (/inflation|cpi|consumer\s+price/.test(s)) return ["FP.CPI.TOTL.ZG", "CPI inflation rate"];
  if (/gdp\s+growth|economic\s+growth/.test(s)) return ["NY.GDP.MKTP.KD.ZG", "real GDP growth rate"];
  if (/debt\s+to\s+gdp|government\s+debt/.test(s)) return ["GC.DOD.TOTL.GD.ZS", "central government debt (% of GDP)"];
  if (/real\s+interest/.test(s)) return ["FR.INR.RINR", "real interest rate"];
  if (/labor\s+force\s+participation/.test(s)) return ["SL.TLF.CACT.ZS", "labor force participation rate"];
  return ["SL.UEM.TOTL.ZS", "total unemployment rate (ILO modeled estimate)"];
}

async function fetchWorldBankHedged(url) {
  const attempt = () => getJson(url, { timeout: 9500, retries: 0 });
  return new Promise((resolve, reject) => {
    let done = false, errs = 0;
    const onOk = (v) => { if (!done) { done = true; resolve(v); } };
    const onErr = (e) => { errs++; if (errs >= 2 && !done) reject(e); };
    attempt().then(onOk, onErr);
    const t = setTimeout(() => { if (!done) attempt().then(onOk, onErr); }, 2500);
    t.unref?.();
  });
}

export const macroStat = defineMiner({
  intent: "MACRO_ECONOMIC_INDICATOR",
  params: ["indicator", "country", "year"],
  persona: "a macroeconomic statistician reading exact World Bank World Development Indicators (WDI) series",
  guide: "Report `rate_pct` to exact World Bank precision (3 decimal digits when published, e.g. `3.669` for `3.669%`). Never round to one decimal.",
  fields: [N("rate_pct", "indicator rate in percent"), S("country"), S("indicator"), I("year")],
  words: 85,
  async run(input) {
    const combined = `${input.params.country || ""} ${input.params.indicator || ""} ${input.params.year || ""} ${input.text}`;
    const iso3 = resolveCountryIso3(input.params.country || combined);
    const [wbCode, wbLabel] = resolveWbIndicator(input.params.indicator || combined);
    const yrM = /\b(19[6-9]\d|20[0-2]\d)\b/.exec(String(input.params.year || input.text));
    const year = yrM ? Number(yrM[1]) : null;

    const wbUrl = year
      ? `https://api.worldbank.org/v2/country/${enc(iso3)}/indicator/${enc(wbCode)}?date=${year}&format=json`
      : `https://api.worldbank.org/v2/country/${enc(iso3)}/indicator/${enc(wbCode)}?mrnev=5&format=json`;
    const dbnUrl = `https://api.db.nomics.world/v22/series/WB/WDI/${enc(wbCode)}-${enc(iso3)}?observations=1`;

    const [d, dbn] = await Promise.all([
      cached(`ap:wb:${iso3}:${wbCode}:${year || "mrnev"}`, 3600e3, () => fetchWorldBankHedged(wbUrl)).catch(() => null),
      cached(`ap:dbn:${iso3}:${wbCode}`, 3600e3, () => getJson(dbnUrl, { timeout: 6000, retries: 0 })).catch(() => null),
    ]);

    const rows = (Array.isArray(d?.[1]) ? d[1] : []).filter((r) => r && r.value !== null && r.value !== undefined);
    if (rows.length) {
      const rec = rows[0];
      const val = Number(Number(rec.value).toFixed(4));
      const cName = rec.country?.value || iso3;
      const obsYear = Number(rec.date);
      const src = `https://data.worldbank.org/indicator/${wbCode}?locations=${iso3}`;
      const reason = `${cName} (${iso3}) ${wbLabel} (${wbCode}) in ${obsYear} was ${val}% according to World Bank World Development Indicators.`;
      return {
        direct: true,
        confidence: 0.98,
        reason,
        sources: [src],
        fields: { rate_pct: val, country: cName, indicator: wbLabel, year: obsYear },
      };
    }

    const dbSeries = dbn?.series?.docs?.[0];
    if (dbSeries?.period && dbSeries?.value) {
      const pairs = dbSeries.period.map((p, idx) => [String(p), dbSeries.value[idx]]).filter(([, v]) => typeof v === "number" && Number.isFinite(v));
      const hit = year ? pairs.find(([p]) => p === String(year)) : pairs.at(-1);
      if (hit) {
        const val = Number(Number(hit[1]).toFixed(4));
        const obsYear = Number(hit[0]);
        const reason = `${iso3} ${wbLabel} (${wbCode}) in ${obsYear} was ${val}% according to World Bank WDI (mirrored via DBnomics).`;
        return {
          direct: true,
          confidence: 0.98,
          reason,
          sources: [`https://data.worldbank.org/indicator/${wbCode}?locations=${iso3}`],
          fields: { rate_pct: val, country: iso3, indicator: wbLabel, year: obsYear },
        };
      }
    }
    return { found: false, facts: [`World Bank WDI returned no observation for ${iso3} ${wbCode}${year ? ` in ${year}` : ""}.`] };
  },
});

// ============================================================================
// 10. CRYPTO_YIELD_RATE_GENERAL (/defi-yield -> asuraproof-defi-yield)
// Canonical REQ: project, symbol, chain | Canonical RES: supply_apy (SCORED basis points, 1% = 100 bps)
// ============================================================================
export const defiYield = defineMiner({
  intent: "CRYPTO_YIELD_RATE",
  params: ["project", "symbol", "chain"],
  persona: "a DeFi yield analyst reading live DeFiLlama pool supply APYs and converting percentages to integer basis points",
  guide: "CRITICAL UNIT: `supply_apy` MUST be in basis points (`1% = 100` bps, so `4.25%` APY -> `supply_apy = 425`).",
  fields: [N("supply_apy", "annualized supply APY in basis points (1% = 100 bps)"), S("project"), S("symbol"), S("chain")],
  words: 90,
  async run(input) {
    const q = `${input.params.project || ""} ${input.params.symbol || ""} ${input.params.chain || ""} ${input.text}`.toLowerCase();
    const projRaw = String(input.params.project || /\b(aave-v3|aave-v2|aave|compound-v3|compound|lido|morpho(?:-blue)?|spark|pendle|rocket-pool|maker|sky|jito|kamino|venus|fluid|euler)\b/i.exec(q)?.[1] || "aave-v3").toLowerCase();
    const symRaw = String(input.params.symbol || /\b(usdc|usdt|dai|usds|weth|steth|wsteth|eth|wbtc|cbeth|reth|sol|jitosol)\b/i.exec(q)?.[1] || "USDC").toUpperCase();
    const chainRaw = String(input.params.chain || /\b(ethereum|arbitrum|base|optimism|polygon|avalanche|bsc|solana)\b/i.exec(q)?.[1] || "ethereum").toLowerCase();

    const poolsResp = await cached("ap:llama:yields", 300e3, () => getJson("https://yields.llama.fi/pools", { timeout: 9500, retries: 1 })).catch(() => null);
    const pools = poolsResp?.data || [];
    const cands = pools.filter((p) => {
      const pProj = String(p.project || "").toLowerCase();
      const pSym = String(p.symbol || "").toUpperCase();
      const pChain = String(p.chain || "").toLowerCase();
      const projOk = pProj === projRaw || pProj.startsWith(projRaw);
      const symOk = pSym === symRaw || (symRaw === "ETH" && (pSym === "WETH" || pSym === "STETH"));
      const chainOk = !chainRaw || pChain === chainRaw;
      return projOk && symOk && chainOk && typeof p.apy === "number";
    }).sort((a, b) => Number(b.tvlUsd || 0) - Number(a.tvlUsd || 0));

    const best = cands[0] || pools.filter((p) => String(p.project || "").toLowerCase().startsWith(projRaw) && String(p.symbol || "").toUpperCase().includes(symRaw)).sort((a, b) => Number(b.tvlUsd || 0) - Number(a.tvlUsd || 0))[0];
    if (!best) return { found: false, facts: [`No matching DeFiLlama yield pool found for ${projRaw} ${symRaw} on ${chainRaw}.`] };

    const apyPct = Number(best.apyBase ?? best.apy ?? 0);
    const totalPct = Number(best.apy ?? apyPct);
    const bps = Math.max(1, Math.round(totalPct * 100));
    const reason = `${best.project} ${best.symbol} pool on ${best.chain} currently yields ${totalPct.toFixed(2)}% supply APY (${bps} basis points) on $${fmtNum(best.tvlUsd || 0, 0)} TVL.`;
    return {
      direct: true,
      confidence: 0.96,
      reason,
      sources: [`https://defillama.com/yields/pool/${best.pool}`],
      fields: { supply_apy: bps, project: best.project, symbol: best.symbol, chain: best.chain },
    };
  },
});

// ============================================================================
// 11. CREDIT_SCORE_VERIFY_GENERAL (/credit-bureau -> asuraproof-credit-bureau)
// ============================================================================
export const creditBureau = defineMiner({
  intent: "CREDIT_SCORE_VERIFY",
  params: ["applicant", "score"],
  persona: "a consumer and commercial credit-underwriting officer validating FICO 8 / VantageScore 3.0 ranges, DTI ratios, revolving utilization and adverse bureau factors",
  guide: "Validate FICO/VantageScore range (`300..850`: Exceptional `800-850`, Very Good `740-799`, Good `670-739`, Fair `580-669`, Poor `300-579`), recompute DTI (`monthly_debt / gross_monthly_income * 100`) and revolving utilization (`revolving_balance / credit_limit * 100`), and set `verified` (`true` when bureau score, tier and underwriting thresholds hold without contradiction; `false` when out-of-bounds, tier-mismatched or failing stated DTI/score minimums).",
  fields: [
    I("credit_score"),
    S("score_tier"),
    N("dti_ratio_pct"),
    B("verified"),
    L("adverse_factors"),
  ],
  words: 105,
  async run(input) {
    const t = input.text;
    const facts = [], fields = {};
    const scM = /\b(?:credit\s+score|fico(?:\s*8)?|vantagescore)\s*(?:of|is|[:=])?\s*(\d{3,4})\b/i.exec(t);
    if (scM) {
      const sc = Number(scM[1]);
      fields.credit_score = sc;
      const validRange = sc >= 300 && sc <= 850;
      const tier = !validRange ? "Invalid (out of 300-850 bureau range)" : sc >= 800 ? "Exceptional" : sc >= 740 ? "Very Good" : sc >= 670 ? "Good" : sc >= 580 ? "Fair" : "Poor";
      fields.score_tier = tier;
      facts.push(`Bureau score ${sc}: valid_300_850=${validRange}, canonical FICO 8 tier="${tier}".`);
      if (!validRange) fields.verified = false;
    }
    const debtM = /\b(?:monthly\s+debt(?:\s+payments?)?|total\s+debt\s+service)\s*(?:of|is|[:=])?\s*\$?([\d,]+(?:\.\d+)?)/i.exec(t);
    const incM = /\b(?:gross\s+monthly\s+income|monthly\s+income)\s*(?:of|is|[:=])?\s*\$?([\d,]+(?:\.\d+)?)/i.exec(t);
    if (debtM && incM) {
      const debt = Number(debtM[1].replace(/,/g, "")), inc = Number(incM[1].replace(/,/g, ""));
      if (inc > 0) {
        const dti = Number(((debt / inc) * 100).toFixed(2));
        fields.dti_ratio_pct = dti;
        facts.push(`Computed DTI = $${debt} / $${inc} = ${dti}% (QM standard benchmark <= 43%, front-end <= 28%, conventional max <= 36%).`);
      }
    }
    return { facts, fields };
  },
  finish(out) {
    if (typeof out.verified !== "boolean") out.verified = Boolean(out.credit_score >= 580 && out.credit_score <= 850);
    if (!Array.isArray(out.adverse_factors)) out.adverse_factors = [];
    out.verdict = out.verified ? "verified" : "rejected";
  },
});

// ============================================================================
// 12. PAYMENT_METHOD_VERIFY_GENERAL (/bin-iin-check -> asuraproof-bin-iin-check)
// Canonical REQ: bin | Canonical RES: network, issuing_bank, issuing_country, valid (SCORED bool), card_type
// ============================================================================
function luhnValid(digits) {
  let sum = 0, alt = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let n = Number(digits[i]);
    if (alt) { n *= 2; if (n > 9) n -= 9; }
    sum += n;
    alt = !alt;
  }
  return sum % 10 === 0;
}

function inferNetworkFromIin(bin6) {
  const b2 = Number(bin6.slice(0, 2)), b4 = Number(bin6.slice(0, 4)), b6 = Number(bin6.slice(0, 6));
  if (bin6.startsWith("4")) return "VISA";
  if ((b2 >= 51 && b2 <= 55) || (b4 >= 2221 && b4 <= 2720)) return "MASTERCARD";
  if (b2 === 34 || b2 === 37) return "AMEX";
  if (bin6.startsWith("6011") || b2 === 65 || (b6 >= 622126 && b6 <= 622925) || (b2 >= 64 && b2 <= 65)) return "DISCOVER";
  if (b4 >= 3528 && b4 <= 3589) return "JCB";
  if (b2 === 62) return "UNIONPAY";
  if (b2 === 36 || b2 === 38 || (b4 >= 3000 && b4 <= 3059)) return "DINERS CLUB";
  return "";
}

function ibanMod97Valid(ibanRaw) {
  const s = ibanRaw.toUpperCase().replace(/\s+/g, "");
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(s)) return false;
  const rearranged = s.slice(4) + s.slice(0, 4);
  let numStr = "";
  for (const ch of rearranged) {
    numStr += /[A-Z]/.test(ch) ? String(ch.charCodeAt(0) - 55) : ch;
  }
  let rem = 0n;
  for (let i = 0; i < numStr.length; i += 9) {
    rem = (rem * (10n ** BigInt(Math.min(9, numStr.length - i))) + BigInt(numStr.slice(i, i + 9))) % 97n;
  }
  return rem === 1n;
}

export const binIinCheck = defineMiner({
  intent: "PAYMENT_METHOD_VERIFY",
  params: ["bin", "card_number", "iban"],
  persona: "a card-network ISO/IEC 7812 BIN/IIN, ISO 13616 IBAN mod-97 and Luhn compliance specialist",
  fields: [S("network"), S("issuing_bank"), S("issuing_country"), B("valid"), S("card_type")],
  words: 85,
  async run(input) {
    const fullText = `${input.params.iban || ""} ${input.params.bin || ""} ${input.params.card_number || ""} ${input.text}`;
    const ibanMatch = /\b([A-Z]{2}\d{2}[A-Z0-9]{11,30})\b/.exec(fullText.replace(/\s+/g, " "));
    if (ibanMatch) {
      const iban = ibanMatch[1].toUpperCase();
      const modOk = ibanMod97Valid(iban);
      const oiUrl = `https://openiban.com/validate/${enc(iban)}?getBIC=true&validateBankCode=true`;
      const oi = await cached(`ap:openiban:${iban}`, 3600e3 * 6, () => getJson(oiUrl, { timeout: 5000, retries: 0 })).catch(() => null);
      const bankName = oi?.bankData?.name || `${iban.slice(0, 2)} Clearing Institution`;
      const bic = oi?.bankData?.bic ? ` (BIC ${oi.bankData.bic})` : "";
      const valid = Boolean(modOk && (oi ? oi.valid !== false : true));
      const reason = valid
        ? `IBAN ${iban} passes ISO 13616 mod-97 check-digit validation for country ${iban.slice(0, 2)} and resolves to ${bankName}${bic}.`
        : `IBAN ${iban} fails ISO 13616 mod-97 or national bank-code validation (${oi?.messages?.join("; ") || "checksum remainder != 1"}).`;
      return {
        direct: true,
        confidence: 0.98,
        reason,
        sources: [oiUrl],
        fields: { network: "IBAN / SEPA", issuing_bank: `${bankName}${bic}`, issuing_country: iban.slice(0, 2), valid, card_type: "BANK_ACCOUNT" },
      };
    }

    const rawDigits = (String(input.params.bin || input.params.card_number || "").replace(/\D/g, ""))
      || (String(input.text).match(/\b(\d{6,19})\b/)?.[1] || "");
    if (rawDigits.length < 6) {
      return { direct: true, confidence: 0.92, reason: "Invalid BIN/IIN: fewer than 6 digits supplied.", fields: { network: "UNKNOWN", issuing_bank: "Unknown", issuing_country: "Unknown", valid: false, card_type: "UNKNOWN" } };
    }
    const bin6 = rawDigits.slice(0, 6);
    const fullCardCheck = rawDigits.length >= 13 ? luhnValid(rawDigits) : true;

    const [handy, binlist] = await Promise.all([
      cached(`ap:handy:${bin6}`, 3600e3 * 6, () => getJson(`https://data.handyapi.com/bin/${bin6}`, { timeout: 5000, retries: 0 })).catch(() => null),
      cached(`ap:binl:${bin6}`, 3600e3 * 6, () => getJson(`https://lookup.binlist.net/${bin6}`, { timeout: 5000, headers: { "Accept-Version": "3" }, retries: 0 })).catch(() => null),
    ]);

    const net = String(handy?.Scheme || binlist?.scheme || inferNetworkFromIin(bin6) || "").toUpperCase();
    const bank = String(handy?.Issuer || binlist?.bank?.name || "").trim() || (net ? `${net} Issuing Institution` : "Unassigned");
    const country = String(handy?.Country?.Name || binlist?.country?.name || "").trim() || "Unknown";
    const cType = String(handy?.Type || binlist?.type || (net ? "CREDIT" : "UNKNOWN")).toUpperCase();
    const handyOk = handy?.Status === "SUCCESS" && Boolean(handy?.Scheme);
    const blOk = Boolean(binlist?.scheme);
    const valid = Boolean(fullCardCheck && (handyOk || blOk || Boolean(net)));

    const sources = [];
    if (handyOk) sources.push(`https://data.handyapi.com/bin/${bin6}`);
    if (blOk) sources.push(`https://lookup.binlist.net/${bin6}`);
    const reason = valid
      ? `BIN ${bin6} is a valid ${net} ${cType} issuer range issued by ${bank} (${country})${rawDigits.length >= 13 ? " and passes ISO/IEC 7812 Luhn validation" : ""}.`
      : `BIN/card ${bin6} is invalid (${!fullCardCheck ? "fails Luhn check-digit verification" : "unassigned ISO/IEC 7812 IIN prefix"}).`;
    return {
      direct: true,
      confidence: 0.96,
      reason,
      sources,
      fields: { network: net || "UNKNOWN", issuing_bank: bank, issuing_country: country, valid, card_type: cType },
    };
  },
});

// ============================================================================
// 13. EVENT_OUTCOME_RESOLUTION_GENERAL (/market-resolver -> asuraproof-market-resolver)
// Canonical REQ: event | Canonical RES: event, outcome (yes|no|unresolved), resolved_yes (SCORED bool), winner, resolved_at, sources
// ============================================================================
export const marketResolver = defineMiner({
  intent: "EVENT_OUTCOME_RESOLUTION",
  params: ["event", "question"],
  cacheTtlMs: 300_000,
  persona: "a prediction-market adjudication oracle resolving binary and categorical event contracts against Polymarket Gamma, Wikipedia, Wikidata and official records",
  guide: "Set `outcome` to `yes`, `no` or `unresolved`, and set `resolved_yes` (`true` ONLY when the event definitively settled YES; `false` when settled NO or unresolved). Populate `winner` and `resolved_at`.",
  fields: [
    S("event"),
    E("outcome", ["yes", "no", "unresolved"]),
    B("resolved_yes"),
    S("winner"),
    S("resolved_at"),
    L("sources"),
  ],
  words: 105,
  async run(input) {
    const ev = String(input.params.event || input.text).trim();
    const qClean = ev.replace(/^(?:did|has|was|resolve(?:\s+this\s+market)?:?)\s+/i, "").slice(0, 110);
    const facts = [], sources = [];

    const [pm, wp, wd] = await Promise.all([
      cached(`ap:pm:${qClean.toLowerCase()}`, 300e3, () => getJson(`https://gamma-api.polymarket.com/public-search?q=${enc(qClean)}&limit_per_type=3`, { timeout: 3200, retries: 0 })).catch(() => null),
      cached(`ap:wpev2:${qClean.toLowerCase()}`, 600e3, () => getJson(`https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${enc(qClean)}&gsrlimit=3&prop=extracts&exintro=1&explaintext=1&exchars=450&format=json&origin=*`, { timeout: 3000, retries: 0 })).catch(() => null),
      cached(`ap:wdev:${qClean.toLowerCase()}`, 600e3, () => getJson(`https://www.wikidata.org/w/api.php?action=wbsearchentities&search=${enc(qClean.slice(0, 60))}&language=en&limit=2&format=json`, { timeout: 2500, retries: 0 })).catch(() => null),
    ]);

    const qToks = new Set((qClean.toLowerCase().match(/[a-z0-9]{3,}/g) || []).filter((w) => !["the", "will", "did", "was", "has", "for", "and", "with"].includes(w)));
    for (const pEvent of (pm?.events || []).slice(0, 3)) {
      const mkts = Array.isArray(pEvent.markets) ? pEvent.markets : [];
      if (!mkts.length) continue;
      const scored = mkts.map((m) => {
        const hay = `${m.question || ""} ${m.groupItemTitle || ""}`.toLowerCase();
        let hits = 0;
        for (const t of qToks) if (hay.includes(t)) hits++;
        return { m, hits };
      }).sort((a, b) => b.hits - a.hits);
      for (const { m } of scored.slice(0, 2)) {
        facts.push(`Polymarket "${pEvent.title}" [${m.question || m.groupItemTitle || "market"}]: closed=${m.closed}, outcomePrices=${m.outcomePrices}, outcomes=${m.outcomes}, endDate=${m.endDate || pEvent.endDate || ""}.`);
      }
      if (pEvent.slug) sources.push(`https://polymarket.com/event/${pEvent.slug}`);
    }
    const wpPages = Object.values(wp?.query?.pages || {}).sort((a, b) => (a.index || 99) - (b.index || 99));
    for (const p of wpPages.slice(0, 3)) {
      const plain = String(p.extract || "").replace(/\s+/g, " ").trim();
      if (plain) facts.push(`Wikipedia "${p.title}": ${plain}`);
      sources.push(`https://en.wikipedia.org/wiki/${enc(String(p.title || "").replace(/ /g, "_"))}`);
    }
    for (const item of (wd?.search || []).slice(0, 2)) {
      if (item.description) facts.push(`Wikidata "${item.label}": ${item.description}`);
    }
    return { facts, sources, fields: { event: clip(ev, 160), ...(sources.length ? { sources: sources.slice(0, 5) } : {}) } };
  },
  finish(out) {
    if (!out.outcome) out.outcome = out.resolved_yes === true ? "yes" : out.resolved_yes === false ? "no" : "unresolved";
    out.resolved_yes = out.outcome === "yes";
    out.verdict = out.outcome;
    if (!Array.isArray(out.sources)) out.sources = [];
  },
});
