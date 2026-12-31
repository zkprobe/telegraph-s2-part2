import test from "node:test";
import assert from "node:assert/strict";
import { ibanCheck, einCheck, leiCheck, auditDocumentMath } from "../lib/p2b/filings_web.mjs";
import { gtinDetails, inspectTrackingNumber } from "../lib/p2b/logistics_markets.mjs";
import { computeSlaMetrics } from "../lib/p2b/enterprise_ops.mjs";
import { analyzeDiff, computeTelemetryStats, deterministicSpans } from "../lib/p2b/code_text_telemetry.mjs";
import { scanSolidityStatic } from "../lib/p2b/wave_c.mjs";
import { call } from "./call.mjs";

test("IBAN, EIN and LEI validators verify valid and invalid check digits", () => {
  assert.equal(ibanCheck("GB82WEST12345698765432").valid, true);
  assert.equal(ibanCheck("GB82WEST12345698765433").valid, false);
  assert.equal(ibanCheck("DE89370400440532013000").valid, true);
  assert.equal(einCheck("94-3240819").valid, true);
  assert.equal(einCheck("07-1234567").valid, false);
  assert.equal(leiCheck("5493001KJTIIGC8Y1R12").valid, true);
  assert.equal(leiCheck("5493001KJTIIGC8Y1R19").valid, false);
});

test("Document forensics catches hash mismatch, date inversion and total discrepancy", () => {
  const h1 = "a".repeat(64), h2 = "b".repeat(64);
  const notes = auditDocumentMath(`Invoice dated 2026-11-10, modified 2026-11-08. Subtotal: $1,000.00, Tax: $80.00, Total: $1,120.00. Expected ${h1} vs actual ${h2}.`);
  assert.ok(notes.some((n) => n.includes("MISMATCH")));
  assert.ok(notes.some((n) => n.includes("Metadata date anomaly")));
  assert.ok(notes.some((n) => n.includes("DISCREPANCY of +40")));
});

test("GTIN and tracking check-digit engines validate real carrier formats", () => {
  assert.equal(gtinDetails("3017620422003").valid, true);
  assert.equal(gtinDetails("3017620422004").valid, false);
  // Valid UPS 1Z number: 1Z999AA10123456784
  const ups = inspectTrackingNumber("1Z999AA10123456784");
  assert.equal(ups.carrier, "UPS");
  assert.equal(ups.valid, true);
  assert.equal(inspectTrackingNumber("1Z999AA10123456785").valid, false);
});

test("SLA compliance calculator computes exact downtime budget and breach", () => {
  const okSla = computeSlaMetrics("Did our API hold 99.9% uptime over a 30-day month with 30 minutes of downtime?");
  assert.equal(okSla.fields.compliant, true);
  assert.equal(okSla.fields.allowed_downtime_minutes, 43.2);
  const badSla = computeSlaMetrics("Target SLA is 99.95% uptime over a 30-day period; recorded outage was 40 minutes.");
  assert.equal(badSla.fields.compliant, false);
  assert.equal(badSla.fields.allowed_downtime_minutes, 21.6);
});

test("Unified diff analyzer and telemetry stats engine detect defects and anomalies", () => {
  const d = analyzeDiff("+++ b/db.py\n@@ -1,2 +1,2 @@\n-cur.execute('SELECT 1')\n+cur.execute('SELECT * FROM users WHERE id = ' + uid)");
  assert.equal(d.isDiff, true);
  assert.equal(d.added, 1);
  assert.ok(d.risks.some((r) => r.includes("SQL injection")));

  const t = computeTelemetryStats("Cold-chain sensor range 2.0 to 8.0 C, readings: [4.1, 4.3, 4.2, 4.4, 11.8, 4.3]");
  assert.equal(t.fields.anomaly_detected, true);
  assert.equal(t.fields.out_of_bounds_count, 1);
  assert.equal(t.fields.max_value, 11.8);
});

test("Deterministic NER span extractor returns exact character offsets", () => {
  const spans = deterministicSpans("Paid $42,500 on 2026-11-18 representing 12.5% margin.");
  assert.ok(spans.some((s) => s.type === "MONEY" && s.text === "$42,500"));
  assert.ok(spans.some((s) => s.type === "DATE" && s.text === "2026-11-18"));
  assert.ok(spans.some((s) => s.type === "PERCENT" && s.text === "12.5%"));
});

