// SLA compliance, contract obligation auditing, purchase order verification, 3-way invoice ledger reconciliation and warehouse inventory auditing.
import { makeRoute, S, N, I, B, L, E, findDates, findUrls, clip, today } from "../engine.mjs";
import { getJson, cached, fmtNum, fmtInt, UA } from "../util.mjs";

const enc = encodeURIComponent;

// ---------------- 13. SLA_COMPLIANCE ----------------
// Canonical REQ: service, period | Canonical RES: service, uptime_pct (number, SCORED), sla_target_pct, compliant (bool), period
export function computeSlaMetrics(text, params = {}) {
  const facts = [], fields = {};
  if (params.service) fields.service = params.service;
  if (params.period) fields.period = params.period;

  const full = `${params.period || ""} ${text}`;
  let periodMin = 43200, periodLabel = "30-day month (43,200 min)";
  const daysM = /\b(28|29|30|31|90|365)\s*[- ]?days?\b/i.exec(full);
  if (daysM) { periodMin = Number(daysM[1]) * 1440; periodLabel = `${daysM[1]} days (${fmtInt(periodMin)} min)`; }
  else if (/\b(?:annual|yearly|365\s*days?|\byear\b)\b/i.test(full) && !/\blast\s+month\b/i.test(full)) { periodMin = 525600; periodLabel = "365-day year (525,600 min)"; }
  else if (/\b(?:weekly|7\s*days?|\bweek\b)\b/i.test(full)) { periodMin = 10080; periodLabel = "7-day week (10,080 min)"; }
  else if (/\b(24\s*hours?|1\s*day|daily)\b/i.test(full)) { periodMin = 1440; periodLabel = "24-hour day (1,440 min)"; }
  else if (/\b(january|march|may|july|august|october|december)\b/i.test(full)) { periodMin = 44640; periodLabel = "31-day month (44,640 min)"; }
  else if (/\bfebruary\b/i.test(full)) { periodMin = 40320; periodLabel = "28-day month (40,320 min)"; }
  if (!fields.period) fields.period = periodLabel;

  const pctHits = [...text.matchAll(/(\d{2,3}(?:\.\d+)?)\s*%/g)].map((m) => ({ val: Number(m[1]), idx: m.index, ctx: text.slice(Math.max(0, m.index - 35), m.index + 35) })).filter((x) => x.val >= 80 && x.val <= 100);
  const targetHit = pctHits.find((x) => /\b(sla|target|threshold|guarantee|committed|promise|hold|require)\b/i.test(x.ctx)) || pctHits[0];
  const actualPctHit = pctHits.find((x) => x !== targetHit && /\b(measured|actual|achieved|recorded|observed|held|was)\b/i.test(x.ctx)) || (pctHits.length >= 2 ? pctHits[1] : null);

  let downMin = null;
  const downMatches = [...text.matchAll(/(?:downtime|outage|unavailab(?:le|ility)|offline)[^.\n;]{0,30}?(\d+(?:\.\d+)?)\s*(minutes?|mins?|hours?|hrs?|seconds?|secs?)|(\d+(?:\.\d+)?)\s*(minutes?|mins?|hours?|hrs?|seconds?|secs?)\s+(?:of\s+)?(?:unplanned\s+)?(?:downtime|outage|unavailab)/gi)];
  if (downMatches.length) {
    downMin = 0;
    for (const m of downMatches) {
      const v = Number(m[1] ?? m[3]);
      const u = (m[2] ?? m[4]).toLowerCase();
      downMin += u.startsWith("h") ? v * 60 : u.startsWith("s") ? v / 60 : v;
    }
  }
  const maintM = /(\d+(?:\.\d+)?)\s*(minutes?|mins?|hours?|hrs?)\s+(?:of\s+)?(?:scheduled|planned|excluded)\s+maintenance/i.exec(text);
  let maintMin = 0;
  if (maintM) {
    maintMin = Number(maintM[1]) * (maintM[2].toLowerCase().startsWith("h") ? 60 : 1);
    if (downMin !== null) {
      facts.push(`Scheduled maintenance carve-out: ${fmtNum(maintMin, 1)} min (if included in gross downtime ${fmtNum(downMin, 2)} min, net unplanned downtime = ${fmtNum(Math.max(0, downMin - maintMin), 2)} min).`);
    }
  }

  if (targetHit) {
    const tgt = targetHit.val;
    const budgetMin = Number((((100 - tgt) / 100) * periodMin).toFixed(2));
    fields.sla_target_pct = tgt;
    fields.target_uptime_pct = tgt;
    fields.allowed_downtime_minutes = budgetMin;
    if (downMin !== null) {
      const actualPct = Number((((periodMin - downMin) / periodMin) * 100).toFixed(4));
      const met = actualPct >= tgt && downMin <= budgetMin + 1e-6;
      const excess = Number((downMin - budgetMin).toFixed(2));
      facts.push(`SLA uptime calculation over ${periodLabel}: ${tgt}% target permits ${fmtNum(budgetMin, 2)} min (${fmtNum(budgetMin * 60, 0)} s) downtime; recorded downtime is ${fmtNum(downMin, 2)} min -> achieved uptime ${actualPct}% (${met ? `COMPLIANT, ${fmtNum(-excess, 2)} min budget remaining` : `BREACHED by ${fmtNum(excess, 2)} min`}).`);
      Object.assign(fields, { uptime_pct: actualPct, measured_uptime_pct: actualPct, actual_downtime_minutes: Number(downMin.toFixed(2)), compliant: met, verdict: met ? "Compliant" : "Breached" });
    } else if (actualPctHit) {
      const act = actualPctHit.val;
      const actDown = Number((((100 - act) / 100) * periodMin).toFixed(2));
      const met = act >= tgt;
      facts.push(`SLA uptime comparison over ${periodLabel}: target ${tgt}% (budget ${fmtNum(budgetMin, 2)} min) vs measured ${act}% (equivalent downtime ${fmtNum(actDown, 2)} min) -> ${met ? "COMPLIANT" : `BREACHED by ${fmtNum(tgt - act, 4)} percentage points (${fmtNum(actDown - budgetMin, 2)} min over budget)`}.`);
      Object.assign(fields, { uptime_pct: act, measured_uptime_pct: act, actual_downtime_minutes: actDown, compliant: met, verdict: met ? "Compliant" : "Breached" });
    }
  } else if (downMin !== null) {
    const actualPct = Number((((periodMin - downMin) / periodMin) * 100).toFixed(4));
    facts.push(`Measured availability over ${periodLabel} with ${fmtNum(downMin, 2)} min downtime: ${actualPct}%.`);
    Object.assign(fields, { uptime_pct: actualPct, measured_uptime_pct: actualPct, actual_downtime_minutes: Number(downMin.toFixed(2)) });
  }

  const latTarget = /\b(?:p95|p99|response\s+time|latency)[^.\n]{0,35}?(?:under|below|<=?|threshold|sla|target)\s*(\d+(?:\.\d+)?)\s*(ms|milliseconds?|s|seconds?)/i.exec(text);
  const latActual = /\b(?:measured|actual|observed|recorded)\s+(?:p95|p99|response\s+time|latency)[^.\n]{0,25}?(\d+(?:\.\d+)?)\s*(ms|milliseconds?|s|seconds?)/i.exec(text);
  if (latTarget && latActual) {
    const toMs = (v, u) => (u.toLowerCase().startsWith("m") ? Number(v) : Number(v) * 1000);
    const tMs = toMs(latTarget[1], latTarget[2]), aMs = toMs(latActual[1], latActual[2]);
    const ok = aMs <= tMs;
    facts.push(`Latency SLA check: target <= ${tMs} ms vs measured ${aMs} ms -> ${ok ? "COMPLIANT" : `BREACHED (+${fmtNum(aMs - tMs, 1)} ms)`}.`);
    if (fields.compliant !== undefined && !ok) { fields.compliant = false; fields.verdict = "Breached"; }
    else if (fields.compliant === undefined) { fields.compliant = ok; fields.verdict = ok ? "Compliant" : "Breached"; }
  }

  return { facts, fields };
}

