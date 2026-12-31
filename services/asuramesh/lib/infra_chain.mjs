// AsuraProof Module 1 (10 Infrastructure, Climate, Routing, Beacon & On-Chain Verification Routes)
import zlib from "node:zlib";
import {
  defineMiner, S, N, I, B, L, E, getJson, getText, postJson, cached,
  fmtInt, fmtNum, clip, today, findDates, findUrls, findAddresses, findIps, findDomains, geocodeLocation, UA,
} from "./core.mjs";

const enc = encodeURIComponent;

const EVM_RPCS = {
  ethereum: ["https://eth.drpc.org", "https://1rpc.io/eth", "https://ethereum-public.nodies.app", "https://ethereum-rpc.publicnode.com"],
  base: ["https://base.drpc.org", "https://mainnet.base.org", "https://1rpc.io/base", "https://base-rpc.publicnode.com"],
  arbitrum: ["https://arbitrum.drpc.org", "https://arb1.arbitrum.io/rpc", "https://1rpc.io/arb", "https://arbitrum-one-rpc.publicnode.com"],
  optimism: ["https://optimism.drpc.org", "https://mainnet.optimism.io", "https://1rpc.io/op", "https://optimism-rpc.publicnode.com"],
  polygon: ["https://polygon.drpc.org", "https://1rpc.io/matic", "https://polygon-bor-rpc.publicnode.com"],
  bsc: ["https://1rpc.io/bnb", "https://bsc-dataseed.bnbchain.org", "https://bsc-rpc.publicnode.com"],
  avalanche: ["https://avalanche.drpc.org", "https://api.avax.network/ext/bc/C/rpc", "https://avalanche-c-chain-rpc.publicnode.com"],
};

async function evmCall(chain, method, params) {
  for (const u of (EVM_RPCS[chain] || EVM_RPCS.ethereum)) {
    try {
      const r = await postJson(u, { jsonrpc: "2.0", id: 1, method, params }, { timeout: 4500 });
      if (r && !r.error && r.result !== undefined) return r.result;
    } catch { /* next */ }
  }
  return null;
}

// ============================================================================
// 1. ROUTE_ETA_GENERAL (/route-eta -> asuraproof-route-eta)
// Canonical REQ: origin, destination | Canonical RES: duration (SCORED integer driving seconds!)
// ============================================================================
function parseOriginDest(input) {
  let orig = String(input.params.origin || input.params.from || "").trim();
  let dest = String(input.params.destination || input.params.to || "").trim();
  if (!orig || !dest) {
    const m = /\bfrom\s+(.+?)\s+to\s+([^?.!\n]+?)(?:\s+(?:by\s+car|driving|in\s+seconds|in\s+minutes)|[?.!]|$)/i.exec(input.text);
    if (m) {
      orig = orig || m[1].trim();
      dest = dest || m[2].trim();
    }
  }
  return { orig, dest };
}

export const routeEta = defineMiner({
  intent: "ROUTE_ETA",
  params: ["origin", "destination", "from", "to"],
  persona: "a road-network routing engineer calculating exact point-to-point driving times in seconds via OSRM",
  guide: "State the exact driving `duration` in seconds (and hours/minutes) and road distance in km from `origin` to `destination`.",
  fields: [
    I("duration", "driving time in seconds from origin to destination"),
    S("origin"),
    S("destination"),
    N("distance_km"),
  ],
  words: 90,
  deadline: 14000,
  async run(input) {
    const { orig, dest } = parseOriginDest(input);
    if (!orig || !dest) return { facts: ["Origin and destination points are required for route ETA calculation."], found: false };

    const [g1, g2] = await Promise.all([geocodeLocation(orig), geocodeLocation(dest)]);
    if (!g1 || !g2) return { facts: [`Could not geocode ${!g1 ? orig : dest}.`], found: false };

    const osrmUrl = `https://router.project-osrm.org/route/v1/driving/${g1.lon.toFixed(6)},${g1.lat.toFixed(6)};${g2.lon.toFixed(6)},${g2.lat.toFixed(6)}?overview=false`;
    const d = await cached(`ap:osrm:${osrmUrl}`, 1800e3, () => getJson(osrmUrl, { timeout: 7500, retries: 1 })).catch(() => null);
    const rt = d?.routes?.[0];
    if (!rt || typeof rt.duration !== "number") {
      return { facts: [`No drivable road route exists between ${g1.name} and ${g2.name} on OSRM.`], found: false };
    }

    const durSec = Math.round(rt.duration);
    const distKm = Number((rt.distance / 1000).toFixed(2));
    const hrs = Math.floor(durSec / 3600);
    const mins = Math.round((durSec % 3600) / 60);
    const humanDur = hrs > 0 ? `${hrs}h ${mins}m` : `${mins} minutes`;
    const reason = `Driving from ${g1.name} (${g1.lat.toFixed(4)}, ${g1.lon.toFixed(4)}) to ${g2.name} (${g2.lat.toFixed(4)}, ${g2.lon.toFixed(4)}) takes ${durSec} seconds (${humanDur}) over ${fmtNum(distKm, 2)} km via OSRM road routing.`;
    return {
      direct: true, reason, confidence: 0.97,
      sources: ["https://router.project-osrm.org"],
      fields: { duration: durSec, origin: g1.name, destination: g2.name, distance_km: distKm },
    };
  },
});

