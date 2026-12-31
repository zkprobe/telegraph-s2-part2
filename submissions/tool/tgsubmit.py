#!/usr/bin/env python3
"""Submit Telegraph Season II Part 2 work to the Anjoman hackathon through the signed submission API.

API: https://backend.telegraphprotocol.com (described in data/hackathon-submission-api.md). Each request carries a
short EIP-191 message signed by the wallet that registered the item. The key comes from TELEGRAPH_PRIVATE_KEY, so run
every signed command through `hq secret run --`. Signed messages and signatures are never printed or written to disk.

  tgsubmit.py inventory                    read the node, write state/inventory.json
  tgsubmit.py plan                         count the items per track and check every body against the API limits
  tgsubmit.py preview TRACK [ITEM]         print the body for one item (no message, no signature)
  tgsubmit.py list                         signed: the entries this wallet sent through the API
  tgsubmit.py submit TRACK [--limit N] [--dry-run] [--retry-refused]
  tgsubmit.py edit TRACK [ITEM ...]        signed PATCH with the current answers (MINER and WASM only)
  tgsubmit.py withdraw TRACK ITEM          signed DELETE of one entry
  tgsubmit.py status                       outcomes so far, by track
  tgsubmit.py export DIR [--refresh-list]  write the audit record into DIR/submissions
  tgsubmit.py bulk-eval [--dry-run]        website path, 200 eval rows per request (needs ANJOMAN_JWT)

TRACK is MINER, WASM or EVAL. Every outcome is appended to state/sent.jsonl, so a stopped run resumes where it left off.
Settings and contact answers live in config.json (git-ignored).
"""
import argparse
import hashlib
import threading
import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
STATE = HERE / "state"
SENT = STATE / "sent.jsonl"
INVENTORY = STATE / "inventory.json"
API = "https://backend.telegraphprotocol.com"
NODE = "https://devnode.telegraphprotocol.com"
FIRST_LINE = "Telegraph Hackathon S2P2"
P2_START = "2026-12-17T00:00:00Z"
P2_END = "2027-01-01T23:59:59Z"
TRACKS = ("MINER", "WASM", "EVAL")
MCP_CLIENT = "@telegraphprotocol/telegraph-protocol-mcp 2.4.0"
FOUNDATION = "lytang/MiniCheck-DeBERTa-v3-Large, revision full-ft-ref-v4-seed1, 512 tokens, lora-v2/deberta-v2 layout"
MIN_GAP = 60 / 28  # the API allows 30 requests a minute; keep a margin
TEXT_MAX, LINK_MAX, DETAILS_MAX = 4000, 500, 20000
MISSIONS = ["exchange", "stablecoin", "institutional-markets", "legal", "conflict-intelligence",
            "resources-and-agriculture", "consumer-platform", "commodities", "personal-agent", "model-economy",
            "autonomous-systems", "mining-and-power", "asset-management", "web3-defi", "consumer-automation",
            "business-commerce", "healthcare-life-sciences", "science-engineering"]
# Intents that no Part 2 mission page names. Each goes to the missions whose scope covers it.
MISSION_FALLBACK = {
    "AGENT_TASK": ["model-economy", "personal-agent"], "AI_TEXT_DETECTION": ["model-economy", "consumer-platform"],
    "API_HEALTH_CHECK": ["consumer-automation", "business-commerce"], "CHATBOT_CONVERSATION": ["consumer-platform", "model-economy"],
    "CONTENT_MODERATION": ["consumer-platform"], "CONTENT_VERIFICATION": ["conflict-intelligence", "consumer-platform"],
    "CREDIT_SCORE_VERIFY": ["institutional-markets"], "CURRENCY_EXCHANGE_CONVERT": ["business-commerce", "institutional-markets"],
    "CUSTOMER_TICKET_RESOLUTION": ["business-commerce", "consumer-platform"], "CVE_LOOKUP_CVSS": ["web3-defi", "model-economy"],
    "DEEPFAKE_DETECTION": ["conflict-intelligence", "consumer-platform"], "DNS_RECORD_LOOKUP": ["consumer-automation", "personal-agent"],
    "EMAIL_SECURITY": ["consumer-automation", "business-commerce"], "EMBEDDING_GENERATION": ["model-economy"],
    "FARE_RULE_VERIFY": ["consumer-automation"], "FLIGHT_AVAILABILITY": ["consumer-automation", "personal-agent"],
    "FRAUD_DETECTION": ["stablecoin", "consumer-automation"], "GAME_RESULT": ["consumer-platform", "web3-defi"],
    "GRAMMAR_SPELL_CHECK": ["consumer-platform", "model-economy"], "HOTEL_AVAILABILITY": ["consumer-automation", "personal-agent"],
    "IMAGE_VERIFICATION": ["conflict-intelligence", "consumer-platform"], "IP_GEOLOCATION": ["personal-agent", "consumer-automation"],
    "KEYWORD_EXTRACTION": ["legal", "healthcare-life-sciences"], "KYC_BIOMETRIC_LIVENESS": ["stablecoin", "exchange"],
    "LANGUAGE_GENERATION": ["model-economy", "consumer-platform"], "MALWARE_DETECTION_HASH": ["web3-defi", "model-economy"],
    "MEDIA_AUTHENTICITY_CHECK": ["conflict-intelligence", "consumer-platform"], "NEWS_HEADLINES": ["conflict-intelligence", "institutional-markets"],
    "ONCHAIN_TX_LOOKUP": ["web3-defi", "stablecoin"], "OPTIMAL_EXECUTION_ROUTE": ["exchange", "web3-defi"],
    "PAYMENT_METHOD_VERIFY": ["consumer-automation", "stablecoin"], "PLAGIARISM_DETECTION": ["science-engineering", "model-economy"],
    "PORT_SCAN_AUDIT": ["web3-defi", "model-economy"], "RETURN_POLICY_VERIFY": ["consumer-automation", "business-commerce"],
    "SPEECH_TO_TEXT": ["model-economy", "consumer-platform"], "SPORTS_SCORE": ["consumer-platform", "personal-agent"],
    "SSL_VERIFICATION_CERT": ["consumer-automation", "web3-defi"], "STORM_ALERT": ["resources-and-agriculture", "autonomous-systems"],
    "TASK_COMPLETION": ["model-economy", "personal-agent"], "TELEGRAPH_KNOWLEDGE": ["model-economy", "personal-agent"],
    "TEXT_AUTHENTICITY_CHECK": ["conflict-intelligence", "model-economy"], "TEXT_GENERATION": ["model-economy"],
    "TEXT_TO_SPEECH": ["model-economy", "consumer-platform"], "THREAT_INTELLIGENCE": ["web3-defi", "consumer-automation"],
    "THREAT_IP_REPUTATION": ["web3-defi", "consumer-automation"], "TOKEN_HOLDER_COUNT": ["exchange", "web3-defi"],
    "TRAVEL_TRANSIT_LOCK": ["consumer-automation", "resources-and-agriculture"], "TVL_LOOKUP": ["web3-defi", "asset-management"],
    "TWITTER_SEARCH": ["conflict-intelligence", "consumer-platform"], "URL_SCAN": ["consumer-automation", "personal-agent"],
    "VALIDATOR_PERFORMANCE_VERIFY": ["web3-defi", "mining-and-power"], "VIDEO_VERIFICATION": ["conflict-intelligence", "consumer-platform"],
    "WALLET_BALANCE_CHECK": ["web3-defi", "stablecoin"], "WEATHER_FORECAST": ["resources-and-agriculture", "personal-agent"],
}


# ---------- small helpers ----------

def now_iso():
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def die(msg):
    sys.exit(f"tgsubmit: {msg}")


def load_json(p):
    return json.loads(Path(p).read_text())


def clip(text, n=TEXT_MAX):
    text = " ".join(str(text).split()) if "\n" not in str(text) else str(text).strip()
    if len(text) <= n:
        return text
    cut = text[: n - 1]
    stop = cut.rfind(". ")
    return cut[: stop + 1] if stop > n * 0.6 else cut.rstrip() + "."