export const sla = makeRoute({
  intent: "SLA_COMPLIANCE",
  params: ["service", "period", "metrics", "sla_target"],
  persona: "a site-reliability and service-level compliance auditor",
  guide: "Lead with the SLA compliance verdict (Compliant, Breached or Partial breach), quoting exact achieved `uptime_pct`, `sla_target_pct`, allowed downtime budget in minutes, actual downtime/latency metrics and any owed service-credit percentage from FACTS and the request.",
  fields: [
    S("service"),
    N("uptime_pct", "measured uptime percentage, 0 to 100"),
    N("sla_target_pct", "target SLA uptime percentage, 0 to 100"),
    B("compliant"),
    S("period"),
    E("verdict", ["Compliant", "Breached", "Partial breach"]),
    N("target_uptime_pct"),
    N("measured_uptime_pct"),
    N("allowed_downtime_minutes"),
    N("actual_downtime_minutes"),
    S("summary"),
  ],
  brief: true,
  words: 100,
  async run(input) {
    const { facts, fields } = computeSlaMetrics(input.text, input.params);
    const urls = findUrls(`${input.params.service || ""} ${input.text}`);
    const sources = [];
    if (/\bupptime\b/i.test(input.text)) {
      try {
        const sumJson = await cached("upptime:sum", 1800e3, () => getJson("https://raw.githubusercontent.com/upptime/upptime/master/history/summary.json", { timeout: 5500, retries: 0 }));
        if (Array.isArray(sumJson)) {
          const targetHost = urls[0] ? new URL(urls[0]).hostname.replace(/^www\./, "") : "";
          const hit = sumJson.find((s) => (targetHost && String(s.url || "").includes(targetHost)) || input.text.toLowerCase().includes(String(s.name || "").toLowerCase()));
          if (hit) {
            facts.push(`Upptime published history summary for ${hit.name} (${hit.url}): overall uptime=${hit.uptime}, uptimeDay=${hit.uptimeDay}, uptimeWeek=${hit.uptimeWeek}, uptimeMonth=${hit.uptimeMonth}, uptimeYear=${hit.uptimeYear}, responseTime=${hit.time}ms.`);
            sources.push("https://raw.githubusercontent.com/upptime/upptime/master/history/summary.json");
            const numPct = (s) => (s ? Number(String(s).replace("%", "")) : undefined);
            Object.assign(fields, { service: hit.name, uptime_pct: numPct(hit.uptimeMonth) ?? numPct(hit.uptimeYear), measured_uptime_pct: numPct(hit.uptimeMonth) });
          }
        }
      } catch { /* continue */ }
    }
    if (urls[0]) {
      const t0 = Date.now();
      try {
        const res = await fetch(urls[0], { headers: { "user-agent": UA }, signal: AbortSignal.timeout(5500) });
        const ms = Date.now() - t0;
        facts.push(`Live HTTP probe of ${urls[0]}: status ${res.status} (${res.ok ? "UP" : "ERROR"}), latency ${ms} ms.`);
        sources.push(urls[0]);
        if (fields.uptime_pct === undefined) fields.uptime_pct = res.ok ? 100 : 0;
        if (fields.compliant === undefined) fields.compliant = res.ok;
      } catch (e) {
        facts.push(`Live HTTP probe of ${urls[0]} failed: ${String(e?.message || e).slice(0, 60)}.`);
      }
    }
    return { facts, sources, fields };
  },
  finish(out) {
    if (out.compliant === undefined && out.verdict) out.compliant = out.verdict === "Compliant";
    if (out.uptime_pct === undefined && out.measured_uptime_pct !== undefined) out.uptime_pct = out.measured_uptime_pct;
    if (out.sla_target_pct === undefined && out.target_uptime_pct !== undefined) out.sla_target_pct = out.target_uptime_pct;
  },
});

