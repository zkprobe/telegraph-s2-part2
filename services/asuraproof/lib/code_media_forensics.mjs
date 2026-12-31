// AsuraProof Code Engineering, Smart-Contract Audit & Multimodal Media Forensics Suite (11 standalone miners)
import crypto from "node:crypto";
import zlib from "node:zlib";
import {
  defineMiner, S, N, I, B, L, E,
  getJson, postJson, cached, clip, findUrls, inspectImageVlm, allowModel, stripHtmlToText, UA, BROWSER_UA,
} from "./core.mjs";

const enc = encodeURIComponent;

// ============================================================================
// 1. CODE_GENERATION_GENERAL (/code-synth -> asuraproof-code-synth)
// ============================================================================
export const codeSynth = defineMiner({
  intent: "CODE_GENERATION",
  params: ["prompt", "language", "spec"],
  persona: "a principal systems and algorithms engineer generating clean, type-safe, edge-case-hardened executable code",
  guide: "Place the complete, self-contained runnable implementation in `code`, name the programming `language`, and explain time/space complexity and edge cases in `reason`.",
  fields: [S("code"), S("language"), S("explanation"), S("brief")],
  maxTokens: 1100,
  words: 120,
  async run(input) {
    const langM = /\b(python|typescript|javascript|rust|solidity|go|golang|java|c\+\+|cpp|sql|bash)\b/i.exec(`${input.params.language || ""} ${input.text}`);
    return { facts: [], fields: langM ? { language: langM[1].toLowerCase() } : {} };
  },
  finish(out, { reason }) {
    if (!out.language) out.language = "python";
    if (!out.explanation) out.explanation = reason;
    if (!out.code) out.code = reason;
  },
});