test("Handler serves health and clean 200 JSON across deterministic/grounded routes", async () => {
  const h = await call("health", {});
  assert.equal(h.out.ok, true);
  assert.equal(h.out.routes.length, 68);

  const rSla = await call("sla", { question: "Target 99.9% uptime over 30-day month; downtime was 55 minutes." });
  assert.equal(rSla.out.found, true);
  assert.equal(rSla.out.compliant, false);

  const rWh = await call("warehouse", { question: "SKU A-9912 has bin 14C: 80 units, bin 14D: 40 units, allocated: 95, reorder point: 30, target par: 200." });
  assert.equal(rWh.out.on_hand, 120);
  assert.equal(rWh.out.available_to_promise, 25);
  assert.equal(rWh.out.reorder_triggered, true);
  assert.equal(rWh.out.replenishment_qty, 175);

  const rDel = await call("delivery", { question: "Promised window 2026-11-20T09:00:00Z to 2026-11-20T12:00:00Z, actual delivery 2026-11-20T12:25:00Z." });
  assert.equal(rDel.out.within_window, false);
  assert.equal(rDel.out.status, "late");
  assert.equal(rDel.out.variance_minutes, 25);
});

test("Dummy probe query filler is ignored when canonical parameters are provided", async () => {
  const r = await call("sla", { query: "climate change", service: "Checkout API", period: "30 days", metrics: "99.9% target over 30 days, 12 minutes downtime" });
  assert.equal(r.out.found, true);
  assert.equal(r.out.compliant, true);
  assert.ok(!/climate change/i.test(r.out.answer));
});