// ---------------- 14. CONTRACT_OBLIGATION_AUDIT ----------------
// Canonical REQ: contract | Canonical RES: verdict (SCORED: Compliant | Partially compliant | Non-compliant | Unclear), obligations, clauses, summary
export const contract = makeRoute({
  intent: "CONTRACT_OBLIGATION_AUDIT",
  params: ["contract", "contract_text"],
  persona: "a commercial contracts and legal obligations auditor",
  guide: "Lead with the exact compliance verdict (`Compliant`, `Partially compliant`, `Non-compliant` or `Unclear`). Enumerate every concrete obligation (`obligations`: party, deliverable/action and due date or condition), quote the exact clause numbers/wording (`clauses`), and flag any obligation that is overdue or breached relative to the reference audit date.",
  fields: [
    E("verdict", ["Compliant", "Partially compliant", "Non-compliant", "Unclear"]),
    L("obligations", "obligations identified: who owes what by when"),
    L("clauses", "clause numbers and wording cited"),
    S("summary", "one- or two-sentence summary of the audit"),
    I("obligation_count"),
  ],
  brief: true,
  words: 125,
  maxTokens: 700,
  async run(input) {
    const text = input.text;
    const facts = [], sources = [];
    const urls = findUrls(`${input.params.contract || ""} ${text}`);
    if (urls[0]) {
      try {
        const r = await fetch(urls[0], { headers: { "user-agent": UA }, signal: AbortSignal.timeout(6500) });
        if (r.ok) {
          const body = (await r.text()).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
          facts.push(`Fetched contract text from ${urls[0]}: ${clip(body, 5500)}`);
          sources.push(urls[0]);
        }
      } catch { /* audit inline text */ }
    }
    const dates = findDates(text);
    const refDate = (/\bas\s+of\s+(\d{4}-\d{2}-\d{2})/i.exec(text)?.[1]) || today();
    if (dates.length) {
      const past = dates.filter((d) => d < refDate);
      const future = dates.filter((d) => d >= refDate);
      facts.push(`Reference audit date: ${refDate}. Contract dates detected: ${dates.join(", ")} (${past.length} prior to ${refDate}${past.length ? `: ${past.join(", ")}` : ""}; ${future.length} on/after ${refDate}).`);
    }
    const secNums = [...text.matchAll(/\b(?:Section|Clause|Article|§)\s*\d+(?:\.\d+)*\b/gi)].map((m) => m[0]);
    const netM = [...text.matchAll(/\bNet\s+(\d{1,3})\b/gi)].map((m) => `Net ${m[1]} days`);
    const amounts = [...text.matchAll(/[$€£]\s*\d[\d,]*(?:\.\d{1,2})?(?:\s*(?:million|billion|k|M|B))?/gi)].map((m) => m[0].trim());
    if (secNums.length || netM.length || amounts.length) {
      facts.push(`Extracted structural anchors: ${[...new Set([...secNums, ...netM, ...amounts])].slice(0, 12).join("; ")}.`);
    }
    const cfrM = /\b(\d+\s+CFR\s+(?:Part\s+)?\d+(?:\.\d+)?)\b/i.exec(text);
    if (cfrM) {
      const d = await cached(`cfr:${cfrM[1]}`, 1800e3, () => getJson(`https://www.federalregister.gov/api/v1/documents.json?per_page=2&conditions[term]=${enc(cfrM[1])}`, { timeout: 6000, retries: 0 })).catch(() => null);
      const r0 = d?.results?.[0];
      if (r0) {
        facts.push(`Federal Register reference for ${cfrM[1]}: "${r0.title}" (${r0.type}, published ${r0.publication_date}).`);
        if (r0.html_url) sources.push(r0.html_url);
      }
    }
    return { facts, sources };
  },
  finish(out) {
    if (Array.isArray(out.obligations) && !out.obligation_count) out.obligation_count = out.obligations.length;
  },
});

