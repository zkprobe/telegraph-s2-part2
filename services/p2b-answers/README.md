# telegraph-answers-p2b

Public-data and structured-verification answer services for twenty-two Telegraph Season II Part 2 intents across Business and Commerce, Healthcare and Life Sciences and Science and Engineering. Each route runs deterministic verification or fetches live public records first, then answers in the intent's own typed fields.

Live at https://telegraph-answers-p2b.vercel.app (deployed in `syd1`). Call `GET /<route>?question=...` or pass the named query parameters. Every route answers HTTP 200 JSON with `answer`, `reason`, `summary`, `confidence` and the intent's schema fields.

| Route | Intent | Primary sources and verification logic |
|---|---|---|
| `/filing` | REGULATORY_FILING_MONITOR | SEC EDGAR submissions and XBRL facts, SEC full-text search index, U.S. Federal Register API |
| `/web` | WEB_SEARCH | CoinGecko spot feed, ECB FX via Frankfurter, USGS seismic feed, DuckDuckGo Instant Answers, English Wikipedia REST, Google News RSS |
| `/synthesis` | RESEARCH_SYNTHESIS | OpenAlex works, PubMed E-utilities and Crossref parallel retrieval plus series difference-of-differences |
| `/vendor` | VENDOR_VERIFY | GLEIF Global LEI Index, SEC EDGAR, EU VIES VAT check, domain RDAP and ISO 13616 IBAN / IRS EIN / ISO 17442 LEI check digits |
| `/docauth` | DOCUMENT_AUTHENTICITY | SHA-256 digest matching, metadata chronology audit, subtotal/tax/discount cross-footing, IBAN/ISBN check digits, Crossref DOI lookup |
| `/port` | LIVE_PORT_CONGESTION | IMF PortWatch daily vessel-call index (14-day baseline) and Open-Meteo marine wave telemetry |
| `/grid` | GRID_POWER_PRICE | NYISO day-ahead zonal LBMP tables, Fraunhofer ISE Energy-Charts / ENTSO-E European bidding zones, EPEX Spot market feed |
| `/shelf` | LIVE_SHELF_PRICE | Open Prices crowd-audited retail receipts, Open Food Facts catalog and GTIN check-digit arithmetic |
| `/sku` | SKU_IN_STOCK | Available-to-sell ledger computation (on-hand minus allocations and buffers) and Open Food Facts GTIN lookup |
| `/parcel` | PACKAGE_STATUS | UPS 1Z mod-10, UPU S10 mod-11, USPS GS1-128, FedEx and DHL Express waybill validators plus scan-timeline elapsed hours |
| `/freight` | SHIP_RATE_ETA | Dimensional weight (5000 cm3/kg and 139 in3/lb), Haversine carrier zones, published rate tiers and business-day delivery ETAs |
| `/delivery` | DELIVERY_WINDOW_VERIFY | ISO-8601 timezone and local clock appointment-window comparison with exact early/late minute variance |
| `/sla` | SLA_COMPLIANCE | Monthly, weekly and annual uptime downtime-budget calculator, maintenance carve-outs and p95/p99 latency checks |
| `/contract` | CONTRACT_OBLIGATION_AUDIT | Clause deliverable, payment term, liability cap and reference-date overdue obligation audit plus Federal Register CFR lookup |
| `/po` | PURCHASE_ORDER_VERIFY | ERP register row matching, line-item extension recomputation and budget-line encumbrance headroom |
| `/reconcile` | INVOICE_LEDGER_RECONCILE | Three-way PO, goods receipt and supplier invoice matching with exact verified payable and variance calculation |
| `/warehouse` | WAREHOUSE_INVENTORY | Multi-bin physical rollup, open-order allocations, net available-to-promise (ATP), reorder triggers and cycle-count variance |
| `/patch` | CODE_PATCH_VERIFY | Unified diff parser, delimiter balance check and static security pattern scan paired with specification review |
| `/telemetry` | SENSOR_TELEMETRY_VERIFY | Time-series mean, median, standard deviation, z-score outlier, flatline and spec-envelope breach counter plus USGS live feed |
| `/entities` | ENTITY_EXTRACTION | Character-offset span extraction (dates, money, percentages, URLs) paired with typed named-entity classification |
| `/summarize` | TEXT_SUMMARIZATION | Figure-anchored executive summarization of passages and fetched web documents |
| `/codegen` | CODE_GENERATION | Language-aware, type-annotated, boundary-checked code generation with complexity analysis |

## Run and test

```
node --test test/*.test.mjs
node test/call.mjs <route> "<question>" [name=value ...]
node test/smoke_local.mjs
```

The model routes read `GMI_API_KEY` from the environment (`LLM_MODEL` defaults to `Qwen/Qwen3.8-Flash`). Each descriptor in `public/d/` is served byte for byte as registered on chain.

Apache-2.0.