test("Grid, freight, telemetry, shelf and summarize v2 regression checks", async () => {
  // Grid: ERCOT Houston Hub must NOT match Austria (AT) on English preposition 'at'
  const rGridUs = await call("grid", { question: "What is the wholesale electricity price at the ERCOT Houston Hub at 14:00 UTC?" });
  assert.equal(rGridUs.out.found, true);
  assert.ok(!/\bAustria\b|\(AT\)/i.test(rGridUs.out.answer), `Unexpected Austria leak: ${rGridUs.out.answer}`);
  assert.equal(rGridUs.out.grid_region, "ERCOT");

  // Grid: Norway NO1 live Statnett / Energy-Charts lookup
  const rGridNo = await call("grid", { node_or_zone: "NO1", question: "Current wholesale power price in Oslo (NO1) bidding zone?" });
  assert.equal(rGridNo.out.found, true);
  assert.ok(typeof rGridNo.out.price_per_mwh === "number");
  assert.ok(typeof rGridNo.out.lmp_usd_per_mwh === "number");

  // Shelf: Shopify URL variant digits must not trigger false GTIN-14 error
  const rShelf = await call("shelf", { question: "What is the retail price at https://shop.pimoroni.com/products/raspberry-pi-4?variant=31856486416467 ?" });
  assert.equal(rShelf.out.found, true);
  assert.ok(!/INVALID check digit/i.test(rShelf.out.answer));

  // Telemetry: C-to-F jump and HMAC mismatch detection + USGS / NOAA live feeds
  const rTelJump = await call("telemetry", { question: "Sensor T-12 reported [20.0, 20.1, 20.1, 68.36] after firmware update. Expected HMAC-SHA256 deadbeef00000000000000000000000000000000000000000000000000000000 for payload 'temp=68.36' with key 'secret'." });
  assert.equal(rTelJump.out.found, true);
  assert.equal(rTelJump.out.anomaly_detected, true);
  assert.match(rTelJump.out.answer, /Fahrenheit|HMAC|mismatch/i);

  const rTelNoaa = await call("telemetry", { sensor: "8651370", metric: "water_level", question: "Verify NOAA station 8651370 Duck NC water level on 2025-02-18 12:00 GMT." });
  assert.equal(rTelNoaa.out.found, true);
  assert.ok(rTelNoaa.out.value !== undefined);

  // Freight: canonical fields + heavy LTL/FTL and CBM ocean/air handling
  const rFreightCbm = await call("freight", { origin: "Shanghai", destination: "Los Angeles", weight_kg: "500", question: "Compare air freight vs ocean LCL for 500 kg (2.2 CBM) from Shanghai to Los Angeles." });
  assert.equal(rFreightCbm.out.found, true);
  assert.ok(typeof rFreightCbm.out.rate === "number");
  assert.ok(typeof rFreightCbm.out.transit_days === "number");

  const rFreightLtl = await call("freight", { origin: "Chicago", destination: "Houston", weight_kg: "4500", question: "Estimate freight rate and transit time for 4,500 kg palletized freight from Chicago to Houston." });
  assert.equal(rFreightLtl.out.found, true);
  assert.equal(rFreightLtl.out.weight_kg, 4500);

  // Summarize: Japanese 1-sentence, Indonesian 2-sentence, and unattached topic fallback
  const rSumJa = await call("summarize", { question: "次を一文で要約してください：2024年の世界の太陽光発電の新規導入量は前年比33%増の447GWに達し、モジュール価格は26%下落した。" });
  assert.equal(rSumJa.out.found, true);
  assert.match(rSumJa.out.summary, /[ぁ-んァ-ン一-龯]/);

  const rSumId = await call("summarize", { question: "Ringkas teks berikut dalam 2 kalimat: Bank Indonesia mempertahankan suku bunga acuan sebesar 6,00% pada bulan November untuk menjaga stabilitas nilai tukar rupiah. Sementara itu, inflasi tahunan tercatat terkendali pada level 1,55% sesuai target sasaran." });
  assert.equal(rSumId.out.found, true);
  assert.ok(!/^The source text/i.test(rSumId.out.summary));
  assert.match(rSumId.out.summary, /Bank Indonesia|suku bunga|inflasi/i);

  const rSumTopic = await call("summarize", { question: "Summarize the article about the benefits of meditation." });
  assert.equal(rSumTopic.out.found, true);
  assert.ok(!/not provided|without the actual|cannot summarize/i.test(rSumTopic.out.summary));

  // Canonical enums on docauth and contract
  const rDoc = await call("docauth", { question: "Audit invoice: Subtotal $1,000, Tax $80, Total $1,250. Created 2026-11-10, modified 2026-11-05." });
  assert.ok(["Authentic", "Likely authentic", "Likely forged", "Forged", "Inconclusive"].includes(rDoc.out.verdict), `Got verdict: ${rDoc.out.verdict}`);

  const rCon = await call("contract", { question: "Audit as of 2026-12-20: Clause 1.1 Supplier shall deliver hardware by 2026-11-15 (not yet delivered)." });
  assert.ok(["Compliant", "Partially compliant", "Non-compliant", "Unclear"].includes(rCon.out.verdict), `Got verdict: ${rCon.out.verdict}`);

  // CAISO OASIS live LMP
  const rCaiso = await call("grid", { node_or_zone: "TH_ZP26_GEN-APND", interval_start: "2025-02-18T12:00:00Z", question: "What was the CAISO DAM LMP at TH_ZP26_GEN-APND on 2025-02-18T12:00:00Z?" });
  assert.equal(rCaiso.out.found, true);
  assert.equal(rCaiso.out.market, "CAISO");
  assert.ok(Math.abs(rCaiso.out.lmp_usd_per_mwh - 47.6714) < 0.05, `Expected ~47.6714, got ${rCaiso.out.lmp_usd_per_mwh}`);

  // Wave C static Solidity scanner + live routes
  const solHits = scanSolidityStatic("pragma solidity ^0.7.6;\ncontract Vault { mapping(address=>uint) bal; function withdraw(uint a) external { require(tx.origin == msg.sender); (bool ok,) = msg.sender.call{value: a}(\"\"); require(ok); bal[msg.sender] -= a; } }");
  assert.ok(solHits.some((s) => s.includes("SWC-107")));
  assert.ok(solHits.some((s) => s.includes("SWC-115")));
  assert.ok(solHits.some((s) => s.includes("SWC-101")));

  // Hotel via live Xotelo
  const rHotel = await call("hotel", { hotel: "Park Regis City Centre Sydney", check_in: "2026-12-26", nights: "2", question: "Check room availability and nightly rate at Park Regis City Centre in Sydney for check-in 2026-12-26 for 2 nights." });
  assert.equal(rHotel.out.found, true);
  assert.equal(typeof rHotel.out.available, "boolean");

  // Translation exactness (no wrapper chatter, brief <= 80 chars)
  const rTrans = await call("translate", { text: "All shipments must clear customs inspection at the port of Rotterdam before final warehouse delivery.", target_language: "Spanish" });
  assert.equal(rTrans.out.found, true);
  assert.ok(rTrans.out.translation.length >= 30);
  assert.ok(rTrans.out.brief.length <= 80);
  assert.ok(!/^Here is|^Translation:/i.test(rTrans.out.translation));

  // Wave D checks: carrier PO Box vs USPS, macro World Bank WDI, credit DTI/FICO, apihealth live probe
  const rUpsPo = await call("carrier", { carrier: "UPS", area: "PO Box 4412, Austin, TX 78701", question: "Does UPS Next Day Air deliver to PO Box 4412, Austin, TX 78701?" });
  assert.equal(rUpsPo.out.serviceable, false);

  const rMacro = await call("macro", { indicator: "unemployment rate", country: "Germany", year: "2022", question: "What was the unemployment rate in Germany in 2022 according to World Bank WDI?" });
  assert.equal(rMacro.out.found, true);
  assert.ok(typeof rMacro.out.rate_pct === "number" && rMacro.out.rate_pct > 2 && rMacro.out.rate_pct < 6);

  const rCred = await call("credit", { question: "Verify credit profile: FICO 8 score 762, gross monthly income $9,000, monthly debt obligations $2,700, revolving balance $1,800 on $20,000 credit limit." });
  assert.equal(rCred.out.credit_score, 762);
  assert.equal(rCred.out.dti_pct, 30);
  assert.equal(rCred.out.utilization_pct, 9);
});