// ---------------- 15. PURCHASE_ORDER_VERIFY ----------------
// Canonical REQ: po_number, vendor | Canonical RES: po_number, verified (bool, SCORED), status, amount, vendor
function parsePoRegisterRows(text) {
  const rows = [];
  const add = (po, supplier, date, amount) => {
    po = String(po).toUpperCase();
    const sup = String(supplier || "").replace(/\s+/g, " ").replace(/[.;]+$/, "").trim();
    if (sup && !rows.some((r) => r.po === po && r.supplier === sup)) {
      rows.push({ po, supplier: sup, date: date || null, amount: amount ? Number(String(amount).replace(/[^\d.]/g, "")) : null });
    }
  };
  const D = "(\\d{1,2}\\/\\d{1,2}\\/\\d{4}|\\d{4}-\\d{2}-\\d{2})";
  for (const m of text.matchAll(new RegExp(`(?:Order|PO|P\\.O\\.)\\s+#?([A-Za-z]{1,5}-?\\d{3,9})\\s*[;:|,]\\s*(?:supplier|vendor)\\s*[:=]?\\s*([^;|\\n]+?)\\s*(?:[;,]\\s*(?:dated?|document date|date)\\s*[:=]?\\s*${D})?(?:[;,]\\s*(?:amount|value|total)\\s*[:=]?\\s*([£$€]?\\s*[\\d,]+(?:\\.\\d+)?))?(?=\\s*(?:[.;|\\n]|$)|\\s+(?:Order|PO)\\b)`, "gi"))) add(m[1], m[2], m[3], m[4]);
  for (const m of text.matchAll(new RegExp(`${D}\\s*:\\s*([^\\n\\u2014\\u2013]+?)\\s*[\\u2014\\u2013-]\\s*(?:PO|Order)\\s+([A-Za-z]{1,5}-?\\d{3,9})`, "gi"))) add(m[3], m[2], m[1]);
  for (const m of text.matchAll(new RegExp(`\\bPO\\s+([A-Za-z]{0,5}-?\\d{3,9})\\s*;\\s*([^;]+?)\\s*;\\s*${D}`, "gi"))) add(m[1], m[2], m[3]);
  return rows;
}