def tidy(text):
    """House style for text we write or copy from our own files: no comma before and/or, no dashes."""
    text = str(text).replace(" \u2014 ", ", ").replace("\u2014", ", ").replace(" \u2013 ", " to ").replace("\u2013", " to ")
    return text.replace(", and ", " and ").replace(", or ", " or ")


def join_and(items):
    items = [str(i) for i in items if i]
    if len(items) <= 1:
        return "".join(items)
    return ", ".join(items[:-1]) + " and " + items[-1]


def base_intent(intent):
    return intent[: -len("_GENERAL")] if intent.endswith("_GENERAL") else intent


def http_json(url, body=None, method=None, timeout=90, tries=4):
    data = None if body is None else json.dumps(body).encode()
    headers = {"User-Agent": "tgsubmit/1.0", "Accept": "application/json"}
    if data is not None:
        headers["Content-Type"] = "application/json"
    last = None
    for t in range(tries):
        req = urllib.request.Request(url, data=data, method=method or ("POST" if data else "GET"), headers=headers)
        try:
            with urllib.request.urlopen(req, timeout=timeout) as r:
                raw = r.read()
                return r.status, (json.loads(raw) if raw else None)
        except urllib.error.HTTPError as e:
            raw = e.read()
            try:
                payload = json.loads(raw) if raw else None
            except ValueError:
                payload = {"error": raw[:300].decode("utf-8", "replace")}
            if e.code >= 500 and t < tries - 1:
                last = (e.code, payload)
                time.sleep(3 + 4 * t)
                continue
            return e.code, payload
        except (urllib.error.URLError, TimeoutError, ConnectionError, OSError) as e:
            last = (0, {"error": f"{type(e).__name__}: {e}"})
            time.sleep(3 + 4 * t)
    return last


def node_get(path):
    code, data = http_json(NODE + path, timeout=180)
    if code != 200:
        die(f"node GET {path} answered {code}: {data}")
    return data


# ---------- configuration and signing ----------

def config():
    p = HERE / "config.json"
    if not p.exists():
        die("config.json is missing (see config.example.json)")
    c = load_json(p)
    for k in ("wallet", "account", "contactName", "contactEmail", "discordUsername", "repoDir"):
        if not c.get(k):
            die(f"config.json needs {k}")
    c["wallet"] = c["wallet"].lower()
    c.setdefault("evalStatuses", ["eligible", "admitted"])
    c.setdefault("wasmStages", ["canonical"])
    c.setdefault("evalItemPrefix", "0x")
    return c


class Signer:
    def __init__(self, wallet):
        from eth_account import Account
        from eth_account.messages import encode_defunct
        key = os.environ.get("TELEGRAPH_PRIVATE_KEY", "").strip()
        if not key:
            die("TELEGRAPH_PRIVATE_KEY is not set. Run through: hq secret run -- .venv/bin/python tgsubmit.py ...")
        self._acct = Account.from_key(key)
        self._encode = encode_defunct
        if self._acct.address.lower() != wallet:
            die("TELEGRAPH_PRIVATE_KEY does not belong to the registration wallet in config.json")

    def sign(self, message):
        return "0x" + self._acct.sign_message(self._encode(text=message)).signature.hex().removeprefix("0x")


def message(action, track=None, item=None, account=None):
    lines = [FIRST_LINE, f"Action: {action}"]
    if action != "list":
        lines += [f"Track: {track}", f"Item: {item}", f"Account: {account}"]
    lines.append(f"Issued: {now_iso()}")
    return "\n".join(lines)


def to_checksum(addr):
    from eth_utils import to_checksum_address
    return to_checksum_address(addr)


# ---------- inventory from the node ----------

def cmd_inventory(c, _args):
    w = c["wallet"]
    print("reading miners ...", flush=True)
    yamls = node_get(f"/miner-dispatcher/miners/address/{w}/yamls")["yamls"]
    print("reading adapters ...", flush=True)
    wasm = node_get("/api/wasm")
    adapters, champions = [], {}
    for intent, v in wasm["intents"].items():
        ch = v.get("champion") or {}
        if ch.get("registration_id"):
            champions[intent] = {"registration_id": ch["registration_id"], "author_address": (ch.get("author_address") or "").lower()}
        for e in v.get("entries", []):
            if (e.get("author_address") or "").lower() == w:
                adapters.append(e)
    print("reading eval-pool rows ...", flush=True)
    rows, off = [], 0
    keep = ("intent_id", "row_hash", "case_id", "status", "reason_code", "provenance_class", "quality_rules_version", "created_at")
    while True:
        q = urllib.parse.urlencode({"submitter": w, "limit": 5000, "offset": off})
        d = node_get(f"/api/evalpool/submissions/mine?{q}")
        rows += [{k: r.get(k) for k in keep} for r in d["rows"]]
        if len(d["rows"]) < 5000:
            break
        off += 5000
    STATE.mkdir(exist_ok=True)
    inv = {"read_at": now_iso(), "wallet": w, "miners": [m for m in yamls if m.get("registration_id")],
           "adapters": adapters, "champions": champions, "rows": rows}
    INVENTORY.write_text(json.dumps(inv))
    print(f"miners {len(yamls)}, adapters {len(adapters)}, eval rows {len(rows)} written to {INVENTORY}")
    print("row states:", dict(Counter(r["status"] for r in rows)))


# ---------- repository evidence ----------

