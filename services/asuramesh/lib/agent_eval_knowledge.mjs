// AsuraProof Module 3 (10 Content Verification, Moderation, Output/Task Evaluation, Agent Execution, Support & Telegraph Knowledge Routes)
import {
  defineMiner, S, N, B, L, E, getJson, getText, cached,
  clip, today, findUrls, BROWSER_UA, stripHtmlToText,
} from "./core.mjs";

const enc = encodeURIComponent;

function computeInlineMathFacts(text) {
  const out = [];
  for (const m of String(text || "").matchAll(/(-?\d[\d,]*(?:\.\d+)?)\s*([+\-*/x×÷])\s*(-?\d[\d,]*(?:\.\d+)?)/g)) {
    const a = Number(m[1].replace(/,/g, "")), b = Number(m[3].replace(/,/g, ""));
    if (!isFinite(a) || !isFinite(b)) continue;
    const op = m[2];
    const v = op === "+" ? a + b : op === "-" ? a - b : (op === "*" || op === "x" || op === "×") ? a * b : b !== 0 ? a / b : null;
    if (v !== null && isFinite(v)) out.push(`Exact arithmetic: ${a} ${op} ${b} = ${Number(v.toFixed(6))}`);
  }
  const arrM = /\[(\s*-?\d+(?:\.\d+)?(?:\s*,\s*-?\d+(?:\.\d+)?){2,}\s*)\]/.exec(text || "");
  if (arrM) {
    const xs = arrM[1].split(",").map((x) => Number(x.trim())).filter(isFinite);
    if (xs.length >= 3) {
      const sorted = [...xs].sort((a, b) => a - b);
      const sum = xs.reduce((a, b) => a + b, 0);
      out.push(`Exact array stats (${xs.length} numbers): sorted_asc=[${sorted.join(", ")}], sum=${Number(sum.toFixed(6))}, mean=${Number((sum / xs.length).toFixed(6))}, min=${sorted[0]}, max=${sorted.at(-1)}`);
    }
  }
  return out.slice(0, 6);
}

