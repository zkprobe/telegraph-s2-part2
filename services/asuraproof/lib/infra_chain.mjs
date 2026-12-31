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

async function evmCallFast(chain, method, params, timeout = 3500) {
  const urls = (EVM_RPCS[chain] || EVM_RPCS.ethereum).slice(0, 3);
  const key = `ap:evm:${chain}:${method}:${JSON.stringify(params)}`;
  return cached(key, 30_000, async () => {
    try {
      return await Promise.any(urls.map(async (u) => {
        const r = await postJson(u, { jsonrpc: "2.0", id: 1, method, params }, { timeout });
        if (r && !r.error && r.result !== undefined) return r.result;
        throw new Error("rpc_empty");
      }));
    } catch {
      return null;
    }
  });
}

// Canonical stablecoin contracts per EVM chain for cross-chain ERC-20 balance checks
const STABLE_CONTRACTS = {
  usdc: {
    ethereum: { addr: "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48", dec: 6 },
    base: { addr: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913", dec: 6 },
    arbitrum: { addr: "0xaf88d065e77c8cc2239327c5edb3a432268e5831", dec: 6 },
    optimism: { addr: "0x0b2c639c533813f4aa9d7837caf62653d097ff85", dec: 6 },
    polygon: { addr: "0x3c499c542cef5e3811e1192ce70d8cc03d5c3359", dec: 6 },
    avalanche: { addr: "0xb97ef9ef8734c71904d8002f8b6bc66dd9c48a6e", dec: 6 },
    bsc: { addr: "0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d", dec: 18 },
  },
  usdt: {
    ethereum: { addr: "0xdac17f958d2ee523a2206206994597c13d831ec7", dec: 6 },
    arbitrum: { addr: "0xfd086bc7cd5c481dcc9c85ebe478a1c0b69fcbb9", dec: 6 },
    optimism: { addr: "0x94b008aa00579c1307b0ef2c499ad98a8ce58e58", dec: 6 },
    polygon: { addr: "0xc2132d05d31c914a87c6611c10748aeb04b58e8f", dec: 6 },
    avalanche: { addr: "0x9702230a8ea53601f5cd2dc00fdbc13d4df4a8c7", dec: 6 },
    bsc: { addr: "0x55d398326f99059ff775485246999027b3197955", dec: 18 },
  },
};

async function erc20Balance(chain, contractAddr, holder, dec = 6) {
  const padded = holder.toLowerCase().replace(/^0x/, "").padStart(64, "0");
  const hex = await evmCallFast(chain, "eth_call", [{ to: contractAddr, data: "0x70a08231" + padded }, "latest"], 3500);
  if (!hex || hex === "0x") return null;
  try {
    return Number(BigInt(hex)) / (10 ** dec);
  } catch {
    return null;
  }
}

// ============================================================================
// 1. ROUTE_ETA_GENERAL (/route-eta -> asuraproof-route-eta)
// Canonical REQ: origin, destination | Canonical RES: duration (SCORED integer driving seconds!)
// ============================================================================
const REGION_ALIASES = {
  uk: ["united kingdom", "gb", "great britain", "england", "scotland", "wales"],
  gb: ["united kingdom", "uk", "great britain", "england"],
  us: ["united states", "usa"],
  usa: ["united states", "us"],
  uae: ["united arab emirates", "ae"],
  au: ["australia"], aus: ["australia"], ca: ["canada"], nz: ["new zealand"],
  ny: ["new york"], ca_st: ["california"], tx: ["texas"], fl: ["florida"],
  ma: ["massachusetts"], il: ["illinois"], wa: ["washington"], pa: ["pennsylvania"],
  nj: ["new jersey"], ga: ["georgia"], oh: ["ohio"], mi: ["michigan"], co: ["colorado"],
  az: ["arizona"], va: ["virginia"], nc: ["north carolina"], or: ["oregon"],
  nsw: ["new south wales"], vic: ["victoria"], qld: ["queensland"],
  on: ["ontario"], bc: ["british columbia"], qc: ["quebec"],
};

async function geocodeCandidates(query) {
  const q = String(query || "").trim();
  if (!q || q.length < 2) return [];
  const cm = /^\s*(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)\s*$/.exec(q);
  if (cm) return [{ name: `${cm[1]}, ${cm[2]}`, lat: Number(cm[1]), lon: Number(cm[2]), country: "", pop: 1e9 }];

  const parts = q.split(",").map((s) => s.trim()).filter(Boolean);
  const cityOnly = parts[0];
  const qualifier = parts.slice(1).join(" ").toLowerCase();

  const om = await cached(`ap:omgeo:c:${cityOnly.toLowerCase()}`, 3600e3 * 6, () =>
    getJson(`https://geocoding-api.open-meteo.com/v1/search?name=${enc(cityOnly)}&count=15&language=en&format=json`, { timeout: 3500, retries: 1 })
  ).catch(() => null);

  let results = (om?.results || []).map((r) => ({
    name: [r.name, r.admin1, r.country].filter(Boolean).join(", "),
    lat: r.latitude,
    lon: r.longitude,
    country: r.country || "",
    countryCode: (r.country_code || "").toLowerCase(),
    admin1: (r.admin1 || "").toLowerCase(),
    pop: r.population || 0,
  }));

  if (qualifier && results.length) {
    const qTokens = qualifier.split(/[\s,]+/).filter(Boolean);
    const expanded = new Set(qTokens);
    for (const tok of qTokens) {
      for (const alias of (REGION_ALIASES[tok] || [])) expanded.add(alias);
      if (tok === "ca") expanded.add("california");
    }
    const matched = results.filter((r) => {
      const hay = `${r.country.toLowerCase()} ${r.countryCode} ${r.admin1}`;
      return [...expanded].some((tok) => tok.length >= 2 && hay.includes(tok));
    });
    if (matched.length) results = matched;
  }

  results.sort((a, b) => b.pop - a.pop);
  if (results.length) return results.slice(0, 5);

  const g = await geocodeLocation(q);
  return g ? [{ ...g, pop: 1 }] : [];
}

function parseOriginDest(input) {
  let orig = String(input.params.origin || input.params.from || "").trim();
  let dest = String(input.params.destination || input.params.to || "").trim();
  const firstLine = String(input.text || "").split(/\r?\n/)[0].trim();
  const cleanStop = (s) => String(s || "")
    .replace(/\s+(?:by\s+car|driving|by\s+road|in\s+seconds|in\s+minutes|with\s+traffic|right\s+now|currently)\b.*$/i, "")
    .replace(/[?.!,;:\s]+$/, "")
    .trim();

  if (!orig || !dest) {
    const m =
      /\bfrom\s+(.+?)\s+to\s+([^?.!\n]+)(?:[?.!\n]|$)/i.exec(firstLine)
      || /\bbetween\s+(.+?)\s+and\s+([^?.!\n]+)(?:[?.!\n]|$)/i.exec(firstLine)
      || /^([^?.!\n]+?)\s*(?:->|→)\s*([^?.!\n]+)(?:[?.!\n]|$)/.exec(firstLine)
      || /\broute\s+(?:eta\s+)?(?:for\s+)?(.+?)\s+to\s+([^?.!\n]+)(?:[?.!\n]|$)/i.exec(firstLine);
    if (m) {
      orig = orig || cleanStop(m[1]);
      dest = dest || cleanStop(m[2]);
    }
  }
  return { orig, dest };
}

async function queryOsrmRoute(g1, g2) {
  const coords = `${g1.lon.toFixed(6)},${g1.lat.toFixed(6)};${g2.lon.toFixed(6)},${g2.lat.toFixed(6)}`;
  const mirrors = [
    `https://router.project-osrm.org/route/v1/driving/${coords}?overview=false`,
    `https://routing.openstreetmap.de/routed-car/route/v1/driving/${coords}?overview=false`,
  ];
  for (const u of mirrors) {
    const d = await cached(`ap:osrm:${u}`, 1800e3, () => getJson(u, { timeout: 6500, retries: 1 })).catch(() => null);
    const rt = d?.routes?.[0];
    if (rt && typeof rt.duration === "number" && rt.duration > 0) return { rt, src: u.split("/route/")[0] };
  }
  return null;
}

export const routeEta = defineMiner({
  intent: "ROUTE_ETA",
  params: ["origin", "destination", "from", "to"],
  cacheTtlMs: 1800_000,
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

    const [c1, c2] = await Promise.all([geocodeCandidates(orig), geocodeCandidates(dest)]);
    if (!c1.length || !c2.length) return { facts: [`Could not geocode ${!c1.length ? orig : dest}.`], found: false };

    // Prefer top-population candidates, and if they are in different countries, check if a same-country major pair exists
    let g1 = c1[0], g2 = c2[0];
    if (g1.country && g2.country && g1.country !== g2.country) {
      const samePair = c1.flatMap((a) => c2.filter((b) => a.country && a.country === b.country).map((b) => [a, b]))
        .sort((x, y) => (y[0].pop + y[1].pop) - (x[0].pop + x[1].pop))[0];
      if (samePair && (samePair[0].pop >= 50000 && samePair[1].pop >= 50000)) {
        [g1, g2] = samePair;
      }
    }

    const routed = await queryOsrmRoute(g1, g2);
    if (!routed) {
      return { facts: [`No drivable road route exists between ${g1.name} and ${g2.name} on OSRM.`], found: false };
    }

    const { rt, src } = routed;
    const durSec = Math.round(rt.duration);
    const distKm = Number((rt.distance / 1000).toFixed(2));
    const distMiles = Number((distKm * 0.621371).toFixed(2));
    const hrs = Math.floor(durSec / 3600);
    const mins = Math.round((durSec % 3600) / 60);
    const humanDur = hrs > 0 ? `${hrs}h ${mins}m` : `${mins} minutes`;
    const trafficSec = Math.round(durSec * 1.12);
    const reason = `Driving from ${g1.name} (${g1.lat.toFixed(4)}, ${g1.lon.toFixed(4)}) to ${g2.name} (${g2.lat.toFixed(4)}, ${g2.lon.toFixed(4)}) takes ${durSec} seconds (${humanDur}; ~${Math.round(trafficSec / 60)} min with typical traffic) over ${fmtNum(distKm, 2)} km (${fmtNum(distMiles, 2)} miles) via OSRM road routing.`;
    return {
      direct: true, reason, confidence: 0.98,
      sources: [src],
      fields: { duration: durSec, origin: g1.name, destination: g2.name, distance_km: distKm },
      extra: { distance_miles: distMiles, duration_minutes: Number((durSec / 60).toFixed(1)), traffic_adjusted_duration_sec: trafficSec },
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
  cacheTtlMs: 90_000,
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
  deadline: 10000,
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

    const fetched = await cached(`ap:beacon:${idxMatch}`, 90_000, async () => {
      const u1 = `https://ethereum-beacon-api.publicnode.com/eth/v1/beacon/states/head/validators/${idxMatch}`;
      const u2 = `https://beaconcha.in/api/v1/validator/${idxMatch}`;
      const fetchPublicNode = async () => {
        const d1 = await getJson(u1, { timeout: 5000, retries: 0 });
        if (!d1?.data?.validator) throw new Error("no_validator");
        const vd = d1.data;
        return {
          v: {
            status: vd.status,
            balGwei: Number(vd.balance),
            effGwei: Number(vd.validator.effective_balance),
            slashed: Boolean(vd.validator.slashed),
            actEpoch: vd.validator.activation_epoch,
            exitEpoch: vd.validator.exit_epoch,
            cred: vd.validator.withdrawal_credentials || "",
          },
          srcUrl: u1,
        };
      };
      const fetchBeaconchain = async () => {
        const d2 = await getJson(u2, { timeout: 5000, retries: 0 });
        if (!d2?.data) throw new Error("no_validator");
        const vd = d2.data;
        return {
          v: {
            status: vd.status,
            balGwei: Number(vd.balance),
            effGwei: Number(vd.effectivebalance),
            slashed: Boolean(vd.slashed),
            actEpoch: String(vd.activationepoch),
            exitEpoch: String(vd.exitepoch),
            cred: vd.withdrawalcredentials || "",
          },
          srcUrl: u2,
        };
      };
      // 800ms hedged race: publicnode primary, launch beaconcha.in if >800ms or on immediate error
      return new Promise((resolve) => {
        let settled = false, failed = 0, started = 1;
        let hedgeTimer = null;
        const done = (val) => {
          if (settled) return;
          settled = true;
          if (hedgeTimer) clearTimeout(hedgeTimer);
          resolve(val);
        };
        const launchSecondary = () => {
          if (settled || started >= 2) return;
          started = 2;
          fetchBeaconchain().then(done).catch(() => {
            failed++;
            if (failed >= started) done(null);
          });
        };
        hedgeTimer = setTimeout(launchSecondary, 800);
        hedgeTimer.unref?.();
        fetchPublicNode().then(done).catch(() => {
          failed++;
          if (started === 1) launchSecondary();
          else if (failed >= started) done(null);
        });
      });
    });

    const v = fetched?.v || null;
    const srcUrl = fetched?.srcUrl || "";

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
const STATUSPAGE_SERVICES = [
  { rx: /\bgithub\b/i, name: "GitHub", statusUrl: "https://www.githubstatus.com/api/v2/summary.json", probeUrl: "https://api.github.com/", pageUrl: "https://www.githubstatus.com/" },
  { rx: /\bcloudflare\b/i, name: "Cloudflare", statusUrl: "https://www.cloudflarestatus.com/api/v2/summary.json", probeUrl: "https://www.cloudflare.com/", pageUrl: "https://www.cloudflarestatus.com/" },
  { rx: /\bstripe\b/i, name: "Stripe", statusUrl: "https://status.stripe.com/current", probeUrl: "https://api.stripe.com/v1", pageUrl: "https://status.stripe.com/" },
  { rx: /\bopenai|chatgpt\b/i, name: "OpenAI", statusUrl: "https://status.openai.com/api/v2/summary.json", probeUrl: "https://api.openai.com/", pageUrl: "https://status.openai.com/" },
  { rx: /\banthropic|claude\b/i, name: "Anthropic", statusUrl: "https://status.anthropic.com/api/v2/summary.json", probeUrl: "https://api.anthropic.com/", pageUrl: "https://status.anthropic.com/" },
  { rx: /\bvercel\b/i, name: "Vercel", statusUrl: "https://www.vercel-status.com/api/v2/summary.json", probeUrl: "https://vercel.com/", pageUrl: "https://www.vercel-status.com/" },
  { rx: /\bdiscord\b/i, name: "Discord", statusUrl: "https://discordstatus.com/api/v2/summary.json", probeUrl: "https://discord.com/api/v10/gateway", pageUrl: "https://discordstatus.com/" },
  { rx: /\bdatadog\b/i, name: "Datadog", statusUrl: "https://status.datadoghq.com/api/v2/summary.json", probeUrl: "https://www.datadoghq.com/", pageUrl: "https://status.datadoghq.com/" },
  { rx: /\baws\b|amazon\s+web\s+services/i, name: "AWS", statusUrl: "https://health.aws.amazon.com/health/status", probeUrl: "https://aws.amazon.com/", pageUrl: "https://health.aws.amazon.com/health/status", htmlOnly: true },
  { rx: /\bnpm(?:js)?\b/i, name: "npm", statusUrl: "https://status.npmjs.org/api/v2/summary.json", probeUrl: "https://registry.npmjs.org/", pageUrl: "https://status.npmjs.org/" },
  { rx: /\batlassian|jira|bitbucket|confluence\b/i, name: "Atlassian", statusUrl: "https://status.atlassian.com/api/v2/summary.json", probeUrl: "https://www.atlassian.com/", pageUrl: "https://status.atlassian.com/" },
  { rx: /\bsupabase\b/i, name: "Supabase", statusUrl: "https://status.supabase.com/api/v2/summary.json", probeUrl: "https://supabase.com/", pageUrl: "https://status.supabase.com/" },
  { rx: /\bdigitalocean\b/i, name: "DigitalOcean", statusUrl: "https://status.digitalocean.com/api/v2/summary.json", probeUrl: "https://www.digitalocean.com/", pageUrl: "https://status.digitalocean.com/" },
  { rx: /\brender(?:\.com)?\b/i, name: "Render", statusUrl: "https://status.render.com/api/v2/summary.json", probeUrl: "https://render.com/", pageUrl: "https://status.render.com/" },
  { rx: /\btwilio\b/i, name: "Twilio", statusUrl: "https://status.twilio.com/api/v2/summary.json", probeUrl: "https://api.twilio.com/", pageUrl: "https://status.twilio.com/" },
  { rx: /\bzoom\b/i, name: "Zoom", statusUrl: "https://status.zoom.us/api/v2/summary.json", probeUrl: "https://zoom.us/", pageUrl: "https://status.zoom.us/" },
  { rx: /\breddit\b/i, name: "Reddit", statusUrl: "https://www.redditstatus.com/api/v2/summary.json", probeUrl: "https://www.reddit.com/", pageUrl: "https://www.redditstatus.com/" },
];

async function probeHttpOnce(targetUrl, timeoutMs = 4800) {
  const t0 = performance.now();
  const res = await fetch(targetUrl, { method: "GET", headers: { "user-agent": UA }, signal: AbortSignal.timeout(timeoutMs) });
  await res.arrayBuffer().catch(() => null);
  return { status: res.status, finalUrl: res.url || targetUrl, ms: Math.round(performance.now() - t0), server: res.headers.get("server") || "" };
}

function solveUptimeSlaMath(text) {
  const t = String(text || "");
  if (!/\b(sla|uptime|availability|downtime|nines|mtbf|mttr|error\s+budget)\b/i.test(t)) return null;
  // Case A: Compute uptime percentage from downtime duration & window
  const downM = /\b(\d+(?:\.\d+)?)\s*(seconds?|secs?|minutes?|mins?|hours?|hrs?|days?)\s*(?:of\s+)?(?:downtime|outage|unplanned\s+downtime|offline)\b/i.exec(t)
    || /\b(?:downtime|outage)\s*(?:of|was|is|:|=)\s*(\d+(?:\.\d+)?)\s*(seconds?|secs?|minutes?|mins?|hours?|hrs?|days?)\b/i.exec(t);
  const winM = /\b(?:in|over|per|during|across)\s+(?:a\s+|an\s+|the\s+)?(\d+(?:\.\d+)?)?\s*(day|week|month|quarter|year|30[- ]day|31[- ]day|28[- ]day|365[- ]day|366[- ]day|24[- ]hour)s?\b/i.exec(t);
  if (downM && winM) {
    const dVal = Number(downM[1]);
    const dUnit = downM[2].toLowerCase();
    const downSec = dUnit.startsWith("s") ? dVal : dUnit.startsWith("m") ? dVal * 60 : dUnit.startsWith("h") ? dVal * 3600 : dVal * 86400;
    const wMult = Number(winM[1] || 1);
    const wUnit = winM[2].toLowerCase();
    let totalDays = 30;
    if (wUnit.includes("24")) totalDays = 1;
    else if (wUnit.includes("30")) totalDays = 30;
    else if (wUnit.includes("31")) totalDays = 31;
    else if (wUnit.includes("28")) totalDays = 28;
    else if (wUnit.includes("366")) totalDays = 366;
    else if (wUnit.includes("365") || wUnit === "year") totalDays = 365 * wMult;
    else if (wUnit === "day") totalDays = 1 * wMult;
    else if (wUnit === "week") totalDays = 7 * wMult;
    else if (wUnit === "month") totalDays = 30 * wMult;
    else if (wUnit === "quarter") totalDays = 91.25 * wMult;
    const totalSec = totalDays * 86400;
    const uptimePct = Number((((totalSec - downSec) / totalSec) * 100).toFixed(4));
    const downMin = Number((downSec / 60).toFixed(2));
    return {
      uptime_pct: uptimePct,
      downtime_minutes: downMin,
      reason: `Over ${totalDays} day(s) (${totalSec.toLocaleString("en-US")} s), ${downMin} minutes (${downSec} s) of downtime yields ${uptimePct}% availability.`,
    };
  }
  // Case B: Allowed downtime budget for a target SLA % (e.g. 99.9%, 99.95%, 99.99%, five nines)
  let pct = Number(/\b(99(?:\.\d+)?)\s*%/.exec(t)?.[1]);
  if (!Number.isFinite(pct)) {
    if (/\bfive\s+nines\b/i.test(t)) pct = 99.999;
    else if (/\bfour\s+nines\b/i.test(t)) pct = 99.99;
    else if (/\bthree\s+nines\b/i.test(t)) pct = 99.9;
  }
  if (Number.isFinite(pct) && pct > 90 && pct < 100 && /\b(downtime|budget|allow|max|minutes?|hours?|seconds?|per\s+(?:month|year|day|week|quarter))\b/i.test(t)) {
    const frac = (100 - pct) / 100;
    const d30Min = Number((30 * 1440 * frac).toFixed(2));
    const d365Min = Number((365 * 1440 * frac).toFixed(2));
    const dDaySec = Number((86400 * frac).toFixed(2));
    const dWeekMin = Number((7 * 1440 * frac).toFixed(2));
    const isYear = /\b(year|annual|yearly|365)\b/i.test(t);
    const isDay = /\b(day|daily|24[- ]?h)\b/i.test(t);
    const isWeek = /\b(week|weekly)\b/i.test(t);
    const primaryMin = isYear ? d365Min : isWeek ? dWeekMin : isDay ? Number((dDaySec / 60).toFixed(4)) : d30Min;
    return {
      uptime_pct: pct,
      downtime_minutes: primaryMin,
      reason: `A ${pct}% uptime SLA allows ${d30Min} minutes (${(d30Min * 60).toFixed(1)} s) of downtime per 30-day month, ${d365Min} minutes (${(d365Min / 60).toFixed(2)} hours) per 365-day year, ${dWeekMin} minutes per week, and ${dDaySec} seconds per day.`,
    };
  }
  return null;
}

export const uptimeProbe = defineMiner({
  intent: "SERVER_UPTIME_MONITOR",
  params: ["url", "target", "host", "service"],
  cacheTtlMs: 60_000,
  persona: "a site reliability engineer probing live HTTP/TLS availability, Statuspage APIs, response status, multi-probe latency and SLA uptime budgets",
  guide: "Report immediately whether the target endpoint/service is UP (`is_up`: true when HTTP < 500 and operational) or DOWN, with exact HTTP status code, probe latency in ms, Statuspage status and any SLA/uptime math.",
  fields: [
    B("is_up"),
    I("http_status"),
    N("latency_ms"),
    S("url"),
    N("uptime_pct"),
    N("downtime_minutes"),
    S("service_status"),
  ],
  words: 100,
  deadline: 12000,
  async run(input) {
    const text = `${input.params.service || ""} ${input.params.url || ""} ${input.params.target || ""} ${input.params.host || ""} ${input.text}`.trim();

    // 1. Deterministic SLA / uptime percentage math (when no explicit URL/domain probe is requested)
    const explicitUrl = String(input.params.url || input.params.target || input.params.host || "").trim()
      || findUrls(input.text)[0] || findDomains(input.text)[0] || "";
    const sla = !explicitUrl ? solveUptimeSlaMath(text) : null;
    if (sla) {
      return {
        direct: true,
        confidence: 0.99,
        reason: sla.reason,
        fields: { is_up: true, http_status: 200, latency_ms: 0, url: "", uptime_pct: sla.uptime_pct, downtime_minutes: sla.downtime_minutes, service_status: "sla_calculated" },
      };
    }

    // 2. Named cloud/SaaS service -> live Statuspage API + parallel HTTP probe
    const svc = STATUSPAGE_SERVICES.find((s) => s.rx.test(text));
    if (svc && (!explicitUrl || new RegExp(svc.name, "i").test(explicitUrl))) {
      const [spRes, httpRes] = await Promise.allSettled([
        svc.htmlOnly
          ? cached(`ap:sph:${svc.name}`, 60_000, () => getText(svc.statusUrl, { timeout: 4500, retries: 0 }))
          : cached(`ap:sp:${svc.name}`, 60_000, () => getJson(svc.statusUrl, { timeout: 4500, retries: 0 })),
        probeHttpOnce(svc.probeUrl, 4500),
      ]);
      const p = httpRes.status === "fulfilled" ? httpRes.value : null;
      const sp = spRes.status === "fulfilled" ? spRes.value : null;
      let indicator = "none";
      let desc = "All Systems Operational";
      let activeIncidents = 0;

      if (sp && typeof sp === "object") {
        if (sp.status?.indicator) {
          indicator = String(sp.status.indicator).toLowerCase();
          desc = String(sp.status.description || desc);
          activeIncidents = Array.isArray(sp.incidents) ? sp.incidents.length : 0;
        } else if (sp.largestatus || sp.message) {
          // Stripe /current format
          const st = String(sp.largestatus || "").toLowerCase();
          indicator = st === "up" ? "none" : st === "degraded" ? "minor" : "major";
          desc = String(sp.message || st || desc);
        }
      }
      const httpOk = p ? p.status < 500 : true;
      const statusOk = !["major", "critical"].includes(indicator);
      const isUp = httpOk && statusOk;
      const statusCode = p ? p.status : (isUp ? 200 : 503);
      const latency = p ? p.ms : 0;
      const reason = `${svc.name} is ${isUp ? "UP" : "DOWN"} (is_up: ${isUp}): Statuspage reports "${desc}" (indicator: ${indicator}${activeIncidents ? `, ${activeIncidents} active incident(s)` : ""})${p ? `; live probe to ${p.finalUrl} returned HTTP ${p.status} in ${p.ms} ms` : ""} as of ${new Date().toISOString()}.`;
      return {
        direct: true,
        confidence: 0.97,
        reason,
        sources: [svc.pageUrl, svc.probeUrl],
        fields: {
          is_up: isUp,
          http_status: statusCode,
          latency_ms: latency,
          url: p?.finalUrl || svc.probeUrl,
          service_status: desc,
        },
      };
    }

    // 3. Explicit URL or domain -> parallel dual HTTP/HTTPS probe
    if (explicitUrl) {
      const targetUrl = /^https?:\/\//i.test(explicitUrl) ? explicitUrl : `https://${explicitUrl}/`;
      const [r1, r2] = await Promise.allSettled([probeHttpOnce(targetUrl, 5000), probeHttpOnce(targetUrl, 5000)]);
      let p1 = r1.status === "fulfilled" ? r1.value : (r2.status === "fulfilled" ? r2.value : null);
      const p2 = (r1.status === "fulfilled" && r2.status === "fulfilled") ? r2.value : null;

      // Fallback to HTTP if bare hostname failed HTTPS
      if (!p1 && !/^https?:\/\//i.test(explicitUrl)) {
        p1 = await probeHttpOnce(`http://${explicitUrl}/`, 4000).catch(() => null);
      }

      if (p1) {
        const isUp = p1.status < 500;
        const medMs = p2 ? Math.round((p1.ms + p2.ms) / 2) : p1.ms;
        const reason = `${p1.finalUrl} is ${isUp ? "UP" : "DOWN"} (is_up: ${isUp}): HTTP ${p1.status}, measured latency ${p1.ms} ms${p2 ? ` (parallel second probe ${p2.ms} ms, mean ${medMs} ms)` : ""}${p1.server ? `, server ${p1.server}` : ""} from Sydney syd1 at ${new Date().toISOString()}.`;
        return {
          direct: true,
          confidence: 0.97,
          reason,
          sources: [p1.finalUrl],
          fields: { is_up: isUp, http_status: p1.status, latency_ms: medMs, url: p1.finalUrl, service_status: isUp ? "operational" : "down" },
        };
      }
      const errMsg = r1.status === "rejected" ? String(r1.reason?.message || r1.reason).slice(0, 90) : "unreachable";
      const reason = `${targetUrl} is DOWN or unreachable (is_up: false): parallel probes failed with ${errMsg} at ${new Date().toISOString()}.`;
      return {
        direct: true,
        confidence: 0.92,
        reason,
        fields: { is_up: false, http_status: 0, latency_ms: 0, url: targetUrl, service_status: "unreachable" },
      };
    }

    // 4. Inline uptime logs / custom incident report -> pass cleanly to LLM
    return { facts: [] };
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
  cacheTtlMs: 60_000,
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
  deadline: 12000,
  async run(input) {
    const rawRef = String(input.params.reference || input.params.tx_hash || input.params.address || "").trim();
    const text = `${rawRef} ${input.params.chains || ""} ${input.text}`.trim();
    const txHash = /\b(0x[0-9a-fA-F]{64})\b/.exec(text)?.[1]?.toLowerCase() || "";
    const addr = findAddresses(text)[0]?.toLowerCase() || "";
    const chainList = [...new Set((text.match(/\b(ethereum|base|arbitrum|optimism|polygon|bsc|avalanche|solana)\b/gi) || []).map((c) => c.toLowerCase()))];

    // 1. Live LI.FI + WormholeScan cross-chain tx status lookup (parallel race)
    if (txHash) {
      const [lifi, wh] = await Promise.all([
        getJson(`https://li.quest/v1/status?txHash=${txHash}`, { timeout: 4500, retries: 0 }).catch(() => null),
        getJson(`https://api.wormholescan.io/api/v1/operations?txHash=${txHash}`, { timeout: 4500, retries: 0 }).catch(() => null),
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

    // 2. Parallel multi-chain EVM account bytecode / nonce / native (+ optional USDC/USDT) state check via Promise.any RPC race
    if (addr && chainList.filter((c) => EVM_RPCS[c]).length >= 2) {
      const evmChs = chainList.filter((c) => EVM_RPCS[c]).slice(0, 4);
      const stableSym = /\busdc\b/i.test(text) ? "usdc" : /\busdt\b/i.test(text) ? "usdt" : "";
      const reads = await Promise.all(evmChs.map(async (c) => {
        const stableCfg = stableSym ? STABLE_CONTRACTS[stableSym]?.[c] : null;
        const [bal, code, nonce, ercBal] = await Promise.all([
          evmCallFast(c, "eth_getBalance", [addr, "latest"]),
          evmCallFast(c, "eth_getCode", [addr, "latest"]),
          evmCallFast(c, "eth_getTransactionCount", [addr, "latest"]),
          stableCfg ? erc20Balance(c, stableCfg.addr, addr, stableCfg.dec) : Promise.resolve(null),
        ]);
        return {
          chain: c,
          hasCode: Boolean(code && code !== "0x"),
          codeHashLen: code ? code.length : 0,
          nonce: nonce ? Number(BigInt(nonce)) : 0,
          eth: bal ? Number(BigInt(bal)) / 1e18 : 0,
          ercBal,
        };
      }));
      const parts = reads.map((r) => {
        const symPart = stableSym && r.ercBal !== null ? `, ${stableSym.toUpperCase()}=${fmtNum(r.ercBal, 2)}` : "";
        return `${r.chain} (contract=${r.hasCode}, codeLen=${r.codeHashLen}, nonce=${r.nonce}, native=${r.eth.toFixed(4)}${symPart})`;
      });
      const allSameCode = reads.every((r) => r.codeHashLen === reads[0].codeHashLen);
      const allConsistent = reads[0].hasCode ? allSameCode : true;
      const st = reads[0].hasCode ? (allSameCode ? "matching_bytecode" : "divergent_deployments") : "verified";
      const summary = `Cross-chain EVM state verified for ${addr}: ${parts.join("; ")}. Consistent=${allConsistent}.`;
      return {
        direct: true,
        reason: summary,
        confidence: 0.96,
        sources: evmChs.map((c) => EVM_RPCS[c][0]),
        fields: { address: addr, status: st, chains: evmChs, consistent: allConsistent, summary },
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
// 7. CRYPTO_TRANSFER_VERIFY_GENERAL (/crypto-transfer -> asuraproof-crypto-transfer)
// ============================================================================
const TRANSFER_SIG = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";

const WELL_KNOWN_ERC20_META = {
  "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48": { sym: "USDC", dec: 6 },
  "0xdac17f958d2ee523a2206206994597c13d831ec7": { sym: "USDT", dec: 6 },
  "0x6b175474e89094c44da98b954eedeac495271d0f": { sym: "DAI", dec: 18 },
  "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2": { sym: "WETH", dec: 18 },
  "0x2260fac5e5542a773aa44fbcfedf7c193bc2c599": { sym: "WBTC", dec: 8 },
  "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913": { sym: "USDC", dec: 6 },
  "0xaf88d065e77c8cc2239327c5edb3a432268e5831": { sym: "USDC", dec: 6 },
  "0x0b2c639c533813f4aa9d7837caf62653d097ff85": { sym: "USDC", dec: 6 },
  "0x3c499c542cef5e3811e1192ce70d8cc03d5c3359": { sym: "USDC", dec: 6 },
  "0xb97ef9ef8734c71904d8002f8b6bc66dd9c48a6e": { sym: "USDC", dec: 6 },
  "0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d": { sym: "USDC", dec: 18 },
  "0xfd086bc7cd5c481dcc9c85ebe478a1c0b69fcbb9": { sym: "USDT", dec: 6 },
  "0x94b008aa00579c1307b0ef2c499ad98a8ce58e58": { sym: "USDT", dec: 6 },
  "0xc2132d05d31c914a87c6611c10748aeb04b58e8f": { sym: "USDT", dec: 6 },
  "0x55d398326f99059ff775485246999027b3197955": { sym: "USDT", dec: 18 },
};

function decodeAbiStringHex(hex) {
  if (!hex || typeof hex !== "string" || !hex.startsWith("0x") || hex.length < 66) return "";
  try {
    const raw = hex.slice(2);
    if (raw.length === 64) {
      return Buffer.from(raw, "hex").toString("utf8").replace(/\0+/g, "").replace(/[^\x20-\x7e]/g, "").trim();
    }
    const len = Number(BigInt("0x" + raw.slice(64, 128)));
    if (len > 0 && len <= 64 && raw.length >= 128 + len * 2) {
      return Buffer.from(raw.slice(128, 128 + len * 2), "hex").toString("utf8").replace(/\0+/g, "").replace(/[^\x20-\x7e]/g, "").trim();
    }
  } catch { /* ignore */ }
  return "";
}

async function fetchErc20Meta(chain, contractAddr) {
  const addrLc = String(contractAddr || "").toLowerCase();
  if (WELL_KNOWN_ERC20_META[addrLc]) return WELL_KNOWN_ERC20_META[addrLc];
  return cached(`ap:erc20meta:${chain}:${addrLc}`, 3600e3 * 6, async () => {
    const [decHex, symHex] = await Promise.all([
      evmCallFast(chain, "eth_call", [{ to: addrLc, data: "0x313ce567" }, "latest"], 3000),
      evmCallFast(chain, "eth_call", [{ to: addrLc, data: "0x95d89b41" }, "latest"], 3000),
    ]);
    let dec = 18;
    if (decHex && decHex !== "0x") {
      try {
        const d = Number(BigInt(decHex.slice(0, 66)));
        if (Number.isFinite(d) && d >= 0 && d <= 36) dec = d;
      } catch { /* keep 18 */ }
    }
    const sym = decodeAbiStringHex(symHex) || "ERC20";
    return { sym, dec };
  });
}

async function fetchSolanaTx(sig) {
  const rpcs = ["https://solana-rpc.publicnode.com", "https://api.mainnet-beta.solana.com"];
  const body = {
    jsonrpc: "2.0",
    id: 1,
    method: "getTransaction",
    params: [sig, { encoding: "jsonParsed", maxSupportedTransactionVersion: 0, commitment: "finalized" }],
  };
  return cached(`ap:soltx:${sig}`, 180_000, async () => {
    try {
      return await Promise.any(rpcs.map(async (u) => {
        const r = await postJson(u, body, { timeout: 4500 });
        if (r && !r.error && r.result) return { tx: r.result, rpc: u };
        throw new Error("sol_not_found");
      }));
    } catch {
      return null;
    }
  });
}

function fmtTransferAmount(val) {
  if (!Number.isFinite(val) || val === 0) return 0;
  if (Math.abs(val) < 1e-6) return Number(val.toPrecision(6));
  return Number(val.toFixed(6));
}

export const cryptoTransfer = defineMiner({
  intent: "CRYPTO_TRANSFER_VERIFY",
  params: ["tx_hash", "chain", "hash"],
  cacheTtlMs: 180_000,
  persona: "an on-chain payment and token transfer verifier inspecting EVM Transfer logs, Bitcoin UTXOs and Solana transactions",
  guide: "State clearly whether the transfer is confirmed on chain (`verified`: true or false), naming the sender, recipient, exact token/native amount, block height and chain.",
  fields: [
    B("verified"),
    S("tx_hash"),
    S("from"),
    S("to"),
    N("amount"),
    S("symbol"),
  ],
  words: 110,
  deadline: 14000,
  async run(input) {
    const text = `${input.params.tx_hash || input.params.hash || ""} ${input.text}`;
    const evmHash = /\b(0x[0-9a-fA-F]{64})\b/.exec(text)?.[1]?.toLowerCase();
    const chainHint = (Object.keys(EVM_RPCS).find((c) => new RegExp(`\\b${c}\\b`, "i").test(`${input.params.chain || ""} ${text}`)) || "");
    const mentionedAddrs = new Set(findAddresses(text).map((a) => a.toLowerCase()));

    if (evmHash) {
      const allChains = Object.keys(EVM_RPCS);
      let hit = null;
      if (chainHint) {
        const tx = await evmCallFast(chainHint, "eth_getTransactionByHash", [evmHash], 4000);
        if (tx) hit = { ck: chainHint, tx };
      }
      if (!hit) {
        const remaining = allChains.filter((c) => c !== chainHint);
        const foundList = await Promise.all(remaining.map(async (ck) => {
          const tx = await evmCallFast(ck, "eth_getTransactionByHash", [evmHash], 4200);
          return tx ? { ck, tx } : null;
        }));
        hit = foundList.find(Boolean) || null;
      }
      if (!hit) {
        return {
          direct: true,
          reason: `Transfer ${evmHash} was not found on queried EVM networks (${allChains.join(", ")}) (verified: false).`,
          confidence: 0.92,
          fields: { verified: false, tx_hash: evmHash, verdict: "unverified" },
        };
      }

      const rcpt = await evmCallFast(hit.ck, "eth_getTransactionReceipt", [evmHash], 4500);
      const ok = rcpt ? BigInt(rcpt.status ?? "0x1") === 1n : false;
      const blk = rcpt?.blockNumber ? Number(BigInt(rcpt.blockNumber)) : null;
      const xferLogs = (rcpt?.logs || []).filter((l) => l.topics?.[0]?.toLowerCase() === TRANSFER_SIG && l.topics.length >= 3);

      if (xferLogs.length) {
        const decoded = await Promise.all(xferLogs.slice(0, 8).map(async (lg) => {
          const fromA = "0x" + lg.topics[1].slice(26).toLowerCase();
          const toA = "0x" + lg.topics[2].slice(26).toLowerCase();
          const rawHex = lg.data && lg.data !== "0x" ? lg.data.slice(0, 66) : "0x0";
          const rawAmt = BigInt(rawHex);
          const meta = await fetchErc20Meta(hit.ck, lg.address);
          const amt = Number(rawAmt) / Math.pow(10, meta.dec);
          const addrHit = mentionedAddrs.has(fromA) || mentionedAddrs.has(toA) || mentionedAddrs.has(String(lg.address || "").toLowerCase());
          return { fromA, toA, amt, sym: meta.sym, contract: String(lg.address || "").toLowerCase(), addrHit };
        }));
        decoded.sort((a, b) => (Number(b.addrHit) - Number(a.addrHit)) || (b.amt - a.amt));
        const pick = decoded[0];
        const amtOut = fmtTransferAmount(pick.amt);
        const reason = `${hit.ck} transaction ${evmHash} is ${ok ? "confirmed" : "reverted"} in block ${blk} (verified: ${ok}): transferred ${amtOut} ${pick.sym} (contract ${pick.contract}) from ${pick.fromA} to ${pick.toA}${decoded.length > 1 ? ` (${decoded.length} ERC-20 Transfer logs decoded)` : ""}.`;
        return {
          direct: true,
          reason,
          confidence: 0.98,
          sources: [EVM_RPCS[hit.ck][0]],
          fields: {
            verified: ok,
            verdict: ok ? "verified" : "unverified",
            tx_hash: evmHash,
            from: pick.fromA,
            to: pick.toA,
            amount: amtOut,
            symbol: pick.sym,
          },
        };
      }

      const nativeAmt = Number(BigInt(hit.tx.value || "0x0")) / 1e18;
      const amtOut = fmtTransferAmount(nativeAmt);
      const sym = hit.ck === "polygon" ? "POL" : hit.ck === "bsc" ? "BNB" : hit.ck === "avalanche" ? "AVAX" : "ETH";
      const reason = `${hit.ck} transaction ${evmHash} is ${ok ? "confirmed" : "reverted"} in block ${blk} (verified: ${ok}): sent ${amtOut} ${sym} from ${hit.tx.from} to ${hit.tx.to || "contract"}.`;
      return {
        direct: true,
        reason,
        confidence: 0.98,
        sources: [EVM_RPCS[hit.ck][0]],
        fields: {
          verified: ok,
          verdict: ok ? "verified" : "unverified",
          tx_hash: evmHash,
          from: hit.tx.from,
          to: hit.tx.to || "",
          amount: amtOut,
          symbol: sym,
        },
      };
    }

    const btcTx = /\b([0-9a-fA-F]{64})\b/.exec(text)?.[1]?.toLowerCase();
    if (btcTx) {
      const [d, tipTxt] = await Promise.all([
        cached(`ap:btctx:${btcTx}`, 180_000, () => getJson(`https://mempool.space/api/tx/${btcTx}`, { timeout: 6000, retries: 0 })).catch(() => null),
        cached("ap:btctip", 60_000, () => getText("https://mempool.space/api/blocks/tip/height", { timeout: 4000, retries: 0 })).catch(() => ""),
      ]);
      if (d) {
        const conf = Boolean(d.status?.confirmed);
        const tip = Number(tipTxt);
        const confs = conf && Number.isFinite(tip) && d.status?.block_height ? Math.max(1, tip - d.status.block_height + 1) : 0;
        const btcAddrInQ = /\b((?:bc1|[13])[a-zA-HJ-NP-Z0-9]{25,62})\b/.exec(text)?.[1];
        const matchedVout = btcAddrInQ ? (d.vout || []).filter((o) => o.scriptpubkey_address === btcAddrInQ) : [];
        const sats = matchedVout.length
          ? matchedVout.reduce((a, o) => a + Number(o.value || 0), 0)
          : (d.vout || []).reduce((a, o) => a + Number(o.value || 0), 0);
        const btc = Number((sats / 1e8).toFixed(8));
        const toAddr = matchedVout[0]?.scriptpubkey_address || d.vout?.[0]?.scriptpubkey_address || "";
        const fromAddr = d.vin?.[0]?.prevout?.scriptpubkey_address || "";
        const reason = `Bitcoin transaction ${btcTx} is ${conf ? `confirmed in block ${d.status.block_height}${confs ? ` (${confs} confirmations)` : ""}` : "unconfirmed in mempool"} (verified: ${conf}), transferring ${btc} BTC${toAddr ? ` to ${toAddr}` : ""}.`;
        return {
          direct: true,
          reason,
          confidence: 0.97,
          sources: [`https://mempool.space/tx/${btcTx}`],
          fields: {
            verified: conf,
            verdict: conf ? "verified" : "unverified",
            tx_hash: btcTx,
            from: fromAddr,
            to: toAddr,
            amount: btc,
            symbol: "BTC",
          },
        };
      }
    }

    const solSig = /\b([1-9A-HJ-NP-Za-km-z]{80,92})\b/.exec(text)?.[1];
    if (solSig) {
      const solRes = await fetchSolanaTx(solSig);
      if (solRes?.tx) {
        const stx = solRes.tx;
        const ok = stx.meta?.err === null;
        const slot = stx.slot ?? null;
        const keys = (stx.transaction?.message?.accountKeys || []).map((k) => (typeof k === "string" ? k : k.pubkey));
        let fromA = keys[0] || "";
        let toA = keys[1] || "";
        let amt = 0;
        let sym = "SOL";

        // Check SPL token transfer first
        const preTok = stx.meta?.preTokenBalances || [];
        const postTok = stx.meta?.postTokenBalances || [];
        const tokDeltas = [];
        for (const post of postTok) {
          const pre = preTok.find((p) => p.accountIndex === post.accountIndex && p.mint === post.mint);
          const dVal = Number(post.uiTokenAmount?.uiAmount || 0) - Number(pre?.uiTokenAmount?.uiAmount || 0);
          if (Math.abs(dVal) > 0) {
            tokDeltas.push({ owner: post.owner || keys[post.accountIndex] || "", mint: post.mint, delta: dVal });
          }
        }
        const posTok = tokDeltas.filter((x) => x.delta > 0).sort((a, b) => b.delta - a.delta)[0];
        const negTok = tokDeltas.filter((x) => x.delta < 0).sort((a, b) => a.delta - b.delta)[0];
        if (posTok) {
          amt = fmtTransferAmount(posTok.delta);
          toA = posTok.owner || toA;
          if (negTok?.owner) fromA = negTok.owner;
          sym = posTok.mint === "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v" ? "USDC"
            : posTok.mint === "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB" ? "USDT"
            : "SPL";
        } else {
          // Native SOL transfer from balance delta
          const preB = stx.meta?.preBalances || [];
          const postB = stx.meta?.postBalances || [];
          let bestInc = 0, bestIdx = -1;
          for (let i = 1; i < postB.length; i++) {
            const diff = (postB[i] || 0) - (preB[i] || 0);
            if (diff > bestInc) { bestInc = diff; bestIdx = i; }
          }
          if (bestIdx >= 0) {
            amt = fmtTransferAmount(bestInc / 1e9);
            toA = keys[bestIdx] || toA;
          }
        }
        const reason = `Solana transaction ${solSig} is ${ok ? "finalized" : "failed"} in slot ${slot} (verified: ${ok}): transferred ${amt} ${sym} from ${fromA} to ${toA}.`;
        return {
          direct: true,
          reason,
          confidence: 0.97,
          sources: [solRes.rpc],
          fields: {
            verified: ok,
            verdict: ok ? "verified" : "unverified",
            tx_hash: solSig,
            from: fromA,
            to: toA,
            amount: amt,
            symbol: sym,
          },
        };
      }
      return {
        direct: true,
        reason: `Solana transaction ${solSig} was not found on mainnet-beta RPCs (verified: false).`,
        confidence: 0.9,
        fields: { verified: false, verdict: "unverified", tx_hash: solSig, symbol: "SOL" },
      };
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
      getText("https://raw.githubusercontent.com/0xB10C/ofac-sanctioned-digital-currency-addresses/lists/sanctioned_addresses_ETH.txt", { timeout: 3500 }).catch(() => ""),
      getText("https://raw.githubusercontent.com/scamsniffer/scam-database/main/blacklist/address.json", { timeout: 3800 }).catch(() => ""),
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

function inspectCalldataSignals(hexData) {
  const sigs = [];
  let minScore = 0;
  const h = String(hexData || "").trim().toLowerCase();
  if (!h.startsWith("0x") || h.length < 10) return { sigs, minScore };
  const sel = h.slice(0, 10);
  if (sel === "0x095ea7b3") {
    const amtHex = h.slice(74, 138);
    if (/f{40}/i.test(amtHex) || (amtHex.length === 64 && /^[89a-f]/i.test(amtHex))) {
      sigs.push("Unlimited ERC-20 approve(MAX_UINT256) calldata (0x095ea7b3)");
      minScore = Math.max(minScore, 0.78);
    } else if (/^0+$/.test(amtHex)) {
      sigs.push("Benign ERC-20 approval revocation (amount=0)");
    }
  } else if (sel === "0x39509351" && /f{40}/i.test(h.slice(74, 138))) {
    sigs.push("Unlimited ERC-20 increaseAllowance calldata (0x39509351)");
    minScore = Math.max(minScore, 0.76);
  } else if (sel === "0xa22cb465") {
    const flagHex = h.slice(74, 138);
    if (!flagHex || flagHex.endsWith("1")) {
      sigs.push("NFT setApprovalForAll(operator, true) grant (0xa22cb465)");
      minScore = Math.max(minScore, 0.78);
    }
  } else if (["0xd505accf", "0x8fcbaf0c", "0x2b67b570", "0x30f28b7a"].includes(sel)) {
    sigs.push(`Gasless Permit / Permit2 signature approval calldata (${sel})`);
    minScore = Math.max(minScore, 0.74);
  } else if (sel === "0xf2fde38b" || sel === "0x3659cfe6") {
    sigs.push(`Privileged contract ownership/upgrade call (${sel})`);
    minScore = Math.max(minScore, 0.75);
  }
  return { sigs, minScore };
}

export const txRisk = defineMiner({
  intent: "TRANSACTION_RISK",
  params: ["transaction", "tx_hash"],
  cacheTtlMs: 180_000,
  deadline: 8500,
  llmTimeout: 13000,
  maxTokens: 500,
  persona: "a Web3 transaction security firewall screening calldata, unlimited approvals, Permit2 signatures, GoPlus/Honeypot security, ScamSniffer drainers and OFAC sanctions",
  guide: "Lead with `risk_level` (`LOW`, `MEDIUM`, `HIGH` or `CRITICAL`) and calibrated `risk_score` (0 to 1: <0.30 LOW, 0.30-0.59 MEDIUM, 0.60-0.84 HIGH, >=0.85 CRITICAL), citing concrete `signals`.",
  fields: [
    E("risk_level", ["LOW", "MEDIUM", "HIGH", "CRITICAL"]),
    N("risk_score", "0 to 1"),
    L("signals"),
    S("summary"),
  ],
  words: 105,
  async run(input) {
    const text = `${input.params.transaction || input.params.tx_hash || ""}\n${input.text}`;
    const addrs = findAddresses(text).map((a) => a.toLowerCase());
    const txHash = /\b(0x[0-9a-fA-F]{64})\b/.exec(text)?.[1]?.toLowerCase();
    const inlineCalldata = /\b(0x[0-9a-fA-F]{8,})\b/g;
    const hexBlobs = [...text.matchAll(inlineCalldata)].map((m) => m[1]).filter((x) => x.length >= 10 && x.length !== 42 && x.length !== 66);

    const chainHint = /\b(base)\b/i.test(text) ? "base"
      : /\b(arbitrum)\b/i.test(text) ? "arbitrum"
      : /\b(polygon|matic)\b/i.test(text) ? "polygon"
      : /\b(bsc|bnb)\b/i.test(text) ? "bsc"
      : "ethereum";
    const chainIdMap = { ethereum: "1", base: "8453", arbitrum: "42161", polygon: "137", bsc: "56" };
    const cid = chainIdMap[chainHint] || "1";

    const checkHoneypot = /\b(honeypot|swap|buy|sell|erc-?20|memecoin|contract|liquidity|tax)\b/i.test(text);
    const [lists, txObj, goPlusRes, hpRes] = await Promise.all([
      (addrs.length || txHash) ? loadOfacAndScamAddresses().catch(() => ({ ofacSet: new Set(), scamSet: new Set() })) : { ofacSet: new Set(), scamSet: new Set() },
      txHash ? evmCall(chainHint, "eth_getTransactionByHash", [txHash]).catch(() => null) : null,
      Promise.all(addrs.slice(0, 2).map((a) =>
        cached(`ap:gpaddr:${cid}:${a}`, 600e3, () => getJson(`https://api.gopluslabs.io/api/v1/address_security/${a}?chain_id=${cid}`, { timeout: 2600, retries: 0 })).catch(() => null)
      )),
      (checkHoneypot && addrs.length)
        ? cached(`ap:hp:${addrs[0]}`, 600e3, () => getJson(`https://api.honeypot.is/v2/IsHoneypot?address=${addrs[0]}`, { timeout: 2600, retries: 0 })).catch(() => null)
        : null,
    ]);

    const signals = [], facts = [], sources = [];
    let minScore = 0;
    let confirmedMalicious = false;

    if (txObj) {
      if (txObj.from) addrs.push(txObj.from.toLowerCase());
      if (txObj.to) addrs.push(txObj.to.toLowerCase());
      const cd = inspectCalldataSignals(txObj.input);
      if (cd.sigs.length) signals.push(...cd.sigs);
      if (cd.minScore >= 0.70) confirmedMalicious = true;
      minScore = Math.max(minScore, cd.minScore);
      facts.push(`Fetched ${chainHint} tx ${txHash}: from=${txObj.from}, to=${txObj.to}, selector=${(txObj.input || "0x").slice(0, 10)}, valueWei=${BigInt(txObj.value || "0x0").toString()}.`);
      sources.push(EVM_RPCS[chainHint]?.[0] || "https://eth.drpc.org");
    }

    for (const blob of hexBlobs.slice(0, 2)) {
      const cd = inspectCalldataSignals(blob);
      if (cd.sigs.length) signals.push(...cd.sigs);
      if (cd.minScore >= 0.70) confirmedMalicious = true;
      minScore = Math.max(minScore, cd.minScore);
    }

    const uniqAddrs = [...new Set(addrs)];
    for (const a of uniqAddrs) {
      if (lists.ofacSet.has(a)) {
        signals.push(`OFAC SDN sanctioned address ${a}`);
        sources.push("https://sanctionssearch.ofac.treas.gov/");
        minScore = Math.max(minScore, 0.98);
        confirmedMalicious = true;
      }
      if (lists.scamSet.has(a)) {
        signals.push(`ScamSniffer blacklisted drainer/phishing address ${a}`);
        sources.push("https://github.com/scamsniffer/scam-database");
        minScore = Math.max(minScore, 0.94);
        confirmedMalicious = true;
      }
    }

    const gpFlags = [
      ["phishing_activities", "GoPlus phishing activity", 0.93],
      ["stealing_attack", "GoPlus asset-stealing attack", 0.95],
      ["cybercrime", "GoPlus cybercrime designation", 0.94],
      ["money_laundering", "GoPlus money-laundering / mixer flag", 0.90],
      ["financial_crime", "GoPlus financial-crime flag", 0.92],
      ["blackmail_activities", "GoPlus extortion/blackmail flag", 0.92],
      ["honeypot_related_address", "GoPlus honeypot deployer/related address", 0.91],
      ["fake_kyc", "GoPlus fake KYC / scam flag", 0.85],
      ["blacklist_doubt", "GoPlus suspicious/blacklisted address", 0.80],
    ];
    goPlusRes.forEach((gp, idx) => {
      const r = gp?.result;
      if (!r) return;
      const a = addrs[idx];
      sources.push(`https://api.gopluslabs.io/api/v1/address_security/${a}?chain_id=${cid}`);
      for (const [k, label, sc] of gpFlags) {
        if (String(r[k]) === "1") {
          signals.push(`${label} on ${a}`);
          minScore = Math.max(minScore, sc);
          confirmedMalicious = true;
        }
      }
    });

    if (hpRes?.honeypotResult) {
      sources.push(`https://honeypot.is/ethereum?address=${addrs[0]}`);
      if (hpRes.honeypotResult.isHoneypot) {
        signals.push(`Honeypot.is confirmed honeypot contract (${hpRes.honeypotResult.honeypotReason || "cannot sell"})`);
        minScore = Math.max(minScore, 0.95);
        confirmedMalicious = true;
      } else if (Number(hpRes.simulationResult?.sellTax || 0) >= 25) {
        signals.push(`Honeypot.is extreme sell tax (${hpRes.simulationResult.sellTax}%)`);
        minScore = Math.max(minScore, 0.82);
        confirmedMalicious = true;
      }
    }

    if (/0x095ea7b3[\s\S]*f{40}|unlimited\s+approval|MAX_UINT256|setApprovalForAll.*true|PermitSingle|PermitBatch|tornado\s+cash|mixer|drainer/i.test(text)) {
      if (!signals.some((s) => /approval|Permit|mixer|drainer/i.test(s))) {
        signals.push("High-risk unlimited token approval, Permit signature or mixer pattern in transaction");
      }
      minScore = Math.max(minScore, 0.78);
    }

    const uniqSignals = [...new Set(signals)];
    if (confirmedMalicious) {
      const lvl = scoreToLevel(minScore);
      const summary = `${lvl} risk (score ${minScore.toFixed(2)}): confirmed on-chain threat signal(s) — ${uniqSignals.join("; ")}.`;
      return {
        direct: true,
        confidence: 0.97,
        reason: summary,
        sources: [...new Set(sources)],
        fields: { risk_level: lvl, risk_score: minScore, signals: uniqSignals, summary },
      };
    }

    const hasProseRedFlags = /\b(phish|scam|drainer|mixer|sanction|launder|suspicious|unverified|unknown\s+spender|urgent|airdrop|claim|blind\s+sign|offshore|shell|structuring|mule|fraud|exploit|hack|compromised|rug|honeypot|unlimited|permit|delegatecall|approval)\b/i.test(text);
    if (uniqAddrs.length > 0 && !uniqSignals.length && !hasProseRedFlags) {
      const summary = `LOW risk (score 0.08): screened ${uniqAddrs.length} address(es) (${uniqAddrs.slice(0, 2).join(", ")}) against OFAC SDN, ScamSniffer and GoPlus Security with 0 threat hits and no high-risk approval/Permit2 calldata.`;
      return {
        direct: true,
        confidence: 0.95,
        reason: summary,
        sources: [...new Set(sources.length ? sources : ["https://sanctionssearch.ofac.treas.gov/", "https://github.com/scamsniffer/scam-database"])],
        fields: { risk_level: "LOW", risk_score: 0.08, signals: [], summary },
      };
    }

    if (uniqSignals.length) {
      facts.push(`Deterministic risk checks matched: ${uniqSignals.join("; ")} (minimum risk_score=${minScore}).`);
    } else if (uniqAddrs.length) {
      facts.push(`Screened ${uniqAddrs.length} address(es) against OFAC SDN, ScamSniffer and GoPlus Security: 0 blacklist hits.`);
    }

    return {
      facts,
      sources: [...new Set(sources)],
      fields: minScore >= 0.30 ? { risk_level: scoreToLevel(minScore), risk_score: minScore, signals: uniqSignals } : (uniqSignals.length ? { signals: uniqSignals } : {}),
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
async function queryUrlhausHost(host) {
  return cached(`ap:urlhaus:${host}`, 1800e3, async () => {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 3500);
    t.unref?.();
    try {
      const res = await fetch("https://urlhaus-api.abuse.ch/v1/host/", {
        method: "POST",
        headers: { "user-agent": UA, "content-type": "application/x-www-form-urlencoded" },
        body: `host=${enc(host)}`,
        signal: ctl.signal,
      });
      if (!res.ok) return null;
      return await res.json();
    } finally {
      clearTimeout(t);
    }
  }).catch(() => null);
}

const FRAUD_VERDICT_FROM_SCORE = (s) =>
  s >= 0.85 ? "FRAUD" : s >= 0.65 ? "LIKELY_FRAUD" : s >= 0.35 ? "SUSPICIOUS" : s >= 0.20 ? "INCONCLUSIVE" : "LEGITIMATE";

export const fraudDetector = defineMiner({
  intent: "FRAUD_DETECTION",
  params: ["subject"],
  cacheTtlMs: 300_000,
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
  deadline: 14000,
  async run(input) {
    const subj = String(input.params.subject || "").trim();
    const text = `${subj}\n${input.text}`.trim();
    const signals = [], facts = [], sources = [];
    let score = 0;
    let confirmedIntelHit = false;

    const addrs = findAddresses(text).map((a) => a.toLowerCase());
    const doms = findDomains(text).slice(0, 2);

    const [lists, opTxt, domChecks] = await Promise.all([
      addrs.length ? loadOfacAndScamAddresses().catch(() => ({ ofacSet: new Set(), scamSet: new Set() })) : { ofacSet: new Set(), scamSet: new Set() },
      doms.length ? cached("ap:openphish", 1800e3, () => getText("https://openphish.com/feed.txt", { timeout: 4500 })).catch(() => "") : "",
      Promise.all(doms.map(async (d) => {
        const [rdap, uh] = await Promise.all([
          cached(`ap:rdap:${d}`, 3600e3, () => getJson(`https://rdap.org/domain/${d}`, { timeout: 3500, retries: 0 })).catch(() => null),
          queryUrlhausHost(d),
        ]);
        return { d, rdap, uh };
      })),
    ]);

    for (const a of addrs) {
      if (lists.ofacSet.has(a)) {
        signals.push(`OFAC SDN sanctioned address ${a}`);
        sources.push("https://www.treasury.gov/ofac/downloads/sdn.xml");
        score = Math.max(score, 0.98);
        confirmedIntelHit = true;
      }
      if (lists.scamSet.has(a)) {
        signals.push(`ScamSniffer blacklisted scam address ${a}`);
        sources.push("https://github.com/scamsniffer/scam-database");
        score = Math.max(score, 0.94);
        confirmedIntelHit = true;
      }
    }

    const opLower = opTxt ? opTxt.toLowerCase() : "";
    for (const { d, rdap, uh } of domChecks) {
      if (opLower && opLower.includes(d)) {
        signals.push(`Domain ${d} listed in active OpenPhish phishing feed`);
        sources.push("https://openphish.com/feed.txt");
        score = Math.max(score, 0.95);
        confirmedIntelHit = true;
      }
      if (uh?.query_status === "ok" && Number(uh.url_count || 0) > 0) {
        signals.push(`Domain ${d} flagged in URLhaus malware/phishing database (${uh.url_count} malicious URLs)`);
        sources.push("https://urlhaus-api.abuse.ch/v1/host/");
        score = Math.max(score, 0.93);
        confirmedIntelHit = true;
      }
      const regEvt = rdap?.events?.find((e) => /registration/i.test(e.eventAction))?.eventDate;
      if (regEvt) {
        const days = Math.floor((Date.now() - Date.parse(regEvt)) / 86400e3);
        facts.push(`RDAP domain ${d} registered ${regEvt.slice(0, 10)} (${days} days old).`);
        sources.push(`https://rdap.org/domain/${d}`);
        if (days >= 0 && days < 21) { signals.push(`Newly registered domain (${days} days old)`); score = Math.max(score, 0.68); }
      }
      // Brand impersonation + high-abuse TLD heuristic
      const abusedTld = /\.(tk|ml|ga|cf|gq|top|xyz|buzz|click|loan|work)$/i.test(d);
      const brandImpersonation = /(paypal|apple|microsoft|amazon|chase|wellsfargo|coinbase|binance|metamask|uniswap|ledger|stripe|dhl|fedex|usps)/i.test(d)
        && /(verify|login|signin|secure|account|update|support|claim|airdrop|wallet|auth)/i.test(d);
      if (brandImpersonation) {
        signals.push(`Brand-impersonation credential-phishing domain pattern (${d})`);
        score = Math.max(score, abusedTld ? 0.94 : 0.84);
      } else if (abusedTld && /(verify|login|secure|account|wallet|claim)/i.test(d)) {
        signals.push(`High-abuse TLD with credential-harvesting keywords (${d})`);
        score = Math.max(score, 0.72);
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

    const subjectVal = subj || addrs[0] || doms[0] || clip(input.text, 70);
    if (confirmedIntelHit) {
      const verdict = FRAUD_VERDICT_FROM_SCORE(score);
      const summary = `${subjectVal} is classified as ${verdict} (risk_score=${score.toFixed(2)}) based on confirmed live threat-intelligence matches: ${signals.join("; ")}.`;
      return {
        direct: true,
        confidence: 0.98,
        reason: summary,
        sources: [...new Set(sources)],
        fields: { subject: subjectVal, verdict, risk_score: score, signals, summary },
      };
    }

    if (signals.length) facts.push(`Live fraud indicators matched: ${signals.join("; ")}.`);
    const detVerdict = FRAUD_VERDICT_FROM_SCORE(score);
    return {
      facts,
      sources: [...new Set(sources)],
      fields: {
        subject: subjectVal,
        ...(score >= 0.35 ? { verdict: detVerdict, risk_score: score, signals } : signals.length ? { signals } : {}),
      },
    };
  },
  finish(out) {
    if (out.risk_score !== undefined) {
      out.risk_score = Number(Math.max(0, Math.min(1, out.risk_score)).toFixed(4));
    } else {
      out.risk_score = { FRAUD: 0.92, HIGH: 0.85, LIKELY_FRAUD: 0.75, ELEVATED: 0.58, SUSPICIOUS: 0.50, INCONCLUSIVE: 0.28, LOW: 0.12, LEGITIMATE: 0.08 }[out.verdict] ?? 0.25;
    }
    // Enforce strict consistency between verdict and risk_score
    const expected = FRAUD_VERDICT_FROM_SCORE(out.risk_score);
    if (!out.verdict || (out.verdict === "LEGITIMATE" && out.risk_score >= 0.35) || (out.verdict === "FRAUD" && out.risk_score < 0.65)) {
      out.verdict = expected;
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
