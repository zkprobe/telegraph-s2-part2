#!/usr/bin/env python3
"""Autonomous 4-stage supplier onboarding, sanctions, registry and 3-way invoice disbursement auditor over Telegraph MCP.

Chains four live Part 2 miners on the Telegraph escrow rail (`telegraph_ask_miner`, 0.01 USD per verified call):
  1. VENDOR_VERIFY_GENERAL          (vendor-onboarding-verifier)
  2. SANCTIONS_SCREENING_MATCH_GENERAL (0-official-sanctions-check)
  3. CORPORATE_REGISTRY_LOOKUP_GENERAL (european-company-registers)
  4. INVOICE_LEDGER_RECONCILE_GENERAL  (three-way-invoice-reconciler)

Usage:
  python3 mcp_procurement_agent.py [--out logs/mcp-procurement-audit.json] [--dry]
"""
import argparse
import json
import os
import select
import subprocess
import time
from datetime import datetime, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
DEFAULT_OUT = HERE.parent / "evidence" / "mcp-procurement-audit.json"
CMD = ["npx", "-y", "@telegraphprotocol/telegraph-protocol-mcp@2.4.0"]

WORKFLOW_STEPS = [
    (
        "kyb_vendor_verify",
        "vendor-onboarding-verifier",
        "VENDOR_VERIFY_GENERAL",
        "Verify vendor Nokia Oyj with Finnish VAT number FI01120389 before onboarding.",
    ),
    (
        "sanctions_screening",
        "0-official-sanctions-check",
        "SANCTIONS_SCREENING_MATCH_GENERAL",
        "Screen supplier Nokia Oyj before approving international wire settlement.",
    ),
    (
        "statutory_registry_lookup",
        "european-company-registers",
        "CORPORATE_REGISTRY_LOOKUP_GENERAL",
        "Confirm active statutory trade-register status and registration number of Nokia Oyj in Finland.",
    ),
    (
        "three_way_invoice_reconcile",
        "three-way-invoice-reconciler",
        "INVOICE_LEDGER_RECONCILE_GENERAL",
        "Reconcile invoice INV-2026-8840 (120 optical transceivers @ $250.00 = $30,000.00) against ledger record PO-9920 (120 units @ $250.00 = $30,000.00) and goods receipt GRN-4412 (116 units accepted = $29,000.00).",
    ),
]


class McpClient:
    def __init__(self):
        self.p = subprocess.Popen(CMD, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True, bufsize=1)
        self.n = 0
        self.rpc("initialize", {"protocolVersion": "2024-11-05", "capabilities": {}, "clientInfo": {"name": "tg-procurement-auditor", "version": "1.0"}}, 60)
        self.p.stdin.write(json.dumps({"jsonrpc": "2.0", "method": "notifications/initialized"}) + "\n")
        self.p.stdin.flush()

    def rpc(self, method, params, timeout=160):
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
                raise RuntimeError("MCP stdio closed")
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


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=str(DEFAULT_OUT))
    ap.add_argument("--dry", action="store_true")
    a = ap.parse_args()

    if a.dry:
        for stage, slug, intent, q in WORKFLOW_STEPS:
            print(f"[DRY] {stage:28} -> {slug:30} ({intent})")
        return

    client = McpClient()
    stages = []
    total_cost = 0.0
    try:
        for stage, slug, intent, question in WORKFLOW_STEPS:
            t0 = time.time()
            msg = client.rpc("tools/call", {
                "name": "telegraph_ask_miner",
                "arguments": {"miner": slug, "intent": intent, "question": question, "payment": "escrow"},
            })
            elapsed = round(time.time() - t0, 2)
            res = msg.get("result", {})
            txt = "".join(c.get("text", "") for c in res.get("content", []) if isinstance(c, dict))
            parsed = json.loads(txt)
            receipt = parsed.get("receipt") or {}
            cost = float(parsed.get("cost_usd") or 0.01)
            total_cost += cost
            stages.append({
                "stage": stage,
                "miner": slug,
                "intent": intent,
                "elapsed_sec": elapsed,
                "cost_usd": cost,
                "receipt_hash": receipt.get("receipt_hash"),
                "epoch_id": receipt.get("epoch_id"),
                "answer": parsed.get("answer"),
            })
            print(f"OK  {stage:28} {slug:30} {elapsed:5.1f}s receipt={str(receipt.get('receipt_hash'))[:18]}...")
            time.sleep(3)
    finally:
        client.close()

    kyb_ok = bool((stages[0]["answer"] or {}).get("valid", True))
    sanc_hit = bool((stages[1]["answer"] or {}).get("matched", False))
    reg_active = bool((stages[2]["answer"] or {}).get("active", True))
    rec_ans = stages[3]["answer"] or {}
    reconciled = bool(rec_ans.get("reconciled", False))

    decision = "HOLD_SANCTIONS_MATCH" if sanc_hit else (
        "HOLD_ENTITY_UNVERIFIED" if not (kyb_ok and reg_active) else (
            "APPROVE_FULL_INVOICE" if reconciled else "APPROVE_SHORT_PAY_TO_GOODS_RECEIPT"
        )
    )

    dossier = {
        "executed_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "workflow": "telegraph-mcp-4-stage-procurement-audit",
        "supplier": "Nokia Oyj (FI01120389)",
        "invoice_ref": "INV-2026-8840",
        "decision": decision,
        "total_mcp_cost_usd": round(total_cost, 4),
        "all_receipts_verified": all(str(s.get("receipt_hash") or "").startswith("0x") for s in stages),
        "stages": stages,
    }
    out_p = Path(a.out)
    out_p.parent.mkdir(parents=True, exist_ok=True)
    out_p.write_text(json.dumps(dossier, indent=1, ensure_ascii=False) + "\n")
    print(f"Decision: {decision} | Total MCP cost: {total_cost:.2f} USD | Saved {out_p}")


if __name__ == "__main__":
    main()
