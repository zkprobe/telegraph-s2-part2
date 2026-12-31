import { filing, web, synthesis, vendor, docauth } from "../lib/p2b/filings_web.mjs";
import { port, grid, shelf, sku, parcel, freight, delivery } from "../lib/p2b/logistics_markets.mjs";
import { sla, contract, po, reconcile, warehouse } from "../lib/p2b/enterprise_ops.mjs";
import { patch, telemetry, entities, summarize, codegen } from "../lib/p2b/code_text_telemetry.mjs";
import { deepfake, hotel, imgverify, translate, scaudit } from "../lib/p2b/wave_c.mjs";
import { carrier, delayrisk, extract, macro, cloud, credit, apihealth } from "../lib/p2b/wave_d.mjs";
import { walletbal, cvecvss, dnsdoh, secreview, txlookup, holders, tokensupply, urlscan, onchainmetric, findata, classify, returnpol, washtrade, reserves, tvl, aidetect } from "../lib/p2b/wave_e.mjs";
import { cryptoprice, stockprice, fxcad, liqdepth, vessel, hashprice, eventoutcome, forecast, wxverify, ipgeo, vulntriage, urlsafe, threatioc, malwarehash, sentiment, yieldrate, emailsec, swaproute } from "../lib/p2b/wave_f.mjs";
import { subledgerReconcile } from "../lib/p2b/subledger_reconcile.mjs";
import { abstain } from "../lib/util.mjs";

export const config = { maxDuration: 40 };

// route -> Telegraph Season II Part 2 intent handler (68 routes)
const ROUTES = {
  filing,       // REGULATORY_FILING_MONITOR_GENERAL
  web,          // WEB_SEARCH_GENERAL
  synthesis,    // RESEARCH_SYNTHESIS_GENERAL
  vendor,       // VENDOR_VERIFY_GENERAL
  docauth,      // DOCUMENT_AUTHENTICITY_GENERAL
  port,         // LIVE_PORT_CONGESTION_GENERAL
  grid,         // GRID_POWER_PRICE_GENERAL
  shelf,        // LIVE_SHELF_PRICE_GENERAL
  sku,          // SKU_IN_STOCK_GENERAL
  parcel,       // PACKAGE_STATUS_GENERAL
  freight,      // SHIP_RATE_ETA_GENERAL
  delivery,     // DELIVERY_WINDOW_VERIFY_GENERAL
  sla,          // SLA_COMPLIANCE_GENERAL
  contract,     // CONTRACT_OBLIGATION_AUDIT_GENERAL
  po,           // PURCHASE_ORDER_VERIFY_GENERAL
  reconcile,    // INVOICE_LEDGER_RECONCILE_GENERAL
  warehouse,    // WAREHOUSE_INVENTORY_GENERAL
  patch,        // CODE_PATCH_VERIFY_GENERAL
  telemetry,    // SENSOR_TELEMETRY_VERIFY_GENERAL
  entities,     // ENTITY_EXTRACTION_GENERAL
  summarize,    // TEXT_SUMMARIZATION_GENERAL
  codegen,      // CODE_GENERATION_GENERAL
  deepfake,     // DEEPFAKE_DETECTION_GENERAL
  hotel,        // HOTEL_AVAILABILITY_GENERAL
  imgverify,    // IMAGE_VERIFICATION_GENERAL
  translate,    // LANGUAGE_TRANSLATION_GENERAL
  scaudit,      // SMART_CONTRACT_AUDIT_GENERAL
  carrier,      // CARRIER_SERVICEABILITY_GENERAL
  delayrisk,    // SHIPMENT_DELAY_RISK_GENERAL
  extract,      // CONTENT_EXTRACTION_GENERAL
  macro,        // MACRO_ECONOMIC_INDICATOR_GENERAL
  cloud,        // CLOUD_RESOURCE_USAGE_GENERAL
  credit,       // CREDIT_SCORE_VERIFY_GENERAL
  apihealth,    // API_HEALTH_CHECK_GENERAL
  walletbal,    // WALLET_BALANCE_CHECK_GENERAL
  cvecvss,      // CVE_LOOKUP_CVSS
  dnsdoh,       // DNS_RECORD_LOOKUP_GENERAL
  secreview,    // SECURITY_REVIEW_GENERAL
  txlookup,     // ONCHAIN_TX_LOOKUP_GENERAL
  holders,      // TOKEN_HOLDER_COUNT_GENERAL
  tokensupply,  // TOKEN_TOTAL_SUPPLY_VERIFY_GENERAL
  urlscan,      // URL_SCAN_VERDICT
  onchainmetric,// ONCHAIN_METRIC_VERIFY_GENERAL
  findata,      // FINANCIAL_DATA_GENERAL
  classify,     // TEXT_CLASSIFICATION_GENERAL
  returnpol,    // RETURN_POLICY_VERIFY_GENERAL
  washtrade,    // WASH_TRADING_DETECTION_GENERAL
  reserves,     // ASSET_RESERVE_ATTESTATION_GENERAL
  tvl,          // TVL_LOOKUP_GENERAL
  aidetect,     // AI_TEXT_DETECTION_GENERAL
  cryptoprice,  // CRYPTO_PRICE_USD
  stockprice,   // STOCK_PRICE_US_EQUITY
  fxcad,        // FX_NOW_CAD
  liqdepth,     // LIQUIDITY_DEPTH_VERIFY_GENERAL
  vessel,       // VESSEL_TELEMETRY_VERIFY_GENERAL
  hashprice,    // MINING_HASHPRICE_VERIFY_GENERAL
  eventoutcome, // EVENT_OUTCOME_RESOLUTION_GENERAL
  forecast,     // WEATHER_FORECAST_GENERAL
  wxverify,     // WEATHER_FORECAST_VERIFY_GENERAL
  ipgeo,        // IP_GEOLOCATION_GENERAL
  vulntriage,   // VULNERABILITY_TRIAGE_GENERAL
  urlsafe,      // URL_SAFE_GENERAL
  threatioc,    // THREAT_INTELLIGENCE_INDICATOR
  malwarehash,  // MALWARE_DETECTION_HASH
  sentiment,    // SENTIMENT_ANALYSIS_GENERAL
  yieldrate,    // CRYPTO_YIELD_RATE_GENERAL
  emailsec,     // EMAIL_SECURITY_GENERAL
  swaproute,    // OPTIMAL_EXECUTION_ROUTE_GENERAL
  "subledger-reconcile": subledgerReconcile, // INVOICE_LEDGER_RECONCILE_GENERAL (6661 dedicated route)
};