class Repo:
    def __init__(self, c):
        self.c = c
        self.dir = Path(c["repoDir"])
        self.regs = {r["id"]: r for r in load_json(self.dir / "evidence" / "registrations.json")}
        self.manifest = {m["slug"]: m for m in load_json(self.dir / "descriptors" / "manifest.json")}
        self.receipts_by_slug, self.receipts_by_intent = {}, defaultdict(list)
        for r in load_json(self.dir / "evidence" / "mcp-receipts.json"):
            if ((r.get("result") or {}).get("receipt") or {}).get("receipt_hash"):
                self.receipts_by_slug.setdefault(r["slug"], r)
                self.receipts_by_intent[r["intent"]].append(r)
        self.audit = load_json(self.dir / "evidence" / "mcp-procurement-audit.json")
        self.state = load_json(self.dir / "eval-pool" / "node-state.json")
        self.cards = {}
        for p in (self.dir / "eval-pool" / "cards").glob("*.card.json"):
            self.cards[p.name[: -len(".card.json")]] = load_json(p)
        self.wasm_dirs = {}
        for p in (self.dir / "wasm").glob("*/node-record.json"):
            self.wasm_dirs[load_json(p)["registration_id"]] = p.parent.name
        self.ledger = {}
        lp = Path(c.get("labLedger") or "/nonexistent")
        if lp.exists():
            for line in lp.read_text().splitlines():
                try:
                    e = json.loads(line)
                except ValueError:
                    continue
                if e.get("step") == "train" and e.get("ok") and e.get("keccak"):
                    self.ledger[e["keccak"]] = e
        mp = HERE / "data" / "intents-by-mission.json"
        self.mission_map = load_json(mp)
        self.champions = (load_json(INVENTORY).get("champions") or {}) if INVENTORY.exists() else {}
        self._desc = {}

    def link(self, path):
        gh = self.c.get("githubUrl", "").rstrip("/")
        base = f"{gh}/blob/main" if gh else self.c.get("repoWeb", "").rstrip("/")
        return f"{base}/{path}"

    def tree(self, folder):
        gh = self.c.get("githubUrl", "").rstrip("/")
        return f"{gh}/tree/main/{folder}" if gh and folder else gh

    def descriptor(self, slug, yaml_url=None):
        if slug not in self._desc:
            import yaml
            p = self.dir / "descriptors" / f"{slug}.yaml"
            if p.exists():
                self._desc[slug] = yaml.safe_load(p.read_text())
            elif yaml_url:
                req = urllib.request.Request(yaml_url, headers={"User-Agent": "tgsubmit/1.0"})
                with urllib.request.urlopen(req, timeout=60) as r:
                    self._desc[slug] = yaml.safe_load(r.read())
            else:
                self._desc[slug] = None
        return self._desc[slug]

    def external(self, base_url):
        """A miner served from another repository (config externalRepos: base URL -> GitHub repository)."""
        for base, gh in (self.c.get("externalRepos") or {}).items():
            if base_url.rstrip("/") == base.rstrip("/"):
                return gh.rstrip("/")
        return None

    def service_folder(self, slug):
        own = self.dir / "services" / slug / "public" / "d" / f"{slug}.yaml"
        if own.exists():
            return f"services/{slug}"
        shared = sorted((self.dir / "services").glob(f"*/public/d/{slug}.yaml"))
        return str(shared[0].parent.parent.parent.relative_to(self.dir)) if shared else "services"

    def missions(self, intent):
        b = base_intent(intent)
        out = [m for m in MISSIONS if any(b == code or b.startswith(code + "_") for code in self.mission_map.get(m, []))]
        if not out:
            out = list(MISSION_FALLBACK.get(b, []))
            if not out:
                for k, v in MISSION_FALLBACK.items():
                    if b.startswith(k + "_"):
                        out = list(v)
                        break
        return out or ["model-economy"]

    def receipt_for(self, intent, slug=None):
        if slug and slug in self.receipts_by_slug:
            return self.receipts_by_slug[slug], "own"
        for key in (intent, base_intent(intent) + "_GENERAL"):
            if self.receipts_by_intent.get(key):
                return self.receipts_by_intent[key][0], "intent"
        b = base_intent(intent)
        for k, v in self.receipts_by_intent.items():
            if base_intent(k).startswith(b) or b.startswith(base_intent(k) + "_"):
                return v[0], "intent"
        return None, None

    def mcp_text(self, intent, slug=None, subject="this entry"):
        rec, kind = self.receipt_for(intent, slug)
        head = (f"Client: {MCP_CLIENT}. It was started with npx and driven over stdio JSON-RPC in API key mode (tools/mcp_asks.py in the "
                f"repository). Tool: telegraph_ask_miner with the escrow payment rail. Network: the Telegraph devnode on Ethereum Sepolia testnet.")
        if rec:
            res, rc = rec["result"], rec["result"]["receipt"]
            ans = res.get("answer")
            if isinstance(ans, dict):
                ans = ans.get("answer") or ans.get("summary") or ans.get("brief") or json.dumps(ans)[:300]
            who = {"own": f"this miner ({rec['slug']})", "intent": f"our miner {rec['slug']}, which serves the same Intent"}[kind]
            body = (f" Request at {rec['at'].replace('T', ' ').rstrip('Z')} UTC to {who} for {rec['intent']}: \"{clip(rec['request'], 400)}\""
                    f" Result: {clip(ans or '', 500)} Cost: {res.get('cost_usd', 0.01)} USD ({rc.get('amount_uusdc')} micro USDC)."
                    f" Receipt hash {rc['receipt_hash']}, signal hash {res.get('signal_hash') or rc.get('signal_hash')}, rail {rc.get('rail')},"
                    f" settled in epoch {rc.get('epoch_id')}. The full record with the raw answer is in evidence/mcp-receipts.json: "
                    f"{self.link('evidence/mcp-evidence.md')}")
            return clip(head + body)
        a = self.audit
        stages = "; ".join(f"{s['intent']} via {s['miner']}, receipt {s['receipt_hash']}, epoch {s['epoch_id']}" for s in a["stages"])
        body = (f" No ask was made for {base_intent(intent)} itself. The mission-related evidence is the four-stage procurement audit run on "
                f"{a['executed_at'].replace('T', ' ').rstrip('Z')} UTC (tools/mcp_procurement_agent.py) for supplier {a['supplier']}, invoice "
                f"{a['invoice_ref']}: {stages}. Decision: {a['decision']}. Total cost {a['total_mcp_cost_usd']} USD. "
                f"Record: {self.link('evidence/mcp-procurement-audit.json')}")
        return clip(head + body)


# ---------- items and bodies ----------

def contact(c):
    return {"contactName": c["contactName"], "contactEmail": c["contactEmail"], "discordUsername": c["discordUsername"]}


def load_inventory():
    if not INVENTORY.exists():
        die("run `tgsubmit.py inventory` first")
    return load_json(INVENTORY)


def miner_items(inv, repo):
    out = []
    for m in inv["miners"]:
        if m["registered_at"] >= P2_START and m["activation_status"] in (repo.c.get("minerStatuses") or ["active"]):
            out.append(m)
    return sorted(out, key=lambda m: m["registration_id"])


def adapter_items(inv, repo, stages):
    out = []
    for a in inv["adapters"]:
        if a["activation_status"] not in ("active", "pending", "superseded") or a.get("stage") not in stages:
            continue
        if a["registered_at"] >= P2_START or a["registration_id"] in repo.wasm_dirs:
            out.append(a)
    return sorted(out, key=lambda a: a["registration_id"])


def eval_items(inv, statuses, mode="batch"):
    """mode batch: one entry per Intent, named by its first eligible row, claiming the whole batch (the API doc's
    own example). mode row: one entry per row, round robin across Intents."""
    by_intent = defaultdict(list)
    for r in inv["rows"]:
        if (r.get("created_at") or "") >= P2_START:
            by_intent[r["intent_id"]].append(r)
    if mode == "batch":
        order = list(statuses) + ["quarantine"]
        out = []
        for k in sorted(by_intent):
            cand = [r for r in by_intent[k] if r["status"] in order]
            if cand:
                cand.sort(key=lambda r: (order.index(r["status"]), r["created_at"], r["row_hash"]))
                out.append(cand[0])
        return out
    # row mode: every eligible row first, then admitted, then the rest; round robin across Intents inside each state
    out = []
    for status in statuses:
        queues = []
        for k in sorted(by_intent):
            q = sorted((r for r in by_intent[k] if r["status"] == status), key=lambda r: (r["created_at"], r["row_hash"]))
            if q:
                queues.append(q)
        i = 0
        while queues:
            out += [q[i] for q in queues]
            i += 1
            queues = [q for q in queues if len(q) > i]
    return out


def items_for(track, inv, repo, c):
    if track == "MINER":
        return [(str(m["registration_id"]), m) for m in miner_items(inv, repo)]
    if track == "WASM":
        return [(str(a["registration_id"]), a) for a in adapter_items(inv, repo, c["wasmStages"])]
    return [(c["evalItemPrefix"] + r["row_hash"].lower().removeprefix("0x"), r)
            for r in eval_items(inv, c["evalStatuses"], c.get("evalMode", "batch"))]


def live_validation(rid):
    code, v = http_json(f"{NODE}/api/miners/{rid}/validation", timeout=60)
    if code != 200 or not isinstance(v, dict):
        return {}
    rows = v.get("intents") or []
    r = rows[0] if rows else {}
    return {"intent": r.get("intent_id"), "state": r.get("state"), "passed": r.get("passed"), "graded": r.get("graded"),
            "decided": r.get("decided_at"), "reason": r.get("reason")}