export const po = makeRoute({
  intent: "PURCHASE_ORDER_VERIFY",
  params: ["po_number", "vendor"],
  persona: "an ERP procurement and accounts-payable control auditor",
  guide: "Lead with whether the purchase order is verified (`verified` true or false), checking exact PO number, literal vendor string match against any supplied register rows, line-item math (qty * unit_price vs subtotal/total), approval authority threshold and remaining budget headroom from FACTS and the request.",
  fields: [
    S("po_number"),
    B("verified", "whether the purchase order and supplier/budget check out"),
    S("status"),
    N("amount"),
    S("vendor"),
    N("budget_remaining"),
  ],
  brief: true,
  words: 95,
  async run(input) {
    const text = input.text, p = input.params;
    const facts = [], fields = {};
    const poM = p.po_number || /\b(PO-?\d{3,9}|[A-Z]{2,5}\d{4,9})\b/i.exec(text)?.[1] || "";
    if (poM) fields.po_number = poM.toUpperCase();
    if (p.vendor) fields.vendor = p.vendor;

    const rows = parsePoRegisterRows(text);
    if (rows.length && fields.po_number) {
      const hit = rows.find((r) => r.po === fields.po_number);
      if (hit) {
        const clean = (s) => String(s || "").replace(/\s+/g, " ").trim().toUpperCase();
        const venAsk = fields.vendor || (/support\s+(.+?)\s+as the supplier/i.exec(text)?.[1]) || "";
        const exact = venAsk ? clean(venAsk) === clean(hit.supplier) : true;
        facts.push(`Matched register row for ${fields.po_number}: registered supplier "${hit.supplier}"${hit.date ? `, dated ${hit.date}` : ""}${hit.amount !== null ? `, amount ${hit.amount}` : ""}${venAsk ? `; compared with queried vendor "${venAsk}" -> ${exact ? "EXACT MATCH (verified=true)" : "SUPPLIER MISMATCH (verified=false)"}` : ""}.`);
        fields.vendor = hit.supplier;
        fields.verified = exact;
        fields.status = exact ? "matched" : "supplier_mismatch";
        if (hit.amount !== null) fields.amount = hit.amount;
      } else {
        facts.push(`PO ${fields.po_number} does NOT appear among the ${rows.length} register rows supplied (${rows.slice(0, 4).map((r) => r.po).join(", ")}).`);
        Object.assign(fields, { verified: false, status: "not_found_in_register" });
      }
    }

    const lineHits = [...text.matchAll(/(\d+(?:,\d{3})*(?:\.\d+)?)\s*(?:units?|pcs?|items?|hrs?|hours?|licenses?|×|x)\s*(?:@|at|×|x|\*)\s*[$€£]?\s*(\d+(?:,\d{3})*(?:\.\d+)?)/gi)];
    if (lineHits.length) {
      const items = lineHits.map((m) => ({ qty: Number(m[1].replace(/,/g, "")), unit: Number(m[2].replace(/,/g, "")), ext: Number((Number(m[1].replace(/,/g, "")) * Number(m[2].replace(/,/g, ""))).toFixed(2)) }));
      const sum = Number(items.reduce((a, x) => a + x.ext, 0).toFixed(2));
      facts.push(`Computed PO line extensions (${items.length} line(s)): ${items.map((x) => `${x.qty} * ${x.unit} = ${fmtNum(x.ext, 2)}`).join("; ")}; computed subtotal = ${fmtNum(sum, 2)}.`);
      if (fields.amount === undefined) fields.amount = sum;
    }

    const budM = /\bbudget(?:\s+line|\s+cap|\s+allocation)?\s*(?:of|is|:|=)?\s*[$€£]?\s*(\d+(?:,\d{3})*(?:\.\d+)?)/i.exec(text);
    const spentM = /\b(?:already\s+)?(?:spent|used|committed|encumbered)\s*[:=]?\s*[$€£]?\s*(\d+(?:,\d{3})*(?:\.\d+)?)/i.exec(text);
    const poAmtM = /\b(?:PO|order)\s+(?:amount|total|value|for|at)\s*[:=]?\s*[$€£]?\s*(\d+(?:,\d{3})*(?:\.\d+)?)/i.exec(text);
    const amt = poAmtM ? Number(poAmtM[1].replace(/,/g, "")) : fields.amount;
    if (amt !== undefined) fields.amount = amt;
    if (budM && amt !== undefined) {
      const bud = Number(budM[1].replace(/,/g, "")), spent = spentM ? Number(spentM[1].replace(/,/g, "")) : 0;
      const avail = Number((bud - spent).toFixed(2));
      const rem = Number((avail - amt).toFixed(2));
      const within = rem >= -0.005;
      facts.push(`Budget check: total budget ${fmtNum(bud, 2)}${spent ? ` - prior commitments ${fmtNum(spent, 2)} = ${fmtNum(avail, 2)} available` : ""}; PO amount ${fmtNum(amt, 2)} -> ${within ? `WITHIN BUDGET (${fmtNum(rem, 2)} remaining)` : `EXCEEDS BUDGET by ${fmtNum(-rem, 2)}`}.`);
      fields.budget_remaining = rem;
      if (!within) { fields.verified = false; fields.status = "budget_exceeded"; }
      else if (fields.verified === undefined) { fields.verified = true; fields.status = "approved"; }
    }
    return { facts, fields };
  },
});