// ============================================================================
// 2. VALIDATOR_PERFORMANCE_VERIFY_GENERAL (/beacon-validator -> asuraproof-beacon-validator)
// Canonical REQ: validator_index | Canonical RES: effective_balance (SCORED in Gwei: 32 ETH = 32000000000 gwei)
// ============================================================================
export const beaconValidator = defineMiner({
  intent: "VALIDATOR_PERFORMANCE_VERIFY",
  params: ["validator_index", "index"],
  persona: "an Ethereum Consensus-Layer validator auditor reading head state from Beacon API nodes",
  guide: "Report the exact `effective_balance` in gwei (e.g. 32 ETH = 32000000000 gwei), total balance in gwei, validator status, slashing flag and withdrawal credentials.",
  fields: [
    N("effective_balance", "validator effective balance in gwei where 32 ETH = 32000000000 gwei"),
    I("validator_index"),
    N("balance_gwei"),
    S("validator_status"),
    B("slashed"),
  ],
  words: 95,
  deadline: 13000,
  async run(input) {
    const rawIdx = input.params.validator_index ?? input.params.index ?? "";
    const idxMatch = String(rawIdx).trim() !== ""
      ? Number(rawIdx)
      : (() => {
          const m = /\bvalidator(?:\s+(?:index|id|number|#))?\s*[:#]?\s*(\d{1,8})\b/i.exec(input.text) || /\bindex\s*[:#]?\s*(\d{1,8})\b/i.exec(input.text);
          return m ? Number(m[1]) : null;
        })();

    if (idxMatch === null || !Number.isInteger(idxMatch) || idxMatch < 0) {
      return { facts: ["Ethereum validator effective balance moves in 0.25 ETH hysteresis increments (max 32 ETH for 0x01 credentials, up to 2048 ETH for 0x02 Pectra compounding credentials)."] };
    }

    let v = null, srcUrl = "";
    const u1 = `https://ethereum-beacon-api.publicnode.com/eth/v1/beacon/states/head/validators/${idxMatch}`;
    const d1 = await getJson(u1, { timeout: 6500, retries: 1 }).catch(() => null);
    if (d1?.data?.validator) {
      const vd = d1.data;
      v = {
        status: vd.status,
        balGwei: Number(vd.balance),
        effGwei: Number(vd.validator.effective_balance),
        slashed: Boolean(vd.validator.slashed),
        actEpoch: vd.validator.activation_epoch,
        exitEpoch: vd.validator.exit_epoch,
        cred: vd.validator.withdrawal_credentials || "",
      };
      srcUrl = u1;
    } else {
      const u2 = `https://beaconcha.in/api/v1/validator/${idxMatch}`;
      const d2 = await getJson(u2, { timeout: 6500, retries: 0 }).catch(() => null);
      if (d2?.data) {
        const vd = d2.data;
        v = {
          status: vd.status,
          balGwei: Number(vd.balance),
          effGwei: Number(vd.effectivebalance),
          slashed: Boolean(vd.slashed),
          actEpoch: String(vd.activationepoch),
          exitEpoch: String(vd.exitepoch),
          cred: vd.withdrawalcredentials || "",
        };
        srcUrl = u2;
      }
    }

    if (!v) return { facts: [`Beacon chain head holds no validator at index ${idxMatch}.`], found: false };
    const ethEff = (v.effGwei / 1e9).toFixed(4).replace(/\.?0+$/, "");
    const ethBal = (v.balGwei / 1e9).toFixed(4);
    const credPref = v.cred.slice(0, 4);
    const exitStr = String(v.exitEpoch) === "18446744073709551615" ? "never exited" : `exit epoch ${v.exitEpoch}`;
    const reason = `Ethereum Beacon-chain validator #${idxMatch} has an effective balance of ${v.effGwei} gwei (${ethEff} ETH; total balance ${v.balGwei} gwei / ${ethBal} ETH), status ${v.status}, slashed=${v.slashed}, activated at epoch ${v.actEpoch} (${exitStr}, credentials ${credPref}).`;
    return {
      direct: true, reason, confidence: 0.99, sources: [srcUrl],
      fields: {
        effective_balance: v.effGwei,
        validator_index: idxMatch,
        balance_gwei: v.balGwei,
        validator_status: v.status,
        slashed: v.slashed,
      },
    };
  },
});

// ============================================================================
// 3. DATACENTER_TELEMETRY_VERIFY_GENERAL (/datacenter-power -> asuraproof-datacenter-power)
// Canonical REQ: facility | Canonical RES: facility, power_kw (SCORED kW), temperature_c, pue, observed_at
// ============================================================================
const ZENODO_FILES = ["ServerData_v2.xlsx", "DhSubstation_v2.xlsx", "FCData_v2.xlsx", "WeatherData_v2.xlsx", "MeterData_v2.xlsx", "ThermalData_v2.xlsx"];

function readZipEntries(buf) {
  const map = new Map();
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) return map;
  const count = buf.readUInt16LE(eocd + 10);
  let pos = buf.readUInt32LE(eocd + 16);
  for (let n = 0; n < count && pos + 46 <= buf.length; n++) {
    if (buf.readUInt32LE(pos) !== 0x02014b50) break;
    const method = buf.readUInt16LE(pos + 10);
    const compSize = buf.readUInt32LE(pos + 20);
    const nameLen = buf.readUInt16LE(pos + 28);
    const extraLen = buf.readUInt16LE(pos + 30);
    const commentLen = buf.readUInt16LE(pos + 32);
    const localOff = buf.readUInt32LE(pos + 42);
    const name = buf.subarray(pos + 46, pos + 46 + nameLen).toString("utf8");
    const lNameLen = buf.readUInt16LE(localOff + 26);
    const lExtraLen = buf.readUInt16LE(localOff + 28);
    const dataStart = localOff + 30 + lNameLen + lExtraLen;
    const slice = buf.subarray(dataStart, dataStart + compSize);
    map.set(name, () => (method === 8 ? zlib.inflateRawSync(slice) : slice));
    pos += 46 + nameLen + extraLen + commentLen;
  }
  return map;
}

async function queryZenodoWorkbook(fileName, text, dateIso) {
  const wb = await cached(`ap:zen:${fileName}`, 3600e3, async () => {
    const res = await fetch(`https://zenodo.org/api/records/14163174/files/${fileName}/content`, { headers: { "user-agent": UA }, signal: AbortSignal.timeout(22000) });
    if (!res.ok) throw new Error(`zenodo ${res.status}`);
    const buf = Buffer.from(await res.arrayBuffer());
    const ents = readZipEntries(buf);
    const rd = (k) => ents.get(k)?.().toString("utf8") || "";
    const wbXml = rd("xl/workbook.xml"), relXml = rd("xl/_rels/workbook.xml.rels");
    const rels = Object.fromEntries([...relXml.matchAll(/Id="([^"]+)"[^>]*Target="([^"]+)"/g)].map((m) => [m[1], m[2]]));
    const sheets = [...wbXml.matchAll(/<sheet [^>]*name="([^"]+)"[^>]*r:id="([^"]+)"/g)].map((m) => ({ name: m[1], path: "xl/" + rels[m[2]].replace(/^\/?(?:xl\/)?/, "") }));
    const sst = ents.has("xl/sharedStrings.xml")
      ? [...rd("xl/sharedStrings.xml").matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => [...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((x) => x[1]).join(""))
      : [];
    return { ents, sheets, sst };
  });

  const wantSheet = (text.match(/\bc\d{2}s[rv][rv]\d{2}\b/gi) || [])[0]?.toLowerCase();
  const sheet = wb.sheets.find((s) => wantSheet && s.name.toLowerCase() === wantSheet) || wb.sheets.find((s) => text.toLowerCase().includes(s.name.toLowerCase())) || wb.sheets[0];
  const xml = wb.ents.get(sheet.path)().toString("utf8");
  const rows = [];
  for (const rm of xml.matchAll(/<row r="(\d+)"[^>]*>([\s\S]*?)<\/row>/g)) {
    const cells = {};
    for (const cm of rm[2].matchAll(/<c r="([A-Z]+)\d+"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const v = /<v>([^<]*)<\/v>/.exec(cm[3] || "")?.[1];
      if (v === undefined) continue;
      cells[cm[1]] = /t="s"/.test(cm[2]) ? wb.sst[Number(v)] : Number.isFinite(Number(v)) ? Number(v) : v;
    }
    rows.push(cells);
  }
  const head = rows[0] || {};
  const tm = /\b(\d{1,2}):(\d{2})\b/.exec(text);
  const [y, mo, d] = dateIso.split("-").map(Number);
  const targetSerial = (Date.UTC(y, mo - 1, d, tm ? Number(tm[1]) : 0, tm ? Number(tm[2]) : 0) - Date.UTC(1899, 11, 30)) / 86400e3;
  let best = null;
  for (const r of rows.slice(1)) {
    if (typeof r.A !== "number") continue;
    const diff = Math.abs(r.A - targetSerial);
    if (!best || diff < best.diff) best = { r, diff };
  }
  if (!best || best.diff > 1 / 24) return null;
  const cols = Object.entries(head).filter(([k]) => k !== "A").map(([k, h]) => ({ h: String(h), v: best.r[k] })).filter((x) => typeof x.v === "number");
  const pw = cols.find((x) => /power/i.test(x.h));
  const t1 = cols.find((x) => /temp/i.test(x.h));
  const isoWhen = new Date(Date.UTC(1899, 11, 30) + Math.round(best.r.A * 86400e3)).toISOString().slice(0, 16);
  const kw = pw ? Number((pw.v / (/\(w\)/i.test(pw.h) ? 1000 : 1)).toFixed(4)) : undefined;
  return { sheet: sheet.name, kw, tempC: t1 ? Number(t1.v.toFixed(2)) : undefined, isoWhen, cols };
}

export const datacenterPower = defineMiner({
  intent: "DATACENTER_TELEMETRY_VERIFY",
  params: ["facility"],
  persona: "a hyperscale data-centre facilities engineer auditing rack power draw in kW, ASHRAE inlet temperatures, PUE ratios and Zenodo telemetry",
  guide: "State `power_kw` (in kW), `temperature_c` (°C, benchmarked against ASHRAE recommended 18-27°C) and `pue` (total facility power / IT load, benchmarked against Uptime Institute ~1.56 industry average and <1.2 hyperscale) for `facility`.",
  fields: [
    S("facility"),
    N("power_kw", "power draw in kW"),
    N("temperature_c", "inlet or CPU temperature in degrees Celsius"),
    N("pue", "Power Usage Effectiveness ratio"),
    S("observed_at"),
  ],
  words: 110,
  deadline: 25000,
  async run(input) {
    const text = input.text;
    const fac = String(input.params.facility || "").trim();
    const zFile = ZENODO_FILES.find((f) => text.includes(f)) || (/zenodo\W{0,10}14163174|wedistrict|lule/i.test(text) ? "ServerData_v2.xlsx" : null);
    const date = findDates(text)[0];

    if (zFile && date) {
      const z = await queryZenodoWorkbook(zFile, text, date).catch(() => null);
      if (z) {
        const summaryCols = z.cols.map((c) => `${c.h}: ${c.v.toFixed(2)}`).join("; ");
        const reason = `In ${zFile} (Zenodo record 14163174, Lulea WEDISTRICT demosite), sheet ${z.sheet} at ${z.isoWhen} reads ${z.kw !== undefined ? `power ${z.kw} kW` : "telemetry"}${z.tempC !== undefined ? `, temperature ${z.tempC}°C` : ""}. Columns: ${summaryCols}.`;
        return {
          direct: true, reason, confidence: 0.97, sources: ["https://zenodo.org/records/14163174"],
          fields: { facility: `${z.sheet} (${zFile})`, ...(z.kw !== undefined ? { power_kw: z.kw } : {}), ...(z.tempC !== undefined ? { temperature_c: z.tempC } : {}), observed_at: `${z.isoWhen}:00Z` },
        };
      }
    }

    // Inline telemetry math (kW, W -> kW, Total Facility / IT Load -> PUE, °F -> °C)
    const totKwM = /\btotal\s+(?:facility\s+)?(?:power|load)\s*[:=]?\s*(\d[\d,]*(?:\.\d+)?)\s*(MW|kW|W)\b/i.exec(text);
    const itKwM = /\bIT\s+(?:equipment\s+)?(?:power|load)\s*[:=]?\s*(\d[\d,]*(?:\.\d+)?)\s*(MW|kW|W)\b/i.exec(text);
    const anyKwM = /(\d[\d,]*(?:\.\d+)?)\s*(MW|kW|W)\b/i.exec(text);
    const toKw = (v, u) => u.toUpperCase() === "MW" ? v * 1000 : u === "W" ? v / 1000 : v;
    const tempM = /(-?\d+(?:\.\d+)?)\s*°?\s*(C|F)\b/.exec(text);
    const pueM = /\bPUE\s*(?:of|is|:|=)?\s*(\d+(?:\.\d+)?)\b/i.exec(text);

    const fields = { facility: fac || clip(text, 60), observed_at: date ? `${date}T00:00:00Z` : new Date().toISOString() };
    const facts = [];
    if (totKwM && itKwM) {
      const tot = toKw(Number(totKwM[1].replace(/,/g, "")), totKwM[2]);
      const it = toKw(Number(itKwM[1].replace(/,/g, "")), itKwM[2]);
      fields.power_kw = Number(tot.toFixed(4));
      if (it > 0) fields.pue = Number((tot / it).toFixed(4));
      facts.push(`Computed facility power=${fields.power_kw} kW, IT load=${it} kW, exact PUE = ${tot} / ${it} = ${fields.pue}.`);
    } else if (anyKwM) {
      fields.power_kw = Number(toKw(Number(anyKwM[1].replace(/,/g, "")), anyKwM[2]).toFixed(4));
      facts.push(`Parsed power draw=${fields.power_kw} kW.`);
    }
    if (pueM && fields.pue === undefined) {
      fields.pue = Number(pueM[1]);
      facts.push(`Reported PUE=${fields.pue} (ASHRAE/Uptime Institute industry average ~1.56, best-in-class <1.20).`);
    }
    if (tempM) {
      const rawT = Number(tempM[1]);
      fields.temperature_c = Number((tempM[2].toUpperCase() === "F" ? (rawT - 32) * 5 / 9 : rawT).toFixed(2));
      facts.push(`Inlet/rack temperature=${fields.temperature_c}°C (ASHRAE recommended 18-27°C, A1 allowable 15-32°C).`);
    }
    return { facts, fields };
  },
});

// ============================================================================
// 4. SERVER_UPTIME_MONITOR_GENERAL (/uptime-probe -> asuraproof-uptime-probe)
// ============================================================================
export const uptimeProbe = defineMiner({
  intent: "SERVER_UPTIME_MONITOR",
  params: ["url", "target", "host"],
  persona: "a site reliability engineer probing live HTTP/TLS availability, response status and multi-probe latency",
  guide: "Report immediately whether the target endpoint is UP (`is_up`: true when HTTP < 500) or DOWN, with exact HTTP status code, probe latency in ms and redirect chain.",
  fields: [
    B("is_up"),
    I("http_status"),
    N("latency_ms"),
    S("url"),
  ],
  words: 95,
  deadline: 14000,
  async run(input) {
    let raw = String(input.params.url || input.params.target || input.params.host || "").trim();
    if (!raw) raw = findUrls(input.text)[0] || findDomains(input.text)[0] || "";
    if (!raw) return { facts: ["No target URL or hostname was supplied for uptime monitoring."], found: false };
    const targetUrl = /^https?:\/\//i.test(raw) ? raw : `https://${raw}/`;

    const probe = async () => {
      const t0 = performance.now();
      const res = await fetch(targetUrl, { method: "GET", headers: { "user-agent": UA }, signal: AbortSignal.timeout(7000) });
      await res.arrayBuffer().catch(() => null);
      return { status: res.status, finalUrl: res.url || targetUrl, ms: Math.round(performance.now() - t0), server: res.headers.get("server") || "" };
    };

    try {
      const p1 = await probe();
      const p2 = await probe().catch(() => null);
      const isUp = p1.status < 500;
      const medMs = p2 ? Math.round((p1.ms + p2.ms) / 2) : p1.ms;
      const reason = `${p1.finalUrl} is ${isUp ? "UP" : "DOWN"} (is_up: ${isUp}): HTTP ${p1.status}, measured latency ${p1.ms} ms${p2 ? ` (second probe ${p2.ms} ms, mean ${medMs} ms)` : ""}${p1.server ? `, server ${p1.server}` : ""} from Sydney syd1 at ${new Date().toISOString()}.`;
      return {
        direct: true, reason, confidence: 0.97, sources: [p1.finalUrl],
        fields: { is_up: isUp, http_status: p1.status, latency_ms: medMs, url: p1.finalUrl },
      };
    } catch (e) {
      const reason = `${targetUrl} is DOWN or unreachable (is_up: false): probe failed with ${String(e?.message || e).slice(0, 90)} at ${new Date().toISOString()}.`;
      return {
        direct: true, reason, confidence: 0.92,
        fields: { is_up: false, http_status: 0, latency_ms: 0, url: targetUrl },
      };
    }
  },
});

// ============================================================================
// 5. AIR_QUALITY_INDEX_GENERAL (/air-quality -> asuraproof-air-quality)
// ============================================================================
function usAqiBand(v) {
  if (v <= 50) return "Good";
  if (v <= 100) return "Moderate";
  if (v <= 150) return "Unhealthy for Sensitive Groups";
  if (v <= 200) return "Unhealthy";
  if (v <= 300) return "Very Unhealthy";
  return "Hazardous";
}

export const airQuality = defineMiner({
  intent: "AIR_QUALITY_INDEX",
  params: ["location", "city", "date"],
  persona: "an atmospheric scientist reporting live and historical US EPA AQI, European AQI and PM2.5/PM10/O3/NO2 concentrations via Open-Meteo CAMS",
  guide: "Lead with the numeric US EPA AQI, its official health category (`Good`, `Moderate`, `Unhealthy for Sensitive Groups`, `Unhealthy`, `Very Unhealthy`, `Hazardous`), European AQI and PM2.5/PM10 concentrations in ug/m3.",
  fields: [
    S("location"),
    I("aqi"),
    S("category"),
    N("pm2_5"),
    N("pm10"),
  ],
  words: 100,
  deadline: 14000,
  async run(input) {
    const text = input.text;
    let place = String(input.params.location || input.params.city || "").trim();
    if (!place) {
      const clean = text.replace(/\b20\d{2}-\d{2}-\d{2}\b/g, " ");
      const m = /\b(?:in|for|at|around|near)\s+([A-Z][A-Za-z.'\- ]{2,40}?)(?:\s+on\b|[?.!]|$)/.exec(clean);
      if (m) place = m[1].trim();
    }
    if (!place) return { facts: [] };
    const geo = await geocodeLocation(place);
    if (!geo) return { facts: [`Location "${place}" could not be geocoded.`], found: false };

    const date = input.params.date || findDates(text)[0] || "";
    const vars = "us_aqi,european_aqi,pm2_5,pm10,ozone,nitrogen_dioxide,sulphur_dioxide,carbon_monoxide";
    const u = date
      ? `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${geo.lat}&longitude=${geo.lon}&hourly=${vars}&start_date=${date}&end_date=${date}&timezone=UTC`
      : `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${geo.lat}&longitude=${geo.lon}&current=${vars}&timezone=auto`;
    const d = await cached(`ap:aq:${u}`, 600e3, () => getJson(u, { timeout: 9000, retries: 1 }));

    if (date && d?.hourly?.us_aqi) {
      const us = d.hourly.us_aqi.filter((x) => x != null);
      const pm25 = (d.hourly.pm2_5 || []).filter((x) => x != null);
      const pm10 = (d.hourly.pm10 || []).filter((x) => x != null);
      if (!us.length) return { facts: [`No CAMS air-quality readings for ${geo.name} on ${date}.`], found: false };
      const peakAqi = Math.round(Math.max(...us));
      const meanAqi = Math.round(us.reduce((a, b) => a + b, 0) / us.length);
      const avgPm25 = pm25.length ? Number((pm25.reduce((a, b) => a + b, 0) / pm25.length).toFixed(2)) : 0;
      const avgPm10 = pm10.length ? Number((pm10.reduce((a, b) => a + b, 0) / pm10.length).toFixed(2)) : 0;
      const cat = usAqiBand(peakAqi);
      const reason = `For ${geo.name} on ${date}, peak hourly US EPA AQI was ${peakAqi} (${cat}; 24-hour mean AQI ${meanAqi}), with mean PM2.5 of ${avgPm25} ug/m3 and PM10 of ${avgPm10} ug/m3 (Open-Meteo CAMS).`;
      return {
        direct: true, reason, confidence: 0.94, sources: ["https://air-quality-api.open-meteo.com"],
        fields: { location: geo.name, aqi: peakAqi, category: cat, pm2_5: avgPm25, pm10: avgPm10 },
      };
    }

    const c = d?.current;
    if (!c || c.us_aqi == null) return { facts: [`No live air-quality reading for ${geo.name}.`], found: false };
    const aqi = Math.round(c.us_aqi);
    const cat = usAqiBand(aqi);
    const reason = `Current US EPA AQI in ${geo.name} is ${aqi} (${cat}; European AQI ${Math.round(c.european_aqi ?? 0)}) at ${c.time}: PM2.5 ${c.pm2_5} ug/m3, PM10 ${c.pm10} ug/m3, O3 ${c.ozone} ug/m3, NO2 ${c.nitrogen_dioxide} ug/m3 (Open-Meteo CAMS).`;
    return {
      direct: true, reason, confidence: 0.96, sources: ["https://air-quality-api.open-meteo.com"],
      fields: { location: geo.name, aqi, category: cat, pm2_5: Number(c.pm2_5 || 0), pm10: Number(c.pm10 || 0) },
    };
  },
});

// ============================================================================
// 6. CROSS_CHAIN_STATE_VERIFY_GENERAL (/crosschain-state -> asuraproof-crosschain-state)
// Canonical REQ: reference, chains | Canonical RES: address, status, chains, consistent (SCORED bool), summary
// ============================================================================
export const crosschainState = defineMiner({
  intent: "CROSS_CHAIN_STATE_VERIFY",
  params: ["reference", "chains", "tx_hash", "address"],
  persona: "a cross-chain bridge and multi-network state auditor verifying bridge message delivery and cross-chain account state",
  guide: "Set `consistent` to `true` when the cross-chain transfer completed on the destination chain or states match across chains, and `false` when failed, reverted, pending or mismatched.",
  fields: [
    S("address"),
    S("status"),
    L("chains"),
    B("consistent", "whether cross-chain state is consistent or bridge transfer completed"),
    S("summary"),
  ],
  words: 105,
  deadline: 15000,
  async run(input) {
    const rawRef = String(input.params.reference || input.params.tx_hash || input.params.address || "").trim();
    const text = `${rawRef} ${input.params.chains || ""} ${input.text}`.trim();
    const txHash = /\b(0x[0-9a-fA-F]{64})\b/.exec(text)?.[1]?.toLowerCase() || "";
    const addr = findAddresses(text)[0]?.toLowerCase() || "";
    const chainList = [...new Set((text.match(/\b(ethereum|base|arbitrum|optimism|polygon|bsc|avalanche|solana)\b/gi) || []).map((c) => c.toLowerCase()))];

    // 1. Live LI.FI + WormholeScan cross-chain tx status lookup
    if (txHash) {
      const [lifi, wh] = await Promise.all([
        getJson(`https://li.quest/v1/status?txHash=${txHash}`, { timeout: 6500, retries: 0 }).catch(() => null),
        getJson(`https://api.wormholescan.io/api/v1/operations?txHash=${txHash}`, { timeout: 6500, retries: 0 }).catch(() => null),
      ]);
      if (lifi?.status && lifi.status !== "NOT_FOUND") {
        const done = lifi.status === "DONE";
        const chs = [String(lifi.sending?.chainId || ""), String(lifi.receiving?.chainId || "")].filter(Boolean);
        const summary = `Cross-chain bridge transfer ${txHash} via ${lifi.tool || "LI.FI"} has status ${lifi.status}${lifi.substatus ? ` (${lifi.substatus})` : ""}; destination consistent=${done}.`;
        return {
          direct: true, reason: summary, confidence: 0.97, sources: ["https://li.quest/v1/status"],
          fields: { address: txHash, status: lifi.status, chains: chs.length ? chs : chainList, consistent: done, summary },
        };
      }
      const op = wh?.operations?.[0];
      if (op) {
        const done = Boolean(op.targetChain?.transaction?.txHash);
        const st = done ? "COMPLETED" : "PENDING_REDEMPTION";
        const summary = `Wormhole cross-chain message for ${txHash} is ${st}${done ? ` (destination tx ${op.targetChain.transaction.txHash})` : ""}; consistent=${done}.`;
        return {
          direct: true, reason: summary, confidence: 0.97, sources: ["https://api.wormholescan.io"],
          fields: { address: txHash, status: st, chains: chainList, consistent: done, summary },
        };
      }
    }

    // 2. Multi-chain EVM account bytecode / state check across named chains
    if (addr && chainList.filter((c) => EVM_RPCS[c]).length >= 2) {
      const evmChs = chainList.filter((c) => EVM_RPCS[c]).slice(0, 4);
      const reads = await Promise.all(evmChs.map(async (c) => {
        const [bal, code, nonce] = await Promise.all([
          evmCall(c, "eth_getBalance", [addr, "latest"]),
          evmCall(c, "eth_getCode", [addr, "latest"]),
          evmCall(c, "eth_getTransactionCount", [addr, "latest"]),
        ]);
        return { chain: c, hasCode: Boolean(code && code !== "0x"), codeHashLen: code ? code.length : 0, nonce: nonce ? Number(BigInt(nonce)) : 0, eth: bal ? Number(BigInt(bal)) / 1e18 : 0 };
      }));
      const facts = [`Cross-chain EVM state for ${addr}: ${reads.map((r) => `${r.chain} (contract=${r.hasCode}, codeLen=${r.codeHashLen}, nonce=${r.nonce}, native=${r.eth.toFixed(4)})`).join("; ")}.`];
      const allSameCode = reads.every((r) => r.codeHashLen === reads[0].codeHashLen);
      return {
        facts, sources: evmChs.map((c) => EVM_RPCS[c][0]),
        fields: { address: addr, chains: evmChs, ...(reads[0].hasCode ? { consistent: allSameCode, status: allSameCode ? "matching_bytecode" : "divergent_deployments" } : {}) },
      };
    }

    return { facts: [], fields: { address: txHash || addr || rawRef, chains: chainList } };
  },
  finish(out) {
    if (typeof out.consistent !== "boolean") {
      out.consistent = !/\b(fail|failed|reverted|inconsistent|mismatch|stuck|pending|unconfirmed)\b/i.test(`${out.status || ""} ${out.summary || ""}`);
    }
    if (!Array.isArray(out.chains)) out.chains = [];
  },
});

// ============================================================================
// 7. CRYPTO_TRANSFER_VERIFY_GENERAL (/crypto-transfer -> verifywire-crypto-transfer)
// ============================================================================
const TRANSFER_SIG = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const SOLANA_RPCS = ["https://api.mainnet-beta.solana.com", "https://solana-rpc.publicnode.com"];

function formatUnitsExact(rawBigInt, decimals = 18) {
  const neg = rawBigInt < 0n;
  const v = neg ? -rawBigInt : rawBigInt;
  if (decimals <= 0) return (neg ? "-" : "") + v.toString();
  const base = 10n ** BigInt(decimals);
  const whole = v / base;
  const frac = (v % base).toString().padStart(decimals, "0").replace(/0+$/, "");
  return `${neg ? "-" : ""}${whole.toString()}${frac ? "." + frac : ""}`;
}

function decodeAbiSymbol(hex) {
  if (!hex || typeof hex !== "string" || !hex.startsWith("0x") || hex.length < 66) return null;
  const body = hex.slice(2);
  try {
    if (body.length >= 192) {
      const len = Number(BigInt("0x" + body.slice(64, 128)));
      if (len > 0 && len <= 32) {
        const s = Buffer.from(body.slice(128, 128 + len * 2), "hex").toString("utf8").replace(/\0/g, "").trim();
        if (/^[A-Za-z0-9._-]{1,20}$/.test(s)) return s;
      }
    }
    const b32 = Buffer.from(body.slice(0, 64), "hex").toString("utf8").replace(/\0/g, "").trim();
    if (/^[A-Za-z0-9._-]{1,20}$/.test(b32)) return b32;
  } catch { /* ignore */ }
  return null;
}

async function evmRace(chain, method, params, timeout = 3800) {
  const urls = EVM_RPCS[chain] || EVM_RPCS.ethereum;
  try {
    return await Promise.any(
      urls.map((u) =>
        postJson(u, { jsonrpc: "2.0", id: 1, method, params }, { timeout }).then((r) => {
          if (r && !r.error && r.result !== undefined && r.result !== null) return r.result;
          throw new Error("empty_rpc_result");
        }),
      ),
    );
  } catch {
    return null;
  }
}

async function probeEvmTxParallel(evmHash, chainHint) {
  if (chainHint && EVM_RPCS[chainHint]) {
    const [tx, rcpt] = await Promise.all([
      evmRace(chainHint, "eth_getTransactionByHash", [evmHash]),
      evmRace(chainHint, "eth_getTransactionReceipt", [evmHash]),
    ]);
    if (tx) return { ck: chainHint, tx, rcpt };
  }
  const chains = Object.keys(EVM_RPCS).filter((c) => c !== chainHint);
  try {
    const found = await Promise.any(
      chains.map((ck) =>
        evmRace(ck, "eth_getTransactionByHash", [evmHash], 4000).then((tx) => {
          if (tx) return { ck, tx, rcpt: null };
          throw new Error("not_found");
        }),
      ),
    );
    return found;
  } catch {
    return null;
  }
}

function extractSnapshotHead(text) {
  const m = /(?:snapshot\s+head|head\s+block|tip\s+height|at\s+height|at\s+block\s+head)\s*(?:is|of|:|=|at|#)?\s*(\d{1,3}(?:,\d{3})+|\d{6,9})\b/i.exec(text);
  return m ? Number(m[1].replace(/,/g, "")) : null;
}

export const cryptoTransfer = defineMiner({
  intent: "CRYPTO_TRANSFER_VERIFY",
  params: ["tx_hash", "chain", "hash"],
  cacheTtlMs: 180_000,
  persona: "an on-chain payment and token transfer verifier inspecting EVM Transfer logs, Bitcoin UTXOs and Solana transactions",
  guide: "State clearly whether the transfer is confirmed on chain (`verified`: true or false), naming the sender, recipient, exact token/native amount, gas used, base fee burn, block height and chain.",
  fields: [
    B("verified"),
    S("tx_hash"),
    S("from"),
    S("to"),
    N("amount"),
    S("symbol"),
  ],
  words: 120,
  deadline: 14000,
  async run(input) {
    const text = `${input.params.tx_hash || input.params.hash || ""} ${input.text}`;
    const evmHash = /\b(0x[0-9a-fA-F]{64})\b/.exec(text)?.[1]?.toLowerCase();
    const chainHint = (Object.keys(EVM_RPCS).find((c) => new RegExp(`\\b${c}\\b`, "i").test(`${input.params.chain || ""} ${text}`)) || "");
    const snapHead = extractSnapshotHead(text);

    if (evmHash) {
      const hit = await probeEvmTxParallel(evmHash, chainHint);
      if (!hit) {
        return {
          direct: true,
          reason: `Transfer ${evmHash} was not found on queried EVM networks (verified: false).`,
          confidence: 0.9,
          fields: { verified: false, tx_hash: evmHash },
        };
      }

      const rcpt = hit.rcpt || await evmRace(hit.ck, "eth_getTransactionReceipt", [evmHash]);
      const blockHex = rcpt?.blockNumber || hit.tx.blockNumber;
      const blkObj = blockHex ? await evmRace(hit.ck, "eth_getBlockByNumber", [blockHex, false]) : null;

      const ok = rcpt ? BigInt(rcpt.status ?? "0x1") === 1n : false;
      const blk = blockHex ? Number(BigInt(blockHex)) : null;
      const gasUsed = rcpt?.gasUsed ? BigInt(rcpt.gasUsed) : null;
      const effGasPrice = rcpt?.effectiveGasPrice ? BigInt(rcpt.effectiveGasPrice) : (hit.tx.gasPrice ? BigInt(hit.tx.gasPrice) : null);
      const baseFee = blkObj?.baseFeePerGas ? BigInt(blkObj.baseFeePerGas) : null;
      const baseFeeBurnWei = gasUsed !== null && baseFee !== null ? gasUsed * baseFee : null;
      const txFeeWei = gasUsed !== null && effGasPrice !== null ? gasUsed * effGasPrice : null;
      const nonce = hit.tx.nonce !== undefined ? Number(BigInt(hit.tx.nonce)) : null;
      const txIndex = rcpt?.transactionIndex !== undefined ? Number(BigInt(rcpt.transactionIndex)) : null;
      const confirmations = snapHead && blk && snapHead >= blk ? snapHead - blk + 1 : null;

      const feeNotes = [];
      if (gasUsed !== null) feeNotes.push(`gas used ${fmtInt(Number(gasUsed))}`);
      if (baseFee !== null) feeNotes.push(`base fee ${formatUnitsExact(baseFee, 9)} gwei`);
      if (baseFeeBurnWei !== null) feeNotes.push(`base fee burn ${formatUnitsExact(baseFeeBurnWei, 18)} ETH`);
      if (txFeeWei !== null) feeNotes.push(`total fee ${formatUnitsExact(txFeeWei, 18)} ETH`);
      if (confirmations !== null) feeNotes.push(`${confirmations} confirmations at head ${snapHead}`);
      const feeSuffix = feeNotes.length ? ` (${feeNotes.join(", ")})` : "";

      const xferLog = (rcpt?.logs || []).find((l) => l.topics?.[0] === TRANSFER_SIG && l.topics.length >= 3);
      const askNativeOnly = /\bnative\s+value\b|\bETH\b[^.?]{0,30}\btransfer|\bgas\s+used\b|\bbase\s+fee\s+burn\b/i.test(text);

      if (xferLog && !askNativeOnly) {
        const fromA = "0x" + xferLog.topics[1].slice(26);
        const toA = "0x" + xferLog.topics[2].slice(26);
        const rawAmt = BigInt(xferLog.data && xferLog.data !== "0x" ? xferLog.data.slice(0, 66) : "0x0");
        const [decHex, symHex] = await Promise.all([
          evmRace(hit.ck, "eth_call", [{ to: xferLog.address, data: "0x313ce567" }, "latest"], 2500),
          evmRace(hit.ck, "eth_call", [{ to: xferLog.address, data: "0x95d89b41" }, "latest"], 2500),
        ]);
        const dec = decHex ? Number(BigInt(decHex)) : 18;
        const sym = decodeAbiSymbol(symHex) || "ERC20";
        const amtStr = formatUnitsExact(rawAmt, dec);
        const amtNum = Number(amtStr);
        const reason = `${hit.ck} transaction ${evmHash} is ${ok ? "confirmed" : "reverted"} in block ${blk} (verified: ${ok}): transferred ${amtStr} ${sym} (contract ${xferLog.address}) from ${fromA} to ${toA}${feeSuffix}.`;
        return {
          direct: true,
          reason,
          confidence: 0.98,
          sources: [EVM_RPCS[hit.ck][0]],
          fields: { verified: ok, tx_hash: evmHash, from: fromA, to: toA, amount: Number.isFinite(amtNum) ? Number(amtNum.toFixed(6)) : 0, symbol: sym },
          extra: {
            chain: hit.ck,
            block_number: blk,
            contract_address: xferLog.address,
            amount_exact: amtStr,
            ...(gasUsed !== null ? { gas_used: Number(gasUsed) } : {}),
            ...(baseFee !== null ? { base_fee_gwei: formatUnitsExact(baseFee, 9) } : {}),
            ...(baseFeeBurnWei !== null ? { base_fee_burn_eth: formatUnitsExact(baseFeeBurnWei, 18) } : {}),
            ...(txFeeWei !== null ? { tx_fee_eth: formatUnitsExact(txFeeWei, 18) } : {}),
            ...(confirmations !== null ? { confirmations } : {}),
          },
        };
      }

      const valueWei = BigInt(hit.tx.value || "0x0");
      const nativeExact = formatUnitsExact(valueWei, 18);
      const nativeNum = Number(nativeExact);
      const sym = hit.ck === "polygon" ? "POL" : hit.ck === "bsc" ? "BNB" : hit.ck === "avalanche" ? "AVAX" : "ETH";
      const reason = `${hit.ck} transaction ${evmHash} is ${ok ? "confirmed" : "reverted"} in block ${blk} (verified: ${ok}): sent ${nativeExact} ${sym} (${valueWei.toString()} wei) from ${hit.tx.from} to ${hit.tx.to || "contract"}${feeSuffix}.`;
      return {
        direct: true,
        reason,
        confidence: 0.98,
        sources: [EVM_RPCS[hit.ck][0]],
        fields: { verified: ok, tx_hash: evmHash, from: hit.tx.from, to: hit.tx.to || "", amount: Number.isFinite(nativeNum) ? nativeNum : 0, symbol: sym },
        extra: {
          chain: hit.ck,
          block_number: blk,
          value_wei: valueWei.toString(),
          amount_exact: nativeExact,
          ...(nonce !== null ? { nonce } : {}),
          ...(txIndex !== null ? { tx_index: txIndex } : {}),
          ...(gasUsed !== null ? { gas_used: Number(gasUsed) } : {}),
          ...(baseFee !== null ? { base_fee_gwei: formatUnitsExact(baseFee, 9) } : {}),
          ...(baseFeeBurnWei !== null ? { base_fee_burn_eth: formatUnitsExact(baseFeeBurnWei, 18) } : {}),
          ...(txFeeWei !== null ? { tx_fee_eth: formatUnitsExact(txFeeWei, 18) } : {}),
          ...(confirmations !== null ? { confirmations } : {}),
        },
      };
    }

    // Bitcoin fast path via mempool.space
    const btcTx = /\b([0-9a-fA-F]{64})\b/.exec(text)?.[1]?.toLowerCase();
    if (btcTx) {
      const d = await getJson(`https://mempool.space/api/tx/${btcTx}`, { timeout: 5500, retries: 0 }).catch(() => null);
      if (d) {
        const conf = Boolean(d.status?.confirmed);
        const blkH = d.status?.block_height ?? null;
        const sats = (d.vout || []).reduce((a, o) => a + Number(o.value || 0), 0);
        const btc = Number((sats / 1e8).toFixed(8));
        const feeSats = Number(d.fee || 0);
        const vsize = d.weight ? Math.floor((Number(d.weight) + 3) / 4) : (d.size || null);
        const feeRate = vsize ? Number((feeSats / vsize).toFixed(2)) : null;
        const confirmations = snapHead && blkH && snapHead >= blkH ? snapHead - blkH + 1 : null;
        const fromAddr = d.vin?.[0]?.prevout?.scriptpubkey_address || "";
        const toAddr = d.vout?.[0]?.scriptpubkey_address || "";
        const reason = `Bitcoin transaction ${btcTx} is ${conf ? `confirmed in block ${blkH}` : "unconfirmed in mempool"} (verified: ${conf}), transferring ${btc} BTC (${sats} sats) from ${fromAddr || "coinbase/input"} to ${toAddr || "output"}, fee ${feeSats} sats${vsize ? ` (${feeRate} sat/vB across ${vsize} vB)` : ""}${confirmations !== null ? `, ${confirmations} confirmations at head ${snapHead}` : ""}.`;
        return {
          direct: true,
          reason,
          confidence: 0.98,
          sources: [`https://mempool.space/tx/${btcTx}`],
          fields: { verified: conf, tx_hash: btcTx, from: fromAddr, to: toAddr, amount: btc, symbol: "BTC" },
          extra: {
            chain: "bitcoin",
            block_height: blkH,
            block_hash: d.status?.block_hash || null,
            fee_sats: feeSats,
            vsize,
            fee_rate_sat_vb: feeRate,
            ...(confirmations !== null ? { confirmations } : {}),
          },
        };
      }
    }

    // Solana fast path via JSON-RPC getTransaction
    const solSig = /\b([1-9A-HJ-NP-Za-km-z]{86,90})\b/.exec(text)?.[1];
    if (solSig) {
      let solRes = null;
      try {
        solRes = await Promise.any(
          SOLANA_RPCS.map((u) =>
            postJson(u, { jsonrpc: "2.0", id: 1, method: "getTransaction", params: [solSig, { encoding: "jsonParsed", maxSupportedTransactionVersion: 0 }] }, { timeout: 4500 })
              .then((r) => { if (r?.result) return r.result; throw new Error("empty_sol"); }),
          ),
        );
      } catch { /* fall through */ }
      if (solRes) {
        const ok = solRes.meta?.err === null;
        const slot = solRes.slot ?? null;
        const feeLamports = Number(solRes.meta?.fee || 0);
        const ixList = solRes.transaction?.message?.instructions || [];
        const sysXfer = ixList.find((ix) => ix?.parsed?.type === "transfer" && ix?.parsed?.info?.lamports);
        const splXfer = ixList.find((ix) => (ix?.parsed?.type === "transfer" || ix?.parsed?.type === "transferChecked") && ix?.parsed?.info?.tokenAmount);
        let fromA = "", toA = "", amt = 0, sym = "SOL";
        if (splXfer) {
          fromA = splXfer.parsed.info.source || splXfer.parsed.info.authority || "";
          toA = splXfer.parsed.info.destination || "";
          amt = Number(splXfer.parsed.info.tokenAmount.uiAmount || 0);
          sym = "SPL";
        } else if (sysXfer) {
          fromA = sysXfer.parsed.info.source || "";
          toA = sysXfer.parsed.info.destination || "";
          amt = Number((Number(sysXfer.parsed.info.lamports) / 1e9).toFixed(9));
        } else {
          const keys = solRes.transaction?.message?.accountKeys || [];
          fromA = typeof keys[0] === "string" ? keys[0] : (keys[0]?.pubkey || "");
          toA = typeof keys[1] === "string" ? keys[1] : (keys[1]?.pubkey || "");
          const pre = solRes.meta?.preBalances?.[0] ?? 0;
          const post = solRes.meta?.postBalances?.[0] ?? 0;
          amt = Number((Math.max(0, pre - post - feeLamports) / 1e9).toFixed(9));
        }
        const reason = `Solana transaction ${solSig} is ${ok ? "confirmed" : "failed"} in slot ${slot} (verified: ${ok}): transferred ${amt} ${sym} from ${fromA} to ${toA}, fee ${feeLamports} lamports.`;
        return {
          direct: true,
          reason,
          confidence: 0.97,
          sources: [SOLANA_RPCS[0]],
          fields: { verified: ok, tx_hash: solSig, from: fromA, to: toA, amount: amt, symbol: sym },
          extra: { chain: "solana", slot, fee_lamports: feeLamports },
        };
      }
    }

    return { facts: [] };
  },
});

// ============================================================================
// 8. TRANSACTION_RISK_GENERAL (/tx-risk -> asuraproof-tx-risk)
// Canonical REQ: transaction | Canonical RES: risk_level (LOW|MEDIUM|HIGH|CRITICAL), risk_score (0..1), signals, summary
// ============================================================================
async function loadOfacAndScamAddresses() {
  return cached("ap:ofacscam", 3600e3 * 4, async () => {
    const [ofac, scam] = await Promise.all([
      getText("https://raw.githubusercontent.com/0xB10C/ofac-sanctioned-digital-currency-addresses/lists/sanctioned_addresses_ETH.txt", { timeout: 7000 }).catch(() => ""),
      getText("https://raw.githubusercontent.com/scamsniffer/scam-database/main/blacklist/address.json", { timeout: 7500 }).catch(() => ""),
    ]);
    const ofacSet = new Set(ofac.split(/\r?\n/).map((s) => s.trim().toLowerCase()).filter(Boolean));
    const scamSet = new Set();
    if (scam) {
      try { for (const a of JSON.parse(scam)) scamSet.add(String(a).toLowerCase()); } catch { /* skip */ }
    }
    return { ofacSet, scamSet };
  });
}

function scoreToLevel(s) {
  return s >= 0.85 ? "CRITICAL" : s >= 0.6 ? "HIGH" : s >= 0.3 ? "MEDIUM" : "LOW";
}

export const txRisk = defineMiner({
  intent: "TRANSACTION_RISK",
  params: ["transaction", "tx_hash"],
  persona: "a Web3 transaction security firewall screening calldata, unlimited approvals, Permit2 signatures, ScamSniffer drainers and OFAC sanctions",
  guide: "Lead with `risk_level` (`LOW`, `MEDIUM`, `HIGH` or `CRITICAL`) and calibrated `risk_score` (0 to 1: <0.30 LOW, 0.30-0.59 MEDIUM, 0.60-0.84 HIGH, >=0.85 CRITICAL), citing concrete `signals`.",
  fields: [
    E("risk_level", ["LOW", "MEDIUM", "HIGH", "CRITICAL"]),
    N("risk_score", "0 to 1"),
    L("signals"),
    S("summary"),
  ],
  words: 105,
  deadline: 15000,
  async run(input) {
    const text = `${input.params.transaction || input.params.tx_hash || ""}\n${input.text}`;
    const addrs = findAddresses(text).map((a) => a.toLowerCase());
    const txHash = /\b(0x[0-9a-fA-F]{64})\b/.exec(text)?.[1]?.toLowerCase();
    const lists = await loadOfacAndScamAddresses().catch(() => ({ ofacSet: new Set(), scamSet: new Set() }));

    const signals = [], facts = [];
    let minScore = 0;

    if (txHash) {
      const tx = await evmCall("ethereum", "eth_getTransactionByHash", [txHash]);
      if (tx) {
        if (tx.from) addrs.push(tx.from.toLowerCase());
        if (tx.to) addrs.push(tx.to.toLowerCase());
        const sel = (tx.input || "").slice(0, 10).toLowerCase();
        if (sel === "0x095ea7b3" && /f{40}/i.test(tx.input || "")) {
          signals.push("Unlimited ERC-20 approve(MAX_UINT256) calldata (0x095ea7b3)");
          minScore = Math.max(minScore, 0.65);
        } else if (sel === "0xa22cb465") {
          signals.push("NFT setApprovalForAll operator grant (0xa22cb465)");
          minScore = Math.max(minScore, 0.65);
        }
        facts.push(`Fetched Ethereum tx ${txHash}: from=${tx.from}, to=${tx.to}, selector=${sel}, valueWei=${BigInt(tx.value || "0x0").toString()}.`);
      }
    }

    for (const a of [...new Set(addrs)]) {
      if (lists.ofacSet.has(a)) {
        signals.push(`OFAC SDN sanctioned address ${a}`);
        minScore = Math.max(minScore, 0.98);
      }
      if (lists.scamSet.has(a)) {
        signals.push(`ScamSniffer blacklisted drainer/phishing address ${a}`);
        minScore = Math.max(minScore, 0.92);
      }
    }

    if (/0x095ea7b3[\s\S]*f{40}|unlimited\s+approval|MAX_UINT256|setApprovalForAll.*true|PermitSingle|PermitBatch|tornado\s+cash|mixer|drainer/i.test(text)) {
      signals.push("High-risk unlimited token approval, Permit signature or mixer pattern in transaction");
      minScore = Math.max(minScore, 0.72);
    }

    if (signals.length) {
      facts.push(`Deterministic risk checks matched: ${signals.join("; ")} (minimum risk_score=${minScore}).`);
    } else if (addrs.length) {
      facts.push(`Screened ${addrs.length} address(es) against OFAC SDN and ScamSniffer blacklists: 0 hits.`);
    }

    return {
      facts,
      fields: minScore >= 0.30 ? { risk_level: scoreToLevel(minScore), risk_score: minScore, signals } : (signals.length ? { signals } : {}),
    };
  },
  finish(out) {
    const s = Math.max(0, Math.min(1, Number(out.risk_score ?? 0.15)));
    out.risk_score = Number(s.toFixed(4));
    out.risk_level = scoreToLevel(out.risk_score);
    out.verdict = out.risk_level;
    if (!Array.isArray(out.signals)) out.signals = [];
  },
});

// ============================================================================
// 9. FRAUD_DETECTION_GENERAL (/fraud-detector -> asuraproof-fraud-detector)
// Canonical REQ: subject | Canonical RES: subject, verdict (FRAUD|LIKELY_FRAUD|SUSPICIOUS|LEGITIMATE|INCONCLUSIVE|LOW|ELEVATED|HIGH), risk_score (SCORED 0..1), signals, summary
// ============================================================================
export const fraudDetector = defineMiner({
  intent: "FRAUD_DETECTION",
  params: ["subject"],
  persona: "a financial-crime and cyber-fraud investigator scoring entities, wallets, domains, cards and payment scenarios",
  guide: "Set `verdict` to `FRAUD` (>=0.85), `LIKELY_FRAUD` (0.65-0.84), `SUSPICIOUS` (0.35-0.64), `LEGITIMATE` (<0.20) or `INCONCLUSIVE` (0.20-0.34), with calibrated `risk_score` in [0, 1] and concrete `signals`.",
  fields: [
    S("subject"),
    E("verdict", ["FRAUD", "LIKELY_FRAUD", "SUSPICIOUS", "LEGITIMATE", "INCONCLUSIVE", "LOW", "ELEVATED", "HIGH"]),
    N("risk_score", "0 to 1"),
    L("signals"),
    S("summary"),
  ],
  words: 105,
  deadline: 15000,
  async run(input) {
    const subj = String(input.params.subject || "").trim();
    const text = `${subj}\n${input.text}`.trim();
    const signals = [], facts = [];
    let score = 0;

    const addrs = findAddresses(text).map((a) => a.toLowerCase());
    const doms = findDomains(text).slice(0, 2);

    const [lists, opTxt, rdapList] = await Promise.all([
      addrs.length ? loadOfacAndScamAddresses().catch(() => ({ ofacSet: new Set(), scamSet: new Set() })) : { ofacSet: new Set(), scamSet: new Set() },
      doms.length ? cached("ap:openphish", 1800e3, () => getText("https://openphish.com/feed.txt", { timeout: 3000 })).catch(() => "") : "",
      Promise.all(doms.map((d) => cached(`ap:rdap:${d}`, 3600e3, () => getJson(`https://rdap.org/domain/${d}`, { timeout: 2500, retries: 0 })).catch(() => null))),
    ]);

    for (const a of addrs) {
      if (lists.ofacSet.has(a)) { signals.push(`OFAC SDN sanctioned address ${a}`); score = Math.max(score, 0.98); }
      if (lists.scamSet.has(a)) { signals.push(`ScamSniffer blacklisted scam address ${a}`); score = Math.max(score, 0.92); }
    }

    for (let i = 0; i < doms.length; i++) {
      const d = doms[i];
      if (opTxt && opTxt.toLowerCase().includes(d)) {
        signals.push(`Domain ${d} listed in active OpenPhish feed`);
        score = Math.max(score, 0.94);
      }
      const rdap = rdapList[i];
      const regEvt = rdap?.events?.find((e) => /registration/i.test(e.eventAction))?.eventDate;
      if (regEvt) {
        const days = Math.floor((Date.now() - Date.parse(regEvt)) / 86400e3);
        facts.push(`RDAP domain ${d} registered ${regEvt.slice(0, 10)} (${days} days old).`);
        if (days >= 0 && days < 21) { signals.push(`Newly registered domain (${days} days old)`); score = Math.max(score, 0.68); }
      }
    }

    // Luhn check on 13-19 digit card numbers if present
    const cardM = /\b(?:\d[ -]?){13,19}\b/.exec(text);
    if (cardM && /\b(card|pan|visa|mastercard|amex|cvv|bin)\b/i.test(text)) {
      const digits = cardM[0].replace(/\D/g, "");
      if (digits.length >= 13 && digits.length <= 19) {
        let sum = 0, alt = false;
        for (let i = digits.length - 1; i >= 0; i--) {
          let n = Number(digits[i]);
          if (alt) { n *= 2; if (n > 9) n -= 9; }
          sum += n; alt = !alt;
        }
        const okLuhn = sum % 10 === 0;
        facts.push(`Payment card PAN (${digits.length} digits): Luhn checksum ${okLuhn ? "VALID" : "INVALID"}.`);
        if (!okLuhn) { signals.push("Invalid Luhn payment card checksum"); score = Math.max(score, 0.75); }
      }
    }

    if (/\b(?:3\s+countries|impossible\s+travel|tor\s+exit|vpn\s+proxy|cvv\s+mismatch|avs\s+mismatch|stolen\s+card|card\s+testing|chargeback|account\s+takeover|sim\s+swap)\b/i.test(text)) {
      signals.push("Behavioral velocity, impossible-travel or authentication-mismatch indicator");
      score = Math.max(score, 0.78);
    }

    if (signals.length) facts.push(`Live fraud indicators matched: ${signals.join("; ")}.`);
    const detVerdict = score >= 0.85 ? "FRAUD" : score >= 0.65 ? "LIKELY_FRAUD" : score >= 0.35 ? "SUSPICIOUS" : "LEGITIMATE";
    return {
      facts,
      fields: {
        subject: subj || addrs[0] || doms[0] || clip(input.text, 70),
        ...(score >= 0.35 ? { verdict: detVerdict, risk_score: score, signals } : signals.length ? { signals } : {}),
      },
    };
  },
  finish(out) {
    if (out.risk_score !== undefined) {
      out.risk_score = Number(Math.max(0, Math.min(1, out.risk_score)).toFixed(4));
    } else {
      out.risk_score = { FRAUD: 0.92, HIGH: 0.85, LIKELY_FRAUD: 0.75, ELEVATED: 0.58, SUSPICIOUS: 0.50, INCONCLUSIVE: 0.30, LOW: 0.12, LEGITIMATE: 0.08 }[out.verdict] ?? 0.25;
    }
    if (!out.verdict) {
      out.verdict = out.risk_score >= 0.85 ? "FRAUD" : out.risk_score >= 0.65 ? "LIKELY_FRAUD" : out.risk_score >= 0.35 ? "SUSPICIOUS" : "LEGITIMATE";
    }
    if (!Array.isArray(out.signals)) out.signals = [];
  },
});

// ============================================================================
// 10. REGRESSION_VERIFY_GENERAL (/regression-check -> asuraproof-regression-check)
// Canonical REQ: change | Canonical RES: regression_found (SCORED bool), verdict (pass|fail|inconclusive), failing_tests, summary
// ============================================================================
async function test262Leaves(sha, pth, budget) {
  const node = await cached(`ap:t262:${sha}:${pth}`, 3600e3 * 4, () => getJson(`https://raw.githubusercontent.com/test262-fyi/data/${sha}/${pth}.json`, { timeout: 8000, retries: 0 }));
  const out = [], subs = [];
  for (const [k, v] of Object.entries(node.files || {})) {
    if (/\.js$/.test(k)) out.push({ path: k, ...v });
    else if (budget.left > 0) {
      budget.left--;
      subs.push(test262Leaves(sha, k, budget).catch(() => [{ path: k, ...v }]));
    } else {
      out.push({ path: k, ...v });
    }
  }
  for (const s of await Promise.all(subs)) out.push(...s);
  return out;
}

export const regressionCheck = defineMiner({
  intent: "REGRESSION_VERIFY",
  params: ["change"],
  persona: "a release-engineering and QA verification lead comparing baseline vs target test suites, CI builds and test262 engine snapshots",
  guide: "Set `regression_found` to `true` and `verdict` to `fail` when any test passing on the baseline fails on the target (or latency/error budgets regress beyond threshold), `false` / `pass` when pass coverage is retained, and `inconclusive` only when no comparison evidence exists.",
  fields: [
    B("regression_found", "whether at least one baseline-passing test or check regressed"),
    E("verdict", ["pass", "fail", "inconclusive"]),
    L("failing_tests"),
    S("summary"),
  ],
  words: 110,
  deadline: 18000,
  async run(input) {
    const text = `${input.params.change || ""}\n${input.text}`.trim();
    const shaM = /test262-fyi\/data\x40([0-9a-f]{7,40})/i.exec(text);
    const engM = /\b([a-z][a-z0-9_]*)\s+v?[\d][\w.+-]*\s*(?:->|\u2192|to|vs\.?|versus)\s*([a-z][a-z0-9_]*)\s+v?[\d][\w.+-]*/i.exec(text);
    const pathM = /\b((?:built-ins|language|annexB|intl402|staging|harness)(?:\/[\w.\-]+)*)/.exec(text);

    if (shaM && engM && pathM) {
      let fullSha = shaM[1];
      if (fullSha.length < 40) {
        const cm = await getJson(`https://api.github.com/repos/test262-fyi/data/commits/${fullSha}`, { timeout: 6000, retries: 0 }).catch(() => null);
        if (cm?.sha) fullSha = cm.sha;
      }
      const cleanPath = pathM[1].replace(/[.,;:)]+$/, "").replace(/\.js$/, "").replace(/\/$/, "");
      const list = await test262Leaves(fullSha, cleanPath, { left: 50 }).catch(() => null);
      if (list?.length) {
        const base = engM[1].toLowerCase(), target = engM[2].toLowerCase();
        const passes = (x, e) => (x.engines?.[e] ?? 0) >= x.total && x.total > 0;
        const lost = list.filter((x) => passes(x, base) && !passes(x, target));
        const basePass = list.filter((x) => passes(x, base)).length;
        const targPass = list.filter((x) => passes(x, target)).length;
        const reg = lost.length > 0;
        const summary = reg
          ? `Regression detected (${lost.length} file(s) lost passing status from ${base} ${basePass}/${list.length} to ${target} ${targPass}/${list.length} in ${cleanPath}): ${lost.slice(0, 8).map((x) => x.path).join(", ")}.`
          : `No regression between ${base} (${basePass}/${list.length} passing) and ${target} (${targPass}/${list.length} passing) under ${cleanPath} at commit ${fullSha.slice(0, 8)}.`;
        return {
          direct: true, reason: summary, confidence: 0.98,
          sources: [`https://github.com/test262-fyi/data/tree/${fullSha}`],
          fields: { regression_found: reg, verdict: reg ? "fail" : "pass", failing_tests: lost.slice(0, 25).map((x) => x.path), summary },
        };
      }
    }

    return { facts: [] };
  },
  finish(out) {
    if (out.verdict === "fail") out.regression_found = true;
    else if (out.verdict === "pass") out.regression_found = false;
    else if (typeof out.regression_found === "boolean" && !out.verdict) out.verdict = out.regression_found ? "fail" : "pass";
    if (!Array.isArray(out.failing_tests)) out.failing_tests = [];
  },
});
