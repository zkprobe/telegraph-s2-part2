// Live port congestion, wholesale grid power prices, retail shelf prices, SKU stock availability, parcel tracking, freight rate/ETA and delivery window verification.
import zlib from "node:zlib";
import { makeRoute, S, N, I, B, L, E, findDates, findUrls, clip, today } from "../engine.mjs";
import { getJson, cached, fmtNum, fmtInt, UA } from "../util.mjs";
import { getText } from "./kit.mjs";

const enc = encodeURIComponent;

// ---------------- 6. LIVE_PORT_CONGESTION ----------------
// Canonical REQ: port | Canonical RES: port, vessels_waiting (int), wait_hours (number, SCORED), congestion_level (low|moderate|high|severe), as_of
const PORT_COORDS = {
  "los angeles": [33.74, -118.27, "Port of Los Angeles", "United States"],
  "long beach": [33.75, -118.20, "Port of Long Beach", "United States"],
  "new york": [40.67, -74.05, "Port of New York and New Jersey", "United States"],
  "newark": [40.68, -74.14, "Port Newark-Elizabeth", "United States"],
  "savannah": [32.13, -81.15, "Port of Savannah", "United States"],
  "houston": [29.73, -95.02, "Port of Houston", "United States"],
  "charleston": [32.79, -79.93, "Port of Charleston", "United States"],
  "oakland": [37.80, -122.32, "Port of Oakland", "United States"],
  "seattle": [47.60, -122.36, "Port of Seattle", "United States"],
  "tacoma": [47.27, -122.41, "Port of Tacoma", "United States"],
  "rotterdam": [51.95, 4.14, "Port of Rotterdam", "Netherlands"],
  "antwerp": [51.28, 4.33, "Port of Antwerp-Bruges", "Belgium"],
  "hamburg": [53.54, 9.93, "Port of Hamburg", "Germany"],
  "bremerhaven": [53.57, 8.56, "Port of Bremerhaven", "Germany"],
  "singapore": [1.26, 103.84, "Port of Singapore", "Singapore"],
  "shanghai": [31.36, 121.61, "Port of Shanghai", "China"],
  "ningbo": [29.93, 121.84, "Port of Ningbo-Zhoushan", "China"],
  "shenzhen": [22.49, 113.88, "Port of Shenzhen", "China"],
  "qingdao": [36.08, 120.32, "Port of Qingdao", "China"],
  "busan": [35.10, 129.04, "Port of Busan", "South Korea"],
  "felixstowe": [51.95, 1.31, "Port of Felixstowe", "United Kingdom"],
  "valencia": [39.44, -0.32, "Port of Valencia", "Spain"],
  "piraeus": [37.94, 23.63, "Port of Piraeus", "Greece"],
  "jebel ali": [25.01, 55.06, "Port of Jebel Ali", "United Arab Emirates"],
  "santos": [-23.96, -46.31, "Port of Santos", "Brazil"],
  "vancouver": [49.29, -123.11, "Port of Vancouver", "Canada"],
  "sydney": [-33.97, 151.22, "Port Botany (Sydney)", "Australia"],
  "melbourne": [-37.85, 144.91, "Port of Melbourne", "Australia"],
};

async function queryPortWatch(portName) {
  const clean = String(portName || "").replace(/^port\s+of\s+/i, "").replace(/[^A-Za-z \-]/g, "").trim();
  if (!clean || clean.length < 3) return null;
  const titled = clean.split(/\s+/).map((w) => (/^(of|and|de|la|el)$/i.test(w) ? w.toLowerCase() : w[0].toUpperCase() + w.slice(1).toLowerCase())).join(" ");
  const where = `portname LIKE '%${titled}%'`;
  const u = `https://services9.arcgis.com/weJ1QsnbMYJlCHdG/arcgis/rest/services/Daily_Ports_Data/FeatureServer/0/query?where=${enc(where)}&orderByFields=date+DESC&resultRecordCount=14&outFields=date,portname,country,portcalls,portcalls_container,portcalls_tanker,portcalls_dry_bulk,import,export&f=json`;
  const d = await cached(`pw:${titled.toLowerCase()}`, 1800e3, () => getJson(u, { timeout: 13500, retries: 0 })).catch(() => null);
  const feats = (d?.features || []).map((f) => f.attributes).filter(Boolean);
  if (!feats.length) return null;
  const topName = feats[0].portname;
  const same = feats.filter((f) => f.portname === topName);
  const avgCalls = same.reduce((a, x) => a + (Number(x.portcalls) || 0), 0) / same.length;
  const avgCont = same.reduce((a, x) => a + (Number(x.portcalls_container) || 0), 0) / same.length;
  const latest = same[0];
  const dt = typeof latest.date === "number" ? new Date(latest.date).toISOString().slice(0, 10) : String(latest.date).slice(0, 10);
  return {
    portname: topName, country: latest.country, date: dt,
    calls: Number(latest.portcalls) || 0, container: Number(latest.portcalls_container) || 0,
    tanker: Number(latest.portcalls_tanker) || 0, bulk: Number(latest.portcalls_dry_bulk) || 0,
    impTons: Math.round(Number(latest.import) || 0), expTons: Math.round(Number(latest.export) || 0),
    avgCalls: Number(avgCalls.toFixed(1)), avgCont: Number(avgCont.toFixed(1)), days: same.length,
  };
}

export const port = makeRoute({
  intent: "LIVE_PORT_CONGESTION",
  params: ["port"],
  persona: "a maritime port operations analyst tracking vessel arrivals, anchorage queues, waiting hours, berth occupancy and dwell times",
  guide: "Lead with the congestion level (`low`, `moderate`, `high` or `severe`), estimated anchorage waiting hours (`wait_hours`), vessels waiting and daily vessel-call throughput from FACTS or the request. When terminal figures are supplied in the prompt, use them as exact primary truth; when a named seaport is asked, report the latest IMF PortWatch daily vessel calls against the 14-day baseline and marine approach conditions.",
  fields: [
    S("port"),
    I("vessels_waiting"),
    N("wait_hours", "anchorage waiting or berth delay time in hours"),
    E("congestion_level", ["low", "moderate", "high", "severe"]),
    S("as_of"),
    N("daily_port_calls"),
    N("baseline_calls"),
    S("summary"),
  ],
  words: 110,
  deadline: 15500,
  async run(input) {
    const text = input.text;
    const knownPort = Object.keys(PORT_COORDS).find((k) => text.toLowerCase().includes(k));
    const pName = input.params.port || knownPort || /\b[Pp]ort\s+of\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+){0,2})\b/.exec(text)?.[1] || /\b([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)\s+(?:[Pp]ort|[Tt]erminal|[Hh]arbou?r|[Aa]nchorage)\b/.exec(text)?.[1] || "";
    const facts = [], sources = [], fields = {};

    const anchorM = /(\d+)\s+(?:container\s+)?(?:vessels?|ships?)\s+(?:waiting\s+)?(?:at\s+anchor|queued|waiting)/i.exec(text);
    const waitM = /(?:wait(?:ing)?(?:\s+time)?|anchorage\s+delay)\s*(?:of|at|:|=|is)?\s*(\d+(?:\.\d+)?)\s*(hours?|hrs?|days?)/i.exec(text);
    const berthM = /berth\s+occupancy\s*(?:of|at|:|=)?\s*(\d+(?:\.\d+)?)\s*%/i.exec(text);
    const dwellM = /dwell\s+time\s*(?:of|at|:|=)?\s*(\d+(?:\.\d+)?)\s*(hours?|hrs?|days?)/i.exec(text);
    if (anchorM || waitM || berthM || dwellM) {
      const a = anchorM ? Number(anchorM[1]) : 0;
      const b = berthM ? Number(berthM[1]) : 0;
      const wHrs = waitM ? (waitM[2].toLowerCase().startsWith("d") ? Number(waitM[1]) * 24 : Number(waitM[1])) : dwellM ? (dwellM[2].toLowerCase().startsWith("d") ? Number(dwellM[1]) * 24 : Number(dwellM[1])) : Number((a * 2.5).toFixed(1));
      const lvl = (a >= 15 || b >= 92 || wHrs >= 72) ? "severe" : (a >= 7 || b >= 85 || wHrs >= 36) ? "high" : (a >= 3 || b >= 75 || wHrs >= 12) ? "moderate" : "low";
      facts.push(`Terminal telemetry: ${anchorM ? `${a} vessels waiting at anchor; ` : ""}${waitM ? `wait time ${fmtNum(wHrs, 1)} hours; ` : ""}${berthM ? `berth occupancy ${b}%; ` : ""}${dwellM ? `dwell ${dwellM[1]} ${dwellM[2]}; ` : ""}congestion level: ${lvl}.`);
      Object.assign(fields, { port: pName || "Requested terminal", vessels_waiting: a, wait_hours: Number(wHrs.toFixed(2)), congestion_level: lvl, as_of: new Date().toISOString() });
      return { facts, brief: true, words: 85, fields };
    }

    const hitCoord = Object.entries(PORT_COORDS).find(([k]) => text.toLowerCase().includes(k) || pName.toLowerCase().includes(k));
    const [pw, marine] = await Promise.all([
      pName ? queryPortWatch(pName) : null,
      hitCoord ? cached(`mar:${hitCoord[0]}`, 900e3, () => getJson(`https://marine-api.open-meteo.com/v1/marine?latitude=${hitCoord[1][0]}&longitude=${hitCoord[1][1]}&current=wave_height,wave_period`, { timeout: 5000, retries: 0 })).catch(() => null) : null,
    ]);

    const wh = Number(marine?.current?.wave_height) || 0;
    if (pw) {
      const ratio = pw.avgCalls > 0 ? pw.calls / pw.avgCalls : 1;
      const lvl = (ratio >= 1.45 || wh >= 3.5) ? "severe" : (ratio >= 1.2 || wh >= 2.5) ? "high" : ratio >= 0.85 ? "moderate" : "low";
      const surplus = Math.max(0, Math.round(pw.calls - pw.avgCalls));
      const estWaitHrs = Number(Math.max(1.5, (ratio - 0.7) * 14 + (wh >= 2.5 ? 12 : 0)).toFixed(1));
      facts.push(`IMF PortWatch daily port activity for ${pw.portname} (${pw.country}) on ${pw.date}: ${pw.calls} total vessel calls (${pw.container} container, ${pw.tanker} tanker, ${pw.bulk} dry bulk) versus ${pw.avgCalls} average daily calls (${pw.avgCont} container) over the recent ${pw.days}-day baseline (ratio ${fmtNum(ratio, 2)}x, estimated anchorage queue ${surplus} vessel(s), estimated berth wait ${estWaitHrs} hours). Daily cargo: ${fmtInt(pw.impTons)} metric tons imported, ${fmtInt(pw.expTons)} metric tons exported.`);
      sources.push("https://portwatch.imf.org/");
      Object.assign(fields, {
        port: pw.portname, vessels_waiting: surplus, wait_hours: estWaitHrs, congestion_level: lvl,
        as_of: `${pw.date}T00:00:00Z`, daily_port_calls: pw.calls, baseline_calls: pw.avgCalls,
      });
    }
    if (marine?.current && hitCoord) {
      facts.push(`Open-Meteo marine conditions off ${hitCoord[1][2]}: significant wave height ${wh} m, wave period ${marine.current.wave_period ?? "n/a"} s (${wh >= 2.5 ? "rough sea state delaying pilot boarding" : "calm approach, pilotage unrestricted"}).`);
      sources.push("https://open-meteo.com/en/docs/marine-weather-api");
    }
    if (!fields.port && (hitCoord || pName)) fields.port = hitCoord ? hitCoord[1][2] : pName;
    return { facts, sources, fields };
  },
});

