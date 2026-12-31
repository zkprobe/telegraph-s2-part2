import {
  routeEta, beaconValidator, datacenterPower, uptimeProbe, airQuality,
  crosschainState, cryptoTransfer, txRisk, fraudDetector, regressionCheck,
} from "../lib/infra_chain.mjs";
import {
  gameResult, sportsScore, newsHeadlines, productAuth, fareRules,
  commerceOrder, transitLock, botDetector, textAuth, mediaAuth,
} from "../lib/commerce_media_social.mjs";
import {
  contentVerify, contentMod, llmEvaluator, taskQuality, agentTask,
  taskRunner, ticketResolver, telegraphDocs, langTransform, chatEngine,
} from "../lib/agent_eval_knowledge.mjs";
import {
  cryptoSpot, usEquity, fxEur, fxCad, fxSek, fxConvert,
  marketMetrics, rateBenchmark, macroStat, defiYield, creditBureau, binIinCheck, marketResolver,
} from "../lib/markets_fx_macro.mjs";
import {
  chainGas, walletHoldings, txReceipt, archiveMetric, holderCensus, tokenSupply,
  protocolTvl, poolDepth, executionRouter, porAttestation, btcHashprice, washForensics,
} from "../lib/onchain_defi_analytics.mjs";
import {
  tlsCert, cveCvss, vulnTriage, urlVerdict, urlReputation, malwareHash,
  threatIoc, ipReputation, ipGeo, dnsRecords, emailAuth, portAuditor, apiHealth, cloudUsage, fraudRisk,
} from "../lib/cyber_net_infra.mjs";
import {
  tempNow, weatherForecast, weatherVerify, stormWatch, earthEo, gridLmp,
  iotSensor, aisVessel, portWait, carrierZone, transitWindow, parcelStatus, freightQuote, delayRisk, travelStatus,
} from "../lib/weather_geo_logistics.mjs";
import {
  sanctionsScreen, corpRegistry, filingRadar, b2bProfile, supplierKyb, kycLiveness,
  docForensics, clauseAuditor, ledgerMatch, poVerifier, slaCalculator, stockLedger, shelfOracle, skuStock,
} from "../lib/enterprise_retail_compliance.mjs";
import {
  flightSeat, hotelStay, returnWindow, scholarSearch, citedResearch, evidenceSynth,
  claimCheck, webGround, newsArchive, socialPulse, qaSolver,
} from "../lib/travel_search_research.mjs";
import {
  codeSynth, codeReview, patchCheck, secReview, solidityAudit,
  deepfakeScan, imageSplice, videoVerify, mediaForensics, visionCaption, speechTranscribe,
} from "../lib/code_media_forensics.mjs";
import {
  aiDetector, plagiarismScan, sentimentGauge, textClassifier, structExtract, nerTagger,
  keyphraseRank, grammarProof, neuralTranslate, proseComposer, execSummary,
  dialogueTurn, vectorEmbed, semanticSim, speechSynth,
} from "../lib/nlp_speech_embeddings.mjs";
import {
  asxEquity, auNemGrid, acscSociRadar, auCyberIoc, expressRateEta, globalParcelTrack,
} from "../lib/australia_cascade_specialists.mjs";
import { abstainResponse } from "../lib/core.mjs";

export const config = { maxDuration: 40 };

