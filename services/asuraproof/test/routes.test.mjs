import test from "node:test";
import assert from "node:assert/strict";
import { call } from "./call.mjs";

test("AsuraProof health and verification routes answer HTTP 200 with canonical fields (136 total routes)", async () => {
  const h = await call("health", {});
  assert.equal(h.status, 200);
  assert.equal(h.out.ok, true);
  assert.equal(h.out.count, 136);

  // Module 1: Infrastructure & On-Chain (10 routes)
  const rEta = await call("route-eta", { origin: "Paris", destination: "Lyon", question: "How long does it take to drive from Paris to Lyon in seconds?" });
  assert.equal(rEta.out.found, true);
  assert.ok(Number.isInteger(rEta.out.duration) && rEta.out.duration > 10000);

  const rVal = await call("beacon-validator", { validator_index: "1", question: "What is the effective balance in gwei of Ethereum validator index 1?" });
  assert.equal(rVal.out.found, true);
  assert.ok(rVal.out.effective_balance >= 16_000_000_000);

  const rDc = await call("datacenter-power", { facility: "Hall-B", question: "Audit datacenter Hall-B: total facility power 1,560 kW, IT equipment load 1,200 kW, rack inlet 23.5 C." });
  assert.equal(rDc.out.power_kw, 1560);
  assert.equal(rDc.out.pue, 1.3);
  assert.equal(rDc.out.temperature_c, 23.5);

  const rUp = await call("uptime-probe", { url: "https://api.frankfurter.dev/v1/latest?base=USD&symbols=EUR", question: "Is https://api.frankfurter.dev/v1/latest?base=USD&symbols=EUR up?" });
  assert.equal(rUp.out.is_up, true);
  assert.equal(rUp.out.http_status, 200);

  const rAq = await call("air-quality", { location: "Berlin", question: "What is the current US EPA AQI and PM2.5 in Berlin?" });
  assert.equal(rAq.out.found, true);
  assert.equal(typeof rAq.out.aqi, "number");

  const rCc = await call("crosschain-state", { reference: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48", chains: "ethereum, base", question: "Compare contract state of 0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48 across ethereum and base." });
  assert.equal(rCc.out.found, true);
  assert.equal(typeof rCc.out.consistent, "boolean");

  const rXf = await call("crypto-transfer", { tx_hash: "0x5c504ed432cb51138bcf09aa5e8a410dd4a1e204ef84bfed1be16dfba1b22060", chain: "ethereum", question: "Verify Ethereum transfer 0x5c504ed432cb51138bcf09aa5e8a410dd4a1e204ef84bfed1be16dfba1b22060." });
  assert.equal(rXf.out.verified, true);

  const rTr = await call("tx-risk", { transaction: "ERC-20 calldata 0x095ea7b3 granting unlimited approval MAX_UINT256 ffffffffffffffffffffffffffffffffffffffffffffffff to unknown contract", question: "Assess risk of ERC-20 unlimited approval MAX_UINT256 to an unverified spender." });
  assert.ok(["LOW", "MEDIUM", "HIGH", "CRITICAL"].includes(rTr.out.risk_level));

  const rFd = await call("fraud-detector", { subject: "Card 4532015112830367", question: "Assess payment fraud risk for card 4532015112830367 failing Luhn check." });
  assert.ok(["FRAUD", "LIKELY_FRAUD", "SUSPICIOUS", "LEGITIMATE", "INCONCLUSIVE", "LOW", "ELEVATED", "HIGH"].includes(rFd.out.verdict));
  assert.equal(typeof rFd.out.risk_score, "number");

  const rReg = await call("regression-check", { change: "Baseline v1.4 passed 120/120 tests; Target v1.5 passed 118/120 tests (auth_session_test and token_refresh_test failed).", question: "Did v1.5 introduce a regression compared to baseline v1.4: 118/120 passed vs 120/120, failing auth_session_test and token_refresh_test?" });
  assert.equal(rReg.out.regression_found, true);
  assert.equal(rReg.out.verdict, "fail");

  // Module 2: Sports, News, Commerce, Travel, Social, Text & Media (10 routes)
  const rGm = await call("game-result", { game: "Kansas City Chiefs vs San Francisco 49ers on 2024-02-11", question: "What was the final score and winner of Kansas City Chiefs vs San Francisco 49ers on 2024-02-11?" });
  assert.equal(rGm.out.found, true);
  assert.equal(typeof rGm.out.home_score, "number");

  const rSp = await call("sports-score", { game: "Boston Celtics vs Dallas Mavericks on 2024-06-17", question: "What was the score of Boston Celtics vs Dallas Mavericks on 2024-06-17?" });
  assert.equal(rSp.out.found, true);
  assert.equal(rSp.out.status, "final");

  const rNh = await call("news-headlines", { topic: "Semiconductors", question: "Latest news headlines on Semiconductors." });
  assert.equal(rNh.out.found, true);
  assert.ok(Array.isArray(rNh.out.headlines) && rNh.out.headlines.length >= 1);

  const rPa = await call("product-auth", { product: "Nutella 3017620422003", question: "Verify GTIN barcode 3017620422003 for Nutella hazelnut spread purchased from authorized retailer." });
  assert.equal(typeof rPa.out.authentic, "boolean");

  const rFr = await call("fare-rules", { fare: "Delta Basic Economy domestic ticket", question: "Is a Delta Basic Economy domestic ticket refundable after the 24-hour window?" });
  assert.equal(rFr.out.refundable, false);

  const rCo = await call("commerce-order", { order_id: "ORD-90412", merchant: "Nordic Gear", question: "Verify ORD-90412 at Nordic Gear: register shows ORD-90412 paid and confirmed for $185.00 USD." });
  assert.equal(rCo.out.verified, true);

  const rTl = await call("transit-lock", { booking: "JFK -> LHR PNR K8P2QM", question: "Audit fare lock as of 2026-12-21T18:00:00Z: route JFK -> LHR, status HK confirmed, locked fare $640 USD, expires_at 2026-12-23T18:00:00Z." });
  assert.equal(rTl.out.locked, true);

  const rBot = await call("bot-detector", { account: "ClueBot NG", question: "Is Wikipedia account ClueBot NG a bot?" });
  assert.equal(rBot.out.verdict, "bot");

  const rTa = await call("text-auth", { text: "Verify DOI 10.1038/nature14539 attributed to LeCun, Bengio and Hinton (2015) Deep learning.", question: "Verify authenticity of citation DOI 10.1038/nature14539 Deep learning (2015)." });
  assert.ok(["Authentic", "Likely authentic", "Likely fabricated", "Fabricated", "Unverifiable"].includes(rTa.out.verdict));

  const rMa = await call("media-auth", { media_url: "https://commons.wikimedia.org/wiki/File:Camponotus_flavomarginatus_ant.jpg", question: "Check media authenticity of https://commons.wikimedia.org/wiki/File:Camponotus_flavomarginatus_ant.jpg." });
  assert.ok(["Authentic", "Likely authentic"].includes(rMa.out.verdict));

  // Module 3: Verification, Moderation, Evaluation, Agent, Support & Telegraph Docs (10 routes)
  const rCv = await call("content-verify", { content: "The speed of light in vacuum is exactly 299,792,458 metres per second.", question: "Verify: The speed of light in vacuum is exactly 299,792,458 metres per second." });
  assert.equal(rCv.out.verdict, "Verified");

  const rCm = await call("content-mod", { text: "Quarterly cloud infrastructure maintenance will run Sunday from 02:00 to 03:00 UTC." });
  assert.equal(rCm.out.verdict, "Safe");
  assert.equal(rCm.out.flagged, false);

  const rLe = await call("llm-evaluator", { task: "Compute 17 * 24 and reply with the integer.", output: "408", question: "Evaluate output '408' for task 'Compute 17 * 24 and reply with the integer.'" });
  assert.ok(["Excellent", "Good"].includes(rLe.out.rating));

  const rTq = await call("task-quality", { task: "Give the capital of Japan.", result: "Tokyo", question: "Task: Give the capital of Japan. Result: Tokyo" });
  assert.equal(rTq.out.verdict, "satisfies");

  const rAt = await call("agent-task", { task: "Convert 250 USD into EUR using current ECB reference rates and state the exact EUR figure.", question: "Convert 250 USD into EUR using current ECB reference rates." });
  assert.equal(rAt.out.status, "completed");
  assert.ok(rAt.out.brief.length <= 80);

  const rTrun = await call("task-runner", { task: "Sort [42, 7, 19, 3, 88] in ascending order and compute their sum.", question: "Sort [42, 7, 19, 3, 88] in ascending order and compute their sum." });
  assert.equal(rTrun.out.status, "completed");

  const rTkt = await call("ticket-resolver", { ticket: "Getting HTTP 429 Too Many Requests from API gateway without Retry-After backoff; GitHub status check requested.", question: "Resolve support ticket: Getting HTTP 429 Too Many Requests from API gateway; check GitHub status and give backoff fix." });
  assert.equal(rTkt.out.resolved, true);

  const rTg = await call("telegraph-docs", { question: "How long is one Telegraph Protocol epoch on Ethereum Sepolia and how are miners re-qualified after rejection?" });
  assert.equal(rTg.out.knowledge_topic, "telegraph");

  const rLg = await call("lang-transform", { prompt: "We need to push back the launch cos the database migration broke.", target: "formal executive English", question: "Rewrite in formal executive English: We need to push back the launch cos the database migration broke." });
  assert.ok(rLg.out.text.length > 20);
  assert.ok(rLg.out.brief.length <= 80);

  const rCh = await call("chat-engine", { message: "Explain the difference between TCP and UDP in two concise sentences." });
  assert.ok(rCh.out.reply.length > 30);
  assert.equal(rCh.out.verdict, "");
});
