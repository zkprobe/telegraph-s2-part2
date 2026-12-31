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
import { runSlugLens } from "../lib/slug_lenses.mjs";
import { MESH_ROUTES } from "../lib/mesh_registry.mjs";
import { abstainResponse } from "../lib/core.mjs";

export const config = { maxDuration: 40 };

const INTENT_ENGINES = {
  ROUTE_ETA_GENERAL: routeEta,
  VALIDATOR_PERFORMANCE_VERIFY_GENERAL: beaconValidator,
  DATACENTER_TELEMETRY_VERIFY_GENERAL: datacenterPower,
  SERVER_UPTIME_MONITOR_GENERAL: uptimeProbe,
  AIR_QUALITY_INDEX_GENERAL: airQuality,
  CROSS_CHAIN_STATE_VERIFY_GENERAL: crosschainState,
  CRYPTO_TRANSFER_VERIFY_GENERAL: cryptoTransfer,
  TRANSACTION_RISK_GENERAL: txRisk,
  FRAUD_DETECTION_GENERAL: fraudDetector,
  REGRESSION_VERIFY_GENERAL: regressionCheck,
  GAME_RESULT_GENERAL: gameResult,
  SPORTS_SCORE_GENERAL: sportsScore,
  NEWS_HEADLINES_GENERAL: newsHeadlines,
  PRODUCT_AUTHENTICITY_GENERAL: productAuth,
  FARE_RULE_VERIFY_GENERAL: fareRules,
  COMMERCE_PURCHASE_VERIFY_GENERAL: commerceOrder,
  TRAVEL_TRANSIT_LOCK_GENERAL: transitLock,
  SOCIAL_BOT_DETECTION_GENERAL: botDetector,
  TEXT_AUTHENTICITY_CHECK_GENERAL: textAuth,
  MEDIA_AUTHENTICITY_CHECK_GENERAL: mediaAuth,
  CONTENT_VERIFICATION_GENERAL: contentVerify,
  CONTENT_MODERATION_GENERAL: contentMod,
  LLM_OUTPUT_EVALUATION_GENERAL: llmEvaluator,
  TASK_EXECUTION_QUALITY_GENERAL: taskQuality,
  AGENT_TASK_GENERAL: agentTask,
  TASK_COMPLETION_GENERAL: taskRunner,
  CUSTOMER_TICKET_RESOLUTION_GENERAL: ticketResolver,
  TELEGRAPH_KNOWLEDGE_GENERAL: telegraphDocs,
  LANGUAGE_GENERATION_GENERAL: langTransform,
  CHAT_COMPLETION_GENERAL: chatEngine,
  CRYPTO_PRICE_USD: cryptoSpot,
  STOCK_PRICE_US_EQUITY: usEquity,
  FX_NOW_EUR: fxEur,
  FX_NOW_CAD: fxCad,
  FX_NOW_SEK: fxSek,
  CURRENCY_EXCHANGE_CONVERT: fxConvert,
  FINANCIAL_DATA_GENERAL: marketMetrics,
  LOAN_INTEREST_RATE_QUOTE_GENERAL: rateBenchmark,
  MACRO_ECONOMIC_INDICATOR_GENERAL: macroStat,
  CRYPTO_YIELD_RATE_GENERAL: defiYield,
  CREDIT_SCORE_VERIFY_GENERAL: creditBureau,
  PAYMENT_METHOD_VERIFY_GENERAL: binIinCheck,
  EVENT_OUTCOME_RESOLUTION_GENERAL: marketResolver,
  GAS_PRICE_GENERAL: chainGas,
  WALLET_BALANCE_CHECK_GENERAL: walletHoldings,
  ONCHAIN_TX_LOOKUP_GENERAL: txReceipt,
  ONCHAIN_METRIC_VERIFY_GENERAL: archiveMetric,
  TOKEN_HOLDER_COUNT_GENERAL: holderCensus,
  TOKEN_TOTAL_SUPPLY_VERIFY_GENERAL: tokenSupply,
  TVL_LOOKUP_GENERAL: protocolTvl,
  LIQUIDITY_DEPTH_VERIFY_GENERAL: poolDepth,
  OPTIMAL_EXECUTION_ROUTE_GENERAL: executionRouter,
  ASSET_RESERVE_ATTESTATION_GENERAL: porAttestation,
  MINING_HASHPRICE_VERIFY_GENERAL: btcHashprice,
  WASH_TRADING_DETECTION_GENERAL: washForensics,
  SSL_VERIFICATION_CERT: tlsCert,
  CVE_LOOKUP_CVSS: cveCvss,
  VULNERABILITY_TRIAGE_GENERAL: vulnTriage,
  URL_SCAN_VERDICT: urlVerdict,
  URL_SAFE_GENERAL: urlReputation,
  MALWARE_DETECTION_HASH: malwareHash,
  THREAT_INTELLIGENCE_INDICATOR: threatIoc,
  THREAT_IP_REPUTATION_GENERAL: ipReputation,
  IP_GEOLOCATION_GENERAL: ipGeo,
  DNS_RECORD_LOOKUP_GENERAL: dnsRecords,
  EMAIL_SECURITY_GENERAL: emailAuth,
  PORT_SCAN_AUDIT_GENERAL: portAuditor,
  API_HEALTH_CHECK_GENERAL: apiHealth,
  CLOUD_RESOURCE_USAGE_GENERAL: cloudUsage,
  FRAUD_RISK_GENERAL: fraudRisk,
  WEATHER_CHECK_TEMPERATURE: tempNow,
  WEATHER_FORECAST_GENERAL: weatherForecast,
  WEATHER_FORECAST_VERIFY_GENERAL: weatherVerify,
  STORM_ALERT_GENERAL: stormWatch,
  SATELLITE_IMAGERY_ANALYSIS_GENERAL: earthEo,
  GRID_POWER_PRICE_GENERAL: gridLmp,
  SENSOR_TELEMETRY_VERIFY_GENERAL: iotSensor,
  VESSEL_TELEMETRY_VERIFY_GENERAL: aisVessel,
  LIVE_PORT_CONGESTION_GENERAL: portWait,
  CARRIER_SERVICEABILITY_GENERAL: carrierZone,
  DELIVERY_WINDOW_VERIFY_GENERAL: transitWindow,
  PACKAGE_STATUS_GENERAL: parcelStatus,
  SHIP_RATE_ETA_GENERAL: freightQuote,
  SHIPMENT_DELAY_RISK_GENERAL: delayRisk,
  TRAVEL_DISRUPTION_GENERAL: travelStatus,
  SANCTIONS_SCREENING_MATCH_GENERAL: sanctionsScreen,
  CORPORATE_REGISTRY_LOOKUP_GENERAL: corpRegistry,
  REGULATORY_FILING_MONITOR_GENERAL: filingRadar,
  B2B_IDENTITY_ENRICHMENT_GENERAL: b2bProfile,
  VENDOR_VERIFY_GENERAL: supplierKyb,
  KYC_BIOMETRIC_LIVENESS_GENERAL: kycLiveness,
  DOCUMENT_AUTHENTICITY_GENERAL: docForensics,
  CONTRACT_OBLIGATION_AUDIT_GENERAL: clauseAuditor,
  INVOICE_LEDGER_RECONCILE_GENERAL: ledgerMatch,
  PURCHASE_ORDER_VERIFY_GENERAL: poVerifier,
  SLA_COMPLIANCE_GENERAL: slaCalculator,
  WAREHOUSE_INVENTORY_GENERAL: stockLedger,
  LIVE_SHELF_PRICE_GENERAL: shelfOracle,
  SKU_IN_STOCK_GENERAL: skuStock,
  FLIGHT_AVAILABILITY_GENERAL: flightSeat,
  HOTEL_AVAILABILITY_GENERAL: hotelStay,
  RETURN_POLICY_VERIFY_GENERAL: returnWindow,
  ACADEMIC_SEARCH_GENERAL: scholarSearch,
  RESEARCH_QUERY_GENERAL: citedResearch,
  RESEARCH_SYNTHESIS_GENERAL: evidenceSynth,
  FACT_CHECK_GENERAL: claimCheck,
  WEB_SEARCH_GENERAL: webGround,
  NEWS_SEARCH_GENERAL: newsArchive,
  TWITTER_SEARCH_GENERAL: socialPulse,
  QUESTION_ANSWERING_GENERAL: qaSolver,
  CODE_GENERATION_GENERAL: codeSynth,
  CODE_REVIEW_GENERAL: codeReview,
  CODE_PATCH_VERIFY_GENERAL: patchCheck,
  SECURITY_REVIEW_GENERAL: secReview,
  SMART_CONTRACT_AUDIT_GENERAL: solidityAudit,
  DEEPFAKE_DETECTION_GENERAL: deepfakeScan,
  IMAGE_VERIFICATION_GENERAL: imageSplice,
  VIDEO_VERIFICATION_GENERAL: videoVerify,
  MEDIA_FORENSIC_VERIFY_GENERAL: mediaForensics,
  IMAGE_CAPTIONING_GENERAL: visionCaption,
  SPEECH_TO_TEXT_GENERAL: speechTranscribe,
  AI_TEXT_DETECTION_GENERAL: aiDetector,
  PLAGIARISM_DETECTION_GENERAL: plagiarismScan,
  SENTIMENT_ANALYSIS_GENERAL: sentimentGauge,
  TEXT_CLASSIFICATION_GENERAL: textClassifier,
  CONTENT_EXTRACTION_GENERAL: structExtract,
  ENTITY_EXTRACTION_GENERAL: nerTagger,
  KEYWORD_EXTRACTION_GENERAL: keyphraseRank,
  GRAMMAR_SPELL_CHECK_GENERAL: grammarProof,
  LANGUAGE_TRANSLATION_GENERAL: neuralTranslate,
  TEXT_GENERATION_GENERAL: proseComposer,
  TEXT_SUMMARIZATION_GENERAL: execSummary,
  CHATBOT_CONVERSATION_GENERAL: dialogueTurn,
  EMBEDDING_GENERATION_GENERAL: vectorEmbed,
  SEMANTIC_SIMILARITY_GENERAL: semanticSim,
  TEXT_TO_SPEECH_GENERAL: speechSynth,
};