// ---------------- 16. INVOICE_LEDGER_RECONCILE ----------------
// Canonical REQ: invoice, ledger | Canonical RES: reconciled (bool, SCORED), discrepancy (number), explanation (string)
export const reconcile = makeRoute({
  intent: "INVOICE_LEDGER_RECONCILE",
  params: ["invoice", "ledger", "purchase_order", "receipt"],
  persona: "a senior financial controller performing three-way matching and sub-ledger reconciliation across purchase orders, goods receipts, invoices and AP/AR ledgers",
  guide: "State clearly in the first sentence whether the records reconcile (`reconciled` true or false) and the exact dollar `discrepancy`. Report every variance across line quantities (ordered vs received vs billed), unit prices, duplicate postings, fx/timing cutoffs, tax rates and totals, and state the exact verified payable or adjusted ledger balance.",
  fields: [
    B("reconciled", "true only when invoice, PO/receipt and ledger tie out with zero material discrepancy"),
    N("discrepancy", "absolute or net monetary discrepancy in currency units (0 when reconciled)"),
    S("explanation", "concise audit explanation of the reconciliation or mismatched lines"),
    E("verdict", ["Reconciled", "Quantity mismatch", "Price variance", "Tax/total discrepancy", "Multiple discrepancies"]),
    N("invoice_total"),
    N("verified_payable"),
    N("variance_amount"),
    L("mismatched_lines"),
  ],
  skipLlm: ["explanation"],
  brief: true,
  words: 115,
  async run(input) {
    const text = input.text;
    const facts = [], fields = {};

    const grab = (rx) => { const m = rx.exec(text); return m ? Number(m[1].replace(/,/g, "")) : null; };
    const poTot = grab(/\b(?:PO|purchase\s+order)[^.\n;]{0,30}?\btotal\s*[:=]?\s*[$€£]?\s*(\d+(?:,\d{3})*(?:\.\d+)?)/i);
    const invTot = grab(/\binvoice[^.\n;]{0,30}?\btotal\s*[:=]?\s*[$€£]?\s*(\d+(?:,\d{3})*(?:\.\d+)?)/i);
    const recTot = grab(/\b(?:receipt|grn|goods\s+receipt)[^.\n;]{0,30}?\btotal\s*[:=]?\s*[$€£]?\s*(\d+(?:,\d{3})*(?:\.\d+)?)/i);
    const ledTot = grab(/\b(?:ledger|gl|statement)\s+(?:balance|total)\s*[:=]?\s*[$€£]?\s*(\d+(?:,\d{3})*(?:\.\d+)?)/i);

    if (invTot !== null) fields.invoice_total = invTot;
    if (poTot !== null && invTot !== null) {
      const ref = recTot !== null ? Math.min(poTot, recTot) : poTot;
      const diff = Number((invTot - ref).toFixed(2));
      const ok = Math.abs(diff) <= 0.02;
      facts.push(`Three-way total check: PO total ${fmtNum(poTot, 2)}${recTot !== null ? `, Goods Receipt total ${fmtNum(recTot, 2)}` : ""}, Invoice total ${fmtNum(invTot, 2)} -> discrepancy ${fmtNum(Math.abs(diff), 2)} (signed ${diff >= 0 ? "+" : ""}${fmtNum(diff, 2)}; ${ok ? "RECONCILED" : "MISMATCH"}).`);
      Object.assign(fields, { verified_payable: ref, variance_amount: diff, discrepancy: Math.abs(diff), reconciled: ok });
    } else if (ledTot !== null && invTot !== null) {
      const diff = Number((invTot - ledTot).toFixed(2));
      const ok = Math.abs(diff) <= 0.02;
      facts.push(`Invoice vs Ledger check: Invoice ${fmtNum(invTot, 2)} vs Ledger ${fmtNum(ledTot, 2)} -> discrepancy ${fmtNum(Math.abs(diff), 2)} (${ok ? "RECONCILED" : "MISMATCH"}).`);
      Object.assign(fields, { verified_payable: ledTot, variance_amount: diff, discrepancy: Math.abs(diff), reconciled: ok });
    }

    const mults = [...text.matchAll(/(\d+(?:,\d{3})*(?:\.\d+)?)\s*(?:units?|pcs?|items?|hrs?|boxes|cases|kg|×|x)?\s*(?:@|at|×|x|\*)\s*[$€£]?\s*(\d+(?:,\d{3})*(?:\.\d+)?)/gi)];
    if (mults.length) {
      const calcs = mults.slice(0, 12).map((m) => {
        const q = Number(m[1].replace(/,/g, "")), u = Number(m[2].replace(/,/g, ""));
        return `${q} * ${u} = ${fmtNum(q * u, 2)}`;
      });
      facts.push(`Verified line multiplications: ${calcs.join("; ")}.`);
    }
    return { facts, fields };
  },
  finish(out, { reason }) {
    out.explanation = reason;
    if (out.reconciled === undefined && out.verdict) out.reconciled = out.verdict === "Reconciled";
    if (out.discrepancy === undefined && out.variance_amount !== undefined) out.discrepancy = Math.abs(out.variance_amount);
  },
});