def miner_body(m, repo, c):
    rid, slug = m["registration_id"], m["slug"]
    reg = repo.regs.get(rid, {})
    d = repo.descriptor(slug, m.get("yaml_url")) or {}
    ext = repo.external(d.get("base_url") or "")
    if reg.get("slug") != slug:
        # the registration was updated to a new service: read its current validation from the node
        reg = {**{k: reg.get(k) for k in ("registered", "tx")}, **live_validation(rid)}
    man = repo.manifest.get(slug, {})
    intent = reg.get("intent") or man.get("intent") or ((d.get("endpoints") or [{}])[0].get("intents") or [""])[0]
    base = (d.get("base_url") or "").rstrip("/")
    eps = d.get("endpoints") or []
    pairs = []
    for e in eps:
        for i in e.get("intents") or [intent]:
            pairs.append(f"{i} through {e.get('method', 'GET')} {base}{e.get('path', '')}")
    first = eps[0] if eps else {"path": "", "method": "GET"}
    access = f"{base}{first.get('path', '')}"
    folder = "lib" if ext else repo.service_folder(slug)
    price = (man.get("min_price_usdc") or 10000) / 1e6
    name = d.get("name") or slug
    intents = sorted({i for e in eps for i in (e.get("intents") or [])} or {intent})
    if reg.get("scored_epoch"):
        score = f"Latest scored epoch {reg['scored_epoch']}: score {reg.get('score')}, rank {reg.get('rank')} among the Intent's miners (node reading of 2026-12-30)."
    else:
        score = "It has not been scored in an epoch yet."
    pairs_text = (
        f"Miner identity: registration {rid}, slug {slug}, wallet {c['wallet']}, registered {reg.get('registered', m['registered_at'])} "
        f"in transaction {reg.get('tx', 'n/a')} on Ethereum Sepolia. Descriptor: {m['yaml_url']} (SHA-256 {m['yaml_hash']}). "
        f"Miner and Intent pairs: {'; '.join(pairs) or intent}. "
        + (f"Quality: node validation {reg.get('state', 'n/a')}, {reg.get('passed', '?')} of {reg.get('graded', '?')} graded questions passed "
           f"(decided {reg.get('decided', 'n/a')}). {score} "
           if reg.get("passed") is not None else
           f"Quality: rebuilt and pointed at this descriptor with updateMiner on 2026-12-31; node validation is {reg.get('state') or 'pending'}. {score} ")
        + f"Availability: activation status {m['activation_status']} on the node, hosted on Vercel, no authentication. "
        f"Serving conditions: up to {d.get('rate_limit_per_sec', '?')} requests per second, minimum price {price:g} USDC per request, "
        f"circuit breaker after {d.get('circuit_threshold', '?')} failures with a {d.get('circuit_cooldown_seconds', '?')} second cooldown. "
        f"Every answer is HTTP 200 JSON with answer, reason, confidence and the Intent's own fields.")
    how = (
        f"Through Telegraph MCP: add {MCP_CLIENT.split()[0]} from the Anjoman Integrations page and call telegraph_ask_miner with "
        f"miner \"{slug}\", intent \"{intent}\", payment \"escrow\" and the request as the question. Directly: "
        f"curl -G '{access}' --data-urlencode 'question=<your request>'. The node record: curl -s {NODE}/api/miners/{rid}. "
        + (f"Source code: {ext} (lib/ holds one module per miner). Run one route locally with "
           f"node test/call.mjs <route> \"<question>\" as described in {ext}/blob/main/README.md."
           if ext else
           f"Source code: {folder}/ in the repository. Run it locally as described in {repo.link('services/README.md')}. "
           f"python3 verify.py in the repository checks the descriptor hash and the registration against the node."))
    evidence = (
        f"Node record: {NODE}/api/miners/{rid}. Validation: {NODE}/api/miners/{rid}/validation. "
        + (f"Registered descriptor served at {m['yaml_url']} with SHA-256 {m['yaml_hash']}, equal to public/d/{slug}.yaml and "
           f"public/d/manifest.json in {ext}. The updateMiner transaction is recorded in public/d/updates.jsonl there. "
           f"MCP evidence for the Intent: {repo.link('evidence/mcp-evidence.md')}."
           if ext else
           f"Registered descriptor served at {m['yaml_url']} with SHA-256 {m['yaml_hash']}, equal to descriptors/{slug}.yaml and "
           f"descriptors/manifest.json in the repository. Registration and score table: {repo.link('README.md')} and "
           f"{repo.link('evidence/registrations.json')}. Paid MCP request and receipt: {repo.link('evidence/mcp-evidence.md')}."))
    summary = clip(f"{name}. {tidy(' '.join(str(d.get('description') or '').split()))} Registered as Telegraph miner {rid} for "
                   f"{join_and(intents)}.")
    body = {
        **contact(c),
        "projectName": clip(f"{name} (Telegraph miner {rid})", 200),
        "githubUrl": ext or repo.tree(folder),
        "accessUrl": access[:LINK_MAX],
        "howToRun": clip(how),
        "evidence": clip(evidence),
        "publicSummary": summary,
        "missions": sorted({ms for i in intents for ms in repo.missions(i)}, key=MISSIONS.index),
        "details": {"pairs": clip(pairs_text), "mcp": repo.mcp_text(intent, slug)},
    }
    web = (d.get("docs") or {}).get("website")
    if web and web.startswith("https://"):
        body["liveUrl"] = web[:LINK_MAX]
    return body


def adapter_body(a, repo, c):
    rid, intent = a["registration_id"], a["intent_id"]
    ev = a.get("eval") or {}
    folder = repo.wasm_dirs.get(rid)
    seed = ev.get("seed") or {}
    pairs = ev.get("candidate_pairs")
    if ev.get("candidate_win_rate") is not None and pairs:
        rates = (f"On the node's hidden sample the adapter won {round(ev['candidate_win_rate'] * pairs)} of {pairs} pairs "
                 f"({ev['candidate_win_rate'] * 100:.1f}%)")
        opp = ev.get("opponent")
        if ev.get("incumbent_win_rate") is not None:
            who = (f"the incumbent adapter (registration {ev['incumbent_registration_id']})" if opp == "incumbent"
                   else "the foundation model with no adapter" if opp == "foundation" else f"the {opp}")
            rates += (f" against {who} at {round(ev['incumbent_win_rate'] * ev.get('incumbent_pairs', pairs))} of "
                      f"{ev.get('incumbent_pairs', pairs)} ({ev['incumbent_win_rate'] * 100:.1f}%)")
        rates += "."
    else:
        rates = "The node has not finished its comparison for this registration yet."
    led = repo.ledger.get(a["wasm_hash"])
    local = ""
    if led and led.get("train_acc") is not None:
        local = (f" Before registration, on {led.get('pairs')} public pairs, the adapter ranked {led['train_acc'] * 100:.1f}% of pairs "
                 f"correctly against {led['foundation_acc'] * 100:.1f}% for the foundation alone.")
    reason = tidy(ev.get("reason", ""))
    reason = (reason[:1].upper() + reason[1:]).rstrip(".") + "." if reason else ""
    baseline = clip(
        f"Node decision: {ev.get('decision', a.get('stage'))}. Node reason: {reason} {rates}{local} "
        f"Sample: seed epoch {seed.get('epoch_id', 'n/a')}, block hash {seed.get('block_hash', 'n/a')}, corpus {ev.get('corpus_version', 'n/a')}, "
        f"sample root {ev.get('sample_root', 'n/a')}, input root {ev.get('input_root', 'n/a')}. Validators run the downloaded package "
        f"themselves and compare the result with the runnable endpoint, so the score cannot be set by the author.")
    version = clip(
        f"{intent} judgment capability, one versioned package: {a['wasm_hash']} at {a['wasm_url']}. It is a LoRA delta on the shared "
        f"MiniCheck foundation ({FOUNDATION}). Node identity: foundation hash {ev.get('foundation_hash', 'n/a')}, engine hash "
        f"{ev.get('engine_hash', 'n/a')}, tokenizer hash {ev.get('tokenizer_hash', 'n/a')}, precision {ev.get('precision', 'n/a')}. "
        f"Registered {a['registered_at']}, stage {a.get('stage')}, activation {a['activation_status']}, rank {a.get('rank')}.")
    how = clip(
        f"Read the node's record and decision: curl -s {NODE}/api/wasm/{rid}. Download the package from {a['wasm_url']} and check its "
        f"Keccak-256 equals {a['wasm_hash']}. Run it with cmd/adapterexec from the Telegraph MiniCheck kit "
        f"(github.com/telegraphprotocol/telegraph-wasm-baseline) on the 512-token foundation release. Or POST "
        f"{{\"batch\":[{{\"tokens\":[1,100,200,2]}}]}} to {a.get('wasm_runnable_url')} to score token ids the way validators do.")
    if folder:
        evidence = f"Adapter page with the saved node record: {repo.link(f'wasm/{folder}/README.md')}. "
    else:
        evidence = ""
    evidence = clip(evidence + f"Node record: {NODE}/api/wasm/{rid}. Adapters for this Intent: {NODE}/api/wasm?intent={intent}. "
                    f"Adapter table: {repo.link('README.md')} (section WASM adapters).")
    replaced = ""
    if a["activation_status"] == "superseded":
        ch = repo.champions.get(intent) or {}
        if ch.get("registration_id") and ch["registration_id"] != rid:
            whose = "our own newer adapter" if ch.get("author_address") == c["wallet"] else "an adapter from another author"
            replaced = (f" The node later replaced it with registration {ch['registration_id']} ({whose}), the current champion "
                        f"for {intent}, so this registration is now stage replaced.")
        else:
            replaced = " The node later replaced it, so this registration is now stage replaced."
        baseline = clip(baseline + replaced)
    summary = clip(f"Evaluator adapter for the {intent} Intent. It scores how well a miner's answer agrees with the reference "
                   f"for {intent} questions. {reason}{replaced}")
    return {
        **contact(c),
        "projectName": clip(f"{intent} evaluator adapter (registration {rid})", 200),
        "githubUrl": repo.tree(f"wasm/{folder}" if folder else ""),
        "accessUrl": f"{NODE}/api/wasm/{rid}",
        "howToRun": how,
        "evidence": evidence,
        "publicSummary": summary,
        "missions": repo.missions(intent),
        "details": {"intent": intent, "version": version, "baseline": baseline,
                    "mcp": repo.mcp_text(intent + "_GENERAL", None)},
    }