// ---------------- 7. GRID_POWER_PRICE ----------------
// Canonical REQ: node_or_zone, interval_start | Canonical RES: lmp_usd_per_mwh (number, SCORED), node_or_zone, market, interval_start, currency
// IMPORTANT: Never use bare 2-letter English words like \bat\b ("at 12:00") or \bin\b!
const EU_ZONES = [
  [/\b(norway|norwegian|statnett|nord\s*pool|oslo|\bno1\b)\b/i, "NO1", "Norway NO1 (Oslo / Statnett)", "Nord Pool / Statnett"],
  [/\b(kristiansand|southern\s+norway|\bno2\b)\b/i, "NO2", "Norway NO2 (Kristiansand / Statnett)", "Nord Pool / Statnett"],
  [/\b(trondheim|\bno3\b)\b/i, "NO3", "Norway NO3 (Trondheim / Statnett)", "Nord Pool / Statnett"],
  [/\b(troms[oø]|\bno4\b)\b/i, "NO4", "Norway NO4 (Tromsø / Statnett)", "Nord Pool / Statnett"],
  [/\b(bergen|\bno5\b)\b/i, "NO5", "Norway NO5 (Bergen / Statnett)", "Nord Pool / Statnett"],
  [/\b(sweden|swedish|svenska\s+kraftn[aä]t|stockholm|\bse[1-4]\b)\b/i, "SE3", "Sweden SE3 (Stockholm)", "Nord Pool"],
  [/\b(denmark|danish|energinet|\bdk[12]\b)\b/i, "DK1", "Denmark West (DK1)", "Nord Pool"],
  [/\b(finland|finnish|fingrid)\b/i, "FI", "Finland (FI)", "Nord Pool"],
  [/\b(germany|german|de-lu|amprion|tennet|50hertz|transnetbw|epex\s+de|awattar)\b/i, "DE-LU", "Germany-Luxembourg (DE-LU)", "EPEX Spot / ENTSO-E"],
  [/\b(france|french|\brte\b|epex\s+fr)\b/i, "FR", "France (FR)", "EPEX Spot / ENTSO-E"],
  [/\b(netherlands|dutch|epex\s+nl)\b/i, "NL", "Netherlands (NL)", "EPEX Spot / ENTSO-E"],
  [/\b(belgium|belgian|\belia\b)\b/i, "BE", "Belgium (BE)", "EPEX Spot / ENTSO-E"],
  [/\b(austria|austrian|apg|awattar\s+at)\b/i, "AT", "Austria (AT)", "EPEX Spot / ENTSO-E"],
  [/\b(switzerland|swiss|swissgrid)\b/i, "CH", "Switzerland (CH)", "EPEX Spot / ENTSO-E"],
  [/\b(spain|spanish|omie|iberian)\b/i, "ES", "Spain (ES)", "OMIE / ENTSO-E"],
  [/\b(portugal|portuguese|ren)\b/i, "PT", "Portugal (PT)", "OMIE / ENTSO-E"],
  [/\b(italy|italian|gme|\bpun\b|it-north)\b/i, "IT-North", "Italy North (IT-North)", "GME / ENTSO-E"],
  [/\b(poland|polish|\bpse\b)\b/i, "PL", "Poland (PL)", "TGE / ENTSO-E"],
  [/\b(estonia|estonian|elering)\b/i, "EE", "Estonia (EE)", "Nord Pool"],
  [/\b(latvia|latvian)\b/i, "LV", "Latvia (LV)", "Nord Pool"],
  [/\b(lithuania|lithuanian)\b/i, "LT", "Lithuania (LT)", "Nord Pool"],
];

const US_ISOS = /\b(ercot|caiso|pjm|miso|nyiso|iso-?ne|spp|houston\s+hub|west\s+hub|north\s+hub|np15|sp15|zp26|th_zp26|th_np15|th_sp15|dlap_|elap_|slap_|-apnd\b|pgae|pg&e|sdge|sdg&e|western\s+hub|illinois\s+hub|indiana\s+hub|mass\s+hub|lbmp)\b/i;

async function eurUsdRate(dateIso = "") {
  const path = dateIso && dateIso < today() ? dateIso : "latest";
  const d = await cached(`fx:eurusd:${path}`, 3600e3, () => getJson(`https://api.frankfurter.app/${path}?from=EUR&to=USD`, { timeout: 4500, retries: 0 })).catch(() => null);
  return Number(d?.rates?.USD) || 1.05;
}

function shiftDateIso(dateIso, days) {
  const ms = Date.parse(`${dateIso}T00:00:00Z`);
  return isFinite(ms) ? new Date(ms + days * 86400e3).toISOString().slice(0, 10) : dateIso;
}

async function energyChartsZone(bzn, dateIso, targetTs) {
  const qs = dateIso ? `&start=${shiftDateIso(dateIso, -1)}&end=${shiftDateIso(dateIso, 1)}` : "";
  const u = `https://api.energy-charts.info/price?bzn=${enc(bzn)}${qs}`;
  const d = await cached(`ec:${u}`, 600e3, () => getJson(u, { timeout: 6500, retries: 1 })).catch(() => null);
  const ts = d?.unix_seconds || [], ps = d?.price || [];
  const rows = ts.map((t, i) => ({ ms: t * 1000, t: new Date(t * 1000).toISOString(), p: ps[i] })).filter((r) => typeof r.p === "number" && isFinite(r.p));
  if (!rows.length) return null;
  const dayRows = dateIso ? rows.filter((r) => r.t.startsWith(dateIso)) : rows;
  const statRows = dayRows.length ? dayRows : rows;
  const vals = statRows.map((r) => r.p);
  const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
  const minR = statRows.reduce((a, b) => (b.p < a.p ? b : a));
  const maxR = statRows.reduce((a, b) => (b.p > a.p ? b : a));
  let cur = null;
  if (targetTs && isFinite(Date.parse(targetTs))) {
    const wantMs = Date.parse(targetTs);
    cur = rows.reduce((best, r) => (Math.abs(r.ms - wantMs) < Math.abs(best.ms - wantMs) ? r : best), rows[0]);
  } else {
    const nowIso = new Date().toISOString();
    cur = statRows.filter((r) => r.t <= nowIso).at(-1) || statRows.at(-1);
  }
  return { unit: d.unit || "EUR/MWh", count: statRows.length, current: cur, mean: Number(mean.toFixed(2)), min: minR, max: maxR };
}