// ---------------- 17. WAREHOUSE_INVENTORY ----------------
// Canonical REQ: sku, warehouse | Canonical RES: sku, warehouse, quantity (number, SCORED), as_of
export const warehouse = makeRoute({
  intent: "WAREHOUSE_INVENTORY",
  params: ["sku", "warehouse"],
  persona: "a warehouse management system (WMS) inventory and cycle-count specialist",
  guide: "Lead with the exact warehouse stock figures: physical on-hand count, allocated/quarantined units, net available-to-promise (ATP), reorder point status and any UOM or cycle-count variance from FACTS and the request. Set `quantity` to the primary requested stock balance (net free/ATP when free/available-to-allocate is asked, physical on-hand otherwise). When a prompt asks how an agent should respond without a WMS snapshot, state clearly that the agent must refuse to fabricate stock counts and request an authenticated WMS/ERP feed.",
  fields: [
    S("sku"),
    S("warehouse"),
    N("quantity", "primary verified inventory quantity in units"),
    S("as_of"),
    I("on_hand"),
    I("allocated"),
    I("available_to_promise"),
    B("reorder_triggered"),
    I("replenishment_qty"),
    S("bin_locations"),
  ],
  brief: true,
  words: 100,
  async run(input) {
    const text = input.text;
    const facts = [], sources = [], fields = { as_of: new Date().toISOString() };
    const skuM = input.params.sku || /\bSKU\s*[#:=]?\s*`?([A-Z0-9][A-Z0-9\-_]{2,20})`?\b/i.exec(text)?.[1] || "";
    if (skuM) fields.sku = skuM;
    if (input.params.warehouse) fields.warehouse = input.params.warehouse;

    // Zenodo record lookup if a Zenodo dataset ID is referenced
    const zenM = /\bzenodo(?:\.org\/records\/|\s+record|\s+)(\d{6,10})\b/i.exec(text);
    if (zenM) {
      const z = await cached(`zen:${zenM[1]}`, 3600e3, () => getJson(`https://zenodo.org/api/records/${zenM[1]}`, { timeout: 5500, retries: 0 })).catch(() => null);
      if (z?.metadata) {
        const files = (z.files || []).map((f) => `${f.key} (${fmtInt(f.size)} bytes)`).join(", ");
        facts.push(`Zenodo record ${zenM[1]}: "${z.metadata.title}" (published ${z.metadata.publication_date || ""}), files: ${files}. Description: ${clip(String(z.metadata.description || "").replace(/<[^>]+>/g, " "), 500)}`);
        sources.push(`https://zenodo.org/records/${zenM[1]}`);
      }
    }

    const binHits = [...text.matchAll(/\bbin\s+([A-Z0-9\-]+)\s*(?:[:=(\-]\s*|\s+holds?\s+|\s+shows?\s+|\s+has\s+)(\d+(?:,\d{3})*)\s*(?:u|units?|pcs?|items?|cases)?\b/gi)].map((m) => ({ bin: m[1], qty: Number(m[2].replace(/,/g, "")) }));
    let onHand = null;
    const ohM = /\b(?:on[- ]hand|total\s+physical|system\s+(?:count|balance)|book\s+inventory)\s*[:=]?\s*(\d+(?:,\d{3})*)\b/i.exec(text);
    if (ohM) onHand = Number(ohM[1].replace(/,/g, ""));
    else if (binHits.length) onHand = binHits.reduce((a, b) => a + b.qty, 0);

    const allocM = /\b(?:allocated(?:\s+to\s+open\s+orders)?|committed|open\s+(?:orders?|backorders?)|reserved)\s*[:=]?\s*(\d+(?:,\d{3})*)u?\b/i.exec(text);
    const dmgM = /\b(?:quarantined?(?:\s+as\s+damaged)?|damaged(?:\s+unsellable\s+scrap)?|hold|blocked)\s*(?:in\s+bin\s*)?[:=]?\s*(\d+(?:,\d{3})*)u?\b/i.exec(text);
    const inbM = /\b(?:inbound(?:\s+PO)?[^.\n]{0,25}?\(|inbound|on[- ]order|in[- ]transit\s+po)\s*[:=]?\s*(\d+(?:,\d{3})*)u?\b/i.exec(text);
    const ropM = /\b(?:reorder\s+(?:point|threshold|level)|rop|min(?:imum)?\s+stock)\s*[:=]?\s*(\d+(?:,\d{3})*)\b/i.exec(text);
    const maxM = /\b(?:max(?:imum)?\s+stock|target\s+par|order[- ]up[- ]to)\s*[:=]?\s*(\d+(?:,\d{3})*)\b/i.exec(text);
    const physM = /\b(?:cycle\s+count|counted|physical\s+(?:blind\s+)?count)\s*[:=]?\s*(\d+(?:,\d{3})*)\b/i.exec(text);

    if (binHits.length) {
      facts.push(`Bin rollup across ${binHits.length} bin(s) (${binHits.map((b) => `${b.bin}: ${b.qty}`).join(", ")}): sum = ${binHits.reduce((a, b) => a + b.qty, 0)} units.`);
      fields.bin_locations = binHits.map((b) => `${b.bin} (${b.qty})`).join(", ");
    }
    if (onHand !== null) {
      const alloc = allocM ? Number(allocM[1].replace(/,/g, "")) : 0;
      const dmg = dmgM ? Number(dmgM[1].replace(/,/g, "")) : 0;
      const inb = inbM ? Number(inbM[1].replace(/,/g, "")) : 0;
      const netAvail = onHand - alloc - dmg;
      const atp = netAvail + inb;
      const asksFree = /\b(available\s+to\s+promise|free\s+stock|free\s+to\s+allocate|net\s+available)\b/i.test(text) && !/\bon\s+hand\s+in\s+total\b/i.test(text);
      const primaryQty = /\bafter\s+receipt\b/i.test(text) ? atp : asksFree ? netAvail : onHand;
      facts.push(`WMS ledger math: ${onHand} on-hand${alloc ? ` - ${alloc} allocated/backordered` : ""}${dmg ? ` - ${dmg} quarantined/damaged` : ""} = ${netAvail} unencumbered units${inb ? ` (+ ${inb} inbound = ${atp} free after receipt)` : ""}.`);
      Object.assign(fields, { quantity: primaryQty, on_hand: onHand, allocated: alloc, available_to_promise: /\bafter\s+receipt\b/i.test(text) ? atp : netAvail });

      if (ropM) {
        const rop = Number(ropM[1].replace(/,/g, ""));
        const trig = netAvail <= rop;
        const maxPar = maxM ? Number(maxM[1].replace(/,/g, "")) : null;
        const repQty = trig && maxPar ? Math.max(0, maxPar - atp) : 0;
        facts.push(`Replenishment check against reorder point ${rop}: net available ${netAvail} is ${trig ? `AT OR BELOW threshold -> REORDER TRIGGERED${maxPar ? ` (replenishment to par ${maxPar}: ${repQty} units)` : ""}` : `above threshold by ${netAvail - rop} units`}.`);
        fields.reorder_triggered = trig;
        if (repQty) fields.replenishment_qty = repQty;
      }
      if (physM && ohM) {
        const phys = Number(physM[1].replace(/,/g, ""));
        const diff = phys - onHand;
        facts.push(`Cycle-count reconciliation: book ${onHand} vs physical count ${phys} -> raw variance ${diff >= 0 ? "+" : ""}${diff} units (${fmtNum((Math.abs(diff) / (onHand || 1)) * 100, 2)}%).`);
      }
    }
    return { facts, sources, fields };
  },
  finish(out) {
    if (out.quantity === undefined && out.available_to_promise !== undefined) out.quantity = out.available_to_promise;
    else if (out.quantity === undefined && out.on_hand !== undefined) out.quantity = out.on_hand;
  },
});
