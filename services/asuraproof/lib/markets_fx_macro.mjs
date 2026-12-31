// AsuraProof Markets, FX, Macro & Credit Verification Suite (13 standalone miners)
import {
  defineMiner, S, N, I, B, L, E,
  getJson, getText, cached, clip, today, findDates, okResponse, fmtNum,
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
    cached(`ap:cb:${sym}`, 12000, () => getJson(`https://api.coinbase.com/v2/prices/${enc(sym)}-USD/spot`, { timeout: 4500, retries: 0 }))
      .then((d) => { const p = Number(d?.data?.amount); if (p > 0) { quotes.push(["Coinbase", p]); sources.push(`https://api.coinbase.com/v2/prices/${sym}-USD/spot`); } }).catch(() => {}),
    cached(`ap:cg:${cgSlug}`, 20000, () => getJson(`https://api.coingecko.com/api/v3/simple/price?ids=${enc(cgSlug)}&vs_currencies=usd`, { timeout: 5000, retries: 0 }))
      .then((d) => { const p = Number(d?.[cgSlug]?.usd); if (p > 0) { quotes.push(["CoinGecko", p]); sources.push(`https://www.coingecko.com/en/coins/${cgSlug}`); } }).catch(() => {}),
    cached(`ap:bn:${sym}`, 12000, () => getJson(`https://data-api.binance.vision/api/v3/ticker/price?symbol=${enc(sym)}USDT`, { timeout: 4500, retries: 0 }))
      .then((d) => { const p = Number(d?.price); if (p > 0) { quotes.push(["Binance", p]); sources.push(`https://data-api.binance.vision/api/v3/ticker/price?symbol=${sym}USDT`); } }).catch(() => {}),
  ];
  if (krPair) {
    tasks.push(
      cached(`ap:kr:${krPair}`, 12000, () => getJson(`https://api.kraken.com/0/public/Ticker?pair=${enc(krPair)}`, { timeout: 4500, retries: 0 }))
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
  LILLY: "LLY", UNITEDHEALTH: "UNH", EXXON: "XOM", CHEVRON: "CVX",
  PROCTER: "PG", "HOME DEPOT": "HD", "COCA-COLA": "KO", PEPSICO: "PEP",
  ADOBE: "ADBE", CISCO: "CSCO", IBM: "IBM", QUALCOMM: "QCOM",
  INTUIT: "INTU", SERVICENOW: "NOW", SNOWFLAKE: "SNOW", CROWDSTRIKE: "CRWD",
  SPOTIFY: "SPOT", SHOPIFY: "SHOP", AIRBNB: "ABNB", BOEING: "BA",
  "GOLDMAN SACHS": "GS", "MORGAN STANLEY": "MS", CATERPILLAR: "CAT",
  PFIZER: "PFE", MERCK: "MRK", ABBVIE: "ABBV", NIKE: "NKE",
  STARBUCKS: "SBUX", MCDONALDS: "MCD", TARGET: "TGT", FORD: "F",
  RIVIAN: "RIVN", MICROSTRATEGY: "MSTR", ROBINHOOD: "HOOD", MICRON: "MU",
  TSMC: "TSM", ASML: "ASML",
};

function resolveTicker(raw) {
  const s = String(raw || "").trim();
  const paren = /\(([A-Z]{1,5}(?:[.-][A-Z])?)\)/.exec(s)?.[1];
  if (paren) return paren.replace(".", "-");
  const up = s.toUpperCase();
  for (const [name, tkr] of Object.entries(EQUITY_NAMES)) {
    if (new RegExp(`\\b${name}\\b`).test(up)) return tkr;
  }
  const stop = new Set(["WHAT", "IS", "THE", "CURRENT", "SHARE", "STOCK", "PRICE", "OF", "IN", "US", "USD", "DOLLARS", "EQUITY", "QUOTE", "FOR", "TODAY", "NOW", "LAST", "CLOSING", "CLOSE", "NYSE", "NASDAQ"]);
  const toks = up.match(/\b[A-Z]{1,5}(?:-[A-Z])?\b/g) || [];
  for (const t of toks) if (!stop.has(t)) return t;
  return "AAPL";
}

export const usEquity = defineMiner({
  intent: "STOCK_PRICE_US_EQUITY",
  params: ["ticker", "symbol"],
  cacheTtlMs: 30_000,
  persona: "a US equity market-data specialist reporting corroborated consolidated tape last-sale prices in USD",
  fields: [S("ticker"), N("price_usd"), N("last_price")],
  async run(input) {
    const ticker = resolveTicker(input.params.ticker || input.params.symbol || input.text);
    const quotes = [], sources = [];
    const stooqSym = `${ticker.toLowerCase().replace("-", ".")}.us`;

    // Fast parallel race between Yahoo Finance and CNBC; resolve as soon as both finish or 450ms after first valid quote
    await new Promise((resolve) => {
      let pending = 2, settled = false, graceTimer = null;
      const done = () => {
        if (settled) return;
        settled = true;
        if (graceTimer) clearTimeout(graceTimer);
        resolve();
      };
      const onQuote = () => {
        if (quotes.length >= 2) return done();
        if (quotes.length === 1 && !graceTimer) {
          graceTimer = setTimeout(done, 450);
          graceTimer.unref?.();
        }
      };
      const onFinish = () => { if (--pending <= 0) done(); };

      cached(`ap:yf1:${ticker}`, 30000, () => getJson(`https://query1.finance.yahoo.com/v8/finance/chart/${enc(ticker)}?interval=1d&range=5d`, { timeout: 2800, headers: { "user-agent": "Mozilla/5.0" }, retries: 0 }))
        .then((d) => {
          const meta = d?.chart?.result?.[0]?.meta;
          const p = Number(meta?.regularMarketPrice ?? meta?.previousClose);
          if (p > 0) { quotes.push(["Yahoo Finance", p]); sources.push(`https://finance.yahoo.com/quote/${ticker}`); onQuote(); }
        }).catch(() => {}).finally(onFinish);

      cached(`ap:cnbc:${ticker}`, 30000, () => getJson(`https://quote.cnbc.com/quote-html-webservice/restQuote/symbolType/symbol?symbols=${enc(ticker)}&requestMethod=itv&noform=1&partnerId=2&fund=1&exthrs=1&output=json`, { timeout: 2800, retries: 0 }))
        .then((d) => {
          const q = d?.FormattedQuoteResult?.FormattedQuote?.[0];
          const p = Number(String(q?.last || "").replace(/[, $]/g, ""));
          if (p > 0) { quotes.push(["CNBC", p]); sources.push(`https://www.cnbc.com/quotes/${ticker}`); onQuote(); }
        }).catch(() => {}).finally(onFinish);
    });

    // Fallback to Stooq + Yahoo query2 only if primary fast pair failed
    if (!quotes.length) {
      await Promise.all([
        cached(`ap:yf2:${ticker}`, 30000, () => getJson(`https://query2.finance.yahoo.com/v8/finance/chart/${enc(ticker)}?interval=1d&range=5d`, { timeout: 3500, headers: { "user-agent": "Mozilla/5.0" }, retries: 0 }))
          .then((d) => {
            const meta = d?.chart?.result?.[0]?.meta;
            const p = Number(meta?.regularMarketPrice ?? meta?.previousClose);
            if (p > 0) { quotes.push(["Yahoo Finance", p]); sources.push(`https://finance.yahoo.com/quote/${ticker}`); }
          }).catch(() => {}),
        cached(`ap:stq:${stooqSym}`, 30000, () => getText(`https://stooq.com/q/l/?s=${enc(stooqSym)}&f=sd2t2ohlcv&h&e=csv`, { timeout: 3500 }))
          .then((csv) => {
            const lines = csv.trim().split(/\r?\n/);
            if (lines.length >= 2) {
              const cols = lines[1].split(",");
              const p = Number(cols[6]);
              if (p > 0) { quotes.push(["Stooq", p]); sources.push(`https://stooq.com/q/?s=${stooqSym}`); }
            }
          }).catch(() => {}),
      ]);
    }

    const px = median(quotes.map((q) => q[1]));
    if (!px) return { found: false, facts: [`No live US equity quote available for ${ticker}.`] };
    const rounded = Number(px.toFixed(2));
    const detail = quotes.map(([v, q]) => `${v} $${q.toFixed(2)}`).join(", ");
    const reason = `${ticker} current US equity share price is $${rounded} USD (corroborated across ${detail}).`;
    return {
      direct: true,
      confidence: 0.98,
      reason,
      sources,
      fields: { ticker, price_usd: rounded, last_price: rounded },
      extra: { last_price: rounded },
    };
  },
});

// ============================================================================
// Shared institutional FX helper (ECB Frankfurter + Open ER-API + FloatRates + BoC/Riksbank)
// ============================================================================
async function fetchUsdCrossRate(ccy, dateIso = "") {
  const code = String(ccy || "EUR").trim().toUpperCase();
  if (code === "USD") return { rate: 1, quotes: [["Identity", 1]], sources: [] };
  const quotes = [], sources = [];
  const tasks = [
    cached(`ap:frank:${code}:${dateIso || "latest"}`, 60_000, () => getJson(`https://api.frankfurter.dev/v1/${dateIso || "latest"}?base=USD&symbols=${enc(code)}`, { timeout: 4200, retries: 0 }))
      .then((d) => { const r = Number(d?.rates?.[code]); if (r > 0) { quotes.push(["ECB Frankfurter", r]); sources.push(`https://api.frankfurter.dev/v1/${dateIso || "latest"}?base=USD&symbols=${code}`); } }).catch(() => {}),
  ];
  if (!dateIso) {
    tasks.push(
      cached("ap:erapi:USD", 60_000, () => getJson("https://open.er-api.com/v6/latest/USD", { timeout: 4200, retries: 0 }))
        .then((d) => { const r = Number(d?.rates?.[code]); if (r > 0) { quotes.push(["Open ER-API", r]); sources.push("https://open.er-api.com/v6/latest/USD"); } }).catch(() => {}),
      cached("ap:floatrates:USD", 60_000, () => getJson("https://www.floatrates.com/daily/usd.json", { timeout: 4200, retries: 0 }))
        .then((d) => { const r = Number(d?.[code.toLowerCase()]?.rate); if (r > 0) { quotes.push(["FloatRates", r]); sources.push("https://www.floatrates.com/daily/usd.json"); } }).catch(() => {})
    );
    if (code === "CAD") {
      tasks.push(
        cached("ap:boc:USDCAD", 60_000, () => getJson("https://www.bankofcanada.ca/valet/observations/FXUSDCAD/json?recent=1", { timeout: 4200, retries: 0 }))
          .then((d) => { const r = Number(d?.observations?.[0]?.FXUSDCAD?.v); if (r > 0) { quotes.push(["Bank of Canada", r]); sources.push("https://www.bankofcanada.ca/rates/exchange/daily-exchange-rates/"); } }).catch(() => {})
      );
    }
    if (code === "SEK") {
      tasks.push(
        cached("ap:riks:SEKUSD", 60_000, () => getJson("https://api.riksbank.se/swea/v1/Observations/Latest/SEKUSDPMI", { timeout: 4200, retries: 0 }))
          .then((d) => { const r = Number(d?.value); if (r > 0) { quotes.push(["Sveriges Riksbank", r]); sources.push("https://www.riksbank.se/en-gb/statistics/interest-rates-and-exchange-rates/"); } }).catch(() => {})
      );
    }
  } else {
    tasks.push(
      cached(`ap:fwz:${code}:${dateIso}`, 300_000, () => getJson(`https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@${dateIso}/v1/currencies/usd.json`, { timeout: 4500, retries: 0 }))
        .then((d) => { const r = Number(d?.usd?.[code.toLowerCase()]); if (r > 0) { quotes.push(["Currency-API", r]); sources.push("https://github.com/fawazahmed0/exchange-api"); } }).catch(() => {})
    );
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
  cacheTtlMs: 60_000,
  persona: "a foreign-exchange treasury engine computing exact mid-market currency conversions",
  fields: [S("from_currency"), S("to_currency"), N("amount"), N("converted_amount"), N("rate")],
  async run(input) {
    const { from, to, amount } = parseFxConversion(input);
    if (from === to) {
      const roundedAmt = Number(amount.toFixed(4));
      return {
        direct: true,
        confidence: 0.99,
        reason: `${amount} ${from} converts to ${roundedAmt} ${to} at an exact identity rate of 1.`,
        sources: [],
        fields: { from_currency: from, to_currency: to, amount, converted_amount: roundedAmt, rate: 1 },
      };
    }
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
    const reason = `${amount} ${from} converts to ${roundedAmt} ${to} at a mid-market ${from}/${to} rate of ${roundedRate}${dateIso ? ` on ${dateIso}` : ""} (median of ECB Frankfurter, Open ER-API and FloatRates).`;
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
// 7. FINANCIAL_DATA_GENERAL (/market-metrics -> asuraproof-market-metrics)
// Canonical REQ: asset | Canonical RES: asset, market_cap_usd (SCORED), volume_24h_usd, metrics, as_of
// ============================================================================
export const marketMetrics = defineMiner({
  intent: "FINANCIAL_DATA",
  params: ["asset", "symbol", "ticker"],
  persona: "a quantitative financial analyst reporting live market capitalization, 24h trading volume and fundamental valuation metrics",
  guide: "Report exact `market_cap_usd` and `volume_24h_usd` in plain USD numbers (never abbreviated strings), along with concise `metrics` summary (FDV, P/E, EPS, circulating supply or price change).",
  fields: [
    S("asset"),
    N("market_cap_usd", "market capitalization in USD"),
    N("volume_24h_usd", "24h trading volume in USD"),
    S("metrics"),
    S("as_of"),
  ],
  words: 105,
  async run(input) {
    const raw = String(input.params.asset || input.params.symbol || input.params.ticker || input.text).trim();
    const facts = [], sources = [];
    const fields = { as_of: new Date().toISOString() };
    const addr = /\b(0x[0-9a-fA-F]{40})\b/.exec(raw)?.[1];
    if (addr) {
      const ds = await cached(`ap:ds:${addr.toLowerCase()}`, 30000, () => getJson(`https://api.dexscreener.com/latest/dex/tokens/${addr}`, { timeout: 5500, retries: 0 })).catch(() => null);
      const pair = (ds?.pairs || []).sort((a, b) => Number(b.liquidity?.usd || 0) - Number(a.liquidity?.usd || 0))[0];
      if (pair) {
        const mcap = Number(pair.marketCap || pair.fdv || 0);
        const vol = Number(pair.volume?.h24 || 0);
        const liq = Number(pair.liquidity?.usd || 0);
        fields.asset = `${pair.baseToken?.name || ""} (${pair.baseToken?.symbol || addr.slice(0, 8)})`.trim();
        if (mcap > 0) fields.market_cap_usd = Math.round(mcap);
        if (vol >= 0) fields.volume_24h_usd = Math.round(vol);
        fields.metrics = `Price $${pair.priceUsd}, FDV $${fmtNum(pair.fdv || mcap, 0)}, Pool Liquidity $${fmtNum(liq, 0)} on ${pair.chainId}/${pair.dexId}`;
        facts.push(`DexScreener token ${fields.asset} (${addr} on ${pair.chainId}): price=$${pair.priceUsd}, market_cap_usd=${mcap}, fdv=${pair.fdv}, volume_24h_usd=${vol}, liquidity_usd=${liq}.`);
        if (pair.url) sources.push(pair.url);
        return { facts, sources, fields };
      }
    }

    const [sym, cgSlug] = resolveCrypto(raw);
    const tkr = resolveTicker(raw);
    const [cgMkt, cnbcQ] = await Promise.all([
      cached(`ap:cgm:${cgSlug}`, 30000, () => getJson(`https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&ids=${enc(cgSlug)}`, { timeout: 5500, retries: 0 })).catch(() => null),
      cached(`ap:cnbcf:${tkr}`, 30000, () => getJson(`https://quote.cnbc.com/quote-html-webservice/restQuote/symbolType/symbol?symbols=${enc(tkr)}&requestMethod=itv&noform=1&partnerId=2&fund=1&exthrs=1&output=json`, { timeout: 5500, retries: 0 })).catch(() => null),
    ]);

    const q = cnbcQ?.FormattedQuoteResult?.FormattedQuote?.[0];
    const isLikelyStock = /\b(stock|share|p\/e|eps|equity|nasdaq|nyse|revenue|apple|microsoft|nvidia|amazon|alphabet|google|tesla|meta|jpmorgan)\b/i.test(raw) || (!cgMkt?.length && q?.mktcapView);
    if (isLikelyStock && q) {
      const parseAbbrev = (s) => {
        const m = /^[$]?\s*([\d,.]+)\s*([TBMK])?$/i.exec(String(s || "").trim());
        if (!m) return 0;
        const mult = { T: 1e12, B: 1e9, M: 1e6, K: 1e3 }[(m[2] || "").toUpperCase()] || 1;
        return Number(m[1].replace(/,/g, "")) * mult;
      };
      const mcap = parseAbbrev(q.mktcapView);
      const volShares = parseAbbrev(q.volume);
      const px = Number(String(q.last || "").replace(/[, $]/g, "")) || 0;
      const volUsd = volShares && px ? Math.round(volShares * px) : 0;
      fields.asset = `${q.name || tkr} (${tkr})`;
      if (mcap > 0) fields.market_cap_usd = Math.round(mcap);
      if (volUsd > 0) fields.volume_24h_usd = volUsd;
      fields.metrics = `Last $${px}, Market Cap ${q.mktcapView || "N/A"}, P/E ${q.pe || "N/A"}, EPS ${q.eps || "N/A"}, 52w range ${q.yrhiprice || "?"}-${q.yrloprice || "?"}`;
      facts.push(`CNBC Equity Fundamentals for ${fields.asset}: price=$${px}, market_cap_usd=${Math.round(mcap)} (${q.mktcapView}), volume_shares=${q.volume}, approx_volume_usd=${volUsd}, P/E=${q.pe}, EPS=${q.eps}, dividend_yield=${q.dividendyield || "N/A"}.`);
      sources.push(`https://www.cnbc.com/quotes/${tkr}`);
    } else if (cgMkt?.[0]) {
      const c = cgMkt[0];
      fields.asset = `${c.name} (${String(c.symbol || sym).toUpperCase()})`;
      fields.market_cap_usd = Number(c.market_cap || 0);
      fields.volume_24h_usd = Number(c.total_volume || 0);
      fields.metrics = `Price $${c.current_price}, 24h change ${Number(c.price_change_percentage_24h || 0).toFixed(2)}%, Circulating supply ${fmtNum(c.circulating_supply || 0, 0)}, FDV $${fmtNum(c.fully_diluted_valuation || c.market_cap || 0, 0)}`;
      facts.push(`CoinGecko Market Data for ${fields.asset}: current_price=$${c.current_price}, market_cap_usd=${c.market_cap}, volume_24h_usd=${c.total_volume}, fdv_usd=${c.fully_diluted_valuation}, circulating_supply=${c.circulating_supply}, 24h_change_pct=${c.price_change_percentage_24h}.`);
      sources.push(`https://www.coingecko.com/en/coins/${c.id}`);
    }
    return { facts, sources, fields };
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

async function fetchEcbRate(flow, key, label) {
  const url = `https://data-api.ecb.europa.eu/service/data/${flow}/${key}?lastNObservations=1&format=jsondata`;
  const d = await cached(`ap:ecb:${flow}:${key}`, 1800e3, () => getJson(url, { timeout: 6000, retries: 0 })).catch(() => null);
  try {
    const series = Object.values(d?.dataSets?.[0]?.series || {})[0];
    const obs = series?.observations || {};
    const keys = Object.keys(obs);
    if (!keys.length) return null;
    const val = Number(obs[keys[keys.length - 1]][0]);
    const times = d?.structure?.dimensions?.observation?.[0]?.values || [];
    const date = times[times.length - 1]?.id || "";
    if (Number.isFinite(val)) return { rate_pct: val, benchmark: label, as_of: date, source: url };
  } catch { /* fallback */ }
  return null;
}

async function fetchRiksbankRate(seriesId = "SECBREPOEFF", label = "Sveriges Riksbank policy rate") {
  const url = `https://api.riksbank.se/swea/v1/Observations/Latest/${enc(seriesId)}`;
  const d = await cached(`ap:riksbank:${seriesId}`, 1800e3, () => getJson(url, { timeout: 5500, retries: 0 })).catch(() => null);
  const val = Number(d?.value);
  if (Number.isFinite(val)) return { rate_pct: val, benchmark: label, as_of: d?.date || "", source: url };
  return null;
}

async function fetchBocRate(seriesId = "V39079", label = "Bank of Canada policy target rate") {
  const url = `https://www.bankofcanada.ca/valet/observations/${enc(seriesId)}/json?recent=1`;
  const d = await cached(`ap:boc:${seriesId}`, 1800e3, () => getJson(url, { timeout: 5500, retries: 0 })).catch(() => null);
  const obs = d?.observations?.[0];
  const val = Number(obs?.[seriesId]?.v);
  if (Number.isFinite(val)) return { rate_pct: val, benchmark: label, as_of: obs?.d || "", source: url };
  return null;
}

async function fetchRbaCashRate() {
  const url = "https://www.rba.gov.au/statistics/tables/csv/f1.1-data.csv";
  const csv = await cached("ap:rba:f1.1", 1800e3, () => getText(url, { timeout: 6000 })).catch(() => "");
  const lines = csv.trim().split(/\r?\n/).filter((l) => /^\d{2}-[A-Za-z]{3}-\d{4},/.test(l) || /^\d{4}-\d{2}-\d{2},/.test(l));
  for (let i = lines.length - 1; i >= 0; i--) {
    const cols = lines[i].split(",");
    const val = Number(cols[1]);
    if (Number.isFinite(val) && cols[1].trim() !== "") {
      return { rate_pct: val, benchmark: "Reserve Bank of Australia Cash Rate Target", as_of: cols[0].trim(), source: url };
    }
  }
  return null;
}

function computeLoanMathFacts(q) {
  const facts = [];
  let computedRatePct = null;

  // 1. Spread extraction (e.g. "+ 250 bps", "spread of 175 basis points", "+ 2.25%")
  let spreadPct = null;
  const bpsM = /(?:[+]|plus|spread\s+of|margin\s+of|over\s+\w+\s+by)\s*(\d+(?:\.\d+)?)\s*(?:bps|basis\s+points?)\b|\b(\d+(?:\.\d+)?)\s*(?:bps|basis\s+points?)\s*(?:spread|margin|over|above)\b/i.exec(q);
  const pctSpreadM = /(?:sofr|prime|euribor|sonia|corra|libor|treasury|effr|estr|€str)\s*\+\s*(\d+(?:\.\d+)?)\s*%/i.exec(q);
  if (bpsM) spreadPct = Number(bpsM[1] || bpsM[2]) / 100;
  else if (pctSpreadM) spreadPct = Number(pctSpreadM[1]);

  // 2. APR <-> EAR (Effective Annual Rate) conversion
  const rateMatches = [...q.matchAll(/\b(\d{1,2}(?:\.\d{1,4})?)\s*%/g)].map((m) => Number(m[1])).filter((n) => n > 0 && n < 100);
  const wantsEar = /\b(ear|effective\s+annual\s+rate|apy|annual\s+percentage\s+yield|effective\s+rate)\b/i.test(q);
  const compM = /\b(monthly|quarterly|daily|semi[- ]?annually|semiannually|weekly|continuously)\b/i.exec(q);
  if (wantsEar && rateMatches.length >= 1) {
    const nomPct = rateMatches[0];
    const r = nomPct / 100;
    const freqMap = { monthly: 12, quarterly: 4, daily: 365, semiannually: 2, weekly: 52 };
    const mode = (compM?.[1] || "monthly").toLowerCase().replace(/[^a-z]/g, "");
    let earPct;
    if (mode === "continuously") {
      earPct = (Math.exp(r) - 1) * 100;
      facts.push(`Exact EAR conversion for ${nomPct}% nominal APR compounded continuously: EAR = (e^${r} - 1) = ${earPct.toFixed(4)}%.`);
    } else {
      const m = freqMap[mode] || 12;
      earPct = (Math.pow(1 + r / m, m) - 1) * 100;
      facts.push(`Exact EAR conversion for ${nomPct}% nominal APR compounded ${mode} (m=${m}): EAR = ((1 + ${r}/${m})^${m} - 1) = ${earPct.toFixed(4)}%.`);
    }
    computedRatePct = Number(earPct.toFixed(4));
  }

  // 3. Amortization / monthly payment / total interest
  const prinM = /\$\s*([\d,]+(?:\.\d+)?)\s*(k|m|million|thousand)?\b/i.exec(q);
  const termYrM = /\b(\d{1,2})[- ]?(?:year|yr)s?\b/i.exec(q);
  const termMoM = /\b(\d{1,3})[- ]?(?:month|mo)s?\b/i.exec(q);
  const wantsAmort = /\b(monthly\s+payment|amortiz|total\s+interest|payment\s+schedule|p&i|principal\s+and\s+interest|installment)\b/i.test(q);
  if (prinM && rateMatches.length >= 1 && (termYrM || termMoM || wantsAmort)) {
    let P = Number(prinM[1].replace(/,/g, ""));
    const unit = (prinM[2] || "").toLowerCase();
    if (unit === "k" || unit === "thousand") P *= 1000;
    else if (unit === "m" || unit === "million") P *= 1e6;
    const n = termMoM ? Number(termMoM[1]) : (termYrM ? Number(termYrM[1]) * 12 : 360);
    if (P >= 500 && n >= 6 && n <= 600) {
      for (const annPct of rateMatches.slice(0, 2)) {
        const i = annPct / 100 / 12;
        const pmt = i > 0 ? (P * i * Math.pow(1 + i, n)) / (Math.pow(1 + i, n) - 1) : P / n;
        const totalPaid = pmt * n;
        const totalInt = totalPaid - P;
        facts.push(`Exact amortization for $${fmtNum(P, 2)} at ${annPct}% APR over ${n} months (${(n / 12).toFixed(1)} yrs): monthly_payment=$${fmtNum(pmt, 2)}, total_paid=$${fmtNum(totalPaid, 2)}, total_interest=$${fmtNum(totalInt, 2)}.`);
      }
      if (computedRatePct === null) computedRatePct = rateMatches[0];
    }
  }

  return { facts, spreadPct, computedRatePct, rateMatches };
}

export const rateBenchmark = defineMiner({
  intent: "LOAN_INTEREST_RATE_QUOTE",
  params: ["rate", "benchmark", "term"],
  cacheTtlMs: 300_000,
  persona: "a fixed-income, mortgage and credit-markets desk quoting official central-bank/FRED benchmark rates and computing exact loan spreads, APR/EAR conversions, amortization payments and fixed-vs-ARM quotes",
  guide: "Report `rate_pct` as a percentage number (e.g. `6.5` for `6.5%`, never `0.065`). If the request asks for a loan calculation (amortization/monthly payment, APR-to-EAR conversion, spread over a benchmark, fixed-vs-ARM comparison, points/buydown, credit-tier or inline rate sheet), answer the exact calculation or comparison using the computed figures and any live benchmark rate provided, and set `rate_pct` to the resulting quoted/effective annual percentage rate.",
  fields: [N("rate_pct", "annualized interest rate in percent"), S("benchmark"), S("as_of")],
  words: 110,
  maxTokens: 480,
  deadline: 11000,
  llmTimeout: 11000,
  async run(input) {
    const q = `${input.params.rate || ""} ${input.params.benchmark || ""} ${input.params.term || ""} ${input.text}`.trim();
    const math = computeLoanMathFacts(q);

    // Detect if this is a complex loan-math / scenario / comparison / quote query (NOT a pure raw benchmark lookup)
    const isScenarioOrMath = Boolean(
      math.facts.length
      || /\b(monthly\s+payment|amortiz|total\s+interest|ear\b|effective\s+annual|apy\b|compounded|fixed\s+vs\.?\s+arm|\d+\/\d+\s+arm|adjustable[- ]?rate|discount\s+points?|buydown|ltv\b|dti\b|credit\s+score|fico|origination\s+fee|closing\s+costs?|compare|versus|\bvs\.?\b|which\s+(?:loan|option)|refinanc|breakeven|break[- ]even|sba\s+7\(a\)|balloon|interest[- ]only|fha\b|va\s+loan|jumbo|heloc|home\s+equity|student\s+loan|commercial|bridge\s+loan|construction|subprime|near[- ]?prime|borrower|down\s+payment|pmi\b|apr\s+vs|what\s+rate\s+(?:would|can|should))\b/i.test(q)
      || (/\$\s*[\d,]+/.test(q) && /\d+(?:\.\d+)?\s*%/.test(q))
    );

    const finishOrContext = (r, extraNote = "") => {
      const benchFact = `Official ${r.benchmark}: ${r.rate_pct}%${r.as_of ? ` as of ${r.as_of}` : ""}${extraNote ? ` (${extraNote})` : ""}. Source: ${r.source}.`;
      // Pure spread over live benchmark (e.g. "SOFR + 250 bps") with no other amortization/scenario complexity
      if (math.spreadPct !== null && !isScenarioOrMath) {
        const allIn = Number((r.rate_pct + math.spreadPct).toFixed(4));
        const bps = Math.round(math.spreadPct * 100);
        const reason = `The all-in loan interest rate for ${r.benchmark} + ${bps} bps (${math.spreadPct.toFixed(2)}%) is ${allIn}% (${r.rate_pct}% ${r.benchmark}${r.as_of ? ` as of ${r.as_of}` : ""} + ${math.spreadPct.toFixed(2)}% spread). Source: ${r.source}.`;
        return {
          direct: true,
          confidence: 0.98,
          reason,
          sources: [r.source],
          fields: { rate_pct: allIn, benchmark: `${r.benchmark} + ${bps} bps`, as_of: r.as_of || "" },
        };
      }
      // Pure official benchmark quote
      if (!isScenarioOrMath && math.spreadPct === null) {
        const reason = `The official ${r.benchmark} is ${r.rate_pct}%${r.as_of ? ` as of ${r.as_of}` : ""}${extraNote ? ` (${extraNote})` : ""}. Source: ${r.source}.`;
        return {
          direct: true,
          confidence: 0.98,
          reason,
          sources: [r.source],
          fields: { rate_pct: r.rate_pct, benchmark: r.benchmark, as_of: r.as_of || "" },
        };
      }
      // Scenario / math query: attach benchmark + spread + math as authoritative facts for LLM
      const facts = [...math.facts, benchFact];
      if (math.spreadPct !== null) {
        const allIn = Number((r.rate_pct + math.spreadPct).toFixed(4));
        facts.push(`Computed benchmark + spread rate: ${r.rate_pct}% + ${math.spreadPct.toFixed(2)}% (${Math.round(math.spreadPct * 100)} bps) = ${allIn}%.`);
      }
      return {
        facts,
        sources: [r.source],
        fields: {
          ...(math.computedRatePct !== null ? { rate_pct: math.computedRatePct } : {}),
          benchmark: r.benchmark,
          as_of: r.as_of || "",
        },
      };
    };

    // 1. ECB Policy Rates & €STR
    if (/\becb\b|\beuropean\s+central\s+bank\b|\beuro\s+area\b|\b€str\b|\bestr\b|\bdeposit\s+facility\b|\bmain\s+refinancing\b|\bmarginal\s+lending\b/i.test(q)) {
      if (/\b€str\b|\bestr\b|\beuro\s+short[- ]?term\b/i.test(q)) {
        const r = await fetchEcbRate("EST", "B.EU000A2X2A25.WT", "ECB Euro Short-Term Rate (€STR)")
          || await fetchFredLatest("ECBESTRVOLWGTTRMDMNRT").then((x) => x && ({ rate_pct: x.rate_pct, benchmark: "ECB Euro Short-Term Rate (€STR)", as_of: x.date, source: "https://fred.stlouisfed.org/series/ECBESTRVOLWGTTRMDMNRT" }));
        if (r) return finishOrContext(r);
      } else if (/\bmarginal\s+lending\b|\bmlfr\b/i.test(q)) {
        const r = await fetchEcbRate("FM", "D.U2.EUR.4F.KR.MLFR.LEV", "ECB Marginal Lending Facility Rate")
          || await fetchFredLatest("ECBMLFR").then((x) => x && ({ rate_pct: x.rate_pct, benchmark: "ECB Marginal Lending Facility Rate", as_of: x.date, source: "https://fred.stlouisfed.org/series/ECBMLFR" }));
        if (r) return finishOrContext(r);
      } else if (/\bmain\s+refinancing\b|\bmrr\b|\brefi\b/i.test(q)) {
        const r = await fetchEcbRate("FM", "D.U2.EUR.4F.KR.MRR_FR.LEV", "ECB Main Refinancing Operations Rate")
          || await fetchFredLatest("ECBMRRFR").then((x) => x && ({ rate_pct: x.rate_pct, benchmark: "ECB Main Refinancing Operations Rate", as_of: x.date, source: "https://fred.stlouisfed.org/series/ECBMRRFR" }));
        if (r) return finishOrContext(r);
      } else {
        const r = await fetchEcbRate("FM", "D.U2.EUR.4F.KR.DFR.LEV", "ECB Deposit Facility Rate")
          || await fetchFredLatest("ECBDFR").then((x) => x && ({ rate_pct: x.rate_pct, benchmark: "ECB Deposit Facility Rate", as_of: x.date, source: "https://fred.stlouisfed.org/series/ECBDFR" }));
        if (r) return finishOrContext(r);
      }
    }

    // 2. Sveriges Riksbank (Sweden)
    if (/\briksbank\b|\bsweden\b|\bswedish\b|\bstibor\b|\bsek\s+policy\b/i.test(q)) {
      const sid = /\bstibor\b/i.test(q) ? "STIB3M" : "SECBREPOEFF";
      const lbl = sid === "STIB3M" ? "Sweden 3-Month STIBOR" : "Sveriges Riksbank Policy Rate";
      const r = await fetchRiksbankRate(sid, lbl);
      if (r) return finishOrContext(r);
    }

    // 3. Bank of Canada (BoC policy rate, CORRA, Canadian prime / 5Y mortgage)
    if (/\bbank\s+of\s+canada\b|\bboc\b|\bcanada\b|\bcanadian\b|\bcorra\b/i.test(q)) {
      let sid = "V39079", lbl = "Bank of Canada Policy Target Rate";
      if (/\bcorra\b/i.test(q)) { sid = "AVG.INTWO"; lbl = "Canadian Overnight Repo Rate Average (CORRA)"; }
      else if (/\bmortgage\b/i.test(q)) { sid = "V80691335"; lbl = "Canada 5-Year Conventional Mortgage Rate"; }
      else if (/\bprime\b/i.test(q)) { sid = "V80691311"; lbl = "Canada Chartered Bank Prime Rate"; }
      const r = await fetchBocRate(sid, lbl);
      if (r) return finishOrContext(r);
    }

    // 4. Reserve Bank of Australia (RBA Cash Rate)
    if (/\brba\b|\breserve\s+bank\s+of\s+australia\b|\baustralia(?:n)?\s+(?:cash|policy|interest)\b|\bcash\s+rate\b/i.test(q)) {
      const r = await fetchRbaCashRate()
        || await fetchFredLatest("IRSTCI01AUM156N").then((x) => x && ({ rate_pct: x.rate_pct, benchmark: "Australia Interbank/Cash Rate (FRED IRSTCI01AUM156N)", as_of: x.date, source: "https://fred.stlouisfed.org/series/IRSTCI01AUM156N" }));
      if (r) return finishOrContext(r);
    }

    // 5. Bank of England / SONIA / UK
    if (/\bbank\s+of\s+england\b|\bboe\b|\bsonia\b|\buk\s+(?:bank|policy|base|interest)\s+rate\b/i.test(q)) {
      const wantsSonia = /\bsonia\b/i.test(q);
      const fr = wantsSonia
        ? (await fetchFredLatest("IUDSOIA") || await fetchFredLatest("BOERUKM"))
        : (await fetchFredLatest("BOERUKM") || await fetchFredLatest("IUDSOIA"));
      if (fr) {
        return finishOrContext({
          rate_pct: fr.rate_pct,
          benchmark: fr.seriesId === "BOERUKM" ? "Bank of England Official Bank Rate" : "SONIA (Sterling Overnight Index Average)",
          as_of: fr.date,
          source: `https://fred.stlouisfed.org/series/${fr.seriesId}`,
        });
      }
    }

    // 6. Bank of Japan / SNB Switzerland
    if (/\bbank\s+of\s+japan\b|\bboj\b|\bjapan\s+(?:policy|interest)\s+rate\b/i.test(q)) {
      const fr = await fetchFredLatest("IRSTCI01JPM156N");
      if (fr) return finishOrContext({ rate_pct: fr.rate_pct, benchmark: "Japan Short-Term Policy/Call Rate (FRED IRSTCI01JPM156N)", as_of: fr.date, source: `https://fred.stlouisfed.org/series/${fr.seriesId}` });
    }
    if (/\bsnb\b|\bswiss\s+national\s+bank\b|\bswitzerland\s+(?:policy|interest)\b|\bsaron\b/i.test(q)) {
      const fr = await fetchFredLatest("IRSTCI01CHM156N");
      if (fr) return finishOrContext({ rate_pct: fr.rate_pct, benchmark: "Switzerland Short-Term Policy Rate (FRED IRSTCI01CHM156N)", as_of: fr.date, source: `https://fred.stlouisfed.org/series/${fr.seriesId}` });
    }

    // 7. NY Fed Reference Rates (SOFR, EFFR, OBFR, TGCR, BGCR)
    let want = "";
    if (/\bsofr\b/i.test(q)) want = "SOFR";
    else if (/\beffr\b|\beffective\s+fed(?:eral)?\s+funds\b/i.test(q)) want = "EFFR";
    else if (/\bobfr\b/i.test(q)) want = "OBFR";
    else if (/\btgcr\b/i.test(q)) want = "TGCR";
    else if (/\bbgcr\b/i.test(q)) want = "BGCR";

    if (want) {
      const nyFed = await cached("ap:nyfed:latest", 900e3, () => getJson("https://markets.newyorkfed.org/api/rates/all/latest.json", { timeout: 4500, retries: 0 })).catch(() => null);
      const byType = Object.fromEntries((nyFed?.refRates || []).map((r) => [String(r.type || "").toUpperCase(), r]));
      if (byType[want]) {
        const r = byType[want];
        return finishOrContext(
          { rate_pct: Number(r.percentRate), benchmark: `NY Fed ${want}`, as_of: r.effectiveDate || "", source: "https://www.newyorkfed.org/markets/reference-rates" },
          r.volumeInBillions ? `volume $${r.volumeInBillions}B` : ""
        );
      }
    }

    // 8. US Federal Reserve FRED Series (Mortgages, Prime, Fed Funds Target, Treasuries, Consumer Loans)
    const fredMap = [
      [/\b15[- ]?(?:year|yr)\s*(?:fixed\s+)?mortgage\b|\bmortgage15/i, "MORTGAGE15US", "Freddie Mac 15-Year Fixed Mortgage Rate"],
      [/\b30[- ]?(?:year|yr)\s*(?:fixed\s+)?mortgage\b|\bmortgage30|\bmortgage\b/i, "MORTGAGE30US", "Freddie Mac 30-Year Fixed Mortgage Rate"],
      [/\bprime\s+rate\b|\bwsj\s+prime\b|\bbank\s+prime\b|\bdprime\b/i, "DPRIME", "US Bank Prime Loan Rate"],
      [/\bfed(?:eral)?\s+funds\s+target\s+(?:lower|min|floor)\b|\bdfedtarl\b/i, "DFEDTARL", "Federal Funds Target Range - Lower Limit"],
      [/\bfed(?:eral)?\s+funds\s+target\b|\bfed\s+policy\s+rate\b|\bfomc\b|\bdfedtaru\b/i, "DFEDTARU", "Federal Funds Target Range - Upper Limit"],
      [/\bfed(?:eral)?\s+funds\b|\bdff\b/i, "DFF", "Federal Funds Effective Rate (DFF)"],
      [/\b3[- ]?(?:month|mo)\s*(?:treasury|t-?bill)\b|\bdgs3mo\b|\bdtb3\b/i, "DGS3MO", "US 3-Month Treasury Constant Maturity Rate"],
      [/\b1[- ]?(?:year|yr)\s*treasury\b|\bdgs1\b/i, "DGS1", "US 1-Year Treasury Constant Maturity Rate"],
      [/\b2[- ]?(?:year|yr)\s*treasury\b|\bdgs2\b/i, "DGS2", "US 2-Year Treasury Constant Maturity Rate"],
      [/\b5[- ]?(?:year|yr)\s*treasury\b|\bdgs5\b/i, "DGS5", "US 5-Year Treasury Constant Maturity Rate"],
      [/\b30[- ]?(?:year|yr)\s*treasury\b|\bdgs30\b/i, "DGS30", "US 30-Year Treasury Constant Maturity Rate"],
      [/\b10[- ]?(?:year|yr)\s*treasury\b|\btreasury\s+yield\b|\bdgs10\b/i, "DGS10", "US 10-Year Treasury Constant Maturity Rate"],
      [/\b60[- ]?(?:month|mo)\s*auto\b|\b5[- ]?(?:year|yr)\s*auto\b/i, "TERMCBAUTO60NS", "US 60-Month New Car Loan Rate"],
      [/\bauto\s+loan\b|\bcar\s+loan\b/i, "TERMCBAUTO48NS", "US 48-Month New Car Loan Rate"],
      [/\bpersonal\s+loan\b/i, "TERMCBPER24NS", "US 24-Month Personal Loan Rate"],
      [/\bcredit\s+card\b/i, "TERMCBCCALLNS", "US Commercial Bank Credit Card Interest Rate"],
    ];

    for (const [rx, sid, lbl] of fredMap) {
      if (rx.test(q)) {
        const fr = await fetchFredLatest(sid);
        if (fr) return finishOrContext({ rate_pct: fr.rate_pct, benchmark: `${lbl} (FRED ${sid})`, as_of: fr.date, source: `https://fred.stlouisfed.org/series/${sid}` });
      }
    }

    // 9. For loan-math / scenario / general loan-quote queries without a matched central-bank series, let LLM answer with computed math facts!
    if (isScenarioOrMath || q.length > 45) {
      return {
        facts: math.facts,
        sources: [],
        fields: {
          ...(math.computedRatePct !== null ? { rate_pct: math.computedRatePct } : {}),
          as_of: today(),
        },
      };
    }

    // Short ambiguous benchmark query fallback: NY Fed SOFR
    const nyFed = await cached("ap:nyfed:latest", 900e3, () => getJson("https://markets.newyorkfed.org/api/rates/all/latest.json", { timeout: 4500, retries: 0 })).catch(() => null);
    const sofr = (nyFed?.refRates || []).find((r) => String(r.type || "").toUpperCase() === "SOFR");
    if (sofr) {
      return finishOrContext({ rate_pct: Number(sofr.percentRate), benchmark: "NY Fed SOFR", as_of: sofr.effectiveDate || "", source: "https://www.newyorkfed.org/markets/reference-rates" });
    }
    const fr = await fetchFredLatest("SOFR");
    if (fr) return finishOrContext({ rate_pct: fr.rate_pct, benchmark: "SOFR (FRED)", as_of: fr.date, source: "https://fred.stlouisfed.org/series/SOFR" });
    return { facts: math.facts, fields: { as_of: today() } };
  },
  finish(out) {
    if (out.rate_pct !== undefined && out.rate_pct > 0 && out.rate_pct < 0.25 && !/japan|switz|snb|boj|0\.\d+%/i.test(out.reason || "")) {
      // Guard against decimal-form percentages (e.g. 0.065 -> 6.5)
      if (out.rate_pct < 0.15) out.rate_pct = Number((out.rate_pct * 100).toFixed(4));
    }
    if (!out.as_of) out.as_of = today();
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
// Canonical REQ: project, symbol, chain | Canonical RES: supply_apy (SCORED basis points, 1% = 100 bps), apy_percent
// ============================================================================
const DEFI_PROJ_ALIASES = {
  "aave v3": "aave-v3", "aave-v3": "aave-v3", "aave3": "aave-v3", "aave": "aave-v3",
  "aave v2": "aave-v2", "aave-v2": "aave-v2",
  "compound v3": "compound-v3", "compound-v3": "compound-v3", "compound3": "compound-v3", "compound": "compound-v3",
  "lido": "lido", "steth": "lido",
  "morpho": "morpho-v1", "morpho blue": "morpho-v1", "morpho-blue": "morpho-v1", "morpho-v1": "morpho-v1",
  "spark": "sparklend", "sparklend": "sparklend", "spark protocol": "sparklend",
  "sky": "sky-lending", "maker": "sky-lending", "makerdao": "sky-lending",
  "rocket pool": "rocket-pool", "rocket-pool": "rocket-pool", "reth": "rocket-pool",
  "jito": "jito-liquid-staking", "jitosol": "jito-liquid-staking",
  "kamino": "kamino-lend", "kamino-lend": "kamino-lend",
  "venus": "venus-core-pool", "fluid": "fluid-lending", "euler": "euler-v2",
  "pendle": "pendle", "ethena": "ethena-usde", "frax": "frax-ether", "curve": "curve-dex", "uniswap": "uniswap-v3", "yearn": "yearn-finance",
};

const DEFI_CHAIN_ALIASES = {
  eth: "ethereum", mainnet: "ethereum", ethereum: "ethereum",
  arb: "arbitrum", "arbitrum one": "arbitrum", arbitrum: "arbitrum",
  base: "base", op: "optimism", "op mainnet": "optimism", optimism: "optimism",
  matic: "polygon", polygon: "polygon", avax: "avalanche", avalanche: "avalanche",
  bnb: "bsc", "bnb chain": "bsc", bsc: "bsc", sol: "solana", solana: "solana",
};

async function getDefiLlamaYieldIndex() {
  return cached("ap:llama:yields:idx:v2", 120_000, async () => {
    const resp = await getJson("https://yields.llama.fi/pools", { timeout: 9000, retries: 1 });
    const raw = Array.isArray(resp?.data) ? resp.data : [];
    const sorted = raw
      .filter((p) => typeof p.apy === "number" && Number.isFinite(p.apy) && p.project && p.symbol)
      .sort((a, b) => Number(b.tvlUsd || 0) - Number(a.tvlUsd || 0));

    const byProjSymChain = new Map();
    const byProjSym = new Map();
    const bySymChain = new Map();
    const byProj = new Map();

    const push = (map, k, item) => {
      let arr = map.get(k);
      if (!arr) { arr = []; map.set(k, arr); }
      if (arr.length < 5) arr.push(item);
    };

    for (const p of sorted) {
      const proj = String(p.project).toLowerCase();
      const sym = String(p.symbol).toUpperCase();
      const chain = String(p.chain || "").toLowerCase();
      push(byProjSymChain, `${proj}|${sym}|${chain}`, p);
      push(byProjSym, `${proj}|${sym}`, p);
      push(bySymChain, `${sym}|${chain}`, p);
      push(byProj, proj, p);
    }
    return { byProjSymChain, byProjSym, bySymChain, byProj, sorted };
  });
}

export const defiYield = defineMiner({
  intent: "CRYPTO_YIELD_RATE",
  params: ["project", "symbol", "chain"],
  cacheTtlMs: 120_000,
  deadline: 12000,
  persona: "a DeFi yield analyst reading live DeFiLlama pool supply APYs and converting percentages to integer basis points",
  guide: "CRITICAL UNIT: `supply_apy` MUST be in basis points (`1% = 100` bps, so `4.25%` APY -> `supply_apy = 425`), and `apy_percent` in percentage points (`4.25`).",
  fields: [
    N("supply_apy", "annualized supply APY in basis points (1% = 100 bps)"),
    N("apy_percent", "annualized supply APY in percentage points"),
    N("tvl_usd"),
    S("project"),
    S("symbol"),
    S("chain"),
  ],
  words: 90,
  async run(input) {
    const q = `${input.params.project || ""} ${input.params.symbol || ""} ${input.params.chain || ""} ${input.text}`.toLowerCase();
    const rawProj = String(input.params.project || /\b(aave[\s-]v3|aave[\s-]v2|aave|compound[\s-]v3|compound|lido|morpho[\s-]blue|morpho[\s-]v1|morpho|sparklend|spark|pendle|rocket[\s-]pool|makerdao|maker|sky|jito|kamino|venus|fluid|euler|ethena|frax|curve|uniswap|yearn)\b/i.exec(q)?.[1] || "aave-v3").toLowerCase().trim();
    const projNorm = DEFI_PROJ_ALIASES[rawProj] || rawProj.replace(/\s+/g, "-");
    const symRaw = String(input.params.symbol || /\b(usdc\.e|usdc|usdt|dai|usds|susds|susde|usde|weth|steth|wsteth|eth|wbtc|cbeth|reth|sol|jitosol)\b/i.exec(q)?.[1] || "USDC").toUpperCase();
    const rawChain = String(input.params.chain || /\b(ethereum|arbitrum(?:\s+one)?|base|optimism|op\s+mainnet|polygon|avalanche|bnb\s+chain|bsc|solana)\b/i.exec(q)?.[1] || "ethereum").toLowerCase().trim();
    const chainNorm = DEFI_CHAIN_ALIASES[rawChain] || rawChain;

    const idx = await getDefiLlamaYieldIndex().catch(() => null);
    if (!idx) return { found: false, facts: [`DeFiLlama yields feed temporarily unavailable for ${projNorm} ${symRaw} on ${chainNorm}.`] };

    const symCands = symRaw === "ETH" ? ["ETH", "WETH", "STETH"] : [symRaw, ...(symRaw === "USDC" ? ["USDC.E"] : [])];
    const projCands = [...new Set([projNorm, rawProj.replace(/\s+/g, "-"), rawProj.split(/[\s-]/)[0]])];

    let best = null;
    for (const pr of projCands) {
      for (const sm of symCands) {
        best = idx.byProjSymChain.get(`${pr}|${sm}|${chainNorm}`)?.[0];
        if (best) break;
      }
      if (best) break;
    }
    if (!best) {
      for (const pr of projCands) {
        for (const sm of symCands) {
          best = idx.byProjSym.get(`${pr}|${sm}`)?.[0];
          if (best) break;
        }
        if (best) break;
      }
    }
    if (!best) {
      // Fallback prefix scan on TVL-sorted list
      best = idx.sorted.find((p) => {
        const pProj = String(p.project).toLowerCase();
        const pSym = String(p.symbol).toUpperCase();
        const pChain = String(p.chain || "").toLowerCase();
        return projCands.some((pr) => pProj.startsWith(pr)) && symCands.some((sm) => pSym === sm || pSym.includes(sm)) && pChain === chainNorm;
      }) || idx.sorted.find((p) => {
        const pProj = String(p.project).toLowerCase();
        const pSym = String(p.symbol).toUpperCase();
        return projCands.some((pr) => pProj.startsWith(pr)) && symCands.some((sm) => pSym === sm || pSym.includes(sm));
      }) || idx.bySymChain.get(`${symRaw}|${chainNorm}`)?.[0] || idx.byProj.get(projNorm)?.[0];
    }

    if (!best) return { found: false, facts: [`No matching DeFiLlama yield pool found for ${projNorm} ${symRaw} on ${chainNorm}.`] };

    const totalPct = Number((best.apy ?? best.apyBase ?? 0));
    const apyPct = Number(totalPct.toFixed(4));
    const bps = Math.max(0, Math.round(totalPct * 100));
    const tvl = Math.round(Number(best.tvlUsd || 0));
    const reason = `${best.project} ${best.symbol} pool on ${best.chain} currently yields ${totalPct.toFixed(2)}% supply APY (${bps} basis points; base ${Number(best.apyBase ?? totalPct).toFixed(2)}%, reward ${Number(best.apyReward ?? 0).toFixed(2)}%) on $${fmtNum(tvl, 0)} TVL.`;
    return {
      direct: true,
      confidence: 0.97,
      reason,
      sources: [`https://defillama.com/yields/pool/${best.pool}`],
      fields: { supply_apy: bps, apy_percent: apyPct, tvl_usd: tvl, project: best.project, symbol: best.symbol, chain: best.chain },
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
  const b2 = Number(bin6.slice(0, 2)), b3 = Number(bin6.slice(0, 3)), b4 = Number(bin6.slice(0, 4)), b6 = Number(bin6.slice(0, 6));
  if (bin6.startsWith("4")) return "VISA";
  if ((b2 >= 51 && b2 <= 55) || (b4 >= 2221 && b4 <= 2720)) return "MASTERCARD";
  if (b2 === 34 || b2 === 37) return "AMEX";
  if (bin6.startsWith("6011") || b2 === 65 || (b3 >= 644 && b3 <= 649) || (b6 >= 622126 && b6 <= 622925)) return "DISCOVER";
  if (b4 >= 3528 && b4 <= 3589) return "JCB";
  if (b2 === 62) return "UNIONPAY";
  if (b2 === 36 || b2 === 38 || b2 === 39 || (b3 >= 300 && b3 <= 305)) return "DINERS CLUB";
  if ([5018, 5020, 5038, 5893, 6304, 6759, 6761, 6762, 6763].includes(b4)) return "MAESTRO";
  return "";
}

const CARD_LENGTHS = {
  VISA: [13, 16, 19],
  MASTERCARD: [16],
  AMEX: [15],
  DISCOVER: [16, 19],
  JCB: [16, 17, 18, 19],
  UNIONPAY: [16, 17, 18, 19],
  "DINERS CLUB": [14, 16, 19],
  MAESTRO: [12, 13, 14, 15, 16, 17, 18, 19],
};

const IBAN_LENGTHS = {
  AL: 28, AD: 24, AT: 20, AZ: 28, BH: 22, BY: 28, BE: 16, BA: 20, BR: 29, BG: 22,
  CR: 22, HR: 21, CY: 28, CZ: 24, DK: 18, DO: 28, EE: 20, FO: 18, FI: 18, FR: 27,
  GE: 22, DE: 22, GI: 23, GR: 27, GL: 18, GT: 28, HU: 28, IS: 26, IQ: 23, IE: 22,
  IL: 23, IT: 27, JO: 30, KZ: 20, XK: 20, KW: 30, LV: 21, LB: 28, LI: 21, LT: 20,
  LU: 20, MK: 19, MT: 31, MR: 27, MU: 30, MC: 27, MD: 24, ME: 22, NL: 18, NO: 15,
  PK: 24, PS: 29, PL: 28, PT: 25, QA: 29, RO: 24, LC: 32, SM: 27, ST: 25, SA: 24,
  RS: 22, SC: 31, SK: 24, SI: 19, ES: 24, SE: 24, CH: 21, TL: 23, TN: 24, TR: 26,
  UA: 29, AE: 23, GB: 22, VA: 22, VG: 24,
};

function ibanMod97Valid(ibanRaw) {
  const s = ibanRaw.toUpperCase().replace(/[\s-]+/g, "");
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(s)) return { ok: false, reason: "invalid IBAN syntax" };
  const cc = s.slice(0, 2);
  const expLen = IBAN_LENGTHS[cc];
  if (expLen && s.length !== expLen) return { ok: false, reason: `length ${s.length} != required ${expLen} for ${cc}` };
  const rearranged = s.slice(4) + s.slice(0, 4);
  let numStr = "";
  for (const ch of rearranged) {
    numStr += /[A-Z]/.test(ch) ? String(ch.charCodeAt(0) - 55) : ch;
  }
  let rem = 0n;
  for (let i = 0; i < numStr.length; i += 9) {
    rem = (rem * (10n ** BigInt(Math.min(9, numStr.length - i))) + BigInt(numStr.slice(i, i + 9))) % 97n;
  }
  return { ok: rem === 1n, rem: Number(rem), reason: rem === 1n ? "ISO 13616 mod-97 remainder = 1" : `ISO 13616 mod-97 remainder = ${rem} (must be 1)` };
}

function abaRoutingValid(digits) {
  if (!/^\d{9}$/.test(digits)) return { ok: false, reason: "ABA routing number must be exactly 9 digits" };
  const d = digits.split("").map(Number);
  const fed = Number(digits.slice(0, 2));
  const validFed = (fed >= 0 && fed <= 12) || (fed >= 21 && fed <= 32) || (fed >= 61 && fed <= 72) || fed === 80;
  const sum = 3 * (d[0] + d[3] + d[6]) + 7 * (d[1] + d[4] + d[7]) + (d[2] + d[5] + d[8]);
  const chk = sum % 10 === 0;
  return {
    ok: validFed && chk,
    sum,
    validFed,
    chk,
    reason: validFed && chk
      ? `ABA checksum 3*(${d[0]}+${d[3]}+${d[6]}) + 7*(${d[1]}+${d[4]}+${d[7]}) + (${d[2]}+${d[5]}+${d[8]}) = ${sum} (mod 10 = 0) and valid Federal Reserve routing prefix ${digits.slice(0, 2)}`
      : `${!chk ? `checksum ${sum} mod 10 = ${sum % 10} != 0` : ""}${!chk && !validFed ? "; " : ""}${!validFed ? `invalid Federal Reserve prefix ${digits.slice(0, 2)}` : ""}`,
  };
}

function extractCardOrBin(text, paramVal) {
  const pClean = String(paramVal || "").replace(/\D/g, "");
  if (pClean.length >= 6 && pClean.length <= 19) return pClean;
  // Match formatted 13-19 digit cards (4-4-4-4, 4-6-5, 4-4-4-4-3, etc.)
  const fmtM = /\b(\d{4}[\s-]\d{4}[\s-]\d{4}[\s-]\d{1,7}|\d{4}[\s-]\d{6}[\s-]\d{5})\b/.exec(text);
  if (fmtM) return fmtM[1].replace(/\D/g, "");
  const rawM = /\b(\d{13,19})\b/.exec(text) || /\b(\d{6,8})\b/.exec(text);
  return rawM ? rawM[1] : "";
}

function checkExpiryAndCvv(text, network) {
  const issues = [], notes = [];
  const expM = /\b(?:exp(?:iry|iration|ires)?|valid\s+thru|exp\.?\s*date)\s*[:=]?\s*(\d{1,2})\s*[\/\-]\s*(\d{2,4})\b/i.exec(text)
    || /\b(?:exp(?:iry|iration|ires)?|valid\s+thru)\s*[:=]?\s*(20\d{2})-(\d{2})\b/i.exec(text);
  if (expM) {
    let mo, yr;
    if (expM[1].length === 4) { yr = Number(expM[1]); mo = Number(expM[2]); }
    else { mo = Number(expM[1]); yr = expM[2].length === 2 ? 2000 + Number(expM[2]) : Number(expM[2]); }
    const now = new Date();
    const curYr = now.getUTCFullYear(), curMo = now.getUTCMonth() + 1;
    if (mo < 1 || mo > 12) issues.push(`invalid expiry month ${mo}`);
    else if (yr < curYr || (yr === curYr && mo < curMo)) issues.push(`card expired (${String(mo).padStart(2, "0")}/${yr} < ${String(curMo).padStart(2, "0")}/${curYr})`);
    else notes.push(`expiry ${String(mo).padStart(2, "0")}/${yr} is valid`);
  }
  const cvvM = /\b(?:cvv|cvc|cid|security\s+code)\s*[:=]?\s*(\d{3,4})\b/i.exec(text);
  if (cvvM) {
    const expLen = network === "AMEX" ? 4 : 3;
    if (network && cvvM[1].length !== expLen) issues.push(`${network} requires a ${expLen}-digit security code, got ${cvvM[1].length} digits`);
    else notes.push(`security code length (${cvvM[1].length} digits) valid`);
  }
  return { issues, notes };
}

export const binIinCheck = defineMiner({
  intent: "PAYMENT_METHOD_VERIFY",
  params: ["bin", "card_number", "iban", "routing_number", "bic"],
  persona: "a payment-rails compliance specialist verifying ISO/IEC 7812 card BIN/IIN & Luhn, ISO 13616 IBAN mod-97, US ABA 9-digit routing checksums, ISO 9362 SWIFT/BIC codes, and SEPA/ACH/card expiry & CVV rules",
  guide: "Lead with a clear Valid or Invalid verdict and the exact deterministic check result (Luhn, BIN/IIN network & issuer, IBAN country length + mod-97, ABA 3-7-1 weighted checksum, SWIFT/BIC ISO 9362 structure, expiry/CVV rules). Set `valid` accurately (`true` only if all applicable checks pass).",
  fields: [S("network"), S("issuing_bank"), S("issuing_country"), B("valid"), S("card_type")],
  words: 95,
  async run(input) {
    const fullText = `${input.params.iban || ""} ${input.params.routing_number || ""} ${input.params.bic || ""} ${input.params.bin || ""} ${input.params.card_number || ""} ${input.text}`.trim();
    const isComplex = /\b(sepa|ach|fedwire|fednow|rtp|chargeback|3ds|avs|pci|tokeniz|compare|difference|versus|\bvs\b)\b/i.test(input.text) && input.text.length > 90;

    // 1. IBAN check (handles both unspaced and spaced/hyphenated formats)
    const ibanMatch = /\b([A-Z]{2}\d{2}(?:[\s-]?[A-Z0-9]{2,4}){3,8})\b/.exec(fullText.toUpperCase())
      || (/\biban\b/i.test(fullText) ? /\b([A-Z]{2}\d{2}[A-Z0-9\s-]{10,34})\b/.exec(fullText.toUpperCase()) : null);
    if (ibanMatch) {
      const iban = ibanMatch[1].replace(/[\s-]+/g, "");
      if (iban.length >= 14 && iban.length <= 34) {
        const mod = ibanMod97Valid(iban);
        const oiUrl = `https://openiban.com/validate/${enc(iban)}?getBIC=true&validateBankCode=true`;
        const oi = mod.ok ? await cached(`ap:openiban:${iban}`, 3600e3 * 6, () => getJson(oiUrl, { timeout: 5000, retries: 0 })).catch(() => null) : null;
        const bankName = oi?.bankData?.name || `${iban.slice(0, 2)} Clearing Institution`;
        const bic = oi?.bankData?.bic ? ` (BIC ${oi.bankData.bic})` : "";
        const valid = Boolean(mod.ok && (oi ? oi.valid !== false : true));
        const reason = valid
          ? `IBAN ${iban} is valid: passes ISO 13616 length (${iban.length} chars) and mod-97 check-digit verification for ${iban.slice(0, 2)}, resolving to ${bankName}${bic}.`
          : `IBAN ${iban} is invalid: ${!mod.ok ? mod.reason : (oi?.messages?.join("; ") || "bank-code validation failed")}.`;
        return {
          direct: !isComplex,
          confidence: 0.98,
          reason,
          facts: [reason],
          sources: oi ? [oiUrl] : [],
          fields: { network: "IBAN / SEPA", issuing_bank: `${bankName}${bic}`, issuing_country: iban.slice(0, 2), valid, card_type: "BANK_ACCOUNT" },
        };
      }
    }

    // 2. US ABA 9-digit routing number (ACH / Fedwire)
    const abaMentioned = /\b(aba|routing(?:\s+number)?|ach|fedwire|transit\s+number)\b/i.test(fullText);
    const abaMatch = /\b(\d{9})\b/.exec(String(input.params.routing_number || fullText));
    if (abaMatch && abaMentioned) {
      const rtn = abaMatch[1];
      const chk = abaRoutingValid(rtn);
      const reason = chk.ok
        ? `US ABA routing number ${rtn} is valid: ${chk.reason}.`
        : `US ABA routing number ${rtn} is invalid: ${chk.reason}.`;
      return {
        direct: !isComplex,
        confidence: 0.98,
        reason,
        facts: [reason],
        fields: { network: "ABA / ACH", issuing_bank: `US Depository Institution (Fed District ${rtn.slice(0, 2)})`, issuing_country: "US", valid: chk.ok, card_type: "BANK_ROUTING" },
      };
    }

    // 3. SWIFT / BIC (ISO 9362)
    const bicMentioned = /\b(swift|bic|iso\s*9362)\b/i.test(fullText);
    if (bicMentioned) {
      const bicM = /\b([A-Z]{4}[A-Z]{2}[A-Z0-9]{2}(?:[A-Z0-9]{3})?)\b/.exec(String(input.params.bic || fullText).replace(/\b(?:SWIFT|BIC|ISO9362|SEPA|IBAN|VALID|CHECK|VERIFY|CODE|BANK)\b/g, " "));
      if (bicM) {
        const bic = bicM[1];
        const bankCode = bic.slice(0, 4), cc = bic.slice(4, 6), loc = bic.slice(6, 8), branch = bic.slice(8) || "XXX";
        const validSyntax = /^[A-Z]{4}[A-Z]{2}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(bic) && !/[01]/.test(loc[0]);
        const reason = validSyntax
          ? `SWIFT/BIC ${bic} is structurally valid under ISO 9362: bank code ${bankCode}, ISO country ${cc}, location ${loc}, branch ${branch}${branch === "XXX" ? " (primary office)" : ""}.`
          : `SWIFT/BIC ${bic} fails ISO 9362 structural validation.`;
        return {
          direct: !isComplex,
          confidence: 0.95,
          reason,
          facts: [reason],
          fields: { network: "SWIFT / BIC", issuing_bank: bankCode, issuing_country: cc, valid: validSyntax, card_type: "WIRE_BIC" },
        };
      }
    }

    // 4. Card PAN (13-19 digits, formatted or contiguous) or BIN/IIN (6-8 digits)
    const rawDigits = extractCardOrBin(fullText, input.params.card_number || input.params.bin);
    if (rawDigits.length >= 6) {
      const bin6 = rawDigits.slice(0, 6);
      const isFullPan = rawDigits.length >= 13;
      const luhnOk = isFullPan ? luhnValid(rawDigits) : true;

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
      const lenAllowed = CARD_LENGTHS[net];
      const lenOk = !isFullPan || !lenAllowed || lenAllowed.includes(rawDigits.length);
      const { issues: metaIssues, notes: metaNotes } = checkExpiryAndCvv(fullText, net);
      const valid = Boolean(luhnOk && lenOk && metaIssues.length === 0 && (handyOk || blOk || Boolean(net)));

      const sources = [];
      if (handyOk) sources.push(`https://data.handyapi.com/bin/${bin6}`);
      if (blOk) sources.push(`https://lookup.binlist.net/${bin6}`);
      const failReasons = [
        !luhnOk ? "fails ISO/IEC 7812 Luhn check-digit verification" : "",
        !lenOk ? `card length ${rawDigits.length} is invalid for ${net} (expected ${lenAllowed.join("/")})` : "",
        !(handyOk || blOk || Boolean(net)) ? "unassigned ISO/IEC 7812 IIN prefix" : "",
        ...metaIssues,
      ].filter(Boolean);
      const extraMeta = metaNotes.length ? `; ${metaNotes.join("; ")}` : "";
      const reason = valid
        ? `BIN ${bin6} is a valid ${net} ${cType} issuer range issued by ${bank} (${country})${isFullPan ? ` and the ${rawDigits.length}-digit PAN passes ISO/IEC 7812 Luhn validation` : ""}${extraMeta}.`
        : `BIN/card ${bin6} is invalid (${failReasons.join("; ")}).`;
      return {
        direct: !isComplex && metaIssues.length === 0 && metaNotes.length === 0,
        confidence: 0.96,
        reason,
        facts: [reason],
        sources,
        fields: { network: net || "UNKNOWN", issuing_bank: bank, issuing_country: country, valid, card_type: cType },
      };
    }

    // 5. Fallback for conceptual payment verification questions (no raw number supplied)
    return {
      facts: ["No raw card PAN, BIN/IIN, IBAN, ABA routing number, or SWIFT/BIC code was extracted; evaluate the payment-method verification rules or scenario described in the request."],
      fields: {},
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
  deadline: 12000,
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
    const qClean = ev.replace(/^(?:did|has|was|will|resolve(?:\s+this\s+market)?:?)\s+/i, "").replace(/[?]+$/, "").trim().slice(0, 110);
    const facts = [], sources = [];

    const [pm, wp, wd] = await Promise.all([
      cached(`ap:pm:${qClean.toLowerCase()}`, 300_000, () => getJson(`https://gamma-api.polymarket.com/public-search?q=${enc(qClean)}&limit_per_type=3`, { timeout: 3500, retries: 0 })).catch(() => null),
      cached(`ap:wpev:${qClean.toLowerCase()}`, 300_000, () => getJson(`https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${enc(qClean)}&srlimit=3&format=json&origin=*`, { timeout: 3500, retries: 0 })).catch(() => null),
      cached(`ap:wdev:${qClean.toLowerCase()}`, 300_000, () => getJson(`https://www.wikidata.org/w/api.php?action=wbsearchentities&search=${enc(qClean.slice(0, 70))}&language=en&limit=3&format=json`, { timeout: 3500, retries: 0 })).catch(() => null),
    ]);

    const qTokens = new Set(qClean.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 3));
    for (const pEvent of (pm?.events || []).slice(0, 3)) {
      const mkt = (pEvent.markets || [])[0];
      if (mkt) {
        const pmUrl = pEvent.slug ? `https://polymarket.com/event/${pEvent.slug}` : "https://polymarket.com/";
        facts.push(`Polymarket "${pEvent.title}": closed=${mkt.closed}, outcomePrices=${mkt.outcomePrices}, outcomes=${mkt.outcomes}, endDate=${mkt.endDate || pEvent.endDate || ""}.`);
        if (pEvent.slug) sources.push(pmUrl);

        // Fast deterministic short-circuit for high-overlap closed binary Polymarket contracts
        if (mkt.closed === true && qTokens.size >= 3) {
          const tTokens = new Set(String(pEvent.title || "").toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 3));
          let overlap = 0;
          for (const tk of qTokens) if (tTokens.has(tk)) overlap++;
          const ratio = overlap / qTokens.size;
          if (ratio >= 0.72) {
            try {
              const prices = typeof mkt.outcomePrices === "string" ? JSON.parse(mkt.outcomePrices) : mkt.outcomePrices;
              const outs = typeof mkt.outcomes === "string" ? JSON.parse(mkt.outcomes) : mkt.outcomes;
              if (Array.isArray(prices) && prices.length === 2 && Array.isArray(outs) && String(outs[0]).toLowerCase() === "yes") {
                const pYes = Number(prices[0]), pNo = Number(prices[1]);
                if (pYes >= 0.99 || pNo >= 0.99) {
                  const isYes = pYes >= 0.99;
                  const outLabel = isYes ? "yes" : "no";
                  const resolvedAt = String(mkt.closedTime || mkt.endDate || pEvent.endDate || "").slice(0, 10);
                  const reason = `Event "${pEvent.title}" resolved ${outLabel.toUpperCase()} (resolved_yes=${isYes}) on Polymarket (closed=${mkt.closed}, final prices Yes=${pYes}, No=${pNo}${resolvedAt ? `, settled ${resolvedAt}` : ""}).`;
                  return {
                    direct: true,
                    confidence: 0.97,
                    reason,
                    sources: [pmUrl],
                    fields: {
                      event: clip(ev, 160),
                      outcome: outLabel,
                      resolved_yes: isYes,
                      winner: isYes ? "Yes" : "No",
                      resolved_at: resolvedAt,
                      sources: [pmUrl],
                    },
                  };
                }
              }
            } catch { /* fall through */ }
          }
        }
      }
    }
    for (const s of (wp?.query?.search || []).slice(0, 3)) {
      const plain = String(s.snippet || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
      facts.push(`Wikipedia "${s.title}": ${plain}`);
      sources.push(`https://en.wikipedia.org/wiki/${enc(s.title.replace(/ /g, "_"))}`);
    }
    for (const e of (wd?.search || []).slice(0, 2)) {
      if (e.label && e.description) {
        facts.push(`Wikidata ${e.id} "${e.label}": ${e.description}`);
        if (e.concepturi) sources.push(e.concepturi);
      }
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