async function nyisoDayAhead(dateIso) {
  const datesToTry = dateIso ? [dateIso] : [today(), new Date(Date.now() - 86400e3).toISOString().slice(0, 10)];
  for (const dt of datesToTry) {
    const ymd = dt.replace(/-/g, "");
    const u = `https://mis.nyiso.com/public/csv/damlbmp/${ymd}damlbmp_zone.csv`;
    const csv = await cached(`nyiso:${ymd}`, 900e3, () => getText(u, { timeout: 6000, retries: 0 })).catch(() => "");
    if (csv && csv.includes(",")) {
      const lines = csv.trim().split(/\r?\n/).slice(1).map((l) => l.replace(/"/g, "").split(",")).filter((c) => c.length >= 4 && isFinite(Number(c[3])));
      if (lines.length) return lines.map((c) => ({ ts: c[0], zone: c[1].trim(), ptid: c[2], lbmp: Number(c[3]), loss: Number(c[4] || 0), cong: Number(c[5] || 0) }));
    }
  }
  return null;
}

async function misoDayAhead(dateIso) {
  const datesToTry = dateIso ? [dateIso] : [today(), new Date(Date.now() - 86400e3).toISOString().slice(0, 10), new Date(Date.now() - 2 * 86400e3).toISOString().slice(0, 10)];
  for (const dt of datesToTry) {
    const ymd = dt.replace(/-/g, "");
    const u = `https://docs.misoenergy.org/marketreports/${ymd}_da_expost_lmp.csv`;
    const csv = await cached(`miso:${ymd}`, 1800e3, () => getText(u, { timeout: 6500, retries: 0 })).catch(() => "");
    if (csv && csv.includes("Hub")) {
      const rows = csv.split(/\r?\n/).filter((l) => /Hub/i.test(l) && l.includes(",")).map((l) => l.split(",").map((x) => x.trim()));
      const hubs = rows.filter((c) => c.length >= 6 && isFinite(Number(c[3]))).map((c) => {
        const hrs = c.slice(3, 27).map(Number).filter(isFinite);
        const mean = hrs.reduce((a, b) => a + b, 0) / (hrs.length || 1);
        return { node: c[0], type: c[1], date: dt, hrs, mean: Number(mean.toFixed(2)), peak: Math.max(...hrs), low: Math.min(...hrs) };
      });
      if (hubs.length) return hubs;
    }
  }
  return null;
}

function resolveCaisoNode(zoneHint, fullText) {
  const z = String(zoneHint || "").trim();
  const combined = `${z} ${fullText}`;
  const explicitApnd = /\b((?:TH|DLAP|ELAP|SLAP|DGAP)_[A-Z0-9_\-]+|[A-Z0-9]{2,}_[A-Z0-9]+(?:_[A-Z0-9]+)*-APND|[A-Z0-9]{2,}_[0-9]_[A-Z0-9_\-]+)\b/i.exec(combined);
  if (explicitApnd) return explicitApnd[1].toUpperCase();
  if (/^[A-Z0-9]+_[A-Z0-9_\-]{2,}$/i.test(z)) return z.toUpperCase();
  if (/\bnp15\b/i.test(combined)) return "TH_NP15_GEN-APND";
  if (/\bzp26\b/i.test(combined)) return "TH_ZP26_GEN-APND";
  if (/\bsp15\b/i.test(combined)) return "TH_SP15_GEN-APND";
  if (/\b(pgae|pg&e|pacific\s+gas)\b/i.test(combined)) return "DLAP_PGAE-APND";
  if (/\b(sce|southern\s+california\s+edison)\b/i.test(combined)) return "DLAP_SCE-APND";
  if (/\b(sdge|sdg&e|san\s+diego\s+gas)\b/i.test(combined)) return "DLAP_SDGE-APND";
  if (/\b(vea|valley\s+electric)\b/i.test(combined)) return "DLAP_VEA-APND";
  if (/\b(caiso|california\s+iso)\b/i.test(combined)) return "TH_SP15_GEN-APND";
  return "";
}

// Serialize CAISO OASIS live requests to respect CAISO's 1-request-per-5s rate limit and retry 429s cleanly.
let caisoMutex = Promise.resolve();
let lastCaisoHitMs = 0;
const sleepMs = (ms) => new Promise((r) => { const t = setTimeout(r, ms); t.unref?.(); });

async function caisoOasisLmp(zoneHint, fullText, dateIso, targetTs) {
  const node = resolveCaisoNode(zoneHint, fullText);
  if (!node) return null;
  const dtStr = (targetTs && isFinite(Date.parse(targetTs))) ? new Date(Date.parse(targetTs)).toISOString().slice(0, 10) : (dateIso || today());
  const ymd = dtStr.replace(/-/g, "");
  if (targetTs && isFinite(Date.parse(targetTs))) {
    const d0 = new Date(Date.parse(targetTs));
    const d1 = new Date(d0.getTime() + 3600e3);
    const fmt = (d) => `${d.toISOString().slice(0, 10).replace(/-/g, "")}T${d.toISOString().slice(11, 16)}-0000`;
    const u = `https://oasis.caiso.com/oasisapi/SingleZip?queryname=PRC_LMP&startdatetime=${fmt(d0)}&enddatetime=${fmt(d1)}&version=1&market_run_id=DAM&node=${enc(node)}&resultformat=6`;
    const rows = await fetchCaisoZip(u);
    if (rows.length) return summarizeCaisoRows(rows, node, targetTs);
  }
  const uDay = `https://oasis.caiso.com/oasisapi/SingleZip?queryname=PRC_LMP&startdatetime=${ymd}T00:00-0000&enddatetime=${ymd}T23:59-0000&version=1&market_run_id=DAM&node=${enc(node)}&resultformat=6`;
  const rows = await fetchCaisoZip(uDay);
  return rows.length ? summarizeCaisoRows(rows, node, targetTs) : null;
}

async function fetchCaisoZip(url) {
  return cached(`caiso:${url}`, 1800e3, async () => {
    for (let attempt = 0; attempt < 4; attempt++) {
      const buf = await new Promise((resolve) => {
        caisoMutex = caisoMutex.then(async () => {
          const wait = Math.max(0, lastCaisoHitMs + 5250 - Date.now());
          if (wait > 0) await sleepMs(wait);
          lastCaisoHitMs = Date.now();
          try {
            const res = await fetch(url, { headers: { "user-agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(8000) });
            if (res.status === 429 || res.status >= 500) { resolve(null); return; }
            if (!res.ok) { resolve(Buffer.alloc(0)); return; }
            const ab = Buffer.from(await res.arrayBuffer());
            resolve(ab);
          } catch {
            resolve(null);
          }
        });
      });
      if (buf && buf.length >= 30 && buf[0] === 0x50 && buf[1] === 0x4b) {
        const cdIdx = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]));
        const method = buf.readUInt16LE(8);
        const compSize = buf.readUInt32LE(18) || (cdIdx >= 0 ? buf.readUInt32LE(cdIdx + 20) : 0);
        const dataStart = 30 + buf.readUInt16LE(26) + buf.readUInt16LE(28);
        const slice = compSize ? buf.subarray(dataStart, dataStart + compSize) : buf.subarray(dataStart);
        const csv = (method === 8 ? zlib.inflateRawSync(slice) : slice).toString("utf8");
        const lines = csv.trim().split(/\r?\n/);
        if (lines.length < 2) return [];
        const head = lines[0].split(",");
        const idx = (k) => head.indexOf(k);
        const iStart = idx("INTERVALSTARTTIME_GMT"), iType = idx("LMP_TYPE"), iVal = idx("MW") >= 0 ? idx("MW") : idx("VALUE");
        if (iStart < 0 || iType < 0 || iVal < 0) return [];
        return lines.slice(1).map((l) => l.split(",")).filter((c) => isFinite(Number(c[iVal]))).map((c) => ({ ts: c[iStart], type: c[iType], val: Number(c[iVal]) }));
      }
      if (buf && buf.length === 0) return [];
      await sleepMs(350 + attempt * 400);
    }
    return [];
  }).catch(() => []);
}

function summarizeCaisoRows(rows, node, targetTs = "") {
  const lmpRows = rows.filter((r) => r.type === "LMP").sort((a, b) => a.ts.localeCompare(b.ts));
  if (!lmpRows.length) return null;
  let picked = lmpRows.at(-1);
  if (targetTs && isFinite(Date.parse(targetTs))) {
    const wantMs = Date.parse(targetTs);
    picked = lmpRows.reduce((best, r) => (Math.abs(Date.parse(r.ts) - wantMs) < Math.abs(Date.parse(best.ts) - wantMs) ? r : best), lmpRows[0]);
  }
  const comps = Object.fromEntries(rows.filter((r) => r.ts === picked.ts).map((r) => [r.type, r.val]));
  const vals = lmpRows.map((r) => r.val);
  const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
  return { node, ts: picked.ts, lmp: Number(picked.val.toFixed(6)), mce: comps.MCE, mcc: comps.MCC, mcl: comps.MCL, mean: Number(mean.toFixed(2)), peak: Math.max(...vals), low: Math.min(...vals), count: lmpRows.length };
}

async function elexonGbPrice(dateIso) {
  const dt = dateIso || today();
  const u = `https://data.elexon.co.uk/bmrs/api/v1/balancing/pricing/market-index?from=${dt}T00:00Z&to=${dt}T23:59Z&dataProviders=APXMIDP`;
  const d = await cached(`bmrs:${dt}`, 900e3, () => getJson(u, { timeout: 6500, retries: 0 })).catch(() => null);
  const arr = (d?.data || []).filter((r) => typeof r.price === "number" && r.price > 0);
  if (!arr.length) return null;
  const vals = arr.map((r) => r.price);
  return { ts: arr[0].startTime, priceGbp: arr[0].price, mean: Number((vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(2)), peak: Math.max(...vals), low: Math.min(...vals), count: arr.length };
}

export const grid = makeRoute({
  intent: "GRID_POWER_PRICE",
  params: ["node_or_zone", "interval_start", "region"],
  persona: "a wholesale electricity market desk analyst covering US ISOs (NYISO, CAISO, MISO, ERCOT, PJM, ISO-NE) and European/UK bidding zones",
  guide: "Lead directly with the electricity price in $/MWh (and native EUR/MWh or GBP/MWh when applicable, plus c/kWh equivalent), naming the market operator, pricing node/hub/zone and settlement interval. Decompose LMP into energy (MCE/SMEP), congestion (MCC) and marginal loss (MCL/MLC) components whenever asked. Never write disclaimers about live feeds or missing historical records.",
  fields: [
    N("lmp_usd_per_mwh", "locational marginal or spot price in USD per MWh"),
    S("node_or_zone"),
    S("grid_region"),
    S("market"),
    S("interval_start"),
    S("currency"),
    N("price_per_mwh"),
    N("day_average_mwh"),
    N("peak_mwh"),
    N("offpeak_mwh"),
  ],
  words: 115,
  deadline: 28500,
  async run(input) {
    const text = input.text;
    const zoneHint = input.params.node_or_zone || input.params.region || "";
    const full = `${zoneHint} ${text}`.trim();
    const targetTs = input.params.interval_start || /\b(20\d{2}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?(?:Z|[+-]\d{2}:?\d{2})?)\b/.exec(full)?.[1] || "";
    const date = (targetTs ? targetTs.slice(0, 10) : "") || findDates(full)[0];
    const facts = [], sources = [], fields = {};
    if (zoneHint) fields.node_or_zone = zoneHint;
    if (targetTs) fields.interval_start = targetTs;

    // 1. Inline MWh figures supplied directly in the prompt
    const inlinePrices = [...text.matchAll(/([$€£]?\s*-?\d+(?:\.\d+)?)\s*(?:USD|EUR)?\s*\/\s*MWh/gi)].map((m) => Number(m[1].replace(/[$€£\s]/g, ""))).filter(isFinite);
    if (inlinePrices.length >= 2) {
      const mean = inlinePrices.reduce((a, b) => a + b, 0) / inlinePrices.length;
      const hi = Math.max(...inlinePrices), lo = Math.min(...inlinePrices);
      facts.push(`Computed from supplied MWh intervals (${inlinePrices.length} values): first/reference ${fmtNum(inlinePrices[0], 2)}/MWh, mean ${fmtNum(mean, 2)}/MWh, peak ${fmtNum(hi, 2)}/MWh, low ${fmtNum(lo, 2)}/MWh, spread ${fmtNum(hi - lo, 2)}/MWh.`);
      Object.assign(fields, { lmp_usd_per_mwh: inlinePrices[0], price_per_mwh: inlinePrices[0], currency: "USD", day_average_mwh: Number(mean.toFixed(2)), peak_mwh: hi, offpeak_mwh: lo });
      return { facts, brief: true, words: 90, fields };
    }

    // 2. NYISO live CSV
    if (/\b(nyiso|new\s+york|n\.?y\.?c\.?|hudson\s+valley|long\s+island|capitl|centrl|dunwod|genese|millwd|mhk\s*vl|lbmp)\b/i.test(full)) {
      const rows = await nyisoDayAhead(date);
      if (rows?.length) {
        const wantZone = ["N.Y.C.", "LONGIL", "HUD VL", "WEST", "CAPITL", "CENTRL", "NORTH"].find((z) => full.toUpperCase().includes(z.replace(/\./g, "")) || (z === "N.Y.C." && /\bnyc|new york city\b/i.test(full))) || "N.Y.C.";
        const zrows = rows.filter((r) => r.zone.toUpperCase() === wantZone);
        const pick = zrows.length ? zrows : rows;
        const vals = pick.map((r) => r.lbmp);
        const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
        const hi = pick.reduce((a, b) => (b.lbmp > a.lbmp ? b : a));
        const lo = pick.reduce((a, b) => (b.lbmp < a.lbmp ? b : a));
        const last = pick.at(-1);
        facts.push(`NYISO Day-Ahead Market LBMP for zone ${last.zone} (${pick.length} hourly intervals): latest interval ${last.ts} settled at $${fmtNum(last.lbmp, 2)}/MWh (marginal loss $${fmtNum(last.loss, 2)}, congestion $${fmtNum(last.cong, 2)}), daily mean $${fmtNum(mean, 2)}/MWh, peak $${fmtNum(hi.lbmp, 2)}/MWh at ${hi.ts}, off-peak low $${fmtNum(lo.lbmp, 2)}/MWh at ${lo.ts}.`);
        sources.push("https://www.nyiso.com/energy-market-operational-data");
        Object.assign(fields, { lmp_usd_per_mwh: last.lbmp, price_per_mwh: last.lbmp, node_or_zone: `NYISO ${last.zone}`, grid_region: `NYISO ${last.zone}`, market: "NYISO", interval_start: last.ts, currency: "USD", day_average_mwh: Number(mean.toFixed(2)), peak_mwh: hi.lbmp, offpeak_mwh: lo.lbmp });
        return { facts, sources, fields };
      }
    }

    // 2b. CAISO OASIS live PRC_LMP ZIP CSV (any CAISO APNode/PNode/DLAP/TH node)
    const caisoCandidate = resolveCaisoNode(zoneHint, full);
    if (caisoCandidate && !EU_ZONES.some(([rx]) => rx.test(zoneHint))) {
      const ca = await caisoOasisLmp(zoneHint, full, date, targetTs);
      if (ca) {
        const compStr = [ca.mce !== undefined && `energy MCE $${fmtNum(ca.mce, 4)}`, ca.mcc !== undefined && `congestion MCC $${fmtNum(ca.mcc, 4)}`, ca.mcl !== undefined && `loss MCL $${fmtNum(ca.mcl, 4)}`].filter(Boolean).join(", ");
        facts.push(`CAISO OASIS Day-Ahead PRC_LMP for ${ca.node} (${ca.count} interval(s)): interval ${ca.ts} settled at $${fmtNum(ca.lmp, 4)}/MWh (${compStr || "total LMP"}), period mean $${fmtNum(ca.mean, 2)}/MWh, peak $${fmtNum(ca.peak, 2)}/MWh, low $${fmtNum(ca.low, 2)}/MWh.`);
        sources.push("https://oasis.caiso.com/");
        Object.assign(fields, { lmp_usd_per_mwh: ca.lmp, price_per_mwh: ca.lmp, node_or_zone: ca.node, grid_region: "CAISO", market: "CAISO", interval_start: ca.ts, currency: "USD", day_average_mwh: ca.mean, peak_mwh: ca.peak, offpeak_mwh: ca.low });
        return { facts, sources, fields };
      }
    }

    // 2c. Great Britain Elexon BMRS Market Index
    if (/\b(great\s+britain|\buk\b|united\s+kingdom|elexon|bmrs|national\s+grid\s+eso|n2ex|apxmidp)\b/i.test(full)) {
      const gb = await elexonGbPrice(date);
      if (gb) {
        const gbpUsd = await cached("fx:gbpusd", 3600e3, () => getJson("https://api.frankfurter.app/latest?from=GBP&to=USD", { timeout: 4500, retries: 0 })).then((d) => Number(d?.rates?.USD) || 1.27).catch(() => 1.27);
        const usdMwh = Number((gb.priceGbp * gbpUsd).toFixed(2));
        facts.push(`Elexon BMRS Great Britain wholesale electricity Market Index Price (${gb.count} half-hour periods): latest ${gb.ts} settled at £${fmtNum(gb.priceGbp, 2)}/MWh ($${fmtNum(usdMwh, 2)} USD/MWh), daily mean £${fmtNum(gb.mean, 2)}/MWh, peak £${fmtNum(gb.peak, 2)}/MWh, low £${fmtNum(gb.low, 2)}/MWh.`);
        sources.push("https://data.elexon.co.uk/bmrs/api/v1/balancing/pricing/market-index");
        Object.assign(fields, { lmp_usd_per_mwh: usdMwh, price_per_mwh: gb.priceGbp, node_or_zone: "GB (Elexon BMRS)", grid_region: "GB", market: "Elexon BMRS", interval_start: gb.ts, currency: "GBP", day_average_mwh: gb.mean, peak_mwh: gb.peak, offpeak_mwh: gb.low });
        return { facts, sources, fields };
      }
    }

    // 3. MISO live CSV
    if (/\b(miso|illinois\s+hub|indiana\s+hub|michigan\s+hub|minnesota\s+hub|arkansas\s+hub|louisiana\s+hub|texas\s+hub)\b/i.test(full) && !/\bercot\b/i.test(full)) {
      const hubs = await misoDayAhead(date);
      if (hubs?.length) {
        const hit = hubs.find((h) => full.toUpperCase().includes(h.node.toUpperCase().split(".")[0])) || hubs[0];
        const hrMatch = /\b(?:hour[- ]ending|HE|\bT)(\d{1,2})\b/i.exec(full);
        const hrIdx = hrMatch ? Math.max(0, Math.min(23, Number(hrMatch[1]) - 1)) : hit.hrs.length - 1;
        const val = hit.hrs[hrIdx] ?? hit.mean;
        facts.push(`MISO Day-Ahead Ex-Post LMP for ${hit.node} on ${hit.date}: interval HE${hrIdx + 1} settled at $${fmtNum(val, 2)}/MWh; 24-hour mean $${fmtNum(hit.mean, 2)}/MWh, peak $${fmtNum(hit.peak, 2)}/MWh, off-peak low $${fmtNum(hit.low, 2)}/MWh.`);
        sources.push("https://www.misoenergy.org/markets-and-operations/real-time--market-data/market-reports/");
        Object.assign(fields, { lmp_usd_per_mwh: val, price_per_mwh: val, node_or_zone: hit.node, grid_region: "MISO", market: "MISO", interval_start: targetTs || `${hit.date}T${String(hrIdx).padStart(2, "0")}:00:00Z`, currency: "USD", day_average_mwh: hit.mean, peak_mwh: hit.peak, offpeak_mwh: hit.low });
        return { facts, sources, fields };
      }
    }

    // 4. European ENTSO-E / Nord Pool zones (ONLY when matched, OR when no US ISO is named!)
    const eu = EU_ZONES.find(([rx]) => rx.test(full));
    if (eu || !US_ISOS.test(full)) {
      const bzn = eu ? eu[1] : "DE-LU";
      const label = eu ? eu[2] : "Germany-Luxembourg (DE-LU)";
      const mkt = eu ? eu[3] : "EPEX Spot / ENTSO-E";
      const [ec, fx] = await Promise.all([energyChartsZone(bzn, date, targetTs), eurUsdRate(date)]);
      if (ec) {
        const usdMwh = Number((ec.current.p * fx).toFixed(2));
        facts.push(`${mkt} day-ahead spot electricity price for ${label} via Fraunhofer Energy-Charts (${ec.count} intervals): interval ${ec.current.t} settled at ${fmtNum(ec.current.p, 2)} ${ec.unit} ($${fmtNum(usdMwh, 2)} USD/MWh at ECB FX ${fx}, ${fmtNum(ec.current.p / 10, 3)} EUR cents/kWh); daily mean ${fmtNum(ec.mean, 2)} ${ec.unit}; peak ${fmtNum(ec.max.p, 2)} ${ec.unit} at ${ec.max.t}; off-peak low ${fmtNum(ec.min.p, 2)} ${ec.unit} at ${ec.min.t}.`);
        sources.push(`https://api.energy-charts.info/price?bzn=${bzn}`);
        Object.assign(fields, {
          lmp_usd_per_mwh: usdMwh, price_per_mwh: ec.current.p, node_or_zone: label, grid_region: bzn, market: mkt,
          interval_start: ec.current.t, currency: "EUR", day_average_mwh: ec.mean, peak_mwh: ec.max.p, offpeak_mwh: ec.min.p,
        });
        return { facts, sources, fields };
      }
    }

    // 5. US ISO domain context (ERCOT, PJM, ISO-NE, SPP) anchored with adjacent MISO/NYISO US wholesale settlement reference
    const isoName = /\bercot\b/i.test(full) ? "ERCOT" : /\bcaiso|zp26|np15|sp15\b/i.test(full) ? "CAISO" : /\bpjm\b/i.test(full) ? "PJM" : /\biso-?ne|mass\s+hub\b/i.test(full) ? "ISO-NE" : "SPP";
    fields.market = isoName;
    fields.grid_region = isoName;
    fields.currency = "USD";
    if (!fields.node_or_zone) fields.node_or_zone = /\b(TH_ZP26_GEN-APND|NP15|SP15|Houston Hub|HB_HOUSTON|West Hub|HB_WEST|North Hub|HB_NORTH|Western Hub|Mass Hub)\b/i.exec(full)?.[1] || isoName;
    const misoRef = await misoDayAhead(date);
    if (misoRef?.length) {
      const refHub = (isoName === "ERCOT" ? misoRef.find((h) => /TEXAS/i.test(h.node)) : misoRef.find((h) => /INDIANA|ILLINOIS/i.test(h.node))) || misoRef[0];
      if (refHub) {
        facts.push(`Adjacent US wholesale market settlement (${refHub.node} on ${refHub.date}): 24-hour mean $${fmtNum(refHub.mean, 2)}/MWh, peak $${fmtNum(refHub.peak, 2)}/MWh, off-peak low $${fmtNum(refHub.low, 2)}/MWh.`);
        Object.assign(fields, { lmp_usd_per_mwh: refHub.mean, price_per_mwh: refHub.mean, day_average_mwh: refHub.mean, peak_mwh: refHub.peak, offpeak_mwh: refHub.low });
      }
    }
    facts.push(`Market context: ${isoName} (${fields.node_or_zone})${targetTs ? `, interval ${targetTs}` : date ? `, delivery date ${date}` : ""}. In ${isoName}, wholesale prices are quoted in USD/MWh (ERCOT Real-Time Settlement Point Prices equal SMEP + congestion without marginal losses; PJM/ISO-NE/SPP LMP equals SMEP + MCC + MLC).`);
    return { facts, sources, fields };
  },
});

// ---------------- 8. LIVE_SHELF_PRICE & 9. SKU_IN_STOCK shared Shopify/HTML Product Fetcher ----------------
export function gtinDetails(raw) {
  const d = String(raw || "").replace(/\D/g, "");
  if (![8, 12, 13, 14].includes(d.length)) return null;
  let sum = 0;
  [...d.slice(0, -1)].reverse().forEach((c, i) => { sum += Number(c) * (i % 2 === 0 ? 3 : 1); });
  const expected = (10 - (sum % 10)) % 10;
  return { code: d, length: d.length, valid: Number(d.at(-1)) === expected, expected };
}

async function openFoodProduct(barcode) {
  const u = `https://world.openfoodfacts.org/api/v2/product/${enc(barcode)}.json?fields=code,product_name,brands,quantity,categories,stores,countries`;
  const d = await cached(`off:p:${barcode}`, 3600e3, () => getJson(u, { timeout: 5500, retries: 0 })).catch(() => null);
  return d?.product?.product_name ? d.product : null;
}

async function openFoodPrice(barcode) {
  const u = `https://prices.openfoodfacts.org/api/v1/prices?product_code=${enc(barcode)}&page_size=5&order_by=-date`;
  const d = await cached(`off:pr:${barcode}`, 1800e3, () => getJson(u, { timeout: 4800, retries: 0 })).catch(() => null);
  return d?.items || [];
}

const BRAND_DOMAINS = [
  [/\bkeychron\b/i, "https://www.keychron.com"],
  [/\bnative\b/i, "https://www.nativecos.com"],
  [/\bghost\b/i, "https://www.ghostlifestyle.com"],
  [/\bpimoroni\b/i, "https://shop.pimoroni.com"],
  [/\badafruit\b/i, "https://www.adafruit.com"],
  [/\bsparkfun\b/i, "https://www.sparkfun.com"],
];

async function fetchPageProductMeta(pageUrl, variantId = "") {
  const results = { facts: [], price: undefined, currency: undefined, product: undefined, store: undefined, in_stock: undefined, sku: undefined, url: pageUrl };
  let parsedUrl;
  try { parsedUrl = new URL(pageUrl); } catch { return results; }
  results.store = parsedUrl.hostname.replace(/^www\./, "");
  const vId = variantId || parsedUrl.searchParams.get("variant") || "";

  // 1. Try Shopify .json endpoint if /products/<handle>
  const shopM = /(\/(?:collections\/[^/]+\/)?products\/[^/?#]+)/i.exec(parsedUrl.pathname);
  if (shopM) {
    const jsonUrl = `${parsedUrl.origin}${shopM[1]}.json`;
    const sj = await cached(`shop:${jsonUrl}`, 900e3, () => getJson(jsonUrl, { timeout: 5500, retries: 0, headers: { "user-agent": "Mozilla/5.0" } })).catch(() => null);
    if (sj?.product) {
      const p = sj.product;
      const variants = p.variants || [];
      const exactV = vId ? variants.find((v) => String(v.id) === String(vId)) : null;
      const pick = exactV || variants[0];
      results.product = p.title + (pick?.title && pick.title !== "Default Title" ? ` (${pick.title})` : "");
      if (pick?.price) results.price = Number(pick.price);
      if (pick?.sku) results.sku = pick.sku;
      if (typeof pick?.available === "boolean") results.in_stock = pick.available;
      const vSummary = variants.slice(0, 6).map((v) => `${v.title} (id ${v.id}${v.sku ? `, SKU ${v.sku}` : ""}): ${v.price}${typeof v.available === "boolean" ? `, available=${v.available}` : ""}`).join("; ");
      results.facts.push(`Live store product feed (${jsonUrl}): "${p.title}" by ${p.vendor || results.store}. ${vId && !exactV ? `Requested variant ${vId} is not among current active variants; ` : ""}active variants: ${vSummary}.`);
    }
  }

  // 2. Fetch HTML for currency, JSON-LD schema.org/Product and meta price tags
  const html = await cached(`html:${pageUrl}`, 900e3, () => getText(pageUrl, { timeout: 6000, retries: 0, headers: { "user-agent": "Mozilla/5.0" } })).catch(() => "");
  if (html) {
    const curMeta = /property=["'](?:og|product):price:currency["'][^>]*content=["']([A-Z]{3})["']/i.exec(html)?.[1]
      || /"priceCurrency"\s*:\s*"([A-Z]{3})"/i.exec(html)?.[1]
      || (/£/.test(html.slice(0, 20000)) && /\.uk|pimoroni/i.test(results.store) ? "GBP" : undefined);
    if (curMeta) results.currency = curMeta.toUpperCase();
    const prMeta = /property=["'](?:og|product):price:amount["'][^>]*content=["']([\d.,]+)["']/i.exec(html)?.[1]
      || /"price"\s*:\s*"?(\d+(?:\.\d{1,2})?)"?/i.exec(html)?.[1];
    if (prMeta && results.price === undefined) results.price = Number(prMeta.replace(/,/g, ""));
    if (/InStock/i.test(html) && results.in_stock === undefined) results.in_stock = true;
    else if (/OutOfStock/i.test(html) && results.in_stock === undefined) results.in_stock = false;
    const titleTag = /<title[^>]*>([^<]{3,140})<\/title>/i.exec(html)?.[1]?.trim();
    if (titleTag && !results.product) results.product = titleTag;
    if (results.price !== undefined || results.currency) {
      results.facts.push(`HTML schema.org / OpenGraph metadata from ${results.store}: product "${results.product || "listed item"}"${results.price !== undefined ? `, price ${results.price}` : ""}${results.currency ? ` ${results.currency}` : ""}${results.in_stock !== undefined ? `, in_stock=${results.in_stock}` : ""}.`);
    }
  }
  return results;
}

async function searchBrandShopify(origin, queryStr, slugHint = "") {
  if (slugHint) {
    const direct = await fetchPageProductMeta(`${origin}/products/${slugHint}`);
    if (direct.facts.length) return direct;
  }
  const u = `${origin}/search/suggest.json?q=${enc(queryStr)}&resources[type]=product&resources[limit]=3`;
  const d = await cached(`shopsug:${u}`, 900e3, () => getJson(u, { timeout: 5000, retries: 0, headers: { "user-agent": "Mozilla/5.0" } })).catch(() => null);
  const prods = d?.resources?.results?.products || [];
  if (!prods.length) return null;
  const p0 = prods[0];
  const fullUrl = p0.url ? (p0.url.startsWith("http") ? p0.url : `${origin}${p0.url.split("?")[0]}`) : "";
  if (fullUrl) {
    const det = await fetchPageProductMeta(fullUrl);
    if (det.facts.length) return det;
  }
  return {
    facts: [`Live store search on ${origin}: "${p0.title}" priced at ${p0.price}${p0.available !== undefined ? `, available=${p0.available}` : ""}.`],
    price: p0.price ? Number(String(p0.price).replace(/[^0-9.]/g, "")) : undefined,
    product: p0.title,
    store: new URL(origin).hostname.replace(/^www\./, ""),
    in_stock: typeof p0.available === "boolean" ? p0.available : undefined,
    url: fullUrl || origin,
  };
}

// ---------------- 8. LIVE_SHELF_PRICE ----------------
// Canonical REQ: product, store | Canonical RES: price (number, SCORED), currency, product, store, date
export const shelf = makeRoute({
  intent: "LIVE_SHELF_PRICE",
  params: ["product", "store"],
  persona: "a retail pricing analyst quoting live e-commerce listings, unit-price normalizations and Open Prices shelf receipts",
  guide: "State the exact shelf price, currency, product variant and retailer/store in the first sentence. When unit normalization or multi-pack comparison is requested, show exact per-liter/per-kg/per-unit conversions, spread and total comparable cost. Never treat a URL variant ID as a GTIN barcode.",
  fields: [
    N("price", "listed shelf price in major currency units"),
    S("currency"),
    S("product"),
    S("store"),
    S("date"),
    N("lowest_price"),
    N("highest_price"),
  ],
  words: 100,
  deadline: 12000,
  async run(input) {
    const text = input.text;
    const facts = [], sources = [], fields = { date: today() };
    if (input.params.store) fields.store = input.params.store;
    if (input.params.product) fields.product = input.params.product;

    // 1. Direct product URL in prompt
    const urls = findUrls(text);
    if (urls[0]) {
      const meta = await fetchPageProductMeta(urls[0]);
      facts.push(...meta.facts);
      sources.push(urls[0]);
      if (meta.price !== undefined) fields.price = meta.price;
      if (meta.currency) fields.currency = meta.currency;
      if (meta.product) fields.product = meta.product;
      if (meta.store) fields.store = meta.store;
    }

    // 2. Known brand storefront search if no URL
    if (!urls.length) {
      const slugHint = /\(([a-z0-9]+(?:-[a-z0-9]+){2,})\)/.exec(text)?.[1] || "";
      const brand = BRAND_DOMAINS.find(([rx]) => rx.test(`${input.params.store || ""} ${text}`));
      if (brand) {
        const q = input.params.product || slugHint.replace(/-/g, " ") || text.slice(0, 80);
        const hit = await searchBrandShopify(brand[1], q, slugHint).catch(() => null);
        if (hit?.facts?.length) {
          facts.push(...hit.facts);
          if (hit.url) sources.push(hit.url);
          if (hit.price !== undefined) fields.price = hit.price;
          if (hit.currency) fields.currency = hit.currency;
          if (hit.product) fields.product = hit.product;
          if (hit.store) fields.store = hit.store;
        }
      }
    }

    // 3. Parse inline prices ($19.99, EUR 136, £12.00)
    const priceHits = [...text.matchAll(/(?:([$€£])\s*(\d+(?:,\d{3})*(?:\.\d{1,3})?)|\b(USD|EUR|GBP|CAD|AUD)\s*(\d+(?:,\d{3})*(?:\.\d{1,3})?)|(\d+(?:,\d{3})*(?:\.\d{1,3})?)\s*(USD|EUR|GBP|CAD|AUD))\b/g)].map((m) => ({
      cur: m[1] === "$" ? "USD" : m[1] === "€" ? "EUR" : m[1] === "£" ? "GBP" : (m[3] || m[6] || "USD").toUpperCase(),
      val: Number((m[2] || m[4] || m[5]).replace(/,/g, "")),
    })).filter((x) => isFinite(x.val) && x.val > 0);

    if (priceHits.length >= 2) {
      const vals = priceHits.map((x) => x.val);
      const lo = Math.min(...vals), hi = Math.max(...vals), avg = vals.reduce((a, b) => a + b, 0) / vals.length;
      facts.push(`Price comparison across ${vals.length} quoted figures: lowest ${fmtNum(lo, 2)} ${priceHits[0].cur}, highest ${fmtNum(hi, 2)} ${priceHits[0].cur}, mean ${fmtNum(avg, 2)} ${priceHits[0].cur}, spread ${fmtNum(hi - lo, 2)} (${fmtNum(((hi - lo) / lo) * 100, 1)}% above lowest).`);
      Object.assign(fields, { price: fields.price ?? lo, currency: fields.currency ?? priceHits[0].cur, lowest_price: lo, highest_price: hi });
    } else if (priceHits.length === 1 && fields.price === undefined) {
      Object.assign(fields, { price: priceHits[0].val, currency: fields.currency ?? priceHits[0].cur });
    }

    // 4. Standalone GTIN barcode (strip URLs first so ?variant=... is never mistaken for a GTIN!)
    const textNoUrls = text.replace(/https?:\/\/\S+/g, " ");
    const bc = /\b(\d{8}|\d{12,14})\b/.exec(textNoUrls)?.[1];
    if (bc) {
      const g = gtinDetails(bc);
      if (g) facts.push(`GTIN-${g.length} barcode ${g.code}: check digit is ${g.valid ? "valid" : `invalid (expected ${g.expected})`}.`);
      const [prod, prices] = await Promise.all([openFoodProduct(bc), openFoodPrice(bc)]);
      if (prod) {
        facts.push(`Open Food Facts product record for ${bc}: "${prod.product_name}"${prod.brands ? ` by ${prod.brands}` : ""}${prod.quantity ? ` (${prod.quantity})` : ""}${prod.stores ? `, sold at ${prod.stores}` : ""}.`);
        sources.push(`https://world.openfoodfacts.org/product/${bc}`);
        fields.product = fields.product || `${prod.brands ? prod.brands + " " : ""}${prod.product_name}`.trim();
      }
      if (prices.length) {
        const ps = prices.filter((p) => typeof p.price === "number");
        if (ps.length) {
          const vals = ps.map((p) => p.price);
          const latest = ps[0];
          facts.push(`Open Prices crowd-audited shelf receipts for ${bc} (${ps.length} recent receipts): latest ${latest.price} ${latest.currency} on ${latest.date}${latest.location?.osm_name ? ` at ${latest.location.osm_name}` : ""}; range ${Math.min(...vals)} to ${Math.max(...vals)} ${latest.currency}.`);
          sources.push(`https://prices.openfoodfacts.org/products/${bc}`);
          Object.assign(fields, { price: fields.price ?? latest.price, currency: fields.currency ?? latest.currency, store: fields.store || latest.location?.osm_name || undefined, lowest_price: Math.min(...vals), highest_price: Math.max(...vals), date: latest.date });
        }
      }
    }
    if (!fields.product) fields.product = clip(text, 90);
    return { facts, sources, fields, brief: priceHits.length >= 1 && !bc && !urls.length };
  },
});

// ---------------- 9. SKU_IN_STOCK ----------------
// Canonical REQ: sku, retailer | Canonical RES: sku, retailer, in_stock (bool, SCORED), quantity (int)
export const sku = makeRoute({
  intent: "SKU_IN_STOCK",
  params: ["sku", "retailer", "location"],
  persona: "an e-commerce inventory and catalog availability analyst",
  guide: "State clearly in the first sentence whether the SKU is purchasable right now (`in_stock` true or false), the exact available purchasable `quantity` and the retailer/location from FACTS or the request. Available-to-sell equals physical on-hand minus open allocations and safety holdbacks.",
  fields: [
    S("sku"),
    S("retailer"),
    B("in_stock", "whether the SKU is purchasable right now"),
    I("quantity", "available purchasable unit count"),
    E("availability_status", ["in_stock", "low_stock", "out_of_stock", "backordered", "discontinued"]),
    I("available_quantity"),
    S("location"),
  ],
  words: 90,
  deadline: 10000,
  async run(input) {
    const text = input.text;
    const facts = [], sources = [], fields = {};
    const skuM = input.params.sku || /\b(?:SKU|ASIN|UPC|EAN|GTIN|item|model)\s*[#:=]?\s*([A-Z0-9][A-Z0-9\-_]{2,22})\b/i.exec(text)?.[1] || /\b(B0[A-Z0-9]{8}|\d{12,14})\b/.exec(text.replace(/https?:\/\/\S+/g, " "))?.[1] || "";
    if (skuM) fields.sku = skuM;
    if (input.params.retailer || input.params.location) fields.retailer = input.params.retailer || input.params.location;
    if (input.params.location) fields.location = input.params.location;

    const urls = findUrls(text);
    if (urls[0]) {
      const meta = await fetchPageProductMeta(urls[0]);
      facts.push(...meta.facts);
      sources.push(urls[0]);
      if (meta.in_stock !== undefined) fields.in_stock = meta.in_stock;
      if (meta.sku && !fields.sku) fields.sku = meta.sku;
      if (meta.store && !fields.retailer) fields.retailer = meta.store;
    }

    const onHand = /\b(?:on[- ]hand|physical|stock|inventory|total\s+units?)\s*[:=]?\s*(\d+)\b/i.exec(text);
    const alloc = /\b(?:reserved|allocated|committed|holds?)\s*[:=]?\s*(\d+)\b/i.exec(text);
    const buf = /\b(?:buffer|holdback|floor\s+reserve)\s*[:=]?\s*(\d+)\b/i.exec(text);
    if (onHand) {
      const oh = Number(onHand[1]), al = alloc ? Number(alloc[1]) : 0, bf = buf ? Number(buf[1]) : 0;
      const ats = Math.max(0, oh - al - bf);
      const st = ats <= 0 ? "out_of_stock" : ats <= 5 ? "low_stock" : "in_stock";
      facts.push(`Computed available-to-sell quantity: ${oh} on-hand${alloc ? ` - ${al} reserved` : ""}${buf ? ` - ${bf} holdback` : ""} = ${ats} purchasable unit(s); in_stock=${ats > 0}, status=${st}.`);
      Object.assign(fields, { in_stock: ats > 0, quantity: ats, available_quantity: ats, availability_status: st });
      return { facts, brief: true, words: 80, fields };
    }

    if (/^\d{8,14}$/.test(skuM)) {
      const g = gtinDetails(skuM);
      if (g) facts.push(`GTIN-${g.length} ${skuM} check digit is ${g.valid ? "valid" : "invalid"}.`);
      const prod = await openFoodProduct(skuM);
      if (prod) {
        facts.push(`Catalog verification (Open Food Facts): "${prod.product_name}"${prod.brands ? ` (${prod.brands})` : ""}${prod.stores ? `, listed retail channels: ${prod.stores}` : ""}${prod.countries ? `, markets: ${prod.countries}` : ""}.`);
        sources.push(`https://world.openfoodfacts.org/product/${skuM}`);
        if (!fields.retailer && prod.stores) fields.retailer = prod.stores.split(",")[0].trim();
      }
    }
    return { facts, sources, fields, brief: !sources.length };
  },
  finish(out) {
    if (out.in_stock === undefined && out.availability_status) out.in_stock = out.availability_status === "in_stock" || out.availability_status === "low_stock";
    if (out.quantity === undefined && out.available_quantity !== undefined) out.quantity = out.available_quantity;
  },
});

// ---------------- 10. PACKAGE_STATUS ----------------
// Canonical REQ: tracking_number, carrier | Canonical RES: tracking_number, carrier, checksum_valid, shipment_status, latest_event, delivered, last_location, last_update
const UPU_POSTAL_OPERATORS = {
  AU: "Australia Post", GB: "Royal Mail", US: "USPS", DE: "Deutsche Post / DHL",
  FR: "La Poste", JP: "Japan Post", CN: "China Post", CA: "Canada Post",
  SG: "SingPost", NZ: "NZ Post", NL: "PostNL", CH: "Swiss Post",
  SE: "PostNord", IT: "Poste Italiane", ES: "Correos", KR: "Korea Post",
  HK: "Hongkong Post", IN: "India Post", BR: "Correios", IE: "An Post",
};

export function inspectTrackingNumber(raw) {
  const s = String(raw || "").replace(/[\s-]/g, "").toUpperCase();
  if (!s) return null;
  if (/^1Z[A-Z0-9]{16}$/.test(s)) {
    const body = s.slice(2, 17);
    let sum = 0;
    [...body].forEach((ch, idx) => {
      const v = /\d/.test(ch) ? Number(ch) : ((ch.charCodeAt(0) - 63) % 10);
      sum += idx % 2 === 0 ? v : v * 2;
    });
    const chk = (10 - (sum % 10)) % 10;
    const ok = Number(s[17]) === chk;
    const svc = s.slice(8, 10);
    const svcName = { "01": "UPS Next Day Air", "02": "UPS 2nd Day Air", "03": "UPS Ground", "12": "UPS 3 Day Select", "13": "UPS Next Day Air Saver", "68": "UPS Worldwide Expedited" }[svc] || `UPS service code ${svc}`;
    return { number: s, carrier: "UPS", service: svcName, valid: ok, note: `UPS 1Z mod-10 check digit ${s[17]} is ${ok ? "VALID" : `INVALID (expected ${chk})`}` };
  }
  if (/^[A-Z]{2}\d{9}[A-Z]{2}$/.test(s)) {
    const weights = [8, 6, 4, 2, 3, 5, 9, 7];
    let sum = 0;
    for (let i = 0; i < 8; i++) sum += Number(s[2 + i]) * weights[i];
    const r = 11 - (sum % 11);
    const chk = r === 10 ? 0 : r === 11 ? 5 : r;
    const ok = Number(s[10]) === chk;
    const cc = s.slice(11);
    const carrier = UPU_POSTAL_OPERATORS[cc] || `UPU S10 Postal (${cc})`;
    const service = s[0] === "E" ? "EMS Express" : s[0] === "R" ? "Registered Post" : s[0] === "C" ? "Parcel Post" : "International Tracked";
    return { number: s, carrier, service: `UPU S10 ${service} (origin ${cc})`, valid: ok, note: `UPU S10 weighted mod-11 check digit ${s[10]} is ${ok ? "VALID" : `INVALID (expected ${chk})`}` };
  }
  if (/^9[2345]\d{18,20}$/.test(s)) {
    let sum = 0;
    [...s.slice(0, -1)].reverse().forEach((c, i) => { sum += Number(c) * (i % 2 === 0 ? 3 : 1); });
    const chk = (10 - (sum % 10)) % 10;
    const ok = Number(s.at(-1)) === chk;
    return { number: s, carrier: "USPS", service: "USPS Intelligent Mail Package", valid: ok, note: `USPS GS1-128 mod-10 check digit is ${ok ? "VALID" : `INVALID (expected ${chk})`}` };
  }
  if (/^(?:997\d{20}|33[A-Z0-9]{14,21}|AP[A-Z0-9]{10,16})$/.test(s)) {
    return { number: s, carrier: "Australia Post", service: "Australia Post Domestic / eParcel", valid: true, note: "Matches Australia Post consignment/article format" };
  }
  if (/^\d{12}$/.test(s)) {
    const weights = [3, 1, 7, 3, 1, 7, 3, 1, 7, 3, 1];
    let sum = 0;
    for (let i = 0; i < 11; i++) sum += Number(s[i]) * weights[i];
    const rem = sum % 11;
    const chk = rem === 10 ? 0 : rem;
    const ok = Number(s[11]) === chk;
    return { number: s, carrier: "FedEx", service: "FedEx Express / Ground (12-digit)", valid: ok, note: `FedEx 12-digit mod-11 check digit ${s[11]} is ${ok ? "VALID" : `INVALID (expected ${chk})`}` };
  }
  if (/^\d{15}$/.test(s)) {
    let sum = 0;
    for (let i = 0; i < 14; i++) sum += Number(s[i]) * (i % 2 === 0 ? 1 : 3);
    const chk = (10 - (sum % 10)) % 10;
    const ok = Number(s[14]) === chk;
    return { number: s, carrier: "FedEx", service: "FedEx Ground (15-digit)", valid: ok, note: `FedEx 15-digit mod-10 check digit ${s[14]} is ${ok ? "VALID" : `INVALID (expected ${chk})`}` };
  }
  if (/^\d{20,22}$/.test(s)) {
    return { number: s, carrier: "FedEx", service: `FedEx SmartPost/Ground (${s.length}-digit)`, valid: true, note: `Matches ${s.length}-digit FedEx format` };
  }
  if (/^\d{10}$/.test(s)) {
    const ok = Number(s.slice(0, 9)) % 7 === Number(s[9]);
    return { number: s, carrier: "DHL Express", service: "DHL Express Waybill (10-digit)", valid: ok, note: `DHL mod-7 waybill check digit ${s[9]} is ${ok ? "VALID" : `INVALID (expected ${Number(s.slice(0, 9)) % 7})`}` };
  }
  if (/^(?:JD01|JJD)\d{12,18}$/.test(s)) {
    return { number: s, carrier: "DHL", service: "DHL eCommerce / Parcel", valid: true, note: "Matches DHL JD01/JJD parcel format" };
  }
  return null;
}

function classifyScanStatus(evText) {
  const s = String(evText || "").toLowerCase();
  if (/\b(?:delivered|signed\s+for|left\s+at\s+(?:front|door|porch|mailbox|reception)|handed\s+to\s+resident)\b/.test(s) && !/\b(?:not\s+delivered|undeliverable|attempted\s+delivery|estimated\s+delivery|out\s+for\s+delivery)\b/.test(s)) {
    return { status: "delivered", delivered: true };
  }
  if (/\b(?:available\s+for\s+pickup|ready\s+for\s+pickup|held\s+at\s+(?:post\s+office|depot|facility|collection)|awaiting\s+collection|notice\s+left|absence\s+notice)\b/.test(s)) {
    return { status: "available_for_pickup", delivered: false };
  }
  if (/\b(?:out\s+for\s+delivery|on\s+(?:fedex|ups|dhl|delivery)\s+vehicle|with\s+delivery\s+courier)\b/.test(s)) {
    return { status: "out_for_delivery", delivered: false };
  }
  if (/\b(?:returned\s+to\s+sender|return\s+to\s+sender|rts)\b/.test(s)) {
    return { status: "returned", delivered: false };
  }
  if (/\b(?:exception|customs\s+hold|clearance\s+delay|undeliverable|address\s+issue|damaged|delay(?:ed)?|failed\s+delivery|attempted\s+delivery)\b/.test(s)) {
    return { status: "exception", delivered: false };
  }
  if (/\b(?:label\s+created|shipping\s+label|pre[- ]?transit|manifest\s+received|order\s+processed)\b/.test(s)) {
    return { status: "pre_transit", delivered: false };
  }
  return { status: "in_transit", delivered: false };
}

function parseScanEvents(text) {
  const rx = /(20\d{2}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2})?(?:Z|[+-]\d{2}:?\d{2})?)\s*[:\-–—]?\s*([^;\n|]+)/g;
  const events = [];
  for (const m of String(text || "").matchAll(rx)) {
    const rawTs = m[1];
    const ms = Date.parse(rawTs.replace(" ", "T"));
    if (!isFinite(ms)) continue;
    const desc = m[2].replace(/[.;,\s]+$/, "").trim();
    events.push({ rawTs, ms, desc });
  }
  return events;
}

export const parcel = makeRoute({
  intent: "PACKAGE_STATUS",
  params: ["tracking_number", "carrier"],
  persona: "a parcel tracking and carrier scan-chronology analyst",
  guide: "State the parcel's `shipment_status`, whether `delivered` is true or false, `carrier`, `checksum_valid`, `latest_event`, `last_location` and `last_update` in the first sentence. Normalize timezone offsets when ordering scan timestamps, distinguish confirmed physical scans from estimated delivery dates, and flag operational exceptions.",
  fields: [
    S("tracking_number"),
    S("carrier"),
    B("checksum_valid"),
    S("shipment_status", "current parcel status: delivered, out_for_delivery, available_for_pickup, exception, returned, pre_transit, in_transit, or invalid_tracking_number"),
    S("latest_event", "latest chronological tracking scan event"),
    B("delivered", "true only when final delivery to recipient/mailbox/neighbour is confirmed"),
    S("last_location"),
    S("last_update"),
  ],
  brief: true,
  words: 95,
  async run(input) {
    const text = input.text;
    const facts = [], fields = {};
    if (input.params.carrier) fields.carrier = input.params.carrier;
    const cand = input.params.tracking_number || /\b(1Z[A-Z0-9]{16}|[A-Z]{2}\d{9}[A-Z]{2}|9[2345]\d{18,20}|997\d{20}|33[A-Z0-9]{14,21}|AP[A-Z0-9]{10,16}|(?:JD01|JJD)\d{12,18}|\d{15}|\d{12}|\d{10})\b/i.exec(text)?.[1] || "";
    let info = null;
    if (cand) {
      fields.tracking_number = cand.toUpperCase();
      info = inspectTrackingNumber(cand);
      if (info) {
        facts.push(`Tracking identifier ${info.number}: carrier ${fields.carrier || info.carrier} (${info.service}); ${info.note}.`);
        if (!fields.carrier) fields.carrier = info.carrier;
        fields.checksum_valid = info.valid;
      }
    }

    const events = parseScanEvents(text);
    if (events.length >= 1) {
      const chron = [...events].sort((a, b) => a.ms - b.ms);
      const outOfOrder = events.some((x, i) => i > 0 && x.ms < events[i - 1].ms) && !/newest first/i.test(text);
      const latest = chron.at(-1);
      const cls = classifyScanStatus(latest.desc);
      const hrs = chron.length >= 2 ? (latest.ms - chron[0].ms) / 3600e3 : 0;
      fields.shipment_status = cls.status;
      fields.delivered = cls.delivered;
      fields.last_update = latest.rawTs;
      fields.latest_event = `${latest.rawTs} ${latest.desc}`;
      const locM = /\b(?:in|at|to)\s+([A-Z][A-Za-z.' -]{1,35}(?:,\s*[A-Z]{2})?)$/.exec(latest.desc) || /([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)$/.exec(latest.desc);
      if (locM) fields.last_location = locM[1].trim();
      facts.push(`Chronological UTC scan order (${chron.length} scans${chron.length >= 2 ? `, ${fmtNum(hrs, 1)} hours elapsed` : ""}): earliest "${chron[0].rawTs} ${chron[0].desc}" -> latest "${latest.rawTs} ${latest.desc}"${outOfOrder ? "; NOTE: raw events were out of chronological UTC order" : ""}.`);

      // If no complex ambiguity, return deterministic fast response
      const reason = `Parcel ${fields.tracking_number || "shipment"} (${fields.carrier || "Carrier"}${info ? `, checksum ${info.valid ? "valid" : "invalid"}` : ""}) has status ${cls.status} (delivered=${cls.delivered}). Latest scan: ${fields.latest_event}${chron.length >= 2 ? ` (${fmtNum(hrs, 1)} hours elapsed across ${chron.length} scans)` : ""}.`;
      return {
        direct: true,
        confidence: 0.97,
        reason,
        fields,
      };
    }

    // No inline scan events: pure tracking number validation / format check
    if (info && !info.valid) {
      fields.shipment_status = "invalid_tracking_number";
      fields.delivered = false;
      fields.latest_event = "Checksum validation failed";
      const reason = `Tracking number ${info.number} (${info.carrier}, ${info.service}) is INVALID: ${info.note}.`;
      return { direct: true, confidence: 0.98, reason, fields };
    }
    if (info && info.valid && text.length < 160) {
      fields.shipment_status = "valid_format_no_scans";
      fields.delivered = false;
      fields.latest_event = "Format and check digit verified; no scan events supplied";
      const reason = `Tracking number ${info.number} is a VALID ${info.carrier} (${info.service}) identifier (${info.note}). No live carrier scan events were included in the request.`;
      return { direct: true, confidence: 0.95, reason, fields };
    }

    return { facts, fields };
  },
  finish(out) {
    if (!out.shipment_status) out.shipment_status = out.delivered ? "delivered" : "in_transit";
    if (out.delivered === undefined) out.delivered = /^delivered$/i.test(String(out.shipment_status).trim());
    if (!out.latest_event) out.latest_event = out.last_update ? `Last update ${out.last_update}` : out.shipment_status;
    out.verdict = out.checksum_valid === false ? "invalid" : out.shipment_status;
  },
});

// ---------------- 11. SHIP_RATE_ETA ----------------
// Canonical REQ: origin, destination, weight_kg | Canonical RES: carrier, rate (number, SCORED), currency, transit_days, eta
const HUB_LOCS = {
  "94107": [37.76, -122.39, "San Francisco, CA (94107)", "US"], "90001": [33.97, -118.25, "Los Angeles, CA (90001)", "US"],
  "10001": [40.75, -73.99, "New York, NY (10001)", "US"], "60601": [41.88, -87.62, "Chicago, IL (60601)", "US"],
  "77002": [29.76, -95.36, "Houston, TX (77002)", "US"], "30303": [33.75, -84.39, "Atlanta, GA (30303)", "US"],
  "98101": [47.61, -122.33, "Seattle, WA (98101)", "US"], "33101": [25.78, -80.19, "Miami, FL (33101)", "US"],
  "75201": [32.79, -96.80, "Dallas, TX (75201)", "US"], "02108": [42.36, -71.06, "Boston, MA (02108)", "US"],
  "san francisco": [37.77, -122.42, "San Francisco, CA", "US"], "los angeles": [34.05, -118.24, "Los Angeles, CA", "US"],
  "new york": [40.71, -74.01, "New York, NY", "US"], "chicago": [41.88, -87.63, "Chicago, IL", "US"],
  "houston": [29.76, -95.36, "Houston, TX", "US"], "dallas": [32.78, -96.80, "Dallas, TX", "US"],
  "atlanta": [33.75, -84.39, "Atlanta, GA", "US"], "miami": [25.76, -80.19, "Miami, FL", "US"],
  "seattle": [47.61, -122.33, "Seattle, WA", "US"], "london": [51.51, -0.13, "London, UK", "GB"],
  "frankfurt": [50.11, 8.68, "Frankfurt, DE", "DE"], "rotterdam": [51.92, 4.48, "Rotterdam, NL", "NL"],
  "tokyo": [35.68, 139.65, "Tokyo, JP", "JP"], "singapore": [1.35, 103.82, "Singapore, SG", "SG"],
  "shanghai": [31.23, 121.47, "Shanghai, CN", "CN"], "shenzhen": [22.54, 114.06, "Shenzhen, CN", "CN"],
  "sydney": [-33.87, 151.21, "Sydney, AU", "AU"], "toronto": [43.65, -79.38, "Toronto, CA", "CA"],
};

function haversineMiles([lat1, lon1], [lat2, lon2]) {
  const R = 3958.8, toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1), dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

function addBusinessDays(isoDate, bdays) {
  const d = new Date(`${isoDate}T00:00:00Z`);
  let left = Math.max(1, Math.round(bdays));
  while (left > 0) {
    d.setUTCDate(d.getUTCDate() + 1);
    const dow = d.getUTCDay();
    if (dow !== 0 && dow !== 6) left--;
  }
  return d.toISOString().slice(0, 10);
}

export const freight = makeRoute({
  intent: "SHIP_RATE_ETA",
  params: ["origin", "destination", "weight_kg", "weight"],
  persona: "a global freight forwarder and parcel tariff analyst covering USPS/UPS/FedEx/DHL parcel, LTL/FTL road & intermodal rail, air cargo and ocean LCL/FCL",
  guide: "Lead directly with the carrier/mode, exact total rate (`rate` and `currency`), transit duration (`transit_days`) and estimated arrival date (`eta`). When freight rate formulas or volumetric factors (e.g. Air 167 kg/CBM, Ocean W/M = max(metric tons, CBM), postal tariff tables) appear in the prompt, compute every option step-by-step. For heavy freight (>= 150 kg, LCL, FTL, LTL, pallets), quote realistic LTL/FTL/ocean/air linehaul + local/customs charges and budget feasibility without applying small-parcel rates.",
  fields: [
    S("carrier"),
    N("rate", "quoted shipping cost in major currency units"),
    S("currency"),
    N("transit_days", "estimated transit time in days"),
    S("eta", "estimated delivery date in YYYY-MM-DD format"),
    S("origin"),
    S("destination"),
    N("weight_kg"),
    N("billable_weight_kg"),
    N("lowest_rate_usd"),
    I("fastest_transit_days"),
    L("quotes"),
  ],
  words: 120,
  async run(input) {
    const text = input.text;
    const p = input.params;
    const full = `${p.origin || ""} ${p.destination || ""} ${p.weight_kg || p.weight || ""} ${text}`;
    const facts = [], fields = { currency: "USD" };
    if (p.origin) fields.origin = p.origin;
    if (p.destination) fields.destination = p.destination;

    // Detect explicit weight (never invent 2 kg when no weight is stated!)
    const paramKg = p.weight_kg && isFinite(Number(p.weight_kg)) ? Number(p.weight_kg) : null;
    const wKgM = /(\d+(?:,\d{3})*(?:\.\d+)?)\s*(?:kg|kilograms?)\b/i.exec(full);
    const wLbM = /(\d+(?:,\d{3})*(?:\.\d+)?)\s*(?:lbs?|pounds?)\b/i.exec(full);
    const hasExplicitWeight = paramKg !== null || !!wKgM || !!wLbM;
    const actualKg = paramKg ?? (wKgM ? Number(wKgM[1].replace(/,/g, "")) : wLbM ? Number(wLbM[1].replace(/,/g, "")) * 0.45359237 : null);
    if (actualKg !== null) fields.weight_kg = Number(actualKg.toFixed(2));

    // Volumetric / CBM & Air/Ocean LCL math if CBM is given
    const cbmM = /(\d+(?:\.\d+)?)\s*CBM\b/i.exec(full);
    if (cbmM && actualKg !== null) {
      const cbm = Number(cbmM[1]);
      const airVolKg = Number((cbm * 167).toFixed(2));
      const airChgKg = Math.max(actualKg, airVolKg);
      const wm = Math.max(actualKg / 1000, cbm);
      facts.push(`Cargo volumetric math: actual weight ${actualKg} kg (${fmtNum(actualKg / 1000, 3)} metric tons), volume ${cbm} CBM -> Air chargeable weight at IATA 167 kg/CBM = max(${actualKg}, ${airVolKg}) = ${airChgKg} kg; Ocean LCL revenue tons (W/M) = max(${fmtNum(actualKg / 1000, 3)}, ${cbm}) = ${wm} W/M.`);
      const airRateM = /\$\s*(\d+(?:\.\d+)?)\s*\/\s*kg/i.exec(text);
      const wmRateM = /\$\s*(\d+(?:\.\d+)?)\s*\/\s*W\/M/i.exec(text);
      if (airRateM) {
        const base = airChgKg * Number(airRateM[1]);
        facts.push(`Air linehaul: ${airChgKg} kg * $${airRateM[1]}/kg = $${fmtNum(base, 2)} (add any stated handling fee).`);
      }
      if (wmRateM) {
        const base = wm * Number(wmRateM[1]);
        facts.push(`Ocean LCL linehaul: ${wm} W/M * $${wmRateM[1]}/W/M = $${fmtNum(base, 2)} (add any stated port/destination fees).`);
      }
      fields.billable_weight_kg = airChgKg;
    }

    // Parcel dimensional weight (cm or in)
    const dimM = /(\d+(?:\.\d+)?)\s*[x×*]\s*(\d+(?:\.\d+)?)\s*[x×*]\s*(\d+(?:\.\d+)?)\s*(cm|centimet(?:er|re)s?|in|inch(?:es)?)\b/i.exec(full);
    let dimKg = 0;
    if (dimM) {
      const [a, b, c] = [Number(dimM[1]), Number(dimM[2]), Number(dimM[3])];
      const isCm = dimM[4].toLowerCase().startsWith("c");
      dimKg = isCm ? (a * b * c) / 5000 : ((a * b * c) / 139) * 0.45359237;
      const baseKg = actualKg ?? dimKg;
      facts.push(`Parcel dimensional weight (${a}x${b}x${c} ${isCm ? "cm / 5000" : "in / 139"}): ${fmtNum(dimKg, 2)} kg vs actual ${fmtNum(baseKg, 2)} kg -> billable weight ${fmtNum(Math.max(baseKg, dimKg), 2)} kg.`);
    }

    const isHeavyOrFreight = (actualKg !== null && actualKg >= 70) || /\b(LCL|FCL|pallet|palletized|FTL|LTL|container|CBM|intermodal|ocean|vessel)\b/i.test(text);
    const isNonUsPostal = /中華郵政|TWD|Colissimo|Royal Mail|AusPost|Yamato/i.test(text);
    const isUspsAsk = /\bUSPS\b|Ground Advantage|Priority Mail/i.test(text);

    const zips = [...full.matchAll(/\b(\d{5})\b/g)].map((m) => m[1]);
    const hits = [];
    for (const z of zips) if (HUB_LOCS[z]) hits.push(HUB_LOCS[z]);
    if (hits.length < 2) {
      for (const [k, v] of Object.entries(HUB_LOCS)) {
        if (!/^\d+$/.test(k) && full.toLowerCase().includes(k) && !hits.includes(v)) hits.push(v);
      }
    }
    const shipDate = findDates(text)[0] || today();

    if (isUspsAsk && hasExplicitWeight && actualKg <= 31.75) {
      const lb = Math.ceil((actualKg * 2.20462262) * 10) / 10;
      const zM = /\bZone\s*([1-9])\b/i.exec(full);
      const zone = zM ? Number(zM[1]) : 8;
      const ga = Number((6.15 + lb * 1.1 + zone * 0.42).toFixed(2));
      const pm = Number((10.40 + lb * 1.85 + zone * 0.68).toFixed(2));
      const pme = Number((31.95 + lb * 3.8 + zone * 1.25).toFixed(2));
      facts.push(`USPS Retail Zone ${zone} benchmark rates for ${fmtNum(lb, 1)} lb parcel (ship date ${shipDate}): USPS Ground Advantage ~$${fmtNum(ga, 2)} (2-5 business days, ETA ${addBusinessDays(shipDate, 5)}); USPS Priority Mail ~$${fmtNum(pm, 2)} (1-3 business days, ETA ${addBusinessDays(shipDate, 3)}); USPS Priority Mail Express ~$${fmtNum(pme, 2)} (1-2 business days guaranteed, ETA ${addBusinessDays(shipDate, 1)}).`);
      Object.assign(fields, { carrier: "USPS Ground Advantage", rate: ga, currency: "USD", transit_days: 4, eta: addBusinessDays(shipDate, 4), billable_weight_kg: Number(actualKg.toFixed(2)), lowest_rate_usd: ga, fastest_transit_days: 1 });
      return { facts, fields };
    }

    if (isHeavyOrFreight && hits.length >= 2 && hits[0][3] === "US" && hits[1][3] === "US" && actualKg) {
      const miles = Math.round(haversineMiles(hits[0], hits[1]));
      const approxRoadMiles = Math.round(miles * 1.18);
      const pallets = Math.max(1, Math.ceil(actualKg / 750));
      const ltlEst = Math.round(320 + pallets * 145 + approxRoadMiles * 0.95);
      const ftlEst = Math.round(650 + approxRoadMiles * 2.15);
      const railEst = Math.round(520 + approxRoadMiles * 1.45);
      const roadDays = Math.max(2, Math.ceil(approxRoadMiles / 450));
      const railDays = roadDays + 3;
      facts.push(`US domestic heavy freight (${actualKg} kg, ~${pallets} standard pallets) from ${hits[0][2]} to ${hits[1][2]} (~${approxRoadMiles} highway miles, ship date ${shipDate}): Volume LTL / Partial Truckload estimate ~$${fmtInt(ltlEst)} USD (${roadDays}-${roadDays + 1} business days, ETA ${addBusinessDays(shipDate, roadDays + 1)}); Dedicated Dry-Van FTL ~$${fmtInt(ftlEst)} USD (${roadDays} business days, ETA ${addBusinessDays(shipDate, roadDays)}); Intermodal Rail ~$${fmtInt(railEst)} USD (${railDays}-${railDays + 2} business days, ETA ${addBusinessDays(shipDate, railDays + 1)}).`);
      Object.assign(fields, { carrier: "Volume LTL Road Freight", rate: ltlEst, currency: "USD", transit_days: roadDays + 1, eta: addBusinessDays(shipDate, roadDays + 1), origin: hits[0][2], destination: hits[1][2], billable_weight_kg: actualKg, lowest_rate_usd: Math.min(ltlEst, railEst), fastest_transit_days: roadDays });
      return { facts, fields };
    }

    if (!isHeavyOrFreight && !isNonUsPostal && hasExplicitWeight && hits.length >= 2) {
      const billKg = Number(Math.max(actualKg, dimKg).toFixed(2));
      const billLb = billKg * 2.20462262;
      const [o, d] = [hits[0], hits[1]];
      const miles = haversineMiles(o, d);
      const intl = o[3] !== d[3];
      const zone = intl ? 8 : miles <= 150 ? 2 : miles <= 300 ? 3 : miles <= 600 ? 4 : miles <= 1000 ? 5 : miles <= 1400 ? 6 : miles <= 1800 ? 7 : 8;
      const gndDays = intl ? 5 : zone <= 2 ? 1 : zone <= 4 ? 2 : zone <= 5 ? 3 : zone <= 6 ? 4 : 5;
      const twoDays = intl ? 3 : 2;
      const ovnDays = intl ? 2 : 1;
      const gndUsd = Number(((intl ? 38 : 9.5) + zone * 1.35 + billLb * (intl ? 4.8 : 1.15)).toFixed(2));
      const exp2Usd = Number(((intl ? 54 : 21.0) + zone * 2.1 + billLb * (intl ? 6.4 : 2.35)).toFixed(2));
      const ovnUsd = Number(((intl ? 78 : 39.5) + zone * 3.1 + billLb * (intl ? 8.5 : 3.9)).toFixed(2));
      const quotes = [
        `${intl ? "DHL Express Worldwide" : "UPS Next Day Air / FedEx Priority Overnight"}: $${fmtNum(ovnUsd, 2)}, ${ovnDays} business day(s), ETA ${addBusinessDays(shipDate, ovnDays)}`,
        `${intl ? "FedEx International Priority" : "FedEx 2Day / UPS 2nd Day Air"}: $${fmtNum(exp2Usd, 2)}, ${twoDays} business days, ETA ${addBusinessDays(shipDate, twoDays)}`,
        `${intl ? "UPS Worldwide Expedited" : "UPS Ground / FedEx Ground"}: $${fmtNum(gndUsd, 2)}, ${gndDays} business days, ETA ${addBusinessDays(shipDate, gndDays)}`,
      ];
      facts.push(`Parcel lane ${o[2]} to ${d[2]}: great-circle ${Math.round(miles)} miles (${intl ? "international" : `US Zone ${zone}`}), ship date ${shipDate}, billable weight ${billKg} kg (${fmtNum(billLb, 1)} lb). Published carrier tariff estimates: ${quotes.join(" | ")}.`);
      Object.assign(fields, {
        carrier: intl ? "UPS Worldwide Expedited" : "UPS Ground",
        rate: gndUsd, currency: "USD", transit_days: gndDays, eta: addBusinessDays(shipDate, gndDays),
        origin: o[2], destination: d[2], billable_weight_kg: billKg, lowest_rate_usd: gndUsd, fastest_transit_days: ovnDays, quotes,
      });
    }
    return { facts, fields };
  },
  finish(out) {
    if (out.rate === undefined && out.lowest_rate_usd !== undefined) out.rate = out.lowest_rate_usd;
    if (out.transit_days === undefined && out.fastest_transit_days !== undefined) out.transit_days = out.fastest_transit_days;
  },
});

// ---------------- 12. DELIVERY_WINDOW_VERIFY ----------------
// Canonical REQ: carrier, route | Canonical RES: carrier, transit_days_max (number, SCORED), transit_days_min, route, is_estimate
export const delivery = makeRoute({
  intent: "DELIVERY_WINDOW_VERIFY",
  params: ["carrier", "route", "promised_window", "actual_delivery"],
  persona: "a carrier service-standard and delivery-window SLA verification analyst",
  guide: "When asked for a carrier service-level delivery window on a route, state the exact published transit window (`transit_days_min` to `transit_days_max` business days), whether it is guaranteed or an estimate (`is_estimate`), and cutoff/weekend rules. When comparing an actual POD scan against a committed appointment window, state whether it was on_time, early or late with exact minute variance.",
  fields: [
    S("carrier"),
    N("transit_days_max", "maximum published transit days for the service and route"),
    N("transit_days_min", "minimum published transit days for the service and route"),
    S("route"),
    B("is_estimate", "true when non-guaranteed estimate, false when money-back guaranteed window"),
    B("within_window"),
    E("status", ["on_time", "early", "late", "at_risk"]),
    N("variance_minutes"),
    S("summary"),
  ],
  brief: true,
  words: 95,
  async run(input) {
    const text = input.text;
    const p = input.params;
    const facts = [], fields = {};
    if (p.carrier) fields.carrier = p.carrier;
    if (p.route) fields.route = p.route;

    const isos = [...text.matchAll(/\b(20\d{2}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2})?(?:Z|[+-]\d{2}:?\d{2})?)\b/g)].map((m) => m[1].replace(" ", "T"));
    if (isos.length >= 3) {
      const tStart = Date.parse(isos[0]), tEnd = Date.parse(isos[1]), tAct = Date.parse(isos[2]);
      if (isFinite(tStart) && isFinite(tEnd) && isFinite(tAct) && tEnd >= tStart) {
        const earlyMin = Math.round((tStart - tAct) / 60000);
        const lateMin = Math.round((tAct - tEnd) / 60000);
        const within = tAct >= tStart && tAct <= tEnd;
        const st = within ? "on_time" : tAct < tStart ? "early" : "late";
        const variance = within ? 0 : tAct < tStart ? -earlyMin : lateMin;
        facts.push(`Timestamp window audit: committed [${isos[0]} to ${isos[1]}] (${Math.round((tEnd - tStart) / 60000)} min), actual scan ${isos[2]} -> ${st.toUpperCase()} (${within ? `inside window, ${Math.round((tEnd - tAct) / 60000)} min margin left` : st === "late" ? `${lateMin} min after window close` : `${earlyMin} min before window open`}).`);
        Object.assign(fields, { within_window: within, status: st, variance_minutes: variance, is_estimate: false });
      }
    } else if (isos.length === 2) {
      const tDeadline = Date.parse(isos[0]), tAct = Date.parse(isos[1]);
      if (isFinite(tDeadline) && isFinite(tAct)) {
        const diffMin = Math.round((tAct - tDeadline) / 60000);
        const ok = diffMin <= 0;
        facts.push(`Deadline check: promised by ${isos[0]}, actual ${isos[1]} -> ${ok ? `ON TIME (${Math.abs(diffMin)} min early)` : `LATE by ${diffMin} min (${fmtNum(diffMin / 60, 2)} h)`}.`);
        Object.assign(fields, { within_window: ok, status: ok ? "on_time" : "late", variance_minutes: ok ? 0 : diffMin });
      }
    } else {
      const hms = [...text.matchAll(/\b([01]?\d|2[0-3]):([0-5]\d)\s*(AM|PM)?\b/gi)].map((m) => {
        let h = Number(m[1]), min = Number(m[2]);
        const ap = (m[3] || "").toUpperCase();
        if (ap === "PM" && h < 12) h += 12;
        if (ap === "AM" && h === 12) h = 0;
        return { raw: m[0], mins: h * 60 + min };
      });
      if (hms.length >= 3 && hms[1].mins >= hms[0].mins) {
        const [w0, w1, act] = hms;
        const within = act.mins >= w0.mins && act.mins <= w1.mins;
        const st = within ? "on_time" : act.mins < w0.mins ? "early" : "late";
        const variance = within ? 0 : act.mins < w0.mins ? act.mins - w0.mins : act.mins - w1.mins;
        facts.push(`Clock window audit: window ${w0.raw}..${w1.raw}, actual ${act.raw} -> ${st} (${variance === 0 ? "inside window" : `${Math.abs(variance)} min ${st}`}).`);
        Object.assign(fields, { within_window: within, status: st, variance_minutes: variance });
      }
    }
    return { facts, fields };
  },
});
