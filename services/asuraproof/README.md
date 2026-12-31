# AsuraProof

Standalone public-data and structured-verification suite serving all 136 Telegraph Protocol Season II Part 2 Intents, deployed on Vercel `syd1` at https://asuraproof.vercel.app.

## Architecture

- `api/index.js`: Unified HTTP 200 JSON router dispatching all 136 distinct `asuraproof-*` verification routes.
- `lib/core.mjs`: Shared timeout-bounded HTTP/JSON client, TTL cache, schema coercer and structured model gateway.
- `lib/infra_chain.mjs`: Ten road routing, beacon-chain, datacenter, uptime, air-quality, cross-chain and transaction risk routes.
- `lib/commerce_media_social.mjs`: Ten sports, headlines, product authenticity, travel fare/lock, social-bot, text provenance and media authenticity routes.
- `lib/agent_eval_knowledge.mjs`: Ten content verification, moderation, output evaluation, multi-step agent, support and Telegraph protocol knowledge routes.
- `lib/markets_fx_macro.mjs`: Thirteen spot crypto, US equity, institutional FX, currency conversion, market metrics, Fed/FRED rate, World Bank WDI, DeFi yield, credit, BIN and event-resolution routes.
- `lib/onchain_defi_analytics.mjs`: Twelve multi-chain gas, wallet balance, tx receipt, archive block metric, holder census, token supply, protocol TVL, pool depth, DEX router, Chainlink PoR, Bitcoin hashprice and wash-trading routes.
- `lib/cyber_net_infra.mjs`: Fifteen TLS handshake, NVD CVSS, EPSS/KEV triage, URL safety, malware hash, threat IOC, IP reputation/geolocation, dual-DoH DNS, email security, port exposure, API health, cloud capacity and fraud-risk routes.
- `lib/weather_geo_logistics.mjs`: Fifteen live temperature, hourly/ERA5 weather, storm alert, Sentinel-2/EONET Earth observation, CAISO/ENTSO-E LMP, USGS sensor, Digitraffic AIS, IMF PortWatch, carrier, parcel, freight and FAA disruption routes.
- `lib/enterprise_retail_compliance.mjs`: Fourteen OFAC/Chainalysis sanctions, GLEIF/EDGAR registry, filing radar, Wikidata B2B profile, EU VIES KYB, biometric PAD liveness, document/contract/PO/invoice/SLA/warehouse and Open Prices retail routes.
- `lib/travel_search_research.mjs`: Eleven flight/hotel inventory, merchant return window, OpenAlex/Europe PMC scholarly search, cited research, evidence synthesis, claim fact-check, web/news/social search and deductive QA routes.
- `lib/code_media_forensics.mjs`: Eleven code synthesis, code review, GitHub check-run patch verify, OWASP/OSV security review, Solidity audit, deepfake/image/video/media forensics, vision captioning and speech transcription routes.
- `lib/nlp_speech_embeddings.mjs`: Fifteen stylometric AI detection, shingle plagiarism, sentiment, constrained classification, content/entity/keyphrase extraction, proofreading, translation, composition, summarization, dialogue, unit-norm vector embedding, STS similarity and SSML speech synthesis routes.
- `public/d/*.yaml`: Byte-pinned miner descriptors registered on Ethereum Sepolia.