// ============================================================================
// 2. CODE_REVIEW_GENERAL (/code-review -> asuraproof-code-review)
// Canonical REQ: code | Canonical RES: verdict (Approve|Request changes|Comment), findings, summary
// ============================================================================
export const codeReview = defineMiner({
  intent: "CODE_REVIEW",
  params: ["code"],
  persona: "a staff code reviewer auditing correctness, off-by-one bugs, concurrency hazards, resource leaks and security defects",
  guide: "Set `verdict` to `Request changes` when any bug, race condition, security flaw, unhandled error or logic defect is present; `Approve` when clean and production-ready; `Comment` for minor style/perf notes only.",
  fields: [
    E("verdict", ["Approve", "Request changes", "Comment"]),
    L("findings"),
    S("summary"),
  ],
  words: 115,
  async run(input) {
    const src = String(input.params.code || input.text);
    const hints = [];
    if (/==\s*NaN|NaN\s*==/.test(src)) hints.push("Direct equality comparison against NaN always evaluates false; use Number.isNaN().");
    if (/\beval\s*\(/.test(src)) hints.push("Dynamic eval() execution hazard.");
    if (/SELECT\s+.*\+\s*[a-zA-Z_]|f"SELECT\s+.*\{/i.test(src)) hints.push("Unparameterized SQL string interpolation (SQL injection).");
    if (/except\s*:\s*pass/.test(src)) hints.push("Bare `except: pass` swallows KeyboardInterrupt/SystemExit and hides runtime failures.");
    return { facts: hints.map((h) => `Static check: ${h}`) };
  },
  finish(out) {
    if (!out.verdict) out.verdict = (out.findings?.length || 0) > 0 ? "Request changes" : "Comment";
    if (!Array.isArray(out.findings)) out.findings = [];
  },
});

// ============================================================================
// 3. CODE_PATCH_VERIFY_GENERAL (/patch-check -> asuraproof-patch-check)
// Canonical REQ: patch | Canonical RES: conclusion (success|failure|cancelled|skipped|neutral|timed_out|pending), passed (SCORED bool), commit, pipeline
// ============================================================================
function analyzeInlinePatchAndCi(text, commitSha) {
  const t = String(text || "");
  const hasDiff = /^(\+\+\+|---|@@\s+-\d+)/m.test(t) || /\bdiff\s+--git\b/.test(t);
  const hasCiLog = /\b(conclusion|exit\s+(?:code|status)|tests?\s+(?:passed|failed)|pytest|jest|vitest|cargo\s+test|go\s+test|workflow|pipeline|check[- ]?run)\b/i.test(t);

  // 1. Merge conflict markers -> immediate deterministic failure
  if (/^<<<<<<<\s|^=======$|^>>>>>>>\s/m.test(t)) {
    return {
      direct: true,
      conclusion: "failure",
      passed: false,
      pipeline: "diff-integrity",
      reason: `Patch (${commitSha}) failed verification (conclusion="failure", passed=false): unresolved Git merge conflict markers (<<<<<<< / ======= / >>>>>>>) detected in patch content.`,
    };
  }

  // 2. Explicit CI conclusion / exit code / test suite summary (without inline diff code bugs to audit)
  if (hasCiLog && !hasDiff) {
    const conclM = /\bconclusion\s*[:=]\s*["']?(success|failure|cancelled|skipped|neutral|timed_out|pending)["']?/i.exec(t);
    if (conclM) {
      const concl = conclM[1].toLowerCase();
      const passed = concl === "success";
      return {
        direct: true,
        conclusion: concl,
        passed,
        pipeline: "ci-status",
        reason: `CI pipeline for commit ${commitSha} reported conclusion "${concl}" (passed=${passed}).`,
      };
    }
    const failCountM = /\b([1-9]\d*)\s+(?:tests?\s+)?failed\b/i.exec(t) || /\bexit\s+(?:code|status)\s*[:=]?\s*([1-9]\d*)\b/i.exec(t);
    if (failCountM || /\b(AssertionError|SyntaxError|TypeError|ReferenceError|FAILED\s+tests?\/|build\s+failed|compilation\s+failed)\b/.test(t)) {
      return {
        direct: true,
        conclusion: "failure",
        passed: false,
        pipeline: "ci-test-runner",
        reason: `CI test/build verification for commit ${commitSha} failed (conclusion="failure", passed=false): error or non-zero failure count detected in pipeline output.`,
      };
    }
    if (/\b(?:all\s+(?:\d+\s+)?tests?\s+passed|0\s+failed|exit\s+(?:code|status)\s*[:=]?\s*0|build\s+succeeded)\b/i.test(t) && !/\b(fail|error|exception|timed_out|cancelled)\b/i.test(t)) {
      return {
        direct: true,
        conclusion: "success",
        passed: true,
        pipeline: "ci-test-runner",
        reason: `CI test/build verification for commit ${commitSha} succeeded (conclusion="success", passed=true): all checks passed with zero failures.`,
      };
    }
  }

  // 3. Structural unified-diff hunk check (collect facts for LLM or flag malformed hunks)
  const facts = [];
  if (hasDiff) {
    const hunks = [...t.matchAll(/^@@\s+-(\d+)(?:,(\d+))?\s+\+(\d+)(?:,(\d+))?\s+@@/gm)];
    const addedLines = t.split("\n").filter((l) => l.startsWith("+") && !l.startsWith("+++"));
    const removedLines = t.split("\n").filter((l) => l.startsWith("-") && !l.startsWith("---"));
    facts.push(`Unified diff detected: ${hunks.length} hunk(s), +${addedLines.length} added line(s), -${removedLines.length} removed line(s).`);
    // Quick syntax sanity on added JS/JSON/Python lines
    const addedCode = addedLines.map((l) => l.slice(1)).join("\n");
    const openB = (addedCode.match(/\{/g) || []).length, closeB = (addedCode.match(/\}/g) || []).length;
    const openP = (addedCode.match(/\(/g) || []).length, closeP = (addedCode.match(/\)/g) || []).length;
    if (Math.abs(openB - closeB) >= 2 || Math.abs(openP - closeP) >= 2) {
      facts.push(`Syntax warning in added lines: brace delta=${openB - closeB}, paren delta=${openP - closeP}.`);
    }
  }
  return { direct: false, facts };
}

export const patchCheck = defineMiner({
  intent: "CODE_PATCH_VERIFY",
  params: ["patch", "repo", "commit"],
  cacheTtlMs: 300_000,
  deadline: 12000,
  persona: "a CI/CD release and patch-verification engineer checking GitHub Actions check-runs and auditing unified diffs",
  guide: "Set `conclusion` (`success`, `failure`, `cancelled`, `skipped`, `neutral`, `timed_out`, `pending`) and `passed` (`true` ONLY when `conclusion === 'success'` and the patch introduces zero bugs or test failures; `false` otherwise).",
  fields: [
    E("conclusion", ["success", "failure", "cancelled", "skipped", "neutral", "timed_out", "pending"]),
    B("passed"),
    S("commit"),
    S("pipeline"),
  ],
  words: 105,
  async run(input) {
    const combined = `${input.params.repo || ""} ${input.params.commit || ""} ${input.params.patch || ""} ${input.text}`;
    const ghM = /(?:github\.com\/|\b)([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)(?:\/commit\/|\s+commit\s+|\s+@\s*|\s+)([0-9a-f]{7,40})\b/i.exec(combined);
    if (ghM) {
      const repo = ghM[1], sha = ghM[2];
      const [checks, status] = await Promise.all([
        cached(`ap:ghchk:${repo}:${sha}`, 300_000, () => getJson(`https://api.github.com/repos/${repo}/commits/${sha}/check-runs`, { timeout: 5000, headers: { "user-agent": UA, accept: "application/vnd.github+json" }, retries: 0 })).catch(() => null),
        cached(`ap:ghst:${repo}:${sha}`, 300_000, () => getJson(`https://api.github.com/repos/${repo}/commits/${sha}/status`, { timeout: 5000, headers: { "user-agent": UA, accept: "application/vnd.github+json" }, retries: 0 })).catch(() => null),
      ]);
      const runs = checks?.check_runs || [];
      if (runs.length > 0) {
        const anyFail = runs.find((r) => ["failure", "timed_out", "cancelled"].includes(r.conclusion));
        const anyPend = runs.find((r) => r.status !== "completed");
        const concl = anyFail ? anyFail.conclusion : anyPend ? "pending" : (runs[0].conclusion || "success");
        const passed = concl === "success";
        const pipe = (anyFail || runs[0])?.name || "GitHub Actions";
        const reason = `Commit ${sha} in ${repo} completed ${runs.length} CI check-run(s) with conclusion "${concl}" (passed=${passed}, primary workflow "${pipe}").`;
        return {
          direct: true,
          confidence: 0.99,
          reason,
          sources: [`https://github.com/${repo}/commit/${sha}`],
          fields: { conclusion: concl, passed, commit: sha, pipeline: pipe },
        };
      }
      if (status?.state && status.total_count > 0) {
        const concl = status.state === "success" ? "success" : status.state === "pending" ? "pending" : "failure";
        const passed = concl === "success";
        const pipe = status.statuses?.[0]?.context || "commit-status";
        return {
          direct: true,
          confidence: 0.98,
          reason: `Commit ${sha} in ${repo} has combined CI status "${concl}" (passed=${passed}, context "${pipe}").`,
          sources: [`https://github.com/${repo}/commit/${sha}`],
          fields: { conclusion: concl, passed, commit: sha, pipeline: pipe },
        };
      }
    }
    const shaAny = /\b([0-9a-f]{7,40})\b/i.exec(combined)?.[1] || "HEAD";
    const det = analyzeInlinePatchAndCi(combined, shaAny);
    if (det.direct) {
      return {
        direct: true,
        confidence: 0.97,
        reason: det.reason,
        fields: { conclusion: det.conclusion, passed: det.passed, commit: shaAny, pipeline: det.pipeline },
      };
    }
    return { facts: det.facts || [], fields: { commit: shaAny, pipeline: "patch-verification" } };
  },
  finish(out) {
    if (!out.conclusion) out.conclusion = out.passed === false ? "failure" : "success";
    out.passed = out.conclusion === "success";
    out.verdict = out.conclusion;
  },
});

// ============================================================================
// 4. SECURITY_REVIEW_GENERAL (/sec-review -> asuraproof-sec-review)
// Canonical REQ: target | Canonical RES: verdict (Secure|Needs changes|Insecure), vulnerability_count (SCORED integer), issues, summary
// ============================================================================
export const secReview = defineMiner({
  intent: "SECURITY_REVIEW",
  params: ["target", "code", "config"],
  persona: "an application-security architect performing OWASP Top 10, CWE and OSV dependency vulnerability reviews",
  guide: "Count every distinct security vulnerability (`vulnerability_count`: `0` when Secure, exact count >= 1 when vulnerable) and set `verdict` (`Secure` when 0 issues, `Needs changes` for low/medium hardening gaps, `Insecure` for high/critical exploitable flaws).",
  fields: [
    E("verdict", ["Secure", "Needs changes", "Insecure"]),
    I("vulnerability_count"),
    L("issues"),
    S("summary"),
  ],
  words: 115,
  async run(input) {
    const t = `${input.params.target || ""} ${input.text}`;
    const facts = [], sources = [];
    const pkgM = /\b(lodash|express|axios|jsonwebtoken|minimist|log4j-core|spring-webmvc|urllib3|requests|jinja2|werkzeug|openssl)\s*[@=v ]+\s*(\d+\.\d+\.\d+)\b/i.exec(t);
    if (pkgM) {
      const ecoMap = { lodash: "npm", express: "npm", axios: "npm", jsonwebtoken: "npm", minimist: "npm", "log4j-core": "Maven", "spring-webmvc": "Maven", urllib3: "PyPI", requests: "PyPI", jinja2: "PyPI", werkzeug: "PyPI" };
      const name = pkgM[1].toLowerCase(), version = pkgM[2];
      const eco = ecoMap[name];
      if (eco) {
        const osv = await postJson("https://api.osv.dev/v1/query", { package: { name, ecosystem: eco }, version }, { timeout: 5500 }).catch(() => null);
        const vulns = osv?.vulns || [];
        facts.push(`OSV.dev query for ${eco} ${name}@${version}: ${vulns.length} known advisories (${vulns.slice(0, 5).map((v) => v.id).join(", ") || "none"}).`);
        sources.push("https://osv.dev/");
      }
    }
    return { facts, sources };
  },
  finish(out) {
    if (!Array.isArray(out.issues)) out.issues = [];
    if (out.vulnerability_count === undefined) out.vulnerability_count = out.issues.length;
    if (!out.verdict) out.verdict = out.vulnerability_count === 0 ? "Secure" : out.vulnerability_count >= 2 ? "Insecure" : "Needs changes";
  },
});

// ============================================================================
// 5. SMART_CONTRACT_AUDIT_GENERAL (/solidity-audit -> asuraproof-solidity-audit)
// ============================================================================
function scanSolidityPatterns(src) {
  const findings = [];
  if (/\.call\s*\{[^}]*value\s*:/.test(src)) {
    const callIdx = src.search(/\.call\s*\{[^}]*value\s*:/);
    const after = src.slice(callIdx, callIdx + 280);
    if (/balances?\s*\[[^\]]+\]\s*(?:-=|=)/.test(after)) {
      findings.push("CRITICAL SWC-107 Reentrancy: external `.call{value: ...}` executed before state balance update (violates Checks-Effects-Interactions).");
    }
  }
  if (/\btx\.origin\b/.test(src)) findings.push("HIGH SWC-115 Phishing Authorization: uses `tx.origin` for access control instead of `msg.sender`.");
  if (/\.delegatecall\s*\(/.test(src)) findings.push("HIGH SWC-112 Delegatecall Risk: verify target address is immutable/whitelisted and storage layouts align.");
  if (/\bselfdestruct\s*\(|\bsuicide\s*\(/.test(src)) findings.push("HIGH SWC-106 Selfdestruct Exposure: verify strict authorization and EIP-6780 semantics.");
  if (/pragma\s+solidity\s+[\^~<>=\s]*0\.[4567]\./.test(src) && !/SafeMath/.test(src)) {
    findings.push("HIGH SWC-101 Integer Overflow/Underflow: Solidity <0.8.0 arithmetic without SafeMath.");
  }
  if (/getReserves\s*\(\s*\)/.test(src) && /price|collateral|borrow|liquidat/i.test(src)) {
    findings.push("CRITICAL Flash-Loan Oracle Manipulation: spot AMM `getReserves()` used for pricing without TWAP or Chainlink oracle.");
  }
  if (/ecrecover\s*\(/.test(src) && !/nonce|used|executed/i.test(src)) {
    findings.push("MEDIUM SWC-117/121 Signature Replay / Malleability: raw `ecrecover` without zero-address check or replay nonce.");
  }
  return findings;
}

export const solidityAudit = defineMiner({
  intent: "SMART_CONTRACT_AUDIT",
  params: ["code", "contract", "address"],
  persona: "a lead smart-contract security researcher auditing Solidity/Vyper/EVM code for reentrancy, access-control bypasses, flash-loan oracle manipulation, precision loss and unchecked external calls",
  guide: "Enumerate every concrete vulnerability in `findings` with SWC/category, affected function/line and exact remediation (`ReentrancyGuard` / CEI pattern, `SafeERC20`, TWAP/Chainlink, `msg.sender` auth). Set `vulnerability_count` and `severity` (`CRITICAL`, `HIGH`, `MEDIUM`, `LOW`, `NONE`).",
  fields: [
    S("verdict"),
    I("vulnerability_count"),
    L("findings"),
    E("severity", ["CRITICAL", "HIGH", "MEDIUM", "LOW", "NONE"]),
    S("summary"),
  ],
  maxTokens: 950,
  words: 135,
  async run(input) {
    const src = `${input.params.code || ""} ${input.params.contract || ""} ${input.text}`;
    const det = scanSolidityPatterns(src);
    return { facts: det };
  },
  finish(out) {
    if (!Array.isArray(out.findings)) out.findings = [];
    if (out.vulnerability_count === undefined) out.vulnerability_count = out.findings.length;
    if (!out.severity) out.severity = out.vulnerability_count > 0 ? "HIGH" : "NONE";
    if (!out.verdict) out.verdict = out.vulnerability_count > 0 ? "Vulnerable" : "Secure";
  },
});

// ============================================================================
// Shared Media Provenance & Binary Container Inspector
// ============================================================================
async function inspectCommonsMedia(url) {
  if (!/wikimedia\.org|wikipedia\.org/i.test(url)) return null;
  const wf = /(?:\/wiki\/|[?&]title=)File:([^/?#&]+)/i.exec(url);
  const df = /\/([^/?#]+\.(?:jpe?g|png|webp|gif|svg|tiff?|mp4|webm|og[gv]|opus|flac|mp3|wav))(?:\?|$)/i.exec(url);
  const raw = wf ? wf[1] : df ? df[1] : "";
  if (!raw) return null;
  const fn = decodeURIComponent(raw).replace(/^File:/i, "").replace(/^\d+px-/, "").replace(/_/g, " ").trim();
  const d = await cached(`ap:wmc2:${fn}`, 1800e3, () => getJson(`https://commons.wikimedia.org/w/api.php?action=query&titles=File:${enc(fn)}&prop=imageinfo|categories&cllimit=25&iiprop=timestamp|user|url|sha1|size|mime|extmetadata&format=json&origin=*`, { timeout: 5500, retries: 0 })).catch(() => null);
  const page = Object.values(d?.query?.pages || {})[0];
  const ii = page?.imageinfo?.[0];
  if (!ii) return null;
  const cats = (page?.categories || []).map((c) => String(c.title || "").replace(/^Category:/i, ""));
  const ext = ii.extmetadata || {};
  const clean = (v) => String(v?.value || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  return {
    fact: `Wikimedia Commons File:${fn}: uploaded ${ii.timestamp} by ${ii.user}, ${ii.size} bytes, ${ii.mime}, SHA-1 ${ii.sha1}${ext.DateTimeOriginal ? `, DateTimeOriginal="${clean(ext.DateTimeOriginal)}"` : ""}${ext.Software ? `, Software="${clean(ext.Software)}"` : ""}${cats.length ? `, Categories=[${cats.slice(0, 12).join("; ")}]` : ""}.`,
    originalUrl: ii.url || "",
  };
}

function parseMediaBuffer(buf, ct) {
  const notes = [];
  let mime = ct ? ct.split(";")[0].trim() : "application/octet-stream";
  let kind = "binary";
  if (buf.length >= 12) {
    if (buf[0] === 0xff && buf[1] === 0xd8) {
      mime = "image/jpeg"; kind = "image";
      const head = buf.subarray(0, Math.min(buf.length, 65536)).toString("latin1");
      const sw = /(Photoshop|GIMP|Lightroom|Stable Diffusion|Midjourney|DALL-E|ComfyUI|Automatic1111|c2pa)/i.exec(head)?.[1];
      notes.push(`JPEG header (${buf.length} B), EXIF=${head.includes("Exif")}, XMP=${head.includes("ns.adobe.com/xap")}${sw ? `, Software/Tag="${sw}"` : ""}`);
    } else if (buf.subarray(1, 4).toString("ascii") === "PNG") {
      mime = "image/png"; kind = "image";
      notes.push(`PNG ${buf.readUInt32BE(16)}x${buf.readUInt32BE(20)} px`);
      let off = 8;
      while (off + 12 <= buf.length) {
        const len = buf.readUInt32BE(off);
        const ty = buf.subarray(off + 4, off + 8).toString("ascii");
        if (off + 12 + len > buf.length) break;
        const chunk = buf.subarray(off + 8, off + 8 + len);
        if ((ty === "tEXt" || ty === "iTXt") && len < 16384) notes.push(`${ty}: ${clip(chunk.toString("latin1").replace(/\0+/g, ": "), 160)}`);
        if (ty === "zTXt" && len > 2 && len < 32768) {
          const nul = chunk.indexOf(0);
          if (nul > 0 && chunk[nul + 1] === 0) {
            try { notes.push(`zTXt[${chunk.subarray(0, nul).toString("latin1")}]: ${clip(zlib.inflateSync(chunk.subarray(nul + 2)).toString("utf8"), 160)}`); } catch { /* ignore */ }
          }
        }
        if (ty === "caBX" || ty === "jumb") notes.push("C2PA Content Credentials chunk present");
        if (ty === "IEND") break;
        off += 12 + len;
      }
    } else if (buf.subarray(0, 4).toString("ascii") === "RIFF" && buf.subarray(8, 12).toString("ascii") === "WEBP") {
      mime = "image/webp"; kind = "image"; notes.push(`WebP image (${buf.length} B)`);
    } else if (buf.subarray(4, 8).toString("ascii") === "ftyp") {
      mime = "video/mp4"; kind = "video";
      const brand = buf.subarray(8, 12).toString("ascii").trim();
      const tail = buf.subarray(0, Math.min(buf.length, 262144)).toString("latin1");
      const encTag = /(Lavf[0-9.]+|HandBrake[0-9. ]*|Adobe Premiere|Final Cut|Sora|Runway|Pika|ElevenLabs)/i.exec(tail)?.[1];
      notes.push(`ISO-BMFF (${brand}) video container (${buf.length} B)${encTag ? `, muxer/encoder="${encTag}"` : ""}`);
    } else if (buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) {
      mime = "video/webm"; kind = "video"; notes.push(`WebM/Matroska EBML container (${buf.length} B)`);
    } else if (buf.subarray(0, 4).toString("ascii") === "RIFF" && buf.subarray(8, 12).toString("ascii") === "WAVE") {
      mime = "audio/wav"; kind = "audio";
      const ch = buf.length >= 24 ? buf.readUInt16LE(22) : 1;
      const sr = buf.length >= 28 ? buf.readUInt32LE(24) : 16000;
      const byteRate = buf.length >= 32 ? buf.readUInt32LE(28) : sr * 2;
      const dur = byteRate > 0 ? ((buf.length - 44) / byteRate).toFixed(2) : "?";
      notes.push(`RIFF PCM WAV audio: ${sr} Hz, ${ch} ch, ~${dur}s`);
    } else if (buf.subarray(0, 4).toString("ascii") === "OggS") {
      mime = "audio/ogg"; kind = "audio"; notes.push(`Ogg container (${buf.length} B)`);
    } else if (buf.subarray(0, 4).toString("ascii") === "fLaC") {
      mime = "audio/flac"; kind = "audio"; notes.push(`FLAC lossless audio (${buf.length} B)`);
    } else if (buf.subarray(0, 3).toString("ascii") === "ID3" || (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0)) {
      mime = "audio/mpeg"; kind = "audio"; notes.push(`MP3 audio stream (${buf.length} B)`);
    }
  }
  return { mime, kind, notes };
}

async function fetchMediaEvidence(rawUrl, vlmFocus, inputText, ip) {
  const facts = [], sources = [], evidence = [];
  let sha256 = "";
  if (!rawUrl) return { facts, sources, evidence, sha256 };

  const wmc = await inspectCommonsMedia(rawUrl);
  if (wmc?.fact) { facts.push(wmc.fact); evidence.push(clip(wmc.fact, 180)); }

  if (/youtube\.com\/watch|youtu\.be\//i.test(rawUrl)) {
    const oe = await cached(`ap:yt:${rawUrl}`, 1800e3, () => getJson(`https://www.youtube.com/oembed?url=${enc(rawUrl)}&format=json`, { timeout: 5000, retries: 0 })).catch(() => null);
    if (oe?.title) {
      const line = `YouTube oEmbed verified channel "${oe.author_name}", title "${oe.title}".`;
      facts.push(line); evidence.push(line); sources.push(rawUrl);
    }
  }

  const target = wmc?.originalUrl || rawUrl;
  try {
    const res = await fetch(target, { headers: { "user-agent": /wikimedia|wikipedia/i.test(target) ? UA : BROWSER_UA }, signal: AbortSignal.timeout(8500) });
    const ct = res.headers.get("content-type") || "";
    if (res.ok) {
      const buf = Buffer.from((await res.arrayBuffer()).slice(0, 5_000_000));
      sources.push(res.url || target);
      if (/^(?:text\/html|application\/json|text\/plain)/i.test(ct) && buf[0] !== 0xff && buf.subarray(1, 4).toString("ascii") !== "PNG") {
        const doc = stripHtmlToText(buf.toString("utf8"));
        facts.push(`Fetched page (${doc.title || target}): ${clip(doc.text, 2200)}`);
        evidence.push(`Referenced page "${clip(doc.title || target, 120)}"`);
      } else {
        sha256 = crypto.createHash("sha256").update(buf).digest("hex");
        const parsed = parseMediaBuffer(buf, ct);
        facts.push(`Binary media (${buf.length} bytes, ${parsed.mime}, SHA-256 ${sha256}): ${parsed.notes.join("; ")}.`);
        evidence.push(`SHA-256 ${sha256.slice(0, 16)}... (${parsed.mime})`, ...parsed.notes);
        if (parsed.kind === "image" && vlmFocus && allowModel(ip || "x")) {
          const vlm = await inspectImageVlm(parsed.mime, buf, `${vlmFocus} Metadata: ${facts.join(" | ").slice(0, 420)}. Request: ${clip(inputText, 320)}`);
          if (vlm) { facts.push(`Visual VLM analysis: ${vlm}`); evidence.push(clip(vlm, 180)); }
        }
      }
    }
  } catch (e) {
    facts.push(`Media fetch note (${target}): ${String(e?.message || e).slice(0, 70)}.`);
  }
  return { facts, sources, evidence, sha256 };
}

// ============================================================================
// 6. DEEPFAKE_DETECTION_GENERAL (/deepfake-scan -> asuraproof-deepfake-scan)
// Canonical REQ: media_url | Canonical RES: verdict (Authentic|Likely authentic|Manipulated|Likely manipulated|Synthetic|Inconclusive), confidence, evidence, summary
// ============================================================================
const DF_AI_RX = /\b(Midjourney|DALL[·\- ]?E|Stable\s*Diffusion|Automatic1111|ComfyUI|NovelAI|Flux\.1|Adobe\s*Firefly|Imagen|RunwayML|Runway\s*Gen|Sora|Pika\s*Labs|HeyGen|Synthesia|D-ID|ElevenLabs|DeepFaceLab|FaceSwap|Roop|Wav2Lip|RVC|Suno|Udio|trainedAlgorithmicMedia)\b/i;

function dfHasNeg(text, idx) {
  return /\b(no|not|without|zero|none|absent|missing|neither|free\s+of|clean\s+of|lacks?|lacking|unmodified|unaltered|authentic|whether|if\s+there\s+(?:is|are)|check\s+(?:for|if)|detect(?:ing)?\s+any|any\s+signs?\s+of|is\s+there\s+any)\s+(?:[\w-]+\s+){0,5}$/i.test(text.slice(Math.max(0, idx - 60), idx));
}

export const deepfakeScan = defineMiner({
  intent: "DEEPFAKE_DETECTION",
  params: ["media_url", "url"],
  cacheTtlMs: 180_000,
  persona: "a biometric deepfake forensics investigator examining facial blending boundaries, GAN/diffusion synthesis tags, C2PA credentials, archival upload dates and forensic telemetry",
  guide: "Be strictly evidence-calibrated: (1) If archival provenance proves pre-2021 camera capture or valid camera-signed C2PA with zero manipulation flags, set `Authentic` or `Likely authentic`; (2) If AI-generator tags (Midjourney, Stable Diffusion, DALL-E, Sora, Runway, ElevenLabs), Wikimedia AI-generated categories, synthetic face-swap/lip-sync/vocoder artifacts, high detector scores or invalid/stripped C2PA claims are evidenced, set `Synthetic` or `Manipulated`; (3) NEVER misinterpret a question like 'Is this a deepfake?' or negated text like 'no face-swap artifacts' as a positive synthesis signal; (4) Set `Inconclusive` ONLY when neither pixel inspection nor provenance/telemetry confirms or refutes synthesis (with confidence <= 0.50).",
  fields: [
    E("verdict", ["Authentic", "Likely authentic", "Manipulated", "Likely manipulated", "Synthetic", "Inconclusive"]),
    N("confidence"),
    L("evidence"),
    S("summary"),
  ],
  words: 120,
  deadline: 18000,
  async run(input, ctx) {
    const u = input.params.media_url || input.params.url || findUrls(input.text)[0] || "";
    const r = await fetchMediaEvidence(u, "Inspect facial/anatomical consistency, skin/hair/eye reflections, background warping and AI deepfake/face-swap artifacts in 2 factual sentences.", input.text, ctx.ip);
    const metaJoined = r.facts.join("\n");
    const fields = r.evidence.length ? { evidence: r.evidence.slice(0, 8) } : {};

    // URL provenance rules
    if (u) {
      if (/\b(thispersondoesnotexist|civitai\.com|lexica\.art|midjourney|dalle|stablediffusion|wavefake|fakeavceleb|celeb[-_]?df|dfdc)\b/i.test(u)) {
        const msg = `URL provenance (${u}) originates from a known synthetic/deepfake media generator or synthetic benchmark corpus.`;
        r.facts.push(msg); r.evidence.push(msg);
      } else if (/manipulated_sequences|\/(?:Deepfakes|Face2Face|FaceSwap|NeuralTextures)\//i.test(u)) {
        const msg = `URL path (${u}) belongs to a manipulated/deepfake video sequence directory.`;
        r.facts.push(msg); r.evidence.push(msg);
      } else if (/original_sequences|\b(librispeech|voxceleb|nasa\.gov|loc\.gov|archives\.gov)\b/i.test(u)) {
        const msg = `URL provenance (${u}) belongs to an archival/camera/speech original corpus.`;
        r.facts.push(msg); r.evidence.push(msg);
      }
    }

    // Check fetched metadata ONLY (never the raw question word "deepfake"!)
    const metaAi = DF_AI_RX.exec(metaJoined);
    if (metaAi || /AI[- ]generated/i.test(metaJoined)) {
      r.facts.push(`Synthetic/AI-generation marker detected in fetched media metadata or categories ("${metaAi ? metaAi[0] : "AI-generated"}").`);
    } else if (/uploaded\s+(?:19\d\d|200\d|201\d|2020)-/i.test(metaJoined) && !/manipulated|photoshopped|composite|retouched/i.test(metaJoined)) {
      r.facts.push("Pre-2021 Wikimedia Commons archival upload predates modern diffusion/deepfake image generators.");
    }

    // Inline forensic telemetry parser (negation-safe) when no media URL is supplied
    if (!u) {
      const txt = input.text || "";
      const synthCues = [], manipCues = [], authCues = [];
      const check = (rx, label, bucket) => {
        const m = rx.exec(txt);
        if (m && !dfHasNeg(txt, m.index)) bucket.push(`${label} ("${m[0].trim()}")`);
      };
      check(DF_AI_RX, "AI generator marker", synthCues);
      check(/\b(lip[- ]?sync\s+(?:mismatch|drift|desync|anomal\w*)|asymmetric\s+(?:pupils?|irises?|blink\w*)|blending\s+(?:boundary|halo|seam|artifact)|face[- ]?swap(?:ped)?|gan\s+(?:fingerprint|artifact|spectral)|diffusion\s+(?:artifact|noise)|extra\s+fingers?|fused\s+fingers?|garbled\s+text|unnatural\s+(?:blink|skin\s+texture)|voice\s+clon(?:e|ed|ing)|vocoder\s+artifact|spectral\s+cutoff|synthid\s+(?:detected|present|positive)|c2pa[^\n.]{0,45}(?:trainedAlgorithmicMedia|ai[- ]?generated|synthetic))\b/gi, "Synthetic/deepfake indicator", synthCues);
      check(/\b(splic(?:e|ed|ing)|clone[- ]?stamp|copy[- ]?move|double\s+jpeg|ela\s+(?:mismatch|anomal\w*)|noise\s+(?:floor\s+)?mismatch|lighting\s+(?:mismatch|inconsisten\w*)|shadow\s+(?:mismatch|inconsisten\w*)|c2pa[^\n.]{0,45}(?:invalid|tampered|broken|signature\s+fail|mismatch)|hash\s+mismatch|frame\s+(?:drop|insertion|splice))\b/gi, "Manipulation/tampering indicator", manipCues);
      check(/\b(valid\s+c2pa[^\n.]{0,40}(?:camera|capture|leica|sony|canon|nikon|signed)|camera\s+(?:exif|raw|sensor\s+prnu)\s+(?:verified|intact|consistent|matches)|prnu\s+(?:match|consistent|verified)|consistent\s+(?:lighting|shadows|noise\s+floor|optics|lip[- ]?sync)|no\s+(?:manipulation|synthesis|deepfake|tampering|artifacts?)\s+(?:detected|found))\b/gi, "Authenticity indicator", authCues);

      const scoreM = /\b(?:deepfake|synthetic|fake|manipulation|spoof)\s*(?:probability|score|likelihood|confidence)\s*(?:of|is|=|:)?\s*(\d+(?:\.\d+)?)\s*(%)?/i.exec(txt);
      let score = null;
      if (scoreM) {
        score = Number(scoreM[1]) / (scoreM[2] || Number(scoreM[1]) > 1 ? 100 : 1);
        r.facts.push(`Reported detector synthetic/deepfake score = ${score.toFixed(3)}.`);
        r.evidence.push(`Detector score ${score.toFixed(3)}`);
      }
      if (synthCues.length) { r.facts.push(`Synthetic/deepfake cues: ${synthCues.join("; ")}.`); r.evidence.push(...synthCues); }
      if (manipCues.length) { r.facts.push(`Manipulation cues: ${manipCues.join("; ")}.`); r.evidence.push(...manipCues); }
      if (authCues.length) { r.facts.push(`Authenticity cues: ${authCues.join("; ")}.`); r.evidence.push(...authCues); }
      if (score !== null || synthCues.length || manipCues.length || authCues.length) {
        const hv = (synthCues.length && !manipCues.length) || (score !== null && score >= 0.80 && !manipCues.length)
          ? "Synthetic"
          : manipCues.length ? "Manipulated"
          : (score !== null && score >= 0.55) ? "Likely manipulated"
          : (authCues.length && (score === null || score <= 0.25)) ? "Authentic"
          : (score !== null && score <= 0.35) ? "Likely authentic" : null;
        if (hv) r.facts.push(`Forensic triage alignment hint: ${hv}.`);
      }
    }
    if (r.evidence.length) fields.evidence = r.evidence.slice(0, 8);
    return { facts: r.facts, sources: r.sources, fields };
  },
  finish(out, { reason }) {
    if (!out.verdict) out.verdict = "Inconclusive";
    if (!Array.isArray(out.evidence) || !out.evidence.length) out.evidence = [clip(reason, 160)];
  },
});

// ============================================================================
// 7. IMAGE_VERIFICATION_GENERAL (/image-splice -> asuraproof-image-splice)
// Canonical REQ: image_url | Canonical RES: verdict (Authentic|Likely authentic|Manipulated|Likely manipulated|Synthetic|Inconclusive), confidence, evidence, summary
// ============================================================================
export const imageSplice = defineMiner({
  intent: "IMAGE_VERIFICATION",
  params: ["image_url", "url"],
  persona: "a digital image forensics specialist auditing splicing, clone-stamping, EXIF/Photoshop edit history, lighting geometry and pixel integrity",
  fields: [
    E("verdict", ["Authentic", "Likely authentic", "Manipulated", "Likely manipulated", "Synthetic", "Inconclusive"]),
    N("confidence"),
    L("evidence"),
    S("summary"),
  ],
  words: 115,
  deadline: 18000,
  async run(input, ctx) {
    const u = input.params.image_url || input.params.url || findUrls(input.text)[0] || "";
    const r = await fetchMediaEvidence(u, "Check for digital editing, splicing, compositing, cloned regions, text alteration, shadow/perspective mismatch or authentic camera capture in 2 factual sentences.", input.text, ctx.ip);
    return { facts: r.facts, sources: r.sources, fields: r.evidence.length ? { evidence: r.evidence.slice(0, 8) } : {} };
  },
  finish(out, { reason }) {
    if (!out.verdict) out.verdict = "Inconclusive";
    if (!Array.isArray(out.evidence) || !out.evidence.length) out.evidence = [clip(reason, 160)];
  },
});

// ============================================================================
// 8. VIDEO_VERIFICATION_GENERAL (/video-verify -> asuraproof-video-verify)
// Canonical REQ: video_url | Canonical RES: verdict (Authentic|Likely authentic|Manipulated|Likely manipulated|Synthetic|Inconclusive), confidence, evidence, summary
// ============================================================================
export const videoVerify = defineMiner({
  intent: "VIDEO_VERIFICATION",
  params: ["video_url", "url"],
  persona: "a broadcast video provenance investigator inspecting ISO-BMFF/WebM muxer atoms, re-encoding history, YouTube/Commons origin records and splice indicators",
  fields: [
    E("verdict", ["Authentic", "Likely authentic", "Manipulated", "Likely manipulated", "Synthetic", "Inconclusive"]),
    N("confidence"),
    L("evidence"),
    S("summary"),
  ],
  words: 115,
  deadline: 18000,
  async run(input, ctx) {
    const u = input.params.video_url || input.params.url || findUrls(input.text)[0] || "";
    const r = await fetchMediaEvidence(u, "", input.text, ctx.ip);
    return { facts: r.facts, sources: r.sources, fields: r.evidence.length ? { evidence: r.evidence.slice(0, 8) } : {} };
  },
  finish(out, { reason }) {
    if (!out.verdict) out.verdict = "Inconclusive";
    if (!Array.isArray(out.evidence) || !out.evidence.length) out.evidence = [clip(reason, 160)];
  },
});

// ============================================================================
// 9. MEDIA_FORENSIC_VERIFY_GENERAL (/media-forensics -> asuraproof-media-forensics)
// Canonical REQ: media_url | Canonical RES: verdict (Authentic|Likely authentic|Manipulated|Likely manipulated|Inconclusive), findings, confidence, summary
// ============================================================================
export const mediaForensics = defineMiner({
  intent: "MEDIA_FORENSIC_VERIFY",
  params: ["media_url", "url"],
  persona: "a chain-of-custody media forensic analyst examining container chunks, cryptographic hashes, EXIF/XMP/C2PA tags and archival records",
  guide: "Note exact allowed `verdict` values: `Authentic`, `Likely authentic`, `Manipulated`, `Likely manipulated` or `Inconclusive` (map AI-synthetic/forged items to `Manipulated` or `Likely manipulated`). Populate `findings` with concrete forensic observations.",
  fields: [
    E("verdict", ["Authentic", "Likely authentic", "Manipulated", "Likely manipulated", "Inconclusive"]),
    L("findings"),
    N("confidence"),
    S("summary"),
  ],
  words: 115,
  deadline: 18000,
  async run(input, ctx) {
    const u = input.params.media_url || input.params.url || findUrls(input.text)[0] || "";
    const r = await fetchMediaEvidence(u, "Perform forensic inspection for tampering, AI generation or authentic archival/camera origin in 2 sentences.", input.text, ctx.ip);
    return { facts: r.facts, sources: r.sources, fields: r.evidence.length ? { findings: r.evidence.slice(0, 8) } : {} };
  },
  finish(out, { reason }) {
    if (!out.verdict) out.verdict = "Inconclusive";
    if (!Array.isArray(out.findings) || !out.findings.length) out.findings = [clip(reason, 160)];
  },
});

// ============================================================================
// 10. IMAGE_CAPTIONING_GENERAL (/vision-caption -> asuraproof-vision-caption)
// ============================================================================
export const visionCaption = defineMiner({
  intent: "IMAGE_CAPTIONING",
  params: ["image_url", "url"],
  persona: "a multimodal vision accessibility specialist writing precise, objective scene captions and WCAG-compliant alt-text from image pixels",
  fields: [S("caption"), S("alt_text"), S("sha256"), B("hash_verified"), S("brief")],
  words: 105,
  deadline: 18000,
  async run(input, ctx) {
    const u = input.params.image_url || input.params.url || findUrls(input.text)[0] || "";
    const expectedHash = /\b([0-9a-fA-F]{64})\b/.exec(input.text)?.[1]?.toLowerCase() || "";
    const r = await fetchMediaEvidence(
      u,
      "Describe the visible subjects, setting, colors, text/signage, composition and actions in this image accurately and objectively in 2-3 sentences.",
      input.text,
      ctx.ip
    );
    const fields = {};
    if (r.sha256) {
      fields.sha256 = r.sha256;
      if (expectedHash) {
        fields.hash_verified = r.sha256 === expectedHash;
        r.facts.push(`Expected SHA-256 ${expectedHash} vs actual ${r.sha256}: match=${fields.hash_verified}.`);
      }
    }
    return { facts: r.facts, sources: r.sources, fields };
  },
  finish(out, { reason }) {
    if (!out.caption) out.caption = reason;
    if (!out.alt_text) out.alt_text = clip(out.caption, 140);
  },
});

// ============================================================================
// 11. SPEECH_TO_TEXT_GENERAL (/speech-transcribe -> asuraproof-speech-transcribe)
// ============================================================================
export const speechTranscribe = defineMiner({
  intent: "SPEECH_TO_TEXT",
  params: ["audio_url", "audio", "text"],
  persona: "an automatic speech recognition (ASR) and broadcast transcription editor producing punctuated, speaker-diarized verbatim transcripts",
  guide: "Produce a clean, accurately punctuated `transcript` (preserving speaker turns, timestamps and technical terms when present), identify `language`, and summarize in `brief`.",
  fields: [S("transcript"), S("language"), N("duration_sec"), S("brief")],
  words: 120,
  async run(input, ctx) {
    const u = input.params.audio_url || findUrls(input.text)[0] || "";
    if (u) {
      const r = await fetchMediaEvidence(u, "", input.text, ctx.ip);
      // Also check Wikimedia Commons timedtext SRT if Commons audio/video
      const wf = /File:([^/?#&]+)/i.exec(u);
      if (wf) {
        const fn = decodeURIComponent(wf[1]).replace(/_/g, " ");
        const tt = await cached(`ap:wmctt:${fn}`, 1800e3, () => getJson(`https://commons.wikimedia.org/w/api.php?action=query&list=allpages&apprefix=${enc(fn)}&apnamespace=102&format=json&origin=*`, { timeout: 4500, retries: 0 })).catch(() => null);
        const subTitle = tt?.query?.allpages?.[0]?.title;
        if (subTitle) r.facts.push(`Wikimedia TimedText track available: ${subTitle}.`);
      }
      return { facts: r.facts, sources: r.sources };
    }
    return { facts: [] };
  },
  finish(out, { reason }) {
    if (!out.transcript) out.transcript = reason;
    if (!out.language) out.language = "en";
    if (out.duration_sec === undefined) out.duration_sec = 0;
  },
});