const LIVE_SHORT_TTL_INTENTS = new Set([
  "CRYPTO_PRICE_USD", "STOCK_PRICE_US_EQUITY", "FX_NOW_EUR", "FX_NOW_CAD", "FX_NOW_SEK",
  "CURRENCY_EXCHANGE_CONVERT", "GAS_PRICE_GENERAL", "OPTIMAL_EXECUTION_ROUTE_GENERAL",
  "LIQUIDITY_DEPTH_VERIFY_GENERAL", "GRID_POWER_PRICE_GENERAL", "WEATHER_CHECK_TEMPERATURE",
  "SERVER_UPTIME_MONITOR_GENERAL", "API_HEALTH_CHECK_GENERAL", "VALIDATOR_PERFORMANCE_VERIFY_GENERAL",
  "WALLET_BALANCE_CHECK_GENERAL",
]);

function cacheHeader(req, routeKey, out) {
  if ((req.method || "GET").toUpperCase() !== "GET") return "no-store";
  if (!routeKey || routeKey === "health") return "public, s-maxage=60, stale-while-revalidate=120";
  const entry = MESH_ROUTES[routeKey];
  if (!out || out.found === false || out.error || out.reason_code || out.status === "error" || !entry) return "no-store";
  if (LIVE_SHORT_TTL_INTENTS.has(entry.intent)) return "public, s-maxage=15, stale-while-revalidate=30";
  const specTtl = INTENT_ENGINES[entry.intent]?.spec?.cacheTtlMs;
  if (typeof specTtl === "number" && specTtl <= 0) return "no-store";
  return "public, s-maxage=60, stale-while-revalidate=120";
}