def eval_body(r, repo, c, ctx):
    intent = r["intent_id"]
    card = repo.cards.get(intent) or {}
    st, reasons, prov, total, digest, first, last = intent_stats(ctx, intent)
    sources = "; ".join(f"{s.get('name')} ({s.get('url')})" for s in card.get("sources", [])[:6])
    errs = card.get("error_kinds") or {}
    q = urllib.parse.urlencode({"submitter": c["wallet"], "intent_id": intent, "limit": 5000})
    states = ", ".join(f"{st[k]} {k}" for k in ("eligible", "admitted", "quarantine", "rejected", "superseded") if st.get(k))
    if reasons:
        states += " (quarantine reasons: " + ", ".join(f"{v} {k}" for k, v in reasons.most_common()) + ")"
    batch = c.get("evalMode", "batch") == "batch"
    parts = [
        (f"Batch {intent}: {total} rows uploaded by {c['wallet']} with signed eval-pool uploads between {first} and {last} UTC. "
         if batch else f"Row 0x{r['row_hash']} (case {r['case_id']}) for {intent}, state {r['status']}. It belongs to batch {intent}: {total} rows. "),
        f"Node states read {ctx['read_at'][:16].replace('T', ' ')} UTC: {states}. Provenance classes: "
        + ", ".join(f"{v} {k}" for k, v in prov.most_common()) + ".",
        (f"This entry names row 0x{r['row_hash']} (case {r['case_id']}, {r['status']}) and claims every row of the batch. "
         if batch else ""),
        f"The node lists each row hash with its state at {NODE}/api/evalpool/submissions/mine?{q} "
        f"(page with offset when the batch is over 5,000 rows). SHA-256 of the sorted row hashes, concatenated: {digest}.",
    ]
    if card.get("describe"):
        parts.append(f"Scope: {tidy(card['describe'])}")
    if card.get("truth_derivation"):
        parts.append(f"Reference answers: {tidy(card['truth_derivation'])}")
    if sources:
        parts.append(f"Sources: {sources}.")
    if card.get("license"):
        parts.append(f"Licence: {tidy(card['license']).rstrip('.')}.")
    if errs:
        parts.append("The worse answer in each pair carries one named error: " + ", ".join(f"{k} {v}" for k, v in errs.items()) + ".")
    parts.append(f"Provenance card: {repo.link(f'eval-pool/cards/{intent}.card.json')}. The row text is protected evaluation material "
                 f"and goes to reviewers only through the private review path.")
    elig = st.get("eligible", 0)
    body = {
        **contact(c),
        "projectName": clip(f"Evaluation pool material for {intent}: {total} rows, {elig} eligible" if batch
                            else f"Evaluation pool material for {intent}", 200),
        "evidence": clip(f"Row list with states: {NODE}/api/evalpool/submissions/mine?{q}. Pool status for the Intent: "
                         f"{NODE}/api/evalpool/status?intent_id={intent}. Per-Intent counts recorded on 2026-12-30: "
                         f"{repo.link('eval-pool/node-state.json')}. Table of every batch: {repo.link('README.md')} "
                         f"(section Evaluation pool material)."),
        "missions": repo.missions(intent),
        "details": {"inventory": clip(" ".join(p for p in parts if p)), "mcp": repo.mcp_text(intent, None)},
    }
    if c.get("githubUrl"):
        body["githubUrl"] = c["githubUrl"]
    body["accessUrl"] = repo.link(f"eval-pool/cards/{intent}.card.json")[:LINK_MAX]
    return body


def intent_stats(ctx, intent):
    cache = ctx.setdefault("stats", {})
    if intent not in cache:
        rows = ctx["rows_by_intent"].get(intent, [])
        cache[intent] = (
            Counter(x["status"] for x in rows),
            Counter(x.get("reason_code") for x in rows if x["status"] == "quarantine" and x.get("reason_code")),
            Counter(x.get("provenance_class") for x in rows),
            len(rows),
            hashlib.sha256("".join(sorted(x["row_hash"] for x in rows)).encode()).hexdigest(),
            min(x["created_at"] for x in rows)[:16].replace("T", " "),
            max(x["created_at"] for x in rows)[:16].replace("T", " "),
        )
    return cache[intent]


def build(track, item, repo, c, ctx):
    if track == "MINER":
        return miner_body(item, repo, c)
    if track == "WASM":
        return adapter_body(item, repo, c)
    return eval_body(item, repo, c, ctx)


def context(inv):
    rows = defaultdict(list)
    for r in inv["rows"]:
        if (r.get("created_at") or "") >= P2_START:
            rows[r["intent_id"]].append(r)
    return {"rows_by_intent": rows, "read_at": inv["read_at"]}


def problems(track, body):
    out = []
    for k, v in body.items():
        if isinstance(v, str):
            lim = LINK_MAX if k.endswith("Url") else TEXT_MAX
            if len(v) > lim:
                out.append(f"{k} is {len(v)} characters (limit {lim})")
            if k.endswith("Url") and v and not v.startswith("https://"):
                out.append(f"{k} must start with https://")
    det = body.get("details", {})
    if len(json.dumps(det)) > DETAILS_MAX:
        out.append(f"details is {len(json.dumps(det))} characters (limit {DETAILS_MAX})")
    for k, v in det.items():
        if not isinstance(v, str) or not v.strip():
            out.append(f"details.{k} is empty")
        elif len(v) > TEXT_MAX:
            out.append(f"details.{k} is {len(v)} characters")
    need = {"MINER": ["pairs", "mcp"], "WASM": ["intent", "version", "baseline", "mcp"], "EVAL": ["mcp"]}[track]
    out += [f"details.{k} missing" for k in need if k not in det]
    if track != "EVAL":
        for k in ("projectName", "githubUrl", "accessUrl", "howToRun", "evidence", "publicSummary"):
            if not body.get(k):
                out.append(f"{k} missing")
        if body.get("githubUrl") and not body["githubUrl"].startswith("https://github.com/"):
            out.append("githubUrl must be a public GitHub repository")
        if not body.get("missions"):
            out.append("no mission")
    bad = [m for m in body.get("missions", []) if m not in MISSIONS]
    if bad:
        out.append(f"unknown missions {bad}")
    return out


# ---------- sent log ----------

def sent_log():
    done = {}
    if SENT.exists():
        for line in SENT.read_text().splitlines():
            if line.strip():
                e = json.loads(line)
                done[(e["track"], e["item"])] = e
    return done


def record(entry):
    STATE.mkdir(exist_ok=True)
    with SENT.open("a") as f:
        f.write(json.dumps(entry) + "\n")


# ---------- commands ----------

def cmd_plan(c, _args):
    inv, repo = load_inventory(), Repo(c)
    ctx = context(inv)
    done = sent_log()
    print(f"inventory read at {inv['read_at']}")
    for track in TRACKS:
        items = items_for(track, inv, repo, c)
        bad = Counter()
        sample = None
        for key, it in items:
            b = build(track, it, repo, c, ctx)
            for p in problems(track, b):
                bad[p.split(" is ")[0] if " is " in p else p] += 1
            sample = sample or b
        sent = sum(1 for (t, i), e in done.items() if t == track and e["outcome"] in ("submitted", "already"))
        print(f"{track}: {len(items)} items, {sent} already sent" + (f", problems: {dict(bad)}" if bad else ", every body within the limits"))
    print(f"The API allows 30 requests a minute; one EVAL request takes about 70 s on the server, so send with --workers 4.")