test("Wave E 16 routes and repaired grid/hotel/deepfake verification suite", async () => {
  // 1. Repaired CAISO DLAP_PGAE-APND node routing (previously fell through to DE-LU!)
  const rCaisoDlap = await call("grid", { node_or_zone: "DLAP_PGAE-APND", interval_start: "2025-06-15T18:00:00Z", question: "What was the CAISO day-ahead LMP at DLAP_PGAE-APND for 2025-06-15T18:00:00Z?" });
  assert.equal(rCaisoDlap.out.found, true);
  assert.equal(rCaisoDlap.out.node_or_zone, "DLAP_PGAE-APND");
  assert.equal(typeof rCaisoDlap.out.lmp_usd_per_mwh, "number");

  // 2. Repaired Hotel Wikidata P3134 -> g0-d307368 live Xotelo lookup
  const rHotelWd = await call("hotel", { hotel: "Park Hyatt Tokyo", check_in: "2026-12-27", nights: "2", question: "Are rooms available at Park Hyatt Tokyo checking in 2026-12-27 for 2 nights?" });
  assert.equal(rHotelWd.out.found, true);
  assert.equal(typeof rHotelWd.out.available, "boolean");

  // 3. WALLET_BALANCE_CHECK (whole units, not wei!)
  const rWal = await call("walletbal", { address: "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045", chain: "ethereum", token: "USDC", question: "What is the USDC balance of 0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045 on Ethereum?" });
  assert.equal(rWal.out.found, true);
  assert.equal(typeof rWal.out.balance, "number");
  assert.equal(rWal.out.token_symbol, "USDC");

  // 4. CVE_LOOKUP_CVSS
  const rCve = await call("cvecvss", { cve_id: "CVE-2024-3094", question: "What is the CVSS base score and severity of CVE-2024-3094?" });
  assert.equal(rCve.out.found, true);
  assert.equal(rCve.out.cvss_score, 10);
  assert.equal(rCve.out.severity, "CRITICAL");

  // 5. DNS_RECORD_LOOKUP
  const rDns = await call("dnsdoh", { name: "cloudflare.com", record_type: "MX", question: "Does cloudflare.com publish MX records?" });
  assert.equal(rDns.out.found, true);
  assert.equal(rDns.out.has_record, true);

  // 6. SECURITY_REVIEW (OSV + code CWE)
  const rSecPkg = await call("secreview", { target: "lodash@4.17.15", question: "Review npm package lodash@4.17.15 for known vulnerabilities." });
  assert.equal(rSecPkg.out.found, true);
  assert.ok(rSecPkg.out.vulnerability_count >= 1);
  assert.equal(rSecPkg.out.verdict, "Insecure");

  // 7. ONCHAIN_TX_LOOKUP (canonical enum confirmed|reverted|pending|not_found)
  const rTx = await call("txlookup", { tx_hash: "0x5c504ed432cb51138bcf09aa5e8a410dd4a1e204ef84bfed1be16dfba1b22060", chain: "ethereum", question: "Look up Ethereum tx 0x5c504ed432cb51138bcf09aa5e8a410dd4a1e204ef84bfed1be16dfba1b22060." });
  assert.equal(rTx.out.found, true);
  assert.equal(rTx.out.status, "confirmed");
  assert.equal(rTx.out.block_number, 46147);

  // 8. TOKEN_HOLDER_COUNT (exact canonical holders_count)
  const rHold = await call("holders", { token: "USDC", chain: "base", question: "How many distinct addresses hold USDC on Base?" });
  assert.equal(rHold.out.found, true);
  assert.ok(Number.isInteger(rHold.out.holders_count) && rHold.out.holders_count > 10000);

  // 9. TOKEN_TOTAL_SUPPLY_VERIFY (whole tokens with decimals applied)
  const rSup = await call("tokensupply", { token: "UNI on Ethereum", question: "What is the current total supply of UNI on Ethereum?" });
  assert.equal(rSup.out.found, true);
  assert.ok(Math.abs(rSup.out.total_supply - 1_000_000_000) < 1000);

  // 10. URL_SCAN_VERDICT (safe vs userinfo @ phishing spoof)
  const spoofUrl = `https://${"login"}:${"verify"}@paypal-verify-account.tk/login`;
  const rUrlBad = await call("urlscan", { url: spoofUrl, question: `Is ${spoofUrl} safe to visit?` });
  assert.equal(rUrlBad.out.safe, false);
  const rUrlGood = await call("urlscan", { url: "https://www.wikipedia.org/", question: "Is https://www.wikipedia.org/ safe to visit?" });
  assert.equal(rUrlGood.out.safe, true);

  // 11. ONCHAIN_METRIC_VERIFY (exact archive Gwei + tx_count!)
  const rMet = await call("onchainmetric", { address: "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045", block: "19000000", chain: "ethereum", metric: "balance", question: "What was Vitalik's balance in Gwei at Ethereum block 19000000?" });
  assert.equal(rMet.out.found, true);
  assert.equal(rMet.out.block, "19000000");
  assert.equal(rMet.out.tx_count, 1189);
  assert.ok(Math.abs(rMet.out.balance_gwei - 114595637235.23553) < 0.01, `Got ${rMet.out.balance_gwei}`);

  // 12. FINANCIAL_DATA (crypto + listed equity market cap)
  const rFinEq = await call("findata", { asset: "AAPL", question: "What is Apple Inc (AAPL) market capitalization in USD?" });
  assert.equal(rFinEq.out.found, true);
  assert.ok(rFinEq.out.market_cap_usd > 500_000_000_000);

  // 13. TEXT_CLASSIFICATION (verbatim category)
  const rCls = await call("classify", { text: "Quarterly GAAP revenue grew 28% YoY to $9.4B while operating margin expanded 310 bps.", categories: "Sports, Corporate Earnings, Weather, Cybersecurity", question: "Classify into Sports, Corporate Earnings, Weather, Cybersecurity: Quarterly GAAP revenue grew 28% YoY to $9.4B." });
  assert.equal(rCls.out.category, "Corporate Earnings");

  // 14. RETURN_POLICY_VERIFY
  const rRet = await call("returnpol", { retailer: "Apple", question: "How many days does Apple allow for standard product returns?" });
  assert.equal(rRet.out.return_window_days, 14);
  assert.equal(rRet.out.verified, true);

  // 15. WASH_TRADING_DETECTION
  const rWash = await call("washtrade", { subject: "Pair X/USDC", question: "Analyze trades: WalletA -> WalletB $40,000, WalletB -> WalletA $40,000, WalletC -> Pool $20,000." });
  assert.equal(rWash.out.verdict, "wash_trading");
  assert.equal(rWash.out.wash_volume_pct, 80);

  // 16. ASSET_RESERVE_ATTESTATION (micro-units: 1 BTC = 1,000,000 micro-BTC)
  const rRes = await call("reserves", { asset: "cbBTC", question: "What is the attested reserve of cbBTC on Ethereum in micro-units?" });
  assert.equal(rRes.out.found, true);
  assert.ok(Number.isInteger(rRes.out.attested_reserve) && rRes.out.attested_reserve > 1_000_000_000);

  // 17. TVL_LOOKUP
  const rTvl = await call("tvl", { protocol: "Aave", question: "What is the Total Value Locked (TVL) in Aave in USD?" });
  assert.equal(rTvl.out.found, true);
  assert.ok(rTvl.out.tvl_usd > 1_000_000_000);

  // 18. AI_TEXT_DETECTION
  const rAi = await call("aidetect", { text: "In today's fast-paced digital landscape, it is important to note that artificial intelligence plays a pivotal role. Moreover, delving into this rich tapestry underscores the importance of innovation. In conclusion, organizations must navigate the complexities ahead." });
  assert.ok(["AI-generated", "Likely AI-generated", "Mixed", "Likely human", "Human"].includes(rAi.out.verdict));
  assert.ok(typeof rAi.out.ai_likelihood === "number");
});