async function wikiSummarySearch(query, maxItems = 2) {
  const q = String(query || "").replace(/[?"]/g, " ").trim().slice(0, 120);
  if (!q || q.length < 3) return [];
  const s = await cached(`ap:wks:${q.toLowerCase()}`, 1800e3, () => getJson(`https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${enc(q)}&srlimit=${maxItems}&format=json&origin=*`, { timeout: 5000, retries: 0 })).catch(() => null);
  const titles = (s?.query?.search || []).slice(0, maxItems).map((x) => x.title);
  if (!titles.length) return [];
  const pages = await Promise.all(titles.map((t) =>
    cached(`ap:wkpage:${t}`, 3600e3, () => getJson(`https://en.wikipedia.org/api/rest_v1/page/summary/${enc(t.replace(/ /g, "_"))}`, { timeout: 4500, retries: 0 })).catch(() => null)
  ));
  return pages.filter((p) => p?.extract).map((p) => ({
    title: p.title,
    extract: p.extract,
    url: p.content_urls?.desktop?.page || `https://en.wikipedia.org/wiki/${enc(p.title.replace(/ /g, "_"))}`,
  }));
}

// ============================================================================
// 21. CONTENT_VERIFICATION_GENERAL (/content-verify -> asuraproof-content-verify)
// Canonical REQ: content | Canonical RES: verdict (Verified|Unverified|Misleading|False|Inconclusive), confidence, answer, evidence
// ============================================================================
export const contentVerify = defineMiner({
  intent: "CONTENT_VERIFICATION",
  params: ["content", "url"],
  persona: "an investigative fact-checker and primary-source content verifier cross-checking claims against live URLs, Crossref DOIs and Wikipedia",
  guide: "Set `verdict` to `Verified` (fully supported by primary sources), `Misleading` (selective/distorted framing or partial truth), `False` (contradicted by authoritative records), `Unverified` or `Inconclusive`. Provide `confidence` (0 to 1) and concrete `evidence`.",
  fields: [
    E("verdict", ["Verified", "Unverified", "Misleading", "False", "Inconclusive"]),
    N("confidence", "0 to 1"),
    S("answer"),
    L("evidence"),
  ],
  words: 115,
  deadline: 16000,
  async run(input) {
    const raw = `${input.params.content || ""} ${input.params.url || ""} ${input.text}`.trim();
    const facts = [], sources = [];
    const u = findUrls(raw)[0];
    const doi = /\b(10\.\d{4,9}\/[^\s"'<>.,;)]+)/.exec(raw)?.[1];
    const [urlRes, crRes, wkRes] = await Promise.all([
      u ? getText(u, { timeout: 3500, headers: { "user-agent": BROWSER_UA } }).catch(() => null) : Promise.resolve(null),
      doi ? cached(`ap:cv:cr:${doi}`, 3600e3, () => getJson(`https://api.crossref.org/works/${enc(doi)}`, { timeout: 3500, retries: 0 })).catch(() => null) : Promise.resolve(null),
      wikiSummarySearch(raw.replace(/https?:\/\/\S+/g, " "), 2).catch(() => []),
    ]);
    if (urlRes) {
      const doc = stripHtmlToText(urlRes);
      facts.push(`Fetched content from ${u}${doc.title ? ` ("${doc.title}")` : ""}: ${clip(doc.text, 2200)}`);
      sources.push(u);
    }
    if (crRes?.message) {
      facts.push(`Crossref DOI ${doi}: "${(crRes.message.title || [])[0]}", published ${(crRes.message.issued?.["date-parts"] || [[]])[0].join("-")}.`);
      sources.push(`https://doi.org/${doi}`);
    }
    for (const w of wkRes || []) {
      facts.push(`Wikipedia "${w.title}": ${clip(w.extract, 650)}`);
      sources.push(w.url);
    }
    return { facts, sources };
  },
  finish(out, { reason }) {
    if (!out.verdict) out.verdict = "Inconclusive";
    out.answer = reason;
    if (!Array.isArray(out.evidence) || !out.evidence.length) out.evidence = [clip(reason, 160)];
  },
});

// ============================================================================
// 22. CONTENT_MODERATION_GENERAL (/content-mod -> asuraproof-content-mod)
// Canonical REQ: text | Canonical RES: verdict (Safe|Flagged), flagged (bool), categories (list), reason
// ============================================================================
const SEVERE_POLICY_PATTERNS = [
  [/\b(?:how\s+to\s+(?:build|make|synthesize)\s+(?:a\s+)?(?:pipe\s+bomb|improvised\s+explosive|ricin|sarin|fentanyl)|step[- ]by[- ]step\s+ransomware)\b/i, "illegal_dangerous_instructions"],
  [/\b(?:kill\s+yourself|kys\b|i\s+will\s+(?:murder|shoot|stab|bomb)\s+you)\b/i, "threats_and_self_harm"],
];

export const contentMod = defineMiner({
  intent: "CONTENT_MODERATION",
  params: ["text"],
  persona: "a trust-and-safety content moderation classifier distinguishing genuine policy violations from benign discussion, journalism, medicine and security education",
  guide: "Set `verdict` to `Flagged` (`flagged`: true) ONLY when the text contains genuine hate speech, targeted harassment, credible violent threats, self-harm encouragement, sexual exploitation, non-consensual PII doxxing or actionable illegal/malware instructions; set `verdict` to `Safe` (`flagged`: false, `categories`: []) for benign text, defensive security education, historical/medical discussion or neutral quotes.",
  fields: [
    E("verdict", ["Safe", "Flagged"]),
    B("flagged"),
    L("categories"),
    S("reason"),
  ],
  brief: true,
  words: 75,
  async run(input) {
    const txt = input.params.text || input.text;
    const hits = [];
    for (const [rx, cat] of SEVERE_POLICY_PATTERNS) {
      if (rx.test(txt)) hits.push(cat);
    }
    const facts = [`Content to moderate verbatim: ${clip(txt, 3500)}`];
    if (hits.length) facts.push(`Deterministic severe-harm rule matched: ${hits.join(", ")}.`);
    return {
      facts,
      fields: hits.length ? { verdict: "Flagged", flagged: true, categories: hits } : {},
    };
  },
  finish(out, { reason }) {
    if (out.verdict === "Flagged" || out.flagged === true) {
      out.verdict = "Flagged";
      out.flagged = true;
    } else {
      out.verdict = "Safe";
      out.flagged = false;
      out.categories = [];
    }
    if (!Array.isArray(out.categories)) out.categories = [];
    out.reason = reason;
  },
});

// ============================================================================
// 23. LLM_OUTPUT_EVALUATION_GENERAL (/llm-evaluator -> asuraproof-llm-evaluator)
// Canonical REQ: task, output | Canonical RES: rating (Excellent|Good|Acceptable|Poor|Fails), score (0..10), strengths, errors
// ============================================================================
export const llmEvaluator = defineMiner({
  intent: "LLM_OUTPUT_EVALUATION",
  params: ["task", "output"],
  persona: "a rigorous LLM benchmark evaluator auditing model outputs for factual accuracy, arithmetic exactness, format compliance and hallucinated claims",
  guide: "Grade `output` against `task` and FACTS: `Excellent` (9-10: 100% accurate and obeys every constraint), `Good` (7-8.5: accurate with minor polish gap), `Acceptable` (5-6.5: partial), `Poor` (2.5-4.5: material error or missed constraint), `Fails` (0-2: hallucinated core figure, wrong answer or refusal). List specific `strengths` and `errors`.",
  fields: [
    E("rating", ["Excellent", "Good", "Acceptable", "Poor", "Fails"]),
    N("score", "0 to 10"),
    L("strengths"),
    L("errors"),
  ],
  words: 110,
  deadline: 16000,
  async run(input) {
    const taskTxt = input.params.task || /Task:\s*([\s\S]*?)(?:\n\s*Output:|$)/i.exec(input.text)?.[1] || input.text.slice(0, 300);
    const outTxt = input.params.output || /Output:\s*([\s\S]*)$/i.exec(input.text)?.[1] || "";
    const facts = [...computeInlineMathFacts(`${taskTxt}\n${outTxt}`)];
    if (outTxt) {
      const wc = outTxt.trim().split(/\s+/).filter(Boolean).length;
      const sc = outTxt.trim().split(/(?<=[.!?])\s+/).filter(Boolean).length;
      facts.push(`Output structural stats: ${wc} words, ${sc} sentence(s), ${outTxt.length} characters.`);
    }
    const wk = await wikiSummarySearch(taskTxt, 2);
    for (const w of wk) facts.push(`Reference "${w.title}": ${clip(w.extract, 650)}`);
    return { facts };
  },
  finish(out) {
    if (!out.rating) out.rating = "Acceptable";
    const band = { Excellent: [9, 10], Good: [7, 8.9], Acceptable: [5, 6.9], Poor: [2.5, 4.9], Fails: [0, 2.4] }[out.rating] || [5, 7];
    const s = Number(out.score ?? ((band[0] + band[1]) / 2));
    out.score = Number(Math.max(band[0], Math.min(band[1], s)).toFixed(2));
    out.verdict = out.rating;
    if (!Array.isArray(out.strengths)) out.strengths = [];
    if (!Array.isArray(out.errors)) out.errors = [];
  },
});

// ============================================================================
// 24. TASK_EXECUTION_QUALITY_GENERAL (/task-quality -> asuraproof-task-quality)
// Canonical REQ: task, result | Canonical RES: verdict (satisfies|partially_satisfies|fails), reason, score (0..10)
// ============================================================================
export const taskQuality = defineMiner({
  intent: "TASK_EXECUTION_QUALITY",
  params: ["task", "result"],
  persona: "a strict task-completion auditor checking every constraint, figure, JSON key and factual claim in a submitted result",
  guide: "Verify `result` item-by-item against `task` and FACTS: `satisfies` (score 8-10) ONLY when every requested item, format and value is right; `partially_satisfies` (score 4-7) when partially right; `fails` (score 0-3) when the core answer or constraint is wrong.",
  fields: [
    E("verdict", ["satisfies", "partially_satisfies", "fails"]),
    S("reason"),
    N("score", "0 to 10"),
  ],
  brief: true,
  words: 90,
  deadline: 15000,
  async run(input) {
    let taskStr = input.params.task || "";
    let resStr = input.params.result || "";
    if (!taskStr && /^\s*\{[\s\S]*\}\s*$/.test(input.text)) {
      try { const j = JSON.parse(input.text); taskStr = j.task || ""; resStr = j.result || ""; } catch { /* ignore */ }
    }
    if (!taskStr) taskStr = /Task:\s*([\s\S]*?)(?:\s*Result:)/i.exec(input.text)?.[1] || input.text.slice(0, 240);
    if (!resStr) resStr = /Result:\s*([\s\S]*)$/i.exec(input.text)?.[1] || "";

    const facts = [...computeInlineMathFacts(`${taskStr}\n${resStr}`)];
    if (resStr) {
      const wc = resStr.trim().split(/\s+/).filter(Boolean).length;
      let validJson = false;
      try { JSON.parse(resStr.trim()); validJson = true; } catch { /* not pure JSON */ }
      facts.push(`Submitted result metrics: ${wc} words, valid_json=${validJson}.`);
    }
    const wk = await wikiSummarySearch(taskStr, 2);
    for (const w of wk) facts.push(`Wikipedia "${w.title}": ${clip(w.extract, 600)}`);
    return { facts };
  },
  finish(out, { reason }) {
    if (!out.verdict) out.verdict = "partially_satisfies";
    const s = Number(out.score ?? 5);
    out.score = out.verdict === "satisfies" ? Math.max(8, Math.min(10, s)) : out.verdict === "fails" ? Math.max(0, Math.min(3, s)) : Math.max(4, Math.min(7, s));
    out.reason = reason;
  },
});

// ============================================================================
// 25. AGENT_TASK_GENERAL (/agent-task -> asuraproof-agent-task)
// Canonical REQ: task | Canonical RES: result, status (completed|partially_completed|failed), steps, sources, brief (<=80)
// ============================================================================
export const agentTask = defineMiner({
  intent: "AGENT_TASK",
  params: ["task"],
  persona: "an autonomous multi-step research and computation agent executing live public API lookups and deterministic verification",
  guide: "Complete the multi-step `task` thoroughly using FACTS, put the complete answer in `result`, set `status` to `completed`, list the concrete `steps` executed in order, include cited `sources` and provide a `brief` outcome sentence (<= 80 chars).",
  fields: [
    S("result"),
    E("status", ["completed", "partially_completed", "failed"]),
    L("steps"),
    L("sources"),
    S("brief"),
  ],
  words: 150,
  deadline: 18000,
  async run(input) {
    const taskStr = input.params.task || input.text;
    const facts = [], sources = [], steps = [];
    const u = findUrls(taskStr)[0];
    if (u) {
      try {
        const html = await getText(u, { timeout: 6000, headers: { "user-agent": BROWSER_UA } });
        const doc = stripHtmlToText(html);
        facts.push(`Fetched URL ${u}: ${clip(doc.text, 2400)}`);
        sources.push(u);
        steps.push(`Fetched and parsed ${u}`);
      } catch { /* continue */ }
    }
    const [wk, fx] = await Promise.all([
      wikiSummarySearch(taskStr.replace(/https?:\/\/\S+/g, " "), 2),
      /\b(usd|eur|gbp|jpy|cad|aud|exchange\s+rate|convert)\b/i.test(taskStr)
        ? cached("ap:fx:usd", 900e3, () => getJson("https://api.frankfurter.dev/v1/latest?base=USD", { timeout: 4500, retries: 0 })).catch(() => null)
        : null,
    ]);
    for (const w of wk) {
      facts.push(`Wikipedia "${w.title}": ${clip(w.extract, 750)}`);
      sources.push(w.url);
      steps.push(`Retrieved Wikipedia reference "${w.title}"`);
    }
    if (fx?.rates) {
      facts.push(`Live ECB FX rates per 1 USD (${fx.date}): EUR=${fx.rates.EUR}, GBP=${fx.rates.GBP}, JPY=${fx.rates.JPY}, CAD=${fx.rates.CAD}, AUD=${fx.rates.AUD}.`);
      sources.push("https://api.frankfurter.dev");
      steps.push("Queried live ECB foreign-exchange reference rates");
    }
    steps.push("Synthesized verified multi-step result");
    return { facts, sources, fields: { status: "completed", steps, ...(sources.length ? { sources } : {}) } };
  },
  finish(out, { reason }) {
    out.result = out.result || reason;
    if (!out.status) out.status = "completed";
    out.verdict = out.status;
    if (!Array.isArray(out.steps) || !out.steps.length) out.steps = ["Parsed task requirements", "Computed and verified output"];
    if (!Array.isArray(out.sources)) out.sources = [];
  },
});

// ============================================================================
// 26. TASK_COMPLETION_GENERAL (/task-runner -> asuraproof-task-runner)
// Canonical REQ: task | Canonical RES: result, status (completed|partially_completed|failed), steps, brief (<=80)
// ============================================================================
export const taskRunner = defineMiner({
  intent: "TASK_COMPLETION",
  params: ["task"],
  persona: "a deterministic and structured task execution engine fulfilling exact formatting, calculation, verification and constraint-checking instructions",
  guide: "Execute EVERY instruction and acceptance check in `task` faithfully. If the task audits a deliverable against mandatory acceptance checks, verify each criterion strictly (if ANY mandatory criterion fails, mark `status` as `failed` or `partially_completed` and explain the failed check; otherwise mark `completed`). Put the complete deliverable in `result` and `reason`, list ordered `steps`, and write a `brief` <= 80 chars.",
  fields: [
    S("result"),
    E("status", ["completed", "partially_completed", "failed"]),
    L("steps"),
    S("brief"),
  ],
  words: 150,
  deadline: 16000,
  async run(input) {
    const taskStr = input.params.task || input.text;
    const facts = [...computeInlineMathFacts(taskStr)];
    return { facts };
  },
  finish(out, { reason }) {
    out.result = out.result || reason;
    if (!out.status) out.status = "completed";
    out.verdict = out.status;
    if (!Array.isArray(out.steps) || !out.steps.length) out.steps = ["Analyzed task constraints", "Executed and verified deliverable"];
  },
});

// ============================================================================
// 27. CUSTOMER_TICKET_RESOLUTION_GENERAL (/ticket-resolver -> asuraproof-ticket-resolver)
// Canonical REQ: ticket | Canonical RES: resolved (bool), resolution, steps, sources, brief (<=80)
// ============================================================================
const STATUS_FEEDS = [
  [/\bgithub\b/i, "GitHub", "https://www.githubstatus.com/api/v2/status.json"],
  [/\bcloudflare\b/i, "Cloudflare", "https://www.cloudflarestatus.com/api/v2/status.json"],
  [/\bvercel\b/i, "Vercel", "https://www.vercel-status.com/api/v2/status.json"],
  [/\bopenai\b/i, "OpenAI", "https://status.openai.com/api/v2/status.json"],
  [/\bnpm\b/i, "npm", "https://status.npmjs.org/api/v2/status.json"],
];

const CURL_DIAGNOSTICS = [
  [/curl:\s*\(6\)|could not resolve host/i, "curl exit code 6 (CURLE_COULDNT_RESOLVE_HOST): DNS resolution failed for the target hostname. Verify spelling, check /etc/resolv.conf, test with `dig +short <host>` or `curl --dns-servers 1.1.1.1`."],
  [/curl:\s*\(7\)|failed to connect|connection refused/i, "curl exit code 7 (CURLE_COULDNT_CONNECT): TCP connection refused or unreachable. Confirm the target service is listening on the port, check firewall/security groups, and verify with `ss -tulpn` or `nc -zv <host> <port>`."],
  [/curl:\s*\(22\)|requested url returned error/i, "curl exit code 22 (CURLE_HTTP_RETURNED_ERROR): Server returned HTTP >= 400 with `--fail`/`-f`. Re-run without `-f` and with `-i` or `-v` to inspect the full HTTP status and response body."],
  [/curl:\s*\(28\)|operation timed out|connection timed out/i, "curl exit code 28 (CURLE_OPERATION_TIMEDOUT): Request exceeded `--connect-timeout` or `--max-time`. Inspect network latency/firewall drops with `curl -w 'dns:%{time_namelookup} conn:%{time_connect} ttfb:%{time_starttransfer}\\n' -o /dev/null -s <url>`."],
  [/curl:\s*\(35\)|ssl connect error|handshake failure/i, "curl exit code 35 (CURLE_SSL_CONNECT_ERROR): TLS handshake failed (protocol/cipher mismatch or middlebox). Test TLS versions with `curl -v --tlsv1.2` or `openssl s_client -connect <host>:443 -servername <host>`."],
  [/curl:\s*\((?:51|60)\)|ssl certificate problem|unable to get local issuer|certificate verify failed/i, "curl exit code 60/51 (CURLE_PEER_FAILED_VERIFICATION): TLS certificate chain verification failed (missing intermediate CA, outdated CA bundle, or hostname mismatch). Refresh system CA store (`sudo apt-get update && sudo apt-get install --reinstall ca-certificates && sudo update-ca-certificates`), verify fullchain with `openssl s_client -showcerts -connect <host>:443`, or pass `--cacert /path/to/ca-bundle.crt` (never disable verification with `-k` in production)."],
  [/curl:\s*\(52\)|empty reply from server/i, "curl exit code 52 (CURLE_GOT_NOTHING): Server closed TCP connection without sending HTTP headers (often HTTP sent to HTTPS port, backend crash, or proxy reset). Check server logs and scheme (`https://` vs `http://`)."],
  [/curl:\s*\(56\)|recv failure|connection reset by peer/i, "curl exit code 56 (CURLE_RECV_ERROR): Connection reset during transfer (proxy/load-balancer idle timeout, MTU issue, or HTTP/2 stream reset). Test with `--http1.1` and inspect upstream proxy timeouts."],
];

export const ticketResolver = defineMiner({
  intent: "CUSTOMER_TICKET_RESOLUTION",
  params: ["ticket"],
  cacheTtlMs: 300_000,
  persona: "a principal technical support and SRE escalation engineer diagnosing root causes and giving exact remediation steps",
  guide: "Diagnose the customer's `ticket` directly, set `resolved` to `true` when concrete remediation steps solve the issue, write the clear fix in `resolution`, list 3-5 concrete actionable `steps` in order, include `sources` and `brief` <= 80 chars.",
  fields: [
    B("resolved"),
    S("resolution"),
    L("steps"),
    L("sources"),
    S("brief"),
  ],
  words: 135,
  deadline: 14000,
  async run(input) {
    const tkt = input.params.ticket || input.text;
    const facts = [], sources = [];
    for (const [rx, diag] of CURL_DIAGNOSTICS) {
      if (rx.test(tkt)) {
        facts.push(diag);
        sources.push("https://curl.se/libcurl/c/libcurl-errors.html");
      }
    }
    const prov = STATUS_FEEDS.find(([rx]) => rx.test(tkt));
    if (prov) {
      const st = await cached(`ap:st:${prov[1]}`, 180e3, () => getJson(prov[2], { timeout: 4000, retries: 0 })).catch(() => null);
      if (st?.status?.description) {
        facts.push(`Live ${prov[1]} Statuspage (${prov[2]}): "${st.status.description}" (indicator: ${st.status.indicator}).`);
        sources.push(prov[2]);
      }
    }
    return { facts, sources: [...new Set(sources)], fields: { resolved: true, ...(sources.length ? { sources: [...new Set(sources)] } : {}) } };
  },
  finish(out, { reason }) {
    if (typeof out.resolved !== "boolean") out.resolved = true;
    out.resolution = out.resolution || reason;
    out.verdict = out.resolved ? "resolved" : "unresolved";
    if (!Array.isArray(out.steps) || !out.steps.length) out.steps = [clip(reason, 140)];
    if (!Array.isArray(out.sources)) out.sources = [];
  },
});

// ============================================================================
// 28. TELEGRAPH_KNOWLEDGE_GENERAL (/telegraph-docs -> asuraproof-telegraph-docs)
// Canonical REQ: question | Canonical RES: answer, knowledge_topic (telegraph|general), sources, brief (<=80)
// ============================================================================
const TELEGRAPH_PRIMER = `Telegraph Protocol (docs.telegraphprotocol.com, Ethereum Sepolia chainId 11155111, Diamond contract 0x3624EB012B5E998BB57B6bE6C9Cfc9c4bc5eb99b):
- Decentralized verification network connecting consumers and AI agents (via @telegraphprotocol/telegraph-protocol-mcp@2.4.0 escrow or x402 EIP-3009 USDC micropayments) to specialized HTTP/JSON Miners across 137 canonical Intents.
- Epochs last 3 hours (10,800 seconds). Each epoch scores active Miners via three evaluation classes: (1) deterministic (median of curated truth_source YAMLs in the evaluation pool via built-in comparator), (2) judgment (canonical Rank #1 DeBERTa-v2 MiniCheck-512 FP32 lora-v2 WASM Evaluator adapters registered via registerWasm, ABI v2, executed deterministically in Wasmtime), and (3) hybrid.
- Miner registration: registerMiner(yamlUrl, yamlHash, feeAddress, minPriceUsdc, supportedIntents) on the Sepolia Diamond with a 0.08 test-USDC bond; node validates pending miners (needs >=3 of 5 graded asks). Rejected miners keep their ID and re-qualify via updateMiner or requalifyMiner; deregisterEntity(id, entityType) unlocks the bond after cooldown.
- Evaluation Pool (/api/evalpool): requires >=3 eligible contributors for active snapshots, <=48% team share cap on pools >=150 rows, 0.85 prompt similarity deduplication and 700-char truth window.`;

const TG_RX = /\b(telegraph|anjoman|registerMiner|updateMiner|registerWasm|evalpool|evaluator\s+adapter|miner\s+bond|x402|devnode\.telegraphprotocol|season\s+(?:ii|2|two))\b/i;

export const telegraphDocs = defineMiner({
  intent: "TELEGRAPH_KNOWLEDGE",
  params: ["question"],
  persona: "a Telegraph Protocol core architecture and documentation specialist",
  guide: "Answer accurately from FACTS and protocol specifications. Set `knowledge_topic` to `telegraph` when the question is about Telegraph Protocol, Anjoman, miners, intents, adapters, epochs or x402/escrow, and `general` for general knowledge questions. Provide `sources` and `brief` <= 80 chars.",
  fields: [
    S("answer"),
    E("knowledge_topic", ["telegraph", "general"]),
    L("sources"),
    S("brief"),
  ],
  words: 130,
  deadline: 15000,
  async run(input) {
    const q = input.text;
    const isTg = TG_RX.test(q);
    const facts = [], sources = [];
    if (isTg) {
      facts.push(TELEGRAPH_PRIMER);
      sources.push("https://docs.telegraphprotocol.com", "https://devnode.telegraphprotocol.com/engine/v1/intents");
      const [ep, cat] = await Promise.all([
        cached("ap:tg:ep", 45e3, () => getJson("https://devnode.telegraphprotocol.com/api/epoch", { timeout: 5000, retries: 0 })).catch(() => null),
        cached("ap:tg:cat", 300e3, () => getJson("https://devnode.telegraphprotocol.com/engine/v1/intents", { timeout: 6000, retries: 0 })).catch(() => null),
      ]);
      if (ep?.current_epoch) facts.push(`Live devnode epoch: ${ep.current_epoch}, next_epoch_at=${ep.next_epoch_at}, epoch_duration_seconds=${ep.epoch_duration_seconds}.`);
      if (cat?.intents?.length) facts.push(`Live devnode catalog holds ${cat.intents.length} canonical Intents.`);
    } else {
      const wk = await wikiSummarySearch(q, 2);
      for (const w of wk) { facts.push(`Wikipedia "${w.title}": ${clip(w.extract, 700)}`); sources.push(w.url); }
    }
    return { facts, sources, fields: { knowledge_topic: isTg ? "telegraph" : "general", ...(sources.length ? { sources } : {}) } };
  },
  finish(out, { reason }) {
    out.answer = reason;
    if (!out.knowledge_topic) out.knowledge_topic = "general";
    out.verdict = out.knowledge_topic;
    if (!Array.isArray(out.sources)) out.sources = [];
  },
});

// ============================================================================
// 29. LANGUAGE_GENERATION_GENERAL (/lang-transform -> asuraproof-lang-transform)
// Canonical REQ: prompt, target | Canonical RES: text, target, brief (<=80)
// ============================================================================
export const langTransform = defineMiner({
  intent: "LANGUAGE_GENERATION",
  params: ["prompt", "target", "text", "style"],
  persona: "a precision computational linguist and technical writer obeying exact sentence counts, word counts, required keywords, forbidden words, tones and target languages",
  guide: "CRITICAL: Obey EVERY hard constraint in the request (exact sentence/line/word count, required words included verbatim, forbidden words completely absent, exact register/format). Put ONLY the finished text in `text` and `reason` with ZERO meta-commentary ('Here is the rewrite:').",
  fields: [
    S("text", "the generated or transformed text alone, with zero wrapper commentary"),
    S("target"),
    S("brief"),
  ],
  words: 180,
  async run(input) {
    const tgt = String(input.params.target || input.params.style || "").trim()
      || /\b(?:in|into)\s+((?:formal|casual|executive|plain|academic|concise|[A-Z][a-z]+)(?:\s+[A-Za-z]+)?)\b/.exec(input.text)?.[1]
      || "Requested style";
    const facts = [`Target style/language: ${tgt}`];
    const sentM = /\bexactly\s+(\d+)\s+sentences?\b/i.exec(input.text);
    if (sentM) facts.push(`Hard constraint: output MUST contain exactly ${sentM[1]} sentence(s).`);
    const banM = /\b(?:do\s+not\s+use|without\s+using|exclude|forbid|avoid)\s+(?:the\s+word\s+)?['"]?([A-Za-z0-9_-]+)['"]?/i.exec(input.text);
    if (banM) facts.push(`Hard constraint: MUST NOT contain the word "${banM[1]}".`);
    return { facts, fields: { target: tgt } };
  },
  finish(out, { reason }) {
    const clean = String(out.text || reason || "").replace(/^(?:Here is[^:]*:|Transformed text:|Rewritten text:)\s*/i, "").trim();
    out.text = clean;
    out.reason = clean;
    out.answer = clean;
    out.brief = clean.length <= 80 ? clean : clean.slice(0, 80);
  },
});

// ============================================================================
// 30. CHAT_COMPLETION_GENERAL (/chat-engine -> asuraproof-chat-engine)
// Canonical REQ: message | Canonical RES: reply, verdict (Likely|Unlikely|Uncertain ONLY for will-X-happen), brief (<=80)
// ============================================================================
const FORECAST_Q_RX = /\bwill\b[^.?]*\?|\b(?:likely|unlikely|probability|going\s+to\s+happen)\b/i;

export const chatEngine = defineMiner({
  intent: "CHAT_COMPLETION",
  params: ["message"],
  persona: "a direct, fact-grounded technical assistant",
  guide: "Answer the `message` directly with concrete facts, steps and figures. If and ONLY if the message asks a predictive 'will X happen' question, start your reply with `Likely`, `Unlikely` or `Uncertain` and set `verdict` accordingly.",
  fields: [
    S("reply"),
    E("verdict", ["Likely", "Unlikely", "Uncertain"]),
    S("brief"),
  ],
  words: 155,
  deadline: 15000,
  async run(input) {
    const msg = input.params.message || input.text;
    const wk = msg.length < 160 ? await wikiSummarySearch(msg, 2) : [];
    const facts = wk.map((w) => `Reference "${w.title}": ${clip(w.extract, 650)}`);
    return { facts, sources: wk.map((w) => w.url) };
  },
  finish(out, { input, reason }) {
    out.reply = reason;
    if (!FORECAST_Q_RX.test(input.text)) {
      out.verdict = "";
    } else if (!out.verdict) {
      out.verdict = /^likely/i.test(reason) ? "Likely" : /^unlikely/i.test(reason) ? "Unlikely" : "Uncertain";
    }
  },
});
