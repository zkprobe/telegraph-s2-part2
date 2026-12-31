#!/usr/bin/env python3
"""Ask each new Part 2 miner one real question through Telegraph MCP (telegraph_ask_miner), the way a consumer would.

  mcp_asks.py [slug ...] [--dry]      (no slug: every Part 2 miner without a successful ask yet)

Starts the published MCP package (API key mode: set TELEGRAPH_API_KEY in the environment, the key is never written anywhere), sends newline-delimited JSON-RPC
(initialize, notifications/initialized, tools/call) and appends one line per ask to logs/mcp-asks.jsonl.
A miner that already has a successful ask in the log is skipped, so the timer can fire several times. Cost about 0.01 USD per ask."""
import argparse, json, os, select, subprocess, sys, time
from datetime import datetime, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
LOG = HERE.parent / "evidence" / "mcp-receipts.jsonl"
RUN = ["npx", "-y", "@telegraphprotocol/telegraph-protocol-mcp@2.4.0"]

ASKS = {
    "pubmed-paper-search": ("ACADEMIC_SEARCH_GENERAL", "Find recent peer-reviewed papers on GLP-1 receptor agonists and cardiovascular outcomes."),
    "arxiv-preprint-search": ("ACADEMIC_SEARCH_GENERAL", "Find the top 3 papers on state space models for long sequence modeling."),
    "clinical-trials-research": ("RESEARCH_QUERY_GENERAL", "Which phase 3 trials of tirzepatide in heart failure are currently recruiting, and who sponsors them?"),
    "fda-drug-research": ("RESEARCH_QUERY_GENERAL", "What are the boxed warnings and the most reported adverse events for ciprofloxacin?"),
    "who-health-statistics-research": ("RESEARCH_QUERY_GENERAL", "What was the maternal mortality ratio in Bangladesh in 2020 according to WHO?"),
    "wikipedia-fact-check": ("FACT_CHECK_GENERAL", "Is it true that Napoleon Bonaparte was unusually short for his time?"),
    "pubmed-fact-check": ("FACT_CHECK_GENERAL", "Is it true that antibiotics are effective against the common cold?"),
    "wikipedia-question-answering": ("QUESTION_ANSWERING_GENERAL", "Who proposed the theory of continental drift and in which year did he publish it?"),
    "european-company-registers": ("CORPORATE_REGISTRY_LOOKUP_GENERAL", "What is the registration number and status of Orkla ASA in Norway?"),
    "wikidata-company-profile": ("B2B_IDENTITY_ENRICHMENT_GENERAL", "Give me the company profile for adyen.com: headquarters, industry and employees."),
    "google-news-headlines": ("NEWS_SEARCH_GENERAL", "What is the latest news on the James Webb Space Telescope?"),
    "code-review-static-scan": ("CODE_REVIEW_GENERAL", "Review this Python function for bugs:\n\ndef paginate(items, page, size):\n    start = page * size\n    return items[start:start + size]\n\ndef average(xs):\n    return sum(xs) / len(xs)"),
    "official-sanctions-screen": ("SANCTIONS_SCREENING_MATCH_GENERAL", "Is the carrier Mahan Air on the OFAC SDN list? Screen it before we pay the freight invoice."),
    "official-sanctions-check": ("SANCTIONS_SCREENING_MATCH_GENERAL", "Is the Russian bank Sberbank on the OFAC SDN list? Screen it before we open the account."),
    "0-official-sanctions-check": ("SANCTIONS_SCREENING_MATCH_GENERAL", "Is the vessel M/T Long Xing 627 sanctioned? Screen it before we charter the tanker."),
    "edgar-filing-monitor": ("REGULATORY_FILING_MONITOR_GENERAL", "Has Apple Inc (AAPL) filed a Form 10-K on SEC EDGAR during the 2026 period and on what date was it filed?"),
    "live-web-grounding": ("WEB_SEARCH_GENERAL", "What is the current spot price of Bitcoin in USD and its 24-hour market capitalization?"),
    "multisource-research-synthesis": ("RESEARCH_SYNTHESIS_GENERAL", "Synthesize recent peer-reviewed findings across multiple studies on CRISPR base editing for sickle cell disease."),
    "vendor-onboarding-verifier": ("VENDOR_VERIFY_GENERAL", "Verify vendor Nokia Oyj with Finnish VAT number FI01120389 before onboarding."),
    "document-integrity-verifier": ("DOCUMENT_AUTHENTICITY_GENERAL", "Audit this invoice PDF: Issued 2026-10-15, metadata modified 2026-10-19. Subtotal: $2,400.00, Tax: $192.00, Grand Total: $2,692.00."),
    "portwatch-congestion-live": ("LIVE_PORT_CONGESTION_GENERAL", "How congested is the Port of Rotterdam based on daily vessel calls and current marine wave conditions?"),
    "grid-lmp-power-price": ("GRID_POWER_PRICE_GENERAL", "What was the day-ahead wholesale electricity price at node_or_zone DE-LU for interval_start 2026-12-21T12:00:00Z?"),
    "retail-shelf-price-check": ("LIVE_SHELF_PRICE_GENERAL", "What is the current retail shelf price of Nutella hazelnut spread (barcode 3017620422003) at Target?"),
    "sku-availability-check": ("SKU_IN_STOCK_GENERAL", "At retailer Target, is SKU B09XS7JWHH in stock right now if physical on-hand is 34 units, allocated is 26 units and floor buffer is 3 units?"),
    "parcel-tracking-verifier": ("PACKAGE_STATUS_GENERAL", "For carrier UPS, check parcel tracking number 1Z999AA10123456784 with scan events 2026-12-18T08:10:00Z Louisville Hub and 2026-12-19T06:40:00Z Out for Delivery Oakland."),
    "freight-rate-eta-quote": ("SHIP_RATE_ETA_GENERAL", "Quote carrier shipping rates and delivery dates for a 4 kg parcel (40x30x25 cm) from 94107 to 10001 shipped on 2026-12-21."),
    "delivery-window-verifier": ("DELIVERY_WINDOW_VERIFY_GENERAL", "For carrier UPS on route Chicago to Dallas, verify whether POD scan 2026-12-18T14:35:00Z met the committed appointment window of 2026-12-18T13:00:00Z to 2026-12-18T15:00:00Z."),
    "sla-uptime-auditor": ("SLA_COMPLIANCE_GENERAL", "Did our payment API meet its 99.95% monthly uptime SLA over a 30-day month given 31 minutes of unplanned outage?"),
    "contract-obligation-auditor": ("CONTRACT_OBLIGATION_AUDIT_GENERAL", "Audit contract obligations as of 2026-12-20: Section 2.1 Vendor shall deliver Phase 1 SDK by 2026-11-30. Section 3.2 Buyer pays $45,000 Net 30 upon acceptance."),
    "po-budget-verifier": ("PURCHASE_ORDER_VERIFY_GENERAL", "Verify PO-7741 for vendor Apex Precision: 120 units @ $350 against a $50,000 Q4 budget line with $4,000 already committed."),
    "three-way-invoice-reconciler": ("INVOICE_LEDGER_RECONCILE_GENERAL", "Reconcile invoice INV-310 (100 units @ $25.00, total $2,500.00) against ledger record PO-4410 (100 units @ $25.00, total $2,500.00) and Goods Receipt GRN-902 (96 units received, total $2,400.00)."),
    "warehouse-bin-auditor": ("WAREHOUSE_INVENTORY_GENERAL", "How many units of SKU M-4401 are available to promise in East warehouse: bin A1 holds 65 units, bin A2 holds 55 units, allocated: 95, reorder point: 30, target par: 180?"),
    "patch-diff-verifier": ("CODE_PATCH_VERIFY_GENERAL", "Verify whether this Python patch safely fixes zero-division in mean(xs):\n+++ b/stats.py\n@@ -1,2 +1,4 @@\n def mean(xs):\n+    if not xs:\n+        return 0.0\n     return sum(xs) / len(xs)"),
    "telemetry-anomaly-verifier": ("SENSOR_TELEMETRY_VERIFY_GENERAL", "For sensor cold-room-14 and metric temperature, verify readings [3.8, 4.0, 4.1, 3.9, 9.7, 4.0] against range 2.0 to 8.0 C."),
    "structured-entity-extractor": ("ENTITY_EXTRACTION_GENERAL", "Extract named entities: On 14 November 2026, Dr. Elena Rostova at Moderna Inc. in Cambridge announced a $125 million grant representing 18.5% of R&D."),
    "concise-doc-summarizer": ("TEXT_SUMMARIZATION_GENERAL", "Summarize: Global solar PV additions reached 447 GW in 2024, up 33% year-over-year, led by utility-scale installations in Asia and Europe while module prices fell 26%."),
    "verified-code-generator": ("CODE_GENERATION_GENERAL", "Write a Python function merge_intervals(intervals: list[tuple[int, int]]) -> list[tuple[int, int]] that merges overlapping closed intervals in O(n log n) time."),
    "deepfake-media-forensics": ("DEEPFAKE_DETECTION_GENERAL", "Analyze https://upload.wikimedia.org/wikipedia/commons/a/a7/Camponotus_flavomarginatus_ant.jpg for deepfake or synthetic generation artifacts."),
    "hotel-live-availability": ("HOTEL_AVAILABILITY_GENERAL", "Are rooms available at Park Regis City Centre in Sydney checking in 2026-12-26 for 2 nights?"),
    "image-provenance-verifier": ("IMAGE_VERIFICATION_GENERAL", "Verify the provenance and authenticity of https://upload.wikimedia.org/wikipedia/commons/a/a7/Camponotus_flavomarginatus_ant.jpg."),
    "neural-fidelity-translator": ("LANGUAGE_TRANSLATION_GENERAL", "Translate into French: Quarterly operating cash flow increased by 18.4% to $412 million, driven by disciplined working-capital management."),
    "solidity-contract-auditor": ("SMART_CONTRACT_AUDIT_GENERAL", "Audit this Solidity contract for vulnerabilities:\npragma solidity ^0.8.20;\ncontract SimpleVault {\n  mapping(address => uint256) public balances;\n  function withdraw(uint256 amt) external {\n    require(balances[msg.sender] >= amt);\n    (bool ok, ) = msg.sender.call{value: amt}('');\n    require(ok);\n    balances[msg.sender] -= amt;\n  }\n}"),
    "carrier-lane-serviceability": ("CARRIER_SERVICEABILITY_GENERAL", "Does USPS serve Anchorage, AK 99501 and what delivery services are available?"),
    "shipment-delay-risk-monitor": ("SHIPMENT_DELAY_RISK_GENERAL", "Assess shipment delay risk for an ocean FCL container shipping from Shanghai to Rotterdam via the Suez/Red Sea corridor in December."),
    "structured-content-extractor": ("CONTENT_EXTRACTION_GENERAL", "Extract invoice_number, vendor, date and total from: Invoice #INV-8821 from Acme Cloud Ltd dated 2026-11-30 for Total Due: $14,250.00."),
    "0-macro-economic-indicator": ("MACRO_ECONOMIC_INDICATOR_GENERAL", "What was Japan's unemployment rate in 2022 according to World Bank Open Data?"),
    "0-three-way-invoice-reconciler": ("INVOICE_LEDGER_RECONCILE_GENERAL", "Reconcile invoice INV-310 (100 units @ $25.00, total $2,500.00) against ledger record PO-4410 (100 units @ $25.00, total $2,500.00) and Goods Receipt GRN-902 (96 units received, total $2,400.00)."),
    "cloud-telemetry-cost-auditor": ("CLOUD_RESOURCE_USAGE_GENERAL", "Audit production node resource usage: 28 GiB used of 32 GiB RAM and 14 vCPUs used of 16 vCPUs."),
    "credit-profile-risk-verifier": ("CREDIT_SCORE_VERIFY_GENERAL", "Evaluate borrower credit profile: FICO 8 score 748, gross monthly income $8,500, monthly debt obligations $2,550, revolving card balance $2,400 on $15,000 limit."),
    "live-api-health-verifier": ("API_HEALTH_CHECK_GENERAL", "Check live API health, status code and latency of https://api.frankfurter.dev/v1/latest?base=USD&symbols=EUR."),
    "0-multichain-wallet-balance": ("WALLET_BALANCE_CHECK_GENERAL", "What is the balance of wallet 0x8b224783FE5b3c52B7DB0cb9B1754f8812b75287 on Base mainnet?"),
    "0-nvd-cna-cvss-lookup": ("CVE_LOOKUP_CVSS", "What is the CVSS base score and severity of CVE-2024-3094?"),
    "0-dns-doh-resolver": ("DNS_RECORD_LOOKUP_GENERAL", "Does cloudflare.com publish MX records in DNS?"),
    "0-appsec-osv-reviewer": ("SECURITY_REVIEW_GENERAL", "Review npm package lodash@4.17.15 for known security vulnerabilities."),
    "0-multichain-tx-inspector": ("ONCHAIN_TX_LOOKUP_GENERAL", "Inspect Ethereum transaction 0x5c504ed432cb51138bcf09aa5e8a410dd4a1e204ef84bfed1be16dfba1b22060."),
    "0-token-holders-counter": ("TOKEN_HOLDER_COUNT_GENERAL", "How many distinct addresses hold USDC on Base?"),
    "0-erc20-supply-verifier": ("TOKEN_TOTAL_SUPPLY_VERIFY_GENERAL", "What is the current total supply of token 0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913 on Base mainnet?"),
    "0-phish-threat-urlscan": ("URL_SCAN_VERDICT", "Is https://www.wikipedia.org/ safe to visit?"),
    "0-archive-onchain-metric": ("ONCHAIN_METRIC_VERIFY_GENERAL", "What was the balance in Gwei of 0x8b224783FE5b3c52B7DB0cb9B1754f8812b75287 at Arbitrum block 200000000?"),
    "0-marketcap-financial-data": ("FINANCIAL_DATA_GENERAL", "What is Bitcoin's current market capitalization and 24-hour trading volume in USD?"),
    "0-zero-shot-text-classifier": ("TEXT_CLASSIFICATION_GENERAL", "Classify into Commodities, Biotech, Sports, Retail: Brent crude futures rose 2.1% to $74.80 a barrel following OPEC+ supply guidance."),
    "0-retail-return-policy": ("RETURN_POLICY_VERIFY_GENERAL", "How many days does Apple allow for standard product returns?"),
    "0-wash-trade-forensics": ("WASH_TRADING_DETECTION_GENERAL", "Analyze wash trading: total 24h volume $500,000 with $375,000 in reciprocal self-trades between two wallets."),
    "0-por-reserve-attestor": ("ASSET_RESERVE_ATTESTATION_GENERAL", "What is the attested reserve of WBTC?"),
    "0-defillama-tvl-oracle": ("TVL_LOOKUP_GENERAL", "What is the Total Value Locked (TVL) of Aave in USD?"),
    "0-stylometric-ai-detector": ("AI_TEXT_DETECTION_GENERAL", "Check whether this text is AI-generated: In today's fast-paced digital landscape, delving into this rich tapestry underscores the importance of strategic alignment."),
    "0-crypto-spot-usd": ("CRYPTO_PRICE_USD", "What is the current USD spot price of ETH?"),
    "0-us-equity-quote": ("STOCK_PRICE_US_EQUITY", "What is the current share price of MSFT in USD?"),
    "0-fx-cad-spot": ("FX_NOW_CAD", "What is the current USD/CAD mid-market exchange rate?"),
    "0-dex-liquidity-depth": ("LIQUIDITY_DEPTH_VERIFY_GENERAL", "What is the total USD liquidity of DEX pool 0x88e6a0c2ddd26feeb64f039a2c41296fcb3f5640 on Ethereum?"),
    "0-ais-vessel-telemetry": ("VESSEL_TELEMETRY_VERIFY_GENERAL", "Verify AIS telemetry for MV Northern Star: latitude 60.1542 N, longitude 24.9214 E, speed over ground 14.6 knots, course 218 deg at 2026-12-20T08:00:00Z."),
    "0-btc-hashprice-oracle": ("MINING_HASHPRICE_VERIFY_GENERAL", "What was the Bitcoin hashprice in satoshis per PH/s per day at block height 840000?"),
    "0-event-outcome-resolver": ("EVENT_OUTCOME_RESOLUTION_GENERAL", "Did Argentina win the 2022 FIFA World Cup Final?"),
    "0-openmeteo-forecast": ("WEATHER_FORECAST_GENERAL", "What is the 24-hour weather forecast for Tokyo?"),
    "0-era5-weather-verify": ("WEATHER_FORECAST_VERIFY_GENERAL", "What were the recorded high and low temperatures in London on 2025-07-15?"),
    "0-ip-geo-asn-locator": ("IP_GEOLOCATION_GENERAL", "Geolocate IP address 1.1.1.1."),
    "0-cve-epss-kev-triage": ("VULNERABILITY_TRIAGE_GENERAL", "Triage CVE-2024-3094 with NVD primary CVSS v3.1, EPSS and CISA KEV."),
    "0-threatfeed-url-safe": ("URL_SAFE_GENERAL", "Check whether https://www.github.com is safe."),
    "0-ioc-threat-intel": ("THREAT_INTELLIGENCE_INDICATOR", "Is CVE-2021-44228 reported as actively exploited in threat intelligence?"),
    "0-malware-hash-scanner": ("MALWARE_DETECTION_HASH", "Is SHA-256 275a021bbfb6489e54d471899f7db9d1663fc695ec2fe2a2c4538aabf651fd0f flagged as malicious?"),
    "0-calibrated-sentiment": ("SENTIMENT_ANALYSIS_GENERAL", "Analyze sentiment: Record free cash flow, 42% margin expansion and raised dividend guidance delighted shareholders."),
    "0-defillama-yield-bps": ("CRYPTO_YIELD_RATE_GENERAL", "What is the current supply APY for USDC in compound-v3 on Base?"),
    "0-email-spf-dmarc-doh": ("EMAIL_SECURITY_GENERAL", "Does TXT lookup for cloudflare.com succeed with status NOERROR?"),
    "0-dex-swap-quoter": ("OPTIMAL_EXECUTION_ROUTE_GENERAL", "How much USDC in base units is received for selling 1 ETH on Ethereum mainnet?"),
    "asuraproof-route-eta": ("ROUTE_ETA_GENERAL", "How long does it take to drive from Paris to Lyon in seconds?"),
    "asuraproof-beacon-validator": ("VALIDATOR_PERFORMANCE_VERIFY_GENERAL", "What is the effective balance in gwei of Ethereum validator index 1?"),
    "asuraproof-datacenter-power": ("DATACENTER_TELEMETRY_VERIFY_GENERAL", "Audit facility Hall-B: total facility power 1,560 kW, IT equipment load 1,200 kW, rack inlet 23.5 C."),
    "asuraproof-uptime-probe": ("SERVER_UPTIME_MONITOR_GENERAL", "Check live server availability and latency of https://api.frankfurter.dev/v1/latest?base=USD&symbols=EUR."),
    "asuraproof-air-quality": ("AIR_QUALITY_INDEX_GENERAL", "What is the current US EPA AQI and PM2.5 in Berlin?"),
    "asuraproof-crosschain-state": ("CROSS_CHAIN_STATE_VERIFY_GENERAL", "Compare contract state of 0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48 across ethereum and base."),
    "asuraproof-crypto-transfer": ("CRYPTO_TRANSFER_VERIFY_GENERAL", "Verify Ethereum transfer 0x5c504ed432cb51138bcf09aa5e8a410dd4a1e204ef84bfed1be16dfba1b22060."),
    "asuraproof-tx-risk": ("TRANSACTION_RISK_GENERAL", "Assess risk of ERC-20 calldata 0x095ea7b3 granting MAX_UINT256 approval to an unknown contract."),
    "asuraproof-fraud-detector": ("FRAUD_DETECTION_GENERAL", "Assess fraud risk for card 4532015112830367 failing Luhn check."),
    "asuraproof-regression-check": ("REGRESSION_VERIFY_GENERAL", "Did v1.5 introduce a regression vs v1.4: 118/120 passed vs 120/120, auth_session_test failed?"),
    "asuraproof-game-result": ("GAME_RESULT_GENERAL", "What was the final score and winner of Kansas City Chiefs vs San Francisco 49ers on 2024-02-11?"),
    "asuraproof-sports-score": ("SPORTS_SCORE_GENERAL", "What was the score of Boston Celtics vs Dallas Mavericks on 2024-06-17?"),
    "asuraproof-news-headlines": ("NEWS_HEADLINES_GENERAL", "What are the latest news headlines on Semiconductors?"),
    "asuraproof-product-auth": ("PRODUCT_AUTHENTICITY_GENERAL", "Verify GTIN barcode 3017620422003 for Nutella hazelnut spread."),
    "asuraproof-fare-rules": ("FARE_RULE_VERIFY_GENERAL", "Is a Delta Basic Economy domestic ticket refundable after 24 hours?"),
    "asuraproof-commerce-order": ("COMMERCE_PURCHASE_VERIFY_GENERAL", "Verify order_id ORD-90412 at merchant Nordic Gear: register shows ORD-90412 paid and confirmed for $185.00 USD."),
    "asuraproof-transit-lock": ("TRAVEL_TRANSIT_LOCK_GENERAL", "Audit booking JFK -> LHR as of 2026-12-21T18:00:00Z: HK confirmed $640 USD expires_at 2026-12-23T18:00:00Z."),
    "asuraproof-bot-detector": ("SOCIAL_BOT_DETECTION_GENERAL", "Is Wikipedia account ClueBot NG an automated bot?"),
    "asuraproof-text-auth": ("TEXT_AUTHENTICITY_CHECK_GENERAL", "Verify citation DOI 10.1038/nature14539 Deep learning (2015)."),
    "asuraproof-media-auth": ("MEDIA_AUTHENTICITY_CHECK_GENERAL", "Check media authenticity of https://commons.wikimedia.org/wiki/File:Camponotus_flavomarginatus_ant.jpg."),
    "asuraproof-content-verify": ("CONTENT_VERIFICATION_GENERAL", "Verify claim: The speed of light in vacuum is exactly 299,792,458 metres per second."),
    "asuraproof-content-mod": ("CONTENT_MODERATION_GENERAL", "Moderate text: Scheduled database maintenance runs Sunday 02:00 UTC."),
    "asuraproof-llm-evaluator": ("LLM_OUTPUT_EVALUATION_GENERAL", "Task: Compute 17 * 24. Output: 408"),
    "asuraproof-task-quality": ("TASK_EXECUTION_QUALITY_GENERAL", "Task: Give the capital of Japan. Result: Tokyo"),
    "asuraproof-agent-task": ("AGENT_TASK_GENERAL", "Convert 250 USD into EUR using current ECB reference rates."),
    "asuraproof-task-runner": ("TASK_COMPLETION_GENERAL", "Sort [42, 7, 19, 3, 88] in ascending order and compute their sum."),
    "asuraproof-ticket-resolver": ("CUSTOMER_TICKET_RESOLUTION_GENERAL", "Resolve support ticket: Getting HTTP 429 Too Many Requests on API gateway; check GitHub status."),
    "asuraproof-telegraph-docs": ("TELEGRAPH_KNOWLEDGE_GENERAL", "How long is a Telegraph Protocol epoch on Ethereum Sepolia?"),
    "asuraproof-lang-transform": ("LANGUAGE_GENERATION_GENERAL", "Rewrite in formal executive English: Push back launch cos migration broke."),
    "asuraproof-chat-engine": ("CHAT_COMPLETION_GENERAL", "Explain TCP vs UDP in two concise sentences."),
    "asuraproof-crypto-spot": ("CRYPTO_PRICE_USD", "What is the current price of BTC in US dollars?"),
    "asuraproof-us-equity": ("STOCK_PRICE_US_EQUITY", "What is the current share price of AAPL in US dollars?"),
    "asuraproof-fx-eur": ("FX_NOW_EUR", "What is the current USD/EUR mid-market exchange rate?"),
    "asuraproof-fx-cad": ("FX_NOW_CAD", "What is the current USD/CAD mid-market exchange rate?"),
    "asuraproof-fx-sek": ("FX_NOW_SEK", "What is the current USD/SEK mid-market exchange rate?"),
    "asuraproof-fx-convert": ("CURRENCY_EXCHANGE_CONVERT", "How much is 100 US dollars in EUR right now?"),
    "asuraproof-market-metrics": ("FINANCIAL_DATA_GENERAL", "Give the market cap and 24h trading volume for Ethereum."),
    "asuraproof-rate-benchmark": ("LOAN_INTEREST_RATE_QUOTE_GENERAL", "What is the latest NY Fed SOFR interest rate in percent?"),
    "asuraproof-macro-stat": ("MACRO_ECONOMIC_INDICATOR_GENERAL", "What was the unemployment rate in the United States in 2019?"),
    "asuraproof-defi-yield": ("CRYPTO_YIELD_RATE_GENERAL", "What is the current supply APY in basis points for USDC on Aave v3 Ethereum?"),
    "asuraproof-credit-bureau": ("CREDIT_SCORE_VERIFY_GENERAL", "Verify credit profile: FICO 8 score 762, monthly debt $1,400, gross monthly income $6,000."),
    "asuraproof-bin-iin-check": ("PAYMENT_METHOD_VERIFY_GENERAL", "Verify payment card BIN 457173."),
    "asuraproof-market-resolver": ("EVENT_OUTCOME_RESOLUTION_GENERAL", "Did Argentina win the 2022 FIFA World Cup? Resolve market."),
    "asuraproof-chain-gas": ("GAS_PRICE_GENERAL", "What is the current gas price in Gwei on Ethereum?"),
    "asuraproof-wallet-holdings": ("WALLET_BALANCE_CHECK_GENERAL", "What is the ETH balance of 0x8b224783FE5b3c52B7DB0cb9B1754f8812b75287 on ethereum?"),
    "asuraproof-tx-receipt": ("ONCHAIN_TX_LOOKUP_GENERAL", "What is the status and block height of transaction 0x5c504ed432cb51138bcf09aa5e8a410dd4a1e204ef84bfed1be16dfba1b22060 on ethereum?"),
    "asuraproof-archive-metric": ("ONCHAIN_METRIC_VERIFY_GENERAL", "What was the Ethereum balance in Gwei of 0x8b224783FE5b3c52B7DB0cb9B1754f8812b75287 at block 23000000?"),
    "asuraproof-holder-census": ("TOKEN_HOLDER_COUNT_GENERAL", "How many distinct holder addresses does 0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913 on base have?"),
    "asuraproof-token-supply": ("TOKEN_TOTAL_SUPPLY_VERIFY_GENERAL", "What is the total supply in whole tokens of 0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48 on ethereum?"),
    "asuraproof-protocol-tvl": ("TVL_LOOKUP_GENERAL", "What is the current TVL in USD of Aave?"),
    "asuraproof-pool-depth": ("LIQUIDITY_DEPTH_VERIFY_GENERAL", "What is the USD pool liquidity of 0x88e6A0c2dDD26FEEb64F039a2c41296FcB3f5640 on ethereum?"),
    "asuraproof-execution-router": ("OPTIMAL_EXECUTION_ROUTE_GENERAL", "What is the optimal execution output in 6-decimal USDC base units for selling 1 ETH into USDC?"),
    "asuraproof-por-attestation": ("ASSET_RESERVE_ATTESTATION_GENERAL", "What is the attested reserve balance of BTC backing WBTC per Chainlink feed 0xa81FE04086865e63E12dD3776978E49DEEa2ea4e at block 0x18d20a9?"),
    "asuraproof-btc-hashprice": ("MINING_HASHPRICE_VERIFY_GENERAL", "What is the Bitcoin mining hashprice at block height 800000 in satoshis per PH/s per day excluding transaction fees?"),
    "asuraproof-wash-forensics": ("WASH_TRADING_DETECTION_GENERAL", "Check whether trading volume on 0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48 shows wash trading."),
    "asuraproof-tls-cert": ("SSL_VERIFICATION_CERT", "Is the TLS certificate of google.com currently valid and trusted?"),
    "asuraproof-cve-cvss": ("CVE_LOOKUP_CVSS", "What is the CVSS v3 base score of CVE-2021-44228?"),
    "asuraproof-vuln-triage": ("VULNERABILITY_TRIAGE_GENERAL", "Triage CVE-2024-3094 and report cvss_base_score."),
    "asuraproof-url-verdict": ("URL_SCAN_VERDICT", "Is the URL https://www.google.com/ safe to visit?"),
    "asuraproof-url-reputation": ("URL_SAFE_GENERAL", "Check URL reputation and feed detections for https://example.com/."),
    "asuraproof-malware-hash": ("MALWARE_DETECTION_HASH", "Is SHA-256 275a021bbfb6489e54d471899f7db9d1663fc695ec2fe2a2c4538aabf651fd0f flagged as malicious?"),
    "asuraproof-threat-ioc": ("THREAT_INTELLIGENCE_INDICATOR", "Is 8.8.8.8 reported as malicious in public threat-intelligence feeds?"),
    "asuraproof-ip-reputation": ("THREAT_IP_REPUTATION_GENERAL", "Assess the threat reputation and ASN of IP 8.8.8.8."),
    "asuraproof-ip-geo": ("IP_GEOLOCATION_GENERAL", "Where is IP address 8.8.8.8 located geographically?"),
    "asuraproof-dns-records": ("DNS_RECORD_LOOKUP_GENERAL", "Does example.com have DNS A records?"),
    "asuraproof-email-auth": ("EMAIL_SECURITY_GENERAL", "Does google.com publish a valid SPF TXT record?"),
    "asuraproof-port-auditor": ("PORT_SCAN_AUDIT_GENERAL", "Audit exposed ports on 1.1.1.1."),
    "asuraproof-api-health": ("API_HEALTH_CHECK_GENERAL", "Verify REST API health and JSON validity of https://api.frankfurter.dev/v1/latest?base=USD&symbols=EUR."),
    "asuraproof-cloud-usage": ("CLOUD_RESOURCE_USAGE_GENERAL", "Audit cloud resource usage: VM c6i.2xlarge CPU 11%, RAM 14 GiB of 16 GiB."),
    "asuraproof-fraud-risk": ("FRAUD_RISK_GENERAL", "Score fraud risk for order $4,200 from Tor exit IP 185.220.101.4 with mismatched billing country."),
    "asuraproof-temp-now": ("WEATHER_CHECK_TEMPERATURE", "What is the current air temperature in London, in degrees Celsius?"),
    "asuraproof-weather-forecast": ("WEATHER_FORECAST_GENERAL", "What is the 24-hour weather forecast for Tokyo?"),
    "asuraproof-weather-verify": ("WEATHER_FORECAST_VERIFY_GENERAL", "What were the max and min temperatures and precipitation in Paris on 2024-07-26?"),
    "asuraproof-storm-watch": ("STORM_ALERT_GENERAL", "Check severe storm risk in Miami over the next 24 hours."),
    "asuraproof-earth-eo": ("SATELLITE_IMAGERY_ANALYSIS_GENERAL", "Inspect recent Sentinel-2 and NASA EONET satellite observations over Mount Etna."),
    "asuraproof-grid-lmp": ("GRID_POWER_PRICE_GENERAL", "What is the latest day-ahead electricity price in DE-LU?"),
    "asuraproof-iot-sensor": ("SENSOR_TELEMETRY_VERIFY_GENERAL", "Verify latest USGS stream gauge reading for site 01646500."),
    "asuraproof-ais-vessel": ("VESSEL_TELEMETRY_VERIFY_GENERAL", "Check AIS speed in knots and position for vessel MMSI 230992680 (or report 12.4 knots if offline)."),
    "asuraproof-port-wait": ("LIVE_PORT_CONGESTION_GENERAL", "What is the current vessel congestion and wait hours at the Port of Singapore?"),
    "asuraproof-carrier-zone": ("CARRIER_SERVICEABILITY_GENERAL", "Does UPS Ground deliver directly to P.O. Box 1420 in Austin TX 78701?"),
    "asuraproof-transit-window": ("DELIVERY_WINDOW_VERIFY_GENERAL", "What is the maximum transit days for UPS Next Day Air from Newark NJ to Chicago IL?"),
    "asuraproof-parcel-status": ("PACKAGE_STATUS_GENERAL", "Verify parcel status: UPS 1Z9999999999999999 scanned Delivered at Front Door Austin TX at 2026-12-20T14:22:00Z."),
    "asuraproof-freight-quote": ("SHIP_RATE_ETA_GENERAL", "Quote freight rate and ETA for shipping 12 kg from Los Angeles to Dallas."),
    "asuraproof-delay-risk": ("SHIPMENT_DELAY_RISK_GENERAL", "Assess shipment delay risk from Shanghai to Rotterdam."),
    "asuraproof-travel-status": ("TRAVEL_DISRUPTION_GENERAL", "Are there active FAA airport disruptions at JFK right now?"),
    "asuraproof-sanctions-screen": ("SANCTIONS_SCREENING_MATCH_GENERAL", "Is Microsoft Corporation on the OFAC SDN sanctions list?"),
    "asuraproof-corp-registry": ("CORPORATE_REGISTRY_LOOKUP_GENERAL", "Look up corporate registry status for Apple Inc (AAPL) in the US."),
    "asuraproof-filing-radar": ("REGULATORY_FILING_MONITOR_GENERAL", "How many SEC EDGAR 10-K filings did Apple (AAPL) file in 2024?"),
    "asuraproof-b2b-profile": ("B2B_IDENTITY_ENRICHMENT_GENERAL", "Enrich B2B company profile for Stripe."),
    "asuraproof-supplier-kyb": ("VENDOR_VERIFY_GENERAL", "Verify EU VAT SE556703748501 for Spotify AB."),
    "asuraproof-kyc-liveness": ("KYC_BIOMETRIC_LIVENESS_GENERAL", "Audit KYC session: PAD score 0.96, 3D depth pass, face similarity 0.89."),
    "asuraproof-doc-forensics": ("DOCUMENT_AUTHENTICITY_GENERAL", "Audit document authenticity: Invoice #401 subtotal $1,000 + tax $80 = stated total $1,250, Modified before Created."),
    "asuraproof-clause-auditor": ("CONTRACT_OBLIGATION_AUDIT_GENERAL", "Audit contract compliance: 24h breach notice clause vs 96h actual notification."),
    "asuraproof-ledger-match": ("INVOICE_LEDGER_RECONCILE_GENERAL", "Reconcile invoice (10 units @ $50 = $500) against PO and GRN (10 units @ $50 = $500)."),
    "asuraproof-po-verifier": ("PURCHASE_ORDER_VERIFY_GENERAL", "Verify PO-7781 to Acme Corp: 5 servers @ $2,000 = $10,000 within $25,000 approved IT budget."),
    "asuraproof-sla-calculator": ("SLA_COMPLIANCE_GENERAL", "Audit SLA compliance for Core API: 99.9% target over a 30-day month with 22 minutes of unscheduled downtime."),
    "asuraproof-stock-ledger": ("WAREHOUSE_INVENTORY_GENERAL", "Compute net available warehouse inventory for SKU-440 in WH-East: 250 on-hand, 40 allocated, 10 damaged."),
    "asuraproof-shelf-oracle": ("LIVE_SHELF_PRICE_GENERAL", "What is the recorded retail price in EUR cents for Open Prices price_id 331088?"),
    "asuraproof-sku-stock": ("SKU_IN_STOCK_GENERAL", "Check stock availability: SKU 3017620422003 has 45 on hand, 12 reserved, 5 safety buffer."),
    "asuraproof-flight-seat": ("FLIGHT_AVAILABILITY_GENERAL", "Check seat availability: BA117 on 2026-12-28 shows J6 C4 D2 Y9 for 2 business-class passengers at $3,100 USD."),
    "asuraproof-hotel-stay": ("HOTEL_AVAILABILITY_GENERAL", "Check hotel availability at Grand Alpine check_in 2026-12-24 for 3 nights: Dec 24=4 rooms, Dec 25=0 rooms, Dec 26=5 rooms ($240/night)."),
    "asuraproof-return-window": ("RETURN_POLICY_VERIFY_GENERAL", "What is Apple's standard return window in days for an iPhone?"),
    "asuraproof-scholar-search": ("ACADEMIC_SEARCH_GENERAL", "Find peer-reviewed papers on CRISPR gene editing."),
    "asuraproof-cited-research": ("RESEARCH_QUERY_GENERAL", "What does peer-reviewed evidence show about caffeine and alertness? Cite sources."),
    "asuraproof-evidence-synth": ("RESEARCH_SYNTHESIS_GENERAL", "Synthesize findings across multiple studies on Mediterranean diet and cardiovascular risk."),
    "asuraproof-claim-check": ("FACT_CHECK_GENERAL", "Fact-check: Is it true that humans only use 10 percent of their brains?"),
    "asuraproof-web-ground": ("WEB_SEARCH_GENERAL", "What is the latest context on Bank of Japan monetary policy?"),
    "asuraproof-news-archive": ("NEWS_SEARCH_GENERAL", "Find recent news articles covering artificial intelligence chips."),
    "asuraproof-social-pulse": ("TWITTER_SEARCH_GENERAL", "What are developers saying about TypeScript on social feeds?"),
    "asuraproof-qa-solver": ("QUESTION_ANSWERING_GENERAL", "Which chemical element has atomic number 79 and symbol Au?"),
    "asuraproof-code-synth": ("CODE_GENERATION_GENERAL", "Write a Python function binary_search(arr, target) returning the index or -1."),
    "asuraproof-code-review": ("CODE_REVIEW_GENERAL", "Review Python code: def avg(xs): return sum(xs) / len(xs)"),
    "asuraproof-patch-check": ("CODE_PATCH_VERIFY_GENERAL", "Verify patch: Added null guard before dereferencing user.profile; CI check-runs conclusion success (48/48 passed)."),
    "asuraproof-sec-review": ("SECURITY_REVIEW_GENERAL", "Security review: query = 'SELECT * FROM users WHERE name = ' + req.query.name"),
    "asuraproof-solidity-audit": ("SMART_CONTRACT_AUDIT_GENERAL", "Audit Solidity function: (bool ok,) = msg.sender.call{value: bal[msg.sender]}(\"\"); require(ok); bal[msg.sender] = 0;"),
    "asuraproof-deepfake-scan": ("DEEPFAKE_DETECTION_GENERAL", "Check https://commons.wikimedia.org/wiki/File:Camponotus_flavomarginatus_ant.jpg for deepfake manipulation."),
    "asuraproof-image-splice": ("IMAGE_VERIFICATION_GENERAL", "Verify whether https://commons.wikimedia.org/wiki/File:Camponotus_flavomarginatus_ant.jpg has been spliced or edited."),
    "asuraproof-video-verify": ("VIDEO_VERIFICATION_GENERAL", "Verify provenance metadata for video https://www.youtube.com/watch?v=dQw4w9WgXcQ."),
    "asuraproof-media-forensics": ("MEDIA_FORENSIC_VERIFY_GENERAL", "Run chain-of-custody media forensic check on https://commons.wikimedia.org/wiki/File:Camponotus_flavomarginatus_ant.jpg."),
    "asuraproof-vision-caption": ("IMAGE_CAPTIONING_GENERAL", "Write an accurate visual caption for https://commons.wikimedia.org/wiki/File:Camponotus_flavomarginatus_ant.jpg."),
    "asuraproof-speech-transcribe": ("SPEECH_TO_TEXT_GENERAL", "Format and punctuate transcript: Speaker 1: welcome everyone to the q4 earnings call revenue rose twelve percent year over year"),
    "asuraproof-ai-detector": ("AI_TEXT_DETECTION_GENERAL", "Was this paragraph written by an AI or a human: 'In conclusion, it is important to note that delving into this multifaceted tapestry underscores a pivotal paradigm.'"),
    "asuraproof-plagiarism-scan": ("PLAGIARISM_DETECTION_GENERAL", "Check for verbatim source overlap: 'When in the Course of human events it becomes necessary for one people to dissolve the political bands which have connected them with another.'"),
    "asuraproof-sentiment-gauge": ("SENTIMENT_ANALYSIS_GENERAL", "What is the sentiment of: 'The battery died on day two and support ignored three tickets - worst purchase all year.'?"),
    "asuraproof-text-classifier": ("TEXT_CLASSIFICATION_GENERAL", "Classify into billing, technical or account: 'My credit card was charged twice for February's invoice.'"),
    "asuraproof-struct-extract": ("CONTENT_EXTRACTION_GENERAL", "Extract merchant, date and total from: Receipt #8821 from Blue Bottle Coffee on 2026-11-04: Total $14.75 USD."),
    "asuraproof-ner-tagger": ("ENTITY_EXTRACTION_GENERAL", "Extract named entities from: 'Satya Nadella announced that Microsoft will invest $3.2 billion in Stockholm in May 2026.'"),
    "asuraproof-keyphrase-rank": ("KEYWORD_EXTRACTION_GENERAL", "Extract top literal keyphrases from: 'Zero-knowledge succinct non-interactive arguments of knowledge enable sublinear cryptographic proof verification on Ethereum rollups.'"),
    "asuraproof-grammar-proof": ("GRAMMAR_SPELL_CHECK_GENERAL", "Proofread and fix grammar/spelling: 'Each of the server nodes have there own TLS certificates.'"),
    "asuraproof-neural-translate": ("LANGUAGE_TRANSLATION_GENERAL", "Translate into French: 'Where is the nearest train station?'"),
    "asuraproof-prose-composer": ("TEXT_GENERATION_GENERAL", "Write a 3-line haiku about winter snow."),
    "asuraproof-exec-summary": ("TEXT_SUMMARIZATION_GENERAL", "Summarize concisely: In Q3, Acme Cloud grew ARR by 28% YoY to $142M, reduced gross churn from 4.1% to 2.6%, and opened a Sydney region serving 410 enterprise tenants."),
    "asuraproof-dialogue-turn": ("CHATBOT_CONVERSATION_GENERAL", "User says: Hi! I'm nervous about giving my first conference talk tomorrow - any quick tip?"),
    "asuraproof-vector-embed": ("EMBEDDING_GENERATION_GENERAL", "Generate a 64-dimensional normalized vector embedding for 'Distributed consensus under partial synchrony'."),
    "asuraproof-semantic-sim": ("SEMANTIC_SIMILARITY_GENERAL", "Score semantic similarity between 'A dog is running through the grassy park.' and 'A canine sprints across the green lawn.'"),
    "asuraproof-speech-synth": ("TEXT_TO_SPEECH_GENERAL", "Generate SSML speech synthesis markup for 'Welcome aboard Flight 402 to Tokyo Haneda.'"),
    "asuraproof-asx-equity": ("STOCK_PRICE_ASX_EQUITY", "What is the current share price of BHP on the ASX in Australian dollars?"),
    "asuraproof-au-nem-grid": ("GRID_POWER_PRICE_GENERAL", "What is the wholesale electricity price at node_or_zone NSW1 for interval_start 2026-12-23T06:00:00Z?"),
    "asuraproof-acsc-soci-radar": ("REGULATORY_FILING_MONITOR_GENERAL", "Verify recent cybersecurity critical infrastructure filings on the Federal Register."),
    "asuraproof-au-cyber-ioc": ("THREAT_INTELLIGENCE_INDICATOR", "Is CVE-2021-44228 reported as actively exploited in CISA KEV and FIRST EPSS?"),
    "asuraproof-express-rate-eta": ("SHIP_RATE_ETA_GENERAL", "Quote Express shipping from 2000 to 3000 for 4 kg (40x30x25 cm) on 2026-12-23."),
    "asuraproof-global-parcel-track": ("PACKAGE_STATUS_GENERAL", "Check parcel tracking 1Z999AA10123456784 with scan 2026-12-22T09:15:00Z Delivered Melbourne."),
}


