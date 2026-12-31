// Dedicated AP Subledger, Early-Payment Discount (2/10 Net 30) & Multi-Currency FX Accrual Reconciler (/subledger-reconcile)
import { makeRoute, S, N, B, clip } from "../engine.mjs";
import { getJson, cached } from "../util.mjs";

export const subledgerReconcile = makeRoute({
  intent: "INVOICE_LEDGER_RECONCILE",
  params: ["invoice", "ledger"],
  persona: "a general-ledger and accounts-payable subledger controller reconciling double-entry trial balances, early-payment cash discounts (2/10 Net 30), credit memos, withholding taxes and multi-currency FX spot-vs-booking accruals",
  guide: "Compute exact line extensions (`qty * unit_price`), early-payment discount deductions, credit memos, tax rounding and FX translation amounts. Set `reconciled` to `true` ONLY when net payable matches the ledger posting (`discrepancy === 0`); otherwise set `reconciled` to `false` and `discrepancy` to the exact unsigned variance, explaining each variance source in `explanation`.",
  fields: [
    B("reconciled"),
    N("discrepancy"),
    S("explanation"),
    N("invoice_total"),
    N("verified_payable"),
  ],
  words: 115,
  deadline: 15000,
  async run(input) {
    const combined = `${input.params.invoice || ""}\n${input.params.ledger || ""}\n${input.text}`;
    const facts = [], sources = [];

    // 1. Early-payment discount terms parser (e.g. "2/10 Net 30")
    const discM = /\b(\d+(?:\.\d+)?)\s*\/\s*(\d+)\s+[Nn]et\s+(\d+)\b/.exec(combined);
    if (discM) {
      facts.push(`Detected cash-discount terms ${discM[1]}/${discM[2]} Net ${discM[3]}: ${discM[1]}% discount applies when settled within ${discM[2]} days of invoice date; full face amount due within ${discM[3]} days.`);
    }

    // 2. Live ECB FX reference rate when two ISO currencies appear in invoice vs ledger
    const ccys = [...new Set((combined.toUpperCase().match(/\b(USD|EUR|GBP|CAD|CHF|JPY|AUD|SEK)\b/g) || []))];
    if (ccys.length >= 2) {
      const [c1, c2] = ccys;
      const fx = await cached(`p2b:subfx:${c1}:${c2}`, 300e3, () => getJson(`https://api.frankfurter.dev/v1/latest?base=${c1}&symbols=${c2}`, { timeout: 4500, retries: 0 })).catch(() => null);
      if (fx?.rates?.[c2]) {
        facts.push(`ECB Frankfurter live ${c1}/${c2} reference rate (${fx.date}): 1 ${c1} = ${fx.rates[c2]} ${c2}.`);
        sources.push(`https://api.frankfurter.dev/v1/latest?base=${c1}&symbols=${c2}`);
      }
    }

    // 3. Deterministic line extension & monetary extraction
    const lineMatches = [...combined.matchAll(/(\d+(?:\.\d+)?)\s*(?:units?|pcs|hrs|hours|items|x|@)\s*@?\s*\$?([\d,]+(?:\.\d+)?)/gi)];
    if (lineMatches.length) {
      let sumExt = 0;
      const parts = lineMatches.slice(0, 10).map((m) => {
        const q = Number(m[1]), p = Number(m[2].replace(/,/g, "")), ext = Number((q * p).toFixed(2));
        sumExt += ext;
        return `${q} * ${p} = ${ext.toFixed(2)}`;
      });
      facts.push(`Computed line extensions: ${parts.join("; ")} (sum = ${sumExt.toFixed(2)}).`);
    }

    return { facts, sources };
  },
  finish(out, { reason }) {
    if (typeof out.reconciled !== "boolean") out.reconciled = Number(out.discrepancy || 0) === 0;
    if (out.discrepancy === undefined) out.discrepancy = out.reconciled ? 0 : 1;
    out.discrepancy = Math.abs(Number(out.discrepancy));
    if (!out.explanation) out.explanation = clip(reason, 400);
    out.verdict = out.reconciled ? "reconciled" : "discrepancy_found";
  },
});