export const ROUTES = {
  // Wave 1 (30 original AsuraProof miners: 6832..6861)
  "route-eta": routeEta,               // ROUTE_ETA_GENERAL
  "beacon-validator": beaconValidator, // VALIDATOR_PERFORMANCE_VERIFY_GENERAL
  "datacenter-power": datacenterPower, // DATACENTER_TELEMETRY_VERIFY_GENERAL
  "uptime-probe": uptimeProbe,         // SERVER_UPTIME_MONITOR_GENERAL
  "air-quality": airQuality,           // AIR_QUALITY_INDEX_GENERAL
  "crosschain-state": crosschainState, // CROSS_CHAIN_STATE_VERIFY_GENERAL
  "crypto-transfer": cryptoTransfer,   // CRYPTO_TRANSFER_VERIFY_GENERAL
  "tx-risk": txRisk,                   // TRANSACTION_RISK_GENERAL
  "fraud-detector": fraudDetector,     // FRAUD_DETECTION_GENERAL
  "regression-check": regressionCheck, // REGRESSION_VERIFY_GENERAL
  "game-result": gameResult,           // GAME_RESULT_GENERAL
  "sports-score": sportsScore,         // SPORTS_SCORE_GENERAL
  "news-headlines": newsHeadlines,     // NEWS_HEADLINES_GENERAL
  "product-auth": productAuth,         // PRODUCT_AUTHENTICITY_GENERAL
  "fare-rules": fareRules,             // FARE_RULE_VERIFY_GENERAL
  "commerce-order": commerceOrder,     // COMMERCE_PURCHASE_VERIFY_GENERAL
  "transit-lock": transitLock,         // TRAVEL_TRANSIT_LOCK_GENERAL
  "bot-detector": botDetector,         // SOCIAL_BOT_DETECTION_GENERAL
  "text-auth": textAuth,               // TEXT_AUTHENTICITY_CHECK_GENERAL
  "media-auth": mediaAuth,             // MEDIA_AUTHENTICITY_CHECK_GENERAL
  "content-verify": contentVerify,     // CONTENT_VERIFICATION_GENERAL
  "content-mod": contentMod,           // CONTENT_MODERATION_GENERAL
  "llm-evaluator": llmEvaluator,       // LLM_OUTPUT_EVALUATION_GENERAL
  "task-quality": taskQuality,         // TASK_EXECUTION_QUALITY_GENERAL
  "agent-task": agentTask,             // AGENT_TASK_GENERAL
  "task-runner": taskRunner,           // TASK_COMPLETION_GENERAL
  "ticket-resolver": ticketResolver,   // CUSTOMER_TICKET_RESOLUTION_GENERAL
  "telegraph-docs": telegraphDocs,     // TELEGRAPH_KNOWLEDGE_GENERAL
  "lang-transform": langTransform,     // LANGUAGE_GENERATION_GENERAL
  "chat-engine": chatEngine,           // CHAT_COMPLETION_GENERAL

  // Wave 2A: Markets, FX, Macro & Credit (13 miners)
  "crypto-spot": cryptoSpot,           // CRYPTO_PRICE_USD
  "us-equity": usEquity,               // STOCK_PRICE_US_EQUITY
  "fx-eur": fxEur,                     // FX_NOW_EUR
  "fx-cad": fxCad,                     // FX_NOW_CAD
  "fx-sek": fxSek,                     // FX_NOW_SEK
  "fx-convert": fxConvert,             // CURRENCY_EXCHANGE_CONVERT
  "market-metrics": marketMetrics,     // FINANCIAL_DATA_GENERAL
  "rate-benchmark": rateBenchmark,     // LOAN_INTEREST_RATE_QUOTE_GENERAL
  "macro-stat": macroStat,             // MACRO_ECONOMIC_INDICATOR_GENERAL
  "defi-yield": defiYield,             // CRYPTO_YIELD_RATE_GENERAL
  "credit-bureau": creditBureau,       // CREDIT_SCORE_VERIFY_GENERAL
  "bin-iin-check": binIinCheck,        // PAYMENT_METHOD_VERIFY_GENERAL
  "market-resolver": marketResolver,   // EVENT_OUTCOME_RESOLUTION_GENERAL

  // Wave 2B: On-Chain, Archive RPC, DeFi Liquidity, PoR & Mining (12 miners)
  "chain-gas": chainGas,               // GAS_PRICE_GENERAL
  "wallet-holdings": walletHoldings,   // WALLET_BALANCE_CHECK_GENERAL
  "tx-receipt": txReceipt,             // ONCHAIN_TX_LOOKUP_GENERAL
  "archive-metric": archiveMetric,     // ONCHAIN_METRIC_VERIFY_GENERAL
  "holder-census": holderCensus,       // TOKEN_HOLDER_COUNT_GENERAL
  "token-supply": tokenSupply,         // TOKEN_TOTAL_SUPPLY_VERIFY_GENERAL
  "protocol-tvl": protocolTvl,         // TVL_LOOKUP_GENERAL
  "pool-depth": poolDepth,             // LIQUIDITY_DEPTH_VERIFY_GENERAL
  "execution-router": executionRouter, // OPTIMAL_EXECUTION_ROUTE_GENERAL
  "por-attestation": porAttestation,   // ASSET_RESERVE_ATTESTATION_GENERAL
  "btc-hashprice": btcHashprice,       // MINING_HASHPRICE_VERIFY_GENERAL
  "wash-forensics": washForensics,     // WASH_TRADING_DETECTION_GENERAL

  // Wave 2C: Cyber Defense, TLS, CVE, Threat Intel, DNS & Cloud (15 miners)
  "tls-cert": tlsCert,                 // SSL_VERIFICATION_CERT
  "cve-cvss": cveCvss,                 // CVE_LOOKUP_CVSS
  "vuln-triage": vulnTriage,           // VULNERABILITY_TRIAGE_GENERAL
  "url-verdict": urlVerdict,           // URL_SCAN_VERDICT
  "url-reputation": urlReputation,     // URL_SAFE_GENERAL
  "malware-hash": malwareHash,         // MALWARE_DETECTION_HASH
  "threat-ioc": threatIoc,             // THREAT_INTELLIGENCE_INDICATOR
  "ip-reputation": ipReputation,       // THREAT_IP_REPUTATION_GENERAL
  "ip-geo": ipGeo,                     // IP_GEOLOCATION_GENERAL
  "dns-records": dnsRecords,           // DNS_RECORD_LOOKUP_GENERAL
  "email-auth": emailAuth,             // EMAIL_SECURITY_GENERAL
  "port-auditor": portAuditor,         // PORT_SCAN_AUDIT_GENERAL
  "api-health": apiHealth,             // API_HEALTH_CHECK_GENERAL
  "cloud-usage": cloudUsage,           // CLOUD_RESOURCE_USAGE_GENERAL
  "fraud-risk": fraudRisk,             // FRAUD_RISK_GENERAL

  // Wave 2D: Weather, Earth EO, Grid, Maritime AIS & Logistics (15 miners)
  "temp-now": tempNow,                 // WEATHER_CHECK_TEMPERATURE
  "weather-forecast": weatherForecast, // WEATHER_FORECAST_GENERAL
  "weather-verify": weatherVerify,     // WEATHER_FORECAST_VERIFY_GENERAL
  "storm-watch": stormWatch,           // STORM_ALERT_GENERAL
  "earth-eo": earthEo,                 // SATELLITE_IMAGERY_ANALYSIS_GENERAL
  "grid-lmp": gridLmp,                 // GRID_POWER_PRICE_GENERAL
  "iot-sensor": iotSensor,             // SENSOR_TELEMETRY_VERIFY_GENERAL
  "ais-vessel": aisVessel,             // VESSEL_TELEMETRY_VERIFY_GENERAL
  "port-wait": portWait,               // LIVE_PORT_CONGESTION_GENERAL
  "carrier-zone": carrierZone,         // CARRIER_SERVICEABILITY_GENERAL
  "transit-window": transitWindow,     // DELIVERY_WINDOW_VERIFY_GENERAL
  "parcel-status": parcelStatus,       // PACKAGE_STATUS_GENERAL
  "freight-quote": freightQuote,       // SHIP_RATE_ETA_GENERAL
  "delay-risk": delayRisk,             // SHIPMENT_DELAY_RISK_GENERAL
  "travel-status": travelStatus,       // TRAVEL_DISRUPTION_GENERAL

  // Wave 2E: Enterprise Registry, Sanctions, Filings, KYB/KYC, Retail & ERP (14 miners)
  "sanctions-screen": sanctionsScreen, // SANCTIONS_SCREENING_MATCH_GENERAL
  "corp-registry": corpRegistry,       // CORPORATE_REGISTRY_LOOKUP_GENERAL
  "filing-radar": filingRadar,         // REGULATORY_FILING_MONITOR_GENERAL
  "b2b-profile": b2bProfile,           // B2B_IDENTITY_ENRICHMENT_GENERAL
  "supplier-kyb": supplierKyb,         // VENDOR_VERIFY_GENERAL
  "kyc-liveness": kycLiveness,         // KYC_BIOMETRIC_LIVENESS_GENERAL
  "doc-forensics": docForensics,       // DOCUMENT_AUTHENTICITY_GENERAL
  "clause-auditor": clauseAuditor,     // CONTRACT_OBLIGATION_AUDIT_GENERAL
  "ledger-match": ledgerMatch,         // INVOICE_LEDGER_RECONCILE_GENERAL
  "po-verifier": poVerifier,           // PURCHASE_ORDER_VERIFY_GENERAL
  "sla-calculator": slaCalculator,     // SLA_COMPLIANCE_GENERAL
  "stock-ledger": stockLedger,         // WAREHOUSE_INVENTORY_GENERAL
  "shelf-oracle": shelfOracle,         // LIVE_SHELF_PRICE_GENERAL
  "sku-stock": skuStock,               // SKU_IN_STOCK_GENERAL

  // Wave 2F: Travel Inventory, Return Policy, Academic, Web, News & Fact-Check (11 miners)
  "flight-seat": flightSeat,           // FLIGHT_AVAILABILITY_GENERAL
  "hotel-stay": hotelStay,             // HOTEL_AVAILABILITY_GENERAL
  "return-window": returnWindow,       // RETURN_POLICY_VERIFY_GENERAL
  "scholar-search": scholarSearch,     // ACADEMIC_SEARCH_GENERAL
  "cited-research": citedResearch,     // RESEARCH_QUERY_GENERAL
  "evidence-synth": evidenceSynth,     // RESEARCH_SYNTHESIS_GENERAL
  "claim-check": claimCheck,           // FACT_CHECK_GENERAL
  "web-ground": webGround,             // WEB_SEARCH_GENERAL
  "news-archive": newsArchive,         // NEWS_SEARCH_GENERAL
  "social-pulse": socialPulse,         // TWITTER_SEARCH_GENERAL
  "qa-solver": qaSolver,               // QUESTION_ANSWERING_GENERAL

  // Wave 2G: Code Engineering, Smart-Contract Audit & Multimodal Forensics (11 miners)
  "code-synth": codeSynth,             // CODE_GENERATION_GENERAL
  "code-review": codeReview,           // CODE_REVIEW_GENERAL
  "patch-check": patchCheck,           // CODE_PATCH_VERIFY_GENERAL
  "sec-review": secReview,             // SECURITY_REVIEW_GENERAL
  "solidity-audit": solidityAudit,     // SMART_CONTRACT_AUDIT_GENERAL
  "deepfake-scan": deepfakeScan,       // DEEPFAKE_DETECTION_GENERAL
  "image-splice": imageSplice,         // IMAGE_VERIFICATION_GENERAL
  "video-verify": videoVerify,         // VIDEO_VERIFICATION_GENERAL
  "media-forensics": mediaForensics,   // MEDIA_FORENSIC_VERIFY_GENERAL
  "vision-caption": visionCaption,     // IMAGE_CAPTIONING_GENERAL
  "speech-transcribe": speechTranscribe, // SPEECH_TO_TEXT_GENERAL

  // Wave 2H: NLP, Stylometrics, Plagiarism, Extraction, Translation, Embeddings & Speech (15 miners)
  "ai-detector": aiDetector,           // AI_TEXT_DETECTION_GENERAL
  "plagiarism-scan": plagiarismScan,   // PLAGIARISM_DETECTION_GENERAL
  "sentiment-gauge": sentimentGauge,   // SENTIMENT_ANALYSIS_GENERAL
  "text-classifier": textClassifier,   // TEXT_CLASSIFICATION_GENERAL
  "struct-extract": structExtract,     // CONTENT_EXTRACTION_GENERAL
  "ner-tagger": nerTagger,             // ENTITY_EXTRACTION_GENERAL
  "keyphrase-rank": keyphraseRank,     // KEYWORD_EXTRACTION_GENERAL
  "grammar-proof": grammarProof,       // GRAMMAR_SPELL_CHECK_GENERAL
  "neural-translate": neuralTranslate, // LANGUAGE_TRANSLATION_GENERAL
  "prose-composer": proseComposer,     // TEXT_GENERATION_GENERAL
  "exec-summary": execSummary,         // TEXT_SUMMARIZATION_GENERAL
  "dialogue-turn": dialogueTurn,       // CHATBOT_CONVERSATION_GENERAL
  "vector-embed": vectorEmbed,         // EMBEDDING_GENERATION_GENERAL
  "semantic-sim": semanticSim,         // SEMANTIC_SIMILARITY_GENERAL
  "speech-synth": speechSynth,         // TEXT_TO_SPEECH_GENERAL

  // Wave 3: ASX 137th Intent + Australian Cascade & High-Precision Specialists (6 miners)
  "asx-equity": asxEquity,               // STOCK_PRICE_ASX_EQUITY
  "au-nem-grid": auNemGrid,              // GRID_POWER_PRICE_GENERAL
  "acsc-soci-radar": acscSociRadar,      // REGULATORY_FILING_MONITOR_GENERAL
  "au-cyber-ioc": auCyberIoc,            // THREAT_INTELLIGENCE_INDICATOR
  "express-rate-eta": expressRateEta,    // SHIP_RATE_ETA_GENERAL
  "global-parcel-track": globalParcelTrack, // PACKAGE_STATUS_GENERAL
};

