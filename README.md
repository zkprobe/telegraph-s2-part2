# Telegraph Season II Part 2: miners, adapters and evaluation material

Miners, adapters and evaluation material made after round one closed (8 December 2026), for Telegraph Season II Part 2 (17 December 2026 to 1 January 2027). One wallet, `0x8b22...5287`, on the Telegraph devnode (Ethereum Sepolia testnet). Solo entry by zkasuran. The first twelve miners were registered and the evaluation rows uploaded on 17 December. The sanctions screen (official-sanctions-screen, registration 6481) was built and registered on 18 December. Sixty-nine wave-B through wave-F services (`services/p2b-answers/`, live at https://telegraph-answers-p2b.vercel.app) were built and registered on 20 and 21 December across filings, energy, ports, hospitality, logistics, enterprise controls, media forensics, translation, smart contract auditing, multi-chain archive state, Proof of Reserve, DeFi liquidity/TVL/yields, Bitcoin hashprice, maritime AIS, weather, cybersecurity and synthesis. Thirty unified AsuraProof services (`services/asuraproof/`, live at https://asuraproof.vercel.app) were built and registered on 22 December under the `asuraproof-*` brand across road routing, Ethereum Beacon validators, datacenter PUE, cross-chain state, sports scoreboards, product authenticity, travel locks, social bot detection, content moderation, multi-tool agent execution and live Telegraph Protocol documentation. Eight registrations that the node rejected were rebuilt on 31 December as the Sextant miners (https://github.com/zkprobe/sextant-miners) and pointed at their new descriptors with `updateMiner`. The wallet holds 46 Evaluator adapters that are the current rank-1 canonical champion for their Intent. The numbers below were read from the node on 2026-12-31 10:54 UTC. Every miner, adapter and evaluation row is filed as an Anjoman hackathon entry. [submissions/](submissions/README.md) holds the server's own record of each entry. `python3 verify.py` repeats the checks against the node.

| Track | What is here | State on the node |
|---|---|---|
| Miners | 226 registrations: 218 services in `services/` with a descriptor each in `descriptors/` plus 8 rebuilt as the Sextant miners | 223 of 226 active, 3 rejected in validation |
| WASM adapters | 49 adapter folders in `wasm/` plus registration 2851 | 46 canonical and active, rank 1 in their Intent; 4 of the folders since replaced by other wallets |
| Evaluation pool material | 124 Intents, provenance card each in `eval-pool/cards/` | 119,973 rows held, 40,550 eligible |
| MCP use | one real ask per service through Telegraph MCP, receipt kept | `evidence/` |
| Hackathon entries | 226 miner, 83 adapter and 116,161 evaluation entries on Anjoman | [`submissions/`](submissions/README.md) |

## Miners

226 public-data services answer for 137 Telegraph Intents. Each route reads named public sources (PubMed, arXiv, ClinicalTrials.gov, openFDA, WHO GHO, Wikipedia, company registers, SEC EDGAR, GLEIF, Wikidata, the Surface Transportation Board, Google News, the official sanctions lists of OFAC, the UN, the UK, Canada and the EU, the U.S. Federal Register, IMF PortWatch, NYISO, CAISO OASIS and ENTSO-E Energy-Charts, World Bank WDI, FRED, OpenAlex, Crossref, EU VIES, Xotelo, Sourcify, GeckoTerminal, DefiLlama, Chainlink Proof of Reserve, NIST NVD, FIRST EPSS, CISA KEV, CIRCL, OSV.dev, OpenPhish, Open-Meteo, OSRM, Ethereum Beacon API, ESPN, Zenodo, Digitraffic AIS, Open Food Facts and Open Prices) and answers in the Intent's own fields. Code and run instructions: [services/README.md](services/README.md). The live apps are https://telegraph-answers-p2.vercel.app and https://telegraph-answers-p2b.vercel.app. The first twelve services were written on 15 and 16 December and registered at 00:20 UTC on 17 December. The sanctions screen has its own service in `services/official-sanctions-screen/` (live at https://official-sanctions-screen.vercel.app): it screens a name or wallet against the OFAC SDN and non-SDN, UN, UK, Canada and EU lists, answers with the verdict first and shows the publication date of every list. Its README says how names are matched, how it was tested on fresh inputs and that the wallet also holds the Evaluator adapter for this Intent. The same engine is registered twice, with the full answer on `/screen` (`official-sanctions-screen`) and with the Intent's own fields and one sentence on `/compact` (`official-sanctions-check`). The company route (SEC EDGAR, GLEIF and STB branches, 6371) was rebuilt on 17 and 18 December after the node's validation: it was rejected at 2 of 5, updated twice on the same registration id and approved at 5 of 5 on 18 December at 01:00 UTC.

| Registration | Service | Intent | Node validation | Latest epoch score (rank among miners of the Intent) | Descriptor SHA-256 |
|---|---|---|---|---|---|
| 6363 | [pubmed-paper-search](descriptors/pubmed-paper-search.yaml) | ACADEMIC_SEARCH_GENERAL | approved 3 of 5, active | epoch 311: 0.9257 (rank 8 of 34 scored) | `299dbaf31f9c4139...` |
| 6364 | [arxiv-preprint-search](descriptors/arxiv-preprint-search.yaml) | ACADEMIC_SEARCH_GENERAL | approved 5 of 5, active | epoch 311: 0 (rank 31 of 34 scored) | `1c6dec53939e5331...` |
| 6365 | [clinical-trials-research](descriptors/clinical-trials-research.yaml) | RESEARCH_QUERY_GENERAL | approved 5 of 5, active | epoch 311: 0.5 (rank 8 of ? scored) | `14214d9de545c513...` |
| 6366 | [fda-drug-research](descriptors/fda-drug-research.yaml) | RESEARCH_QUERY_GENERAL | approved 4 of 5, active | epoch 311: 0.5 (rank 7 of ? scored) | `73ff11fbb183d4be...` |
| 6367 | [wikipedia-fact-check](descriptors/wikipedia-fact-check.yaml) | FACT_CHECK_GENERAL | approved 5 of 5, active | epoch 311: 0.197 (rank 9 of 17 scored) | `bdbab692a921d922...` |
| 6368 | [pubmed-fact-check](descriptors/pubmed-fact-check.yaml) | FACT_CHECK_GENERAL | approved 5 of 5, active | epoch 311: 0.5 (rank 5 of 17 scored) | `a8e9ae909a7218ea...` |
| 6369 | [wikipedia-question-answering](descriptors/wikipedia-question-answering.yaml) | QUESTION_ANSWERING_GENERAL | approved 5 of 5, active | epoch 303: 0.9737 (rank 3 of ? scored) | `85067057f1b2cada...` |
| 6370 | [european-company-registers](descriptors/european-company-registers.yaml) | CORPORATE_REGISTRY_LOOKUP_GENERAL | approved 5 of 5, active | epoch 310: 0 (rank 1 of 36 scored) | `256ec2190e74293c...` |
| 6371 | [wikidata-company-profile](descriptors/wikidata-company-profile.yaml) | B2B_IDENTITY_ENRICHMENT_GENERAL | approved 5 of 5, active | epoch 311: 0.5 (rank 10 of 17 scored) | `e37384140eb332d9...` |
| 6372 | [google-news-headlines](descriptors/google-news-headlines.yaml) | NEWS_SEARCH_GENERAL | approved 4 of 5, active | epoch 311: 0 (rank 19 of ? scored) | `34ee26af7421640f...` |
| 6373 | [who-health-statistics-research](descriptors/who-health-statistics-research.yaml) | RESEARCH_QUERY_GENERAL | approved 5 of 5, active | epoch 311: 0.5 (rank 10 of ? scored) | `06461101e3fa32ba...` |
| 6374 | [code-review-static-scan](descriptors/code-review-static-scan.yaml) | CODE_REVIEW_GENERAL | approved 4 of 5, active | epoch 311: 0.5 (rank 7 of 12 scored) | `71294224e9c28a48...` |
| 6481 | [official-sanctions-screen](descriptors/official-sanctions-screen.yaml) | SANCTIONS_SCREENING_MATCH_GENERAL | approved 4 of 5, active | epoch 311: 0.54 (rank 22 of ? scored) | `cc9d9e215742e5bd...` |
| 6482 | [official-sanctions-check](descriptors/official-sanctions-check.yaml) | SANCTIONS_SCREENING_MATCH_GENERAL | approved 5 of 5, active | epoch 311: 0.5263 (rank 24 of ? scored) | `34b299ab2f41df22...` |
| 6521 | [edgar-filing-monitor](descriptors/edgar-filing-monitor.yaml) | REGULATORY_FILING_MONITOR_GENERAL | approved 3 of 5, active | epoch 252: 0 (rank 27 of ? scored) | `0423f5f728b031fe...` |
| 6522 | [live-web-grounding](descriptors/live-web-grounding.yaml) | WEB_SEARCH_GENERAL | inconclusive 0 of 0, active | epoch 251: 0 (rank 22 of ? scored) | `1b2b7983c58a4e8b...` |
| 6523 | [multisource-research-synthesis](descriptors/multisource-research-synthesis.yaml) | RESEARCH_SYNTHESIS_GENERAL | approved 5 of 5, active | epoch 251: 0 (rank 13 of ? scored) | `788419b5ba2cbd77...` |
| 6524 | [vendor-onboarding-verifier](descriptors/vendor-onboarding-verifier.yaml) | VENDOR_VERIFY_GENERAL | approved 4 of 4, active | epoch 251: 0 (rank 18 of ? scored) | `484343979481f3c0...` |
| 6525 | [document-integrity-verifier](descriptors/document-integrity-verifier.yaml) | DOCUMENT_AUTHENTICITY_GENERAL | approved 5 of 5, active | epoch 251: 0 (rank 12 of ? scored) | `ba0e6ce87ca153d9...` |
| 6526 | [portwatch-congestion-live](descriptors/portwatch-congestion-live.yaml) | LIVE_PORT_CONGESTION_GENERAL | inconclusive 0 of 0, active | epoch 252: 0 (rank 17 of ? scored) | `c7686052109ad774...` |
| 6527 | [grid-lmp-power-price](descriptors/grid-lmp-power-price.yaml) | GRID_POWER_PRICE_GENERAL | approved 3 of 5, active | epoch 251: 0 (rank 24 of ? scored) | `df30503e71237d64...` |
| 6528 | [retail-shelf-price-check](descriptors/retail-shelf-price-check.yaml) | LIVE_SHELF_PRICE_GENERAL | approved 5 of 5, active | epoch 252: 0 (rank 11 of ? scored) | `26346f424afdf891...` |
| 6529 | [sku-availability-check](descriptors/sku-availability-check.yaml) | SKU_IN_STOCK_GENERAL | inconclusive 0 of 0, active | epoch 251: 0 (rank 11 of ? scored) | `5f75b88f9237c406...` |
| 6530 | [parcel-tracking-verifier](descriptors/parcel-tracking-verifier.yaml) | PACKAGE_STATUS_GENERAL | inconclusive 0 of 0, active | epoch 251: 0 (rank 3 of ? scored) | `bfb47dd786455e47...` |
| 6531 | [freight-rate-eta-quote](descriptors/freight-rate-eta-quote.yaml) | SHIP_RATE_ETA_GENERAL | approved 3 of 5, active | epoch 251: 0 (rank 14 of ? scored) | `0e5580d9d7cd4295...` |
| 6532 | [delivery-window-verifier](descriptors/delivery-window-verifier.yaml) | DELIVERY_WINDOW_VERIFY_GENERAL | approved 4 of 5, active | epoch 251: 0 (rank 15 of ? scored) | `761e1a95652fb6bd...` |
| 6533 | [sla-uptime-auditor](descriptors/sla-uptime-auditor.yaml) | SLA_COMPLIANCE_GENERAL | approved 3 of 5, active | epoch 252: 0 (rank 24 of ? scored) | `b5db76e32e615e09...` |
| 6534 | [contract-obligation-auditor](descriptors/contract-obligation-auditor.yaml) | CONTRACT_OBLIGATION_AUDIT_GENERAL | inconclusive 0 of 0, active | epoch 251: 0 (rank 15 of 15 scored) | `5fecbc846eacaad6...` |
| 6535 | [po-budget-verifier](descriptors/po-budget-verifier.yaml) | PURCHASE_ORDER_VERIFY_GENERAL | inconclusive 0 of 0, active | epoch 252: 0 (rank 8 of ? scored) | `294e88ccfc69996b...` |
| 6536 | [three-way-invoice-reconciler](descriptors/three-way-invoice-reconciler.yaml) | INVOICE_LEDGER_RECONCILE_GENERAL | approved 5 of 5, active | epoch 251: 0 (rank 14 of ? scored) | `a5685df0654dea39...` |
| 6537 | [warehouse-bin-auditor](descriptors/warehouse-bin-auditor.yaml) | WAREHOUSE_INVENTORY_GENERAL | approved 5 of 5, active | epoch 251: 0 (rank 11 of ? scored) | `b76703cf505eb662...` |
| 6538 | [patch-diff-verifier](descriptors/patch-diff-verifier.yaml) | CODE_PATCH_VERIFY_GENERAL | approved 4 of 4, active | epoch 252: 0 (rank 14 of 18 scored) | `282ce38234733891...` |
| 6539 | [telemetry-anomaly-verifier](descriptors/telemetry-anomaly-verifier.yaml) | SENSOR_TELEMETRY_VERIFY_GENERAL | approved 3 of 5, active | epoch 252: 0 (rank 10 of ? scored) | `2b7b2ea1c1714a8e...` |
| 6540 | [structured-entity-extractor](descriptors/structured-entity-extractor.yaml) | ENTITY_EXTRACTION_GENERAL | inconclusive 0 of 0, active | epoch 251: 0 (rank 10 of ? scored) | `23bc26f84c90145a...` |
| 6541 | [concise-doc-summarizer](descriptors/concise-doc-summarizer.yaml) | TEXT_SUMMARIZATION_GENERAL | inconclusive 0 of 0, active | epoch 252: 0 (rank 14 of ? scored) | `ff1c3cf704deb6af...` |
| 6542 | [verified-code-generator](descriptors/verified-code-generator.yaml) | CODE_GENERATION_GENERAL | inconclusive 0 of 0, active | epoch 251: 0 (rank 9 of 9 scored) | `3783d19b83f9186b...` |
| 6543 | [0-official-sanctions-check](descriptors/0-official-sanctions-check.yaml) | SANCTIONS_SCREENING_MATCH_GENERAL | approved 5 of 5, active | epoch 311: 0.5788 (rank 13 of ? scored) | `98aefb74086fbfa8...` |
| 6642 | [deepfake-media-forensics](descriptors/deepfake-media-forensics.yaml) | DEEPFAKE_DETECTION_GENERAL | approved 4 of 5, active | epoch 311: 0.9989 (rank 3 of 5 scored) | `bbed1bf31f789e84...` |
| 6643 | [sextant-stay-rates](https://github.com/zkprobe/sextant-miners/blob/main/public/d/sextant-stay-rates.yaml) (rebuilt from hotel-live-availability) | HOTEL_AVAILABILITY_GENERAL | rejected 0 of 5, rejected | not scored yet | `4985e65ff2aa576a...` |
| 6644 | [image-provenance-verifier](descriptors/image-provenance-verifier.yaml) | IMAGE_VERIFICATION_GENERAL | inconclusive 0 of 0, active | epoch 252: 0 (rank 12 of ? scored) | `ac58e7e2914dbd4e...` |
| 6645 | [neural-fidelity-translator](descriptors/neural-fidelity-translator.yaml) | LANGUAGE_TRANSLATION_GENERAL | approved 4 of 5, active | epoch 251: 0 (rank 23 of ? scored) | `74281fd14724c710...` |
| 6646 | [solidity-contract-auditor](descriptors/solidity-contract-auditor.yaml) | SMART_CONTRACT_AUDIT_GENERAL | approved 4 of 4, active | epoch 252: 0 (rank 16 of ? scored) | `ca3eb8c3d5097ff1...` |
| 6657 | [carrier-lane-serviceability](descriptors/carrier-lane-serviceability.yaml) | CARRIER_SERVICEABILITY_GENERAL | approved 4 of 5, active | epoch 252: 0 (rank 11 of 11 scored) | `4fdcd43c5f21590b...` |
| 6658 | [shipment-delay-risk-monitor](descriptors/shipment-delay-risk-monitor.yaml) | SHIPMENT_DELAY_RISK_GENERAL | approved 5 of 5, active | epoch 252: 0 (rank 11 of ? scored) | `b7e6d7987e653af9...` |
| 6659 | [structured-content-extractor](descriptors/structured-content-extractor.yaml) | CONTENT_EXTRACTION_GENERAL | approved 5 of 5, active | epoch 251: 0 (rank 21 of 21 scored) | `9d99a96b145c1fc1...` |
| 6660 | [0-macro-economic-indicator](descriptors/0-macro-economic-indicator.yaml) | MACRO_ECONOMIC_INDICATOR_GENERAL | approved 5 of 5, active | epoch 252: 0 (rank 29 of ? scored) | `446daeed93a6e2bf...` |
| 6661 | [0-three-way-invoice-reconciler](descriptors/0-three-way-invoice-reconciler.yaml) | INVOICE_LEDGER_RECONCILE_GENERAL | approved 4 of 4, active | epoch 251: 0 (rank 11 of ? scored) | `16059fb461e046d2...` |
| 6662 | [cloud-telemetry-cost-auditor](descriptors/cloud-telemetry-cost-auditor.yaml) | CLOUD_RESOURCE_USAGE_GENERAL | approved 3 of 5, active | epoch 252: 0 (rank 12 of 12 scored) | `512d17d6b0f1c8a8...` |
| 6663 | [credit-profile-risk-verifier](descriptors/credit-profile-risk-verifier.yaml) | CREDIT_SCORE_VERIFY_GENERAL | inconclusive 0 of 0, active | epoch 251: 0 (rank 9 of 9 scored) | `07b4036cea1e15d0...` |
| 6664 | [live-api-health-verifier](descriptors/live-api-health-verifier.yaml) | API_HEALTH_CHECK_GENERAL | inconclusive 0 of 0, active | epoch 252: 0 (rank 23 of 23 scored) | `8c8f16b417b45632...` |
| 6722 | [0-multichain-wallet-balance](descriptors/0-multichain-wallet-balance.yaml) | WALLET_BALANCE_CHECK_GENERAL | approved 5 of 5, active | epoch 252: 0 (rank 12 of ? scored) | `b684d70fb66e0efb...` |
| 6723 | [0-nvd-cna-cvss-lookup](descriptors/0-nvd-cna-cvss-lookup.yaml) | CVE_LOOKUP_CVSS | approved 2 of 3, active | epoch 252: 0 (rank 27 of 11 scored) | `e3473f32003d4bb0...` |
| 6724 | [0-dns-doh-resolver](descriptors/0-dns-doh-resolver.yaml) | DNS_RECORD_LOOKUP_GENERAL | approved 5 of 5, active | epoch 251: 0 (rank 34 of ? scored) | `e8b5c7ea9ac1a062...` |
| 6725 | [0-appsec-osv-reviewer](descriptors/0-appsec-osv-reviewer.yaml) | SECURITY_REVIEW_GENERAL | inconclusive 0 of 0, active | epoch 254: 0 (rank 27 of ? scored) | `8a27d09cc920731d...` |
| 6726 | [0-multichain-tx-inspector](descriptors/0-multichain-tx-inspector.yaml) | ONCHAIN_TX_LOOKUP_GENERAL | approved 4 of 5, active | epoch 251: 0 (rank 19 of ? scored) | `25d24ba042757339...` |
| 6727 | [0-token-holders-counter](descriptors/0-token-holders-counter.yaml) | TOKEN_HOLDER_COUNT_GENERAL | inconclusive 0 of 0, active | epoch 254: 0 (rank 11 of ? scored) | `4a6bb0a3284c9013...` |
| 6728 | [0-erc20-supply-verifier](descriptors/0-erc20-supply-verifier.yaml) | TOKEN_TOTAL_SUPPLY_VERIFY_GENERAL | approved 5 of 5, active | epoch 251: 0 (rank 21 of ? scored) | `e5599cbcf59b8c50...` |
| 6729 | [0-phish-threat-urlscan](descriptors/0-phish-threat-urlscan.yaml) | URL_SCAN_VERDICT | approved 1 of 1, active | epoch 252: 0 (rank 16 of ? scored) | `171a307f05047f2a...` |
| 6730 | [0-archive-onchain-metric](descriptors/0-archive-onchain-metric.yaml) | ONCHAIN_METRIC_VERIFY_GENERAL | approved 4 of 5, active | epoch 251: 0 (rank 23 of ? scored) | `bd9f21f98da52d4b...` |
| 6731 | [sextant-market-cap](https://github.com/zkprobe/sextant-miners/blob/main/public/d/sextant-market-cap.yaml) (rebuilt from 0-marketcap-financial-data) | FINANCIAL_DATA_GENERAL | approved 3 of 5, active | not scored yet | `a2a45f6817c35f7b...` |
| 6732 | [0-zero-shot-text-classifier](descriptors/0-zero-shot-text-classifier.yaml) | TEXT_CLASSIFICATION_GENERAL | inconclusive 0 of 0, active | epoch 254: 0 (rank 17 of ? scored) | `18fbbbe13fec751e...` |
| 6733 | [sextant-return-terms](https://github.com/zkprobe/sextant-miners/blob/main/public/d/sextant-return-terms.yaml) (rebuilt from 0-retail-return-policy) | RETURN_POLICY_VERIFY_GENERAL | approved 4 of 5, active | not scored yet | `884842ed61e97c05...` |
| 6734 | [0-wash-trade-forensics](descriptors/0-wash-trade-forensics.yaml) | WASH_TRADING_DETECTION_GENERAL | approved 5 of 5, active | epoch 251: 0 (rank 14 of ? scored) | `7f5c95d381257151...` |
| 6735 | [0-por-reserve-attestor](descriptors/0-por-reserve-attestor.yaml) | ASSET_RESERVE_ATTESTATION_GENERAL | approved 4 of 5, active | epoch 251: 0 (rank 15 of 18 scored) | `9d0cf7cee7650b04...` |
| 6736 | [0-defillama-tvl-oracle](descriptors/0-defillama-tvl-oracle.yaml) | TVL_LOOKUP_GENERAL | approved 4 of 5, active | epoch 252: 0 (rank 21 of ? scored) | `80685207e1489307...` |
| 6737 | [0-stylometric-ai-detector](descriptors/0-stylometric-ai-detector.yaml) | AI_TEXT_DETECTION_GENERAL | inconclusive 0 of 0, active | epoch 254: 0 (rank 12 of 14 scored) | `b34adb27cd7a0eb9...` |
| 6812 | [0-crypto-spot-usd](descriptors/0-crypto-spot-usd.yaml) | CRYPTO_PRICE_USD | approved 3 of 3, active | epoch 252: 0 (rank 63 of 63 scored) | `df242099c314e51f...` |
| 6813 | [0-us-equity-quote](descriptors/0-us-equity-quote.yaml) | STOCK_PRICE_US_EQUITY | approved 1 of 1, active | epoch 253: 0 (rank 18 of ? scored) | `18ba002dbb0db911...` |
| 6814 | [0-fx-cad-spot](descriptors/0-fx-cad-spot.yaml) | FX_NOW_CAD | approved 1 of 1, active | epoch 252: 0 (rank 39 of ? scored) | `9bbd6747e44a2aa0...` |
| 6815 | [0-dex-liquidity-depth](descriptors/0-dex-liquidity-depth.yaml) | LIQUIDITY_DEPTH_VERIFY_GENERAL | approved 3 of 5, active | epoch 311: 0 (rank 8 of ? scored) | `c4469fe7296d3434...` |
| 6816 | [0-ais-vessel-telemetry](descriptors/0-ais-vessel-telemetry.yaml) | VESSEL_TELEMETRY_VERIFY_GENERAL | approved 4 of 5, active | epoch 311: 0.9962 (rank 1 of ? scored) | `274f86f5b40dbe42...` |
| 6817 | [0-btc-hashprice-oracle](descriptors/0-btc-hashprice-oracle.yaml) | MINING_HASHPRICE_VERIFY_GENERAL | approved 4 of 5, active | epoch 251: 0 (rank 23 of ? scored) | `eb8424b58f0e62db...` |
| 6818 | [0-event-outcome-resolver](descriptors/0-event-outcome-resolver.yaml) | EVENT_OUTCOME_RESOLUTION_GENERAL | inconclusive 0 of 0, active | epoch 254: 0 (rank 27 of ? scored) | `ce92ca3e5f087a5d...` |
| 6819 | [0-openmeteo-forecast](descriptors/0-openmeteo-forecast.yaml) | WEATHER_FORECAST_GENERAL | approved 5 of 5, active | epoch 311: 0.5 (rank 10 of ? scored) | `d46fc2820dafb8c0...` |
| 6820 | [0-era5-weather-verify](descriptors/0-era5-weather-verify.yaml) | WEATHER_FORECAST_VERIFY_GENERAL | approved 5 of 5, active | epoch 252: 0 (rank 27 of ? scored) | `6db5278759d6329b...` |
| 6821 | [0-ip-geo-asn-locator](descriptors/0-ip-geo-asn-locator.yaml) | IP_GEOLOCATION_GENERAL | approved 5 of 5, active | epoch 251: 0 (rank 27 of ? scored) | `7be98473f7e1db3a...` |
| 6822 | [0-cve-epss-kev-triage](descriptors/0-cve-epss-kev-triage.yaml) | VULNERABILITY_TRIAGE_GENERAL | approved 5 of 5, active | epoch 252: 0 (rank 10 of ? scored) | `6a0115bf50aa3f77...` |
| 6823 | [0-threatfeed-url-safe](descriptors/0-threatfeed-url-safe.yaml) | URL_SAFE_GENERAL | approved 4 of 5, active | epoch 251: 0 (rank 8 of ? scored) | `0b837725076e0532...` |
| 6824 | [0-ioc-threat-intel](descriptors/0-ioc-threat-intel.yaml) | THREAT_INTELLIGENCE_INDICATOR | approved 1 of 1, active | epoch 299: 0.599 (rank 6 of ? scored) | `ac7131ddc89459c8...` |
| 6825 | [0-malware-hash-scanner](descriptors/0-malware-hash-scanner.yaml) | MALWARE_DETECTION_HASH | approved 2 of 2, active | not scored yet | `78134ef200259315...` |
| 6826 | [0-calibrated-sentiment](descriptors/0-calibrated-sentiment.yaml) | SENTIMENT_ANALYSIS_GENERAL | inconclusive 0 of 0, active | epoch 311: 0.9801 (rank 3 of ? scored) | `bc7e760449ca8377...` |
| 6827 | [0-defillama-yield-bps](descriptors/0-defillama-yield-bps.yaml) | CRYPTO_YIELD_RATE_GENERAL | approved 5 of 5, active | epoch 251: 0 (rank 19 of 22 scored) | `365cbd0573839861...` |
| 6828 | [0-email-spf-dmarc-doh](descriptors/0-email-spf-dmarc-doh.yaml) | EMAIL_SECURITY_GENERAL | inconclusive 0 of 0, active | epoch 310: 0.5 (rank 21 of 39 scored) | `20a4fac84b0ecb87...` |
| 6829 | [sextant-swap-route](https://github.com/zkprobe/sextant-miners/blob/main/public/d/sextant-swap-route.yaml) (rebuilt from 0-dex-swap-quoter) | OPTIMAL_EXECUTION_ROUTE_GENERAL | rejected 0 of 5, rejected | not scored yet | `e05fef9fc9f70b53...` |
| 6832 | [asuraproof-route-eta](descriptors/asuraproof-route-eta.yaml) | ROUTE_ETA_GENERAL | approved 4 of 5, active | epoch 311: 0 (rank 2 of ? scored) | `452e05a844fa0021...` |
| 6833 | [asuraproof-beacon-validator](descriptors/asuraproof-beacon-validator.yaml) | VALIDATOR_PERFORMANCE_VERIFY_GENERAL | approved 4 of 5, active | epoch 311: 0 (rank 16 of ? scored) | `ee09c56fcd45a18f...` |
| 6834 | [asuraproof-datacenter-power](descriptors/asuraproof-datacenter-power.yaml) | DATACENTER_TELEMETRY_VERIFY_GENERAL | approved 5 of 5, active | epoch 310: 0.1114 (rank 1 of 6 scored) | `c5952223d5626d57...` |
| 6835 | [asuraproof-uptime-probe](descriptors/asuraproof-uptime-probe.yaml) | SERVER_UPTIME_MONITOR_GENERAL | approved 5 of 5, active | epoch 302: 0 (rank 11 of ? scored) | `0f651fcd1a08d7ad...` |
| 6836 | [asuraproof-air-quality](descriptors/asuraproof-air-quality.yaml) | AIR_QUALITY_INDEX_GENERAL | approved 3 of 5, active | epoch 303: 0.8495 (rank 2 of 18 scored) | `8e19539730287a53...` |
| 6837 | [asuraproof-crosschain-state](descriptors/asuraproof-crosschain-state.yaml) | CROSS_CHAIN_STATE_VERIFY_GENERAL | approved 5 of 5, active | epoch 303: 0 (rank 15 of 21 scored) | `83b58ca93b017319...` |
| 6838 | [asuraproof-crypto-transfer](descriptors/asuraproof-crypto-transfer.yaml) | CRYPTO_TRANSFER_VERIFY_GENERAL | inconclusive 0 of 0, active | epoch 303: 0.9955 (rank 1 of 25 scored) | `d2430c8e6e1fccbe...` |
| 6839 | [asuraproof-tx-risk](descriptors/asuraproof-tx-risk.yaml) | TRANSACTION_RISK_GENERAL | approved 5 of 5, active | epoch 310: 0.99 (rank 1 of ? scored) | `1cdbda3a61bd1fc9...` |
| 6840 | [asuraproof-fraud-detector](descriptors/asuraproof-fraud-detector.yaml) | FRAUD_DETECTION_GENERAL | approved 4 of 5, active | epoch 311: 0.3572 (rank 6 of 11 scored) | `2613e946c65b3f2c...` |
| 6841 | [asuraproof-regression-check](descriptors/asuraproof-regression-check.yaml) | REGRESSION_VERIFY_GENERAL | approved 5 of 5, active | epoch 302: 0.9871 (rank 3 of ? scored) | `5738d287b82e9bef...` |
| 6842 | [asuraproof-game-result](descriptors/asuraproof-game-result.yaml) | GAME_RESULT_GENERAL | approved 5 of 5, active | epoch 307: 0.5 (rank 2 of ? scored) | `42de82bbf7a29f98...` |
| 6843 | [asuraproof-sports-score](descriptors/asuraproof-sports-score.yaml) | SPORTS_SCORE_GENERAL | inconclusive 0 of 0, active | epoch 310: 0.6164 (rank 1 of ? scored) | `4e1563d21c6e5a7f...` |
| 6844 | [asuraproof-news-headlines](descriptors/asuraproof-news-headlines.yaml) | NEWS_HEADLINES_GENERAL | inconclusive 0 of 0, active | epoch 311: 0.9988 (rank 1 of ? scored) | `85c36eb87c7624e4...` |
| 6845 | [asuraproof-product-auth](descriptors/asuraproof-product-auth.yaml) | PRODUCT_AUTHENTICITY_GENERAL | approved 5 of 5, active | epoch 310: 1 (rank 2 of ? scored) | `454802f3774b3cbe...` |
| 6846 | [asuraproof-fare-rules](descriptors/asuraproof-fare-rules.yaml) | FARE_RULE_VERIFY_GENERAL | approved 5 of 5, active | epoch 310: 0.9788 (rank 3 of 11 scored) | `473f9d90d92a8ca0...` |
| 6847 | [asuraproof-commerce-order](descriptors/asuraproof-commerce-order.yaml) | COMMERCE_PURCHASE_VERIFY_GENERAL | inconclusive 0 of 0, active | epoch 308: 0.9491 (rank 2 of 9 scored) | `0eb52a72a8d79f3c...` |
| 6848 | [asuraproof-transit-lock](descriptors/asuraproof-transit-lock.yaml) | TRAVEL_TRANSIT_LOCK_GENERAL | inconclusive 0 of 0, active | epoch 311: 0.9938 (rank 1 of ? scored) | `2688b155bf18f94d...` |
| 6849 | [asuraproof-bot-detector](descriptors/asuraproof-bot-detector.yaml) | SOCIAL_BOT_DETECTION_GENERAL | approved 4 of 5, active | epoch 311: 0.4972 (rank 3 of ? scored) | `8fd908c45382f4a0...` |
| 6850 | [asuraproof-text-auth](descriptors/asuraproof-text-auth.yaml) | TEXT_AUTHENTICITY_CHECK_GENERAL | approved 3 of 5, active | epoch 311: 0.0247 (rank 3 of ? scored) | `c775c89a735d849a...` |
| 6851 | [sextant-media-provenance](https://github.com/zkprobe/sextant-miners/blob/main/public/d/sextant-media-provenance.yaml) (rebuilt from asuraproof-media-auth) | MEDIA_AUTHENTICITY_CHECK_GENERAL | approved 5 of 5, active | not scored yet | `def133f552e9b64e...` |
| 6852 | [asuraproof-content-verify](descriptors/asuraproof-content-verify.yaml) | CONTENT_VERIFICATION_GENERAL | approved 3 of 5, active | epoch 311: 0.6209 (rank 3 of 11 scored) | `bd251a8e62cd354a...` |
| 6853 | [asuraproof-content-mod](descriptors/asuraproof-content-mod.yaml) | CONTENT_MODERATION_GENERAL | inconclusive 0 of 0, active | epoch 311: 0.0365 (rank 7 of 10 scored) | `4b8cafde9753611e...` |
| 6854 | [asuraproof-llm-evaluator](descriptors/asuraproof-llm-evaluator.yaml) | LLM_OUTPUT_EVALUATION_GENERAL | approved 5 of 5, active | epoch 311: 0.8538 (rank 2 of ? scored) | `0d59e38aebc61005...` |
| 6855 | [asuraproof-task-quality](descriptors/asuraproof-task-quality.yaml) | TASK_EXECUTION_QUALITY_GENERAL | approved 4 of 5, active | epoch 310: 0.2338 (rank 3 of ? scored) | `6f4f9fb88d64d3eb...` |
| 6856 | [asuraproof-agent-task](descriptors/asuraproof-agent-task.yaml) | AGENT_TASK_GENERAL | approved 5 of 5, active | epoch 311: 0.1598 (rank 1 of 6 scored) | `f1c70a414762fdb8...` |
| 6857 | [asuraproof-task-runner](descriptors/asuraproof-task-runner.yaml) | TASK_COMPLETION_GENERAL | approved 4 of 5, active | epoch 311: 0.5814 (rank 1 of ? scored) | `30997542d3752340...` |
| 6858 | [asuraproof-ticket-resolver](descriptors/asuraproof-ticket-resolver.yaml) | CUSTOMER_TICKET_RESOLUTION_GENERAL | approved 5 of 5, active | epoch 311: 1 (rank 1 of 9 scored) | `bb8945492db291f6...` |
| 6859 | [asuraproof-telegraph-docs](descriptors/asuraproof-telegraph-docs.yaml) | TELEGRAPH_KNOWLEDGE_GENERAL | inconclusive 0 of 0, active | epoch 311: 0.5 (rank 2 of ? scored) | `862513344c3cafa3...` |
| 6860 | [asuraproof-lang-transform](descriptors/asuraproof-lang-transform.yaml) | LANGUAGE_GENERATION_GENERAL | inconclusive 0 of 0, active | epoch 311: 0.9729 (rank 1 of ? scored) | `5cbf6ec998d2deed...` |
| 6861 | [asuraproof-chat-engine](descriptors/asuraproof-chat-engine.yaml) | CHAT_COMPLETION_GENERAL | approved 5 of 5, active | epoch 311: 0.5899 (rank 1 of 7 scored) | `454ca4e342723f05...` |
| 6899 | [asuraproof-crypto-spot](descriptors/asuraproof-crypto-spot.yaml) | CRYPTO_PRICE_USD | approved 4 of 4, active | epoch 311: 0.995 (rank 2 of 38 scored) | `02738fdf9afc6109...` |
| 6900 | [asuraproof-us-equity](descriptors/asuraproof-us-equity.yaml) | STOCK_PRICE_US_EQUITY | approved 2 of 2, active | epoch 311: 1 (rank 3 of ? scored) | `6ce1ce2ef5873d72...` |
| 6901 | [asuraproof-fx-eur](descriptors/asuraproof-fx-eur.yaml) | FX_NOW_EUR | approved 1 of 1, active | epoch 307: 0.99 (rank 15 of ? scored) | `ffd5b36dd93fa6aa...` |
| 6902 | [asuraproof-fx-cad](descriptors/asuraproof-fx-cad.yaml) | FX_NOW_CAD | approved 1 of 1, active | epoch 274: 0.98 (rank 13 of ? scored) | `6cb31ce1a96d6f10...` |
| 6903 | [asuraproof-fx-sek](descriptors/asuraproof-fx-sek.yaml) | FX_NOW_SEK | approved 1 of 1, active | epoch 311: 0.96 (rank 17 of 43 scored) | `83ddb8a4d11f3d65...` |
| 6904 | [asuraproof-fx-convert](descriptors/asuraproof-fx-convert.yaml) | CURRENCY_EXCHANGE_CONVERT | approved 2 of 2, active | epoch 309: 0.9 (rank 16 of 30 scored) | `ee74a36ef5dbc5e0...` |
| 6905 | [asuraproof-market-metrics](descriptors/asuraproof-market-metrics.yaml) | FINANCIAL_DATA_GENERAL | inconclusive 0 of 0, active | epoch 311: 0 (rank 2 of 10 scored) | `ec11bd8926c14bc3...` |
| 6906 | [asuraproof-rate-benchmark](descriptors/asuraproof-rate-benchmark.yaml) | LOAN_INTEREST_RATE_QUOTE_GENERAL | approved 3 of 3, active | epoch 311: 0 (rank 9 of ? scored) | `277e8324d6ab5d87...` |
| 6907 | [asuraproof-macro-stat](descriptors/asuraproof-macro-stat.yaml) | MACRO_ECONOMIC_INDICATOR_GENERAL | approved 3 of 4, active | epoch 311: 0.9611 (rank 16 of ? scored) | `c474742f128c3798...` |
| 6908 | [asuraproof-defi-yield](descriptors/asuraproof-defi-yield.yaml) | CRYPTO_YIELD_RATE_GENERAL | inconclusive 0 of 0, active | epoch 311: 1 (rank 3 of 20 scored) | `ea916545b27c9d3b...` |
| 6909 | [asuraproof-credit-bureau](descriptors/asuraproof-credit-bureau.yaml) | CREDIT_SCORE_VERIFY_GENERAL | inconclusive 0 of 0, active | epoch 311: 0.7377 (rank 1 of 3 scored) | `b9d1a6a1cff11bfe...` |
| 6910 | [asuraproof-bin-iin-check](descriptors/asuraproof-bin-iin-check.yaml) | PAYMENT_METHOD_VERIFY_GENERAL | inconclusive 0 of 0, active | epoch 311: 0 (rank 2 of ? scored) | `80730e7943044e4f...` |
| 6911 | [asuraproof-market-resolver](descriptors/asuraproof-market-resolver.yaml) | EVENT_OUTCOME_RESOLUTION_GENERAL | approved 4 of 5, active | epoch 311: 0.9948 (rank 2 of 22 scored) | `7b96fa6d893c6987...` |
| 6912 | [asuraproof-chain-gas](descriptors/asuraproof-chain-gas.yaml) | GAS_PRICE_GENERAL | inconclusive 0 of 0, active | epoch 311: 0 (rank 15 of ? scored) | `88a7f06626087f4d...` |
| 6913 | [asuraproof-wallet-holdings](descriptors/asuraproof-wallet-holdings.yaml) | WALLET_BALANCE_CHECK_GENERAL | approved 3 of 5, active | epoch 311: 0 (rank 29 of ? scored) | `fb73afc4c4d6f232...` |
| 6914 | [asuraproof-tx-receipt](descriptors/asuraproof-tx-receipt.yaml) | ONCHAIN_TX_LOOKUP_GENERAL | approved 3 of 5, active | epoch 311: 0.9968 (rank 2 of ? scored) | `8b8295b7791f0d05...` |
| 6915 | [asuraproof-archive-metric](descriptors/asuraproof-archive-metric.yaml) | ONCHAIN_METRIC_VERIFY_GENERAL | approved 4 of 5, active | epoch 311: 0 (rank 17 of ? scored) | `7f043208cf544229...` |
| 6916 | [asuraproof-holder-census](descriptors/asuraproof-holder-census.yaml) | TOKEN_HOLDER_COUNT_GENERAL | approved 4 of 5, active | epoch 311: 0.8247 (rank 1 of ? scored) | `89552c2edc404db4...` |
| 6917 | [asuraproof-token-supply](descriptors/asuraproof-token-supply.yaml) | TOKEN_TOTAL_SUPPLY_VERIFY_GENERAL | approved 4 of 5, active | epoch 311: 0.984 (rank 7 of ? scored) | `9aab123ff51190db...` |
| 6918 | [asuraproof-protocol-tvl](descriptors/asuraproof-protocol-tvl.yaml) | TVL_LOOKUP_GENERAL | inconclusive 0 of 0, active | epoch 311: 0 (rank 15 of ? scored) | `211c3a10dae988ae...` |
| 6919 | [asuraproof-pool-depth](descriptors/asuraproof-pool-depth.yaml) | LIQUIDITY_DEPTH_VERIFY_GENERAL | approved 3 of 5, active | epoch 311: 0 (rank 10 of ? scored) | `a2f47212ea147edc...` |
| 6920 | [asuraproof-execution-router](descriptors/asuraproof-execution-router.yaml) | OPTIMAL_EXECUTION_ROUTE_GENERAL | inconclusive 0 of 0, active | epoch 311: 0.0017 (rank 1 of ? scored) | `0f06aa2ca86f30f6...` |
| 6921 | [asuraproof-por-attestation](descriptors/asuraproof-por-attestation.yaml) | ASSET_RESERVE_ATTESTATION_GENERAL | approved 4 of 5, active | epoch 311: 0 (rank 5 of 11 scored) | `12fc1bfd5044736d...` |
| 6922 | [asuraproof-btc-hashprice](descriptors/asuraproof-btc-hashprice.yaml) | MINING_HASHPRICE_VERIFY_GENERAL | inconclusive 0 of 0, active | epoch 311: 0.6337 (rank 1 of ? scored) | `08d0f4fa2a44f2d4...` |
| 6923 | [asuraproof-wash-forensics](descriptors/asuraproof-wash-forensics.yaml) | WASH_TRADING_DETECTION_GENERAL | inconclusive 0 of 0, active | epoch 311: 0 (rank 5 of ? scored) | `c82815692c81df07...` |
| 6924 | [asuraproof-tls-cert](descriptors/asuraproof-tls-cert.yaml) | SSL_VERIFICATION_CERT | approved 2 of 2, active | epoch 310: 1 (rank 4 of ? scored) | `ad22cf0fa6f8989b...` |
| 6925 | [asuraproof-cve-cvss](descriptors/asuraproof-cve-cvss.yaml) | CVE_LOOKUP_CVSS | approved 3 of 3, active | epoch 310: 1 (rank 3 of 31 scored) | `4df328f168af87e6...` |
| 6926 | [asuraproof-vuln-triage](descriptors/asuraproof-vuln-triage.yaml) | VULNERABILITY_TRIAGE_GENERAL | approved 3 of 5, active | epoch 311: 0 (rank 8 of ? scored) | `217166d1f81050e4...` |
| 6927 | [asuraproof-url-verdict](descriptors/asuraproof-url-verdict.yaml) | URL_SCAN_VERDICT | approved 1 of 1, active | epoch 303: 0.50875 (rank 20 of ? scored) | `7c819bb7c448dd24...` |
| 6928 | [asuraproof-url-reputation](descriptors/asuraproof-url-reputation.yaml) | URL_SAFE_GENERAL | approved 4 of 5, active | epoch 311: 0.9839 (rank 5 of ? scored) | `abcbad456e3319e0...` |
| 6929 | [asuraproof-malware-hash](descriptors/asuraproof-malware-hash.yaml) | MALWARE_DETECTION_HASH | inconclusive 0 of 0, active | not scored yet | `b63789024972eaf1...` |
| 6930 | [asuraproof-threat-ioc](descriptors/asuraproof-threat-ioc.yaml) | THREAT_INTELLIGENCE_INDICATOR | inconclusive 0 of 0, active | epoch 299: 0.5983 (rank 16 of ? scored) | `c3912136456d4ee3...` |
| 6931 | [asuraproof-ip-reputation](descriptors/asuraproof-ip-reputation.yaml) | THREAT_IP_REPUTATION_GENERAL | inconclusive 0 of 0, active | epoch 311: 0.0016 (rank 4 of ? scored) | `7f6bb0c543e15d98...` |
| 6932 | [asuraproof-ip-geo](descriptors/asuraproof-ip-geo.yaml) | IP_GEOLOCATION_GENERAL | inconclusive 0 of 0, active | epoch 311: 0.2373 (rank 20 of ? scored) | `f17636a700494b34...` |
| 6933 | [asuraproof-dns-records](descriptors/asuraproof-dns-records.yaml) | DNS_RECORD_LOOKUP_GENERAL | inconclusive 0 of 0, active | epoch 311: 0.5 (rank 25 of 41 scored) | `be05e35f6acc6a83...` |
| 6934 | [asuraproof-email-auth](descriptors/asuraproof-email-auth.yaml) | EMAIL_SECURITY_GENERAL | inconclusive 0 of 0, active | epoch 311: 0.2673 (rank 17 of 19 scored) | `7fae1d5d1a2485ba...` |
| 6935 | [asuraproof-port-auditor](descriptors/asuraproof-port-auditor.yaml) | PORT_SCAN_AUDIT_GENERAL | inconclusive 0 of 0, active | epoch 311: 0.9927 (rank 1 of ? scored) | `5dc8e82652e08673...` |
| 6936 | [asuraproof-api-health](descriptors/asuraproof-api-health.yaml) | API_HEALTH_CHECK_GENERAL | approved 3 of 5, active | epoch 311: 0.8251 (rank 1 of 6 scored) | `abee2b850f0b45f0...` |
| 6937 | [asuraproof-cloud-usage](descriptors/asuraproof-cloud-usage.yaml) | CLOUD_RESOURCE_USAGE_GENERAL | inconclusive 0 of 0, active | epoch 311: 0.5 (rank 2 of 4 scored) | `7fa320684e0688cf...` |
| 6938 | [asuraproof-fraud-risk](descriptors/asuraproof-fraud-risk.yaml) | FRAUD_RISK_GENERAL | approved 5 of 5, active | epoch 311: 0 (rank 2 of 6 scored) | `4e3ecd219be7a921...` |
| 6939 | [asuraproof-temp-now](descriptors/asuraproof-temp-now.yaml) | WEATHER_CHECK_TEMPERATURE | approved 2 of 2, active | epoch 311: 0.8625 (rank 29 of ? scored) | `e31878890cd5d5a4...` |
| 6940 | [asuraproof-weather-forecast](descriptors/asuraproof-weather-forecast.yaml) | WEATHER_FORECAST_GENERAL | approved 5 of 5, active | epoch 311: 0.5349 (rank 9 of ? scored) | `efcd7b07e0b0246b...` |
| 6941 | [asuraproof-weather-verify](descriptors/asuraproof-weather-verify.yaml) | WEATHER_FORECAST_VERIFY_GENERAL | approved 4 of 5, active | epoch 311: 0 (rank 8 of ? scored) | `1fb2926b867ae0fb...` |
| 6942 | [asuraproof-storm-watch](descriptors/asuraproof-storm-watch.yaml) | STORM_ALERT_GENERAL | approved 3 of 5, active | epoch 311: 0.5 (rank 3 of ? scored) | `885539a35cac272d...` |
| 6943 | [asuraproof-earth-eo](descriptors/asuraproof-earth-eo.yaml) | SATELLITE_IMAGERY_ANALYSIS_GENERAL | inconclusive 0 of 0, active | epoch 311: 0.5953 (rank 2 of ? scored) | `340073dbd4641c24...` |
| 6944 | [asuraproof-grid-lmp](descriptors/asuraproof-grid-lmp.yaml) | GRID_POWER_PRICE_GENERAL | approved 3 of 5, active | epoch 311: 0 (rank 25 of ? scored) | `9728912087b9476c...` |
| 6945 | [asuraproof-iot-sensor](descriptors/asuraproof-iot-sensor.yaml) | SENSOR_TELEMETRY_VERIFY_GENERAL | inconclusive 0 of 0, active | epoch 311: 0.6516 (rank 2 of ? scored) | `e30a09a77f08daad...` |
| 6946 | [asuraproof-ais-vessel](descriptors/asuraproof-ais-vessel.yaml) | VESSEL_TELEMETRY_VERIFY_GENERAL | approved 4 of 5, active | epoch 311: 0.5 (rank 5 of ? scored) | `a7af5cbd8bdcdcc7...` |
| 6947 | [asuraproof-port-wait](descriptors/asuraproof-port-wait.yaml) | LIVE_PORT_CONGESTION_GENERAL | inconclusive 0 of 0, active | epoch 311: 0 (rank 6 of ? scored) | `2c316ebf265ddf89...` |
| 6948 | [asuraproof-carrier-zone](descriptors/asuraproof-carrier-zone.yaml) | CARRIER_SERVICEABILITY_GENERAL | approved 3 of 5, active | epoch 311: 0 (rank 3 of 3 scored) | `fe3fd4330d6e6ff0...` |
| 6949 | [asuraproof-transit-window](descriptors/asuraproof-transit-window.yaml) | DELIVERY_WINDOW_VERIFY_GENERAL | approved 3 of 5, active | epoch 311: 0 (rank 1 of 4 scored) | `79ceab88b537d1bc...` |
| 6950 | [asuraproof-parcel-status](descriptors/asuraproof-parcel-status.yaml) | PACKAGE_STATUS_GENERAL | inconclusive 0 of 0, active | epoch 311: 0 (rank 2 of ? scored) | `3d70339bc5c204e0...` |
| 6951 | [asuraproof-freight-quote](descriptors/asuraproof-freight-quote.yaml) | SHIP_RATE_ETA_GENERAL | inconclusive 0 of 0, active | epoch 311: 0.4641 (rank 5 of ? scored) | `eb302eb170a2b641...` |
| 6952 | [asuraproof-delay-risk](descriptors/asuraproof-delay-risk.yaml) | SHIPMENT_DELAY_RISK_GENERAL | approved 5 of 5, active | epoch 311: 0.8773 (rank 2 of ? scored) | `28bb8198b6c8223c...` |
| 6953 | [asuraproof-travel-status](descriptors/asuraproof-travel-status.yaml) | TRAVEL_DISRUPTION_GENERAL | approved 3 of 5, active | epoch 311: 0 (rank 13 of ? scored) | `868bd679e9bb65e6...` |
| 6954 | [asuraproof-sanctions-screen](descriptors/asuraproof-sanctions-screen.yaml) | SANCTIONS_SCREENING_MATCH_GENERAL | approved 4 of 5, active | epoch 311: 0.6423 (rank 1 of ? scored) | `ff1a30897452d82c...` |
| 6955 | [asuraproof-corp-registry](descriptors/asuraproof-corp-registry.yaml) | CORPORATE_REGISTRY_LOOKUP_GENERAL | inconclusive 0 of 0, active | epoch 311: 0 (rank 14 of 16 scored) | `e0605897d14f7e4e...` |
| 6956 | [asuraproof-filing-radar](descriptors/asuraproof-filing-radar.yaml) | REGULATORY_FILING_MONITOR_GENERAL | approved 5 of 5, active | epoch 311: 0 (rank 16 of ? scored) | `279ff1a27923df51...` |
| 6957 | [asuraproof-b2b-profile](descriptors/asuraproof-b2b-profile.yaml) | B2B_IDENTITY_ENRICHMENT_GENERAL | inconclusive 0 of 0, active | epoch 311: 0.9966 (rank 3 of 17 scored) | `64a7c8e46f94ae5b...` |
| 6958 | [asuraproof-supplier-kyb](descriptors/asuraproof-supplier-kyb.yaml) | VENDOR_VERIFY_GENERAL | approved 3 of 5, active | epoch 311: 0 (rank 2 of ? scored) | `db5fb97d1e51e388...` |
| 6959 | [asuraproof-kyc-liveness](descriptors/asuraproof-kyc-liveness.yaml) | KYC_BIOMETRIC_LIVENESS_GENERAL | inconclusive 0 of 0, active | epoch 311: 0.0004 (rank 3 of ? scored) | `a21552c7cdfe5479...` |
| 6960 | [asuraproof-doc-forensics](descriptors/asuraproof-doc-forensics.yaml) | DOCUMENT_AUTHENTICITY_GENERAL | inconclusive 0 of 0, active | epoch 311: 0 (rank 6 of 8 scored) | `6ffe0da419500936...` |
| 6961 | [asuraproof-clause-auditor](descriptors/asuraproof-clause-auditor.yaml) | CONTRACT_OBLIGATION_AUDIT_GENERAL | inconclusive 0 of 0, active | epoch 311: 0.8819 (rank 4 of 11 scored) | `0cce7d623546ab02...` |
| 6962 | [asuraproof-ledger-match](descriptors/asuraproof-ledger-match.yaml) | INVOICE_LEDGER_RECONCILE_GENERAL | approved 5 of 5, active | epoch 311: 0.0187 (rank 2 of ? scored) | `5f0c63d5cf067564...` |
| 6963 | [asuraproof-po-verifier](descriptors/asuraproof-po-verifier.yaml) | PURCHASE_ORDER_VERIFY_GENERAL | approved 5 of 5, active | epoch 311: 0.9997 (rank 3 of ? scored) | `6371325ede437cb5...` |
| 6964 | [asuraproof-sla-calculator](descriptors/asuraproof-sla-calculator.yaml) | SLA_COMPLIANCE_GENERAL | inconclusive 0 of 0, active | epoch 311: 0.9594 (rank 3 of ? scored) | `c5ec080f8f688eb6...` |
| 6965 | [asuraproof-stock-ledger](descriptors/asuraproof-stock-ledger.yaml) | WAREHOUSE_INVENTORY_GENERAL | approved 3 of 5, active | epoch 311: 0.0019 (rank 2 of ? scored) | `535b6106be8907eb...` |
| 6966 | [asuraproof-shelf-oracle](descriptors/asuraproof-shelf-oracle.yaml) | LIVE_SHELF_PRICE_GENERAL | approved 3 of 5, active | epoch 311: 0 (rank 4 of ? scored) | `651d36c497f1535f...` |
| 6967 | [asuraproof-sku-stock](descriptors/asuraproof-sku-stock.yaml) | SKU_IN_STOCK_GENERAL | approved 4 of 5, active | epoch 311: 0.0013 (rank 2 of ? scored) | `a8de83a6c4bcb2c3...` |
| 6968 | [asuraproof-flight-seat](descriptors/asuraproof-flight-seat.yaml) | FLIGHT_AVAILABILITY_GENERAL | inconclusive 0 of 0, active | epoch 311: 0 (rank 1 of 2 scored) | `1979a0f270a78910...` |
| 6969 | [sextant-night-audit](https://github.com/zkprobe/sextant-miners/blob/main/public/d/sextant-night-audit.yaml) (rebuilt from asuraproof-hotel-stay) | HOTEL_AVAILABILITY_GENERAL | rejected 0 of 4, rejected | not scored yet | `6ed8d7f68dd4b8c1...` |
| 6970 | [sextant-return-archive](https://github.com/zkprobe/sextant-miners/blob/main/public/d/sextant-return-archive.yaml) (rebuilt from asuraproof-return-window) | RETURN_POLICY_VERIFY_GENERAL | approved 3 of 5, active | not scored yet | `1f22d34870d1ecae...` |
| 6971 | [asuraproof-scholar-search](descriptors/asuraproof-scholar-search.yaml) | ACADEMIC_SEARCH_GENERAL | approved 4 of 5, active | epoch 311: 0.5 (rank 20 of 34 scored) | `7ca0a9353745114e...` |
| 6972 | [asuraproof-cited-research](descriptors/asuraproof-cited-research.yaml) | RESEARCH_QUERY_GENERAL | inconclusive 0 of 0, active | epoch 311: 0.5 (rank 14 of ? scored) | `305d8b58af30c247...` |
| 6973 | [asuraproof-evidence-synth](descriptors/asuraproof-evidence-synth.yaml) | RESEARCH_SYNTHESIS_GENERAL | approved 5 of 5, active | epoch 311: 0 (rank 8 of ? scored) | `a40e6476860e5cf0...` |
| 6974 | [asuraproof-claim-check](descriptors/asuraproof-claim-check.yaml) | FACT_CHECK_GENERAL | approved 3 of 5, active | epoch 311: 0.9896 (rank 2 of 17 scored) | `09845579b7f3c37a...` |
| 6975 | [asuraproof-web-ground](descriptors/asuraproof-web-ground.yaml) | WEB_SEARCH_GENERAL | approved 5 of 5, active | epoch 311: 0.6264 (rank 1 of ? scored) | `51108cb64a3b092b...` |
| 6976 | [asuraproof-news-archive](descriptors/asuraproof-news-archive.yaml) | NEWS_SEARCH_GENERAL | inconclusive 0 of 0, active | epoch 311: 0.0447 (rank 7 of ? scored) | `17d6771adf3a27a4...` |
| 6977 | [asuraproof-social-pulse](descriptors/asuraproof-social-pulse.yaml) | TWITTER_SEARCH_GENERAL | approved 5 of 5, active | epoch 311: 0.8225 (rank 2 of ? scored) | `250c4efa10ca02ad...` |
| 6978 | [asuraproof-qa-solver](descriptors/asuraproof-qa-solver.yaml) | QUESTION_ANSWERING_GENERAL | approved 5 of 5, active | epoch 311: 0 (rank 5 of ? scored) | `630b517af5bda804...` |
| 6979 | [asuraproof-code-synth](descriptors/asuraproof-code-synth.yaml) | CODE_GENERATION_GENERAL | inconclusive 0 of 0, active | epoch 311: 0.9757 (rank 1 of 2 scored) | `9d24c79a93a8b657...` |
| 6980 | [asuraproof-code-review](descriptors/asuraproof-code-review.yaml) | CODE_REVIEW_GENERAL | approved 5 of 5, active | epoch 311: 0.5961 (rank 2 of 12 scored) | `c46f68b6150e1118...` |
| 6981 | [asuraproof-patch-check](descriptors/asuraproof-patch-check.yaml) | CODE_PATCH_VERIFY_GENERAL | approved 5 of 5, active | epoch 311: 0 (rank 5 of 15 scored) | `45f7174d891498bc...` |
| 6982 | [asuraproof-sec-review](descriptors/asuraproof-sec-review.yaml) | SECURITY_REVIEW_GENERAL | approved 4 of 5, active | epoch 311: 0 (rank 8 of ? scored) | `3ffd994db9d80001...` |
| 6983 | [asuraproof-solidity-audit](descriptors/asuraproof-solidity-audit.yaml) | SMART_CONTRACT_AUDIT_GENERAL | approved 5 of 5, active | epoch 311: 0 (rank 2 of ? scored) | `c647135271123f36...` |
| 6984 | [asuraproof-deepfake-scan](descriptors/asuraproof-deepfake-scan.yaml) | DEEPFAKE_DETECTION_GENERAL | inconclusive 0 of 0, active | epoch 311: 0.999 (rank 1 of 5 scored) | `48ca3cfc933ae2f7...` |
| 6985 | [asuraproof-image-splice](descriptors/asuraproof-image-splice.yaml) | IMAGE_VERIFICATION_GENERAL | inconclusive 0 of 0, active | epoch 311: 0.6829 (rank 2 of ? scored) | `183b01914d485ee6...` |
| 6986 | [asuraproof-video-verify](descriptors/asuraproof-video-verify.yaml) | VIDEO_VERIFICATION_GENERAL | inconclusive 0 of 0, active | epoch 311: 0 (rank 2 of ? scored) | `62c9f7ff4a19d51c...` |
| 6987 | [asuraproof-media-forensics](descriptors/asuraproof-media-forensics.yaml) | MEDIA_FORENSIC_VERIFY_GENERAL | approved 4 of 5, active | epoch 311: 0 (rank 2 of ? scored) | `d0bab372862bff55...` |
| 6988 | [asuraproof-vision-caption](descriptors/asuraproof-vision-caption.yaml) | IMAGE_CAPTIONING_GENERAL | inconclusive 0 of 0, active | epoch 311: 0.5862 (rank 1 of ? scored) | `79a177a2b0d0eb22...` |
| 6989 | [asuraproof-speech-transcribe](descriptors/asuraproof-speech-transcribe.yaml) | SPEECH_TO_TEXT_GENERAL | approved 4 of 5, active | epoch 311: 0.5997 (rank 3 of ? scored) | `debb02c881577202...` |
| 6990 | [asuraproof-ai-detector](descriptors/asuraproof-ai-detector.yaml) | AI_TEXT_DETECTION_GENERAL | approved 3 of 5, active | epoch 311: 0.6211 (rank 1 of 9 scored) | `91275c239d062fc0...` |
| 6991 | [asuraproof-plagiarism-scan](descriptors/asuraproof-plagiarism-scan.yaml) | PLAGIARISM_DETECTION_GENERAL | approved 5 of 5, active | epoch 311: 0.5 (rank 3 of ? scored) | `381f64ec80353d74...` |
| 6992 | [asuraproof-sentiment-gauge](descriptors/asuraproof-sentiment-gauge.yaml) | SENTIMENT_ANALYSIS_GENERAL | inconclusive 0 of 0, active | epoch 311: 0.9725 (rank 4 of ? scored) | `b86336a40a1be179...` |
| 6993 | [asuraproof-text-classifier](descriptors/asuraproof-text-classifier.yaml) | TEXT_CLASSIFICATION_GENERAL | inconclusive 0 of 0, active | epoch 311: 0.9973 (rank 7 of ? scored) | `3126a43dd8872748...` |
| 6994 | [asuraproof-struct-extract](descriptors/asuraproof-struct-extract.yaml) | CONTENT_EXTRACTION_GENERAL | inconclusive 0 of 0, active | epoch 311: 0.837 (rank 7 of 15 scored) | `eef8086cda2995b4...` |
| 6995 | [asuraproof-ner-tagger](descriptors/asuraproof-ner-tagger.yaml) | ENTITY_EXTRACTION_GENERAL | inconclusive 0 of 0, active | epoch 311: 0.5 (rank 2 of 6 scored) | `0f15d468fb90f8f3...` |
| 6996 | [asuraproof-keyphrase-rank](descriptors/asuraproof-keyphrase-rank.yaml) | KEYWORD_EXTRACTION_GENERAL | inconclusive 0 of 0, active | epoch 311: 0.9015 (rank 3 of ? scored) | `df7db4af20d18e14...` |
| 6997 | [asuraproof-grammar-proof](descriptors/asuraproof-grammar-proof.yaml) | GRAMMAR_SPELL_CHECK_GENERAL | inconclusive 0 of 0, active | epoch 311: 0.9624 (rank 1 of ? scored) | `99a122e3bf9ac826...` |
| 6998 | [asuraproof-neural-translate](descriptors/asuraproof-neural-translate.yaml) | LANGUAGE_TRANSLATION_GENERAL | approved 4 of 5, active | epoch 311: 0.6819 (rank 10 of ? scored) | `a9645791eb116349...` |
| 6999 | [asuraproof-prose-composer](descriptors/asuraproof-prose-composer.yaml) | TEXT_GENERATION_GENERAL | approved 5 of 5, active | epoch 311: 0.0172 (rank 4 of ? scored) | `52aceb932d148872...` |
| 7000 | [asuraproof-exec-summary](descriptors/asuraproof-exec-summary.yaml) | TEXT_SUMMARIZATION_GENERAL | inconclusive 0 of 0, active | epoch 311: 0.0118 (rank 5 of ? scored) | `826ce6320fb1477d...` |
| 7001 | [asuraproof-dialogue-turn](descriptors/asuraproof-dialogue-turn.yaml) | CHATBOT_CONVERSATION_GENERAL | inconclusive 0 of 0, active | epoch 311: 0.5 (rank 1 of 2 scored) | `91846c7d5ba2a0a1...` |
| 7002 | [asuraproof-vector-embed](descriptors/asuraproof-vector-embed.yaml) | EMBEDDING_GENERATION_GENERAL | inconclusive 0 of 0, active | epoch 311: 0 (rank 3 of 7 scored) | `e8a302f6025030b2...` |
| 7003 | [asuraproof-semantic-sim](descriptors/asuraproof-semantic-sim.yaml) | SEMANTIC_SIMILARITY_GENERAL | inconclusive 0 of 0, active | epoch 311: 0.5 (rank 1 of ? scored) | `9118e055177b1070...` |
| 7004 | [asuraproof-speech-synth](descriptors/asuraproof-speech-synth.yaml) | TEXT_TO_SPEECH_GENERAL | inconclusive 0 of 0, active | epoch 311: 0 (rank 3 of ? scored) | `c2d169be0e292e39...` |
| 7046 | [asuraproof-asx-equity](descriptors/asuraproof-asx-equity.yaml) | STOCK_PRICE_ASX_EQUITY | approved 5 of 5, active | epoch 311: 1 (rank 2 of ? scored) | `bbb55a242a1e019a...` |
| 7047 | [asuraproof-au-nem-grid](descriptors/asuraproof-au-nem-grid.yaml) | GRID_POWER_PRICE_GENERAL | inconclusive 0 of 0, active | epoch 311: 0 (rank 24 of ? scored) | `735bd3323889bffd...` |
| 7048 | [sextant-filing-count](https://github.com/zkprobe/sextant-miners/blob/main/public/d/sextant-filing-count.yaml) (rebuilt from asuraproof-acsc-soci-radar) | REGULATORY_FILING_MONITOR_GENERAL | approved 5 of 5, active | not scored yet | `5519f941c6c1c814...` |
| 7049 | [asuraproof-au-cyber-ioc](descriptors/asuraproof-au-cyber-ioc.yaml) | THREAT_INTELLIGENCE_INDICATOR | approved 4 of 4, active | epoch 299: 0.5955 (rank 21 of ? scored) | `acf9ab07d7c34079...` |
| 7050 | [asuraproof-express-rate-eta](descriptors/asuraproof-express-rate-eta.yaml) | SHIP_RATE_ETA_GENERAL | approved 4 of 5, active | epoch 311: 0 (rank 6 of ? scored) | `a6a3ef3dd4760870...` |
| 7051 | [asuraproof-global-parcel-track](descriptors/asuraproof-global-parcel-track.yaml) | PACKAGE_STATUS_GENERAL | inconclusive 0 of 0, active | epoch 311: 0 (rank 1 of ? scored) | `6d6d74bbad77b163...` |

Each descriptor is served byte for byte as registered (`descriptors/manifest.json` holds the SHA-256 of all 226 and the node's hash equals it). The registration and update transactions are in `evidence/registrations.json`. Scores are the node's own record; each row shows the miner's latest scored epoch.

### Rebuilt miners

The node's validation rejected eight registrations (6643, 6731, 6733, 6829, 6851, 6969, 6970 and 7048). On 31 December each one was rebuilt as a new service with its own sources, method and slug. The registration was then pointed at the new descriptor with `updateMiner`. The services run deterministic code with no model calls and are served from https://sextant-miners.vercel.app. Code, descriptors, their SHA-256 manifest and every update transaction are in https://github.com/zkprobe/sextant-miners. Five passed the node's validation and are active: Sextant Media Provenance (6851, 5 of 5), Sextant Filing Count (7048, 5 of 5), Sextant Return Terms (6733, 4 of 5), Sextant Market Cap (6731, 3 of 5) and Sextant Return Archive (6970, 3 of 5). Sextant Stay Rates (6643), Sextant Night Audit (6969) and Sextant Swap Route (6829) still fail validation and stay rejected.

## WASM adapters

On the node today (2026-12-31 10:54 UTC) the wallet holds 46 Evaluator adapters that are the rank-1 canonical champion for their Intent. 41 were registered on or after 17 December and 5 on 15 and 16 December, ahead of the Part 2 window. Each adapter's page and the node's own decision are saved in `wasm/`. Intent definitions: https://devnode.telegraphprotocol.com/engine/v1/intents.

| Registration | Intent | Node decision | Win rate | Registered | Canonical since |
|---|---|---|---|---|---|
| [1432](wasm/VENDOR_VERIFY-1432/README.md) | VENDOR_VERIFY | won | 83.3% of 30 pairs | 2026-12-15 22:32 | 2026-12-16 01:18 |
| [1443](wasm/LIVE_PORT_CONGESTION-1443/README.md) | LIVE_PORT_CONGESTION | won | 91.3% of 23 pairs | 2026-12-15 22:38 | 2026-12-28 10:11 |
| [1445](wasm/REGULATORY_FILING_MONITOR-1445/README.md) | REGULATORY_FILING_MONITOR | first_canonical | 96.2% of 26 pairs | 2026-12-15 22:38 | 2026-12-17 06:37 |
| [1446](wasm/ASSET_RESERVE_ATTESTATION-1446/README.md) | ASSET_RESERVE_ATTESTATION | first_canonical | 86.7% of 30 pairs | 2026-12-15 22:38 | 2026-12-18 16:27 |
| [1480](wasm/PURCHASE_ORDER_VERIFY-1480/README.md) | PURCHASE_ORDER_VERIFY | first_canonical | 100.0% of 21 pairs | 2026-12-16 05:08 | 2026-12-16 13:10 |
| [1528](wasm/DOCUMENT_AUTHENTICITY-1528/README.md) | DOCUMENT_AUTHENTICITY | first_canonical | 81.5% of 27 pairs | 2026-12-17 17:31 | 2026-12-18 00:56 |
| [1556](wasm/NEWS_HEADLINES-1556/README.md) | NEWS_HEADLINES | won | 89.3% of 28 pairs | 2026-12-18 05:21 | 2026-12-18 15:40 |
| [1611](wasm/GAS_PRICE-1611/README.md) | GAS_PRICE | first_canonical | 100.0% of 24 pairs | 2026-12-19 02:03 | 2026-12-19 07:11 |
| [1717](wasm/PAYMENT_METHOD_VERIFY-1717/README.md) | PAYMENT_METHOD_VERIFY | first_canonical | 100.0% of 25 pairs | 2026-12-19 17:05 | 2026-12-20 13:35 |
| [1729](wasm/TRAVEL_DISRUPTION-1729/README.md) | TRAVEL_DISRUPTION | first_canonical | 100.0% of 23 pairs | 2026-12-19 23:04 | 2026-12-28 11:14 |
| [1873](wasm/DELIVERY_WINDOW_VERIFY-1873/README.md) | DELIVERY_WINDOW_VERIFY | won | 92.6% of 27 pairs | 2026-12-21 17:05 | 2026-12-26 11:19 |
| [1926](wasm/THREAT_INTELLIGENCE-1926/README.md) | THREAT_INTELLIGENCE | first_canonical | 100.0% of 30 pairs | 2026-12-22 05:21 | 2026-12-29 11:08 |
| [2050](wasm/CUSTOMER_TICKET_RESOLUTION-2050/README.md) | CUSTOMER_TICKET_RESOLUTION | won | 100.0% of 28 pairs | 2026-12-23 16:40 | 2026-12-28 02:06 |
| [2104](wasm/COMMERCE_PURCHASE_VERIFY-2104/README.md) | COMMERCE_PURCHASE_VERIFY | first_canonical | 100.0% of 28 pairs | 2026-12-25 00:20 | 2026-12-28 18:35 |
| [2105](wasm/DEEPFAKE_DETECTION-2105/README.md) | DEEPFAKE_DETECTION | won | 100.0% of 23 pairs | 2026-12-25 00:20 | 2026-12-28 18:37 |
| [2348](wasm/CONTRACT_OBLIGATION_AUDIT-2348/README.md) | CONTRACT_OBLIGATION_AUDIT | won | 90.0% of 30 pairs | 2026-12-29 01:37 | 2026-12-29 18:29 |
| [2360](wasm/TEXT_TO_SPEECH-2360/README.md) | TEXT_TO_SPEECH | won | 100.0% of 28 pairs | 2026-12-29 01:38 | 2026-12-29 18:54 |
| [2365](wasm/AI_TEXT_DETECTION-2365/README.md) | AI_TEXT_DETECTION | first_canonical | 83.3% of 24 pairs | 2026-12-29 01:44 | 2026-12-29 19:05 |
| [2399](wasm/URL_SCAN-2399/README.md) | URL_SCAN | won | 92.6% of 27 pairs | 2026-12-29 10:48 | 2026-12-29 22:00 |
| [2410](wasm/ONCHAIN_METRIC_VERIFY-2410/README.md) | ONCHAIN_METRIC_VERIFY | won | 93.1% of 29 pairs | 2026-12-29 10:54 | 2026-12-29 22:41 |
| [2411](wasm/MINING_HASHPRICE_VERIFY-2411/README.md) | MINING_HASHPRICE_VERIFY | won | 90.0% of 30 pairs | 2026-12-29 10:54 | 2026-12-29 22:44 |
| [2417](wasm/SANCTIONS_SCREENING_MATCH-2417/README.md) | SANCTIONS_SCREENING_MATCH | won | 93.3% of 30 pairs | 2026-12-29 10:54 | 2026-12-29 23:15 |
| [2424](wasm/SPORTS_SCORE-2424/README.md) | SPORTS_SCORE | won | 100.0% of 24 pairs | 2026-12-29 11:00 | 2026-12-29 23:25 |
| [2435](wasm/TASK_COMPLETION-2435/README.md) | TASK_COMPLETION | won | 100.0% of 28 pairs | 2026-12-29 11:07 | 2026-12-29 23:48 |
| [2459](wasm/CONTENT_VERIFICATION-2459/README.md) | CONTENT_VERIFICATION | won | 100.0% of 29 pairs | 2026-12-29 11:20 | 2026-12-30 00:29 |
| [2461](wasm/TELEGRAPH_KNOWLEDGE-2461/README.md) | TELEGRAPH_KNOWLEDGE | won | 100.0% of 28 pairs | 2026-12-29 11:20 | 2026-12-30 00:32 |
| [2462](wasm/TVL_LOOKUP-2462/README.md) | TVL_LOOKUP | won | 100.0% of 27 pairs | 2026-12-29 11:20 | 2026-12-30 00:33 |
| [2466](wasm/MEDIA_AUTHENTICITY_CHECK-2466/README.md) | MEDIA_AUTHENTICITY_CHECK | won | 96.4% of 28 pairs | 2026-12-29 11:26 | 2026-12-30 00:42 |
| [2479](wasm/FINANCIAL_DATA-2479/README.md) | FINANCIAL_DATA | first_canonical | 96.7% of 30 pairs | 2026-12-29 13:53 | 2026-12-30 01:46 |
| [2483](wasm/SPEECH_TO_TEXT-2483/README.md) | SPEECH_TO_TEXT | first_canonical | 92.0% of 25 pairs | 2026-12-29 13:53 | 2026-12-30 01:58 |
| [2491](wasm/SHIP_RATE_ETA-2491/README.md) | SHIP_RATE_ETA | won | 89.3% of 28 pairs | 2026-12-29 14:00 | 2026-12-30 02:19 |
| [2492](wasm/CHAT_COMPLETION-2492/README.md) | CHAT_COMPLETION | won | 93.1% of 29 pairs | 2026-12-29 14:00 | 2026-12-30 02:18 |
| [2498](wasm/VIDEO_VERIFICATION-2498/README.md) | VIDEO_VERIFICATION | first_canonical | 100.0% of 24 pairs | 2026-12-29 14:00 | 2026-12-30 02:34 |
| [2501](wasm/VALIDATOR_PERFORMANCE_VERIFY-2501/README.md) | VALIDATOR_PERFORMANCE_VERIFY | won | 90.0% of 30 pairs | 2026-12-29 14:01 | 2026-12-30 02:39 |
| [2506](wasm/WALLET_BALANCE_CHECK-2506/README.md) | WALLET_BALANCE_CHECK | won | 86.2% of 29 pairs | 2026-12-29 14:06 | 2026-12-30 02:51 |
| [2510](wasm/WEB_SEARCH-2510/README.md) | WEB_SEARCH | won | 86.2% of 29 pairs | 2026-12-29 14:06 | 2026-12-30 02:58 |
| [2514](wasm/SATELLITE_IMAGERY_ANALYSIS-2514/README.md) | SATELLITE_IMAGERY_ANALYSIS | won | 93.1% of 29 pairs | 2026-12-29 14:06 | 2026-12-30 03:08 |
| [2515](wasm/LIQUIDITY_DEPTH_VERIFY-2515/README.md) | LIQUIDITY_DEPTH_VERIFY | won | 90.0% of 30 pairs | 2026-12-29 14:06 | 2026-12-30 03:13 |
| [2516](wasm/CLOUD_RESOURCE_USAGE-2516/README.md) | CLOUD_RESOURCE_USAGE | won | 96.3% of 27 pairs | 2026-12-29 14:06 | 2026-12-30 03:13 |
| [2519](wasm/CORPORATE_REGISTRY_LOOKUP-2519/README.md) | CORPORATE_REGISTRY_LOOKUP | won | 96.6% of 29 pairs | 2026-12-29 14:12 | 2026-12-30 03:24 |
| [2520](wasm/SERVER_UPTIME_MONITOR-2520/README.md) | SERVER_UPTIME_MONITOR | won | 85.7% of 28 pairs | 2026-12-29 14:12 | 2026-12-30 03:27 |
| [2524](wasm/PLAGIARISM_DETECTION-2524/README.md) | PLAGIARISM_DETECTION | won | 79.3% of 29 pairs | 2026-12-29 14:13 | 2026-12-30 03:32 |
| [2526](wasm/RESEARCH_QUERY-2526/README.md) | RESEARCH_QUERY | won | 93.3% of 30 pairs | 2026-12-29 14:13 | 2026-12-30 03:40 |
| [2532](wasm/PACKAGE_STATUS-2532/README.md) | PACKAGE_STATUS | won | 93.1% of 29 pairs | 2026-12-29 14:13 | 2026-12-30 03:54 |
| [2540](wasm/CODE_REVIEW-2540/README.md) | CODE_REVIEW | won | 100.0% of 30 pairs | 2026-12-29 14:32 | 2026-12-30 04:06 |
| [2851](https://devnode.telegraphprotocol.com/api/wasm/2851) | VULNERABILITY_TRIAGE | won | 86.7% of 30 pairs | 2026-12-30 21:53 | 2026-12-31 00:33 |

### Since replaced (13)

Thirteen earlier adapters were canonical champions during Part 2 and have since lost rank 1, eleven to other wallets and two to the wallet's own newer adapters. The 35 replaced Part 2 adapters are filed as hackathon entries next to the champions. They stay in the git history and on the node.

| Registration | Intent | Replaced by |
|---|---|---|
| 1429 | REGRESSION_VERIFY | registration 2603 (another wallet) |
| 1431 | SERVER_UPTIME_MONITOR | registration 2520 (the wallet's own adapter) |
| 1439 | VULNERABILITY_TRIAGE | registration 2388 (another wallet) |
| 1486 | MEDIA_FORENSIC_VERIFY | registration 2558 (another wallet) |
| 1552 | CODE_GENERATION | registration 2343 (another wallet) |
| 1554 | TRANSACTION_RISK | registration 2610 (another wallet) |
| 1557 | CODE_PATCH_VERIFY | registration 2336 (another wallet) |
| 2014 | ONCHAIN_TX_LOOKUP | registration 2590 (another wallet) |
| 2107 | THREAT_INTELLIGENCE | registration 1926 (the wallet's own adapter) |
| 2396 | CARRIER_SERVICEABILITY | registration 2840 (another wallet) |
| 2406 | CHATBOT_CONVERSATION | registration 2896 (another wallet) |
| 2446 | WEATHER_FORECAST | registration 2654 (another wallet) |
| 2511 | IMAGE_CAPTIONING | registration 2898 (another wallet) |

## Evaluation pool material

Rows were uploaded between 2026-12-17 00:35 and 2026-12-28 15:39 UTC, signed with the registration wallet only. The node holds 119,973 rows for this wallet. On 2026-12-31 10:54 UTC 40,550 were eligible, 75,592 in quarantine, 3,827 rejected and 4 admitted. The table below was read on 2026-12-30. The node classes 106,797 of the rows as attested and 13,176 as unverified. 87 Intents are grounded in named public sources with a truth written from the source. The other 37 are constructed scenarios whose truth was computed by running code (the cards say which). Each Intent has a provenance card, except the 10 Intents added most recently, whose card records the node's counts and provenance only. The rows and their generators are protected evaluation material: they are not published here and go to reviewers through the private review path. The node's count per Intent and the hash of the sorted row hashes are in `eval-pool/node-state.json`, so a reviewer can match a delivered file to what the node holds.

| Intent | Rows on the node | Eligible | Node provenance class | Grounding | Provenance card |
|---|---|---|---|---|---|
| ACADEMIC_SEARCH_GENERAL | 2015 | 458 | attested 2015 | public | [card](eval-pool/cards/ACADEMIC_SEARCH_GENERAL.card.json) |
| AGENT_TASK_GENERAL | 180 | 147 | unverified 180 | constructed | [card](eval-pool/cards/AGENT_TASK_GENERAL.card.json) |
| AIR_QUALITY_INDEX_GENERAL | 970 | 194 | attested 970 | public | [card](eval-pool/cards/AIR_QUALITY_INDEX_GENERAL.card.json) |
| AI_TEXT_DETECTION_GENERAL | 520 | 55 | attested 520 | public | [card](eval-pool/cards/AI_TEXT_DETECTION_GENERAL.card.json) |
| API_HEALTH_CHECK_GENERAL | 413 | 258 | attested 233, unverified 180 | public | [card](eval-pool/cards/API_HEALTH_CHECK_GENERAL.card.json) |
| ASSET_RESERVE_ATTESTATION_GENERAL | 529 | 265 | attested 529 | public | [card](eval-pool/cards/ASSET_RESERVE_ATTESTATION_GENERAL.card.json) |
| B2B_IDENTITY_ENRICHMENT_GENERAL | 632 | 297 | attested 632 | public | [card](eval-pool/cards/B2B_IDENTITY_ENRICHMENT_GENERAL.card.json) |
| CHATBOT_CONVERSATION_GENERAL | 60 | 15 | unverified 60 | constructed | [card](eval-pool/cards/CHATBOT_CONVERSATION_GENERAL.card.json) |
| CHAT_COMPLETION_GENERAL | 202 | 201 | unverified 202 | constructed | [card](eval-pool/cards/CHAT_COMPLETION_GENERAL.card.json) |
| CLOUD_RESOURCE_USAGE_GENERAL | 72 | 18 | attested 72 | public | [card](eval-pool/cards/CLOUD_RESOURCE_USAGE_GENERAL.card.json) |
| CODE_GENERATION_GENERAL | 8 | 6 | unverified 8 | constructed | [card](eval-pool/cards/CODE_GENERATION_GENERAL.card.json) |
| CODE_PATCH_VERIFY_GENERAL | 227 | 138 | unverified 227 | constructed | [card](eval-pool/cards/CODE_PATCH_VERIFY_GENERAL.card.json) |
| CODE_REVIEW_GENERAL | 446 | 409 | unverified 446 | constructed | [card](eval-pool/cards/CODE_REVIEW_GENERAL.card.json) |
| COMMERCE_PURCHASE_VERIFY_GENERAL | 50 | 12 | unverified 50 | constructed | [card](eval-pool/cards/COMMERCE_PURCHASE_VERIFY_GENERAL.card.json) |
| CONTENT_EXTRACTION_GENERAL | 2594 | 120 | attested 2594 | public | [card](eval-pool/cards/CONTENT_EXTRACTION_GENERAL.card.json) |
| CONTENT_MODERATION_GENERAL | 168 | 61 | attested 168 | public | [card](eval-pool/cards/CONTENT_MODERATION_GENERAL.card.json) |
| CONTENT_VERIFICATION_GENERAL | 380 | 285 | attested 220, unverified 160 | constructed | [card](eval-pool/cards/CONTENT_VERIFICATION_GENERAL.card.json) |
| CONTRACT_OBLIGATION_AUDIT_GENERAL | 728 | 593 | unverified 728 | constructed | [card](eval-pool/cards/CONTRACT_OBLIGATION_AUDIT_GENERAL.card.json) |
| CORPORATE_REGISTRY_LOOKUP_GENERAL | 3495 | 158 | attested 3495 | public | [card](eval-pool/cards/CORPORATE_REGISTRY_LOOKUP_GENERAL.card.json) |
| CREDIT_SCORE_VERIFY_GENERAL | 77 | 17 | attested 77 | public | [card](eval-pool/cards/CREDIT_SCORE_VERIFY_GENERAL.card.json) |
| CROSS_CHAIN_STATE_VERIFY_GENERAL | 303 | 196 | attested 303 | public | [card](eval-pool/cards/CROSS_CHAIN_STATE_VERIFY_GENERAL.card.json) |
| CRYPTO_PRICE_USD | 154 | 1 | attested 153, unverified 1 | public | [card](eval-pool/cards/CRYPTO_PRICE_USD.card.json) |
| CRYPTO_TRANSFER_VERIFY_GENERAL | 1212 | 361 | attested 1212 | public | [card](eval-pool/cards/CRYPTO_TRANSFER_VERIFY_GENERAL.card.json) |
| CRYPTO_YIELD_RATE_GENERAL | 621 | 438 | attested 621 | public | [card](eval-pool/cards/CRYPTO_YIELD_RATE_GENERAL.card.json) |
| CURRENCY_EXCHANGE_CONVERT | 161 | 129 | attested 160, unverified 1 | public | [card](eval-pool/cards/CURRENCY_EXCHANGE_CONVERT.card.json) |
| CUSTOMER_TICKET_RESOLUTION_GENERAL | 366 | 285 | unverified 366 | constructed | [card](eval-pool/cards/CUSTOMER_TICKET_RESOLUTION_GENERAL.card.json) |
| CVE_LOOKUP_CVSS | 1903 | 249 | attested 1903 | public | [card](eval-pool/cards/CVE_LOOKUP_CVSS.card.json) |
| DEEPFAKE_DETECTION_GENERAL | 165 | 158 | attested 165 | public | [card](eval-pool/cards/DEEPFAKE_DETECTION_GENERAL.card.json) |
| DELIVERY_WINDOW_VERIFY_GENERAL | 191 | 134 | attested 191 | public | [card](eval-pool/cards/DELIVERY_WINDOW_VERIFY_GENERAL.card.json) |
| DNS_RECORD_LOOKUP_GENERAL | 1150 | 222 | attested 1150 | public | [card](eval-pool/cards/DNS_RECORD_LOOKUP_GENERAL.card.json) |
| DOCUMENT_AUTHENTICITY_GENERAL | 124 | 18 | unverified 124 | constructed | [card](eval-pool/cards/DOCUMENT_AUTHENTICITY_GENERAL.card.json) |
| EMAIL_SECURITY_GENERAL | 982 | 542 | attested 982 | public | [card](eval-pool/cards/EMAIL_SECURITY_GENERAL.card.json) |
| EMBEDDING_GENERATION_GENERAL | 79 | 29 | unverified 79 | constructed | [card](eval-pool/cards/EMBEDDING_GENERATION_GENERAL.card.json) |
| ENTITY_EXTRACTION_GENERAL | 659 | 536 | attested 659 | public | [card](eval-pool/cards/ENTITY_EXTRACTION_GENERAL.card.json) |
| EVENT_OUTCOME_RESOLUTION_GENERAL | 1704 | 874 | attested 1704 | public | [card](eval-pool/cards/EVENT_OUTCOME_RESOLUTION_GENERAL.card.json) |
| FACT_CHECK_GENERAL | 7857 | 1802 | attested 7857 | public | [card](eval-pool/cards/FACT_CHECK_GENERAL.card.json) |
| FARE_RULE_VERIFY_GENERAL | 101 | 11 | unverified 101 | constructed | [card](eval-pool/cards/FARE_RULE_VERIFY_GENERAL.card.json) |
| FINANCIAL_DATA_GENERAL | 3037 | 856 | attested 3037 | public | [card](eval-pool/cards/FINANCIAL_DATA_GENERAL.card.json) |
| FRAUD_DETECTION_GENERAL | 226 | 174 | unverified 226 | constructed | [card](eval-pool/cards/FRAUD_DETECTION_GENERAL.card.json) |
| FRAUD_RISK_GENERAL | 353 | 287 | unverified 353 | constructed | [card](eval-pool/cards/FRAUD_RISK_GENERAL.card.json) |
| FX_NOW_CAD | 161 | 3 | attested 160, unverified 1 | public | [card](eval-pool/cards/FX_NOW_CAD.card.json) |
| FX_NOW_EUR | 161 | 1 | attested 160, unverified 1 | public | [card](eval-pool/cards/FX_NOW_EUR.card.json) |
| FX_NOW_SEK | 161 | 1 | attested 160, unverified 1 | public | [card](eval-pool/cards/FX_NOW_SEK.card.json) |
| GAME_RESULT_GENERAL | 9740 | 3196 | attested 9740 | public | [card](eval-pool/cards/GAME_RESULT_GENERAL.card.json) |
| GAS_PRICE_GENERAL | 314 | 177 | attested 314 | public | [card](eval-pool/cards/GAS_PRICE_GENERAL.card.json) |
| GRAMMAR_SPELL_CHECK_GENERAL | 749 | 510 | unverified 749 | constructed | [card](eval-pool/cards/GRAMMAR_SPELL_CHECK_GENERAL.card.json) |
| GRID_POWER_PRICE_GENERAL | 1000 | 376 | attested 1000 | public | [card](eval-pool/cards/GRID_POWER_PRICE_GENERAL.card.json) |
| IMAGE_VERIFICATION_GENERAL | 162 | 151 | attested 162 | public | [card](eval-pool/cards/IMAGE_VERIFICATION_GENERAL.card.json) |
| INVOICE_LEDGER_RECONCILE_GENERAL | 2264 | 597 | unverified 2264 | constructed | [card](eval-pool/cards/INVOICE_LEDGER_RECONCILE_GENERAL.card.json) |
| IP_GEOLOCATION_GENERAL | 776 | 168 | attested 776 | public | [card](eval-pool/cards/IP_GEOLOCATION_GENERAL.card.json) |
| KEYWORD_EXTRACTION_GENERAL | 123 | 66 | unverified 123 | constructed | [card](eval-pool/cards/KEYWORD_EXTRACTION_GENERAL.card.json) |
| KYC_BIOMETRIC_LIVENESS_GENERAL | 160 | 160 | attested 160 | public | [card](eval-pool/cards/KYC_BIOMETRIC_LIVENESS_GENERAL.card.json) |
| LANGUAGE_GENERATION_GENERAL | 177 | 143 | unverified 177 | constructed | [card](eval-pool/cards/LANGUAGE_GENERATION_GENERAL.card.json) |
| LANGUAGE_TRANSLATION_GENERAL | 2377 | 488 | attested 2377 | public | [card](eval-pool/cards/LANGUAGE_TRANSLATION_GENERAL.card.json) |
| LIQUIDITY_DEPTH_VERIFY_GENERAL | 705 | 648 | attested 705 | public | [card](eval-pool/cards/LIQUIDITY_DEPTH_VERIFY_GENERAL.card.json) |
| LIVE_PORT_CONGESTION_GENERAL | 215 | 123 | attested 215 | public | [card](eval-pool/cards/LIVE_PORT_CONGESTION_GENERAL.card.json) |
| LIVE_SHELF_PRICE_GENERAL | 249 | 184 | attested 249 | public | [card](eval-pool/cards/LIVE_SHELF_PRICE_GENERAL.card.json) |
| LLM_OUTPUT_EVALUATION_GENERAL | 2146 | 283 | attested 1530, unverified 616 | public | [card](eval-pool/cards/LLM_OUTPUT_EVALUATION_GENERAL.card.json) |
| LOAN_INTEREST_RATE_QUOTE_GENERAL | 620 | 111 | attested 620 | public | [card](eval-pool/cards/LOAN_INTEREST_RATE_QUOTE_GENERAL.card.json) |
| MACRO_ECONOMIC_INDICATOR_GENERAL | 3393 | 635 | attested 3393 | public | [card](eval-pool/cards/MACRO_ECONOMIC_INDICATOR_GENERAL.card.json) |
| MALWARE_DETECTION_HASH | 268 | 64 | attested 268 | public | [card](eval-pool/cards/MALWARE_DETECTION_HASH.card.json) |
| MEDIA_AUTHENTICITY_CHECK_GENERAL | 156 | 156 | attested 156 | public | [card](eval-pool/cards/MEDIA_AUTHENTICITY_CHECK_GENERAL.card.json) |
| MINING_HASHPRICE_VERIFY_GENERAL | 1677 | 441 | attested 1677 | public | [card](eval-pool/cards/MINING_HASHPRICE_VERIFY_GENERAL.card.json) |
| NEWS_HEADLINES_GENERAL | 439 | 256 | attested 439 | public | [card](eval-pool/cards/NEWS_HEADLINES_GENERAL.card.json) |
| NEWS_SEARCH_GENERAL | 227 | 218 | attested 227 | public | [card](eval-pool/cards/NEWS_SEARCH_GENERAL.card.json) |
| ONCHAIN_METRIC_VERIFY_GENERAL | 726 | 54 | attested 726 | public | [card](eval-pool/cards/ONCHAIN_METRIC_VERIFY_GENERAL.card.json) |
| ONCHAIN_TX_LOOKUP_GENERAL | 4046 | 527 | attested 4046 | public | [card](eval-pool/cards/ONCHAIN_TX_LOOKUP_GENERAL.card.json) |
| OPTIMAL_EXECUTION_ROUTE_GENERAL | 233 | 39 | unverified 233 | constructed | [card](eval-pool/cards/OPTIMAL_EXECUTION_ROUTE_GENERAL.card.json) |
| PACKAGE_STATUS_GENERAL | 196 | 158 | unverified 196 | constructed | [card](eval-pool/cards/PACKAGE_STATUS_GENERAL.card.json) |
| PAYMENT_METHOD_VERIFY_GENERAL | 921 | 240 | attested 761, unverified 160 | constructed | [card](eval-pool/cards/PAYMENT_METHOD_VERIFY_GENERAL.card.json) |
| PORT_SCAN_AUDIT_GENERAL | 160 | 151 | unverified 160 | constructed | [card](eval-pool/cards/PORT_SCAN_AUDIT_GENERAL.card.json) |
| PURCHASE_ORDER_VERIFY_GENERAL | 632 | 193 | unverified 472, attested 160 | public | [card](eval-pool/cards/PURCHASE_ORDER_VERIFY_GENERAL.card.json) |
| QUESTION_ANSWERING_GENERAL | 3280 | 1333 | attested 3280 | public | [card](eval-pool/cards/QUESTION_ANSWERING_GENERAL.card.json) |
| REGULATORY_FILING_MONITOR_GENERAL | 5522 | 384 | attested 5522 | public | [card](eval-pool/cards/REGULATORY_FILING_MONITOR_GENERAL.card.json) |
| RESEARCH_QUERY_GENERAL | 1124 | 291 | attested 1124 | public | [card](eval-pool/cards/RESEARCH_QUERY_GENERAL.card.json) |
| RESEARCH_SYNTHESIS_GENERAL | 239 | 213 | attested 239 | public | [card](eval-pool/cards/RESEARCH_SYNTHESIS_GENERAL.card.json) |
| RETURN_POLICY_VERIFY_GENERAL | 131 | 11 | attested 131 | public | [card](eval-pool/cards/RETURN_POLICY_VERIFY_GENERAL.card.json) |
| ROUTE_ETA_GENERAL | 339 | 23 | attested 339 | public | [card](eval-pool/cards/ROUTE_ETA_GENERAL.card.json) |
| SANCTIONS_SCREENING_MATCH_GENERAL | 5047 | 1148 | attested 5047 | public | [card](eval-pool/cards/SANCTIONS_SCREENING_MATCH_GENERAL.card.json) |
| SATELLITE_IMAGERY_ANALYSIS_GENERAL | 112 | 7 | attested 112 | public | [card](eval-pool/cards/SATELLITE_IMAGERY_ANALYSIS_GENERAL.card.json) |
| SECURITY_REVIEW_GENERAL | 339 | 229 | attested 339 | public | [card](eval-pool/cards/SECURITY_REVIEW_GENERAL.card.json) |
| SEMANTIC_SIMILARITY_GENERAL | 457 | 437 | unverified 457 | constructed | [card](eval-pool/cards/SEMANTIC_SIMILARITY_GENERAL.card.json) |
| SENSOR_TELEMETRY_VERIFY_GENERAL | 8 | 4 | attested 8 | public | [card](eval-pool/cards/SENSOR_TELEMETRY_VERIFY_GENERAL.card.json) |
| SENTIMENT_ANALYSIS_GENERAL | 769 | 453 | attested 569, unverified 200 | public | [card](eval-pool/cards/SENTIMENT_ANALYSIS_GENERAL.card.json) |
| SERVER_UPTIME_MONITOR_GENERAL | 512 | 490 | unverified 342, attested 170 | constructed | [card](eval-pool/cards/SERVER_UPTIME_MONITOR_GENERAL.card.json) |
| SHIPMENT_DELAY_RISK_GENERAL | 324 | 212 | attested 324 | public | [card](eval-pool/cards/SHIPMENT_DELAY_RISK_GENERAL.card.json) |
| SKU_IN_STOCK_GENERAL | 166 | 161 | attested 166 | public | [card](eval-pool/cards/SKU_IN_STOCK_GENERAL.card.json) |
| SLA_COMPLIANCE_GENERAL | 544 | 153 | attested 544 | public | [card](eval-pool/cards/SLA_COMPLIANCE_GENERAL.card.json) |
| SMART_CONTRACT_AUDIT_GENERAL | 955 | 629 | unverified 955 | constructed | [card](eval-pool/cards/SMART_CONTRACT_AUDIT_GENERAL.card.json) |
| SPORTS_SCORE_GENERAL | 998 | 326 | attested 998 | public | [card](eval-pool/cards/SPORTS_SCORE_GENERAL.card.json) |
| SSL_VERIFICATION_CERT | 161 | 69 | unverified 161 | constructed | [card](eval-pool/cards/SSL_VERIFICATION_CERT.card.json) |
| STOCK_PRICE_ASX_EQUITY | 162 | 2 | attested 160, unverified 2 | public | [card](eval-pool/cards/STOCK_PRICE_ASX_EQUITY.card.json) |
| STOCK_PRICE_US_EQUITY | 158 | 0 | attested 158 | public | [card](eval-pool/cards/STOCK_PRICE_US_EQUITY.card.json) |
| STORM_ALERT_GENERAL | 761 | 638 | attested 761 | public | [card](eval-pool/cards/STORM_ALERT_GENERAL.card.json) |
| TASK_COMPLETION_GENERAL | 176 | 170 | unverified 176 | constructed | [card](eval-pool/cards/TASK_COMPLETION_GENERAL.card.json) |
| TASK_EXECUTION_QUALITY_GENERAL | 673 | 490 | unverified 673 | constructed | [card](eval-pool/cards/TASK_EXECUTION_QUALITY_GENERAL.card.json) |
| TELEGRAPH_KNOWLEDGE_GENERAL | 47 | 12 | attested 47 | public | [card](eval-pool/cards/TELEGRAPH_KNOWLEDGE_GENERAL.card.json) |
| TEXT_AUTHENTICITY_CHECK_GENERAL | 841 | 329 | attested 841 | public | [card](eval-pool/cards/TEXT_AUTHENTICITY_CHECK_GENERAL.card.json) |
| TEXT_CLASSIFICATION_GENERAL | 838 | 622 | attested 838 | public | [card](eval-pool/cards/TEXT_CLASSIFICATION_GENERAL.card.json) |
| TEXT_GENERATION_GENERAL | 418 | 229 | unverified 418 | constructed | [card](eval-pool/cards/TEXT_GENERATION_GENERAL.card.json) |
| TEXT_SUMMARIZATION_GENERAL | 984 | 658 | attested 984 | public | [card](eval-pool/cards/TEXT_SUMMARIZATION_GENERAL.card.json) |
| THREAT_INTELLIGENCE_INDICATOR | 1440 | 255 | attested 1440 | public | [card](eval-pool/cards/THREAT_INTELLIGENCE_INDICATOR.card.json) |
| THREAT_IP_REPUTATION_GENERAL | 844 | 262 | attested 844 | public | [card](eval-pool/cards/THREAT_IP_REPUTATION_GENERAL.card.json) |
| TOKEN_HOLDER_COUNT_GENERAL | 277 | 241 | attested 277 | public | [card](eval-pool/cards/TOKEN_HOLDER_COUNT_GENERAL.card.json) |
| TOKEN_TOTAL_SUPPLY_VERIFY_GENERAL | 419 | 333 | attested 419 | public | [card](eval-pool/cards/TOKEN_TOTAL_SUPPLY_VERIFY_GENERAL.card.json) |
| TRANSACTION_RISK_GENERAL | 367 | 271 | unverified 197, attested 170 | constructed | [card](eval-pool/cards/TRANSACTION_RISK_GENERAL.card.json) |
| TRAVEL_DISRUPTION_GENERAL | 284 | 209 | unverified 168, attested 116 | constructed | [card](eval-pool/cards/TRAVEL_DISRUPTION_GENERAL.card.json) |
| TRAVEL_TRANSIT_LOCK_GENERAL | 175 | 136 | unverified 175 | constructed | [card](eval-pool/cards/TRAVEL_TRANSIT_LOCK_GENERAL.card.json) |
| TVL_LOOKUP_GENERAL | 1578 | 774 | attested 1578 | public | [card](eval-pool/cards/TVL_LOOKUP_GENERAL.card.json) |
| TWITTER_SEARCH_GENERAL | 53 | 35 | unverified 53 | constructed | [card](eval-pool/cards/TWITTER_SEARCH_GENERAL.card.json) |
| URL_SAFE_GENERAL | 359 | 291 | attested 359 | public | [card](eval-pool/cards/URL_SAFE_GENERAL.card.json) |
| URL_SCAN_VERDICT | 180 | 131 | attested 180 | public | [card](eval-pool/cards/URL_SCAN_VERDICT.card.json) |
| VALIDATOR_PERFORMANCE_VERIFY_GENERAL | 1163 | 226 | attested 1163 | public | [card](eval-pool/cards/VALIDATOR_PERFORMANCE_VERIFY_GENERAL.card.json) |
| VENDOR_VERIFY_GENERAL | 96 | 59 | unverified 96 | constructed | [card](eval-pool/cards/VENDOR_VERIFY_GENERAL.card.json) |
| VESSEL_TELEMETRY_VERIFY_GENERAL | 194 | 170 | attested 194 | public | [card](eval-pool/cards/VESSEL_TELEMETRY_VERIFY_GENERAL.card.json) |
| VIDEO_VERIFICATION_GENERAL | 168 | 157 | attested 168 | public | [card](eval-pool/cards/VIDEO_VERIFICATION_GENERAL.card.json) |
| VULNERABILITY_TRIAGE_GENERAL | 5865 | 1724 | attested 5865 | public | [card](eval-pool/cards/VULNERABILITY_TRIAGE_GENERAL.card.json) |
| WALLET_BALANCE_CHECK_GENERAL | 513 | 396 | attested 513 | public | [card](eval-pool/cards/WALLET_BALANCE_CHECK_GENERAL.card.json) |
| WAREHOUSE_INVENTORY_GENERAL | 244 | 46 | attested 208, unverified 36 | constructed | [card](eval-pool/cards/WAREHOUSE_INVENTORY_GENERAL.card.json) |
| WASH_TRADING_DETECTION_GENERAL | 420 | 380 | unverified 420 | constructed | [card](eval-pool/cards/WASH_TRADING_DETECTION_GENERAL.card.json) |
| WEATHER_CHECK_TEMPERATURE | 162 | 1 | attested 160, unverified 2 | public | [card](eval-pool/cards/WEATHER_CHECK_TEMPERATURE.card.json) |
| WEATHER_FORECAST_GENERAL | 605 | 386 | attested 605 | public | [card](eval-pool/cards/WEATHER_FORECAST_GENERAL.card.json) |
| WEATHER_FORECAST_VERIFY_GENERAL | 7158 | 1457 | attested 7158 | public | [card](eval-pool/cards/WEATHER_FORECAST_VERIFY_GENERAL.card.json) |
| WEB_SEARCH_GENERAL | 876 | 325 | attested 876 | public | [card](eval-pool/cards/WEB_SEARCH_GENERAL.card.json) |

## MCP use

Each service has a real request answered through Telegraph MCP with the receipt kept: [evidence/mcp-evidence.md](evidence/mcp-evidence.md). Client: `tools/mcp_asks.py`, JSON-RPC over stdio to `@telegraphprotocol/telegraph-protocol-mcp` 2.4.0 (API-key mode, escrow rail). Network: the Telegraph devnode, Ethereum Sepolia testnet. Each ask cost 0.01 USD and settles in the next epoch.

## Hackathon entries

Every item above is filed as an entry of the Anjoman hackathon, under the Anjoman account of the registration wallet: 226 miner entries, 83 adapter entries (the champions and the replaced Part 2 adapters) and 116,161 evaluation entries, one for each row that the node has not rejected plus one per Intent that describes the whole batch. [submissions/README.md](submissions/README.md) explains how each entry was signed and sent and how to check it against the node. The `entries/` files there are the server's own copies of the entries.

## Reproduce

- Services: `cd services && node test/call.mjs <route> "<question>"` (Node 20 or later; the model routes read `GMI_API_KEY` from the environment).
- Descriptors: `sha256sum descriptors/*.yaml` equals `descriptors/manifest.json`. `curl -s https://devnode.telegraphprotocol.com/api/miners/<registration id>` shows the same hash.
- Adapters: `curl -s https://devnode.telegraphprotocol.com/api/wasm/<registration id>`.
- Everything above: `python3 verify.py` (Python 3.8 or later, standard library only; `--offline` checks only the files).
- Pool counts: `curl -s 'https://devnode.telegraphprotocol.com/api/evalpool/submissions/mine?submitter=0x8b224783fe5b3c52b7db0cb9b1754f8812b75287&intent_id=<INTENT>_GENERAL&limit=5000'`.

Apache-2.0.
