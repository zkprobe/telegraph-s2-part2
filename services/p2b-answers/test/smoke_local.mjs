// End-to-end in-process verification of all 22 p2b-answers routes against fresh inputs.
import { call } from "./call.mjs";

const CASES = [
  ["filing", { question: "Has Apple Inc (AAPL) filed a 10-K on SEC EDGAR recently, and on what date was it filed?" }, ["entity", "form_type"]],
  ["web", { question: "What is the current price of Bitcoin in USD and recent news on Federal Reserve interest rates?" }, ["result_count"]],
  ["synthesis", { question: "Synthesize recent peer-reviewed findings across multiple studies on CRISPR base editing for sickle cell disease." }, ["source_count"]],
  ["vendor", { question: "Verify vendor profile before onboarding: Vendor: Northwind Industrial GmbH. Type: Private limited company. Registered: 2019-04-12. IBAN: DE89370400440532013000. Sanctions: Clear. Missing beneficial ownership form." }, ["verdict"]],
  ["docauth", { question: "Audit this invoice PDF: Issued 2026-10-15, metadata modified 2026-10-19. Subtotal: $2,400.00, Tax: $192.00, Grand Total: $2,692.00." }, ["verdict"]],
  ["port", { question: "How busy is the Port of Rotterdam right now based on daily vessel calls and marine conditions?" }, ["port", "congestion_level"]],
  ["grid", { question: "What is the current day-ahead wholesale electricity price in Germany (DE-LU) in EUR/MWh?" }, ["price_per_mwh"]],
  ["shelf", { question: "Compare shelf prices for hazelnut spread barcode 3017620422003 listed at $5.49 at Store A and $4.89 at Store B." }, ["price", "lowest_price"]],
  ["sku", { question: "Is SKU B09XS7JWHH in stock if physical on-hand is 34 units, allocated is 26 units, and floor buffer is 3 units?" }, ["in_stock", "available_quantity"]],
  ["parcel", { question: "Check parcel tracking number 1Z999AA10123456784 with scan events 2026-12-18T08:10:00Z Louisville Hub and 2026-12-19T06:40:00Z Out for Delivery Oakland." }, ["carrier", "checksum_valid"]],
  ["freight", { question: "Quote carrier shipping rates and transit days for a 4 kg parcel (40x30x25 cm) from 94107 to 10001 shipped on 2026-12-21." }, ["billable_weight_kg", "lowest_rate_usd"]],
  ["delivery", { question: "Committed delivery appointment window was 2026-12-18T13:00:00Z to 2026-12-18T15:00:00Z; carrier POD scan occurred at 2026-12-18T14:35:00Z." }, ["within_window", "status"]],
  ["sla", { question: "Did the payment gateway meet its 99.95% monthly uptime SLA over a 30-day month given 31 minutes of unplanned outage?" }, ["verdict", "compliant"]],
  ["contract", { question: "Audit obligations as of 2026-12-20: Section 2.1 Vendor shall deliver Phase 1 SDK by 2026-11-30. Section 3.2 Buyer pays $45,000 Net 30 upon acceptance. Section 5.4 Liability capped at $90,000." }, ["verdict", "obligations"]],
  ["po", { question: "Verify PO-7741 for vendor Apex Precision: 120 units @ $350, Q4 budget line $50,000 with $4,000 already committed." }, ["po_number", "amount", "budget_remaining"]],
  ["reconcile", { question: "Three-way match PO-4410 (100 units @ $25.00, total $2,500.00), Goods Receipt GRN-902 (96 units received, total $2,400.00), and Invoice INV-310 (100 units @ $25.00, total $2,500.00)." }, ["reconciled", "variance_amount"]],
  ["warehouse", { question: "How many units of SKU M-4401 are available in fulfilment centre East: bin A1 holds 65 units, bin A2 holds 55 units, allocated to open orders: 95, reorder point: 30, target par: 180?" }, ["on_hand", "available_to_promise", "reorder_triggered"]],
  ["patch", { question: "Verify whether this Python patch safely fixes zero-division in mean(xs):\n+++ b/stats.py\n@@ -1,2 +1,4 @@\n def mean(xs):\n+    if not xs:\n+        return 0.0\n     return sum(xs) / len(xs)" }, ["verdict", "patch_safe"]],
  ["telemetry", { question: "Verify cold-storage sensor telemetry against spec range 2.0 to 8.0 C for readings: [3.8, 4.0, 4.1, 3.9, 9.7, 4.0]." }, ["verdict", "anomaly_detected", "out_of_bounds_count"]],
  ["entities", { question: "Extract named entities: On 14 November 2026, Dr. Elena Rostova at Moderna Inc. in Cambridge announced a $125 million grant representing 18.5% of R&D." }, ["entities"]],
  ["summarize", { question: "Summarize: Global solar PV additions reached 447 GW in 2024, up 33% year-over-year, led by utility-scale installations in Asia and Europe while module prices fell 26% due to polysilicon oversupply." }, ["summary"]],
  ["codegen", { question: "Write a Python function merge_intervals(intervals: list[tuple[int, int]]) -> list[tuple[int, int]] that merges overlapping closed intervals in O(n log n) time." }, ["language", "code"]],
  ["deepfake", { media_url: "https://upload.wikimedia.org/wikipedia/commons/a/a7/Camponotus_flavomarginatus_ant.jpg", question: "Analyze https://upload.wikimedia.org/wikipedia/commons/a/a7/Camponotus_flavomarginatus_ant.jpg for deepfake or synthetic generation artifacts." }, ["verdict", "evidence"]],
  ["hotel", { hotel: "Park Regis City Centre Sydney", check_in: "2026-12-26", nights: "2", question: "Are rooms available at Park Regis City Centre in Sydney checking in 2026-12-26 for 2 nights?" }, ["hotel", "available"]],
  ["imgverify", { image_url: "https://upload.wikimedia.org/wikipedia/commons/a/a7/Camponotus_flavomarginatus_ant.jpg", question: "Verify provenance and authenticity of https://upload.wikimedia.org/wikipedia/commons/a/a7/Camponotus_flavomarginatus_ant.jpg." }, ["verdict", "evidence"]],
  ["translate", { text: "Quarterly operating cash flow increased by 18.4% to $412 million, driven by disciplined working-capital management.", target_language: "French", question: "Translate into French: Quarterly operating cash flow increased by 18.4% to $412 million, driven by disciplined working-capital management." }, ["translation", "target_language", "brief"]],
  ["scaudit", { question: "Audit this Solidity contract for vulnerabilities:\npragma solidity ^0.8.20;\ncontract SimpleVault {\n  mapping(address => uint256) public balances;\n  function deposit() external payable { balances[msg.sender] += msg.value; }\n  function withdraw(uint256 amt) external {\n    require(balances[msg.sender] >= amt, 'insufficient');\n    (bool ok, ) = msg.sender.call{value: amt}('');\n    require(ok, 'transfer failed');\n    balances[msg.sender] -= amt;\n  }\n}" }, ["verdict", "risk_level"]],
  ["carrier", { carrier: "USPS", area: "99501", question: "Does USPS serve Anchorage, AK 99501 and which services are available?" }, ["carrier", "serviceable"]],
  ["delayrisk", { shipment: "Ocean container from Shanghai to Rotterdam via Suez / Red Sea in December", question: "Assess shipment delay risk for an ocean FCL container shipping from Shanghai to Rotterdam this week." }, ["risk_level", "delay_probability"]],
  ["extract", { content: "Invoice #INV-8821 from Acme Cloud Ltd dated 2026-11-30 for Total Due: $14,250.00 (Net 30).", fields: "invoice_number, vendor, date, total", question: "Extract invoice_number, vendor, date and total from: Invoice #INV-8821 from Acme Cloud Ltd dated 2026-11-30 for Total Due: $14,250.00 (Net 30)." }, ["content", "brief"]],
  ["macro", { indicator: "unemployment rate", country: "Japan", year: "2022", question: "What was Japan's unemployment rate in 2022?" }, ["rate_pct"]],
  ["cloud", { question: "Audit cluster utilization: 28 GiB used of 32 GiB RAM, 14 vCPUs used of 16 vCPUs on production API node; check GitHub status too." }, ["verdict", "utilization_pct"]],
  ["credit", { question: "Evaluate borrower profile: FICO score 748, gross monthly income $8,500, total monthly debt payments $2,550, card balance $2,400 on $15,000 limit." }, ["verdict", "credit_score", "dti_pct"]],
  ["apihealth", { url: "https://api.frankfurter.dev/v1/latest?base=USD&symbols=EUR", question: "Check API health and latency of https://api.frankfurter.dev/v1/latest?base=USD&symbols=EUR." }, ["verdict", "healthy", "http_status"]],
];

let bad = 0;
for (const [route, params, reqFields] of CASES) {
  const { ms, out } = await call(route, params);
  const miss = reqFields.filter((k) => out[k] === undefined || out[k] === null || out[k] === "");
  const txt = String(out.reason || out.answer || "").replace(/\s+/g, " ");
  const hasBad = /^(Insufficient data|Uncertain|I cannot)/i.test(txt);
  const ok = out.found !== false && miss.length === 0 && !hasBad && txt.length >= 30;
  if (!ok) bad++;
  console.log(`${ok ? "OK " : "BAD"} ${route.padEnd(11)} ${String(ms).padStart(5)}ms ai=${String(out.ai_generated).padEnd(5)} miss=${miss.join(",") || "-"} | ${txt.slice(0, 115)}`);
}
console.log(`Total: ${CASES.length - bad}/${CASES.length} passed`);
process.exit(bad ? 1 : 0);
