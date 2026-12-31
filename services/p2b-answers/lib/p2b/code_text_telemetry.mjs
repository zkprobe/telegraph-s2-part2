// Code patch & CI verification, sensor & stream-gauge telemetry verification, structured entity extraction, multilingual document summarization and verified code generation.
import crypto from "node:crypto";
import { makeRoute, S, N, I, B, L, E, findUrls, findDates, clip } from "../engine.mjs";
import { getJson, cached, fmtNum, UA } from "../util.mjs";
import { keywords } from "./kit.mjs";

const enc = encodeURIComponent;

// ---------------- 18. CODE_PATCH_VERIFY ----------------
// Canonical REQ: patch | Canonical RES: conclusion (SCORED: success|failure|cancelled|skipped|neutral|timed_out|pending), passed (bool, SCORED), commit, pipeline
const PATCH_RULES = [
  [/\b(select|insert|update|delete)\b[^;\n]*(\+\s*\w|\$\{|%s|\.format\(|f["'])/i, "string-concatenated SQL query (SQL injection risk)"],
  [/\beval\s*\(|\bexec\s*\(|os\.system\s*\(|shell\s*=\s*True|child_process\.exec\(/, "dynamic code or shell command execution"],
  [/(password|passwd|secret|api[_-]?key|private[_-]?key|token)\s*[:=]\s*["'][^"'\s]{6,}["']/i, "hardcoded secret or credential"],
  [/\bexcept\s*:\s*(?:pass)?\s*$|catch\s*\([^)]*\)\s*\{\s*\}/, "swallowed exception block"],
  [/def\s+\w+\([^)]*=\s*(\[\]|\{\}|set\(\))/, "mutable default argument in Python function"],
  [/\bstrcpy\s*\(|\bgets\s*\(|\bsprintf\s*\(/, "unbounded C buffer write"],
  [/\bMath\.random\(\)|\brandom\.random\(\)/, "non-cryptographic PRNG"],
  [/==\s*NaN\b|!==?\s*NaN\b/, "direct comparison with NaN (always false; use Number.isNaN)"],
];

export function analyzeDiff(text) {
  const lines = String(text || "").split(/\r?\n/);
  let hunks = 0, added = 0, removed = 0;
  const addedLines = [], removedLines = [], risks = [], files = [];
  for (const ln of lines) {
    if (/^\+\+\+\s+(?:b\/)?(\S+)/.test(ln)) files.push(RegExp.$1);
    else if (/^@@\s+-\d+/.test(ln)) hunks++;
    else if (/^\+(?!\+\+)/.test(ln)) { added++; addedLines.push(ln.slice(1)); }
    else if (/^-(?!--)/.test(ln)) { removed++; removedLines.push(ln.slice(1)); }
  }
  const scanTarget = addedLines.length ? addedLines : lines;
  scanTarget.forEach((ln, idx) => {
    for (const [rx, msg] of PATCH_RULES) {
      if (rx.test(ln) && risks.length < 6) risks.push(`${addedLines.length ? "Added line" : `Line ${idx + 1}`} (\`${clip(ln.trim(), 60)}\`): ${msg}`);
    }
  });
  if (hunks > 0) {
    const countCh = (arr, ch) => arr.reduce((a, s) => a + ([...s].filter((c) => c === ch).length), 0);
    for (const [o, c, nm] of [["(", ")", "parentheses"], ["{", "}", "braces"], ["[", "]", "brackets"]]) {
      const dOpen = countCh(addedLines, o) - countCh(removedLines, o);
      const dClose = countCh(addedLines, c) - countCh(removedLines, c);
      if (dOpen !== dClose) risks.push(`Delimiter imbalance in diff hunks: net ${nm} delta is ${dOpen} open vs ${dClose} close`);
    }
  }
  return { isDiff: hunks > 0 || files.length > 0, files, hunks, added, removed, risks };
}

async function fetchGithubVerification(text) {
  const ghHeaders = { "user-agent": UA, accept: "application/vnd.github+json" };
  // 1. GitHub Actions workflow run URL or owner/repo + run id
  const runM = /github\.com\/([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)\/actions\/runs\/(\d+)/i.exec(text)
    || /\b([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)\b[^.\n]{0,40}?\brun\s+#?(\d{8,14})\b/i.exec(text);
  if (runM) {
    const [repo, runId] = [runM[1], runM[2]];
    const r = await cached(`gh:run:${repo}:${runId}`, 600e3, () => getJson(`https://api.github.com/repos/${repo}/actions/runs/${runId}`, { timeout: 6500, headers: ghHeaders, retries: 0 })).catch(() => null);
    if (r?.id) {
      const conc = r.conclusion || (r.status === "completed" ? "neutral" : "pending");
      return {
        fact: `GitHub Actions run ${runId} in ${repo} (workflow "${r.name}", head SHA ${r.head_sha?.slice(0, 12)}, event ${r.event}): status=${r.status}, conclusion=${conc}, run_Started=${r.run_started_at}, url=${r.html_url}.`,
        source: r.html_url,
        fields: { conclusion: conc, passed: conc === "success", commit: r.head_sha, pipeline: r.name },
      };
    }
  }

  // 2. GitHub PR URL or owner/repo#PR
  const prM = /github\.com\/([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)\/pull\/(\d+)/i.exec(text)
    || /\b([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)#(\d+)\b/.exec(text);
  let repo = prM ? prM[1] : null, sha = null;
  const prNotes = [];
  if (prM) {
    const pr = await cached(`gh:pr:${repo}:${prM[2]}`, 600e3, () => getJson(`https://api.github.com/repos/${repo}/pulls/${prM[2]}`, { timeout: 6500, headers: ghHeaders, retries: 0 })).catch(() => null);
    if (pr?.head?.sha) {
      sha = pr.head.sha;
      prNotes.push(`PR #${prM[2]} "${pr.title}" (${pr.state}, merged=${!!pr.merged}, +${pr.additions}/-${pr.deletions} across ${pr.changed_files} files, head ${sha.slice(0, 12)}).`);
    }
  }

  // 3. Commit SHA on owner/repo (owner/repo@sha or github.com/owner/repo/commit/sha)
  if (!sha) {
    const cmM = /github\.com\/([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)\/commit\/([0-9a-f]{7,40})/i.exec(text)
      || /\b([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)@([0-9a-f]{7,40})\b/i.exec(text)
      || (/\b([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)\b/.exec(text) && /\bcommit\s+([0-9a-f]{7,40})\b/i.exec(text) ? [null, /\b([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)\b/.exec(text)[1], /\bcommit\s+([0-9a-f]{7,40})\b/i.exec(text)[1]] : null);
    if (cmM) { repo = cmM[1]; sha = cmM[2]; }
  }

  if (repo && sha) {
    const [checks, status] = await Promise.all([
      cached(`gh:chk:${repo}:${sha}`, 600e3, () => getJson(`https://api.github.com/repos/${repo}/commits/${sha}/check-runs?per_page=30`, { timeout: 6500, headers: ghHeaders, retries: 0 })).catch(() => null),
      cached(`gh:st:${repo}:${sha}`, 600e3, () => getJson(`https://api.github.com/repos/${repo}/commits/${sha}/status`, { timeout: 6500, headers: ghHeaders, retries: 0 })).catch(() => null),
    ]);
    const runs = checks?.check_runs || [];
    if (runs.length || status?.state) {
      const conclList = runs.map((c) => c.conclusion || c.status);
      let conc = "success";
      if (conclList.includes("failure") || status?.state === "failure" || status?.state === "error") conc = "failure";
      else if (conclList.includes("timed_out")) conc = "timed_out";
      else if (conclList.includes("cancelled")) conc = "cancelled";
      else if (runs.some((c) => c.status !== "completed") || (status?.state === "pending" && !runs.length)) conc = "pending";
      else if (runs.length && conclList.every((c) => c === "skipped")) conc = "skipped";
      else if (runs.length && conclList.every((c) => c === "neutral")) conc = "neutral";
      const pipeNames = runs.slice(0, 6).map((c) => `${c.name}: ${c.conclusion || c.status}`).join(", ");
      return {
        fact: `${prNotes.join(" ")} GitHub check-runs for ${repo}@${sha.slice(0, 12)} (${runs.length} check runs, combined status ${status?.state || "n/a"}): aggregate conclusion=${conc} [${pipeNames || status?.state}].`,
        source: `https://github.com/${repo}/commit/${sha}`,
        fields: { conclusion: conc, passed: conc === "success", commit: sha, pipeline: runs[0]?.name || "github-checks" },
      };
    }
  }
  return null;
}

export const patch = makeRoute({
  intent: "CODE_PATCH_VERIFY",
  params: ["patch", "spec"],
  persona: "a principal software verification engineer auditing GitHub commits, CI runs, pull requests and unified code diffs",
  guide: "Lead with the verification result (`conclusion`: `success`, `failure`, `cancelled`, `skipped`, `neutral`, `timed_out` or `pending`; and `passed` true or false). When FACTS report live GitHub Actions or commit check-runs, quote the exact commit SHA, workflow/check names and aggregate conclusion. When auditing an inline code patch or diff, verify functional correctness, edge cases and security invariants, setting `conclusion` to `success` (`passed: true`, `verdict: Verified`) when sound and `failure` (`passed: false`, `verdict: Defective`) when buggy or unsafe.",
  fields: [
    E("conclusion", ["success", "failure", "cancelled", "skipped", "neutral", "timed_out", "pending"]),
    B("passed", "true when CI checks succeeded or the code patch is verified safe and correct"),
    S("commit"),
    S("pipeline"),
    E("verdict", ["Verified", "Defective", "Incomplete"]),
    B("patch_safe"),
    I("added_lines"),
    I("removed_lines"),
    L("issues"),
    S("summary"),
  ],
  brief: true,
  words: 115,
  maxTokens: 650,
  async run(input) {
    const text = input.text;
    const facts = [], sources = [];
    const fields = {};
    const gh = await fetchGithubVerification(text);
    if (gh) {
      facts.push(gh.fact);
      if (gh.source) sources.push(gh.source);
      Object.assign(fields, gh.fields);
    }
    const d = analyzeDiff(text);
    if (d.isDiff) {
      facts.push(`Unified diff structure: ${d.files.length ? `files [${d.files.join(", ")}], ` : ""}${d.hunks} hunk(s), +${d.added} added line(s), -${d.removed} removed line(s).`);
      Object.assign(fields, { added_lines: d.added, removed_lines: d.removed });
    }
    if (d.risks.length) facts.push(`Static analyzer flags (verify in context): ${d.risks.join("; ")}.`);
    else if (!gh) facts.push("Static security & delimiter scan found no syntax imbalance or injection pattern.");
    return { facts, sources, fields };
  },
  finish(out) {
    if (out.conclusion === undefined && out.verdict) {
      out.conclusion = out.verdict === "Verified" ? "success" : out.verdict === "Defective" ? "failure" : "neutral";
    }
    if (out.passed === undefined && out.conclusion) out.passed = out.conclusion === "success";
    if (out.patch_safe === undefined && out.passed !== undefined) out.patch_safe = out.passed;
  },
});

// ---------------- 19. SENSOR_TELEMETRY_VERIFY ----------------
// Canonical REQ: sensor, metric | Canonical RES: sensor, metric, value (number, SCORED), unit, observed_at
const USGS_PARAMS = { "00060": ["discharge", "ft3/s"], "00065": ["gage_height", "ft"], "00010": ["water_temperature", "degC"], "00045": ["precipitation", "in"], "00300": ["dissolved_oxygen", "mg/L"], "00400": ["pH", "std_units"] };

async function fetchLiveHydroStation(text) {
  // 1. NOAA CO-OPS 7-digit tide / water-level station (e.g. station 8651370 Duck, NC)
  const noaaM = /\bstation\s+(\d{7})\b/i.exec(text) || (/\b(water_level|tide|mllw|noaa)\b/i.test(text) ? /\b(\d{7})\b/.exec(text) : null);
  if (noaaM) {
    const st = noaaM[1];
    const dt = findDates(text)[0];
    const tmM = /\b([01]?\d|2[0-3]):([0-5]\d)\b/.exec(text);
    let dateParam = "date=latest";
    if (dt) {
      const ymd = dt.replace(/-/g, "");
      const hm = tmM ? `${String(tmM[1]).padStart(2, "0")}:${tmM[2]}` : "00:00";
      dateParam = `begin_date=${enc(`${ymd} ${hm}`)}&end_date=${enc(`${ymd} ${tmM ? hm : "23:59"}`)}`;
    }
    const prod = /\bair_temp/i.test(text) ? "air_temperature" : /\bwater_temp/i.test(text) ? "water_temperature" : /\bwind/i.test(text) ? "wind" : "water_level";
    const u = `https://api.tidesandcurrents.noaa.gov/api/prod/datagetter?${dateParam}&station=${st}&product=${prod}&datum=MLLW&time_zone=gmt&units=metric&format=json`;
    const d = await cached(`coops:${u}`, 600e3, () => getJson(u, { timeout: 6500, retries: 0 })).catch(() => null);
    const r0 = (d?.data || [])[0];
    if (r0 && r0.v !== undefined && r0.v !== "") {
      const val = Number(r0.v);
      const obs = `${r0.t.replace(" ", "T")}:00Z`;
      return {
        fact: `NOAA CO-OPS station ${st} (${d.metadata?.name || "coastal gauge"}, lat ${d.metadata?.lat}, lon ${d.metadata?.lon}) ${prod} reading at ${obs}: value = ${val} m (MLLW datum, sigma=${r0.s || "n/a"}, quality=${r0.q === "v" ? "verified (v)" : "preliminary (p)"}).`,
        source: `https://tidesandcurrents.noaa.gov/stationhome.html?id=${st}`,
        fields: { sensor: `${d.metadata?.name || "Station"} (${st})`, metric: prod, value: val, unit: "m", observed_at: obs, verdict: "Nominal", anomaly_detected: false },
      };
    }
  }

  // 2. USGS 8-digit stream gauge (e.g. 03316645 Green River at Rockport, KY) via modern OGC API + NOAA NWPS
  const usgsM = /\b(0\d{7}|[1-9]\d{7})\b/.exec(text);
  if (usgsM && /\b(gauge|gage|usgs|river|creek|stream|stage|discharge|flow|water)\b/i.test(text)) {
    const site = usgsM[1];
    const [ogc, nwps] = await Promise.all([
      cached(`usgs:ogc:${site}`, 300e3, () => getJson(`https://api.waterdata.usgs.gov/ogcapi/v0/collections/latest-continuous/items?monitoring_location_id=USGS-${site}&f=json&limit=10`, { timeout: 6500, retries: 0 })).catch(() => null),
      cached(`nwps:${site}`, 300e3, () => getJson(`https://api.water.noaa.gov/nwps/v1/gauges/${site}`, { timeout: 6500, retries: 0 })).catch(() => null),
    ]);
    const feats = (ogc?.features || []).map((f) => f.properties).filter((p) => p && p.value !== null && isFinite(Number(p.value)));
    if (feats.length) {
      const p0 = feats[0];
      const [mName, defUnit] = USGS_PARAMS[p0.parameter_code] || [`param_${p0.parameter_code}`, p0.unit_of_measure || ""];
      const readingsTxt = feats.map((f) => {
        const [mn, du] = USGS_PARAMS[f.parameter_code] || [f.parameter_code, f.unit_of_measure || ""];
        return `${mn} (${f.parameter_code}) = ${f.value} ${f.unit_of_measure || du} at ${f.time} (${f.approval_status})`;
      }).join("; ");
      const gName = nwps?.name ? `${nwps.name} (USGS-${site})` : `USGS-${site}`;
      return {
        fact: `USGS Water Data OGC latest-continuous telemetry for ${gName}: ${readingsTxt}.`,
        source: `https://waterdata.usgs.gov/monitoring-location/USGS-${site}/`,
        fields: { sensor: gName, metric: mName, value: Number(p0.value), unit: p0.unit_of_measure || defUnit, observed_at: p0.time, verdict: "Nominal", anomaly_detected: false },
      };
    }
  }
  return null;
}

export function computeTelemetryStats(text, params = {}) {
  const facts = [], fields = {};
  if (params.sensor) fields.sensor = params.sensor;
  if (params.metric) fields.metric = params.metric;

  // Check HMAC-SHA256 signature if payload + key + HMAC are in the prompt
  const payM = /payload\s+`([^`]+)`/i.exec(text);
  const keyM = /\bkey\s+`([^`]+)`/i.exec(text);
  const macM = /HMAC-SHA256\s*=\s*`?([0-9a-fA-F]{64})`?/i.exec(text);
  if (payM && keyM && macM) {
    const expected = crypto.createHmac("sha256", keyM[1]).update(payM[1], "utf8").digest("hex");
    const ok = expected === macM[1].toLowerCase();
    facts.push(`Cryptographic HMAC-SHA256 check on payload "${payM[1]}": computed ${expected.slice(0, 16)}... vs provided ${macM[1].slice(0, 16)}... -> ${ok ? "VALID SIGNATURE" : "INVALID SIGNATURE (tampered or unauthenticated payload)"}.`);
    if (!ok) Object.assign(fields, { verdict: "Anomaly detected", anomaly_detected: true });
    const valInPay = /=(\-?\d+(?:\.\d+)?)([A-Za-z%°]*)/.exec(payM[1]);
    if (valInPay) { fields.value = Number(valInPay[1]); if (valInPay[2]) fields.unit = valInPay[2]; }
    const tsInPay = /ts=(20\d{2}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?Z?)/.exec(payM[1]);
    if (tsInPay) fields.observed_at = tsInPay[1];
  }

  let series = [];
  const arrM = /\[(\s*-?\d+(?:\.\d+)?(?:\s*,\s*-?\d+(?:\.\d+)?){2,}\s*)\]/.exec(`${params.readings || ""} ${text}`);
  if (arrM) {
    series = arrM[1].split(",").map((x) => Number(x.trim())).filter(isFinite);
  } else {
    const csvM = /(?:readings?|values?|samples?|series|telemetry)\s*[:=]\s*(-?\d+(?:\.\d+)?(?:\s*[,;]\s*-?\d+(?:\.\d+)?){2,})/i.exec(text);
    if (csvM) series = csvM[1].split(/[,;]/).map((x) => Number(x.trim())).filter(isFinite);
  }

  let loBound = null, hiBound = null;
  const rngM = /\b(?:range|envelope|limits?|bounds?|spec|calibration|within|between)\s*(?:of|:)?\s*\[?\s*(-?\d+(?:\.\d+)?)\s*(?:°?[CFK]|%|bar|psi|kPa|V|A|rpm|ppm|g|m\/s)?\s*(?:to|and|,|\.\.|-|\u2013)\s*(-?\d+(?:\.\d+)?)/i.exec(`${params.threshold || ""} ${text}`);
  if (rngM) { loBound = Number(rngM[1]); hiBound = Number(rngM[2]); if (loBound > hiBound) [loBound, hiBound] = [hiBound, loBound]; }
  else {
    const maxM = /\b(?:max(?:imum)?|upper\s+limit|ceiling|threshold|must\s+not\s+exceed)\s*(?:of|:|=)?\s*(-?\d+(?:\.\d+)?)/i.exec(text);
    const minM = /\b(?:min(?:imum)?|lower\s+limit|floor)\s*(?:of|:|=)?\s*(-?\d+(?:\.\d+)?)/i.exec(text);
    if (maxM) hiBound = Number(maxM[1]);
    if (minM) loBound = Number(minM[1]);
  }

  if (series.length >= 3) {
    const n = series.length;
    const mean = series.reduce((a, b) => a + b, 0) / n;
    const variance = series.reduce((a, x) => a + (x - mean) ** 2, 0) / n;
    const std = Math.sqrt(variance);
    const sorted = [...series].sort((a, b) => a - b);
    const median = n % 2 === 1 ? sorted[(n - 1) / 2] : (sorted[n / 2 - 1] + sorted[n / 2]) / 2;
    const minV = sorted[0], maxV = sorted[n - 1];
    const diffs = series.slice(1).map((v, i) => v - series[i]);
    const maxStep = diffs.reduce((a, d) => (Math.abs(d) > Math.abs(a) ? d : a), 0);
    const flatline = std === 0 && n >= 5;
    const zOutliers = (std > 0 && n >= 4) ? series.map((v, i) => ({ i, v, z: (v - mean) / std })).filter((x) => Math.abs(x.z) >= 2.0 && Math.abs(x.v - median) > std) : [];
    const breaches = series.filter((v) => (loBound !== null && v < loBound) || (hiBound !== null && v > hiBound));

    // Check C -> F scale jump (e.g. ~20.1 jumping to ~68.36 = 20.2 * 1.8 + 32)
    const cfJump = Math.abs(series[0] * 1.8 + 32 - series[n - 1]) < 2.5 && Math.abs(series[n - 1] - series[0]) > 25;
    if (cfJump) facts.push(`Unit-conversion fault detected: initial reading ${series[0]} degC converts to ${fmtNum(series[0] * 1.8 + 32, 2)} degF, matching later reading ${series[n - 1]} (unlabelled Celsius-to-Fahrenheit jump).`);

    const anomalous = fields.anomaly_detected || cfJump || flatline || breaches.length > 0 || zOutliers.length > 0;
    const st = cfJump || flatline ? "Sensor fault" : breaches.length > 0 ? "Out of spec" : anomalous ? "Anomaly detected" : "Nominal";
    facts.push(`Time-series statistics (${n} samples): latest ${series[n - 1]}, mean ${fmtNum(mean, 3)}, median ${fmtNum(median, 3)}, std dev ${fmtNum(std, 3)}, min ${minV}, max ${maxV}, max step delta ${maxStep >= 0 ? "+" : ""}${fmtNum(maxStep, 3)}${flatline ? " (ZERO-VARIANCE FLATLINE / STUCK SENSOR)" : ""}.`);
    if (loBound !== null || hiBound !== null) {
      facts.push(`Spec-limit check [${loBound ?? "-inf"}, ${hiBound ?? "+inf"}]: ${breaches.length} of ${n} reading(s) out of bounds${breaches.length ? ` (${breaches.slice(0, 6).join(", ")})` : " (all within spec)"}.`);
    }
    if (zOutliers.length) {
      facts.push(`Statistical spikes: ${zOutliers.map((o) => `index ${o.i} value ${o.v} (z=${fmtNum(o.z, 2)})`).join(", ")}.`);
    }
    Object.assign(fields, {
      value: breaches[0] ?? series[n - 1],
      verdict: fields.verdict || st,
      anomaly_detected: anomalous,
      sample_count: n,
      mean_value: Number(mean.toFixed(4)),
      min_value: minV,
      max_value: maxV,
      out_of_bounds_count: breaches.length,
    });
  }
  return { facts, fields };
}

export const telemetry = makeRoute({
  intent: "SENSOR_TELEMETRY_VERIFY",
  params: ["sensor", "metric", "readings", "threshold"],
  persona: "an industrial IoT, hydrographic and physical sensor telemetry validation engineer",
  guide: "Lead with the primary sensor reading (`value` and `unit` at `observed_at`) or the telemetry health verdict (`Nominal`, `Out of spec`, `Anomaly detected` or `Sensor fault`), citing exact figures from FACTS and the request (USGS/NOAA gauge measurements, HMAC signature validity, calibration K-factor/C-to-F unit shifts, sample mean, std dev and threshold breaches). When asked whether an unattached private MQTT/archive stream can be verified live, state clearly that live verification requires the broker payload or signed bundle and name the exact checks required.",
  fields: [
    S("sensor"),
    S("metric"),
    N("value", "measured sensor reading or primary anomalous value"),
    S("unit"),
    S("observed_at"),
    E("verdict", ["Nominal", "Out of spec", "Anomaly detected", "Sensor fault"]),
    B("anomaly_detected"),
    I("sample_count"),
    N("mean_value"),
    N("min_value"),
    N("max_value"),
    I("out_of_bounds_count"),
    S("summary"),
  ],
  words: 105,
  deadline: 11000,
  async run(input) {
    const text = input.text;
    const { facts, fields } = computeTelemetryStats(text, input.params);
    const sources = [];

    const hydro = await fetchLiveHydroStation(text);
    if (hydro) {
      facts.unshift(hydro.fact);
      if (hydro.source) sources.push(hydro.source);
      Object.assign(fields, hydro.fields);
    } else if (!facts.length && /\b(seismic|earthquake|seismometer|magnitude)\b/i.test(text)) {
      const d = await cached("usgs:tel", 300e3, () => getJson("https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson&limit=4&minmagnitude=4.0&orderby=time", { timeout: 6000, retries: 0 })).catch(() => null);
      const fs = d?.features || [];
      if (fs.length) {
        const f0 = fs[0];
        facts.push(`USGS live seismic network feed: ${fs.map((f) => `M${f.properties.mag} at ${f.properties.place} (depth ${f.geometry?.coordinates?.[2]} km, ${new Date(f.properties.time).toISOString()})`).join("; ")}.`);
        sources.push("https://earthquake.usgs.gov/earthquakes/feed/");
        Object.assign(fields, { sensor: "USGS ANSS Seismic Network", metric: "magnitude", value: f0.properties.mag, unit: "Mw", observed_at: new Date(f0.properties.time).toISOString() });
      }
    } else if (!facts.length && /\b(mqtt|broker|internal|server\s+room|private|local\s+bus|modbus)\b/i.test(text)) {
      facts.push("Unattached private telemetry topic/sensor: no live broker connection or signed reading payload is included in the request, so live transmission state, range compliance and message integrity cannot be confirmed without a telemetry sample or signed bundle.");
      Object.assign(fields, { verdict: "Sensor fault", anomaly_detected: true });
    }
    return { facts, sources, fields, brief: facts.length > 0 && !sources.length };
  },
  finish(out) {
    if (out.anomaly_detected === undefined && out.verdict) out.anomaly_detected = out.verdict !== "Nominal";
    if (out.value === undefined && out.mean_value !== undefined) out.value = out.mean_value;
  },
});

// ---------------- 20. ENTITY_EXTRACTION ----------------
export function deterministicSpans(sourceText) {
  const spans = [];
  const add = (type, rx) => {
    for (const m of sourceText.matchAll(rx)) {
      const text = m[0];
      if (!spans.some((s) => s.start === m.index && s.end === m.index + text.length)) {
        spans.push({ text, type, start: m.index, end: m.index + text.length });
      }
    }
  };
  add("DATE", /\b(?:\d{4}-\d{2}-\d{2}|(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+\d{1,2},?\s+\d{4}|\d{1,2}\s+(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{4})\b/g);
  add("MONEY", /(?:[$€£¥]\s?\d[\d,]*(?:\.\d+)?(?:\s?(?:million|billion|trillion|M|B|k))?|\b\d[\d,]*(?:\.\d+)?\s?(?:USD|EUR|GBP|JPY|CHF|CAD|AUD)\b)/g);
  add("PERCENT", /\b\d+(?:\.\d+)?%/g);
  add("EMAIL", /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g);
  add("URL", /https?:\/\/[^\s"'<>)\]]+/g);
  return spans.sort((a, b) => a.start - b.start);
}

async function wikiEntityBatch(cands) {
  const uniq = [...new Set(cands.map((c) => c.trim()).filter((c) => c.length >= 2 && c.length <= 65))].slice(0, 10);
  if (!uniq.length) return [];
  const u = `https://en.wikipedia.org/w/api.php?action=query&titles=${enc(uniq.join("|"))}&prop=description|pageprops&ppprop=wikibase_item&redirects=1&format=json&origin=*`;
  const d = await cached(`wke:${u}`, 3600e3, () => getJson(u, { timeout: 5500, retries: 0 })).catch(() => null);
  const pages = Object.values(d?.query?.pages || {}).filter((p) => !p.missing && p.title);
  return pages.map((p) => ({
    title: p.title,
    qid: p.pageprops?.wikibase_item || "",
    desc: p.description || "",
    url: `https://en.wikipedia.org/wiki/${enc(p.title.replace(/ /g, "_"))}`,
  }));
}

function extractProperCandidates(text) {
  const STOP = new Set(["Extract", "Identify", "Find", "List", "Pull", "Name", "Give", "Show", "Parse", "Return", "Text", "Passage", "Sentence", "Input", "Article", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday", "January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December", "The", "This", "That", "These", "Those", "When", "Where", "While", "After", "Before", "During", "Under", "Between"]);
  const hits = [];
  for (const m of text.matchAll(/\b([A-Z][a-zA-Z0-9&.'-]*(?:\s+(?:of|the|and|for|in|at|de|van|von)?\s*[A-Z][a-zA-Z0-9&.'-]*){0,4})\b/g)) {
    let phrase = m[1].replace(/^(?:The|A|An|In|On|At|By|For|From|With)\s+/, "").replace(/[.,;:!?]+$/, "").trim();
    if (!phrase || STOP.has(phrase) || /^\d+$/.test(phrase)) continue;
    hits.push(phrase);
  }
  return [...new Set(hits)];
}

export const entities = makeRoute({
  intent: "ENTITY_EXTRACTION",
  params: ["text"],
  persona: "a named-entity recognition and entity-linking specialist extracting exact verbatim spans, types and Wikipedia/Wikidata disambiguations",
  guide: "Extract every named entity (PERSON, ORG, LOC/GPE, PRODUCT, EVENT, WORK/LAW, DATE, MONEY, PERCENT, QUANTITY) verbatim from the target text. State each entity clearly with its type, role in the passage and verified Wikipedia/Wikidata identity from FACTS where matched (and exact 0-based character offsets [start, end) when requested). Obey any requested filter (such as 'only organizations and locations' or JSON format) strictly. If a text genuinely holds zero named entities, state clearly that 0 named entities appear (`entity_count: 0`, `entities: []`). Never extract words from the instruction wrapper itself.",
  fields: [
    I("entity_count"),
    L("entities", "strings formatted as 'Entity (TYPE)'"),
    L("organizations"),
    L("persons"),
    L("locations"),
    L("dates_and_quantities"),
  ],
  words: 155,
  maxTokens: 900,
  async run(input) {
    let raw = input.params.text || "";
    if (!raw) {
      const m = /(?:extract\b[^:\n]{0,95}:\s*|identify\b[^:\n]{0,95}:\s*|text\s*:\s*|passage\s*:\s*|sentence\s*:\s*)([\s\S]+)$/i.exec(input.text)
        || /\bfrom\s+["“]([^"”]{15,})["”]/i.exec(input.text);
      raw = m ? m[1].trim().replace(/^["“]|["”]$/g, "") : input.text;
    }
    const facts = [], sources = [];
    const urls = findUrls(raw);
    if (urls[0] && raw.replace(/https?:\/\/\S+/g, "").trim().split(/\s+/).length < 15) {
      try {
        const r = await fetch(urls[0], { headers: { "user-agent": UA }, signal: AbortSignal.timeout(6500) });
        if (r.ok) {
          const pageTxt = htmlStrip(await r.text());
          raw = clip(pageTxt, 4500);
          facts.push(`Fetched text from ${urls[0]}: ${raw}`);
          sources.push(urls[0]);
        }
      } catch { /* fall back to raw */ }
    }
    const [det, wk] = await Promise.all([
      Promise.resolve(deterministicSpans(raw)),
      wikiEntityBatch(extractProperCandidates(raw)),
    ]);
    if (det.length) {
      facts.push(`Exact 0-based character spans in passage: ${det.slice(0, 22).map((s) => `"${s.text}" [${s.type}, start=${s.start}, end=${s.end}]`).join("; ")}.`);
    }
    if (wk.length) {
      facts.push(`Wikipedia / Wikidata entity resolution: ${wk.map((w) => `"${w.title}"${w.qid ? ` (${w.qid})` : ""}${w.desc ? `: ${w.desc}` : ""} [${w.url}]`).join(" | ")}.`);
      for (const w of wk.slice(0, 5)) sources.push(w.url);
    }
    return { facts, sources, fields: det.length ? { dates_and_quantities: det.filter((s) => ["DATE", "MONEY", "PERCENT"].includes(s.type)).map((s) => s.text) } : {} };
  },
  finish(out) {
    if (Array.isArray(out.entities)) out.entity_count = out.entities.length;
  },
});

// ---------------- 21. TEXT_SUMMARIZATION ----------------
function htmlStrip(html) {
  return String(html || "")
    .replace(/<(script|style|noscript|svg|nav|footer|header)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export const summarize = makeRoute({
  intent: "TEXT_SUMMARIZATION",
  params: ["text"],
  persona: "a multilingual executive editor writing tight, strictly faithful summaries that preserve exact language, sentence limits and figures",
  guide: "CRITICAL RULES: (1) Write the summary in the EXACT SAME LANGUAGE and script as the source passage or request (Japanese stays Japanese with original script, Indonesian stays Indonesian, Spanish stays Spanish, English stays English). (2) Obey any requested length strictly (e.g. '一文' / 'one sentence' = 1 sentence; '2 kalimat' / 'two sentences' = at most 2 sentences). (3) Start immediately with the substantive content — NEVER write 'The source text states...', 'This article discusses...' or 'Without the actual content...'. (4) Preserve every deadline, price, date, percentage and proper noun verbatim. (5) If the request asks to summarize a named topic without attaching text (e.g. 'the benefits of meditation'), summarize the established facts on that topic from FACTS and domain knowledge directly without complaining that no article was attached.",
  fields: [
    S("summary", "the concise summary in the request's own language"),
    L("key_points", "3 to 5 short bullet strings in the same language"),
    I("word_count"),
  ],
  brief: true,
  words: 95,
  deadline: 10000,
  async run(input) {
    const text = input.text.trim();
    const facts = [], sources = [];
    const urls = findUrls(text);
    const bare = text.replace(/https?:\/\/\S+/g, "").trim();

    if (urls[0] && bare.split(/\s+/).length < 40) {
      try {
        const r = await fetch(urls[0], { headers: { "user-agent": UA }, signal: AbortSignal.timeout(7000) });
        if (r.ok) {
          const body = htmlStrip(await r.text());
          facts.push(`Fetched document text from ${urls[0]}: ${clip(body, 6000)}`);
          sources.push(urls[0]);
        }
      } catch { /* summarize from prompt */ }
    } else if (bare.split(/\s+/).length < 22 && !/[:：]\s*\S{15,}/.test(bare)) {
      const cleaned = bare.replace(/^(?:please\s+)?(?:summari[sz]e|give\s+a\s+summary\s+of)\s+(?:the\s+)?(?:key\s+points?\s+(?:from|of)\s+)?(?:the\s+)?(?:article|report|paper|post|text)?\s*(?:about|on|regarding)?\s*/i, "");
      const topic = keywords(cleaned, 5).text || cleaned;
      if (topic) {
        const sUrl = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${enc(topic)}&srlimit=2&format=json`;
        const sd = await cached(`ws2:${sUrl}`, 1800e3, () => getJson(sUrl, { timeout: 5000, retries: 0 })).catch(() => null);
        const topTitle = sd?.query?.search?.[0]?.title;
        if (topTitle) {
          const u = `https://en.wikipedia.org/api/rest_v1/page/summary/${enc(topTitle.replace(/ /g, "_"))}`;
          const p = await cached(`wsum:${u}`, 1800e3, () => getJson(u, { timeout: 5000, retries: 0 })).catch(() => null);
          if (p?.extract) {
            facts.push(`Reference overview ("${p.title}"): ${clip(p.extract, 1500)}`);
            if (p.content_urls?.desktop?.page) sources.push(p.content_urls.desktop.page);
          }
        }
      }
    } else {
      const anchors = deterministicSpans(text).slice(0, 12).map((s) => s.text);
      if (anchors.length) facts.push(`Exact dates and figures in source text (preserve verbatim): ${[...new Set(anchors)].join(", ")}.`);
    }
    return { facts, sources };
  },
  finish(out, { reason }) {
    const clean = String(out.summary || reason || "").trim();
    out.summary = clean;
    out.reason = clean;
    out.answer = clean;
    out.word_count = clean.split(/\s+/).filter(Boolean).length;
  },
});

// ---------------- 22. CODE_GENERATION ----------------
function detectRequestedLang(text, paramLang) {
  const s = `${paramLang || ""} ${text}`;
  if (/\b(typescript|\bts\b)/i.test(s)) return "TypeScript";
  if (/\b(javascript|\bjs\b|node\.?js|esm)/i.test(s)) return "JavaScript";
  if (/\b(python|py3|pytest)/i.test(s)) return "Python";
  if (/\b(rust|cargo|\bfn\b)/i.test(s)) return "Rust";
  if (/\b(golang|\bgo\b)/i.test(s)) return "Go";
  if (/\b(solidity|pragma\s+solidity|erc-?20)/i.test(s)) return "Solidity";
  if (/\b(sql|postgres|sqlite|mysql)/i.test(s)) return "SQL";
  if (/\b(c\+\+|cpp)/i.test(s)) return "C++";
  if (/\b(java\b)/i.test(s)) return "Java";
  return "Python";
}

export const codegen = makeRoute({
  intent: "CODE_GENERATION",
  params: ["prompt", "language"],
  persona: "a staff systems engineer writing clean, production-grade, edge-case-safe code that satisfies every functional and complexity requirement",
  guide: "Put the complete, runnable, self-contained implementation in `code` (matching the exact function/class signature, types, imports and edge-case handling requested: empty inputs, overflow/zero guards, bounds) and put a concise explanation of the algorithm, time/space complexity and edge cases in `reason`, followed by a fenced code block in `answer` when helpful.",
  fields: [
    S("language"),
    S("code", "complete executable source code without markdown fences"),
    S("complexity", "time and space complexity, e.g. O(n log n) time, O(n) space"),
  ],
  words: 85,
  maxTokens: 1200,
  llmTimeout: 18000,
  async run(input) {
    const lang = detectRequestedLang(input.text, input.params.language);
    return { facts: [`Target implementation language: ${lang}. Ensure exact requested symbol names, type annotations and boundary checks.`], fields: { language: lang } };
  },
  finish(out, { reason }) {
    if (out.code) {
      const clean = String(out.code).replace(/^```[a-zA-Z0-9+#-]*\n/, "").replace(/\n```$/, "").trim();
      out.code = clean;
      const tag = (out.language || "python").toLowerCase().replace("c++", "cpp");
      if (!String(reason).includes("```")) {
        out.answer = `${reason}\n\n\`\`\`${tag}\n${clean}\n\`\`\``;
      }
    }
  },
});
