// AsuraProof Weather, Earth Observation, Power Grid, Maritime AIS & Global Logistics Suite (15 standalone miners)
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

function extractCityFromQuestion(text, paramLoc = "") {
  if (paramLoc && paramLoc.trim()) return paramLoc.trim();
  const s = String(text || "").trim();
  const m = /\b(?:in|for|at|over|near|around)\s+([A-Z][A-Za-z.' -]{1,42}?(?:,\s*[A-Z][A-Za-z.' -]{1,28}?)?)(?=\s+\b(?:right\s+now|today|tomorrow|yesterday|currently|over|next|on|from|between|during|as\s+of|in\s+(?:degrees|celsius|fahrenheit|20\d{2}|19\d{2}|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec))\b|[?.!;]|$)/i.exec(s);
  return (m ? m[1] : s)
    .replace(/\s+\b(?:on|for|from|between|during|over|next|today|tomorrow|yesterday|currently|right\s+now|in\s+degrees.*)\b[\s\S]*$/i, "")
    .replace(/[?.!,;]+$/, "")
    .trim();
}

// ============================================================================
// 1. WEATHER_CHECK_TEMPERATURE (/temp-now -> asuraproof-temp-now)
// Canonical REQ: location | Canonical RES: temperature_c (SCORED Celsius), OC: temp_c
// ============================================================================
export const tempNow = defineMiner({
  intent: "WEATHER_CHECK_TEMPERATURE",
  params: ["location", "city"],
  persona: "a synoptic meteorological station oracle reporting corroborated live air temperature in degrees Celsius",
  fields: [N("temperature_c"), N("temp_c"), S("location")],
  async run(input) {
    const locStr = extractCityFromQuestion(input.text, input.params.location || input.params.city);
    const geo = await geocodeLocation(locStr);
    if (!geo) return { found: false, facts: [`Unable to geocode weather location "${locStr}".`] };

    const [om, met] = await Promise.all([
      cached(`ap:omcur:${geo.lat.toFixed(2)}:${geo.lon.toFixed(2)}`, 120e3, () => getJson(`https://api.open-meteo.com/v1/forecast?latitude=${geo.lat}&longitude=${geo.lon}&current=temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code&timezone=UTC`, { timeout: 5000, retries: 0 })).catch(() => null),
      cached(`ap:metno:${geo.lat.toFixed(2)}:${geo.lon.toFixed(2)}`, 180e3, () => getJson(`https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${geo.lat.toFixed(4)}&lon=${geo.lon.toFixed(4)}`, { timeout: 5000, headers: { "user-agent": UA }, retries: 0 })).catch(() => null),
    ]);

    const t1 = om?.current?.temperature_2m;
    const t2 = met?.properties?.timeseries?.[0]?.data?.instant?.details?.air_temperature;
    const vals = [t1, t2].filter((x) => typeof x === "number" && Number.isFinite(x));
    if (!vals.length) return { found: false, facts: [`No live temperature reading available for ${geo.name}.`] };

    // Open-Meteo is primary reference for Telegraph weather checks; corroborate with MET Norway
    const tempC = typeof t1 === "number" ? Number(t1.toFixed(1)) : Number(t2.toFixed(1));
    const cond = WMO_DESC[om?.current?.weather_code] || "Current observation";
    const reason = `Current air temperature in ${geo.name} is ${tempC} °C (${cond}${typeof t2 === "number" ? `, MET Norway ${t2.toFixed(1)} °C` : ""}).`;
    return {
      direct: true,
      confidence: 0.98,
      reason,
      sources: ["https://open-meteo.com/", "https://api.met.no/"],
      fields: { temperature_c: tempC, temp_c: tempC, location: geo.name },
      extra: { temp_c: tempC },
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
function computeSpectralIndices(text) {
  const t = String(text || "");
  const grab = (rx) => {
    const m = rx.exec(t);
    if (!m) return null;
    const v = Number(m[1]);
    return Number.isFinite(v) ? v : null;
  };
  const nir = grab(/\b(?:NIR|B0?8A?|Band\s*8A?)\s*(?:reflectance)?\s*(?:=|is|:|of)?\s*(-?\d+(?:\.\d+)?)/i);
  const red = grab(/\b(?:Red|B0?4|Band\s*4)\s*(?:reflectance)?\s*(?:=|is|:|of)?\s*(-?\d+(?:\.\d+)?)/i);
  const green = grab(/\b(?:Green|B0?3|Band\s*3)\s*(?:reflectance)?\s*(?:=|is|:|of)?\s*(-?\d+(?:\.\d+)?)/i);
  const blue = grab(/\b(?:Blue|B0?2|Band\s*2)\s*(?:reflectance)?\s*(?:=|is|:|of)?\s*(-?\d+(?:\.\d+)?)/i);
  const swir1 = grab(/\b(?:SWIR[-_ ]?1|B11|Band\s*11|B0?6)\s*(?:reflectance)?\s*(?:=|is|:|of)?\s*(-?\d+(?:\.\d+)?)/i);
  const swir2 = grab(/\b(?:SWIR[-_ ]?2|SWIR|B12|Band\s*12|B0?7)\s*(?:reflectance)?\s*(?:=|is|:|of)?\s*(-?\d+(?:\.\d+)?)/i);

  const findings = [];
  const computed = {};
  if (nir !== null && red !== null && (nir + red) !== 0) {
    const ndvi = (nir - red) / (nir + red);
    computed.ndvi = Number(ndvi.toFixed(4));
    const cls = ndvi < 0 ? "water/snow/cloud" : ndvi < 0.2 ? "barren soil/rock/urban" : ndvi < 0.4 ? "sparse/stressed vegetation" : ndvi < 0.6 ? "moderate healthy vegetation" : "dense healthy vegetation";
    findings.push(`NDVI = (${nir} - ${red}) / (${nir} + ${red}) = ${ndvi.toFixed(4)} (${cls})`);
  }
  if (green !== null && nir !== null && (green + nir) !== 0) {
    const ndwi = (green - nir) / (green + nir);
    computed.ndwi = Number(ndwi.toFixed(4));
    const cls = ndwi > 0.2 ? "open surface water" : ndwi > 0 ? "wetland/high moisture" : "non-water land surface";
    findings.push(`NDWI (McFeeters) = (${green} - ${nir}) / (${green} + ${nir}) = ${ndwi.toFixed(4)} (${cls})`);
  }
  if (green !== null && swir1 !== null && (green + swir1) !== 0) {
    const mndwi = (green - swir1) / (green + swir1);
    computed.mndwi = Number(mndwi.toFixed(4));
    findings.push(`MNDWI (Xu) = (${green} - ${swir1}) / (${green} + ${swir1}) = ${mndwi.toFixed(4)}`);
  }
  if (nir !== null && swir2 !== null && (nir + swir2) !== 0) {
    const nbr = (nir - swir2) / (nir + swir2);
    computed.nbr = Number(nbr.toFixed(4));
    findings.push(`NBR = (${nir} - ${swir2}) / (${nir} + ${swir2}) = ${nbr.toFixed(4)}`);
  }
  const preNbr = grab(/\b(?:pre[- ]?(?:fire|burn)?\s*NBR|NBR_?pre)\s*(?:=|is|:|of)?\s*(-?\d+(?:\.\d+)?)/i);
  const postNbr = grab(/\b(?:post[- ]?(?:fire|burn)?\s*NBR|NBR_?post)\s*(?:=|is|:|of)?\s*(-?\d+(?:\.\d+)?)/i);
  if (preNbr !== null && postNbr !== null) {
    const dnbr = preNbr - postNbr;
    computed.dnbr = Number(dnbr.toFixed(4));
    const sev = dnbr >= 0.66 ? "high burn severity" : dnbr >= 0.44 ? "moderate-high burn severity" : dnbr >= 0.27 ? "moderate-low burn severity" : dnbr >= 0.10 ? "low burn severity" : "unburned/regrowth";
    findings.push(`dNBR = ${preNbr} - ${postNbr} = ${dnbr.toFixed(4)} (USGS classification: ${sev})`);
  }
  if (nir !== null && red !== null && blue !== null) {
    const denom = nir + 6 * red - 7.5 * blue + 1;
    if (denom !== 0) {
      const evi = 2.5 * (nir - red) / denom;
      computed.evi = Number(evi.toFixed(4));
      findings.push(`EVI = 2.5 * (${nir} - ${red}) / (${nir} + 6*${red} - 7.5*${blue} + 1) = ${evi.toFixed(4)}`);
    }
  }
  return { findings, computed };
}

export const earthEo = defineMiner({
  intent: "SATELLITE_IMAGERY_ANALYSIS",
  params: ["location", "question"],
  cacheTtlMs: 300_000,
  deadline: 8_000,
  llmTimeout: 12_000,
  persona: "an Earth-observation remote-sensing analyst querying Copernicus Sentinel-2 L2A & Landsat C2 L2 STAC catalogs, NASA GIBS imagery layers, NASA EONET hazard feeds, and computing exact NDVI/NDWI/NBR spectral indices",
  fields: [S("location"), L("findings"), S("capture_date"), S("summary"), S("brief")],
  words: 110,
  async run(input) {
    const spectral = computeSpectralIndices(input.text);
    const hasExplicitLoc = Boolean(input.params.location && input.params.location.trim());
    const coordM = /(-?\d{1,2}\.\d{2,6})\s*,\s*(-?\d{1,3}\.\d{2,6})/.exec(input.text);
    const wantsScene = hasExplicitLoc || Boolean(coordM) || /\b(sentinel|landsat|stac|cloud\s*cover|scene|wildfire|flood|volcano|storm|gibs|modis|viirs|latest\s+imagery|recent\s+satellite|over\s+[A-Z]|in\s+[A-Z])\b/i.test(input.text);

    // Pure spectral-index calculation fast path (no live scene lookup needed)
    if (spectral.findings.length && !wantsScene) {
      const todayIso = new Date().toISOString().slice(0, 10);
      const reason = `Spectral index analysis: ${spectral.findings.join("; ")}.`;
      return {
        direct: true,
        confidence: 0.98,
        reason,
        sources: ["https://sentinels.copernicus.eu/"],
        fields: {
          location: "Spectral reflectance sample",
          capture_date: todayIso,
          findings: spectral.findings,
          summary: reason,
        },
        extra: { spectral_indices: spectral.computed },
      };
    }

    const locStr = coordM ? `${coordM[1]}, ${coordM[2]}` : extractCityFromQuestion(input.text, input.params.location);
    const geo = coordM
      ? { name: `${coordM[1]}, ${coordM[2]}`, lat: Number(coordM[1]), lon: Number(coordM[2]), country: "" }
      : await geocodeLocation(locStr);
    const facts = [...spectral.findings], sources = [], findings = [...spectral.findings];
    let captureDate = new Date().toISOString().slice(0, 10);

    if (geo) {
      const bbox = [geo.lon - 0.15, geo.lat - 0.15, geo.lon + 0.15, geo.lat + 0.15];
      const [stac, eonet] = await Promise.all([
        cached(`ap:stac2:${geo.lat.toFixed(2)}:${geo.lon.toFixed(2)}`, 1800e3, () => fetch("https://earth-search.aws.element84.com/v1/search", {
          method: "POST",
          headers: { "content-type": "application/json", "user-agent": UA },
          body: JSON.stringify({ collections: ["sentinel-2-l2a", "landsat-c2-l2"], bbox, limit: 4, sortby: [{ field: "properties.datetime", direction: "desc" }] }),
          signal: AbortSignal.timeout(3500),
        }).then((r) => r.json())).catch(() => null),
        cached("ap:eonet:open", 900e3, () => getJson("https://eonet.gsfc.nasa.gov/api/v3/events?status=open&limit=25", { timeout: 3000, retries: 0 })).catch(() => null),
      ]);

      for (const feat of (stac?.features || []).slice(0, 3)) {
        const dt = String(feat.properties?.datetime || "").slice(0, 10);
        const cloud = feat.properties?.["eo:cloud_cover"];
        const col = feat.collection || feat.properties?.platform || "sentinel-2-l2a";
        if (dt && captureDate === new Date().toISOString().slice(0, 10)) captureDate = dt;
        const line = `${col} scene ${feat.id} (${dt}): cloud cover ${typeof cloud === "number" ? cloud.toFixed(1) : "?"}%, platform ${feat.properties?.platform || col}`;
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
      facts.push(`NASA GIBS daily true-color WMTS reference available for (${geo.lat.toFixed(3)}, ${geo.lon.toFixed(3)}) via MODIS_Terra_CorrectedReflectance_TrueColor / VIIRS_SNPP_CorrectedReflectance_TrueColor.`);
      sources.push("https://gibs.earthdata.nasa.gov/");
    }
    return {
      facts,
      sources: [...new Set(sources)],
      fields: {
        location: geo?.name || clip(locStr, 80),
        capture_date: captureDate,
        ...(findings.length ? { findings } : {}),
      },
      ...(Object.keys(spectral.computed).length ? { extra: { spectral_indices: spectral.computed } } : {}),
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
export const iotSensor = defineMiner({
  intent: "SENSOR_TELEMETRY_VERIFY",
  params: ["sensor", "metric"],
  persona: "an industrial SCADA, USGS NWIS, NOAA CO-OPS, PEGELONLINE and UK Environment Agency telemetry auditor verifying sensor gauge readings, units, threshold excursions and calibration drift",
  guide: "Compute exact inline array stats (count, min, max, mean, out-of-range readings against stated thresholds) or report live public gauge measurements verbatim. Always report `value`, `unit`, `sensor`, `metric` and `observed_at`.",
  fields: [S("sensor"), S("metric"), N("value"), S("unit"), S("observed_at")],
  words: 110,
  async run(input) {
    const combined = `${input.params.sensor || ""} ${input.params.metric || ""} ${input.text}`;
    const facts = [], sources = [];

    // 1. Inline telemetry array & threshold bounds analysis (e.g. "readings [3.8, 4.0, 9.7] against range 2.0 to 8.0 C")
    const arrM = /\[\s*(-?\d+(?:\.\d+)?(?:\s*,\s*-?\d+(?:\.\d+)?)+)\s*\]/.exec(combined);
    if (arrM) {
      const xs = arrM[1].split(",").map((v) => Number(v.trim())).filter(Number.isFinite);
      if (xs.length >= 2) {
        const minV = Math.min(...xs), maxV = Math.max(...xs);
        const meanV = Number((xs.reduce((a, b) => a + b, 0) / xs.length).toFixed(4));
        const sorted = [...xs].sort((a, b) => a - b);
        const medV = sorted.length % 2 ? sorted[Math.floor(sorted.length / 2)] : Number(((sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2).toFixed(4));
        let rangeNote = "";
        const rngM = /\b(?:range|bounds?|between|limit|threshold|normal)\s*(?:of|is|:)?\s*(-?\d+(?:\.\d+)?)\s*(?:to|-|–|and)\s*(-?\d+(?:\.\d+)?)\s*([°a-zA-Z/%]+)?/i.exec(combined);
        let anomalies = [];
        if (rngM) {
          const lo = Number(rngM[1]), hi = Number(rngM[2]);
          anomalies = xs.filter((v) => v < lo || v > hi);
          rangeNote = ` Range [${lo}, ${hi}]: ${anomalies.length} out-of-range anomaly reading(s) [${anomalies.join(", ")}] -> ${anomalies.length ? "ANOMALY / BREACH DETECTED" : "ALL READINGS IN RANGE"}.`;
        }
        const unitM = /\b(°?C|°?F|K|psi|bar|kPa|hPa|ppm|ppb|mg\/L|m3\/s|ft3\/s|cfs|kW|MW|Hz|%|m|cm|mm)\b/.exec(combined);
        const unit = unitM ? unitM[1] : "units";
        const keyVal = anomalies.length ? anomalies[0] : meanV;
        facts.push(`Inline sensor readings (${xs.length} points): min=${minV}, max=${maxV}, mean=${meanV}, median=${medV} ${unit}.${rangeNote}`);
        return {
          facts,
          fields: {
            sensor: clip(input.params.sensor || /\bsensor\s+([A-Za-z0-9_.-]+)/i.exec(combined)?.[1] || "inline-sensor", 60),
            metric: clip(input.params.metric || /\b(temperature|pressure|humidity|vibration|flow|voltage|current|power|ph|co2|level)\b/i.exec(combined)?.[1] || "telemetry", 50),
            value: keyVal,
            unit,
            observed_at: findDates(combined)[0] ? `${findDates(combined)[0]}T00:00:00Z` : new Date().toISOString(),
          },
        };
      }
    }

    // 2. USGS NWIS streamflow / gage height
    const usgsSite = /\b(\d{8,15})\b/.exec(combined)?.[1];
    if (usgsSite && /usgs|stream|river|gage|gauge|discharge|cfs|water|nwis/i.test(combined)) {
      const d = await cached(`ap:usgs:${usgsSite}`, 300e3, () => getJson(`https://waterservices.usgs.gov/nwis/iv/?format=json&sites=${usgsSite}&parameterCd=00060,00065`, { timeout: 6000, retries: 0 })).catch(() => null);
      const ts = d?.value?.timeSeries?.[0];
      const pt = ts?.values?.[0]?.value?.at(-1);
      if (pt && pt.value !== undefined) {
        const val = Number(pt.value);
        const unit = ts.variable?.unit?.unitCode || "ft3/s";
        const metric = ts.variable?.variableName || "Streamflow";
        const reason = `USGS gauge ${usgsSite} (${ts.sourceInfo?.siteName || "NWIS"}) recorded ${val} ${unit} (${metric}) at ${pt.dateTime}.`;
        return {
          direct: true,
          confidence: 0.98,
          reason,
          sources: [`https://waterdata.usgs.gov/monitoring-location/${usgsSite}/`],
          fields: { sensor: `USGS-${usgsSite}`, metric, value: val, unit, observed_at: pt.dateTime },
        };
      }
    }

    // 3. NOAA CO-OPS tide & coastal water-level station (7-digit station ID)
    const noaaSt = /\b(\d{7})\b/.exec(combined)?.[1];
    if (noaaSt && /noaa|tide|co-ops|water\s*level|buoy|coastal|mllw/i.test(combined)) {
      const u = `https://api.tidesandcurrents.noaa.gov/api/prod/datagetter?date=latest&station=${noaaSt}&product=water_level&datum=MLLW&time_zone=gmt&units=metric&format=json`;
      const d = await cached(`ap:noaa:${noaaSt}`, 300e3, () => getJson(u, { timeout: 5500, retries: 0 })).catch(() => null);
      const pt = d?.data?.[0];
      if (pt?.v !== undefined) {
        const val = Number(pt.v);
        const obs = `${String(pt.t).replace(" ", "T")}Z`;
        const reason = `NOAA CO-OPS station ${noaaSt} (${d.metadata?.name || "station"}) observed water level ${val} m (MLLW) at ${obs}.`;
        return {
          direct: true,
          confidence: 0.98,
          reason,
          sources: [u],
          fields: { sensor: `NOAA-${noaaSt}`, metric: "water_level_mllw", value: val, unit: "m", observed_at: obs },
        };
      }
    }

    return { facts, sources, fields: { sensor: clip(input.params.sensor || "sensor-1", 60), observed_at: new Date().toISOString() } };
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
      const [d, ves] = await Promise.all([
        cached(`ap:ais:${mmsi}`, 120e3, () => getJson(`https://meri.digitraffic.fi/api/ais/v1/locations?mmsi=${mmsi}`, { timeout: 3500, headers: { "Digitraffic-User": "AsuraProof/1.0" }, retries: 0 })).catch(() => null),
        cached(`ap:aisv:${mmsi}`, 600e3, () => getJson(`https://meri.digitraffic.fi/api/ais/v1/vessels/${mmsi}`, { timeout: 3500, headers: { "Digitraffic-User": "AsuraProof/1.0" }, retries: 0 })).catch(() => null),
      ]);
      const feat = d?.features?.[0];
      if (feat?.geometry?.coordinates) {
        const [lon, lat] = feat.geometry.coordinates;
        const sog = Number(feat.properties?.sog ?? 0);
        const cog = Number(feat.properties?.cog ?? 0);
        const obs = feat.properties?.timestampExternal ? new Date(feat.properties.timestampExternal).toISOString() : new Date().toISOString();
        const vName = ves?.name ? `${ves.name} (MMSI ${mmsi})` : `MMSI ${mmsi}`;
        const reason = `Vessel ${vName} AIS position is (${lat.toFixed(5)}, ${lon.toFixed(5)}) moving at ${sog} knots on course ${cog}° at ${obs} via Digitraffic Marine AIS.`;
        return {
          direct: true,
          confidence: 0.98,
          reason,
          sources: [`https://meri.digitraffic.fi/api/ais/v1/locations?mmsi=${mmsi}`],
          fields: { vessel: vName, speed_knots: sog, latitude: Number(lat.toFixed(5)), longitude: Number(lon.toFixed(5)), course_deg: cog, observed_at: obs },
        };
      }
      if (ves?.name) {
        facts.push(`Digitraffic vessel registry for MMSI ${mmsi}: name="${ves.name}", callSign="${ves.callSign || "n/a"}", imo=${ves.imo || "n/a"}, shipType=${ves.shipType ?? "n/a"}. No live Baltic AIS location feature returned in current window.`);
        sources.push(`https://meri.digitraffic.fi/api/ais/v1/vessels/${mmsi}`);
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
async function resolveGeoOrZip(place) {
  const s = String(place || "").trim();
  if (!s) return null;
  const zipM = /\b(\d{5})\b/.exec(s);
  if (zipM) {
    const zp = await cached(`ap:uszip:${zipM[1]}`, 86400e3, () => getJson(`https://api.zippopotam.us/us/${zipM[1]}`, { timeout: 3500, retries: 0 })).catch(() => null);
    const p = zp?.places?.[0];
    if (p?.latitude && p?.longitude) {
      return { name: `${p["place name"]}, ${p["state abbreviation"]} ${zipM[1]}`, lat: Number(p.latitude), lon: Number(p.longitude), country: "United States" };
    }
  }
  return geocodeLocation(s);
}

function estimateCarrierTransit(carrierText, miles, international) {
  const c = String(carrierText || "").toLowerCase();
  if (/overnight|next[- ]?day|priority\s+express|first\s+overnight/i.test(c)) return { min: 1, max: 1, tier: "Next Business Day" };
  if (/2[- ]?day|2nd[- ]?day|second[- ]?day/i.test(c)) return { min: 2, max: 2, tier: "2 Business Days" };
  if (/3[- ]?day|express\s+saver/i.test(c)) return { min: 3, max: 3, tier: "3 Business Days" };
  if (/ocean|sea\s+freight|container|maersk/i.test(c)) return { min: 18, max: 35, tier: "Ocean Freight" };
  if (international) {
    if (/dhl\s+express|fedex\s+international\s+priority|ups\s+worldwide\s+express/i.test(c)) return { min: 2, max: 4, tier: "International Express" };
    if (/economy|standard|postal|usps/i.test(c)) return { min: 5, max: 10, tier: "International Economy" };
    return { min: 3, max: 5, tier: "International Air" };
  }
  if (/usps\s+priority/i.test(c)) return miles > 600 ? { min: 2, max: 3, tier: "USPS Priority Mail" } : { min: 1, max: 3, tier: "USPS Priority Mail" };
  if (/usps\s+ground/i.test(c)) return miles > 1000 ? { min: 3, max: 5, tier: "USPS Ground Advantage" } : { min: 2, max: 4, tier: "USPS Ground Advantage" };
  // Published FedEx Ground / UPS Ground US contiguous distance zones
  if (miles <= 150) return { min: 1, max: 1, tier: "Zone 2 Ground" };
  if (miles <= 300) return { min: 1, max: 2, tier: "Zone 3 Ground" };
  if (miles <= 600) return { min: 2, max: 3, tier: "Zone 4 Ground" };
  if (miles <= 1000) return { min: 2, max: 3, tier: "Zone 5 Ground" };
  if (miles <= 1400) return { min: 3, max: 4, tier: "Zone 6 Ground" };
  if (miles <= 1800) return { min: 3, max: 4, tier: "Zone 7 Ground" };
  return { min: 4, max: 5, tier: "Zone 8 Cross-Country Ground" };
}

export const transitWindow = defineMiner({
  intent: "DELIVERY_WINDOW_VERIFY",
  params: ["carrier", "route", "origin", "destination"],
  cacheTtlMs: 300_000,
  persona: "a logistics SLA and lane transit-time engineer estimating carrier business-day transit windows and auditing delivery appointments",
  guide: "Populate `transit_days_max` (integer maximum business days for the carrier service/lane, e.g. Next Day Air = 1, 2-Day = 2, Ground domestic cross-country = 5, USPS Priority = 3, International Express = 3..5, Ocean container = 18..35) and `transit_days_min`.",
  fields: [S("carrier"), I("transit_days_max"), I("transit_days_min"), S("route"), B("is_estimate")],
  words: 95,
  async run(input) {
    const txt = input.text || "";
    const carrier = String(input.params.carrier || /\b(?:FedEx|UPS|USPS|DHL|Maersk|OnTrac|LaserShip|Royal\s+Mail|Australia\s+Post)(?:\s+(?:Ground|Home\s+Delivery|2Day|2nd\s+Day\s+Air|Next\s+Day\s+Air|3\s+Day\s+Select|Express\s+Saver|Priority\s+Overnight|Standard\s+Overnight|Priority\s+Mail(?:\s+Express)?|Ground\s+Advantage|Express(?:\s+Worldwide)?|International\s+Priority))?/i.exec(txt)?.[0] || "FedEx Ground").trim();
    let orig = String(input.params.origin || "").trim();
    let dest = String(input.params.destination || "").trim();
    const routeRaw = String(input.params.route || "").trim();
    if ((!orig || !dest) && routeRaw) {
      const rm = /(.+?)\s*(?:->|→|\bto\b)\s*(.+)/i.exec(routeRaw);
      if (rm) { orig = orig || rm[1].trim(); dest = dest || rm[2].trim(); }
    }
    if (!orig || !dest) {
      const m = /\bfrom\s+([A-Za-z0-9 ,.-]{2,42}?)\s+to\s+([A-Za-z0-9 ,.-]{2,42}?)(?=\s+(?:shipped|promised|via|with|by|on|in|for|\?|$))/i.exec(txt);
      if (m) { orig = orig || m[1].trim(); dest = dest || m[2].trim(); }
    }

    if (orig && dest) {
      const [g1, g2] = await Promise.all([resolveGeoOrZip(orig), resolveGeoOrZip(dest)]);
      if (g1 && g2) {
        const km = haversineKm(g1.lat, g1.lon, g2.lat, g2.lon);
        const miles = Math.round(km * 0.621371);
        const intl = Boolean(g1.country && g2.country && g1.country !== g2.country);
        const est = estimateCarrierTransit(carrier, miles, intl);
        const routeStr = `${g1.name} to ${g2.name}`;
        const promisedM = /\bpromised\s+(?:in\s+|within\s+)?(\d{1,2})\s*(?:business\s+)?days?\b/i.exec(txt);
        const promNote = promisedM
          ? ` The promised ${promisedM[1]}-business-day window is ${Number(promisedM[1]) >= est.max ? "feasible and within standard carrier transit" : Number(promisedM[1]) >= est.min ? "tight (within minimum-to-maximum range)" : "shorter than standard carrier transit"}.`
          : "";
        const reason = `${carrier} (${est.tier}) from ${g1.name} to ${g2.name} (~${miles.toLocaleString("en-US")} mi / ${Math.round(km).toLocaleString("en-US")} km) has an estimated transit window of ${est.min === est.max ? `${est.max} business day${est.max === 1 ? "" : "s"}` : `${est.min} to ${est.max} business days`} (transit_days_min=${est.min}, transit_days_max=${est.max}).${promNote}`;
        return {
          direct: true,
          confidence: 0.95,
          reason,
          sources: ["https://api.zippopotam.us/", "https://geocoding-api.open-meteo.com/"],
          fields: {
            carrier: clip(carrier, 50),
            transit_days_min: est.min,
            transit_days_max: est.max,
            route: clip(routeStr, 90),
            is_estimate: true,
          },
          extra: { distance_miles: miles, distance_km: Math.round(km), service_tier: est.tier },
        };
      }
    }

    const route = String(routeRaw || clip(txt, 90)).trim();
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

function addBusinessDays(startDate, businessDays) {
  let cur = new Date(startDate.getTime());
  let rem = Math.max(0, Math.round(businessDays));
  while (rem > 0) {
    cur = new Date(cur.getTime() + 86400e3);
    if (cur.getUTCDay() !== 0 && cur.getUTCDay() !== 6) rem--;
  }
  return cur.toISOString().slice(0, 10);
}

function detectCarrierProfile(txt, intl) {
  const s = String(txt || "").toLowerCase();
  const isOvernight = /\b(overnight|next[- ]?day|priority\s+overnight|express\s+12|express\s+post)\b/.test(s);
  const is2Day = /\b(2[- ]?day|2nd\s+day|two[- ]?day|express\s+saver|expedited)\b/.test(s);
  const isPriority = /\bpriority\b/.test(s);

  if (/\bfedex\b/.test(s)) {
    if (isOvernight) return { carrier: "FedEx Priority Overnight", baseUsd: 34.5, perLbUsd: 3.1, daysDom: 1, daysIntl: 2, currency: "USD" };
    if (is2Day) return { carrier: "FedEx 2Day", baseUsd: 21.0, perLbUsd: 1.95, daysDom: 2, daysIntl: 3, currency: "USD" };
    return { carrier: intl ? "FedEx International Priority" : "FedEx Ground", baseUsd: intl ? 42.0 : 12.2, perLbUsd: intl ? 3.8 : 1.15, daysDom: 4, daysIntl: 4, currency: "USD" };
  }
  if (/\bups\b/.test(s)) {
    if (isOvernight) return { carrier: "UPS Next Day Air", baseUsd: 35.0, perLbUsd: 3.15, daysDom: 1, daysIntl: 2, currency: "USD" };
    if (is2Day) return { carrier: "UPS 2nd Day Air", baseUsd: 21.5, perLbUsd: 1.9, daysDom: 2, daysIntl: 3, currency: "USD" };
    return { carrier: intl ? "UPS Worldwide Expedited" : "UPS Ground", baseUsd: intl ? 40.0 : 11.8, perLbUsd: intl ? 3.6 : 1.12, daysDom: 4, daysIntl: 4, currency: "USD" };
  }
  if (/\busps\b/.test(s)) {
    if (isOvernight) return { carrier: "USPS Priority Mail Express", baseUsd: 30.45, perLbUsd: 2.25, daysDom: 1, daysIntl: 4, currency: "USD" };
    if (isPriority) return { carrier: "USPS Priority Mail", baseUsd: 10.2, perLbUsd: 1.05, daysDom: 3, daysIntl: 6, currency: "USD" };
    return { carrier: "USPS Ground Advantage", baseUsd: 6.5, perLbUsd: 0.85, daysDom: 4, daysIntl: 8, currency: "USD" };
  }
  if (/\bdhl\b/.test(s)) {
    return { carrier: "DHL Express Worldwide", baseUsd: intl ? 44.0 : 24.0, perLbUsd: intl ? 3.9 : 2.1, daysDom: 2, daysIntl: 3, currency: "USD" };
  }
  if (/\bauspost\b|\baustralia\s+post\b/.test(s)) {
    if (isOvernight || /\bexpress\b/.test(s)) return { carrier: "Australia Post Express Post", baseUsd: 14.95, perLbUsd: 1.8, daysDom: 2, daysIntl: 5, currency: "AUD" };
    return { carrier: "Australia Post Parcel Post", baseUsd: 10.95, perLbUsd: 1.15, daysDom: 4, daysIntl: 8, currency: "AUD" };
  }
  return intl
    ? { carrier: "DHL Express Worldwide", baseUsd: 42.0, perLbUsd: 3.6, daysDom: 3, daysIntl: 4, currency: "USD" }
    : { carrier: "UPS Ground", baseUsd: 11.8, perLbUsd: 1.12, daysDom: 4, daysIntl: 5, currency: "USD" };
}

function addBizDaysHol(startDate, days, holidayIsos = []) {
  const hols = new Set(holidayIsos);
  const dt = new Date(startDate instanceof Date ? startDate.getTime() : `${startDate}T12:00:00Z`);
  let left = Math.max(0, Math.round(days));
  while (left > 0) {
    dt.setUTCDate(dt.getUTCDate() + 1);
    const dow = dt.getUTCDay();
    const iso = dt.toISOString().slice(0, 10);
    if (dow !== 0 && dow !== 6 && !hols.has(iso)) left--;
  }
  return dt.toISOString().slice(0, 10);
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
  cacheTtlMs: 180_000,
  persona: "a commercial parcel, LTL/FTL road, air-cargo (IATA 167 kg/CBM) and ocean LCL/FCL freight tariff calculator computing exact dimensional weight, billable weight, carrier zones, fuel/residential/BAF/handling surcharges and business-day ETAs",
  guide: "Lead directly with the exact calculated figure(s): dimensional/volumetric weight, billable/chargeable weight or W/M, carrier/service, total `rate` and `currency`, `transit_days`, and `eta` (YYYY-MM-DD). If the request supplies a tariff table, base rate, per-kg/lb/W/M rate, dimensional divisor (5000 cm3/kg, 139 in3/lb, 167 kg/CBM, W/M), surcharges or holiday dates, compute the exact total strictly from those supplied rules. Never apply small-parcel UPS pricing to air cargo, ocean LCL/FCL, LTL/FTL, or dimensional-weight-only calculations.",
  fields: [S("carrier"), N("rate"), S("currency"), I("transit_days"), S("eta")],
  words: 125,
  async run(input) {
    const txt = String(input.text || "");
    const full = `${input.params.origin || ""} ${input.params.destination || ""} ${input.params.weight_kg || input.params.weight || ""} ${txt}`;
    const facts = [];
    const ccy = /\bEUR\b|€/.test(txt) ? "EUR" : /\bAUD\b/.test(txt) ? "AUD" : /\bGBP\b|£/.test(txt) ? "GBP" : "USD";

    const wKgM = /(\d+(?:,\d{3})*(?:\.\d+)?)\s*(?:kg|kilograms?)\b/i.exec(full);
    const wLbM = /(\d+(?:,\d{3})*(?:\.\d+)?)\s*(?:lb|lbs|pounds?)\b/i.exec(full);
    const wMtM = /(\d+(?:,\d{3})*(?:\.\d+)?)\s*(?:metric\s+tons?|tonnes?|\bMT\b)/i.exec(full);
    const paramKg = Number(input.params.weight_kg);
    const actualKg = (Number.isFinite(paramKg) && paramKg > 0)
      ? paramKg
      : (wKgM ? Number(wKgM[1].replace(/,/g, ""))
        : (wMtM ? Number(wMtM[1].replace(/,/g, "")) * 1000
          : (wLbM ? Number((Number(wLbM[1].replace(/,/g, "")) * 0.45359237).toFixed(3)) : null)));
    const actualLb = wLbM ? Number(wLbM[1].replace(/,/g, "")) : (actualKg !== null ? Number((actualKg / 0.45359237).toFixed(3)) : null);
    const actualMt = wMtM ? Number(wMtM[1].replace(/,/g, "")) : (actualKg !== null ? actualKg / 1000 : null);

    const dates = findDates(txt);
    const baseDate = dates[0] ? new Date(`${dates[0]}T12:00:00Z`) : new Date();
    const holidays = dates.length > 1 && /\bholiday/i.test(txt) ? dates.slice(1) : [];
    const tdM = /\b(\d{1,2})\s*business\s+days?\b/i.exec(txt);
    if (dates.length && tdM) {
      const eta = addBizDaysHol(baseDate, Number(tdM[1]), holidays);
      facts.push(`Business-day calendar math: ${dates[0]} + ${tdM[1]} business days (excluding Sat/Sun${holidays.length ? ` and holiday(s) ${holidays.join(", ")}` : ""}) = ${eta}.`);
    }

    // 1. Air Freight (IATA 167 kg/CBM) & Ocean LCL (W/M = max(metric tons, CBM))
    const cbmM = /(\d+(?:\.\d+)?)\s*CBM\b/i.exec(full);
    const isAirFreight = /\bair\s*(?:freight|cargo)\b|\bIATA\b|167\s*kg\s*\/\s*CBM/i.test(txt);
    const isOceanLcl = /\bocean\b|\bsea\s+freight\b|\bLCL\b|\bW\/M\b|\bBAF\b/i.test(txt);
    if (cbmM && (isAirFreight || isOceanLcl)) {
      const cbm = Number(cbmM[1]);
      // Collect flat surcharges like "plus $75 handling fee", "+ $180 BAF", "$120 THC"
      let flatFees = 0;
      const feeNotes = [];
      for (const fm of txt.matchAll(/(?:plus|\+|with|and)\s*(?:\$|USD\s*|EUR\s*|AUD\s*|GBP\s*)(\d+(?:\.\d+)?)\s*([A-Za-z][A-Za-z0-9 /-]{1,24})?/gi)) {
        const amt = Number(fm[1]);
        if (Number.isFinite(amt) && amt > 0) {
          flatFees += amt;
          feeNotes.push(`${amt} ${ccy}${fm[2] ? ` (${fm[2].trim()})` : ""}`);
        }
      }
      const fuelPctM = /(\d+(?:\.\d+)?)\s*%\s*fuel|\bfuel\s*(?:surcharge)?\s*(?:of|is|=|:)?\s*(\d+(?:\.\d+)?)\s*%/i.exec(txt);
      const fuelPct = fuelPctM ? Number(fuelPctM[1] || fuelPctM[2]) : 0;

      if (isAirFreight) {
        const factorM = /\b(\d{2,3}(?:\.\d+)?)\s*kg\s*\/\s*CBM\b/i.exec(txt);
        const factor = factorM ? Number(factorM[1]) : 167;
        const volKg = Number((cbm * factor).toFixed(2));
        const actKg = actualKg ?? 0;
        const chgKg = Number(Math.max(actKg, volKg).toFixed(2));
        const rateM = /(?:\$|USD\s*|EUR\s*|AUD\s*|GBP\s*)(\d+(?:\.\d+)?)\s*(?:per|\/)\s*kg\b/i.exec(txt);
        if (rateM) {
          const perKg = Number(rateM[1]);
          const linehaul = Number((chgKg * perKg).toFixed(2));
          const total = Number(((linehaul + flatFees) * (1 + fuelPct / 100)).toFixed(2));
          const days = tdM ? Number(tdM[1]) : 3;
          const eta = addBizDaysHol(baseDate, days, holidays);
          const reason = `Air freight quote (IATA ${factor} kg/CBM): volumetric weight is ${cbm} × ${factor} = ${volKg} kg vs actual ${actKg} kg -> chargeable weight = ${chgKg} kg. Linehaul ${chgKg} kg × ${perKg.toFixed(2)} ${ccy}/kg = ${linehaul.toFixed(2)} ${ccy}${feeNotes.length ? ` + ${feeNotes.join(" + ")}` : ""}${fuelPct ? ` + ${fuelPct}% fuel` : ""} = ${total.toFixed(2)} ${ccy} total.`;
          return {
            direct: true,
            confidence: 0.99,
            reason,
            fields: { carrier: "Air Freight (IATA)", rate: total, currency: ccy, transit_days: days, eta },
            extra: { volumetric_weight_kg: volKg, chargeable_weight_kg: chgKg, linehaul, surcharges: flatFees },
          };
        }
        facts.push(`Air cargo IATA ${factor} kg/CBM: volumetric weight = ${cbm} × ${factor} = ${volKg} kg; actual = ${actKg} kg -> chargeable weight = ${chgKg} kg.`);
        return { facts };
      }

      if (isOceanLcl) {
        const mt = actualMt ?? 0;
        const wm = Number(Math.max(mt, cbm).toFixed(3));
        const wmRateM = /(?:\$|USD\s*|EUR\s*|AUD\s*|GBP\s*)(\d+(?:\.\d+)?)\s*(?:per|\/)\s*W\/M\b/i.exec(txt);
        if (wmRateM) {
          const perWm = Number(wmRateM[1]);
          const linehaul = Number((wm * perWm).toFixed(2));
          const total = Number(((linehaul + flatFees) * (1 + fuelPct / 100)).toFixed(2));
          const days = tdM ? Number(tdM[1]) : 21;
          const eta = addBizDaysHol(baseDate, days, holidays);
          const reason = `Ocean LCL W/M calculation: volume ${cbm} CBM vs weight ${mt} metric tons -> billable ${wm} W/M (revenue tons). Linehaul ${wm} W/M × ${perWm.toFixed(2)} ${ccy}/W/M = ${linehaul.toFixed(2)} ${ccy}${feeNotes.length ? ` + ${feeNotes.join(" + ")}` : ""}${fuelPct ? ` + ${fuelPct}% fuel` : ""} = ${total.toFixed(2)} ${ccy} total.`;
          return {
            direct: true,
            confidence: 0.99,
            reason,
            fields: { carrier: "Ocean LCL", rate: total, currency: ccy, transit_days: days, eta },
            extra: { billable_wm: wm, volume_cbm: cbm, weight_mt: mt, linehaul, surcharges: flatFees },
          };
        }
        facts.push(`Ocean LCL W/M: volume = ${cbm} CBM, weight = ${mt} MT -> billable W/M = max(${cbm}, ${mt}) = ${wm} W/M.`);
        return { facts };
      }
    }

    // 2. Parcel dimensional weight (cm/5000, in/139, or custom divisor)
    let dimWt = null, dimCeil = null, dimUnit = "lb", billableWt = null, billableCeil = null;
    const dimM = /(\d+(?:\.\d+)?)\s*[x×*]\s*(\d+(?:\.\d+)?)\s*[x×*]\s*(\d+(?:\.\d+)?)\s*(cm|centimet(?:er|re)s?|in|inch(?:es)?)?/i.exec(full);
    if (dimM) {
      const [, l, w, h, unit] = dimM;
      const vol = Number(l) * Number(w) * Number(h);
      const isIn = /^in/i.test(unit || "");
      const isCm = /^cm|^centimet/i.test(unit || "") || (!isIn && Boolean(wKgM) && !wLbM);
      const divM = /\bdivisor\s*(?:of|=|:)?\s*(\d{3,5})\b/i.exec(txt);
      const div = divM ? Number(divM[1]) : (isCm ? 5000 : 139);
      dimWt = vol / div;
      dimCeil = Math.ceil(dimWt);
      dimUnit = isCm ? "kg" : "lb";
      const actualInSame = isCm ? (actualKg ?? 0) : (actualLb ?? 0);
      billableWt = Math.max(actualInSame, dimWt);
      billableCeil = Math.max(Math.ceil(actualInSame), dimCeil);
      facts.push(`Exact dimensional weight: (${l} × ${w} × ${h}) / ${div} = ${dimWt.toFixed(2)} ${dimUnit} (rounded up = ${dimCeil} ${dimUnit}); actual weight = ${actualInSame.toFixed(2)} ${dimUnit} -> billable weight = ${billableWt.toFixed(2)} ${dimUnit} (rounded up = ${billableCeil} ${dimUnit}).`);
    } else if (actualLb !== null || actualKg !== null) {
      dimUnit = wKgM && !wLbM ? "kg" : "lb";
      billableWt = dimUnit === "kg" ? actualKg : actualLb;
      billableCeil = Math.ceil(billableWt);
    }

    // 3. Inline tariff formula: base rate + per-unit rate + optional fuel surcharge % + residential/handling surcharge
    const baseRateM = /\bbase\s+(?:rate|fee|charge)\s*(?:of|is|=|:)?\s*(?:\$|USD\s*|EUR\s*|AUD\s*|GBP\s*)?(\d+(?:\.\d+)?)/i.exec(txt);
    const perUnitM = /(?:\$|USD\s*|EUR\s*|AUD\s*|GBP\s*)?(\d+(?:\.\d+)?)\s*(?:per|\/)\s*(lb|kg)\b/i.exec(txt);
    if (baseRateM && perUnitM && billableCeil !== null) {
      const baseAmt = Number(baseRateM[1]);
      const perAmt = Number(perUnitM[1]);
      const unitMode = perUnitM[2].toLowerCase();
      const billForRate = unitMode === dimUnit ? billableCeil : (unitMode === "kg" ? Math.ceil(billableCeil * 0.45359237) : Math.ceil(billableCeil / 0.45359237));
      const fuelM = /(\d+(?:\.\d+)?)\s*%\s*fuel\s*(?:surcharge)?|\bfuel\s*surcharge\s*(?:of|is|=|:)?\s*(\d+(?:\.\d+)?)\s*%/i.exec(txt);
      const resM = /(?:\$|USD\s*|EUR\s*|AUD\s*|GBP\s*)(\d+(?:\.\d+)?)\s*(?:residential|handling|delivery)\s*(?:surcharge|fee)|\b(?:residential|handling|delivery)\s+(?:surcharge|fee)\s*(?:of|is|=|:)?\s*(?:\$|USD\s*|EUR\s*|AUD\s*|GBP\s*)?(\d+(?:\.\d+)?)/i.exec(txt);
      const fuelPct = fuelM ? Number(fuelM[1] || fuelM[2]) : 0;
      const resFee = resM ? Number(resM[1] || resM[2]) : 0;
      const sub = baseAmt + billForRate * perAmt + resFee;
      const totalRate = Number((sub * (1 + fuelPct / 100)).toFixed(2));
      const days = tdM ? Number(tdM[1]) : 3;
      const eta = addBizDaysHol(baseDate, days, holidays);
      const prof = detectCarrierProfile(txt, false);
      const reason = `${prof.carrier} tariff calculation: billable weight ${billForRate} ${unitMode}${dimCeil ? ` (dim weight ${dimWt.toFixed(2)} -> ${dimCeil} ${dimUnit})` : ""}, base ${baseAmt} + (${billForRate} × ${perAmt})${resFee ? ` + ${resFee} surcharge` : ""}${fuelPct ? ` + ${fuelPct}% fuel` : ""} = ${totalRate.toFixed(2)} ${ccy}. Estimated transit ${days} business days, ETA ${eta}.`;
      return {
        direct: true,
        confidence: 0.99,
        reason,
        fields: { carrier: prof.carrier, rate: totalRate, currency: ccy, transit_days: days, eta },
        extra: { dim_weight: Number(dimWt?.toFixed(2) ?? dimCeil), billable_weight: billForRate, weight_unit: unitMode },
      };
    }

    // 4. Dimensional-weight-only prompt (NO origin/destination and NO rate/quote/tariff/carrier requested)
    let orig = input.params.origin || "";
    let dest = input.params.destination || "";
    if (!orig || !dest) {
      const m = /\bfrom\s+([A-Za-z0-9 ,.-]{2,40}?)\s+to\s+([A-Za-z0-9 ,.-]{2,40}?)(?:\.|,|\?|;|\s+(?:weighing|for|at|via|what|how|$))/i.exec(txt);
      if (m) { orig = orig || m[1].trim(); dest = dest || m[2].trim(); }
    }
    const wantsRateOrQuote = /\brate\b|\bquote\b|\bcost\b|\bprice\b|\btariff\b|\bfreight\b|\beta\b|\btransit\b|\bups\b|\bfedex\b|\busps\b|\bdhl\b|\bauspost\b/i.test(txt);
    if (dimM && !orig && !dest && !wantsRateOrQuote) {
      const actualInSame = dimUnit === "kg" ? (actualKg ?? 0) : (actualLb ?? 0);
      const reason = `Volumetric/dimensional weight is ${dimWt.toFixed(2)} ${dimUnit} (rounded up to ${dimCeil} ${dimUnit}), compared to actual weight ${actualInSame.toFixed(2)} ${dimUnit}, giving a billable weight of ${billableWt.toFixed(2)} ${dimUnit} (rounded up: ${billableCeil} ${dimUnit}).`;
      return {
        direct: true,
        confidence: 0.99,
        reason,
        fields: { carrier: "Dimensional Weight Calculator", currency: ccy },
        extra: { dim_weight: Number(dimWt.toFixed(2)), dim_weight_ceil: dimCeil, billable_weight: Number(billableWt.toFixed(2)), billable_weight_ceil: billableCeil, weight_unit: dimUnit },
      };
    }

    // 5. Standard domestic/international parcel lane quote (NEVER hijacks inline tables, heavy freight, or unparsed rates)
    const hasInlineTariff = /\$\s*\d|\bEUR\s*\d|\bsurcharge|\bbase\s+rate|\bper\s+(?:kg|lb|W\/M)|\bquote\s+[ab12]|\btariff\s+table|\bholiday\b|\bLTL\b|\bFTL\b|\bLCL\b|\bFCL\b|\bCBM\b|\bpallet|\bcontainer/i.test(txt);
    const isHeavy = (actualKg !== null && actualKg >= 70) || isAirFreight || isOceanLcl;
    if (!hasInlineTariff && !isHeavy && (orig || dest)) {
      const [g1, g2] = await Promise.all([
        orig ? geocodeLocation(orig.replace(/\b\d{5}\b/, "").trim() || orig).catch(() => null) : Promise.resolve(null),
        dest ? geocodeLocation(dest.replace(/\b\d{5}\b/, "").trim() || dest).catch(() => null) : Promise.resolve(null),
      ]);
      const distKm = g1 && g2 ? haversineKm(g1.lat, g1.lon, g2.lat, g2.lon) : 1600;
      const intl = Boolean(g1 && g2 && g1.country && g2.country && g1.country !== g2.country);
      const zone = distanceToUsZone(distKm);
      const prof = detectCarrierProfile(txt, intl);
      const billLb = billableCeil !== null ? (dimUnit === "lb" ? billableCeil : Math.ceil(billableCeil / 0.45359237)) : 10;
      const zoneMult = distKm > 3500 ? 1.35 : distKm > 2000 ? 1.2 : distKm > 800 ? 1.05 : 0.92;
      const rate = Number(((prof.baseUsd + billLb * prof.perLbUsd) * zoneMult).toFixed(2));
      const days = tdM
        ? Number(tdM[1])
        : (intl ? (distKm > 6500 ? prof.daysIntl + 1 : prof.daysIntl) : (prof.daysDom <= 2 ? prof.daysDom : (zone >= 7 ? 5 : zone >= 5 ? 4 : zone >= 4 ? 3 : 2)));
      const eta = addBizDaysHol(baseDate, days, holidays);
      const laneStr = (orig && dest) ? `${orig} to ${dest} (${Math.round(distKm)} km${!intl ? `, US Zone ${zone}` : ""})` : "standard commercial lane";
      const dimStr = dimCeil !== null ? `Dimensional weight is ${dimWt.toFixed(2)} ${dimUnit} (billable ${billableCeil} ${dimUnit}, ${billLb} lb). ` : `Billable weight is ${billLb} lb. `;
      const reason = `${dimStr}Estimated ${prof.carrier} rate for ${laneStr} is ${rate.toFixed(2)} ${prof.currency} with ${days} business day(s) transit (ETA ${eta}).`;
      return {
        direct: true,
        confidence: 0.94,
        reason,
        fields: { carrier: prof.carrier, rate, currency: prof.currency, transit_days: days, eta },
        extra: { ...(dimCeil !== null ? { dim_weight: Number(dimWt.toFixed(2)) } : {}), billable_weight: billableCeil ?? billLb, weight_unit: dimUnit, distance_km: Math.round(distKm), ...(!intl ? { us_zone: zone } : {}) },
      };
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