const INFO = {
  service: "asuraproof",
  brand: "AsuraProof",
  routes: Object.keys(ROUTES).map((r) => `/${r}`),
  count: Object.keys(ROUTES).length,
};

const LIVE_SHORT_TTL_ROUTES = new Set([
  "crypto-spot", "us-equity", "asx-equity", "fx-eur", "fx-cad", "fx-sek", "fx-convert",
  "chain-gas", "execution-router", "pool-depth", "grid-lmp", "au-nem-grid",
  "temp-now", "uptime-probe", "api-health", "beacon-validator", "wallet-holdings",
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
  const url = new URL(req.url, "https://asuraproof.vercel.app");
  const route = (url.searchParams.get("__ap_route") || url.pathname).replace(/^\/?(api\/)?(index)?/, "").replace(/^\/+|\/+$/g, "");
  url.searchParams.delete("__ap_route");
  if (url.searchParams.get("path") === route) url.searchParams.delete("path");
  const ip = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() || "x";

  let out;
  try {
    if (!route || route === "health") out = { ...INFO, ok: true };
    else if (!ROUTES[route]) out = abstainResponse(`Unknown AsuraProof route: ${route}`, "unknown_route");
    else out = await ROUTES[route].handle(url, { ip });
  } catch (e) {
    out = abstainResponse("Internal error while verifying source.", "internal_error", { error: String(e?.message || e).slice(0, 140) });
  }

  res.statusCode = 200;
  res.setHeader("content-type", "application/json; charset=utf-8");
  res.setHeader("cache-control", cacheHeader(req, route, out));
  res.end(JSON.stringify(out));
}
