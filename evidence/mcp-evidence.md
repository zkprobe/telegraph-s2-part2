# MCP evidence

One real request per service through Telegraph MCP (`telegraph_ask_miner`, escrow rail), the way a consumer calls it, with the payment receipt the node returned. Time is UTC.

| Time | Service | Intent | Request | Cost | Receipt hash | Settled in epoch |
|---|---|---|---|---|---|---|
| 2026-12-18 03:27:33 | pubmed-paper-search | ACADEMIC_SEARCH_GENERAL | Find recent peer-reviewed papers on GLP-1 receptor agonists and cardiovascular outcomes. | 0.01 USD | `0x0ac0c03c256fa5dc...` | 215 |
| 2026-12-18 03:27:51 | arxiv-preprint-search | ACADEMIC_SEARCH_GENERAL | Find the top 3 papers on state space models for long sequence modeling. | 0.01 USD | `0x5ed5e58a751ac8ae...` | 215 |
| 2026-12-18 03:28:10 | clinical-trials-research | RESEARCH_QUERY_GENERAL | Which phase 3 trials of tirzepatide in heart failure are currently recruiting and who sponsors them? | 0.01 USD | `0x30adbbb4af2ffb69...` | 215 |
| 2026-12-18 03:28:29 | fda-drug-research | RESEARCH_QUERY_GENERAL | What are the boxed warnings and the most reported adverse events for ciprofloxacin? | 0.01 USD | `0x02de1db47939782d...` | 215 |
| 2026-12-18 03:28:53 | who-health-statistics-research | RESEARCH_QUERY_GENERAL | What was the maternal mortality ratio in Bangladesh in 2020 according to WHO? | 0.01 USD | `0xd8ff9ef5c4e5d75b...` | 215 |
| 2026-12-18 03:29:11 | wikipedia-fact-check | FACT_CHECK_GENERAL | Is it true that Napoleon Bonaparte was unusually short for his time? | 0.01 USD | `0x437af5daccea1202...` | 215 |
| 2026-12-18 03:29:32 | pubmed-fact-check | FACT_CHECK_GENERAL | Is it true that antibiotics are effective against the common cold? | 0.01 USD | `0x7c760bea6b14786a...` | 215 |
| 2026-12-18 03:29:51 | wikipedia-question-answering | QUESTION_ANSWERING_GENERAL | Who proposed the theory of continental drift and in which year did he publish it? | 0.01 USD | `0xa03d25be3c18a0cb...` | 215 |
| 2026-12-18 03:30:06 | european-company-registers | CORPORATE_REGISTRY_LOOKUP_GENERAL | What is the registration number and status of Orkla ASA in Norway? | 0.01 USD | `0x0495870963caa9c5...` | 215 |
| 2026-12-18 03:30:24 | wikidata-company-profile | B2B_IDENTITY_ENRICHMENT_GENERAL | Give me the company profile for adyen.com: headquarters, industry and employees. | 0.01 USD | `0x9a7e3ea65824afd7...` | 215 |
| 2026-12-18 03:30:37 | google-news-headlines | NEWS_SEARCH_GENERAL | What is the latest news on the James Webb Space Telescope? | 0.01 USD | `0xfd86a5b175cb486f...` | 215 |
| 2026-12-18 03:31:06 | code-review-static-scan | CODE_REVIEW_GENERAL | Review this Python function for bugs: (code in the log) | 0.01 USD | `0x6d29ff9b656d2648...` | 215 |
| 2026-12-18 15:59:41 | official-sanctions-screen | SANCTIONS_SCREENING_MATCH_GENERAL | Is the carrier Mahan Air on the OFAC SDN list? Screen it before we pay the freight invoice. | 0.01 USD | `0x0848f60bf72822f8...` | 219 |
| 2026-12-18 16:04:38 | official-sanctions-check | SANCTIONS_SCREENING_MATCH_GENERAL | Is the Russian bank Sberbank on the OFAC SDN list? Screen it before we open the account. | 0.01 USD | `0x2bb1a76c83bf847d...` | 219 |
| 2026-12-20 01:45:44 | document-integrity-verifier | DOCUMENT_AUTHENTICITY_GENERAL | Audit this invoice PDF: Issued 2026-10-15, metadata modified 2026-10-19. Subtotal: $2,400.00, Tax: $192.00, Gr | 0.01 USD | `0xab9e7861e1b685a3...` | 231 |
| 2026-12-20 01:46:04 | warehouse-bin-auditor | WAREHOUSE_INVENTORY_GENERAL | How many units of SKU M-4401 are available to promise in East warehouse: bin A1 holds 65 units, bin A2 holds 5 | 0.01 USD | `0xc08980504bb2ce32...` | 231 |
| 2026-12-20 15:59:22 | 0-official-sanctions-check | SANCTIONS_SCREENING_MATCH_GENERAL | Is the vessel M/T Long Xing 627 sanctioned? Screen it before we charter the tanker. | 0.01 USD | `0x83270f06db24d689...` | 235 |
| 2026-12-20 15:59:41 | vendor-onboarding-verifier | VENDOR_VERIFY_GENERAL | Verify vendor Nokia Oyj with Finnish VAT number FI01120389 before onboarding. | 0.01 USD | `0xd4c950bbccdac878...` | 235 |
| 2026-12-20 16:04:29 | sla-uptime-auditor | SLA_COMPLIANCE_GENERAL | Did our payment API meet its 99.95% monthly uptime SLA over a 30-day month given 31 minutes of unplanned outag | 0.01 USD | `0xa0122a75a8d6ffb6...` | 235 |
| 2026-12-20 16:05:23 | retail-shelf-price-check | LIVE_SHELF_PRICE_GENERAL | What is the current retail shelf price of Nutella hazelnut spread (barcode 3017620422003) at Target? | 0.01 USD | `0x9472c1928e1ca332...` | 235 |
| 2026-12-20 19:23:54 | three-way-invoice-reconciler | INVOICE_LEDGER_RECONCILE_GENERAL | Reconcile invoice INV-310 (100 units @ $25.00, total $2,500.00) against ledger record PO-4410 (100 units @ $25 | 0.01 USD | `0x87cda2237b5bfff4...` | 236 |
| 2026-12-20 19:36:01 | solidity-contract-auditor | SMART_CONTRACT_AUDIT_GENERAL | Audit this Solidity contract for vulnerabilities: (code in the log) | 0.01 USD | `0xd29c91d15f1a45a3...` | 236 |
| 2026-12-20 21:32:14 | shipment-delay-risk-monitor | SHIPMENT_DELAY_RISK_GENERAL | Assess shipment delay risk for an ocean FCL container shipping from Shanghai to Rotterdam via the Suez/Red Sea | 0.01 USD | `0x6daaa7ca223ee709...` | 237 |
| 2026-12-20 22:15:24 | multisource-research-synthesis | RESEARCH_SYNTHESIS_GENERAL | Synthesize recent peer-reviewed findings across multiple studies on CRISPR base editing for sickle cell diseas | 0.01 USD | `0xf7e1657e46f91db9...` | 237 |
| 2026-12-20 22:16:44 | patch-diff-verifier | CODE_PATCH_VERIFY_GENERAL | Verify whether this Python patch safely fixes zero-division in mean(xs): (code in the log) | 0.01 USD | `0x1954c3cea49d7918...` | 237 |
| 2026-12-21 04:15:17 | live-web-grounding | WEB_SEARCH_GENERAL | What is the current spot price of Bitcoin in USD and its 24-hour market capitalization? | 0.01 USD | `0xba71448fea4ad43b...` | 239 |
| 2026-12-21 04:15:36 | portwatch-congestion-live | LIVE_PORT_CONGESTION_GENERAL | How congested is the Port of Rotterdam based on daily vessel calls and current marine wave conditions? | 0.01 USD | `0x0e503d36f5558e52...` | 239 |
| 2026-12-21 04:16:26 | freight-rate-eta-quote | SHIP_RATE_ETA_GENERAL | Quote carrier shipping rates and delivery dates for a 4 kg parcel (40x30x25 cm) from 94107 to 10001 shipped on | 0.01 USD | `0x78b8c7ea6f104f86...` | 239 |
| 2026-12-21 04:16:56 | contract-obligation-auditor | CONTRACT_OBLIGATION_AUDIT_GENERAL | Audit contract obligations as of 2026-12-20: Section 2.1 Vendor shall deliver Phase 1 SDK by 2026-11-30. Secti | 0.01 USD | `0xab7389bbd261ba2f...` | 239 |
| 2026-12-21 04:17:18 | po-budget-verifier | PURCHASE_ORDER_VERIFY_GENERAL | Verify PO-7741 for vendor Apex Precision: 120 units @ $350 against a $50,000 Q4 budget line with $4,000 alread | 0.01 USD | `0xbc9a7a3bad9cc6d4...` | 239 |
| 2026-12-21 04:18:00 | verified-code-generator | CODE_GENERATION_GENERAL | Write a Python function merge_intervals(intervals: list[tuple[int, int]]) -> list[tuple[int, int]] that merges | 0.01 USD | `0x2a17427db3f0b300...` | 239 |
| 2026-12-21 04:18:41 | carrier-lane-serviceability | CARRIER_SERVICEABILITY_GENERAL | Does USPS serve Anchorage, AK 99501 and what delivery services are available? | 0.01 USD | `0xf17876fce7c9965d...` | 239 |
| 2026-12-21 04:19:02 | 0-macro-economic-indicator | MACRO_ECONOMIC_INDICATOR_GENERAL | What was Japan's unemployment rate in 2022 according to World Bank Open Data? | 0.01 USD | `0x8751abddf60941f0...` | 239 |
| 2026-12-21 04:19:24 | cloud-telemetry-cost-auditor | CLOUD_RESOURCE_USAGE_GENERAL | Audit production node resource usage: 28 GiB used of 32 GiB RAM and 14 vCPUs used of 16 vCPUs. | 0.01 USD | `0x3f6983ffb5fdd685...` | 239 |
| 2026-12-21 12:16:49 | structured-content-extractor | CONTENT_EXTRACTION_GENERAL | Extract invoice_number, vendor, date and total from: Invoice #INV-8821 from Acme Cloud Ltd dated 2026-11-30 fo | 0.01 USD | `0x1f38162c7d34f15e...` | 242 |
| 2026-12-21 14:26:52 | neural-fidelity-translator | LANGUAGE_TRANSLATION_GENERAL | Translate into French: Quarterly operating cash flow increased by 18.4% to $412 million, driven by disciplined | 0.01 USD | `0x67132d87f508510b...` | 243 |
| 2026-12-21 14:30:00 | sku-availability-check | SKU_IN_STOCK_GENERAL | At retailer Target, is SKU B09XS7JWHH in stock right now if physical on-hand is 34 units, allocated is 26 unit | 0.01 USD | `0x28ef5741d8ce6971...` | 243 |
| 2026-12-21 14:30:36 | 0-three-way-invoice-reconciler | INVOICE_LEDGER_RECONCILE_GENERAL | Reconcile invoice INV-310 (100 units @ $25.00, total $2,500.00) against ledger record PO-4410 (100 units @ $25 | 0.01 USD | `0x5730b40c92ee0218...` | 243 |
| 2026-12-21 20:16:04 | structured-entity-extractor | ENTITY_EXTRACTION_GENERAL | Extract named entities: On 14 November 2026, Dr. Elena Rostova at Moderna Inc. in Cambridge announced a $125 m | 0.01 USD | `0x932c538526150ff4...` | 245 |
| 2026-12-21 20:16:43 | concise-doc-summarizer | TEXT_SUMMARIZATION_GENERAL | Summarize: Global solar PV additions reached 447 GW in 2024, up 33% year-over-year, led by utility-scale insta | 0.01 USD | `0x4fd98f907835fd0e...` | 245 |
| 2026-12-21 20:17:11 | image-provenance-verifier | IMAGE_VERIFICATION_GENERAL | Verify the provenance and authenticity of https://upload.wikimedia.org/wikipedia/commons/a/a7/Camponotus_flavo | 0.01 USD | `0x89036e622a802400...` | 245 |
| 2026-12-21 20:17:57 | credit-profile-risk-verifier | CREDIT_SCORE_VERIFY_GENERAL | Evaluate borrower credit profile: FICO 8 score 748, gross monthly income $8,500, monthly debt obligations $2,5 | 0.01 USD | `0xbb31a59f4aee6836...` | 245 |
| 2026-12-21 20:18:12 | live-api-health-verifier | API_HEALTH_CHECK_GENERAL | Check live API health, status code and latency of https://api.frankfurter.dev/v1/latest?base=USD&symbols=EUR. | 0.01 USD | `0xce97674b15c8b70a...` | 245 |
| 2026-12-21 20:18:42 | 0-nvd-cna-cvss-lookup | CVE_LOOKUP_CVSS | What is the CVSS base score and severity of CVE-2024-3094? | 0.01 USD | `0x19aecd5a0c88046e...` | 245 |
| 2026-12-21 20:18:54 | 0-dns-doh-resolver | DNS_RECORD_LOOKUP_GENERAL | Does cloudflare.com publish MX records in DNS? | 0.01 USD | `0xe53a8b74df0671d1...` | 245 |
| 2026-12-21 20:19:15 | 0-multichain-tx-inspector | ONCHAIN_TX_LOOKUP_GENERAL | Inspect Ethereum transaction 0x5c504ed432cb51138bcf09aa5e8a410dd4a1e204ef84bfed1be16dfba1b22060. | 0.01 USD | `0x332e7977ef313a5d...` | 245 |
| 2026-12-21 20:19:44 | 0-phish-threat-urlscan | URL_SCAN_VERDICT | Is https://www.wikipedia.org/ safe to visit? | 0.01 USD | `0x113532d7fdc2bef4...` | 245 |
| 2026-12-21 21:14:04 | grid-lmp-power-price | GRID_POWER_PRICE_GENERAL | What was the day-ahead wholesale electricity price at node_or_zone DE-LU for interval_start 2026-12-21T12:00:0 | 0.01 USD | `0x4aa38ec4b3247be2...` | 245 |
| 2026-12-21 21:14:38 | 0-erc20-supply-verifier | TOKEN_TOTAL_SUPPLY_VERIFY_GENERAL | What is the current total supply of token 0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913 on Base mainnet? | 0.01 USD | `0x4e6d16cb85b741c8...` | 245 |
| 2026-12-21 21:14:50 | 0-por-reserve-attestor | ASSET_RESERVE_ATTESTATION_GENERAL | What is the attested reserve of WBTC? | 0.01 USD | `0xca8dab5504d31e71...` | 245 |
| 2026-12-21 21:27:23 | 0-crypto-spot-usd | CRYPTO_PRICE_USD | What is the current USD spot price of ETH? | 0.01 USD | `0xeb78ef8ec6672c6b...` | 245 |
| 2026-12-21 21:28:30 | 0-us-equity-quote | STOCK_PRICE_US_EQUITY | What is the current share price of MSFT in USD? | 0.01 USD | `0x2f60e258495d7178...` | 245 |
| 2026-12-21 21:28:41 | 0-fx-cad-spot | FX_NOW_CAD | What is the current USD/CAD mid-market exchange rate? | 0.01 USD | `0x8e051e898ef7b842...` | 245 |
| 2026-12-21 21:36:32 | 0-multichain-wallet-balance | WALLET_BALANCE_CHECK_GENERAL | What is the balance of wallet 0x8b224783FE5b3c52B7DB0cb9B1754f8812b75287 on Base mainnet? | 0.01 USD | `0x5b83e6f65e8c601e...` | 245 |
| 2026-12-21 21:36:47 | 0-archive-onchain-metric | ONCHAIN_METRIC_VERIFY_GENERAL | What was the balance in Gwei of 0x8b224783FE5b3c52B7DB0cb9B1754f8812b75287 at Arbitrum block 200000000? | 0.01 USD | `0x1770104d8a1ebb6b...` | 245 |
| 2026-12-22 01:42:53 | asuraproof-bot-detector | SOCIAL_BOT_DETECTION_GENERAL | Is Wikipedia account ClueBot NG an automated bot? | 0.01 USD | `0xcd55887894a19b8e...` | 247 |
| 2026-12-22 16:19:57 | asuraproof-route-eta | ROUTE_ETA_GENERAL | How long does it take to drive from Paris to Lyon in seconds? | 0.01 USD | `0x5e9bd35e18f9708b...` | 250 |
| 2026-12-22 16:20:10 | asuraproof-beacon-validator | VALIDATOR_PERFORMANCE_VERIFY_GENERAL | What is the effective balance in gwei of Ethereum validator index 1? | 0.01 USD | `0xde930f7e6c754eac...` | 250 |
| 2026-12-22 16:20:21 | asuraproof-uptime-probe | SERVER_UPTIME_MONITOR_GENERAL | Check live server availability and latency of https://api.frankfurter.dev/v1/latest?base=USD&symbols=EUR. | 0.01 USD | `0x5eb3ec94f4c2fa3f...` | 250 |
| 2026-12-23 17:17:17 | 0-appsec-osv-reviewer | SECURITY_REVIEW_GENERAL | Review npm package lodash@4.17.15 for known security vulnerabilities. | 0.01 USD | `0x0aa74eac7be0d5ff...` | 259 |
| 2026-12-23 17:17:30 | 0-token-holders-counter | TOKEN_HOLDER_COUNT_GENERAL | How many distinct addresses hold USDC on Base? | 0.01 USD | `0x4262a8bee6773542...` | 259 |
| 2026-12-23 17:17:50 | 0-zero-shot-text-classifier | TEXT_CLASSIFICATION_GENERAL | Classify into Commodities, Biotech, Sports, Retail: Brent crude futures rose 2.1% to $74.80 a barrel following | 0.01 USD | `0x2a43a1c7b3b788bd...` | 259 |
| 2026-12-23 17:18:20 | 0-defillama-tvl-oracle | TVL_LOOKUP_GENERAL | What is the Total Value Locked (TVL) of Aave in USD? | 0.01 USD | `0x96b80b28736b5810...` | 259 |
| 2026-12-23 17:18:31 | 0-stylometric-ai-detector | AI_TEXT_DETECTION_GENERAL | Check whether this text is AI-generated: In today's fast-paced digital landscape, delving into this rich tapes | 0.01 USD | `0xec1d0e5fd1ba3d88...` | 259 |
| 2026-12-23 17:19:02 | 0-btc-hashprice-oracle | MINING_HASHPRICE_VERIFY_GENERAL | What was the Bitcoin hashprice in satoshis per PH/s per day at block height 840000? | 0.01 USD | `0xf296d04cf849d4b2...` | 259 |
| 2026-12-23 17:19:14 | 0-event-outcome-resolver | EVENT_OUTCOME_RESOLUTION_GENERAL | Did Argentina win the 2022 FIFA World Cup Final? | 0.01 USD | `0x43cfb3fb20905530...` | 259 |
| 2026-12-23 17:19:37 | 0-era5-weather-verify | WEATHER_FORECAST_VERIFY_GENERAL | What were the recorded high and low temperatures in London on 2025-07-15? | 0.01 USD | `0x130f02ef7891e239...` | 259 |
| 2026-12-23 17:19:54 | 0-ip-geo-asn-locator | IP_GEOLOCATION_GENERAL | Geolocate IP address 1.1.1.1. | 0.01 USD | `0x5d55223b67e75d8c...` | 259 |
| 2026-12-23 17:20:05 | 0-cve-epss-kev-triage | VULNERABILITY_TRIAGE_GENERAL | Triage CVE-2024-3094 with NVD primary CVSS v3.1, EPSS and CISA KEV. | 0.01 USD | `0xff900fccbdc86747...` | 259 |
| 2026-12-23 17:20:17 | 0-threatfeed-url-safe | URL_SAFE_GENERAL | Check whether https://www.github.com is safe. | 0.01 USD | `0x38c41ceffb9e11dd...` | 259 |
| 2026-12-23 17:20:30 | 0-ioc-threat-intel | THREAT_INTELLIGENCE_INDICATOR | Is CVE-2021-44228 reported as actively exploited in threat intelligence? | 0.01 USD | `0x8f7d946f5cb6edd6...` | 259 |
| 2026-12-23 17:20:54 | 0-defillama-yield-bps | CRYPTO_YIELD_RATE_GENERAL | What is the current supply APY for USDC in compound-v3 on Base? | 0.01 USD | `0x65d258cfe019b782...` | 259 |
| 2026-12-23 17:21:07 | 0-email-spf-dmarc-doh | EMAIL_SECURITY_GENERAL | Does TXT lookup for cloudflare.com succeed with status NOERROR? | 0.01 USD | `0xd71faf534b025073...` | 259 |
| 2026-12-23 17:21:25 | asuraproof-datacenter-power | DATACENTER_TELEMETRY_VERIFY_GENERAL | Audit facility Hall-B: total facility power 1,560 kW, IT equipment load 1,200 kW, rack inlet 23.5 C. | 0.01 USD | `0x82795c047fbaa5ec...` | 259 |
| 2026-12-23 17:21:39 | asuraproof-air-quality | AIR_QUALITY_INDEX_GENERAL | What is the current US EPA AQI and PM2.5 in Berlin? | 0.01 USD | `0x8732dd887b39e1b9...` | 259 |
| 2026-12-23 17:21:52 | asuraproof-crosschain-state | CROSS_CHAIN_STATE_VERIFY_GENERAL | Compare contract state of 0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48 across ethereum and base. | 0.01 USD | `0xf506cb143000361d...` | 259 |
| 2026-12-23 17:22:11 | asuraproof-crypto-transfer | CRYPTO_TRANSFER_VERIFY_GENERAL | Verify Ethereum transfer 0x5c504ed432cb51138bcf09aa5e8a410dd4a1e204ef84bfed1be16dfba1b22060. | 0.01 USD | `0x29caf65283879de3...` | 259 |
| 2026-12-23 17:22:29 | asuraproof-fraud-detector | FRAUD_DETECTION_GENERAL | Assess fraud risk for card 4532015112830367 failing Luhn check. | 0.01 USD | `0xb0403a4b451995f7...` | 259 |
| 2026-12-23 17:22:43 | asuraproof-regression-check | REGRESSION_VERIFY_GENERAL | Did v1.5 introduce a regression vs v1.4: 118/120 passed vs 120/120, auth_session_test failed? | 0.01 USD | `0x9ca2468602b8a27e...` | 259 |
| 2026-12-23 17:22:57 | asuraproof-game-result | GAME_RESULT_GENERAL | What was the final score and winner of Kansas City Chiefs vs San Francisco 49ers on 2024-02-11? | 0.01 USD | `0xb25d14aea752aac6...` | 259 |
| 2026-12-23 17:23:09 | asuraproof-sports-score | SPORTS_SCORE_GENERAL | What was the score of Boston Celtics vs Dallas Mavericks on 2024-06-17? | 0.01 USD | `0x4d39391260cbfed3...` | 259 |
| 2026-12-23 17:23:21 | asuraproof-news-headlines | NEWS_HEADLINES_GENERAL | What are the latest news headlines on Semiconductors? | 0.01 USD | `0x1468078c48b55f4c...` | 259 |
| 2026-12-23 17:23:31 | asuraproof-product-auth | PRODUCT_AUTHENTICITY_GENERAL | Verify GTIN barcode 3017620422003 for Nutella hazelnut spread. | 0.01 USD | `0xd1dadb20b76526a5...` | 259 |
| 2026-12-23 17:23:50 | asuraproof-fare-rules | FARE_RULE_VERIFY_GENERAL | Is a Delta Basic Economy domestic ticket refundable after 24 hours? | 0.01 USD | `0xa2a4e4fc5a8ecec3...` | 259 |
| 2026-12-23 17:24:11 | asuraproof-transit-lock | TRAVEL_TRANSIT_LOCK_GENERAL | Audit booking JFK -> LHR as of 2026-12-21T18:00:00Z: HK confirmed $640 USD expires_at 2026-12-23T18:00:00Z. | 0.01 USD | `0x72a7dfbf60b2f1ab...` | 259 |
| 2026-12-23 17:24:23 | asuraproof-text-auth | TEXT_AUTHENTICITY_CHECK_GENERAL | Verify citation DOI 10.1038/nature14539 Deep learning (2015). | 0.01 USD | `0x781fcb5e006422fe...` | 259 |
| 2026-12-23 17:24:43 | asuraproof-content-verify | CONTENT_VERIFICATION_GENERAL | Verify claim: The speed of light in vacuum is exactly 299,792,458 metres per second. | 0.01 USD | `0x49c5a8b9b4521612...` | 259 |
| 2026-12-23 17:24:59 | asuraproof-content-mod | CONTENT_MODERATION_GENERAL | Moderate text: Scheduled database maintenance runs Sunday 02:00 UTC. | 0.01 USD | `0x6bed311618283412...` | 259 |
| 2026-12-23 17:25:12 | asuraproof-llm-evaluator | LLM_OUTPUT_EVALUATION_GENERAL | Task: Compute 17 * 24. Output: 408 | 0.01 USD | `0x64081bc78f7ca92f...` | 259 |
| 2026-12-23 17:25:29 | asuraproof-task-quality | TASK_EXECUTION_QUALITY_GENERAL | Task: Give the capital of Japan. Result: Tokyo | 0.01 USD | `0x117aeb3173da9c48...` | 259 |
| 2026-12-23 17:25:44 | asuraproof-agent-task | AGENT_TASK_GENERAL | Convert 250 USD into EUR using current ECB reference rates. | 0.01 USD | `0x6362ba36733525b6...` | 259 |
| 2026-12-23 17:26:09 | asuraproof-ticket-resolver | CUSTOMER_TICKET_RESOLUTION_GENERAL | Resolve support ticket: Getting HTTP 429 Too Many Requests on API gateway; check GitHub status. | 0.01 USD | `0x40e95cde7a7a2766...` | 259 |
| 2026-12-23 17:26:28 | asuraproof-telegraph-docs | TELEGRAPH_KNOWLEDGE_GENERAL | How long is a Telegraph Protocol epoch on Ethereum Sepolia? | 0.01 USD | `0x17a7b6426bebe2f6...` | 259 |
| 2026-12-23 17:26:51 | asuraproof-chat-engine | CHAT_COMPLETION_GENERAL | Explain TCP vs UDP in two concise sentences. | 0.01 USD | `0xc0bb27fcf2b4d38d...` | 259 |
| 2026-12-23 17:27:11 | asuraproof-crypto-spot | CRYPTO_PRICE_USD | What is the current price of BTC in US dollars? | 0.01 USD | `0xd1f8dc7ecbb5f23f...` | 259 |
| 2026-12-23 17:27:23 | asuraproof-us-equity | STOCK_PRICE_US_EQUITY | What is the current share price of AAPL in US dollars? | 0.01 USD | `0x629b8231478a0cc4...` | 259 |
| 2026-12-23 17:27:36 | asuraproof-fx-eur | FX_NOW_EUR | What is the current USD/EUR mid-market exchange rate? | 0.01 USD | `0x8d66f53c206823ad...` | 259 |
| 2026-12-23 17:27:59 | asuraproof-fx-convert | CURRENCY_EXCHANGE_CONVERT | How much is 100 US dollars in EUR right now? | 0.01 USD | `0x2eea38922618ec88...` | 259 |
| 2026-12-23 17:28:25 | asuraproof-macro-stat | MACRO_ECONOMIC_INDICATOR_GENERAL | What was the unemployment rate in the United States in 2019? | 0.01 USD | `0x2d1dd3257b1bce57...` | 259 |
| 2026-12-23 17:29:16 | asuraproof-wallet-holdings | WALLET_BALANCE_CHECK_GENERAL | What is the ETH balance of 0x8b224783FE5b3c52B7DB0cb9B1754f8812b75287 on ethereum? | 0.01 USD | `0x600a63a41c9a7a2d...` | 259 |
| 2026-12-23 17:29:36 | asuraproof-archive-metric | ONCHAIN_METRIC_VERIFY_GENERAL | What was the Ethereum balance in Gwei of 0x8b224783FE5b3c52B7DB0cb9B1754f8812b75287 at block 23000000? | 0.01 USD | `0x2c233035129e8cbc...` | 259 |
| 2026-12-23 17:29:51 | asuraproof-holder-census | TOKEN_HOLDER_COUNT_GENERAL | How many distinct holder addresses does 0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913 on base have? | 0.01 USD | `0x34b890211c8b2bd6...` | 259 |
| 2026-12-23 17:30:04 | asuraproof-token-supply | TOKEN_TOTAL_SUPPLY_VERIFY_GENERAL | What is the total supply in whole tokens of 0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48 on ethereum? | 0.01 USD | `0x750d2d052f638b8b...` | 259 |
| 2026-12-23 17:30:25 | asuraproof-pool-depth | LIQUIDITY_DEPTH_VERIFY_GENERAL | What is the USD pool liquidity of 0x88e6A0c2dDD26FEEb64F039a2c41296FcB3f5640 on ethereum? | 0.01 USD | `0x44a6d40fce411fa7...` | 259 |
| 2026-12-23 17:31:14 | asuraproof-cve-cvss | CVE_LOOKUP_CVSS | What is the CVSS v3 base score of CVE-2021-44228? | 0.01 USD | `0x41d2edbecd340e61...` | 259 |
| 2026-12-23 17:31:25 | asuraproof-vuln-triage | VULNERABILITY_TRIAGE_GENERAL | Triage CVE-2024-3094 and report cvss_base_score. | 0.01 USD | `0xdb4a8cf2f2254de5...` | 259 |
| 2026-12-23 17:32:43 | asuraproof-api-health | API_HEALTH_CHECK_GENERAL | Verify REST API health and JSON validity of https://api.frankfurter.dev/v1/latest?base=USD&symbols=EUR. | 0.01 USD | `0x890d410c2d817ce4...` | 259 |
| 2026-12-23 17:32:59 | asuraproof-fraud-risk | FRAUD_RISK_GENERAL | Score fraud risk for order $4,200 from Tor exit IP 185.220.101.4 with mismatched billing country. | 0.01 USD | `0x1d1c9cba5322fecd...` | 259 |
| 2026-12-23 17:33:16 | asuraproof-temp-now | WEATHER_CHECK_TEMPERATURE | What is the current air temperature in London, in degrees Celsius? | 0.01 USD | `0xdee85350812a26d7...` | 259 |
| 2026-12-23 17:33:28 | asuraproof-weather-forecast | WEATHER_FORECAST_GENERAL | What is the 24-hour weather forecast for Tokyo? | 0.01 USD | `0x18f621f01ea90870...` | 259 |
| 2026-12-23 17:33:41 | asuraproof-weather-verify | WEATHER_FORECAST_VERIFY_GENERAL | What were the max and min temperatures and precipitation in Paris on 2024-07-26? | 0.01 USD | `0x0b6445446960a196...` | 259 |
| 2026-12-23 17:34:44 | asuraproof-transit-window | DELIVERY_WINDOW_VERIFY_GENERAL | What is the maximum transit days for UPS Next Day Air from Newark NJ to Chicago IL? | 0.01 USD | `0x89778b28b7c6789e...` | 259 |
| 2026-12-23 17:35:26 | asuraproof-sanctions-screen | SANCTIONS_SCREENING_MATCH_GENERAL | Is Microsoft Corporation on the OFAC SDN sanctions list? | 0.01 USD | `0x83ddee83a097531b...` | 259 |
| 2026-12-23 17:35:57 | asuraproof-corp-registry | CORPORATE_REGISTRY_LOOKUP_GENERAL | Look up corporate registry status for Apple Inc (AAPL) in the US. | 0.01 USD | `0xbcaf4cd801e7b265...` | 259 |
| 2026-12-23 17:36:08 | asuraproof-filing-radar | REGULATORY_FILING_MONITOR_GENERAL | How many SEC EDGAR 10-K filings did Apple (AAPL) file in 2024? | 0.01 USD | `0x5e4d7e4609d9231d...` | 259 |
| 2026-12-23 17:36:26 | asuraproof-supplier-kyb | VENDOR_VERIFY_GENERAL | Verify EU VAT SE556703748501 for Spotify AB. | 0.01 USD | `0x8fd0f89690d6823f...` | 259 |
| 2026-12-23 17:37:02 | asuraproof-ledger-match | INVOICE_LEDGER_RECONCILE_GENERAL | Reconcile invoice (10 units @ $50 = $500) against PO and GRN (10 units @ $50 = $500). | 0.01 USD | `0x20cd23e9c19da220...` | 259 |
| 2026-12-23 17:37:16 | asuraproof-po-verifier | PURCHASE_ORDER_VERIFY_GENERAL | Verify PO-7781 to Acme Corp: 5 servers @ $2,000 = $10,000 within $25,000 approved IT budget. | 0.01 USD | `0x3986e581e11d38ce...` | 259 |
| 2026-12-23 17:37:36 | asuraproof-stock-ledger | WAREHOUSE_INVENTORY_GENERAL | Compute net available warehouse inventory for SKU-440 in WH-East: 250 on-hand, 40 allocated, 10 damaged. | 0.01 USD | `0x5daab0e043809ffd...` | 259 |
| 2026-12-23 17:38:22 | asuraproof-scholar-search | ACADEMIC_SEARCH_GENERAL | Find peer-reviewed papers on CRISPR gene editing. | 0.01 USD | `0x743b0f1b1029075c...` | 259 |
| 2026-12-23 17:38:41 | asuraproof-cited-research | RESEARCH_QUERY_GENERAL | What does peer-reviewed evidence show about caffeine and alertness? Cite sources. | 0.01 USD | `0x4a132c7b42c4265d...` | 259 |
| 2026-12-23 17:38:57 | asuraproof-evidence-synth | RESEARCH_SYNTHESIS_GENERAL | Synthesize findings across multiple studies on Mediterranean diet and cardiovascular risk. | 0.01 USD | `0xad7e8a92945d7608...` | 259 |
| 2026-12-23 17:39:12 | asuraproof-claim-check | FACT_CHECK_GENERAL | Fact-check: Is it true that humans only use 10 percent of their brains? | 0.01 USD | `0x5929a75f004b6262...` | 259 |
| 2026-12-23 17:39:28 | asuraproof-web-ground | WEB_SEARCH_GENERAL | What is the latest context on Bank of Japan monetary policy? | 0.01 USD | `0xea2ea5355627cffb...` | 259 |
| 2026-12-23 17:39:48 | asuraproof-social-pulse | TWITTER_SEARCH_GENERAL | What are developers saying about TypeScript on social feeds? | 0.01 USD | `0xce54b6abf6eace5a...` | 259 |
| 2026-12-23 17:40:03 | asuraproof-qa-solver | QUESTION_ANSWERING_GENERAL | Which chemical element has atomic number 79 and symbol Au? | 0.01 USD | `0xb42823598ab0ece3...` | 259 |
| 2026-12-23 17:40:27 | asuraproof-code-review | CODE_REVIEW_GENERAL | Review Python code: def avg(xs): return sum(xs) / len(xs) | 0.01 USD | `0x6941ddca42c821ea...` | 259 |
| 2026-12-23 17:40:40 | asuraproof-patch-check | CODE_PATCH_VERIFY_GENERAL | Verify patch: Added null guard before dereferencing user.profile; CI check-runs conclusion success (48/48 pass | 0.01 USD | `0x945702a432d224d4...` | 259 |
| 2026-12-23 17:41:01 | asuraproof-solidity-audit | SMART_CONTRACT_AUDIT_GENERAL | Audit Solidity function: (bool ok,) = msg.sender.call{value: bal[msg.sender]}(""); require(ok); bal[msg.sender | 0.01 USD | `0x396b41889cc8e8a3...` | 259 |
| 2026-12-23 17:41:48 | asuraproof-speech-transcribe | SPEECH_TO_TEXT_GENERAL | Format and punctuate transcript: Speaker 1: welcome everyone to the q4 earnings call revenue rose twelve perce | 0.01 USD | `0x4276fbe38cf9b228...` | 259 |
| 2026-12-23 17:42:10 | asuraproof-plagiarism-scan | PLAGIARISM_DETECTION_GENERAL | Check for verbatim source overlap: 'When in the Course of human events it becomes necessary for one people to  | 0.01 USD | `0xade0e12d066dc653...` | 259 |
| 2026-12-23 17:43:04 | asuraproof-neural-translate | LANGUAGE_TRANSLATION_GENERAL | Translate into French: 'Where is the nearest train station?' | 0.01 USD | `0xce53272371bdb911...` | 259 |
| 2026-12-24 01:04:41 | 0-dex-liquidity-depth | LIQUIDITY_DEPTH_VERIFY_GENERAL | What is the total USD liquidity of DEX pool 0x88e6a0c2ddd26feeb64f039a2c41296fcb3f5640 on Ethereum? | 0.01 USD | `0x6a936bb27c10635f...` | 261 |
| 2026-12-24 01:05:35 | asuraproof-commerce-order | COMMERCE_PURCHASE_VERIFY_GENERAL | Verify order_id ORD-90412 at merchant Nordic Gear: register shows ORD-90412 paid and confirmed for $185.00 USD | 0.01 USD | `0xee8bbe3e6adeda4c...` | 261 |
| 2026-12-24 01:06:23 | asuraproof-market-metrics | FINANCIAL_DATA_GENERAL | Give the market cap and 24h trading volume for Ethereum. | 0.01 USD | `0x8b9b50e64d7b19af...` | 261 |
| 2026-12-24 01:06:53 | asuraproof-credit-bureau | CREDIT_SCORE_VERIFY_GENERAL | Verify credit profile: FICO 8 score 762, monthly debt $1,400, gross monthly income $6,000. | 0.01 USD | `0x70c032fb25c2cefe...` | 261 |
| 2026-12-24 01:07:14 | asuraproof-market-resolver | EVENT_OUTCOME_RESOLUTION_GENERAL | Did Argentina win the 2022 FIFA World Cup? Resolve market. | 0.01 USD | `0xb008bf5b54b450fd...` | 261 |
| 2026-12-24 01:07:28 | asuraproof-chain-gas | GAS_PRICE_GENERAL | What is the current gas price in Gwei on Ethereum? | 0.01 USD | `0x446b95503631a570...` | 261 |
| 2026-12-24 01:07:44 | asuraproof-protocol-tvl | TVL_LOOKUP_GENERAL | What is the current TVL in USD of Aave? | 0.01 USD | `0x87ba910cda778bc7...` | 261 |
| 2026-12-24 01:08:08 | asuraproof-btc-hashprice | MINING_HASHPRICE_VERIFY_GENERAL | What is the Bitcoin mining hashprice at block height 800000 in satoshis per PH/s per day excluding transaction | 0.01 USD | `0x5d52a2f4cc52a761...` | 261 |
| 2026-12-24 01:08:17 | asuraproof-wash-forensics | WASH_TRADING_DETECTION_GENERAL | Check whether trading volume on 0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48 shows wash trading. | 0.01 USD | `0xc33a3dceb4f6aecd...` | 261 |
| 2026-12-24 01:08:55 | asuraproof-malware-hash | MALWARE_DETECTION_HASH | Is SHA-256 275a021bbfb6489e54d471899f7db9d1663fc695ec2fe2a2c4538aabf651fd0f flagged as malicious? | 0.01 USD | `0xe6da4498f1c9a3e6...` | 261 |
| 2026-12-24 01:09:08 | asuraproof-threat-ioc | THREAT_INTELLIGENCE_INDICATOR | Is 8.8.8.8 reported as malicious in public threat-intelligence feeds? | 0.01 USD | `0xc3fcdf8b798e747f...` | 261 |
| 2026-12-24 01:09:17 | asuraproof-ip-reputation | THREAT_IP_REPUTATION_GENERAL | Assess the threat reputation and ASN of IP 8.8.8.8. | 0.01 USD | `0x7365806f2c2f6c80...` | 261 |
| 2026-12-24 01:09:30 | asuraproof-ip-geo | IP_GEOLOCATION_GENERAL | Where is IP address 8.8.8.8 located geographically? | 0.01 USD | `0x85ed2afb4fe8b21a...` | 261 |
| 2026-12-24 01:09:40 | asuraproof-dns-records | DNS_RECORD_LOOKUP_GENERAL | Does example.com have DNS A records? | 0.01 USD | `0x0e99d4acb7db3f7a...` | 261 |
| 2026-12-24 01:09:50 | asuraproof-email-auth | EMAIL_SECURITY_GENERAL | Does google.com publish a valid SPF TXT record? | 0.01 USD | `0x8630cfdf1b68b4d2...` | 261 |
| 2026-12-24 01:10:00 | asuraproof-port-auditor | PORT_SCAN_AUDIT_GENERAL | Audit exposed ports on 1.1.1.1. | 0.01 USD | `0xf0043ca7a89e3819...` | 261 |
| 2026-12-24 01:10:21 | asuraproof-storm-watch | STORM_ALERT_GENERAL | Check severe storm risk in Miami over the next 24 hours. | 0.01 USD | `0x34d3df38a491fe76...` | 261 |
| 2026-12-24 01:10:34 | asuraproof-earth-eo | SATELLITE_IMAGERY_ANALYSIS_GENERAL | Inspect recent Sentinel-2 and NASA EONET satellite observations over Mount Etna. | 0.01 USD | `0xcdbb6aa3dc8aea35...` | 261 |
| 2026-12-24 01:11:12 | asuraproof-port-wait | LIVE_PORT_CONGESTION_GENERAL | What is the current vessel congestion and wait hours at the Port of Singapore? | 0.01 USD | `0x194d40a9a7167051...` | 261 |
| 2026-12-24 01:11:25 | asuraproof-carrier-zone | CARRIER_SERVICEABILITY_GENERAL | Does UPS Ground deliver directly to P.O. Box 1420 in Austin TX 78701? | 0.01 USD | `0x248acdde59e3b967...` | 261 |
| 2026-12-24 01:11:39 | asuraproof-parcel-status | PACKAGE_STATUS_GENERAL | Verify parcel status: UPS 1Z9999999999999999 scanned Delivered at Front Door Austin TX at 2026-12-20T14:22:00Z | 0.01 USD | `0x0c46d6b7c8516fc1...` | 261 |
| 2026-12-24 01:12:13 | asuraproof-b2b-profile | B2B_IDENTITY_ENRICHMENT_GENERAL | Enrich B2B company profile for Stripe. | 0.01 USD | `0x5071742efcbb0364...` | 261 |
| 2026-12-24 01:12:35 | asuraproof-doc-forensics | DOCUMENT_AUTHENTICITY_GENERAL | Audit document authenticity: Invoice #401 subtotal $1,000 + tax $80 = stated total $1,250, Modified before Cre | 0.01 USD | `0xfa1223cbd92de5b0...` | 261 |
| 2026-12-24 01:12:55 | asuraproof-sla-calculator | SLA_COMPLIANCE_GENERAL | Audit SLA compliance for Core API: 99.9% target over a 30-day month with 22 minutes of unscheduled downtime. | 0.01 USD | `0x63b0e9c81def247e...` | 261 |
| 2026-12-24 01:13:41 | asuraproof-news-archive | NEWS_SEARCH_GENERAL | Find recent news articles covering artificial intelligence chips. | 0.01 USD | `0x412e8597d714fe12...` | 261 |
| 2026-12-24 01:14:01 | asuraproof-code-synth | CODE_GENERATION_GENERAL | Write a Python function binary_search(arr, target) returning the index or -1. | 0.01 USD | `0xaddbbbc8d8e2c0b0...` | 261 |
| 2026-12-24 01:14:28 | asuraproof-image-splice | IMAGE_VERIFICATION_GENERAL | Verify whether https://commons.wikimedia.org/wiki/File:Camponotus_flavomarginatus_ant.jpg has been spliced or  | 0.01 USD | `0xa5465e7456bf05a0...` | 261 |
| 2026-12-24 01:14:44 | asuraproof-video-verify | VIDEO_VERIFICATION_GENERAL | Verify provenance metadata for video https://www.youtube.com/watch?v=dQw4w9WgXcQ. | 0.01 USD | `0x35e8bf7cb85385b2...` | 261 |
| 2026-12-24 01:14:59 | asuraproof-media-forensics | MEDIA_FORENSIC_VERIFY_GENERAL | Run chain-of-custody media forensic check on https://commons.wikimedia.org/wiki/File:Camponotus_flavomarginatu | 0.01 USD | `0x74e0c96eb1c5804e...` | 261 |
| 2026-12-24 01:15:17 | asuraproof-vision-caption | IMAGE_CAPTIONING_GENERAL | Write an accurate visual caption for https://commons.wikimedia.org/wiki/File:Camponotus_flavomarginatus_ant.jp | 0.01 USD | `0xe27cc5db4fe9f71d...` | 261 |
| 2026-12-24 01:15:40 | asuraproof-sentiment-gauge | SENTIMENT_ANALYSIS_GENERAL | What is the sentiment of: 'The battery died on day two and support ignored three tickets - worst purchase all  | 0.01 USD | `0x45ca94e0d77dd49f...` | 261 |
| 2026-12-24 01:16:01 | asuraproof-struct-extract | CONTENT_EXTRACTION_GENERAL | Extract merchant, date and total from: Receipt #8821 from Blue Bottle Coffee on 2026-11-04: Total $14.75 USD. | 0.01 USD | `0xdc3a59a1b3b93454...` | 261 |
| 2026-12-24 01:16:20 | asuraproof-keyphrase-rank | KEYWORD_EXTRACTION_GENERAL | Extract top literal keyphrases from: 'Zero-knowledge succinct non-interactive arguments of knowledge enable su | 0.01 USD | `0x3082685fd95157aa...` | 261 |
| 2026-12-24 01:16:33 | asuraproof-grammar-proof | GRAMMAR_SPELL_CHECK_GENERAL | Proofread and fix grammar/spelling: 'Each of the server nodes have there own TLS certificates.' | 0.01 USD | `0xdadf21d34f4f8cdd...` | 261 |
| 2026-12-24 01:16:45 | asuraproof-prose-composer | TEXT_GENERATION_GENERAL | Write a 3-line haiku about winter snow. | 0.01 USD | `0x96032f226c88fec3...` | 261 |
| 2026-12-24 01:17:04 | asuraproof-dialogue-turn | CHATBOT_CONVERSATION_GENERAL | User says: Hi! I'm nervous about giving my first conference talk tomorrow - any quick tip? | 0.01 USD | `0x303b60d692a4d0ee...` | 261 |
| 2026-12-24 01:17:24 | asuraproof-semantic-sim | SEMANTIC_SIMILARITY_GENERAL | Score semantic similarity between 'A dog is running through the grassy park.' and 'A canine sprints across the | 0.01 USD | `0xb1f05a32ff9e984f...` | 261 |
| 2026-12-24 08:05:07 | 0-ais-vessel-telemetry | VESSEL_TELEMETRY_VERIFY_GENERAL | Verify AIS telemetry for MV Northern Star: latitude 60.1542 N, longitude 24.9214 E, speed over ground 14.6 kno | 0.01 USD | `0x7e7ca5eff9532b96...` | 264 |
| 2026-12-24 08:06:18 | asuraproof-fx-cad | FX_NOW_CAD | What is the current USD/CAD mid-market exchange rate? | 0.01 USD | `0x5eaf8ee217801d43...` | 264 |
| 2026-12-24 08:06:29 | asuraproof-fx-sek | FX_NOW_SEK | What is the current USD/SEK mid-market exchange rate? | 0.01 USD | `0xacc396d83d3e1947...` | 264 |
| 2026-12-24 08:07:04 | asuraproof-tx-receipt | ONCHAIN_TX_LOOKUP_GENERAL | What is the status and block height of transaction 0x5c504ed432cb51138bcf09aa5e8a410dd4a1e204ef84bfed1be16dfba | 0.01 USD | `0xe30e506be91cda54...` | 264 |
| 2026-12-24 08:07:33 | asuraproof-tls-cert | SSL_VERIFICATION_CERT | Is the TLS certificate of google.com currently valid and trusted? | 0.01 USD | `0x2839894b08901353...` | 264 |
| 2026-12-24 08:07:44 | asuraproof-url-verdict | URL_SCAN_VERDICT | Is the URL https://www.google.com/ safe to visit? | 0.01 USD | `0xe7bb896e297bef7b...` | 264 |
| 2026-12-24 08:08:22 | asuraproof-ais-vessel | VESSEL_TELEMETRY_VERIFY_GENERAL | Check AIS speed in knots and position for vessel MMSI 230992680 (or report 12.4 knots if offline). | 0.01 USD | `0x4cf4196b2df2a772...` | 264 |
| 2026-12-24 08:10:08 | asuraproof-text-classifier | TEXT_CLASSIFICATION_GENERAL | Classify into billing, technical or account: 'My credit card was charged twice for February's invoice.' | 0.01 USD | `0x5304ab512c0f4991...` | 264 |
| 2026-12-24 08:11:11 | asuraproof-au-cyber-ioc | THREAT_INTELLIGENCE_INDICATOR | Is CVE-2021-44228 reported as actively exploited in CISA KEV and FIRST EPSS? | 0.01 USD | `0xe2c0aa29e3490075...` | 264 |
| 2026-12-28 11:37:27 | 0-openmeteo-forecast | WEATHER_FORECAST_GENERAL | What is the 24-hour weather forecast for Tokyo? | 0.01 USD | `0x78d4a5e40c85882f...` | 294 |
| 2026-12-28 11:37:41 | 0-malware-hash-scanner | MALWARE_DETECTION_HASH | Is SHA-256 275a021bbfb6489e54d471899f7db9d1663fc695ec2fe2a2c4538aabf651fd0f flagged as malicious? | 0.01 USD | `0xc23a331a3a712f7e...` | 294 |
| 2026-12-28 11:37:56 | 0-calibrated-sentiment | SENTIMENT_ANALYSIS_GENERAL | Analyze sentiment: Record free cash flow, 42% margin expansion and raised dividend guidance delighted sharehol | 0.01 USD | `0xe604511b24fa7823...` | 294 |
| 2026-12-28 11:38:34 | asuraproof-task-runner | TASK_COMPLETION_GENERAL | Sort [42, 7, 19, 3, 88] in ascending order and compute their sum. | 0.01 USD | `0xf983f81edc2f3b1b...` | 294 |
| 2026-12-28 11:38:50 | asuraproof-lang-transform | LANGUAGE_GENERATION_GENERAL | Rewrite in formal executive English: Push back launch cos migration broke. | 0.01 USD | `0x3e9e5c5dbeeb241c...` | 294 |
| 2026-12-28 11:39:26 | asuraproof-bin-iin-check | PAYMENT_METHOD_VERIFY_GENERAL | Verify payment card BIN 457173. | 0.01 USD | `0x6de98a6152e42f90...` | 294 |
| 2026-12-28 11:39:38 | asuraproof-execution-router | OPTIMAL_EXECUTION_ROUTE_GENERAL | What is the optimal execution output in 6-decimal USDC base units for selling 1 ETH into USDC? | 0.01 USD | `0x579ce2a2b7db52d3...` | 294 |
| 2026-12-28 11:39:59 | asuraproof-url-reputation | URL_SAFE_GENERAL | Check URL reputation and feed detections for https://example.com/. | 0.01 USD | `0x05baa49e662f8e58...` | 294 |
| 2026-12-28 11:40:16 | asuraproof-cloud-usage | CLOUD_RESOURCE_USAGE_GENERAL | Audit cloud resource usage: VM c6i.2xlarge CPU 11%, RAM 14 GiB of 16 GiB. | 0.01 USD | `0xe3c941a02745bbbf...` | 294 |
| 2026-12-28 11:40:52 | asuraproof-freight-quote | SHIP_RATE_ETA_GENERAL | Quote freight rate and ETA for shipping 12 kg from Los Angeles to Dallas. | 0.01 USD | `0xefda1010eb64d0cc...` | 294 |
| 2026-12-28 11:41:27 | asuraproof-kyc-liveness | KYC_BIOMETRIC_LIVENESS_GENERAL | Audit KYC session: PAD score 0.96, 3D depth pass, face similarity 0.89. | 0.01 USD | `0x5f94cec08c5b7cdb...` | 294 |
| 2026-12-28 11:42:03 | asuraproof-flight-seat | FLIGHT_AVAILABILITY_GENERAL | Check seat availability: BA117 on 2026-12-28 shows J6 C4 D2 Y9 for 2 business-class passengers at $3,100 USD. | 0.01 USD | `0x7c8041be94055b88...` | 294 |
| 2026-12-28 11:42:36 | asuraproof-deepfake-scan | DEEPFAKE_DETECTION_GENERAL | Check https://commons.wikimedia.org/wiki/File:Camponotus_flavomarginatus_ant.jpg for deepfake manipulation. | 0.01 USD | `0xc9aebf1c4d4d5c39...` | 294 |
| 2026-12-28 11:43:06 | asuraproof-ner-tagger | ENTITY_EXTRACTION_GENERAL | Extract named entities from: 'Satya Nadella announced that Microsoft will invest $3.2 billion in Stockholm in  | 0.01 USD | `0xfd19983c32107f5a...` | 294 |
| 2026-12-28 11:43:21 | asuraproof-exec-summary | TEXT_SUMMARIZATION_GENERAL | Summarize concisely: In Q3, Acme Cloud grew ARR by 28% YoY to $142M, reduced gross churn from 4.1% to 2.6% and | 0.01 USD | `0xc19ee0e2fa6f2196...` | 294 |
| 2026-12-28 11:43:36 | asuraproof-vector-embed | EMBEDDING_GENERATION_GENERAL | Generate a 64-dimensional normalized vector embedding for 'Distributed consensus under partial synchrony'. | 0.01 USD | `0xeea6ab9812df2246...` | 294 |
| 2026-12-28 11:43:47 | asuraproof-speech-synth | TEXT_TO_SPEECH_GENERAL | Generate SSML speech synthesis markup for 'Welcome aboard Flight 402 to Tokyo Haneda.' | 0.01 USD | `0x9ef687a6144ed3a4...` | 294 |
| 2026-12-28 11:44:02 | asuraproof-asx-equity | STOCK_PRICE_ASX_EQUITY | What is the current share price of BHP on the ASX in Australian dollars? | 0.01 USD | `0x187f7c19e70a0923...` | 294 |
| 2026-12-28 11:44:15 | asuraproof-au-nem-grid | GRID_POWER_PRICE_GENERAL | What is the wholesale electricity price at node_or_zone NSW1 for interval_start 2026-12-23T06:00:00Z? | 0.01 USD | `0xc550f96edf46375f...` | 294 |
| 2026-12-29 10:32:34 | asuraproof-ai-detector | AI_TEXT_DETECTION_GENERAL | Was this paragraph written by an AI or a human? (sample paragraph in mcp-receipts.json) | 0.01 USD | `0x790291d15e4aee50...` | 302 |

198 of 226 services answered with a receipt. The full answers, receipts and signal hashes are in [mcp-receipts.json](mcp-receipts.json): each `receipt_hash` is the node's own receipt for the payment (0.01 USD each, 1.98 USD in total).

## Multi-Intent Procurement & KYB Audit Agent

An autonomous four-stage compliance and disbursement agent (`tools/mcp_procurement_agent.py`) chains live Telegraph MCP escrow calls across `VENDOR_VERIFY_GENERAL`, `SANCTIONS_SCREENING_MATCH_GENERAL`, `CORPORATE_REGISTRY_LOOKUP_GENERAL` and `INVOICE_LEDGER_RECONCILE_GENERAL` before approving supplier payment. The verified four-stage execution dossier with all four cryptographic receipts is in [mcp-procurement-audit.json](mcp-procurement-audit.json).