def cmd_preview(c, args):
    inv, repo = load_inventory(), Repo(c)
    items = items_for(args.track, inv, repo, c)
    pick = [x for x in items if not args.item or x[0] == args.item or x[0].removeprefix("0x") == args.item.removeprefix("0x")]
    if not pick:
        die("no such item")
    key, it = pick[0]
    b = build(args.track, it, repo, c, context(inv))
    shown = {k: ("<set>" if k in ("contactName", "contactEmail", "discordUsername") else v) for k, v in b.items()}
    print(json.dumps({"item": key, "body": shown}, indent=1, ensure_ascii=False))
    for p in problems(args.track, b):
        print("PROBLEM:", p)


def send(signer, c, action, track, item, path, body, method):
    msg = message(action, track, item, to_checksum(c["account"]))
    payload = {"message": msg, "signature": signer.sign(msg)}
    payload.update(body or {})
    return http_json(API + path, payload, method=method, timeout=240)


def cmd_list(c, _args):
    signer = Signer(c["wallet"])
    msg = message("list")
    code, data = http_json(API + "/hackathon/signed/submissions/list", {"message": msg, "signature": signer.sign(msg)})
    print("HTTP", code)
    if code != 200:
        print(json.dumps(data, indent=1)[:2000])
        return
    STATE.mkdir(exist_ok=True)
    (STATE / "list.json").write_text(json.dumps(data, indent=1))
    entries = data if isinstance(data, list) else (data.get("submissions") or data.get("items") or data.get("entries") or [])
    print(f"{len(entries)} entries sent through the API by this wallet")
    print(dict(Counter(e.get("track") for e in entries if isinstance(e, dict))))


def outcome_of(code, data):
    err = ((data or {}).get("message") or (data or {}).get("error")) if isinstance(data, dict) else str(data)
    if code in (200, 201):
        return "submitted", None
    if code == 409:
        return "already", err
    return ("refused" if code in (400, 403, 404) else "error"), err


class Pacer:
    """Starts at most one request every MIN_GAP seconds across all threads. A 429 pauses every thread."""

    def __init__(self):
        self.lock, self.next_t = threading.Lock(), 0.0

    def wait(self):
        with self.lock:
            t = max(time.time(), self.next_t)
            self.next_t = t + MIN_GAP
        time.sleep(max(0.0, t - time.time()))

    def pause(self, secs):
        with self.lock:
            self.next_t = max(self.next_t, time.time() + secs)


def cmd_submit(c, args):
    from concurrent.futures import ThreadPoolExecutor, as_completed
    global MIN_GAP
    MIN_GAP = 60 / args.rate
    track = args.track
    if now_iso() > P2_END:
        die("Part 2 closed on 1 January 2027 at 23:59 UTC")
    inv, repo = load_inventory(), Repo(c)
    ctx = context(inv)
    items = items_for(track, inv, repo, c)
    done = sent_log()
    skip = ("submitted", "already") if args.retry_refused else ("submitted", "already", "refused")
    todo = [(k, it) for k, it in items if (track, k) not in done or done[(track, k)]["outcome"] not in skip]
    if track == "EVAL" and args.eval_mode:
        c["evalMode"] = args.eval_mode
    if track == "EVAL" and args.statuses:
        c["evalStatuses"] = args.statuses.split(",")
    if track == "EVAL" and (args.eval_mode or args.statuses):
        items = items_for(track, inv, repo, c)
        todo = [(k, it) for k, it in items if (track, k) not in done or done[(track, k)]["outcome"] not in skip]
    if track == "EVAL" and c.get("evalMode", "batch") == "batch":
        # an Intent counts as sent once any of its rows was filed, even if its first eligible row changed since
        row_intent = {r["row_hash"]: r["intent_id"] for r in inv["rows"]}
        sent_intents = {row_intent.get(k.removeprefix("0x")) for (t, k), e in done.items()
                        if t == "EVAL" and e["outcome"] in ("submitted", "already")}
        todo = [(k, it) for k, it in todo if it["intent_id"] not in sent_intents]
    if args.limit:
        todo = todo[: args.limit]
    print(f"{track}: {len(items)} items, {len(todo)} to send, {args.workers} at a time", flush=True)
    build_lock = threading.Lock()

    def body_for(it):
        with build_lock:  # the per-Intent stats cache is shared
            return build(track, it, repo, c, ctx)

    if args.dry_run or not todo:
        bad = 0
        for key, it in todo[:2000]:
            p = problems(track, body_for(it))
            if p:
                bad += 1
                print(f"skip {key}: {'; '.join(p)}")
        print(f"{len(todo)} to send; checked {min(len(todo), 2000)} bodies, {bad} with problems (dry run, nothing sent)")
        return
    ready = todo
    signer = Signer(c["wallet"])
    path = "/hackathon/signed/eval-submissions" if track == "EVAL" else "/hackathon/signed/submissions"
    pacer, stop, lock = Pacer(), threading.Event(), threading.Lock()
    tally, state = Counter(), {"last_err": None, "same": 0, "fails": 0}
    started = time.time()

    def one(key, it):
        body = body_for(it)
        bad = problems(track, body)
        if bad:
            return 0, {"message": "not sent: " + "; ".join(bad)}, 0.0
        while not stop.is_set():
            pacer.wait()
            if stop.is_set():
                return None
            t0 = time.time()
            code, data = send(signer, c, "submit", track, key, path, body, "POST")
            if code == 429:
                print("429 rate limited, pausing 65 s", flush=True)
                pacer.pause(65)
                continue
            return code, data, round(time.time() - t0, 1)
        return None

    with ThreadPoolExecutor(max_workers=args.workers) as pool:
        futs = {pool.submit(one, k, it): k for k, it in ready}
        for n, f in enumerate(as_completed(futs), 1):
            key, res = futs[f], f.result()
            if res is None:
                continue
            code, data, secs = res
            out, err = outcome_of(code, data)
            entry = {"at": now_iso(), "track": track, "item": key, "code": code, "outcome": out, "secs": secs}
            if isinstance(data, dict) and data.get("id") is not None:
                entry["id"] = data["id"]
            if err:
                entry["error"] = str(err)[:300]
            with lock:
                record(entry)
                tally[out] += 1
                if out in ("submitted", "already"):
                    state.update(fails=0, same=0)
                else:
                    state["fails"] += 1
                    state["same"] = state["same"] + 1 if err == state["last_err"] else 1
                    state["last_err"] = err
                    print(f"{key}: HTTP {code} {err}", flush=True)
                    low = str(err).lower()
                    if code in (401, 404) or (code == 403 and "open" in low) or state["same"] >= 5 or state["fails"] >= 10:
                        print(f"stopping: HTTP {code} {err}", flush=True)
                        stop.set()
                        for other in futs:
                            other.cancel()
            if n % 10 == 0 or n == len(ready):
                rate = n / max(time.time() - started, 1) * 60
                print(f"{now_iso()} {track} {n}/{len(ready)} {dict(tally)}, {rate:.1f}/min, last request {secs} s", flush=True)
    print(f"done: {dict(tally)}")
    if stop.is_set():
        sys.exit(1)


def cmd_edit(c, args):
    if args.track == "EVAL":
        die("eval entries cannot be edited: withdraw and send again")
    inv, repo = load_inventory(), Repo(c)
    ctx = context(inv)
    done = sent_log()
    signer = Signer(c["wallet"])
    items = dict(items_for(args.track, inv, repo, c))
    keys = args.items or [k for (t, k), e in done.items() if t == args.track and e.get("id") is not None and k in items]
    last_t = 0.0
    for key in keys:
        e = done.get((args.track, key))
        if not e or e.get("id") is None or key not in items:
            print(f"{key}: no entry id on record, skipped")
            continue
        body = build(args.track, items[key], repo, c, ctx)
        bad = problems(args.track, body)
        if bad:
            print(f"{key}: {'; '.join(bad)}")
            continue
        while True:
            time.sleep(max(0.0, MIN_GAP - (time.time() - last_t)))
            last_t = time.time()
            code, data = send(signer, c, "edit", args.track, key, f"/hackathon/signed/submissions/{e['id']}", body, "PATCH")
            if code == 429:
                time.sleep(65)
                continue
            break
        out, err = outcome_of(code, data)
        record({"at": now_iso(), "track": args.track, "item": key, "code": code, "outcome": "submitted" if out == "submitted" else out,
                "id": e["id"], "edit": True, **({"error": str(err)[:300]} if err else {})})
        print(f"{key}: HTTP {code}{' ' + str(err) if err else ''}")