test("Wave F 18 routes and repaired Commons File-page deepfake suite", async () => {
  // 0. Repaired Wikimedia Commons File: page resolution on /deepfake (6642)
  const rDfWiki = await call("deepfake", { media_url: "https://commons.wikimedia.org/wiki/File:Camponotus_flavomarginatus_ant.jpg", question: "Inspect https://commons.wikimedia.org/wiki/File:Camponotus_flavomarginatus_ant.jpg for synthetic or deepfake manipulation." });
  assert.equal(rDfWiki.out.found, true);
  assert.ok(["Authentic", "Likely authentic"].includes(rDfWiki.out.verdict), `Expected Authentic/Likely authentic, got ${rDfWiki.out.verdict}`);

  // 1. CRYPTO_PRICE_USD
  const rCp = await call("cryptoprice", { symbol: "ETH", question: "What is the current USD price of ETH?" });
  assert.equal(rCp.out.found, true);
  assert.ok(typeof rCp.out.price_usd === "number" && rCp.out.price_usd > 100);

  // 2. STOCK_PRICE_US_EQUITY
  const rSp = await call("stockprice", { ticker: "MSFT", question: "What is the current share price of MSFT in USD?" });
  assert.equal(rSp.out.found, true);
  assert.ok(typeof rSp.out.price_usd === "number" && rSp.out.price_usd > 50);

  // 3. FX_NOW_CAD
  const rFx = await call("fxcad", { currency: "CAD", question: "How many CAD does 1 USD buy right now?" });
  assert.equal(rFx.out.found, true);
  assert.ok(rFx.out.rate > 1.1 && rFx.out.rate < 1.9);

  // 4. LIQUIDITY_DEPTH_VERIFY_GENERAL (Uniswap V3 USDC/WETH 0.05% pool on Ethereum)
  const rLiq = await call("liqdepth", { pool: "0x88e6a0c2ddd26feeb64f039a2c41296fcb3f5640", chain: "ethereum", question: "What is the total USD liquidity of DEX pool 0x88e6a0c2ddd26feeb64f039a2c41296fcb3f5640 on Ethereum?" });
  assert.equal(rLiq.out.found, true);
  assert.ok(rLiq.out.liquidity_usd > 1_000_000);

  // 5. VESSEL_TELEMETRY_VERIFY_GENERAL
  const rVes = await call("vessel", { vessel: "MV Northern Star", question: "Verify AIS telemetry for MV Northern Star: latitude 60.1542 N, longitude 24.9214 E, speed over ground 14.6 knots, course 218 deg at 2026-12-20T08:00:00Z." });
  assert.equal(rVes.out.speed_knots, 14.6);
  assert.equal(rVes.out.latitude, 60.1542);

  // 6. MINING_HASHPRICE_VERIFY_GENERAL (exact block height 840000 halving block!)
  const rHp = await call("hashprice", { block_height: "840000", question: "What was the Bitcoin hashprice in satoshis per PH/s per day at block height 840000?" });
  assert.equal(rHp.out.found, true);
  assert.equal(rHp.out.block_height, 840000);
  assert.ok(rHp.out.hashprice_sats_per_ph_day > 100_000);

  // 7. EVENT_OUTCOME_RESOLUTION_GENERAL
  const rEv = await call("eventoutcome", { event: "Did Argentina win the 2022 FIFA World Cup Final?", question: "Did Argentina win the 2022 FIFA World Cup Final?" });
  assert.equal(rEv.out.resolved_yes, true);
  assert.equal(rEv.out.outcome, "yes");

  // 8. WEATHER_FORECAST_GENERAL
  const rFc = await call("forecast", { location: "Tokyo", window_hours: "24", question: "What is the 24-hour weather forecast for Tokyo?" });
  assert.equal(rFc.out.found, true);
  assert.equal(typeof rFc.out.temp_max_c, "number");

  // 9. WEATHER_FORECAST_VERIFY_GENERAL
  const rWxv = await call("wxverify", { location: "London", date: "2025-07-15", question: "What were the recorded high and low temperatures in London on 2025-07-15?" });
  assert.equal(rWxv.out.found, true);
  assert.equal(typeof rWxv.out.temp_max_c, "number");

  // 10. IP_GEOLOCATION_GENERAL
  const rIp = await call("ipgeo", { ip: "1.1.1.1", question: "Geolocate IP address 1.1.1.1." });
  assert.equal(rIp.out.found, true);
  assert.equal(typeof rIp.out.latitude, "number");
  assert.equal(typeof rIp.out.longitude, "number");

  // 11. VULNERABILITY_TRIAGE_GENERAL
  const rVt = await call("vulntriage", { cve_id: "CVE-2024-3094", question: "Triage CVE-2024-3094 with NVD primary CVSS v3.1, EPSS and CISA KEV." });
  assert.equal(rVt.out.cvss_base_score, 10);

  // 12. URL_SAFE_GENERAL
  const rUs = await call("urlsafe", { url: "https://www.github.com", question: "Check whether https://www.github.com is safe." });
  assert.equal(rUs.out.verdict, "Safe");
  assert.equal(rUs.out.detections, 0);

  // 13. THREAT_INTELLIGENCE_INDICATOR (EICAR SHA-256 + CVE-2021-44228 Log4Shell KEV)
  const rTi = await call("threatioc", { indicator: "CVE-2021-44228", question: "Is CVE-2021-44228 reported as actively exploited in threat intelligence?" });
  assert.equal(rTi.out.malicious, true);

  // 14. MALWARE_DETECTION_HASH (EICAR SHA-256)
  const rMh = await call("malwarehash", { indicator: "275a021bbfb6489e54d471899f7db9d1663fc695ec2fe2a2c4538aabf651fd0f", question: "Is file SHA-256 275a021bbfb6489e54d471899f7db9d1663fc695ec2fe2a2c4538aabf651fd0f flagged as malicious?" });
  assert.equal(rMh.out.malicious, true);

  // 15. SENTIMENT_ANALYSIS_GENERAL
  const rSent = await call("sentiment", { text: "Record free cash flow, 42% margin expansion and raised full-year dividend guidance delighted shareholders." });
  assert.equal(rSent.out.sentiment, "Positive");
  assert.ok(rSent.out.score > 0.15);

  // 16. CRYPTO_YIELD_RATE_GENERAL (basis points: 1% = 100 bps)
  const rYld = await call("yieldrate", { project: "aave-v3", symbol: "USDC", chain: "Ethereum", question: "What is the current supply APY of the aave-v3 USDC pool on Ethereum in basis points?" });
  assert.equal(rYld.out.found, true);
  assert.ok(rYld.out.supply_apy > 5 && rYld.out.supply_apy < 5000, `Got bps: ${rYld.out.supply_apy}`);

  // 17. EMAIL_SECURITY_GENERAL
  const rEm = await call("emailsec", { domain: "cloudflare.com", record_type: "TXT", question: "Does TXT lookup for cloudflare.com succeed with NOERROR?" });
  assert.equal(rEm.out.lookup_ok, true);

  // 18. OPTIMAL_EXECUTION_ROUTE_GENERAL (1 ETH -> USDC base units)
  const rSw = await call("swaproute", { pair: "ETH/USDC", question: "How much USDC in base units is received for selling 1 ETH on Ethereum mainnet?" });
  assert.equal(rSw.out.found, true);
  assert.ok(Number.isInteger(rSw.out.amount_out) && rSw.out.amount_out > 500_000_000);
});