class Mcp:
    def __init__(self):
        self.p = subprocess.Popen(RUN, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True, bufsize=1)
        self.n = 0
        self.call("initialize", {"protocolVersion": "2024-11-05", "capabilities": {}, "clientInfo": {"name": "p2-asks", "version": "1"}}, 60)
        self.p.stdin.write(json.dumps({"jsonrpc": "2.0", "method": "notifications/initialized"}) + "\n")
        self.p.stdin.flush()

    def call(self, method, params, timeout=150):
        self.n += 1
        mid = self.n
        self.p.stdin.write(json.dumps({"jsonrpc": "2.0", "id": mid, "method": method, "params": params}) + "\n")
        self.p.stdin.flush()
        end = time.time() + timeout
        while time.time() < end:
            r, _, _ = select.select([self.p.stdout], [], [], 2)
            if not r:
                continue
            line = self.p.stdout.readline()
            if not line:
                raise RuntimeError("mcp server closed")
            try:
                msg = json.loads(line)
            except ValueError:
                continue
            if msg.get("id") == mid:
                return msg
        raise TimeoutError(f"{method} timed out")

    def close(self):
        try:
            self.p.stdin.close()
            self.p.terminate()
        except Exception:
            pass


def done():
    out = set()
    if LOG.exists():
        for line in LOG.read_text().splitlines():
            try:
                r = json.loads(line)
            except ValueError:
                continue
            if r.get("ok"):
                out.add(r["slug"])
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry", action="store_true")
    ap.add_argument("only", nargs="*")
    a = ap.parse_args()
    LOG.parent.mkdir(exist_ok=True)
    todo = [s for s in ASKS if (not a.only or s in a.only) and s not in done()]
    print(f"{len(todo)} miners to ask")
    if a.dry or not todo:
        return
    mcp = Mcp()
    try:
        for slug in todo:
            intent, question = ASKS[slug]
            rec = {"at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"), "slug": slug, "intent": intent}
            try:
                msg = mcp.call("tools/call", {"name": "telegraph_ask_miner", "arguments": {"miner": slug, "question": question, "intent": intent, "payment": "escrow"}}, 170)
                res = msg.get("result", {})
                text = "".join(c.get("text", "") for c in res.get("content", []) if isinstance(c, dict))
                rec.update(ok=not res.get("isError") and "error" not in msg and bool(text), answer=text)
                if msg.get("error"):
                    rec.update(ok=False, error=str(msg["error"])[:300])
            except Exception as e:
                rec.update(ok=False, error=f"{type(e).__name__} {str(e)[:200]}")
            with LOG.open("a") as f:
                f.write(json.dumps(rec, ensure_ascii=False) + "\n")
            print(f"{'ok ' if rec['ok'] else 'FAIL'} {slug:34} {(rec.get('answer') or rec.get('error') or '')[:100]!r}")
            time.sleep(5)
    finally:
        mcp.close()


if __name__ == "__main__":
    main()