def cmd_withdraw(c, args):
    done = sent_log()
    e = done.get((args.track, args.item))
    if not e or e.get("id") is None:
        die("no entry id on record for that item")
    signer = Signer(c["wallet"])
    code, data = send(signer, c, "withdraw", args.track, args.item, f"/hackathon/signed/submissions/{e['id']}", None, "DELETE")
    print("HTTP", code, data or "")
    if code == 204:
        record({"at": now_iso(), "track": args.track, "item": args.item, "code": code, "outcome": "withdrawn", "id": e["id"]})


WEB_API = "https://anjoman.ai/api"


def cmd_bulk_eval(c, args):
    """Website path for evaluation rows: up to 200 rows per request under the signed-in account. Needs ANJOMAN_JWT,
    the value of localStorage tg_terminal_jwt on anjoman.ai, passed through `hq secret run --`."""
    token = os.environ.get("ANJOMAN_JWT", "").strip()
    if not token:
        die("ANJOMAN_JWT is not set")
    if now_iso() > P2_END:
        die("Part 2 closed on 1 January 2027 at 23:59 UTC")
    inv, repo = load_inventory(), Repo(c)
    ctx = context(inv)
    c["evalMode"] = "batch"
    done = sent_log()
    statuses = args.statuses.split(",")
    by_intent = defaultdict(list)
    for r in inv["rows"]:
        k = "0x" + r["row_hash"]
        if r["status"] in statuses and (r.get("created_at") or "") >= P2_START:
            e = done.get(("EVAL", k))
            if not e or e["outcome"] not in ("submitted", "already", "refused"):
                by_intent[r["intent_id"]].append(r)
    chunks = []
    for intent in sorted(by_intent):
        rows = sorted(by_intent[intent], key=lambda r: (statuses.index(r["status"]), r["created_at"]))
        for i in range(0, len(rows), 200):
            chunks.append((intent, rows[i:i + 200]))
    total = sum(len(v) for v in by_intent.values())
    print(f"{total} rows in {len(chunks)} requests", flush=True)
    if args.limit:
        chunks = chunks[: args.limit]
    headers = {"Authorization": f"Bearer {token}", "Content-Type": "application/json", "User-Agent": "tgsubmit/1.0"}
    tally, lock, stop = Counter(), threading.Lock(), threading.Event()
    pacer = Pacer()
    build_lock = threading.Lock()

    def one(n, intent, rows):
        if stop.is_set():
            return
        with build_lock:
            b = eval_body(rows[0], repo, c, ctx)
        common = {k: b.get(k, "") for k in ("projectName", "githubUrl", "accessUrl", "demoUrl", "liveUrl", "howToRun",
                                             "evidence", "publicSummary")}
        common.update(missions=b.get("missions", []), contentLinks=[], details=b["details"])
        payload = json.dumps({"itemKeys": [r["row_hash"] for r in rows], "common": common}).encode()
        if args.dry_run:
            print(f"{intent}: {len(rows)} rows, body {len(payload)} bytes (dry run)")
            return
        code, data, t0 = 0, None, time.time()
        for attempt in range(6):
            pacer.wait()
            req = urllib.request.Request(WEB_API + "/hackathon/eval-submissions", data=payload, method="POST", headers=headers)
            t0 = time.time()
            try:
                with urllib.request.urlopen(req, timeout=900) as resp:
                    code, data = resp.status, json.loads(resp.read() or b"null")
            except urllib.error.HTTPError as e:
                code = e.code
                try:
                    data = json.loads(e.read() or b"null")
                except ValueError:
                    data = None
            except (urllib.error.URLError, TimeoutError, OSError) as e:
                code, data = 0, {"message": str(e)}
            if code == 429 or code >= 500 or code == 0:
                pacer.pause(60 if code == 429 else 10 + 10 * attempt)
                continue
            break
        secs = round(time.time() - t0, 1)
        if code not in (200, 201) or not isinstance(data, dict):
            msg = (data or {}).get("message") if isinstance(data, dict) else data
            print(f"{intent}: HTTP {code} {msg}", flush=True)
            if code in (401, 403, 404) or code == 400:
                stop.set()
            return
        groups = (("created", "submitted"), ("alreadyMine", "already"), ("takenByOther", "refused"), ("notOwned", "refused"))
        with lock:
            for field, outcome in groups:
                for key in data.get(field) or []:
                    record({"at": now_iso(), "track": "EVAL", "item": "0x" + str(key).lower().removeprefix("0x"), "code": code,
                            "outcome": outcome, "via": "web", **({"error": field} if outcome == "refused" else {})})
                    tally[outcome] += 1
            print(f"{now_iso()} {n}/{len(chunks)} {intent}: {len(rows)} rows, created {len(data.get('created') or [])}, "
                  f"already {len(data.get('alreadyMine') or [])}, refused {len(data.get('takenByOther') or []) + len(data.get('notOwned') or [])}, "
                  f"{secs} s; total {dict(tally)}", flush=True)

    from concurrent.futures import ThreadPoolExecutor
    with ThreadPoolExecutor(max_workers=max(1, args.workers)) as pool:
        for n, (intent, rows) in enumerate(chunks, 1):
            pool.submit(one, n, intent, rows)
    print(f"done: {dict(tally)}")


PRIVATE_FIELDS = ("contactName", "contactEmail", "discordUsername", "userId")


