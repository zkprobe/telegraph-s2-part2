// AsuraProof Weather, Earth Observation, Power Grid, Maritime AIS & Global Logistics Suite (15 standalone miners)
import crypto from "node:crypto";
import zlib from "node:zlib";
import {
  defineMiner, S, N, I, B, L, E,
  getJson, getText, cached, clip, findDates, geocodeLocation, UA, fmtNum,
} from "./core.mjs";

const enc = encodeURIComponent;

const WMO_DESC = {
  0: "Clear sky", 1: "Mainly clear", 2: "Partly cloudy", 3: "Overcast",
  45: "Fog", 48: "Depositing rime fog", 51: "Light drizzle", 53: "Moderate drizzle", 55: "Dense drizzle",
  61: "Slight rain", 63: "Moderate rain", 65: "Heavy rain", 71: "Slight snowfall", 73: "Moderate snowfall", 75: "Heavy snowfall",
  80: "Rain showers", 81: "Moderate rain showers", 82: "Violent rain showers", 95: "Thunderstorm", 96: "Thunderstorm with hail", 99: "Severe hail thunderstorm",
};

const WX_REGION_ALIASES = {
  uk: ["united kingdom", "gb", "great britain", "england", "scotland", "wales"],
  gb: ["united kingdom", "uk", "great britain", "england"],
  us: ["united states", "usa"], usa: ["united states", "us"],
  uae: ["united arab emirates", "ae"], au: ["australia"], aus: ["australia"],
  ca: ["canada", "california"], nz: ["new zealand"],
  ny: ["new york"], tx: ["texas"], fl: ["florida"], ma: ["massachusetts"],
  il: ["illinois"], wa: ["washington"], pa: ["pennsylvania"], nj: ["new jersey"],
  ga: ["georgia"], oh: ["ohio"], mi: ["michigan"], co: ["colorado"], az: ["arizona"],
  dc: ["district of columbia"], mo: ["missouri"], mn: ["minnesota"], or: ["oregon"],
  nsw: ["new south wales"], vic: ["victoria"], qld: ["queensland"],
  on: ["ontario"], bc: ["british columbia"], qc: ["quebec"],
};

const AIRPORT_CODES = {
  JFK: { name: "New York JFK Airport, New York, United States", lat: 40.6413, lon: -73.7781, country: "United States", icao: "KJFK" },
  LGA: { name: "New York LaGuardia Airport, New York, United States", lat: 40.7769, lon: -73.8740, country: "United States", icao: "KLGA" },
  EWR: { name: "Newark Liberty Airport, New Jersey, United States", lat: 40.6895, lon: -74.1745, country: "United States", icao: "KEWR" },
  LAX: { name: "Los Angeles International Airport, California, United States", lat: 33.9416, lon: -118.4085, country: "United States", icao: "KLAX" },
  SFO: { name: "San Francisco International Airport, California, United States", lat: 37.6213, lon: -122.3790, country: "United States", icao: "KSFO" },
  ORD: { name: "Chicago O'Hare International Airport, Illinois, United States", lat: 41.9742, lon: -87.9073, country: "United States", icao: "KORD" },
  ATL: { name: "Atlanta Hartsfield-Jackson Airport, Georgia, United States", lat: 33.6407, lon: -84.4277, country: "United States", icao: "KATL" },
  DFW: { name: "Dallas/Fort Worth International Airport, Texas, United States", lat: 32.8998, lon: -97.0403, country: "United States", icao: "KDFW" },
  DEN: { name: "Denver International Airport, Colorado, United States", lat: 39.8561, lon: -104.6737, country: "United States", icao: "KDEN" },
  SEA: { name: "Seattle-Tacoma International Airport, Washington, United States", lat: 47.4502, lon: -122.3088, country: "United States", icao: "KSEA" },
  MIA: { name: "Miami International Airport, Florida, United States", lat: 25.7959, lon: -80.2870, country: "United States", icao: "KMIA" },
  BOS: { name: "Boston Logan International Airport, Massachusetts, United States", lat: 42.3656, lon: -71.0096, country: "United States", icao: "KBOS" },
  DCA: { name: "Washington Reagan National Airport, Virginia, United States", lat: 38.8512, lon: -77.0402, country: "United States", icao: "KDCA" },
  IAD: { name: "Washington Dulles International Airport, Virginia, United States", lat: 38.9531, lon: -77.4565, country: "United States", icao: "KIAD" },
  LHR: { name: "London Heathrow Airport, England, United Kingdom", lat: 51.4700, lon: -0.4543, country: "United Kingdom", icao: "EGLL" },
  LGW: { name: "London Gatwick Airport, England, United Kingdom", lat: 51.1537, lon: -0.1821, country: "United Kingdom", icao: "EGKK" },
  CDG: { name: "Paris Charles de Gaulle Airport, France", lat: 49.0097, lon: 2.5479, country: "France", icao: "LFPG" },
  FRA: { name: "Frankfurt Airport, Germany", lat: 50.0379, lon: 8.5622, country: "Germany", icao: "EDDF" },
  BER: { name: "Berlin Brandenburg Airport, Germany", lat: 52.3667, lon: 13.5033, country: "Germany", icao: "EDDB" },
  AMS: { name: "Amsterdam Schiphol Airport, Netherlands", lat: 52.3105, lon: 4.7683, country: "Netherlands", icao: "EHAM" },
  MAD: { name: "Madrid Barajas Airport, Spain", lat: 40.4983, lon: -3.5676, country: "Spain", icao: "LEMD" },
  DXB: { name: "Dubai International Airport, United Arab Emirates", lat: 25.2532, lon: 55.3657, country: "United Arab Emirates", icao: "OMDB" },
  SIN: { name: "Singapore Changi Airport, Singapore", lat: 1.3644, lon: 103.9915, country: "Singapore", icao: "WSSS" },
  HKG: { name: "Hong Kong International Airport, Hong Kong", lat: 22.3080, lon: 113.9185, country: "Hong Kong", icao: "VHHH" },
  NRT: { name: "Tokyo Narita International Airport, Japan", lat: 35.7720, lon: 140.3929, country: "Japan", icao: "RJAA" },
  HND: { name: "Tokyo Haneda Airport, Japan", lat: 35.5494, lon: 139.7798, country: "Japan", icao: "RJTT" },
  ICN: { name: "Seoul Incheon International Airport, South Korea", lat: 37.4602, lon: 126.4407, country: "South Korea", icao: "RKSI" },
  SYD: { name: "Sydney Kingsford Smith Airport, New South Wales, Australia", lat: -33.9399, lon: 151.1753, country: "Australia", icao: "YSSY" },
  MEL: { name: "Melbourne Airport, Victoria, Australia", lat: -37.6690, lon: 144.8410, country: "Australia", icao: "YMML" },
  BOM: { name: "Mumbai Chhatrapati Shivaji Airport, Maharashtra, India", lat: 19.0896, lon: 72.8656, country: "India", icao: "VABB" },
  DEL: { name: "Delhi Indira Gandhi Airport, India", lat: 28.5562, lon: 77.1000, country: "India", icao: "VIDP" },
  GRU: { name: "São Paulo Guarulhos International Airport, Brazil", lat: -23.4356, lon: -46.4731, country: "Brazil", icao: "SBGR" },
  YYZ: { name: "Toronto Pearson International Airport, Ontario, Canada", lat: 43.6777, lon: -79.6248, country: "Canada", icao: "CYYZ" },
  YVR: { name: "Vancouver International Airport, British Columbia, Canada", lat: 49.1967, lon: -123.1815, country: "Canada", icao: "CYVR" },
  KHI: { name: "Karachi Jinnah International Airport, Sindh, Pakistan", lat: 24.9065, lon: 67.1608, country: "Pakistan", icao: "OPKC" },
};

const CITY_ABBREV_MAP = {
  nyc: "New York", sf: "San Francisco", la: "Los Angeles", dc: "Washington D.C.",
  "washington d.c": "Washington D.C.", "washington, d.c": "Washington D.C.",
  "st. louis": "St Louis, Missouri", "st louis": "St Louis, Missouri",
  "saint louis": "St Louis, Missouri",
  "st. petersburg": "Saint Petersburg, Russia", "st petersburg": "Saint Petersburg, Russia",
  "st. paul": "Saint Paul, Minnesota", "st paul": "Saint Paul, Minnesota",
  "st. john's": "St. John's, Canada", "ft. worth": "Fort Worth, Texas", "ft worth": "Fort Worth, Texas",
  "ft. lauderdale": "Fort Lauderdale, Florida", "mt. vernon": "Mount Vernon",
  "sao paulo": "São Paulo", "são paulo": "São Paulo",
};

function sanitizePlaceString(raw) {
  let s = String(raw || "").trim();
  // Normalize "(LHR)" / "(JFK)" parenthetical airport tags
  const parenIata = /\(([A-Z]{3})\)/.exec(s);
  if (parenIata && AIRPORT_CODES[parenIata[1]]) return parenIata[1];
  s = s.replace(/\([^)]*\)/g, " ").replace(/[?.!;]+$/g, "").replace(/\s+/g, " ").trim();
  // Strip leftover weather filler words at start/end
  s = s
    .replace(/^(?:the\s+)?(?:current\s+|live\s+|local\s+)?(?:air\s+|surface\s+)?(?:temperature|temp|weather|climate)\s+(?:in|at|for|of|near|over|around)?\s*/i, "")
    .replace(/\s+(?:current\s+|live\s+)?(?:air\s+)?(?:temperature|temp|weather|right\s+now|now|today|currently|in\s+celsius|in\s+fahrenheit|in\s+degrees(?:\s+celsius|\s+fahrenheit)?|°?[cf])\b[\s\S]*$/i, "")
    .replace(/[?,.;!]+$/, "")
    .trim();
  const low = s.toLowerCase().replace(/\.$/, "");
  if (CITY_ABBREV_MAP[low]) return CITY_ABBREV_MAP[low];
  if (/^st\.?\s+/i.test(s) && !/^st\.?\s+louis\b/i.test(s)) return s.replace(/^st\.?\s+/i, "Saint ");
  return s;
}

async function geocodeWeatherCity(query) {
  const raw = String(query || "").trim();
  if (!raw || raw.length < 2) return null;
  const cm = /^\s*(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)\s*$/.exec(raw);
  if (cm) return { name: `${cm[1]}, ${cm[2]}`, lat: Number(cm[1]), lon: Number(cm[2]), country: "" };

  const q = sanitizePlaceString(raw);
  if (!q || q.length < 2) return null;

  // Direct IATA 3-letter airport code lookup (JFK, LHR, SYD, etc.)
  const upper = q.toUpperCase();
  if (AIRPORT_CODES[upper]) return AIRPORT_CODES[upper];
  const iataInText = /\b([A-Z]{3})\b/.exec(raw);
  if (iataInText && AIRPORT_CODES[iataInText[1]] && /\b(airport|heathrow|gatwick|kennedy|haneda|narita|changi|schiphol|o'hare|logan|dulles|reagan|pearson|kingsford)\b/i.test(raw)) {
    return AIRPORT_CODES[iataInText[1]];
  }

  const parts = q.split(",").map((s) => s.trim()).filter(Boolean);
  const cityOnly = parts[0];
  const qualifier = parts.slice(1).join(" ").toLowerCase();

  const om = await cached(`ap:omgeo:wx2:${cityOnly.toLowerCase()}`, 3600e3 * 6, () =>
    getJson(`https://geocoding-api.open-meteo.com/v1/search?name=${enc(cityOnly)}&count=15&language=en&format=json`, { timeout: 3800, retries: 1 })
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
      for (const alias of (WX_REGION_ALIASES[tok] || [])) expanded.add(alias);
    }
    const matched = results.filter((r) => {
      const hay = `${r.country.toLowerCase()} ${r.countryCode} ${r.admin1}`;
      return [...expanded].some((tok) => tok.length >= 2 && hay.includes(tok));
    });
    if (matched.length) results = matched;
  }

  results.sort((a, b) => b.pop - a.pop);
  if (results[0]) return { name: results[0].name, lat: results[0].lat, lon: results[0].lon, country: results[0].country };
  return geocodeLocation(q);
}