const INFO = {
  service: "telegraph-answers-p2b",
  routes: Object.keys(ROUTES).map((r) => `/${r}`),
  note: "GET /<route>?question=... or the named parameters. Every route answers HTTP 200 JSON with answer, reason, summary and confidence.",
};

const LIVE_SHORT_TTL_ROUTES = new Set([
  "cryptoprice", "stockprice", "fxcad", "swaproute", "liqdepth",
  "grid", "apihealth", "walletbal",
]);

function cacheHeader(req, route, out) {
  if ((req.method || "GET").toUpperCase() !== "GET") return "no-store";
  if (!route || route === "health") return "public, s-maxage=60, stale-while-revalidate=120";
  if (!out || out.found === false || out.error || out.reason_code || out.status === "error" || !ROUTES[route]) return "no-store";
  if (LIVE_SHORT_TTL_ROUTES.has(route)) return "public, s-maxage=15, stale-while-revalidate=30";
  const specTtl = ROUTES[route]?.spec?.cacheTtlMs;
  if (typeof specTtl === "number" && specTtl <= 0) return "no-store";
  return "public, s-maxage=60, stale-while-revalidate=120";
}

export default async function handler(req, res) {
  const url = new URL(req.url, "https://x.test");
  const route = (url.searchParams.get("__p2b_route") || url.searchParams.get("route") || url.pathname).replace(/^\/?(api\/)?(index)?/, "").replace(/^\/+|\/+$/g, "");
  url.searchParams.delete("__p2b_route");
  url.searchParams.delete("route");
  const ip = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() || "x";
  let out;
  try {
    if (!route || route === "health") out = { ...INFO, ok: true };
    else if (!ROUTES[route]) out = abstain(`No route ${route}.`, "unknown_route");
    else {
      const t0 = Date.now();
      out = await ROUTES[route].handle(url, { ip });
      console.log(JSON.stringify({ route, ua: String(req.headers["user-agent"] || "").slice(0, 60), ms: Date.now() - t0, found: out?.found, v: out?.verdict, c: out?.confidence, a: String(out?.reason || out?.answer || "").slice(0, 900), q: url.search.slice(0, 8000) }));
    }
  } catch (e) {
    out = abstain("Internal error while reading the source.", "internal_error", { error: String(e?.message || e).slice(0, 160) });
  }
  if (out && typeof out === "object") {
    if (out.answer && !out.reason) out.reason = out.answer;
    if (!out.verdict) out.verdict = out.found === false ? "not_found" : "found";
  }
  res.statusCode = 200;
  res.setHeader("content-type", "application/json; charset=utf-8");
  res.setHeader("cache-control", cacheHeader(req, route, out));
  res.end(JSON.stringify(out));
}