def cmd_export(c, args):
    """Write the audit record of every entry into DIR/submissions of the public repository."""
    import csv
    import shutil
    root = Path(args.dir).expanduser() / "submissions"
    if args.refresh_list:
        signer = Signer(c["wallet"])
        msg = message("list")
        code, data = http_json(API + "/hackathon/signed/submissions/list", {"message": msg, "signature": signer.sign(msg)}, timeout=600)
        if code != 200:
            die(f"list answered {code}: {data}")
        STATE.mkdir(exist_ok=True)
        (STATE / "list.json").write_text(json.dumps(data))
    listing = load_json(STATE / "list.json")
    token = os.environ.get("ANJOMAN_JWT", "").strip()
    if args.refresh_list and token:
        req = urllib.request.Request(WEB_API + "/hackathon/submissions/me?light=true",
                                     headers={"Authorization": f"Bearer {token}", "User-Agent": "tgsubmit/1.0"})
        with urllib.request.urlopen(req, timeout=900) as r:
            (STATE / "me.json").write_bytes(r.read())
    account_rows = []
    if (STATE / "me.json").exists():
        seen = {e["id"] for e in listing}
        for e in load_json(STATE / "me.json"):
            if e.get("track") == "EVAL" and e["id"] not in seen:
                account_rows.append({k: v for k, v in e.items() if k not in PRIVATE_FIELDS})
    inv = load_inventory()
    row_intent = {r["row_hash"]: r["intent_id"] for r in inv["rows"]}
    clean = [{k: v for k, v in e.items() if k not in PRIVATE_FIELDS} for e in listing]
    by = defaultdict(list)
    for e in clean:
        if e["track"] == "EVAL":
            by["EVAL-batch" if ": " in (e.get("projectName") or "") and " rows" in e["projectName"] else "EVAL-row"].append(e)
        else:
            by[e["track"]].append(e)
    (root / "entries").mkdir(parents=True, exist_ok=True)
    key = lambda e: (int(e["itemId"]) if e.get("itemId") else 0, e.get("itemKey") or "")
    for name, track in (("miner.json", "MINER"), ("wasm.json", "WASM"), ("eval-batches.json", "EVAL-batch")):
        (root / "entries" / name).write_text(json.dumps(sorted(by[track], key=key), indent=1, ensure_ascii=False) + "\n")
    signed_rows = len(by["EVAL-row"])
    web_rows = account_rows  # EVAL entries of the account that the signed list does not hold were filed on the submit page path
    rows = sorted(by["EVAL-row"] + web_rows, key=lambda e: (e.get("itemLabel") or "", e.get("createdAt") or ""))
    with (root / "entries" / "eval-rows.csv").open("w", newline="") as f:
        w = csv.writer(f)
        w.writerow(["entry_id", "row_hash", "intent", "created_at", "filed_by"])
        for e in rows:
            w.writerow([e["id"], e.get("itemKey"), e.get("itemLabel") or row_intent.get(e.get("itemKey"), ""), e.get("createdAt"),
                        f"signed API, {e['signerAddress']}" if e.get("signerAddress") else "submit page endpoint, same account"])
    if rows:
        (root / "entries" / "eval-row-example.json").write_text(json.dumps(rows[0], indent=1, ensure_ascii=False) + "\n")
    counts = Counter(e["track"] for e in clean + web_rows)
    states = Counter(r["status"] for r in inv["rows"])
    batch_intents = len({e.get("itemLabel") for e in by["EVAL-batch"]})
    row_intents = len({e.get("itemLabel") for e in rows})
    summary = {"snapshot_at": now_iso(), "account_wallet": c["account"], "signer": c["wallet"], "api": API,
               "entries": dict(counts), "miner_entries": len(by["MINER"]), "wasm_entries": len(by["WASM"]),
               "eval_batch_entries": len(by["EVAL-batch"]), "eval_row_entries": len(rows),
               "eval_row_entries_signed_api": signed_rows, "eval_row_entries_submit_page": len(web_rows),
               "eval_rows_on_node": sum(states.values()), "eval_rows_by_state": dict(states)}
    (root / "summary.json").write_text(json.dumps(summary, indent=1) + "\n")
    tool = root / "tool"
    (tool / "data").mkdir(parents=True, exist_ok=True)
    for f in ("tgsubmit.py", "README.md", "config.example.json"):
        shutil.copy2(HERE / f, tool / f)
    shutil.copy2(HERE / "data" / "intents-by-mission.json", tool / "data" / "intents-by-mission.json")
    stale = tool / "data" / "hackathon-submission-api.md"
    if stale.exists():
        stale.unlink()
    when = summary["snapshot_at"][:16].replace("T", " ")
    readme = f"""# Hackathon submissions

This folder records every entry filed for Telegraph Season II Part 2 on Anjoman, under the Anjoman account of the registration wallet `{c['wallet']}`. Miner, adapter and per-Intent entries went through the signed submission API at {API}, each request signed with `personal_sign` by that wallet. Evaluation rows went in one entry per row: {signed_rows:,} through the signed API and {len(web_rows):,} through the submit page's own endpoint (`/api/hackathon/eval-submissions`, 200 rows per request) while signed in to the same account. The records below are the server's own copies, read back on {when} UTC with the signed `list` action and the account's `/api/hackathon/submissions/me` list. Contact fields and the internal user id are left out.

| Track | Entries | Record |
|---|---|---|
| Miners / Providers (MINER) | {len(by['MINER'])} | [entries/miner.json](entries/miner.json) |
| Evaluator Adapters (WASM) | {len(by['WASM'])} | [entries/wasm.json](entries/wasm.json) |
| Evaluation Pool Material, one entry per Intent (EVAL) | {len(by['EVAL-batch'])} for {batch_intents} Intents | [entries/eval-batches.json](entries/eval-batches.json) |
| Evaluation Pool Material, one entry per row (EVAL) | {len(rows)} rows across {row_intents} Intents | [entries/eval-rows.csv](entries/eval-rows.csv) |

Eight of the miner entries (registrations 6643, 6969, 6731, 6733, 6970, 6829, 6851 and 7048) are services rebuilt on 31 December 2026 and pointed at their new descriptors with `updateMiner`. Their code, descriptors and update transactions are in https://github.com/zkprobe/sextant-miners.

The node holds {sum(states.values()):,} evaluation rows for the wallet ({', '.join(f'{v:,} {k}' for k, v in states.most_common())}). [summary.json](summary.json) has the counts of this snapshot.

## What each record holds

Every record has the entry id the server returned, the track, the item, the time the server saved it, the signing wallet and the full answers as saved: project name, repository and access links, how to run it, evidence, public summary, missions and the `details` answers (`pairs` for a miner, `intent`, `version` and `baseline` for an adapter, `inventory` for evaluation material and `mcp` for every entry). The row file lists the entry id, row hash, Intent, time and filing path of each row entry. [entries/eval-row-example.json](entries/eval-row-example.json) shows one row entry in full.

## How to check an entry against the node

- Miner: `curl -s {NODE}/api/miners/<itemId>` shows the registration, its owner and its descriptor hash.
- Adapter: `curl -s {NODE}/api/wasm/<itemId>` shows the author, the package hash and the node's decision.
- Evaluation row: `curl -s '{NODE}/api/evalpool/submissions/mine?submitter={c['wallet']}&intent_id=<Intent>&limit=5000'` lists every row hash of the wallet with its state.

## How the entries were sent

[tool/tgsubmit.py](tool/tgsubmit.py) builds each entry from the node and from this repository, signs it and sends it. It follows the official guide, Submit Hackathon Entries by API: https://anjoman.ai/docs/using/hackathon-submission-api. The signed message has the form below. The API refuses a message older than 10 minutes.

```
Telegraph Hackathon S2P2
Action: submit
Track: MINER | WASM | EVAL
Item: <registration id or 0x row hash>
Account: <Anjoman account wallet>
Issued: <UTC time>
```

The signing key never leaves the owner's machine. No signed message or signature is stored here.
"""
    (root / "README.md").write_text(readme)
    print(f"wrote {root}: {dict(counts)} (eval batches {len(by['EVAL-batch'])}, eval rows {len(rows)})")


def cmd_status(c, _args):
    done = sent_log()
    t = defaultdict(Counter)
    for (track, _), e in done.items():
        t[track][e["outcome"]] += 1
    for track in TRACKS:
        print(f"{track}: {dict(t[track]) or 'nothing sent'}")
    errs = Counter(e.get("error") for e in done.values() if e["outcome"] not in ("submitted", "already", "withdrawn"))
    for err, n in errs.most_common(8):
        print(f"  {n} x {err}")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("inventory")
    sub.add_parser("plan")
    p = sub.add_parser("preview")
    p.add_argument("track", choices=TRACKS)
    p.add_argument("item", nargs="?")
    sub.add_parser("list")
    p = sub.add_parser("submit")
    p.add_argument("track", choices=TRACKS)
    p.add_argument("--limit", type=int)
    p.add_argument("--dry-run", action="store_true")
    p.add_argument("--retry-refused", action="store_true")
    p.add_argument("--workers", type=int, default=4, help="requests in flight at once")
    p.add_argument("--rate", type=float, default=28, help="requests started per minute (the API allows 30)")
    p.add_argument("--eval-mode", choices=("batch", "row"), help="EVAL only: one entry per Intent or one per row")
    p.add_argument("--statuses", help="EVAL only: row states to send, in order, for example eligible,admitted,quarantine")
    p = sub.add_parser("edit")
    p.add_argument("track", choices=TRACKS)
    p.add_argument("items", nargs="*")
    p = sub.add_parser("withdraw")
    p.add_argument("track", choices=TRACKS)
    p.add_argument("item")
    sub.add_parser("status")
    p = sub.add_parser("bulk-eval")
    p.add_argument("--statuses", default="eligible,admitted,quarantine")
    p.add_argument("--limit", type=int, help="number of requests")
    p.add_argument("--workers", type=int, default=3)
    p.add_argument("--dry-run", action="store_true")
    p = sub.add_parser("export")
    p.add_argument("dir", help="the public repository, for example ~/Downloads/telegraph-s2-part2")
    p.add_argument("--refresh-list", action="store_true", help="read the server's records again (signed)")
    args = ap.parse_args()
    c = config()
    {"inventory": cmd_inventory, "plan": cmd_plan, "preview": cmd_preview, "list": cmd_list, "submit": cmd_submit,
     "edit": cmd_edit, "withdraw": cmd_withdraw, "status": cmd_status, "export": cmd_export, "bulk-eval": cmd_bulk_eval}[args.cmd](c, args)


if __name__ == "__main__":
    main()