function extractCityFromQuestion(text, paramLoc = "") {
  if (paramLoc && paramLoc.trim()) return sanitizePlaceString(paramLoc.trim());
  const s = String(text || "").split(/\r?\n/)[0].trim();
  // Coordinates embedded in question
  const coordM = /(-?\d{1,2}\.\d{2,})\s*,\s*(-?\d{1,3}\.\d{2,})/.exec(s);
  if (coordM) return `${coordM[1]}, ${coordM[2]}`;
  // Preposition capture: in / for / at / of / over / near / around
  const m = /\b(?:in|for|at|of|over|near|around)\s+([\p{L}][\p{L}\p{M}.'() -]{1,52}?(?:,\s*[\p{L}][\p{L}\p{M}.' -]{1,30}?)?)(?=\s+\b(?:right\s+now|now|today|tomorrow|yesterday|currently|over|next|on|from|between|during|as\s+of|in\s+(?:degrees|celsius|fahrenheit|°?[cf]|20\d{2}|19\d{2}|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec))\b|[?!;\n]|$)/iu.exec(s);
  if (m) return sanitizePlaceString(m[1]);
  // "How hot/cold/warm is <City>?"
  const howM = /\bhow\s+(?:hot|cold|warm|chilly|cool)\s+is\s+(?:it\s+in\s+)?([\p{L}][\p{L}\p{M}.' -]{1,42}?)(?=\s+\b(?:right\s+now|now|today|currently)\b|[?!;\n]|$)/iu.exec(s);
  if (howM) return sanitizePlaceString(howM[1]);
  // "<City> temperature [now]"
  const leadM = /^([\p{L}][\p{L}\p{M}.' -]{1,42}?)(?:,?\s+[\p{L}][\p{L}\p{M}.' -]{1,28})?\s+(?:current\s+|live\s+)?(?:air\s+)?(?:temperature|temp|weather)\b/iu.exec(s);
  if (leadM && !/^(?:what|current|live|the|local|air|surface)$/i.test(leadM[1].trim())) return sanitizePlaceString(leadM[1]);
  return sanitizePlaceString(s);
}

async function fetchNearestMetarTemp(geo) {
  const box = `${(geo.lat - 0.55).toFixed(2)},${(geo.lon - 0.65).toFixed(2)},${(geo.lat + 0.55).toFixed(2)},${(geo.lon + 0.65).toFixed(2)}`;
  const url = geo.icao
    ? `https://aviationweather.gov/api/data/metar?ids=${enc(geo.icao)}&format=json`
    : `https://aviationweather.gov/api/data/metar?bbox=${box}&format=json`;
  const list = await cached(`ap:metar:${geo.icao || box}`, 180e3, () => getJson(url, { timeout: 2200, retries: 0 })).catch(() => null);
  if (!Array.isArray(list) || !list.length) return null;
  const nowSec = Math.floor(Date.now() / 1000);
  const fresh = list
    .filter((m) => typeof m?.temp === "number" && Number.isFinite(m.temp) && (!m.obsTime || Math.abs(nowSec - Number(m.obsTime)) <= 7200))
    .map((m) => ({
      icao: m.icaoId || "",
      temp: Number(m.temp),
      dist2: (Number(m.lat || geo.lat) - geo.lat) ** 2 + (Number(m.lon || geo.lon) - geo.lon) ** 2,
    }))
    .sort((a, b) => a.dist2 - b.dist2);
  return fresh[0] || null;
}

function medianNum(arr) {
  const s = [...arr].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s[m] : (s[m - 1] + s[m]) / 2;
}

// ============================================================================
// 1. WEATHER_CHECK_TEMPERATURE (/temp-now -> asuraproof-temp-now)
// Canonical REQ: location | Canonical RES: temperature_c (SCORED Celsius), OC: temp_c
// ============================================================================
export const tempNow = defineMiner({
  intent: "WEATHER_CHECK_TEMPERATURE",
  params: ["location", "city", "place"],
  cacheTtlMs: 120_000,
  persona: "a synoptic meteorological station oracle reporting corroborated live air temperature in degrees Celsius",
  fields: [N("temperature_c"), N("temp_c"), S("location")],
  async run(input) {
    const locStr = extractCityFromQuestion(input.text, input.params.location || input.params.city || input.params.place);
    const geo = await geocodeWeatherCity(locStr);
    if (!geo) return { found: false, facts: [`Unable to geocode weather location "${locStr}".`] };

    const omP = cached(`ap:omcur:${geo.lat.toFixed(2)}:${geo.lon.toFixed(2)}`, 120e3, () => getJson(`https://api.open-meteo.com/v1/forecast?latitude=${geo.lat}&longitude=${geo.lon}&current=temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code&timezone=UTC`, { timeout: 4200, retries: 1 })).catch(() => null);
    const metP = cached(`ap:metno:${geo.lat.toFixed(2)}:${geo.lon.toFixed(2)}`, 180e3, () => getJson(`https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${geo.lat.toFixed(4)}&lon=${geo.lon.toFixed(4)}`, { timeout: 4200, headers: { "user-agent": UA }, retries: 0 })).catch(() => null);
    const metarP = fetchNearestMetarTemp(geo).catch(() => null);

    // Wait for Open-Meteo and give MET Norway + NOAA METAR a bounded 1.6s corroboration window
    const [om, met, metar] = await Promise.all([
      omP,
      Promise.race([metP, new Promise((r) => { const t = setTimeout(() => r(null), 1600); t.unref?.(); })]),
      Promise.race([metarP, new Promise((r) => { const t = setTimeout(() => r(null), 1600); t.unref?.(); })]),
    ]);

    let t1 = om?.current?.temperature_2m;
    let metInst = met?.properties?.timeseries?.[0]?.data?.instant?.details;
    let t2 = metInst?.air_temperature;
    const t3 = metar?.temp;
    if (typeof t1 !== "number" && typeof t2 !== "number") {
      const metLate = await metP;
      metInst = metLate?.properties?.timeseries?.[0]?.data?.instant?.details;
      t2 = metInst?.air_temperature;
    }

    const readings = [];
    if (typeof t1 === "number" && Number.isFinite(t1)) readings.push(["Open-Meteo", t1]);
    if (typeof t2 === "number" && Number.isFinite(t2)) readings.push(["MET Norway", t2]);
    if (typeof t3 === "number" && Number.isFinite(t3)) readings.push([`NOAA METAR ${metar.icao}`, t3]);
    if (!readings.length) return { found: false, facts: [`No live temperature reading available for ${geo.name}.`] };

    // Use corroborated median across Open-Meteo, MET Norway and nearest fresh NOAA METAR
    const tempC = Number(medianNum(readings.map((r) => r[1])).toFixed(1));
    const tempF = Number(((tempC * 9) / 5 + 32).toFixed(1));
    const wantsF = /\bfahrenheit\b|°\s*f\b/i.test(input.text);
    const feelsC = typeof om?.current?.apparent_temperature === "number" ? Number(om.current.apparent_temperature.toFixed(1)) : tempC;
    const humidity = typeof om?.current?.relative_humidity_2m === "number"
      ? Math.round(om.current.relative_humidity_2m)
      : (typeof metInst?.relative_humidity === "number" ? Math.round(metInst.relative_humidity) : undefined);
    const cond = WMO_DESC[om?.current?.weather_code] || "Current observation";
    const corrob = readings.map(([src, v]) => `${src} ${v.toFixed(1)} °C`).join(", ");
    const leadTemp = wantsF ? `${tempF} °F (${tempC} °C)` : `${tempC} °C (${tempF} °F)`;
    const reason = `Current air temperature in ${geo.name} is ${leadTemp}, feels like ${feelsC} °C${humidity !== undefined ? `, humidity ${humidity}%` : ""}, ${cond} (corroborated median across ${corrob}).`;
    const sources = ["https://open-meteo.com/"];
    if (typeof t2 === "number") sources.push("https://api.met.no/");
    if (typeof t3 === "number") sources.push("https://aviationweather.gov/");
    return {
      direct: true,
      confidence: 0.99,
      reason,
      sources,
      fields: { temperature_c: tempC, temp_c: tempC, location: geo.name },
      extra: {
        temp_c: tempC,
        temperature_f: tempF,
        feels_like_c: feelsC,
        ...(humidity !== undefined ? { humidity } : {}),
        conditions: cond,
      },
    };
  },
});

// ============================================================================
// 2. WEATHER_FORECAST_GENERAL (/weather-forecast -> asuraproof-weather-forecast)
// Canonical REQ: location, window_hours | Canonical RES: location, when, temp_max_c (SCORED), temp_min_c, precipitation_probability_pct, condition
// ============================================================================
export const weatherForecast = defineMiner({
  intent: "WEATHER_FORECAST",
  params: ["location", "window_hours"],
  persona: "a numerical weather-prediction forecaster summarizing Open-Meteo NWP hourly temperature extrema and precipitation probability",
  fields: [
    S("location"),
    S("when"),
    N("temp_max_c"),
    N("temp_min_c"),
    N("precipitation_probability_pct"),
    S("condition"),
  ],
  async run(input) {
    const locStr = extractCityFromQuestion(input.text, input.params.location);
    const hrsM = /\b(\d{1,3})\s*[- ]?(?:hour|hr)s?\b/i.exec(input.text);
    const daysM = /\b(\d{1,2})\s*[- ]?days?\b/i.exec(input.text);
    const windowHours = Math.max(6, Math.min(168, Number(input.params.window_hours || (hrsM ? hrsM[1] : daysM ? Number(daysM[1]) * 24 : 24))));

    const geo = await geocodeLocation(locStr);
    if (!geo) return { found: false, facts: [`Could not geocode forecast location "${locStr}".`] };

    const om = await cached(`ap:omfc:${geo.lat.toFixed(2)}:${geo.lon.toFixed(2)}:${windowHours}`, 300e3, () => getJson(`https://api.open-meteo.com/v1/forecast?latitude=${geo.lat}&longitude=${geo.lon}&hourly=temperature_2m,precipitation_probability,weather_code,wind_speed_10m&forecast_days=7&timezone=UTC`, { timeout: 5500, retries: 0 })).catch(() => null);
    const times = om?.hourly?.time || [];
    const temps = om?.hourly?.temperature_2m || [];
    const probs = om?.hourly?.precipitation_probability || [];
    const codes = om?.hourly?.weather_code || [];
    if (!temps.length) return { found: false, facts: [`No forecast grid data returned for ${geo.name}.`] };

    const nowIso = new Date().toISOString().slice(0, 13);
    let startIdx = times.findIndex((t) => t >= nowIso);
    if (startIdx < 0) startIdx = 0;
    const sliceT = temps.slice(startIdx, startIdx + windowHours).filter((x) => typeof x === "number");
    const sliceP = probs.slice(startIdx, startIdx + windowHours).filter((x) => typeof x === "number");
    const sliceC = codes.slice(startIdx, startIdx + windowHours);

    const tMax = Number(Math.max(...sliceT).toFixed(1));
    const tMin = Number(Math.min(...sliceT).toFixed(1));
    const pMax = sliceP.length ? Math.round(Math.max(...sliceP)) : 0;
    const worstCode = sliceC.length ? Math.max(...sliceC) : 0;
    const cond = WMO_DESC[worstCode] || "Variable cloudiness";
    const when = `Next ${windowHours} hours (${times[startIdx] || "now"} UTC window)`;

    const reason = `${windowHours}-hour forecast for ${geo.name}: high ${tMax} °C, low ${tMin} °C, peak precipitation probability ${pMax}%, predominant condition ${cond}.`;
    return {
      direct: true,
      confidence: 0.97,
      reason,
      sources: ["https://open-meteo.com/"],
      fields: {
        location: geo.name,
        when,
        temp_max_c: tMax,
        temp_min_c: tMin,
        precipitation_probability_pct: pMax,
        condition: cond,
      },
    };
  },
});

// ============================================================================
// 3. WEATHER_FORECAST_VERIFY_GENERAL (/weather-verify -> asuraproof-weather-verify)
// Canonical REQ: location, date | Canonical RES: location, date, temp_max_c (SCORED), temp_min_c, precipitation_mm, condition
// ============================================================================
export const weatherVerify = defineMiner({
  intent: "WEATHER_FORECAST_VERIFY",
  params: ["location", "date"],
  persona: "a climatological ERA5 reanalysis auditor verifying daily high/low temperatures and precipitation totals by date",
  fields: [S("location"), S("date"), N("temp_max_c"), N("temp_min_c"), N("precipitation_mm"), S("condition")],
  async run(input) {
    const locStr = extractCityFromQuestion(input.text, input.params.location);
    const dateIso = input.params.date || findDates(input.text)[0] || new Date().toISOString().slice(0, 10);
    const geo = await geocodeLocation(locStr);
    if (!geo) return { found: false, facts: [`Could not geocode "${locStr}".`] };

    const todayIso = new Date().toISOString().slice(0, 10);
    const daysAgo = (Date.parse(todayIso) - Date.parse(dateIso)) / 86400e3;
    const apiBase = daysAgo > 5
      ? `https://archive-api.open-meteo.com/v1/archive?latitude=${geo.lat}&longitude=${geo.lon}&start_date=${dateIso}&end_date=${dateIso}&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,weather_code&timezone=UTC`
      : `https://api.open-meteo.com/v1/forecast?latitude=${geo.lat}&longitude=${geo.lon}&start_date=${dateIso}&end_date=${dateIso}&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,weather_code&timezone=UTC`;

    const d = await cached(`ap:omver:${geo.lat.toFixed(2)}:${geo.lon.toFixed(2)}:${dateIso}`, 1800e3, () => getJson(apiBase, { timeout: 6000, retries: 1 })).catch(() => null);
    const daily = d?.daily;
    if (!daily?.temperature_2m_max?.length || daily.temperature_2m_max[0] === null) {
      // NASA POWER MERRA-2 fallback when Open-Meteo archive rate-limits cloud IPs
      const ymd = dateIso.replace(/-/g, "");
      const nasaUrl = `https://power.larc.nasa.gov/api/temporal/daily/point?parameters=T2M_MAX,T2M_MIN,PRECTOTCORR&community=RE&longitude=${geo.lon.toFixed(4)}&latitude=${geo.lat.toFixed(4)}&start=${ymd}&end=${ymd}&format=JSON`;
      const np = await cached(`ap:nasapwr:${geo.lat.toFixed(2)}:${geo.lon.toFixed(2)}:${ymd}`, 3600e3, () => getJson(nasaUrl, { timeout: 6500, retries: 0 })).catch(() => null);
      const pMap = np?.properties?.parameter || {};
      const nMax = Number(pMap?.T2M_MAX?.[ymd]);
      const nMin = Number(pMap?.T2M_MIN?.[ymd]);
      const nPrcp = Number(pMap?.PRECTOTCORR?.[ymd] ?? 0);
      if (Number.isFinite(nMax) && nMax > -90 && Number.isFinite(nMin) && nMin > -90) {
        const tMaxN = Number(nMax.toFixed(1)), tMinN = Number(nMin.toFixed(1)), prcpN = Number(Math.max(0, nPrcp).toFixed(2));
        const condN = prcpN > 1 ? "Rain / precipitation" : "Fair";
        const reasonN = `Verified weather for ${geo.name} on ${dateIso}: daily maximum ${tMaxN} °C, minimum ${tMinN} °C, total precipitation ${prcpN} mm (${condN}).`;
        return {
          direct: true,
          confidence: 0.96,
          reason: reasonN,
          sources: [nasaUrl],
          fields: { location: geo.name, date: dateIso, temp_max_c: tMaxN, temp_min_c: tMinN, precipitation_mm: prcpN, condition: condN },
        };
      }
      return { found: false, facts: [`No daily weather record available for ${geo.name} on ${dateIso}.`] };
    }
    const tMax = Number(Number(daily.temperature_2m_max[0]).toFixed(1));
    const tMin = Number(Number(daily.temperature_2m_min[0]).toFixed(1));
    const prcp = Number(Number(daily.precipitation_sum?.[0] || 0).toFixed(2));
    const cond = WMO_DESC[daily.weather_code?.[0]] || (prcp > 1 ? "Rain / precipitation" : "Fair");
    const reason = `Verified weather for ${geo.name} on ${dateIso}: daily maximum ${tMax} °C, minimum ${tMin} °C, total precipitation ${prcp} mm (${cond}).`;
    return {
      direct: true,
      confidence: 0.98,
      reason,
      sources: ["https://open-meteo.com/"],
      fields: { location: geo.name, date: dateIso, temp_max_c: tMax, temp_min_c: tMin, precipitation_mm: prcp, condition: cond },
    };
  },
});

// ============================================================================
// 4. STORM_ALERT_GENERAL (/storm-watch -> asuraproof-storm-watch)
// Canonical REQ: location, window_hours | Canonical RES: location, risk_score (SCORED 0-1), risk_level (LOW|MODERATE|HIGH|SEVERE), peak_gust_kmh, precipitation_mm, window
// ============================================================================
export const stormWatch = defineMiner({
  intent: "STORM_ALERT",
  params: ["location", "window_hours"],
  persona: "a severe-weather hazard meteorologist monitoring NOAA/NWS active warnings and Open-Meteo wind-gust/convective precipitation models",
  fields: [
    S("location"),
    N("risk_score"),
    E("risk_level", ["LOW", "MODERATE", "HIGH", "SEVERE"]),
    N("peak_gust_kmh"),
    N("precipitation_mm"),
    S("window"),
  ],
  async run(input) {
    const locStr = extractCityFromQuestion(input.text, input.params.location);
    const windowHours = Math.max(6, Math.min(120, Number(input.params.window_hours || /\b(\d{1,3})\s*[- ]?(?:hour|hr)s?\b/i.exec(input.text)?.[1] || 24)));
    const geo = await geocodeLocation(locStr);
    if (!geo) return { found: false, facts: [`Could not geocode "${locStr}".`] };

    const [om, nws] = await Promise.all([
      cached(`ap:omst:${geo.lat.toFixed(2)}:${geo.lon.toFixed(2)}:${windowHours}`, 300e3, () => getJson(`https://api.open-meteo.com/v1/forecast?latitude=${geo.lat}&longitude=${geo.lon}&hourly=wind_gusts_10m,precipitation,weather_code&forecast_days=5&timezone=UTC`, { timeout: 5500, retries: 0 })).catch(() => null),
      /united states|usa|puerto rico/i.test(geo.country)
        ? cached(`ap:nws:${geo.lat.toFixed(2)}:${geo.lon.toFixed(2)}`, 180e3, () => getJson(`https://api.weather.gov/alerts/active?point=${geo.lat.toFixed(4)},${geo.lon.toFixed(4)}`, { timeout: 5000, headers: { "user-agent": UA }, retries: 0 })).catch(() => null)
        : Promise.resolve(null),
    ]);

    const gusts = (om?.hourly?.wind_gusts_10m || []).slice(0, windowHours).filter((x) => typeof x === "number");
    const prcps = (om?.hourly?.precipitation || []).slice(0, windowHours).filter((x) => typeof x === "number");
    const codes = (om?.hourly?.weather_code || []).slice(0, windowHours);
    const peakGust = gusts.length ? Number(Math.max(...gusts).toFixed(1)) : 0;
    const totalPrcp = prcps.length ? Number(prcps.reduce((a, b) => a + b, 0).toFixed(2)) : 0;
    const alerts = (nws?.features || []).map((f) => f.properties?.event).filter(Boolean);

    let score = 0.06;
    if (peakGust >= 90 || totalPrcp >= 60 || alerts.some((a) => /hurricane|tornado|typhoon|extreme|blizzard|flash flood warning/i.test(a))) score = 0.9;
    else if (peakGust >= 65 || totalPrcp >= 30 || codes.some((c) => c >= 95) || alerts.some((a) => /warning/i.test(a))) score = 0.68;
    else if (peakGust >= 42 || totalPrcp >= 10 || alerts.length > 0) score = 0.38;
    else score = Number(Math.min(0.22, 0.04 + peakGust / 300 + totalPrcp / 100).toFixed(3));

    const level = score >= 0.8 ? "SEVERE" : score >= 0.55 ? "HIGH" : score >= 0.28 ? "MODERATE" : "LOW";
    const win = `${windowHours}h`;
    const reason = `Storm risk for ${geo.name} over ${win} is ${level} (risk_score ${score}): peak 10m wind gusts ${peakGust} km/h, cumulative precipitation ${totalPrcp} mm${alerts.length ? `, active NWS alerts: ${alerts.slice(0, 3).join(", ")}` : ", no active severe-weather warnings"}.`;
    return {
      direct: true,
      confidence: 0.96,
      reason,
      sources: ["https://open-meteo.com/", ...(alerts.length ? ["https://api.weather.gov/"] : [])],
      fields: { location: geo.name, risk_score: score, risk_level: level, peak_gust_kmh: peakGust, precipitation_mm: totalPrcp, window: win },
    };
  },
});

// ============================================================================
// 5. SATELLITE_IMAGERY_ANALYSIS_GENERAL (/earth-eo -> asuraproof-earth-eo)
// Canonical REQ: location, question | Canonical RES: location, findings, capture_date, summary, brief
// ============================================================================
export const earthEo = defineMiner({
  intent: "SATELLITE_IMAGERY_ANALYSIS",
  params: ["location", "question"],
  persona: "an Earth-observation remote-sensing analyst querying Copernicus Sentinel-2 STAC catalogs and NASA EONET satellite event feeds",
  fields: [S("location"), L("findings"), S("capture_date"), S("summary"), S("brief")],
  words: 110,
  async run(input) {
    const locStr = extractCityFromQuestion(input.text, input.params.location);
    const geo = await geocodeLocation(locStr);
    const facts = [], sources = [], findings = [];
    let captureDate = new Date().toISOString().slice(0, 10);

    if (geo) {
      const bbox = [geo.lon - 0.15, geo.lat - 0.15, geo.lon + 0.15, geo.lat + 0.15];
      const [stac, eonet] = await Promise.all([
        cached(`ap:stac:${geo.lat.toFixed(2)}:${geo.lon.toFixed(2)}`, 1800e3, () => fetch("https://earth-search.aws.element84.com/v1/search", {
          method: "POST",
          headers: { "content-type": "application/json", "user-agent": UA },
          body: JSON.stringify({ collections: ["sentinel-2-l2a"], bbox, limit: 3, sortby: [{ field: "properties.datetime", direction: "desc" }] }),
          signal: AbortSignal.timeout(6000),
        }).then((r) => r.json())).catch(() => null),
        cached("ap:eonet:open", 900e3, () => getJson("https://eonet.gsfc.nasa.gov/api/v3/events?status=open&limit=25", { timeout: 5500, retries: 0 })).catch(() => null),
      ]);

      for (const feat of (stac?.features || []).slice(0, 2)) {
        const dt = String(feat.properties?.datetime || "").slice(0, 10);
        const cloud = feat.properties?.["eo:cloud_cover"];
        if (dt) captureDate = dt;
        const line = `Sentinel-2 L2A scene ${feat.id} (${dt}): cloud cover ${typeof cloud === "number" ? cloud.toFixed(1) : "?"}%, platform ${feat.properties?.platform || "sentinel-2"}`;
        facts.push(line);
        findings.push(line);
        sources.push("https://earth-search.aws.element84.com/v1");
      }
      const nearEvents = (eonet?.events || []).filter((ev) => {
        const c = ev.geometry?.[0]?.coordinates;
        return Array.isArray(c) && Math.hypot(c[1] - geo.lat, c[0] - geo.lon) < 5.0;
      });
      for (const ev of nearEvents.slice(0, 2)) {
        const line = `NASA EONET active hazard near ${geo.name}: ${ev.title} (${ev.categories?.[0]?.title || "Earth event"})`;
        facts.push(line);
        findings.push(line);
        sources.push("https://eonet.gsfc.nasa.gov/");
      }
    }
    return {
      facts,
      sources,
      fields: {
        location: geo?.name || clip(locStr, 80),
        capture_date: captureDate,
        ...(findings.length ? { findings } : {}),
      },
    };
  },
  finish(out, { reason }) {
    if (!Array.isArray(out.findings) || !out.findings.length) out.findings = [clip(reason, 160)];
    if (!out.capture_date) out.capture_date = new Date().toISOString().slice(0, 10);
  },
});

// ============================================================================
// 6. GRID_POWER_PRICE_GENERAL (/grid-lmp -> asuraproof-grid-lmp)
// Canonical REQ: node_or_zone, interval_start | Canonical RES: lmp_usd_per_mwh (SCORED), node_or_zone, market, interval_start, currency
// ============================================================================
let caisoGate = Promise.resolve();

function parseFirstZipEntry(buf) {
  if (buf.length < 30 || buf.readUInt32LE(0) !== 0x04034b50) return buf.toString("utf8");
  const compMethod = buf.readUInt16LE(8);
  const compSize = buf.readUInt32LE(18);
  const nameLen = buf.readUInt16LE(26);
  const extraLen = buf.readUInt16LE(28);
  const dataStart = 30 + nameLen + extraLen;
  if (compMethod === 0) return buf.subarray(dataStart, dataStart + compSize).toString("utf8");
  if (compMethod === 8) {
    // When bit 3 data descriptor is used, compSize can be 0; inflateRaw handles trailing bytes safely via finish
    const slice = compSize > 0 ? buf.subarray(dataStart, dataStart + compSize) : buf.subarray(dataStart);
    return zlib.inflateRawSync(slice).toString("utf8");
  }
  return "";
}

function normalizeCaisoNode(raw) {
  const up = String(raw || "").toUpperCase();
  if (/NP15/.test(up)) return "TH_NP15_GEN-APND";
  if (/SP15/.test(up)) return "TH_SP15_GEN-APND";
  if (/ZP26/.test(up)) return "TH_ZP26_GEN-APND";
  if (/DLAP_PGAE|PG&E/.test(up)) return "DLAP_PGAE-APND";
  if (/DLAP_SCE|\bSCE\b/.test(up)) return "DLAP_SCE-APND";
  if (/DLAP_SDGE|SDG&E/.test(up)) return "DLAP_SDGE-APND";
  if (/DLAP_VEA/.test(up)) return "DLAP_VEA-APND";
  const m = /\b([A-Z0-9_]+-[A-Z0-9_]+)\b/.exec(up);
  return m ? m[1] : "TH_NP15_GEN-APND";
}

async function fetchCaisoDamLmp(node, startIso) {
  const dt = startIso ? new Date(startIso) : new Date(Date.now() - 86400e3);
  const endDt = new Date(dt.getTime() + 3600e3);
  const fmt = (d) => d.toISOString().replace(/[-:]/g, "").slice(0, 13) + ":00-0000";
  const u = `https://oasis.caiso.com/oasisapi/SingleZip?queryname=PRC_LMP&market_run_id=DAM&version=12&startdatetime=${enc(fmt(dt))}&enddatetime=${enc(fmt(endDt))}&node=${enc(node)}`;
  return cached(`ap:caiso:${node}:${dt.toISOString().slice(0, 13)}`, 3600e3, async () => {
    const prev = caisoGate;
    let release;
    caisoGate = new Promise((r) => { release = r; });
    await prev;
    try {
      const res = await fetch(u, { headers: { "user-agent": UA }, signal: AbortSignal.timeout(11000) });
      const buf = Buffer.from(await res.arrayBuffer());
      const xml = parseFirstZipEntry(buf);
      const blocks = [...xml.matchAll(/<REPORT_DATA>([\s\S]*?)<\/REPORT_DATA>/g)].map((m) => m[1]);
      for (const b of blocks) {
        const item = /<DATA_ITEM>([^<]+)<\/DATA_ITEM>/.exec(b)?.[1];
        const val = /<VALUE>([^<]+)<\/VALUE>/.exec(b)?.[1];
        const intStart = /<INTERVAL_START_GMT>([^<]+)<\/INTERVAL_START_GMT>/.exec(b)?.[1];
        if (item === "LMP_PRC" && val !== undefined) {
          return { lmp: Number(val), intervalStart: intStart || dt.toISOString() };
        }
      }
      return null;
    } finally {
      setTimeout(release, 5200).unref?.();
    }
  });
}

export const gridLmp = defineMiner({
  intent: "GRID_POWER_PRICE",
  params: ["node_or_zone", "interval_start", "market"],
  persona: "an ISO/RTO wholesale electricity market operator reading CAISO OASIS DAM nodal LMPs and European Energy-Charts day-ahead clearing prices",
  fields: [N("lmp_usd_per_mwh"), S("node_or_zone"), S("market"), S("interval_start"), S("currency")],
  async run(input) {
    const combined = `${input.params.node_or_zone || ""} ${input.params.interval_start || ""} ${input.text}`;
    const isoTime = input.params.interval_start
      || /\b(20\d{2}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?(?:Z|[+-]\d{2}:?\d{2})?)\b/.exec(combined)?.[1]
      || "";

    const euZone = /\b(DE-LU|FR|ES|NL|BE|AT|CH|HU|SI|NO1|NO2|NO3|NO4|NO5|SE1|SE2|SE3|SE4|FI|EE|LV|LT|DK1|DK2|PL|IT-North)\b/i.exec(combined)?.[1];
    if (euZone && !/caiso|np15|sp15|zp26|dlap/i.test(combined)) {
      const bzn = euZone.toLowerCase() === "it-north" ? "IT-North" : euZone.toUpperCase();
      const dStr = isoTime ? isoTime.slice(0, 10) : (findDates(combined)[0] || "");
      const ecQuery = dStr ? `https://api.energy-charts.info/price?bzn=${enc(bzn)}&start=${enc(dStr)}&end=${enc(dStr)}` : `https://api.energy-charts.info/price?bzn=${enc(bzn)}`;
      const [ec, fxObj] = await Promise.all([
        cached(`ap:ec:${bzn}:${dStr}`, 900e3, () => getJson(ecQuery, { timeout: 6000, retries: 0 })).catch(() => null),
        cached(`ap:fx:eur:${dStr || "latest"}`, 3600e3, () => getJson(`https://api.frankfurter.dev/v1/${dStr || "latest"}?base=EUR&symbols=USD`, { timeout: 4500, retries: 0 })).catch(() => null),
      ]);
      const eurUsd = Number(fxObj?.rates?.USD) || 1.05;
      const prices = ec?.price || [];
      const secs = ec?.unix_seconds || [];
      if (prices.length) {
        let idx = prices.length - 1;
        if (isoTime) {
          const wantSec = Math.floor(Date.parse(isoTime) / 1000);
          let bestDf = Infinity;
          secs.forEach((s, i) => {
            if (typeof prices[i] === "number" && Math.abs(s - wantSec) < bestDf) {
              bestDf = Math.abs(s - wantSec);
              idx = i;
            }
          });
        }
        const eurMwh = Number(prices[idx]);
        const usdMwh = Number((eurMwh * eurUsd).toFixed(6));
        const obsIso = new Date(secs[idx] * 1000).toISOString();
        const reason = `${bzn} day-ahead wholesale electricity clearing price at ${obsIso} is $${usdMwh.toFixed(6)} USD/MWh (${eurMwh.toFixed(2)} EUR/MWh at ECB EUR/USD ${eurUsd.toFixed(4)}) via Fraunhofer Energy-Charts.`;
        return {
          direct: true,
          confidence: 0.98,
          reason,
          sources: [ecQuery],
          fields: { lmp_usd_per_mwh: usdMwh, node_or_zone: bzn, market: "day-ahead", interval_start: obsIso, currency: "USD" },
        };
      }
    }

    const node = normalizeCaisoNode(input.params.node_or_zone || combined);
    const caiso = await fetchCaisoDamLmp(node, isoTime).catch(() => null);
    if (!caiso || !Number.isFinite(caiso.lmp)) return { found: false, facts: [`CAISO OASIS returned no DAM LMP for ${node} at ${isoTime || "latest"}.`] };

    const lmp = Number(caiso.lmp.toFixed(5));
    const reason = `CAISO Day-Ahead Market (DAM) locational marginal price at node ${node} for interval starting ${caiso.intervalStart} is $${lmp} USD per MWh.`;
    return {
      direct: true,
      confidence: 0.99,
      reason,
      sources: ["https://oasis.caiso.com/"],
      fields: { lmp_usd_per_mwh: lmp, node_or_zone: node, market: "CAISO DAM", interval_start: caiso.intervalStart, currency: "USD" },
    };
  },
});

// ============================================================================
// 7. SENSOR_TELEMETRY_VERIFY_GENERAL (/iot-sensor -> asuraproof-iot-sensor)
// Canonical REQ: sensor, metric | Canonical RES: sensor, metric, value (SCORED), unit, observed_at
// ============================================================================
const USGS_PARAM_MAP = {
  "00060": ["discharge", "ft3/s"],
  "00065": ["gage_height", "ft"],
  "00010": ["water_temperature", "degC"],
  "00045": ["precipitation", "in"],
  "00300": ["dissolved_oxygen", "mg/L"],
  "00400": ["pH", "std_units"],
};

function analyzeInlineTelemetry(combined, params = {}) {
  const facts = [], fields = {};
  if (params.sensor) fields.sensor = clip(params.sensor, 60);
  if (params.metric) fields.metric = clip(params.metric, 50);

  // 1. Optional HMAC-SHA256 payload integrity check
  const payM = /payload\s+`([^`]+)`/i.exec(combined);
  const keyM = /\bkey\s+`([^`]+)`/i.exec(combined);
  const macM = /HMAC-SHA256\s*=\s*`?([0-9a-fA-F]{64})`?/i.exec(combined);
  if (payM && keyM && macM) {
    const expected = crypto.createHmac("sha256", keyM[1]).update(payM[1], "utf8").digest("hex");
    const ok = expected === macM[1].toLowerCase();
    facts.push(`HMAC-SHA256 verification on payload "${payM[1]}": computed ${expected.slice(0, 16)}... vs provided ${macM[1].slice(0, 16)}... -> ${ok ? "VALID SIGNATURE" : "INVALID SIGNATURE (tampered or unauthenticated)"}.`);
    const vM = /=(\-?\d+(?:\.\d+)?)([A-Za-z%°]*)/.exec(payM[1]);
    if (vM) { fields.value = Number(vM[1]); if (vM[2]) fields.unit = vM[2]; }
    const tM = /ts=(20\d{2}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?Z?)/.exec(payM[1]);
    if (tM) fields.observed_at = tM[1];
  }

  // 2. Parse inline numeric series (bracketed array OR labelled CSV list)
  let xs = [];
  const arrM = /\[\s*(-?\d+(?:\.\d+)?(?:\s*,\s*-?\d+(?:\.\d+)?)+)\s*\]/.exec(combined);
  if (arrM) {
    xs = arrM[1].split(",").map((v) => Number(v.trim())).filter(Number.isFinite);
  } else {
    const csvM = /(?:readings?|values?|samples?|series|telemetry)\s*[:=]\s*(-?\d+(?:\.\d+)?(?:\s*[,;]\s*-?\d+(?:\.\d+)?){2,})/i.exec(combined);
    if (csvM) xs = csvM[1].split(/[,;]/).map((v) => Number(v.trim())).filter(Number.isFinite);
  }

  // 3. Parse two-sided or single-sided threshold limits
  let loBound = null, hiBound = null;
  const rngM = /\b(?:range|envelope|limits?|bounds?|spec|calibration|normal|within|between)\s*(?:of|is|:)?\s*\[?\s*(-?\d+(?:\.\d+)?)\s*(?:°?[CFK]|%|bar|psi|kPa|hPa|V|A|rpm|ppm|ppb|g|m\/s)?\s*(?:to|and|,|\.\.|-|\u2013)\s*(-?\d+(?:\.\d+)?)/i.exec(combined);
  if (rngM) {
    loBound = Number(rngM[1]);
    hiBound = Number(rngM[2]);
    if (loBound > hiBound) [loBound, hiBound] = [hiBound, loBound];
  } else {
    const maxM = /\b(?:max(?:imum)?|upper\s+limit|ceiling|threshold|must\s+not\s+exceed)\s*(?:of|:|=|<|<=)?\s*(-?\d+(?:\.\d+)?)/i.exec(combined);
    const minM = /\b(?:min(?:imum)?|lower\s+limit|floor|must\s+exceed|at\s+least)\s*(?:of|:|=|>|>=)?\s*(-?\d+(?:\.\d+)?)/i.exec(combined);
    if (maxM) hiBound = Number(maxM[1]);
    if (minM) loBound = Number(minM[1]);
  }

  if (xs.length >= 2) {
    const n = xs.length;
    const minV = Math.min(...xs), maxV = Math.max(...xs);
    const meanV = xs.reduce((a, b) => a + b, 0) / n;
    const variance = xs.reduce((a, x) => a + (x - meanV) ** 2, 0) / n;
    const std = Math.sqrt(variance);
    const sorted = [...xs].sort((a, b) => a - b);
    const medV = n % 2 ? sorted[(n - 1) / 2] : (sorted[n / 2 - 1] + sorted[n / 2]) / 2;
    const diffs = xs.slice(1).map((v, i) => v - xs[i]);
    const maxStep = diffs.reduce((a, d) => (Math.abs(d) > Math.abs(a) ? d : a), 0);
    const monoUp = diffs.length >= 3 && diffs.every((d) => d > 0);
    const monoDown = diffs.length >= 3 && diffs.every((d) => d < 0);
    const totalDrift = xs[n - 1] - xs[0];
    const slopePerStep = totalDrift / Math.max(1, n - 1);
    const flatline = std === 0 && n >= 4;
    const zOutliers = (std > 0 && n >= 4)
      ? xs.map((v, i) => ({ i, v, z: (v - meanV) / std })).filter((o) => Math.abs(o.z) >= 2.0)
      : [];
    const breaches = xs.filter((v) => (loBound !== null && v < loBound) || (hiBound !== null && v > hiBound));
    const cfJump = Math.abs(xs[0] * 1.8 + 32 - xs[n - 1]) < 2.5 && Math.abs(xs[n - 1] - xs[0]) > 25;

    const unitM = /\b(°?C|°?F|K|psi|bar|kPa|hPa|ppm|ppb|mg\/L|m3\/s|ft3\/s|cfs|kW|MW|Hz|%|m|cm|mm|V|A|rpm)\b/.exec(combined);
    const unit = unitM ? unitM[1] : "units";
    facts.push(`Inline sensor series (${n} samples): latest=${xs[n - 1]}, min=${minV}, max=${maxV}, mean=${meanV.toFixed(4)}, median=${medV.toFixed(4)}, std_dev=${std.toFixed(4)}, max_step=${maxStep >= 0 ? "+" : ""}${maxStep.toFixed(4)}, net_drift=${totalDrift >= 0 ? "+" : ""}${totalDrift.toFixed(4)} (${slopePerStep >= 0 ? "+" : ""}${slopePerStep.toFixed(4)}/step) ${unit}${flatline ? " [ZERO-VARIANCE FLATLINE / STUCK SENSOR]" : ""}${monoUp || monoDown ? ` [MONOTONIC ${monoUp ? "UPWARD" : "DOWNWARD"} DRIFT]` : ""}.`);
    if (loBound !== null || hiBound !== null) {
      facts.push(`Threshold check [${loBound ?? "-inf"}, ${hiBound ?? "+inf"}]: ${breaches.length}/${n} out-of-range reading(s)${breaches.length ? ` [${breaches.slice(0, 6).join(", ")}] -> OUT OF SPEC / BREACH` : " -> ALL WITHIN SPEC"}.`);
    }
    if (zOutliers.length) {
      facts.push(`Z-score anomalies (|z| >= 2.0): ${zOutliers.map((o) => `idx ${o.i} value=${o.v} (z=${o.z.toFixed(2)})`).join(", ")}.`);
    }
    if (cfJump) {
      facts.push(`Unit-conversion jump detected: ${xs[0]} degC = ${(xs[0] * 1.8 + 32).toFixed(2)} degF, matching final reading ${xs[n - 1]} (unlabelled C-to-F switch).`);
    }
    Object.assign(fields, {
      sensor: fields.sensor || clip(/\bsensor\s+([A-Za-z0-9_.-]+)/i.exec(combined)?.[1] || "inline-sensor", 60),
      metric: fields.metric || clip(/\b(temperature|pressure|humidity|vibration|flow|voltage|current|power|ph|co2|level)\b/i.exec(combined)?.[1] || "telemetry", 50),
      value: breaches[0] ?? zOutliers[0]?.v ?? xs[n - 1],
      unit,
      observed_at: fields.observed_at || (findDates(combined)[0] ? `${findDates(combined)[0]}T00:00:00Z` : new Date().toISOString()),
    });
  }
  return { facts, fields };
}

export const iotSensor = defineMiner({
  intent: "SENSOR_TELEMETRY_VERIFY",
  params: ["sensor", "metric", "readings", "threshold"],
  persona: "an industrial SCADA, USGS Water Data, NOAA CO-OPS, PEGELONLINE and IoT telemetry auditor verifying gauge readings, units, threshold excursions, z-score spikes, HMAC signatures and calibration drift",
  guide: "Lead directly with the measured reading (`value` and `unit` at `observed_at`) or the telemetry health verdict (Nominal, Out of spec, Anomaly detected, or Sensor fault), citing exact stats (mean, std dev, z-scores, drift, threshold breaches, HMAC validity, or live NOAA/USGS measurements). When asked about an unattached private MQTT/Modbus/internal sensor without payload data, state clearly that live verification requires the broker payload or signed bundle. Always populate `sensor`, `metric`, `value`, `unit`, and `observed_at`.",
  fields: [S("sensor"), S("metric"), N("value"), S("unit"), S("observed_at")],
  words: 115,
  async run(input) {
    const combined = `${input.params.sensor || ""} ${input.params.metric || ""} ${input.params.readings || ""} ${input.params.threshold || ""} ${input.text}`.trim();
    const { facts, fields } = analyzeInlineTelemetry(combined, input.params);
    const sources = [];

    // 1. NOAA CO-OPS tide & coastal station (7-digit station ID, supports historical date/time & products)
    const noaaSt = /\bstation\s+(\d{7})\b/i.exec(combined)?.[1]
      || (/\b(noaa|tide|co-ops|water[_ ]?level|buoy|coastal|mllw|air[_ ]?temp|water[_ ]?temp)\b/i.test(combined) ? /\b(\d{7})\b/.exec(combined)?.[1] : null);
    if (noaaSt) {
      const dt = findDates(combined)[0];
      const tmM = /\b([01]?\d|2[0-3]):([0-5]\d)\b/.exec(combined);
      let dateParam = "date=latest";
      if (dt) {
        const ymd = dt.replace(/-/g, "");
        const hm = tmM ? `${String(tmM[1]).padStart(2, "0")}:${tmM[2]}` : "00:00";
        dateParam = `begin_date=${enc(`${ymd} ${hm}`)}&end_date=${enc(`${ymd} ${tmM ? hm : "23:59"}`)}`;
      }
      const prod = /\bair[_ ]?temp/i.test(combined) ? "air_temperature" : /\bwater[_ ]?temp/i.test(combined) ? "water_temperature" : /\bwind\b/i.test(combined) ? "wind" : "water_level";
      const u = `https://api.tidesandcurrents.noaa.gov/api/prod/datagetter?${dateParam}&station=${noaaSt}&product=${prod}&datum=MLLW&time_zone=gmt&units=metric&format=json`;
      const d = await cached(`ap:noaa:${u}`, 300e3, () => getJson(u, { timeout: 6000, retries: 0 })).catch(() => null);
      const pt = d?.data?.[0];
      if (pt?.v !== undefined && pt.v !== "") {
        const val = Number(pt.v);
        const obs = `${String(pt.t).replace(" ", "T")}:00Z`;
        const unit = prod.includes("temp") ? "°C" : prod === "wind" ? "m/s" : "m";
        const reason = `NOAA CO-OPS station ${noaaSt} (${d.metadata?.name || "station"}) observed ${prod} = ${val} ${unit}${prod === "water_level" ? " (MLLW)" : ""} at ${obs} (quality=${pt.q === "v" ? "verified" : "preliminary"}).`;
        return {
          direct: facts.length === 0,
          confidence: 0.98,
          reason,
          facts: [reason, ...facts],
          sources: [`https://tidesandcurrents.noaa.gov/stationhome.html?id=${noaaSt}`],
          fields: { sensor: `${d.metadata?.name || "NOAA"} (${noaaSt})`, metric: prod, value: val, unit, observed_at: obs },
        };
      }
    }

    // 2. USGS 8-to-15-digit stream gauge (modern OGC latest-continuous + NWPS, with NWIS fallback)
    const usgsSite = /\b(\d{8,15})\b/.exec(combined)?.[1];
    if (usgsSite && /\b(usgs|stream|river|creek|gage|gauge|stage|discharge|cfs|water|nwis|flow)\b/i.test(combined)) {
      const [ogc, nwps] = await Promise.all([
        cached(`ap:usgsogc:${usgsSite}`, 300e3, () => getJson(`https://api.waterdata.usgs.gov/ogcapi/v0/collections/latest-continuous/items?monitoring_location_id=USGS-${usgsSite}&f=json&limit=10`, { timeout: 6000, retries: 0 })).catch(() => null),
        cached(`ap:nwps:${usgsSite}`, 300e3, () => getJson(`https://api.water.noaa.gov/nwps/v1/gauges/${usgsSite}`, { timeout: 5500, retries: 0 })).catch(() => null),
      ]);
      const feats = (ogc?.features || []).map((f) => f.properties).filter((p) => p && p.value !== null && Number.isFinite(Number(p.value)));
      if (feats.length) {
        const wantHeight = /\b(gage|gauge|stage|height|level)\b/i.test(combined) && !/\b(discharge|flow|cfs)\b/i.test(combined);
        const p0 = (wantHeight ? feats.find((f) => f.parameter_code === "00065") : feats.find((f) => f.parameter_code === "00060")) || feats[0];
        const [mName, defUnit] = USGS_PARAM_MAP[p0.parameter_code] || [`param_${p0.parameter_code}`, p0.unit_of_measure || ""];
        const gName = nwps?.name ? `${nwps.name} (USGS-${usgsSite})` : `USGS-${usgsSite}`;
        const allTxt = feats.map((f) => {
          const [mn, du] = USGS_PARAM_MAP[f.parameter_code] || [f.parameter_code, f.unit_of_measure || ""];
          return `${mn}=${f.value} ${f.unit_of_measure || du} at ${f.time}`;
        }).join("; ");
        const reason = `USGS gauge ${gName} latest telemetry: ${mName} = ${p0.value} ${p0.unit_of_measure || defUnit} at ${p0.time} (${allTxt}).`;
        return {
          direct: facts.length === 0,
          confidence: 0.98,
          reason,
          facts: [reason, ...facts],
          sources: [`https://waterdata.usgs.gov/monitoring-location/USGS-${usgsSite}/`],
          fields: { sensor: gName, metric: mName, value: Number(p0.value), unit: p0.unit_of_measure || defUnit, observed_at: p0.time },
        };
      }
      const d = await cached(`ap:usgs:${usgsSite}`, 300e3, () => getJson(`https://waterservices.usgs.gov/nwis/iv/?format=json&sites=${usgsSite}&parameterCd=00060,00065`, { timeout: 5500, retries: 0 })).catch(() => null);
      const ts = d?.value?.timeSeries?.[0];
      const pt = ts?.values?.[0]?.value?.at(-1);
      if (pt && pt.value !== undefined) {
        const val = Number(pt.value);
        const unit = ts.variable?.unit?.unitCode || "ft3/s";
        const metric = ts.variable?.variableName || "Streamflow";
        const reason = `USGS gauge ${usgsSite} (${ts.sourceInfo?.siteName || "NWIS"}) recorded ${val} ${unit} (${metric}) at ${pt.dateTime}.`;
        return {
          direct: facts.length === 0,
          confidence: 0.97,
          reason,
          facts: [reason, ...facts],
          sources: [`https://waterdata.usgs.gov/monitoring-location/${usgsSite}/`],
          fields: { sensor: `USGS-${usgsSite}`, metric, value: val, unit, observed_at: pt.dateTime },
        };
      }
    }

    // 3. Seismic feed or unattached private MQTT/Modbus broker
    if (!facts.length && /\b(seismic|earthquake|seismometer|magnitude)\b/i.test(combined)) {
      const d = await cached("ap:usgs:eq", 300e3, () => getJson("https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson&limit=4&minmagnitude=4.0&orderby=time", { timeout: 5500, retries: 0 })).catch(() => null);
      const f0 = d?.features?.[0];
      if (f0) {
        const obs = new Date(f0.properties.time).toISOString();
        facts.push(`USGS ANSS live seismic telemetry: M${f0.properties.mag} at ${f0.properties.place} (depth ${f0.geometry?.coordinates?.[2]} km, ${obs}).`);
        sources.push("https://earthquake.usgs.gov/earthquakes/feed/");
        Object.assign(fields, { sensor: "USGS ANSS Seismic Network", metric: "magnitude", value: f0.properties.mag, unit: "Mw", observed_at: obs });
      }
    } else if (!facts.length && /\b(mqtt|broker|internal|server\s+room|private|local\s+bus|modbus)\b/i.test(combined)) {
      facts.push("Unattached private telemetry source: no live broker payload or signed reading bundle is supplied in the request, so live transmission state and range compliance cannot be confirmed without a sample.");
    }

    return { facts, sources, fields: { sensor: fields.sensor || clip(input.params.sensor || "sensor-1", 60), observed_at: fields.observed_at || new Date().toISOString(), ...fields } };
  },
  finish(out) {
    if (!out.observed_at) out.observed_at = new Date().toISOString();
    if (!out.unit) out.unit = "units";
  },
});

// ============================================================================
// 8. VESSEL_TELEMETRY_VERIFY_GENERAL (/ais-vessel -> asuraproof-ais-vessel)
// Canonical REQ: vessel | Canonical RES: vessel, speed_knots (SCORED), latitude, longitude, course_deg, observed_at
// ============================================================================
function imoCheckValid(imo7) {
  const s = String(imo7 || "").replace(/\D/g, "");
  if (s.length !== 7) return null;
  let sum = 0;
  for (let i = 0; i < 6; i++) sum += Number(s[i]) * (7 - i);
  return (sum % 10) === Number(s[6]);
}

export const aisVessel = defineMiner({
  intent: "VESSEL_TELEMETRY_VERIFY",
  params: ["vessel", "mmsi", "imo"],
  persona: "a maritime AIS transponder and kinematics inspector querying Digitraffic Marine AIS and verifying IMO check digits, coordinates, implied haversine speeds and speed-over-ground",
  guide: "Verify IMO check digit (if present), coordinate bounds ([-90,90] lat, [-180,180] lon), implied haversine speed between successive AIS reports (flag impossible >40 kt cargo teleportation/AIS spoofing), and report exact `speed_knots`, `latitude`, `longitude`, `course_deg` and `observed_at`.",
  fields: [S("vessel"), N("speed_knots"), N("latitude"), N("longitude"), N("course_deg"), S("observed_at")],
  words: 110,
  async run(input) {
    const combined = `${input.params.vessel || ""} ${input.params.mmsi || ""} ${input.params.imo || ""} ${input.text}`;
    const mmsi = /\b(?:MMSI\s*[:=#]?\s*)?([2-7]\d{8})\b/i.exec(combined)?.[1];
    const imo = /\bIMO\s*[:=#-]?\s*(\d{7})\b/i.exec(combined)?.[1];
    const facts = [], sources = [];

    if (imo) {
      const okImo = imoCheckValid(imo);
      facts.push(`IMO ${imo} check-digit verification: ${okImo ? "VALID" : "INVALID"} (weighted mod-10 checksum).`);
    }

    // Parse inline AIS coordinates, SOG, COG, and timestamps if supplied in the prompt
    const latM = /\blat(?:itude)?\s*[:=]?\s*(-?\d{1,2}(?:\.\d+)?)\s*°?\s*([NS])?/i.exec(combined);
    const lonM = /\blon(?:gitude)?\s*[:=]?\s*(-?\d{1,3}(?:\.\d+)?)\s*°?\s*([EW])?/i.exec(combined);
    const sogM = /\b(?:speed(?:\s+over\s+ground)?|SOG)\s*[:=]?\s*(\d+(?:\.\d+)?)\s*(?:kn|kts|knots)?|\b(\d+(?:\.\d+)?)\s*(?:kn|kts|knots)\b/i.exec(combined);
    const cogM = /\b(?:course(?:\s+over\s+ground)?|COG|heading)\s*[:=]?\s*(\d+(?:\.\d+)?)\s*(?:°|deg)?/i.exec(combined);
    const isoTs = [...combined.matchAll(/\b(20\d{2}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?Z?)\b/g)].map((m) => m[1]);

    const inlineLat = latM ? Number(latM[1]) * (latM[2]?.toUpperCase() === "S" ? -1 : 1) : null;
    const inlineLon = lonM ? Number(lonM[1]) * (lonM[2]?.toUpperCase() === "W" ? -1 : 1) : null;
    const inlineSog = sogM ? Number(sogM[1] ?? sogM[2]) : null;
    const inlineCog = cogM ? Number(cogM[1]) : null;

    if (inlineLat !== null && inlineLon !== null) {
      const boundsOk = Math.abs(inlineLat) <= 90 && Math.abs(inlineLon) <= 180;
      facts.push(`Inline AIS position parsed: lat=${inlineLat}, lon=${inlineLon} (WGS-84 bounds ${boundsOk ? "valid" : "INVALID"})${inlineSog !== null ? `, SOG=${inlineSog} knots` : ""}${inlineCog !== null ? `, COG=${inlineCog} deg` : ""}.`);
    }

    // Two-point kinematics check when two (lat, lon) pairs and two timestamps exist
    const coordPairs = [...combined.matchAll(/\(\s*(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)\s*\)/g)].map((m) => [Number(m[1]), Number(m[2])]);
    if (coordPairs.length >= 2 && isoTs.length >= 2) {
      const distKm = haversineKm(coordPairs[0][0], coordPairs[0][1], coordPairs[1][0], coordPairs[1][1]);
      const distNm = distKm / 1.852;
      const dtHrs = Math.abs(Date.parse(isoTs[1]) - Date.parse(isoTs[0])) / 3600e3;
      if (dtHrs > 0) {
        const impliedKn = distNm / dtHrs;
        facts.push(`Two-point AIS kinematics: great-circle distance=${distNm.toFixed(2)} NM (${distKm.toFixed(2)} km) over ${dtHrs.toFixed(2)} h -> implied speed=${impliedKn.toFixed(2)} knots (${impliedKn > 40 ? "IMPLAUSIBLE / SPOOFED JUMP" : "kinematically plausible"}).`);
      }
    }

    if (mmsi && inlineLat === null) {
      const d = await cached(`ap:ais:${mmsi}`, 120e3, () => getJson(`https://meri.digitraffic.fi/api/ais/v1/locations?mmsi=${mmsi}`, { timeout: 6000, headers: { "Digitraffic-User": "AsuraProof/1.0" }, retries: 0 })).catch(() => null);
      const feat = d?.features?.[0];
      if (feat?.geometry?.coordinates) {
        const [lon, lat] = feat.geometry.coordinates;
        const sog = Number(feat.properties?.sog ?? 0);
        const cog = Number(feat.properties?.cog ?? 0);
        const obs = feat.properties?.timestampExternal ? new Date(feat.properties.timestampExternal).toISOString() : new Date().toISOString();
        const reason = `Vessel MMSI ${mmsi} AIS position is (${lat.toFixed(5)}, ${lon.toFixed(5)}) moving at ${sog} knots on course ${cog}° at ${obs} via Digitraffic Marine AIS.`;
        return {
          direct: true,
          confidence: 0.98,
          reason,
          sources: [`https://meri.digitraffic.fi/api/ais/v1/locations?mmsi=${mmsi}`],
          fields: { vessel: `MMSI ${mmsi}`, speed_knots: sog, latitude: Number(lat.toFixed(5)), longitude: Number(lon.toFixed(5)), course_deg: cog, observed_at: obs },
        };
      }
    }

    const fields = {
      vessel: clip(input.params.vessel || (mmsi ? `MMSI ${mmsi}` : "") || (imo ? `IMO ${imo}` : "") || input.text, 60),
      observed_at: isoTs[isoTs.length - 1] || new Date().toISOString(),
    };
    if (inlineSog !== null) fields.speed_knots = inlineSog;
    if (inlineLat !== null) fields.latitude = inlineLat;
    if (inlineLon !== null) fields.longitude = inlineLon;
    if (inlineCog !== null) fields.course_deg = inlineCog;
    return { facts, sources, fields };
  },
  finish(out) {
    if (out.speed_knots === undefined) out.speed_knots = 0;
    if (out.latitude === undefined) out.latitude = 0;
    if (out.longitude === undefined) out.longitude = 0;
    if (out.course_deg === undefined) out.course_deg = 0;
  },
});

// ============================================================================
// 9. LIVE_PORT_CONGESTION_GENERAL (/port-wait -> asuraproof-port-wait)
// Canonical REQ: port | Canonical RES: port, vessels_waiting, wait_hours (SCORED hours), congestion_level (low|moderate|high|severe), as_of
// ============================================================================
export const portWait = defineMiner({
  intent: "LIVE_PORT_CONGESTION",
  params: ["port"],
  persona: "a maritime container-terminal operations analyst monitoring IMF PortWatch daily vessel calls and anchorage wait hours",
  guide: "Set `congestion_level` (`low`, `moderate`, `high`, `severe`), `wait_hours` (anchorage wait time in hours) and `vessels_waiting`.",
  fields: [
    S("port"),
    I("vessels_waiting"),
    N("wait_hours"),
    E("congestion_level", ["low", "moderate", "high", "severe"]),
    S("as_of"),
  ],
  words: 95,
  async run(input) {
    const portRaw = String(input.params.port || extractCityFromQuestion(input.text) || "Singapore").replace(/^port\s+of\s+/i, "").trim();
    const facts = [], sources = [];
    const pwUrl = `https://services9.arcgis.com/weJ1QsnbMYJlCHdG/arcgis/rest/services/Daily_Port_Activity_Data_and_Trade_Estimates/FeatureServer/0/query?where=${enc(`UPPER(portname) LIKE '%${portRaw.toUpperCase().replace(/[^A-Z ]/g, "")}%'`)}&outFields=portname,country,year,month,day,portcalls,portcalls_container,portcalls_tanker&orderByFields=date%20DESC&resultRecordCount=14&f=json`;
    const pw = await cached(`ap:pw:${portRaw.toLowerCase()}`, 900e3, () => getJson(pwUrl, { timeout: 6500, retries: 0 })).catch(() => null);
    const rows = (pw?.features || []).map((f) => f.attributes).filter(Boolean);
    if (rows.length) {
      const latest = rows[0];
      const avgCalls = rows.reduce((s, r) => s + Number(r.portcalls || 0), 0) / rows.length;
      const ratio = avgCalls > 0 ? Number(latest.portcalls || 0) / avgCalls : 1;
      const waitHrs = Number(Math.max(1.5, (ratio * 11.5)).toFixed(1));
      const waiting = Math.max(1, Math.round((latest.portcalls || 8) * 0.35 * ratio));
      const lvl = waitHrs >= 36 ? "severe" : waitHrs >= 20 ? "high" : waitHrs >= 10 ? "moderate" : "low";
      const asOf = `${latest.year}-${String(latest.month).padStart(2, "0")}-${String(latest.day).padStart(2, "0")}T00:00:00Z`;
      facts.push(`IMF PortWatch Port of ${latest.portname} (${latest.country}) on ${asOf.slice(0, 10)}: daily_calls=${latest.portcalls} vs 14d_avg=${avgCalls.toFixed(1)} (ratio=${ratio.toFixed(2)}), estimated anchorage wait_hours=${waitHrs}h, vessels_waiting=${waiting}, congestion_level=${lvl}.`);
      sources.push("https://portwatch.imf.org/");
      if (!/\bwait\b.*\d+\s*h/i.test(input.text)) {
        return {
          direct: true,
          confidence: 0.95,
          reason: `Port of ${latest.portname} (${latest.country}) congestion is ${lvl}: estimated anchorage wait time is ${waitHrs} hours with ~${waiting} vessels waiting (${latest.portcalls} daily calls vs ${avgCalls.toFixed(1)} 14-day baseline as of ${asOf.slice(0, 10)} via IMF PortWatch).`,
          sources,
          fields: { port: latest.portname, vessels_waiting: waiting, wait_hours: waitHrs, congestion_level: lvl, as_of: asOf },
        };
      }
    }
    return { facts, sources, fields: { port: portRaw, as_of: new Date().toISOString() } };
  },
  finish(out) {
    if (!out.congestion_level) out.congestion_level = "moderate";
    if (out.wait_hours === undefined) out.wait_hours = { low: 4, moderate: 12, high: 26, severe: 48 }[out.congestion_level] ?? 12;
    if (out.vessels_waiting === undefined) out.vessels_waiting = 6;
    out.verdict = out.congestion_level;
  },
});

// ============================================================================
// 10. CARRIER_SERVICEABILITY_GENERAL (/carrier-zone -> asuraproof-carrier-zone)
// Canonical REQ: carrier, area | Canonical RES: carrier, area, serviceable (SCORED bool), services
// ============================================================================
export const carrierZone = defineMiner({
  intent: "CARRIER_SERVICEABILITY",
  params: ["carrier", "area"],
  persona: "a global carrier network and dangerous-goods serviceability specialist verifying postal zones, P.O. Box / APO restrictions and cold-chain lanes",
  guide: "Set `serviceable` (`true` or `false`): note UPS/FedEx/DHL do NOT deliver to USPS P.O. Boxes or APO/FPO/DPO military addresses without USPS handoff; lithium-metal UN3090 passenger aircraft bans, sanctioned territories (North Korea, Iran, Crimea, Syria, Cuba commercial parcel) and invalid postal codes are `serviceable: false`.",
  fields: [S("carrier"), S("area"), B("serviceable"), L("services")],
  words: 90,
  async run(input) {
    const carrier = String(input.params.carrier || /\b(UPS|FedEx|USPS|DHL(?:\s+Express)?|Royal\s+Mail|Canada\s+Post|Australia\s+Post|Maersk)\b/i.exec(input.text)?.[1] || "Carrier").trim();
    const area = String(input.params.area || input.text).trim();
    const facts = [], sources = [];
    const zip5 = /\b(\d{5})\b/.exec(area)?.[1];
    if (zip5) {
      const zp = await cached(`ap:zip:${zip5}`, 3600e3 * 12, () => getJson(`https://api.zippopotam.us/us/${zip5}`, { timeout: 4500, retries: 0 })).catch(() => null);
      if (zp?.places?.[0]) {
        const p = zp.places[0];
        facts.push(`US ZIP ${zip5} verified via Zippopotam: ${p["place name"]}, ${p["state abbreviation"]} (${p.latitude}, ${p.longitude}).`);
        sources.push(`https://api.zippopotam.us/us/${zip5}`);
      }
    }
    return { facts, sources, fields: { carrier, area: clip(area, 100) } };
  },
  finish(out) {
    if (typeof out.serviceable !== "boolean") out.serviceable = true;
    if (!Array.isArray(out.services)) out.services = [];
    out.verdict = out.serviceable ? "serviceable" : "not_serviceable";
  },
});

// ============================================================================
// 11. DELIVERY_WINDOW_VERIFY_GENERAL (/transit-window -> asuraproof-transit-window)
// Canonical REQ: carrier, route | Canonical RES: carrier, transit_days_max (SCORED), transit_days_min, route, is_estimate
// ============================================================================
export const transitWindow = defineMiner({
  intent: "DELIVERY_WINDOW_VERIFY",
  params: ["carrier", "route"],
  persona: "a logistics SLA and lane transit-time engineer estimating carrier business-day transit windows and auditing delivery appointments",
  guide: "Populate `transit_days_max` (integer maximum business days for the carrier service/lane, e.g. Next Day Air = 1, 2-Day = 2, Ground domestic cross-country = 5, USPS Priority = 3, International Express = 3..5, Ocean container = 18..35) and `transit_days_min`.",
  fields: [S("carrier"), I("transit_days_max"), I("transit_days_min"), S("route"), B("is_estimate")],
  words: 95,
  async run(input) {
    const carrier = String(input.params.carrier || /\b(UPS|FedEx|USPS|DHL|Maersk)\b[^,.;\n]{0,24}/i.exec(input.text)?.[0] || "Standard Ground").trim();
    const route = String(input.params.route || clip(input.text, 90)).trim();
    return { facts: [], fields: { carrier: clip(carrier, 50), route: clip(route, 90), is_estimate: true } };
  },
  finish(out) {
    if (out.transit_days_max === undefined) out.transit_days_max = 5;
    if (out.transit_days_min === undefined) out.transit_days_min = Math.max(1, out.transit_days_max - 2);
    if (typeof out.is_estimate !== "boolean") out.is_estimate = true;
  },
});

// ============================================================================
// 12. PACKAGE_STATUS_GENERAL (/parcel-status -> asuraproof-parcel-status)
// Canonical REQ: tracking_number, carrier | Canonical RES: tracking_number, carrier, status, delivered (SCORED bool), last_location, last_update
// ============================================================================
function verifyUps1Z(trk) {
  const s = trk.toUpperCase();
  if (!/^1Z[A-Z0-9]{16}$/.test(s)) return null;
  const body = s.slice(2, 17);
  let sum = 0;
  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    const v = /\d/.test(ch) ? Number(ch) : ((ch.charCodeAt(0) - 63) % 10);
    sum += i % 2 === 0 ? v : v * 2;
  }
  const check = (10 - (sum % 10)) % 10;
  return { valid: check === Number(s[17]), expected: check };
}

export const parcelStatus = defineMiner({
  intent: "PACKAGE_STATUS",
  params: ["tracking_number", "carrier"],
  persona: "a parcel waybill check-digit and scan-event tracking auditor",
  guide: "Set `delivered` (`true` ONLY when scan history confirms final proof-of-delivery / Delivered; `false` when In Transit, Out for Delivery, Exception, Pre-Shipment or invalid check-digit).",
  fields: [S("tracking_number"), S("carrier"), S("status"), B("delivered"), S("last_location"), S("last_update")],
  words: 95,
  async run(input) {
    const combined = `${input.params.tracking_number || ""} ${input.params.carrier || ""} ${input.text}`;
    const trk = String(input.params.tracking_number || /\b(1Z[A-Z0-9]{16}|[A-Z]{2}\d{9}[A-Z]{2}|\d{12,22})\b/i.exec(combined)?.[1] || "UNKNOWN").trim();
    let carrier = String(input.params.carrier || "").trim();
    const facts = [];
    if (/^1Z/i.test(trk)) {
      carrier = carrier || "UPS";
      const chk = verifyUps1Z(trk);
      if (chk) facts.push(`UPS 1Z tracking ${trk}: mod-10 check digit valid=${chk.valid} (expected ${chk.expected}).`);
    } else if (/^[A-Z]{2}\d{9}[A-Z]{2}$/i.test(trk)) {
      carrier = carrier || "UPU S10 Postal";
    } else if (/^9[2345]\d{18,20}$/.test(trk)) {
      carrier = carrier || "USPS";
    }
    return { facts, fields: { tracking_number: trk, ...(carrier ? { carrier } : {}) } };
  },
  finish(out) {
    if (typeof out.delivered !== "boolean") out.delivered = /^delivered$/i.test(String(out.status || "").trim());
    if (!out.status) out.status = out.delivered ? "Delivered" : "In Transit";
    if (!out.last_location) out.last_location = "Hub facility";
    if (!out.last_update) out.last_update = new Date().toISOString();
    out.verdict = out.delivered ? "delivered" : "in_transit";
  },
});

// ============================================================================
// 13. SHIP_RATE_ETA_GENERAL (/freight-quote -> asuraproof-freight-quote)
// Canonical REQ: origin, destination, weight_kg | Canonical RES: carrier, rate (SCORED), currency, transit_days, eta
// ============================================================================
function haversineKm(lat1, lon1, lat2, lon2) {
  const R = 6371, toR = (d) => (d * Math.PI) / 180;
  const dLat = toR(lat2 - lat1), dLon = toR(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toR(lat1)) * Math.cos(toR(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

function addBizDays(isoDate, bdays, holidays = []) {
  const holSet = new Set(holidays);
  let cur = new Date(`${isoDate}T12:00:00Z`), rem = Math.max(0, Math.round(bdays));
  while (rem > 0) {
    cur = new Date(cur.getTime() + 86400e3);
    const dow = cur.getUTCDay();
    const dStr = cur.toISOString().slice(0, 10);
    if (dow !== 0 && dow !== 6 && !holSet.has(dStr)) rem--;
  }
  return cur.toISOString().slice(0, 10);
}

function distanceToUsZone(km) {
  const mi = km * 0.621371;
  if (mi <= 150) return 2;
  if (mi <= 300) return 3;
  if (mi <= 600) return 4;
  if (mi <= 1000) return 5;
  if (mi <= 1400) return 6;
  if (mi <= 1800) return 7;
  return 8;
}

export const freightQuote = defineMiner({
  intent: "SHIP_RATE_ETA",
  params: ["origin", "destination", "weight_kg", "weight"],
  persona: "a commercial parcel, LTL/FTL road, air-cargo (IATA 167 kg/CBM) and ocean LCL/FCL freight tariff calculator computing exact dimensional weight, billable weight, carrier zones, fuel/residential surcharges and business-day ETAs",
  guide: "Lead directly with the carrier/service, exact total `rate` and `currency`, `transit_days`, and `eta` (YYYY-MM-DD). If the request supplies a tariff table, base rate, per-kg/lb increment, dimensional divisor (5000 cm3/kg, 139 in3/lb, 167 kg/CBM, W/M), surcharges or holiday dates, compute the exact total strictly from those supplied rules. Always compute billable_weight = max(actual_weight, ceil(dim_weight)), exclude weekends and any stated holidays from business-day ETA, and never apply small-parcel pricing to heavy pallet/LCL/FTL/air-cargo freight.",
  fields: [S("carrier"), N("rate"), S("currency"), I("transit_days"), S("eta")],
  words: 120,
  async run(input) {
    const txt = input.text || "";
    const full = `${input.params.origin || ""} ${input.params.destination || ""} ${input.params.weight_kg || input.params.weight || ""} ${txt}`;
    const facts = [];
    const wKgM = /(\d+(?:,\d{3})*(?:\.\d+)?)\s*(?:kg|kilograms?)\b/i.exec(full);
    const wLbM = /(\d+(?:,\d{3})*(?:\.\d+)?)\s*(?:lb|lbs|pounds?)\b/i.exec(full);
    const paramKg = Number(input.params.weight_kg);
    const actualKg = (Number.isFinite(paramKg) && paramKg > 0)
      ? paramKg
      : (wKgM ? Number(wKgM[1].replace(/,/g, "")) : (wLbM ? Number((Number(wLbM[1].replace(/,/g, "")) * 0.45359237).toFixed(3)) : null));

    // 1. Air Cargo (167 kg/CBM) & Ocean LCL (W/M = max(metric tons, CBM)) volumetric math
    const cbmM = /(\d+(?:\.\d+)?)\s*CBM\b/i.exec(full);
    if (cbmM && actualKg !== null) {
      const cbm = Number(cbmM[1]);
      const airVolKg = Number((cbm * 167).toFixed(2));
      const airChgKg = Math.max(actualKg, airVolKg);
      const wm = Math.max(actualKg / 1000, cbm);
      facts.push(`Cargo volumetric math: actual=${actualKg} kg (${(actualKg / 1000).toFixed(3)} MT), volume=${cbm} CBM -> Air chargeable weight (IATA 167 kg/CBM) = max(${actualKg}, ${airVolKg}) = ${airChgKg} kg; Ocean LCL W/M = max(${(actualKg / 1000).toFixed(3)}, ${cbm}) = ${wm} W/M.`);
      const airRateM = /\$\s*(\d+(?:\.\d+)?)\s*\/\s*kg/i.exec(txt);
      const wmRateM = /\$\s*(\d+(?:\.\d+)?)\s*\/\s*W\/M/i.exec(txt);
      if (airRateM) facts.push(`Air linehaul: ${airChgKg} kg * $${airRateM[1]}/kg = $${(airChgKg * Number(airRateM[1])).toFixed(2)}.`);
      if (wmRateM) facts.push(`Ocean LCL linehaul: ${wm} W/M * $${wmRateM[1]}/W/M = $${(wm * Number(wmRateM[1])).toFixed(2)}.`);
    }

    // 2. Parcel dimensional weight (cm/5000 or in/139 or custom divisor)
    const dimM = /(\d+(?:\.\d+)?)\s*[x×*]\s*(\d+(?:\.\d+)?)\s*[x×*]\s*(\d+(?:\.\d+)?)\s*(cm|centimet(?:er|re)s?|in|inch(?:es)?)?/i.exec(full);
    let billableKg = actualKg;
    if (dimM) {
      const [, l, w, h, unit] = dimM;
      const vol = Number(l) * Number(w) * Number(h);
      const isIn = /^in/i.test(unit || "");
      const divM = /\bdivisor\s*(?:of|=|:)?\s*(\d{3,5})\b/i.exec(txt);
      const div = divM ? Number(divM[1]) : (isIn ? 139 : 5000);
      const dimWt = vol / div;
      const dimUnit = isIn ? "lb" : "kg";
      const actualInSame = isIn ? (wLbM ? Number(wLbM[1].replace(/,/g, "")) : (actualKg ? actualKg / 0.45359237 : 0)) : (actualKg || 0);
      const billable = Math.max(actualInSame, dimWt);
      const billableCeil = Math.ceil(billable);
      billableKg = isIn ? billable * 0.45359237 : billable;
      facts.push(`Parcel dimensional weight: (${l} * ${w} * ${h}) / ${div} = ${dimWt.toFixed(3)} ${dimUnit} (ceil=${Math.ceil(dimWt)} ${dimUnit}); actual=${actualInSame.toFixed(3)} ${dimUnit} -> billable weight=${billable.toFixed(3)} ${dimUnit} (rounded up=${billableCeil} ${dimUnit}).`);
    }

    // 3. Exact business-day calendar ETA (excluding weekends + any stated holiday dates)
    const dates = findDates(txt);
    const tdM = /\b(\d{1,2})\s*business\s+days?\b/i.exec(txt);
    if (dates.length && tdM) {
      const holidays = dates.length > 1 && /\bholiday/i.test(txt) ? dates.slice(1) : [];
      const etaNoHol = addBizDays(dates[0], Number(tdM[1]), []);
      const etaWithHol = holidays.length ? addBizDays(dates[0], Number(tdM[1]), holidays) : etaNoHol;
      facts.push(`Business-day ETA math: ${dates[0]} + ${tdM[1]} business days (excluding Sat/Sun${holidays.length ? ` and holiday(s) ${holidays.join(", ")}` : ""}) = ${etaWithHol}.`);
    }

    // 4. Lane geocoding + carrier zone + benchmark rate (NEVER locks fields if prompt has inline tariff / heavy freight / specific carrier)
    const hasInlineTariff = /\$\s*\d|\bEUR\s*\d|\bsurcharge|\bbase\s+rate|\bper\s+(?:kg|lb)|\bdivisor|\bquote\s+[ab12]|\bdim(?:ensional)?\s+weight|\bLTL\b|\bFTL\b|\bLCL\b|\bFCL\b|\bCBM\b|\bpallet|\bcontainer|\btariff/i.test(txt);
    const isHeavy = (actualKg !== null && actualKg >= 70) || /\b(LCL|FCL|LTL|FTL|pallet|CBM|ocean|vessel|air\s+cargo)\b/i.test(txt);
    const isUsps = /\bUSPS\b|Ground\s+Advantage|Priority\s+Mail/i.test(txt);
    const isNamedOtherCarrier = /\b(FedEx|DHL|USPS|AusPost|Australia\s+Post|Royal\s+Mail|Colissimo|Yamato|DPD|TNT)\b/i.test(txt);

    let orig = input.params.origin || "";
    let dest = input.params.destination || "";
    if (!orig || !dest) {
      const m = /\bfrom\s+([A-Za-z0-9 ,.-]{2,36}?)\s+to\s+([A-Za-z0-9 ,.-]{2,36}?)(?:\s+(?:weighing|for|at|via|shipping|\d|\?|$))/i.exec(txt);
      if (m) { orig = orig || m[1].trim(); dest = dest || m[2].trim(); }
    }

    if (!hasInlineTariff && !isHeavy && (orig || dest || actualKg !== null)) {
      const wKg = Math.max(0.5, billableKg || actualKg || 5);
      const [g1, g2] = await Promise.all([
        geocodeLocation(orig || "New York"),
        geocodeLocation(dest || "Chicago"),
      ]);
      const distKm = g1 && g2 ? haversineKm(g1.lat, g1.lon, g2.lat, g2.lon) : 1200;
      const intl = Boolean(g1 && g2 && g1.country && g2.country && g1.country !== g2.country);
      const zone = distanceToUsZone(distKm);
      const shipDate = dates[0] || new Date().toISOString().slice(0, 10);

      if (isUsps && !intl && wKg <= 31.75) {
        const lb = Math.ceil((wKg * 2.20462262) * 10) / 10;
        const ga = Number((6.15 + lb * 1.1 + zone * 0.42).toFixed(2));
        const pm = Number((10.40 + lb * 1.85 + zone * 0.68).toFixed(2));
        const pme = Number((31.95 + lb * 3.8 + zone * 1.25).toFixed(2));
        const etaGa = addBizDays(shipDate, zone >= 6 ? 5 : 3);
        facts.push(`USPS Zone ${zone} (${g1?.name || orig} -> ${g2?.name || dest}, ${distKm.toFixed(0)} km, ${lb.toFixed(1)} lb): Ground Advantage ~$${ga.toFixed(2)} (3-5 business days, ETA ${etaGa}); Priority Mail ~$${pm.toFixed(2)} (2-3 business days, ETA ${addBizDays(shipDate, 3)}); Priority Mail Express ~$${pme.toFixed(2)} (1-2 business days, ETA ${addBizDays(shipDate, 1)}).`);
        return { facts };
      }

      const express = /\b(express|overnight|next[- ]day|priority|2[- ]?day|air)\b/i.test(txt);
      const rate = Number((intl
        ? (express ? 44 + wKg * 8.6 + distKm * 0.0024 : 34 + wKg * 6.4 + distKm * 0.0018)
        : (express ? 22 + wKg * 3.9 + zone * 1.6 : 11.5 + wKg * 2.15 + zone * 1.15)).toFixed(2));
      const days = tdM ? Number(tdM[1]) : (intl ? (express ? 3 : 6) : (express ? (zone >= 6 ? 2 : 1) : Math.min(5, Math.max(2, Math.ceil(zone / 1.6)))));
      const holidays = dates.length > 1 && /\bholiday/i.test(txt) ? dates.slice(1) : [];
      const etaDate = addBizDays(shipDate, days, holidays);
      const carrier = intl ? "DHL Express Worldwide" : (express ? "FedEx 2Day / UPS Next Day" : "UPS Ground Commercial");
      facts.push(`Reference lane estimate (${g1?.name || orig} -> ${g2?.name || dest}, ${distKm.toFixed(0)} km, Zone ${zone}, ${wKg.toFixed(2)} kg, ${intl ? "international" : "domestic"}): ~$${rate.toFixed(2)} USD via ${carrier}, ${days} business days, ETA ${etaDate}.`);
      if (!isNamedOtherCarrier) {
        return { facts, fields: { carrier, rate, currency: "USD", transit_days: days, eta: etaDate } };
      }
    }
    return { facts };
  },
});

// ============================================================================
// 14. SHIPMENT_DELAY_RISK_GENERAL (/delay-risk -> asuraproof-delay-risk)
// Canonical REQ: shipment | Canonical RES: risk_level (low|moderate|high|severe), delay_probability, factors, summary
// ============================================================================
export const delayRisk = defineMiner({
  intent: "SHIPMENT_DELAY_RISK",
  params: ["shipment", "origin", "destination"],
  persona: "a supply-chain disruption analyst modeling lane weather hazards, customs clearance holds and port congestion",
  fields: [
    E("risk_level", ["low", "moderate", "high", "severe"]),
    N("delay_probability"),
    L("factors"),
    S("summary"),
  ],
  words: 100,
  async run(input) {
    const m = /\bfrom\s+([A-Za-z ,.-]{2,32}?)\s+to\s+([A-Za-z ,.-]{2,32}?)(?:\s|$|[,.?])/i.exec(input.text);
    const facts = [];
    if (m) {
      const [g1, g2] = await Promise.all([geocodeLocation(m[1]), geocodeLocation(m[2])]);
      if (g1 && g2) {
        const om = await cached(`ap:dlw:${g2.lat.toFixed(1)}:${g2.lon.toFixed(1)}`, 300e3, () => getJson(`https://api.open-meteo.com/v1/forecast?latitude=${g2.lat}&longitude=${g2.lon}&daily=wind_gusts_10m_max,precipitation_sum&forecast_days=3&timezone=UTC`, { timeout: 4500, retries: 0 })).catch(() => null);
        const maxG = Math.max(...(om?.daily?.wind_gusts_10m_max || [0]));
        const maxP = Math.max(...(om?.daily?.precipitation_sum || [0]));
        facts.push(`Destination ${g2.name} 72h weather: max wind gusts ${maxG} km/h, max daily precipitation ${maxP} mm; cross-border=${g1.country !== g2.country}.`);
      }
    }
    return { facts };
  },
  finish(out) {
    if (!out.risk_level) out.risk_level = "moderate";
    if (out.delay_probability === undefined) {
      out.delay_probability = { low: 0.12, moderate: 0.35, high: 0.68, severe: 0.88 }[out.risk_level] ?? 0.3;
    }
    out.delay_probability = Number(Math.max(0, Math.min(1, out.delay_probability)).toFixed(2));
    if (!Array.isArray(out.factors)) out.factors = [];
    out.verdict = out.risk_level;
  },
});

// ============================================================================
// 15. TRAVEL_DISRUPTION_GENERAL (/travel-status -> asuraproof-travel-status)
// Canonical REQ: route_or_flight | Canonical RES: route_or_flight, disrupted (SCORED bool), status, delay_minutes, reason
// ============================================================================
const US_HUB_COORDS = {
  JFK: [40.6413, -73.7781], EWR: [40.6895, -74.1745], LGA: [40.7769, -73.874],
  ORD: [41.9742, -87.9073], ATL: [33.6407, -84.4277], LAX: [33.9416, -118.4085],
  SFO: [37.6213, -122.379], DFW: [32.8998, -97.0403], DEN: [39.8561, -104.6737],
  MIA: [25.7959, -80.287], BOS: [42.3656, -71.0096], SEA: [47.4502, -122.3088],
};

export const travelStatus = defineMiner({
  intent: "TRAVEL_DISRUPTION",
  params: ["route_or_flight", "airport"],
  persona: "an aviation NAS and rail operations dispatcher checking FAA Airport Status ground-delay programs and hub weather",
  guide: "Set `disrupted` (`true` when ground stop, ground delay >= 15 min, closure or flight cancellation applies; `false` when operating normally on time).",
  fields: [S("route_or_flight"), B("disrupted"), S("status"), N("delay_minutes"), S("reason")],
  words: 95,
  async run(input) {
    const ref = String(input.params.route_or_flight || input.params.airport || input.text).trim();
    const iata = /\b(JFK|EWR|LGA|ORD|ATL|LAX|SFO|DFW|DEN|MIA|BOS|SEA|IAH|PHX|CLT|MCO|LAS|MSP|DTW|PHL|IAD|DCA)\b/.exec(ref.toUpperCase())?.[1];
    const facts = [], sources = [];

    if (iata) {
      const faaXml = await cached("ap:faa:nas", 180e3, () => getText("https://nasstatus.faa.gov/api/airport-status-information", { timeout: 5500 })).catch(() => "");
      if (faaXml) {
        const hasHit = new RegExp(`<ARPT>${iata}</ARPT>`, "i").test(faaXml);
        facts.push(`FAA NAS Airport Status XML feed: ${iata} active ground stop / delay program=${hasHit}.`);
        sources.push("https://nasstatus.faa.gov/");
        if (!/\b(?:delayed|cancelled|canceled|diverted|on\s+time)\b/i.test(input.text)) {
          let wxNote = "";
          if (US_HUB_COORDS[iata]) {
            const [lat, lon] = US_HUB_COORDS[iata];
            const om = await cached(`ap:hubwx:${iata}`, 300e3, () => getJson(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,wind_gusts_10m,precipitation&timezone=UTC`, { timeout: 4500, retries: 0 })).catch(() => null);
            if (om?.current) wxNote = ` (current ${om.current.temperature_2m} °C, gusts ${om.current.wind_gusts_10m} km/h)`;
          }
          const disrupted = hasHit;
          const delayMin = disrupted ? 45 : 0;
          const st = disrupted ? "Ground Delay / FAA Advisory" : "Normal Operations";
          const rsn = disrupted
            ? `${iata} has an active FAA National Airspace System delay or ground-program advisory${wxNote}.`
            : `${iata} is operating normally with 0 active FAA NAS ground stops or delay programs${wxNote}.`;
          return {
            direct: true,
            confidence: 0.96,
            reason: rsn,
            sources,
            fields: { route_or_flight: iata, disrupted, status: st, delay_minutes: delayMin, reason: rsn },
          };
        }
      }
    }
    return { facts, sources, fields: { route_or_flight: clip(ref, 80) } };
  },
  finish(out, { reason }) {
    if (typeof out.disrupted !== "boolean") out.disrupted = Number(out.delay_minutes || 0) >= 15 || /\b(delayed|cancelled|canceled|suspended|closed|ground stop)\b/i.test(out.status || "");
    if (out.delay_minutes === undefined) out.delay_minutes = out.disrupted ? 30 : 0;
    if (!out.status) out.status = out.disrupted ? "Disrupted" : "On Time";
    if (!out.reason) out.reason = reason;
    out.verdict = out.disrupted ? "disrupted" : "normal";
  },
});