export default async function handler(req, res) {
  const url = new URL(req.url, "https://asuramesh.vercel.app");
  const rawRoute = (url.searchParams.get("__mesh_route") || url.pathname).replace(/^\/?(api\/)?(index)?/, "").replace(/^\/+|\/+$/g, "");
  url.searchParams.delete("__mesh_route");
  if (url.searchParams.get("path") === rawRoute) url.searchParams.delete("path");
  const routeKey = rawRoute.replace(/^m\//, "");
  const ip = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() || "x";

  let out;
  try {
    if (!routeKey || routeKey === "health") {
      out = { ok: true, service: "asuramesh", brand: "AsuraMesh", count: Object.keys(MESH_ROUTES).length };
    } else if (!MESH_ROUTES[routeKey]) {
      out = abstainResponse(`Unknown AsuraMesh route: ${routeKey}`, "unknown_route");
    } else {
      const entry = MESH_ROUTES[routeKey];
      const engine = INTENT_ENGINES[entry.intent];
      const lensRes = await runSlugLens(entry.slug, url);
      out = await engine.handle(url, { ip });
      if (lensRes.extraSources?.length) {
        out.sources = [...new Set([...(out.sources || []), ...lensRes.extraSources])];
      }
      out.miner_slug = entry.slug;
      out.endpoint_path = `/m/${routeKey}`;
    }
  } catch (e) {
    out = abstainResponse("Internal error while verifying source.", "internal_error", { error: String(e?.message || e).slice(0, 140) });
  }

  res.statusCode = 200;
  res.setHeader("content-type", "application/json; charset=utf-8");
  res.setHeader("cache-control", cacheHeader(req, routeKey, out));
  res.end(JSON.stringify(out));
}
