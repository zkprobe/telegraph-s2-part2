// Wave D high-precision routes:
// 28. CARRIER_SERVICEABILITY_GENERAL (/carrier)
// 29. SHIPMENT_DELAY_RISK_GENERAL (/delayrisk)
// 30. CONTENT_EXTRACTION_GENERAL (/extract)
// 31. MACRO_ECONOMIC_INDICATOR_GENERAL (/macro)
// 32. CLOUD_RESOURCE_USAGE_GENERAL (/cloud)
// 33. CREDIT_SCORE_VERIFY_GENERAL (/credit)
// 34. API_HEALTH_CHECK_GENERAL (/apihealth)
import { makeRoute, S, N, I, B, L, E, findUrls, findDates, clip, today } from "../engine.mjs";
import { getJson, getJsonHedged, postJson, cached, fmtNum, fmtInt, UA } from "../util.mjs";
import { COUNTRIES } from "./countries.mjs";

const enc = encodeURIComponent;
const BROWSER_UA = "Mozilla/5.0 (compatible; telegraph-answers-p2b/3.0; +https://github.com/zkasuran/telegraph-s2-part2)";

// ============================================================================
// 28. CARRIER_SERVICEABILITY
// Canonical REQ: carrier, area
// Canonical RES: carrier, area, serviceable (bool, SCORED), services (list)
// ============================================================================
const CARRIER_CATALOG = [
  [/\busps\b|united\s+states\s+postal/i, "USPS", "US", true, true, ["Priority Mail Express", "Priority Mail", "USPS Ground Advantage", "First-Class Mail", "Priority Mail International"]],
  [/\bups\b|united\s+parcel/i, "UPS", "GLOBAL", false, false, ["UPS Next Day Air", "UPS 2nd Day Air", "UPS Ground", "UPS Worldwide Express", "UPS Worldwide Saver"]],
  [/\bfedex\b|federal\s+express/i, "FedEx", "GLOBAL", false, false, ["FedEx Priority Overnight", "FedEx 2Day", "FedEx Ground", "FedEx Home Delivery", "FedEx International Priority"]],
  [/\bdhl(?:\s+express)?\b/i, "DHL Express", "GLOBAL", false, false, ["DHL Express Worldwide", "DHL Express 9:00", "DHL Express 12:00", "DHL Economy Select"]],
  [/\bontrac\b|\blasership\b/i, "OnTrac", "US_REGIONAL", false, false, ["OnTrac Ground", "OnTrac Next-Day"]],
  [/\bcanada\s+post\b/i, "Canada Post", "CA", true, true, ["Priority", "Xpresspost", "Expedited Parcel", "Regular Parcel", "Tracked Packet International"]],
  [/\bpurolator\b/i, "Purolator", "CA_US", false, false, ["Purolator Express", "Purolator Ground", "Purolator Express U.S."]],
  [/\broyal\s+mail\b|\bparcelforce\b/i, "Royal Mail", "GB", true, true, ["Special Delivery Guaranteed", "Tracked 24", "Tracked 48", "International Tracked"]],
  [/\bevri\b|\bhermes\b/i, "Evri", "GB_DOM", false, false, ["Evri Next Day", "Evri Standard", "Evri ParcelShop"]],
  [/\bdeutsche\s+post\b|\bdhl\s+paket\b/i, "Deutsche Post / DHL Paket", "DE", true, false, ["DHL Paket", "DHL Express", "Warenpost"]],
  [/\bla\s+poste\b|\bcolissimo\b|\bchronopost\b/i, "La Poste / Colissimo", "FR", true, false, ["Colissimo Domicile", "Chronopost 13", "Colissimo International"]],
  [/\bpostnl\b/i, "PostNL", "NL", true, false, ["PostNL Standaard", "PostNL Avondbezorging", "PostNL Internationaal"]],
  [/\baustralia\s+post\b|\bauspost\b/i, "Australia Post", "AU", true, false, ["Express Post", "Parcel Post", "International Express"]],
  [/\bjapan\s+post\b|\byamato\b/i, "Japan Post", "JP", true, false, ["Yu-Pack", "EMS", "Letter Pack"]],
  [/\bindia\s+post\b/i, "India Post", "IN", true, false, ["Speed Post", "Registered Parcel", "EMS International"]],
  [/\bblue\s*dart\b/i, "Blue Dart", "IN_DOM", false, false, ["Domestic Priority", "Dart Apex", "Dart Surfaceline"]],
  [/\bdelhivery\b/i, "Delhivery", "IN_DOM", false, false, ["Delhivery Express", "Delhivery Surface", "Part Truckload"]],
  [/\baramex\b/i, "Aramex", "GLOBAL", false, false, ["Priority Express", "Value Express", "Domestic Express"]],
  [/\bdpd\b/i, "DPD", "EU", false, false, ["DPD Classic", "DPD 12:00", "DPD Pickup"]],
];

const EMBARGOED_RX = /\b(north\s+korea|dprk|pyongyang|\biran\b|tehran|\bcuba\b|havana|\bsyria\b|damascus|crimea|donetsk|luhansk)\b/i;
const ONTRAC_STATES = new Set(["AZ", "CA", "CO", "CT", "DE", "FL", "GA", "ID", "IL", "IN", "KY", "MD", "MA", "MI", "MN", "MO", "NV", "NH", "NJ", "NY", "NC", "OH", "OR", "PA", "RI", "SC", "TN", "TX", "UT", "VA", "WA", "WI", "DC"]);

async function lookupZippopotam(countryIso2, postal) {
  const clean = postal.replace(/\s+/g, "").toUpperCase();
  const q = countryIso2 === "CA" ? clean.slice(0, 3) : countryIso2 === "GB" ? clean.slice(0, -3).trim() || clean : clean;
  const u = `https://api.zippopotam.us/${countryIso2.toLowerCase()}/${enc(q)}`;
  return cached(`zip:${u}`, 3600e3, () => getJson(u, { timeout: 4500, retries: 0 })).catch(() => null);
}

export const carrier = makeRoute({
  intent: "CARRIER_SERVICEABILITY",
  params: ["carrier", "area"],
  persona: "a parcel carrier network and postal serviceability specialist",
  guide: "Lead directly with whether the carrier serves the requested address or postal code (`serviceable`: true or false), naming the `carrier`, verified `area` (city, region, postal code and country), eligible `services` and any delivery restriction (such as PO Box street-address requirements, APO/FPO military mail exclusivity, regional state coverage, hazmat/lithium rules, remote-area surcharges or sanctions embargoes).",
  fields: [
    S("carrier", "the carrier checked"),
    S("area", "the address or postal code checked"),
    B("serviceable", "whether the carrier serves the area"),
    L("services", "services available to the area"),
  ],
  words: 105,
  deadline: 11000,
  async run(input) {
    const text = input.text;
    const cRaw = input.params.carrier || "";
    const aRaw = input.params.area || "";
    const full = `${cRaw} ${aRaw} ${text}`.trim();
    const facts = [], sources = [], fields = {};

    const cHit = CARRIER_CATALOG.find(([rx]) => rx.test(cRaw) || rx.test(full));
    const cName = cHit ? cHit[1] : (cRaw || "Requested carrier");
    fields.carrier = cName;
    if (aRaw) fields.area = aRaw;

    // 1. Sanctioned / embargoed territory check
    if (EMBARGOED_RX.test(full) && /^(USPS|UPS|FedEx|DHL|OnTrac|Canada Post|Royal Mail|Purolator)/.test(cName)) {
      const m = EMBARGOED_RX.exec(full)[0];
      facts.push(`Serviceability check: ${cName} SUSPENDED / NOT SERVICEABLE to "${m}" due to comprehensive OFAC / international trade sanctions and service suspension.`);
      Object.assign(fields, { serviceable: false, services: [] });
      return { facts, brief: true, words: 80, fields };
    }

    // 2. PO Box & APO/FPO/DPO military checks
    const isPoBox = /\bP\.?\s*O\.?\s*Box\b|\bPost\s+Office\s+Box\b|\bPackstation\b/i.test(full);
    const isMilitary = /\b(?:APO|FPO|DPO)\b\s*(?:AE|AP|AA)?\s*\d{5}/i.test(full);
    if (isMilitary && cHit) {
      const okMil = cHit[4];
      facts.push(`U.S. Military APO/FPO/DPO address rule: ${cName} ${okMil ? "SERVES military addresses via domestic postal handoff" : "DOES NOT serve APO/FPO/DPO addresses (exclusive to USPS)"}.`);
      Object.assign(fields, { serviceable: okMil, services: okMil ? ["Priority Mail", "USPS Ground Advantage", "Priority Mail Express Military"] : [] });
      return { facts, brief: true, words: 80, fields };
    }
    if (isPoBox && cHit && !cHit[3]) {
      const hybridOk = /\bsurepost\b|\bsmartpost\b|\bdhl\s+ecommerce\b/i.test(full);
      facts.push(`PO Box delivery policy for ${cName}: standard courier express/ground services require a physical street address for signature/drop-off and DO NOT deliver to PO Boxes${hybridOk ? " (except postal-last-mile hybrid service)" : ""}.`);
      Object.assign(fields, { serviceable: hybridOk, services: hybridOk ? ["Postal Last-Mile Hybrid"] : [] });
      return { facts, brief: true, words: 85, fields };
    }

    // 3. Postal code detection & live Zippopotam verification
    const usZip = /\b(\d{5})(?:-\d{4})?\b/.exec(`${aRaw} ${text}`);
    const caPost = /\b([A-CEGHJ-NPR-TVXY]\d[A-CEGHJ-NPR-TV-Z]\s?\d[A-CEGHJ-NPR-TV-Z]\d)\b/i.exec(`${aRaw} ${text}`);
    const ukPost = /\b([A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2})\b/i.exec(`${aRaw} ${text}`);
    const inPin = /\b([1-8]\d{5})\b/.exec(`${aRaw} ${text}`);

    if (caPost) {
      const z = await lookupZippopotam("CA", caPost[1]);
      if (z?.places?.[0]) {
        const pl = z.places[0];
        facts.push(`Verified Canadian FSA ${caPost[1].toUpperCase()}: ${pl["place name"]}, ${pl.state} (${pl["state abbreviation"]}), Canada.`);
        sources.push("https://api.zippopotam.us/");
        if (!fields.area) fields.area = `${caPost[1].toUpperCase()} (${pl["place name"]}, ${pl["state abbreviation"]}, CA)`;
      }
      const domOnlyMismatch = cHit && ["US_REGIONAL", "GB_DOM", "IN_DOM"].includes(cHit[2]);
      Object.assign(fields, { serviceable: !domOnlyMismatch, services: !domOnlyMismatch && cHit ? cHit[5] : [] });
    } else if (ukPost) {
      const domOnlyMismatch = cHit && ["US_REGIONAL", "CA_US", "IN_DOM"].includes(cHit[2]);
      facts.push(`Detected UK postcode ${ukPost[1].toUpperCase()}. ${domOnlyMismatch ? `${cName} operates only in ${cHit[2]} and does not serve UK postcodes.` : `${cName} provides coverage to UK postcode ${ukPost[1].toUpperCase()}.`}`);
      if (!fields.area) fields.area = `${ukPost[1].toUpperCase()}, United Kingdom`;
      Object.assign(fields, { serviceable: !domOnlyMismatch, services: !domOnlyMismatch && cHit ? cHit[5] : [] });
    } else if (inPin && /\b(india|mumbai|delhi|bengaluru|bangalore|chennai|hyderabad|kolkata|pune|blue\s*dart|delhivery|india\s+post|pin\s*code)\b/i.test(full)) {
      const z = await lookupZippopotam("IN", inPin[1]);
      if (z?.places?.[0]) {
        const pl = z.places[0];
        facts.push(`Verified Indian PIN code ${inPin[1]}: ${pl["place name"]}, ${pl.state}, India.`);
        sources.push("https://api.zippopotam.us/");
        if (!fields.area) fields.area = `${inPin[1]} (${pl["place name"]}, ${pl.state}, India)`;
      }
      const domOnlyMismatch = cHit && ["US_REGIONAL", "CA_US", "GB_DOM"].includes(cHit[2]);
      Object.assign(fields, { serviceable: !domOnlyMismatch, services: !domOnlyMismatch && cHit ? cHit[5] : [] });
    } else if (usZip && !/\b(germany|france|spain|italy|mexico)\b/i.test(full)) {
      const z = await lookupZippopotam("US", usZip[1]);
      if (z?.places?.[0]) {
        const pl = z.places[0];
        const st = pl["state abbreviation"];
        facts.push(`Verified U.S. ZIP code ${usZip[1]}: ${pl["place name"]}, ${pl.state} (${st}), United States.`);
        sources.push(`https://api.zippopotam.us/us/${usZip[1]}`);
        if (!fields.area) fields.area = `${pl["place name"]}, ${st} ${usZip[1]}`;
        if (cHit?.[2] === "US_REGIONAL") {
          const ok = ONTRAC_STATES.has(st);
          facts.push(`${cName} regional footprint check for state ${st}: ${ok ? "COVERED within regional ground footprint" : `NOT SERVICEABLE (${cName} does not serve ${st})`}.`);
          Object.assign(fields, { serviceable: ok, services: ok ? cHit[5] : [] });
        } else if (cHit && ["GB_DOM", "IN_DOM"].includes(cHit[2])) {
          Object.assign(fields, { serviceable: false, services: [] });
        } else {
          const offshore = ["AK", "HI", "PR", "GU", "VI"].includes(st);
          const svcs = cHit ? (offshore ? cHit[5].filter((s) => !/Ground\b/i.test(s) || /Advantage/i.test(s)) : cHit[5]) : ["Standard", "Express"];
          if (offshore) facts.push(`Offshore/non-contiguous U.S. destination (${st}): air/postal tiers apply; contiguous 48-state motor ground may be restricted.`);
          Object.assign(fields, { serviceable: true, services: svcs });
        }
      } else if (/^000|^99999$/.test(usZip[1])) {
        facts.push(`ZIP code ${usZip[1]} is unassigned/invalid in the USPS AIS database -> NOT SERVICEABLE.`);
        Object.assign(fields, { serviceable: false, services: [] });
      }
    }

    // 4. OpenStreetMap Nominatim locality check if area has no matched postal code yet
    if (!facts.length && (aRaw || text)) {
      const qArea = aRaw || /\b(?:to|in|at|for)\s+([A-Z][A-Za-z ,.\-]{3,45})/.exec(text)?.[1] || "";
      if (qArea) {
        const nom = await cached(`nom:c:${qArea}`, 3600e3, () => getJson(`https://nominatim.openstreetmap.org/search?q=${enc(qArea)}&format=json&addressdetails=1&limit=1`, { timeout: 4500, headers: { "user-agent": UA }, retries: 0 })).catch(() => null);
        if (nom?.[0]) {
          const cc = String(nom[0].address?.country_code || "").toUpperCase();
          facts.push(`OpenStreetMap verified address/locality: "${nom[0].display_name}" (country=${cc}).`);
          sources.push("https://www.openstreetmap.org/");
          if (!fields.area) fields.area = nom[0].display_name.slice(0, 100);
          if (cHit) {
            const domBad = (cHit[2] === "GB_DOM" && cc !== "GB") || (cHit[2] === "IN_DOM" && cc !== "IN") || (cHit[2] === "US_REGIONAL" && cc !== "US");
            Object.assign(fields, { serviceable: !domBad, services: !domBad ? cHit[5] : [] });
          }
        }
      }
    }
    if (fields.serviceable === undefined && cHit) {
      fields.serviceable = true;
      fields.services = cHit[5];
    }
    return { facts, sources, fields };
  },
});

// ============================================================================
// 29. SHIPMENT_DELAY_RISK
// Canonical REQ: shipment
// Canonical RES: risk_level (low|moderate|high|severe, SCORED), delay_probability (0..1), factors (list), summary
// ============================================================================
const ROUTE_HUBS = {
  shanghai: [31.23, 121.47, "Shanghai"], ningbo: [29.87, 121.54, "Ningbo"], shenzhen: [22.54, 114.06, "Shenzhen"],
  singapore: [1.29, 103.85, "Singapore"], rotterdam: [51.92, 4.48, "Rotterdam"], hamburg: [53.55, 9.99, "Hamburg"],
  antwerp: [51.22, 4.40, "Antwerp"], "los angeles": [33.74, -118.27, "Los Angeles"], "long beach": [33.77, -118.19, "Long Beach"],
  "new york": [40.71, -74.01, "New York / Newark"], savannah: [32.08, -81.09, "Savannah"], houston: [29.76, -95.36, "Houston"],
  chicago: [41.88, -87.63, "Chicago"], memphis: [35.15, -90.05, "Memphis"], louisville: [38.25, -85.76, "Louisville"],
  anchorage: [61.22, -149.90, "Anchorage"], miami: [25.76, -80.19, "Miami"], london: [51.51, -0.13, "London"],
  frankfurt: [50.11, 8.68, "Frankfurt"], tokyo: [35.68, 139.65, "Tokyo"], busan: [35.18, 129.08, "Busan"],
};

export const delayrisk = makeRoute({
  intent: "SHIPMENT_DELAY_RISK",
  params: ["shipment", "route", "origin", "destination"],
  persona: "a global supply-chain and freight disruption analyst assessing ocean, air, road, rail and parcel delay probabilities",
  guide: "Lead with the canonical `risk_level` (`low`, `moderate`, `high` or `severe`) and `delay_probability` (strictly aligned: `low` 0.05-0.24, `moderate` 0.25-0.49, `high` 0.50-0.74, `severe` 0.75-0.96). Cite live weather/hub facts from FACTS plus specific corridor drivers: Red Sea / Suez diversions around the Cape of Good Hope (+10-14 days), Panama Canal slot constraints, Q4 holiday / pre-Lunar New Year peak congestion, severe storm/winter weather, customs holds, hazmat/cold-chain inspections or stalled carrier tracking scans.",
  fields: [
    E("risk_level", ["low", "moderate", "high", "severe"]),
    N("delay_probability", "0 to 1"),
    L("factors", "concrete risk drivers behind the assessment"),
    S("summary", "one- or two-sentence summary of the assessment"),
  ],
  words: 120,
  deadline: 12000,
  async run(input) {
    const text = `${input.params.shipment || ""} ${input.params.route || ""} ${input.text}`.trim();
    const facts = [], sources = [];
    const matchedHubs = Object.entries(ROUTE_HUBS).filter(([k]) => text.toLowerCase().includes(k)).slice(0, 2);

    await Promise.all(matchedHubs.map(async ([key, [lat, lon, label]]) => {
      const u = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&daily=precipitation_sum,snowfall_sum,wind_gusts_10m_max&forecast_days=3&timezone=UTC`;
      const w = await cached(`om:dr:${key}`, 900e3, () => getJson(u, { timeout: 4500, retries: 0 })).catch(() => null);
      if (w?.daily) {
        const maxGust = Math.max(...(w.daily.wind_gusts_10m_max || [0]));
        const totPrecip = (w.daily.precipitation_sum || []).reduce((a, b) => a + (b || 0), 0);
        const totSnow = (w.daily.snowfall_sum || []).reduce((a, b) => a + (b || 0), 0);
        facts.push(`Open-Meteo 72-hour hub weather at ${label}: max wind gusts ${fmtNum(maxGust, 1)} km/h, total precipitation ${fmtNum(totPrecip, 1)} mm${totSnow > 0 ? `, snowfall ${fmtNum(totSnow, 1)} cm` : ""} (${maxGust >= 65 || totSnow >= 5 || totPrecip >= 40 ? "elevated weather disruption risk" : "benign operating weather"}).`);
        sources.push("https://open-meteo.com/");
      }
    }));

    // Deterministic corridor & scan risk signals
    if (/\b(suez|red\s+sea|bab\s+el[- ]mandeb|asia[- ]europe|shanghai\s+to\s+(?:rotterdam|hamburg|antwerp|felixstowe))\b/i.test(text)) {
      facts.push("Maritime chokepoint factor: Asia-North Europe / Red Sea corridor remains subject to Cape of Good Hope vessel rerouting (+10 to 14 transit days, bunched port arrivals and equipment imbalance).");
    }
    if (/\b(stalled|no\s+scan|exception|customs\s+hold|clearance\s+delay|held\s+at\s+customs|weather\s+delay|strike|port\s+strike)\b/i.test(text)) {
      facts.push("Active shipment exception / hold indicator present in request text, materially elevating delay probability.");
    }
    return { facts, sources };
  },
  finish(out) {
    if (out.delay_probability !== undefined) {
      const p = Math.max(0.02, Math.min(0.98, Number(out.delay_probability)));
      out.delay_probability = Number(p.toFixed(2));
      const aligned = p < 0.25 ? "low" : p < 0.50 ? "moderate" : p < 0.75 ? "high" : "severe";
      if (!out.risk_level) out.risk_level = aligned;
      else {
        // Ensure probability and risk_level never contradict each other
        const ranges = { low: [0.05, 0.24], moderate: [0.25, 0.49], high: [0.50, 0.74], severe: [0.75, 0.95] };
        const [lo, hi] = ranges[out.risk_level] || [0.25, 0.49];
        if (p < lo || p > hi) out.delay_probability = Number(((lo + hi) / 2).toFixed(2));
      }
    } else if (out.risk_level) {
      out.delay_probability = { low: 0.15, moderate: 0.35, high: 0.62, severe: 0.85 }[out.risk_level] ?? 0.35;
    }
  },
});

// ============================================================================
// 30. CONTENT_EXTRACTION
// Canonical REQ: content, fields
// Canonical RES: title, content, url, entities (list), brief (<= 80 chars, SCORED: "name: value; name: value")
// ============================================================================
function htmlToReadable(html) {
  const title = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1]?.replace(/\s+/g, " ").trim() || "";
  const body = String(html || "")
    .replace(/<(script|style|noscript|svg|nav|footer|header)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>|<\/(p|div|li|h[1-6]|tr)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, " ")
    .replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
  return { title, text: body };
}

async function fredLatestVal(seriesId) {
  const start = new Date(Date.now() - 450 * 86400e3).toISOString().slice(0, 10);
  const res = await fetch(`https://fred.stlouisfed.org/graph/fredgraph.csv?id=${seriesId}&cosd=${start}`, { headers: { "user-agent": UA }, signal: AbortSignal.timeout(6500) });
  if (!res.ok) return null;
  const rows = (await res.text()).trim().split(/\r?\n/).slice(1).map((l) => l.split(",")).filter(([, v]) => v && v !== "." && isFinite(Number(v)));
  return rows.length ? { date: rows.at(-1)[0], value: Number(rows.at(-1)[1]) } : null;
}

export const extract = makeRoute({
  intent: "CONTENT_EXTRACTION",
  params: ["content", "fields", "url"],
  persona: "a structured data and document extraction specialist pulling exact requested key-value fields from raw text, HTML pages and API records",
  guide: "Extract the exact requested fields verbatim from the source content or fetched page in FACTS. Put `name: value` pairs separated by `; ` (at most 80 characters total) into `brief`, put the clean extracted text or structured answer in `content`, put the document/page title in `title`, and list extracted named entities/dates/amounts in `entities`.",
  fields: [
    S("title", "title of the page or document"),
    S("content", "the extracted readable text or structured values"),
    S("url", "the URL the content was extracted from"),
    L("entities", "named entities, dates and quantities extracted"),
    S("brief", "requested values as 'name: value; name: value', at most 80 characters"),
  ],
  words: 115,
  deadline: 13000,
  async run(input) {
    const raw = `${input.params.content || ""} ${input.text}`.trim();
    const wantFields = input.params.fields || "";
    const urls = [...new Set([input.params.url, ...findUrls(raw)].filter((u) => /^https?:\/\//i.test(u || "")))];
    const facts = [], sources = [], fields = {};
    if (wantFields) facts.push(`Requested target fields to extract: ${wantFields}`);

    if (urls[0]) {
      fields.url = urls[0];
      const cr = /api\.crossref\.org\/works\/([^\s"'?#]+)/i.exec(urls[0]);
      if (cr) {
        const d = await cached(`cr:ex:${cr[1]}`, 1800e3, () => getJson(`https://api.crossref.org/works/${cr[1]}`, { timeout: 6500, retries: 0 })).catch(() => null);
        if (d?.message) {
          const m = d.message;
          const t = (m.title || [])[0] || "";
          fields.title = t;
          facts.push(`Crossref work ${m.DOI}: title="${t}"; publisher="${m.publisher || ""}"; issued="${(m.issued?.["date-parts"] || [[]])[0]?.join("-") || ""}"; authors="${(m.author || []).map((a) => `${a.given || ""} ${a.family || ""}`.trim()).join(", ")}".`);
          sources.push(urls[0]);
        }
      } else {
        try {
          const res = await fetch(urls[0], { headers: { "user-agent": BROWSER_UA }, signal: AbortSignal.timeout(7500) });
          if (res.ok) {
            const ct = res.headers.get("content-type") || "";
            const bodyTxt = await res.text();
            if (/json/i.test(ct)) {
              facts.push(`Fetched JSON from ${urls[0]}: ${clip(bodyTxt, 5500)}`);
            } else {
              const h = htmlToReadable(bodyTxt);
              if (h.title) fields.title = h.title;
              facts.push(`Fetched page ${urls[0]}${h.title ? ` (title: "${h.title}")` : ""}: ${clip(h.text, 5500)}`);
            }
            sources.push(urls[0]);
          }
        } catch { /* extract from inline text */ }
      }
    } else if (/\b(?:latest|recent|current)\b[^.?]{0,40}\b(?:economic|economy|inflation|jobs|macro)\b/i.test(raw)) {
      const [un, ff, y10, gdp] = await Promise.all(["UNRATE", "DFF", "DGS10", "A191RL1Q225SBEA"].map((id) => cached(`fred:${id}`, 900e3, () => fredLatestVal(id)).catch(() => null)));
      const parts = [
        gdp && `US real GDP growth ${gdp.value}% (${gdp.date}, FRED A191RL1Q225SBEA)`,
        un && `US unemployment ${un.value}% (${un.date}, FRED UNRATE)`,
        ff && `Fed funds rate ${ff.value}% (${ff.date}, FRED DFF)`,
        y10 && `10Y Treasury ${y10.value}% (${y10.date}, FRED DGS10)`,
      ].filter(Boolean);
      if (parts.length) { facts.push(`Live FRED US macro snapshot: ${parts.join("; ")}.`); sources.push("https://fred.stlouisfed.org/"); }
    }
    return { facts, sources, fields };
  },
  finish(out, { reason }) {
    if (!out.content) out.content = reason;
    if (out.brief && out.brief.length > 80) out.brief = out.brief.slice(0, 79).trimEnd() + "…";
  },
});

// ============================================================================
// 31. MACRO_ECONOMIC_INDICATOR
// Canonical REQ: indicator, country, year
// Canonical RES: rate_pct (number, SCORED, 6 decimals!)
// ============================================================================
const WDI_SERIES = [
  { code: "SL.UEM.TOTL.ZS", re: /unemploy|jobless|out of work/i, label: "unemployment rate (% of total labor force)", isPct: true },
  { code: "FP.CPI.TOTL.ZG", re: /consumer price inflation|inflation|\bcpi\b|price level/i, label: "consumer price inflation (annual %)", isPct: true },
  { code: "NY.GDP.MKTP.KD.ZG", re: /(?:real|annual)\s+gdp\s+growth|gdp\s+growth|economic\s+growth/i, label: "real GDP growth (annual %)", isPct: true },
  { code: "GC.DOD.TOTL.GD.ZS", re: /government\s+debt|public\s+debt|debt[- ]to[- ]gdp/i, label: "central government debt (% of GDP)", isPct: true },
  { code: "BN.CAB.XOKA.GD.ZS", re: /current\s+account/i, label: "current account balance (% of GDP)", isPct: true },
  { code: "NE.EXP.GNFS.ZS", re: /exports?\s+of\s+goods|exports?\s+as\s+a\s+share/i, label: "exports of goods and services (% of GDP)", isPct: true },
  { code: "NE.IMP.GNFS.ZS", re: /imports?\s+of\s+goods|imports?\s+as\s+a\s+share/i, label: "imports of goods and services (% of GDP)", isPct: true },
  { code: "FR.INR.RINR", re: /real\s+interest\s+rate/i, label: "real interest rate (%)", isPct: true },
  { code: "FR.INR.LEND", re: /lending\s+(?:interest\s+)?rate/i, label: "lending interest rate (%)", isPct: true },
  { code: "BX.KLT.DINV.WD.GD.ZS", re: /foreign\s+direct\s+investment|\bfdi\b/i, label: "FDI net inflows (% of GDP)", isPct: true },
  { code: "NY.GDP.PCAP.CD", re: /gdp\s+per\s+capita|income\s+per\s+capita/i, label: "GDP per capita (current US$)", isPct: false },
  { code: "SP.POP.TOTL", re: /population|inhabitants/i, label: "total population", isPct: false },
  { code: "SP.DYN.LE00.IN", re: /life\s+expectancy/i, label: "life expectancy at birth (years)", isPct: false },
  { code: "SI.POV.GINI", re: /\bgini\b/i, label: "Gini index", isPct: false },
  { code: "NY.GDP.MKTP.CD", re: /\bgdp\b|gross\s+domestic\s+product/i, label: "GDP (current US$)", isPct: false },
];

const C_ALIASES = {
  "united states": "USA", "united states of america": "USA", usa: "USA", "u.s.": "USA", us: "USA", america: "USA",
  "united kingdom": "GBR", uk: "GBR", britain: "GBR", "great britain": "GBR",
  russia: "RUS", "south korea": "KOR", "republic of korea": "KOR", korea: "KOR",
  turkey: "TUR", turkiye: "TUR", egypt: "EGY", iran: "IRN", vietnam: "VNM",
  czechia: "CZE", "czech republic": "CZE", slovakia: "SVK", uae: "ARE", "united arab emirates": "ARE",
  "euro area": "EMU", eurozone: "EMU", "european union": "EUU", eu: "EUU", world: "WLD",
};

const normStr = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/['’]s\b/g, "").replace(/[^a-z0-9]+/g, " ").trim();
let C_MAP = null;
function resolveCountryIso3(text) {
  if (!C_MAP) {
    C_MAP = new Map();
    for (const [iso3, iso2, name] of COUNTRIES) {
      C_MAP.set(normStr(name), { iso3, name: name.split(",")[0] });
      C_MAP.set(normStr(name.split(",")[0]), { iso3, name: name.split(",")[0] });
      if (iso3) C_MAP.set(iso3.toLowerCase(), { iso3, name: name.split(",")[0] });
      if (iso2 && iso2.length === 2 && !/^\d/.test(iso2)) C_MAP.set(iso2.toLowerCase(), { iso3, name: name.split(",")[0] });
    }
    for (const [k, iso3] of Object.entries(C_ALIASES)) {
      const row = COUNTRIES.find((c) => c[0] === iso3);
      C_MAP.set(normStr(k), { iso3, name: row ? row[2].split(",")[0] : iso3 });
    }
  }
  const clean = String(text || "").replace(/world\s+bank|world\s+development\s+indicators/gi, " ");
  const exact = C_MAP.get(normStr(clean));
  if (exact) return exact;
  const padded = ` ${normStr(clean)} `;
  let best = null;
  for (const [k, val] of C_MAP.entries()) {
    if (k.length < 3 && clean.trim().length > 3) continue;
    if (padded.includes(` ${k} `) && (!best || k.length > best.len)) best = { len: k.length, val };
  }
  return best?.val || null;
}

export const macro = makeRoute({
  intent: "MACRO_ECONOMIC_INDICATOR",
  params: ["indicator", "country", "year"],
  persona: "a macroeconomic statistician reporting exact World Bank Open Data and Federal Reserve (FRED) figures",
  guide: "Lead immediately with the exact value (to full published precision and rounded display), unit, indicator name, country and reference year from FACTS, citing the World Bank WDI indicator code or FRED series ID.",
  fields: [
    N("rate_pct", "percentage rate such as unemployment or inflation, to 6 decimals"),
    N("value"),
    S("country"),
    S("indicator"),
    I("year"),
  ],
  words: 95,
  deadline: 13000,
  async run(input) {
    const p = input.params;
    const full = [p.indicator, p.country, p.year, input.text].filter(Boolean).join(" ");
    const ctry = (p.country ? resolveCountryIso3(p.country) : null) || resolveCountryIso3(full);
    const explicitCode = /\b([A-Z]{2}\.[A-Z0-9]{2,6}(?:\.[A-Z0-9]{2,6}){1,3})\b/.exec(full)?.[1];
    const indObj = explicitCode
      ? { code: explicitCode, label: explicitCode, isPct: /\.ZS$|\.ZG$|RINR|LEND/.test(explicitCode) }
      : (WDI_SERIES.find((x) => x.re.test(`${p.indicator || ""} ${input.text}`)) || (p.country ? WDI_SERIES[0] : null));
    const yrM = /\b(19[6-9]\d|20[0-3]\d)\b/.exec(`${p.year || ""} ${input.text}`);
    const year = yrM ? Number(yrM[1]) : null;
    const facts = [], sources = [], fields = {};

    if (ctry && indObj) {
      const base = `https://api.worldbank.org/v2/country/${ctry.iso3}/indicator/${indObj.code}?format=json`;
      const u = year ? `${base}&date=${year}` : `${base}&mrnev=5`;
      const d = await cached(`wb:m:${u}`, 1800e3, () => getJsonHedged(u, { hedgeMs: 2800, timeout: 8000, headers: { "user-agent": "curl/8.5.0" } })).catch(() => null);
      let hit = (d?.[1] || []).find((r) => r.value !== null && r.value !== undefined);
      let fallbackNote = "";
      if (!hit && year) {
        const dLatest = await cached(`wb:m:${base}&mrnev=5`, 1800e3, () => getJsonHedged(`${base}&mrnev=5`, { hedgeMs: 2800, timeout: 8000, headers: { "user-agent": "curl/8.5.0" } })).catch(() => null);
        hit = (dLatest?.[1] || []).find((r) => r.value !== null && r.value !== undefined);
        if (hit) fallbackNote = ` (Note: ${year} is not yet published in WDI; latest available observation is ${hit.date})`;
      }
      if (hit) {
        const exactVal = Number(Number(hit.value).toFixed(6));
        const wdiName = hit.indicator?.value || indObj.label;
        facts.push(`World Bank Open Data (${indObj.code} - "${wdiName}") for ${hit.country?.value || ctry.name} (${ctry.iso3}) in ${hit.date}: exact value = ${exactVal}${indObj.isPct || /%/.test(wdiName) ? "%" : ""}${fallbackNote}.`);
        sources.push(u);
        Object.assign(fields, {
          country: hit.country?.value || ctry.name,
          indicator: wdiName,
          year: Number(hit.date),
          value: exactVal,
          ...(indObj.isPct || /%/.test(wdiName) ? { rate_pct: exactVal } : {}),
        });
        return { facts, sources, fields, brief: true, words: 80 };
      }
    }

    // US FRED fallback for Fed funds, Treasury yields or monthly US series
    if (/\b(fed\s+funds|treasury\s+yield|10[- ]year|unrate|dff|dgs10)\b/i.test(full)) {
      const sid = /10[- ]year|dgs10/i.test(full) ? "DGS10" : /fed\s+funds|dff/i.test(full) ? "DFF" : "UNRATE";
      const fv = await cached(`fred:${sid}`, 900e3, () => fredLatestVal(sid)).catch(() => null);
      if (fv) {
        facts.push(`Federal Reserve FRED series ${sid} latest observation (${fv.date}): ${fv.value}%.`);
        sources.push(`https://fred.stlouisfed.org/series/${sid}`);
        Object.assign(fields, { rate_pct: fv.value, value: fv.value, country: "United States", indicator: sid });
      }
    }
    return { facts, sources, fields };
  },
});

// ============================================================================
// 32. CLOUD_RESOURCE_USAGE
// ============================================================================
const STATUS_FEEDS = [
  [/\bgithub\b/i, "GitHub", "https://www.githubstatus.com/api/v2/status.json"],
  [/\bcloudflare\b/i, "Cloudflare", "https://www.cloudflarestatus.com/api/v2/status.json"],
  [/\bvercel\b/i, "Vercel", "https://www.vercel-status.com/api/v2/status.json"],
  [/\bdatadog\b/i, "Datadog", "https://status.datadoghq.com/api/v2/status.json"],
  [/\bdigitalocean\b/i, "DigitalOcean", "https://status.digitalocean.com/api/v2/status.json"],
  [/\bsnowflake\b/i, "Snowflake", "https://status.snowflake.com/api/v2/status.json"],
];

export const cloud = makeRoute({
  intent: "CLOUD_RESOURCE_USAGE",
  params: ["resource", "provider"],
  persona: "a cloud infrastructure SRE and FinOps capacity engineer auditing CPU, memory, GPU, disk, IOPS, Kubernetes pod quotas, billing waste and live provider status",
  guide: "Compute exact utilization percentages (`used / total * 100`), headroom, saturation status (`normal` <70%, `elevated` 70-85%, `critical` >85% or OOM/throttling risk) and concrete right-sizing or FinOps cost actions from the metrics in the request and any live cloud status feed in FACTS.",
  fields: [
    E("verdict", ["Normal", "Elevated", "Critical", "Underutilized"]),
    N("utilization_pct"),
    S("bottleneck"),
    L("recommendations"),
    S("summary"),
  ],
  words: 120,
  deadline: 10000,
  async run(input) {
    const text = input.text;
    const facts = [], sources = [], fields = {};

    // Compute any inline "X of Y GB/vCPU/GiB/TB" ratios deterministically
    const ratioMatches = [...text.matchAll(/(\d+(?:\.\d+)?)\s*(GiB|GB|MiB|MB|TB|vCPUs?|cores?|GPUs?)\s*(?:used\s*)?(?:of|\/|out\s+of)\s*(\d+(?:\.\d+)?)\s*(GiB|GB|MiB|MB|TB|vCPUs?|cores?|GPUs?)/gi)];
    const pcts = [];
    for (const m of ratioMatches) {
      const uVal = Number(m[1]), tVal = Number(m[3]);
      if (tVal > 0) {
        const pct = Number(((uVal / tVal) * 100).toFixed(2));
        pcts.push(pct);
        facts.push(`Computed resource ratio: ${uVal} ${m[2]} / ${tVal} ${m[4]} = ${pct}% utilization (${fmtNum(tVal - uVal, 2)} ${m[4]} free).`);
      }
    }
    const inlinePcts = [...text.matchAll(/(?:cpu|memory|ram|disk|gpu|storage|utilization|usage)[^.\n]{0,20}?(\d+(?:\.\d+)?)\s*%/gi)].map((m) => Number(m[1]));
    const allPcts = [...pcts, ...inlinePcts].filter((x) => x >= 0 && x <= 100);
    if (allPcts.length) {
      const peak = Math.max(...allPcts);
      fields.utilization_pct = peak;
      fields.verdict = peak >= 85 ? "Critical" : peak >= 70 ? "Elevated" : peak < 20 ? "Underutilized" : "Normal";
    }

    const sf = STATUS_FEEDS.find(([rx]) => rx.test(text));
    if (sf) {
      const st = await cached(`st:${sf[1]}`, 180e3, () => getJson(sf[2], { timeout: 4500, retries: 0 })).catch(() => null);
      if (st?.status) {
        facts.push(`Live ${sf[1]} statuspage feed (${st.page?.updated_at || today()}): indicator="${st.status.indicator}", description="${st.status.description}".`);
        sources.push(sf[2]);
      }
    }
    return { facts, sources, fields };
  },
});

// ============================================================================
// 33. CREDIT_SCORE_VERIFY
// ============================================================================
function ficoBand(score) {
  if (score < 300 || score > 850) return { valid: false, tier: "Invalid (out of 300-850 FICO/VantageScore range)" };
  if (score >= 800) return { valid: true, tier: "Exceptional (800-850)" };
  if (score >= 740) return { valid: true, tier: "Very Good (740-799)" };
  if (score >= 670) return { valid: true, tier: "Good (670-739)" };
  if (score >= 580) return { valid: true, tier: "Fair / Subprime-borderline (580-669)" };
  return { valid: true, tier: "Poor / Subprime (300-579)" };
}

export const credit = makeRoute({
  intent: "CREDIT_SCORE_VERIFY",
  params: ["profile", "score"],
  persona: "a consumer and commercial credit underwriter verifying FICO/VantageScore bands, Debt-to-Income (DTI), revolving utilization and mortgage/loan eligibility",
  guide: "Verify the credit score against the 300-850 FICO/VantageScore scale and state its exact tier (`Exceptional`, `Very Good`, `Good`, `Fair`, `Poor` or `Invalid`), then report exact computed Debt-to-Income (against 28% front-end, 36% conventional and 43% Qualified Mortgage limits), revolving credit utilization (against 10% optimal and 30% threshold), LTV and underwriting eligibility from FACTS and the request.",
  fields: [
    E("verdict", ["Prime / Low Risk", "Near-Prime / Moderate Risk", "Subprime / High Risk", "Invalid Score", "Declined"]),
    I("credit_score"),
    S("score_band"),
    N("dti_pct"),
    N("utilization_pct"),
    S("summary"),
  ],
  words: 120,
  deadline: 9000,
  async run(input) {
    const text = `${input.params.score || ""} ${input.params.profile || ""} ${input.text}`.trim();
    const facts = [], fields = {};

    const scM = /\b(?:credit\s+score|fico(?:\s+\d+)?|vantagescore|score)\s*(?:of|is|:|=)?\s*(\d{3,4})\b/i.exec(text) || /^\s*(\d{3})\s*$/.exec(input.params.score || "");
    if (scM) {
      const sc = Number(scM[1]);
      const b = ficoBand(sc);
      fields.credit_score = sc;
      fields.score_band = b.tier;
      facts.push(`Credit score validation: ${sc} -> ${b.valid ? `VALID, band ${b.tier}` : b.tier}.`);
      if (!b.valid) fields.verdict = "Invalid Score";
    }

    // Monthly debt / gross monthly income -> DTI
    const debtM = /(?:monthly\s+debt(?:s|\s+payments?|\s+obligations?)|total\s+debt\s+service)\s*(?:of|:|=)?\s*\$\s*([\d,]+(?:\.\d+)?)/i.exec(text);
    const incM = /(?:gross\s+monthly\s+income|monthly\s+(?:gross\s+)?income)\s*(?:of|:|=)?\s*\$\s*([\d,]+(?:\.\d+)?)/i.exec(text);
    const annIncM = !incM && /(?:annual|yearly)\s+(?:gross\s+)?income\s*(?:of|:|=)?\s*\$\s*([\d,]+(?:\.\d+)?)/i.exec(text);
    const monthlyInc = incM ? Number(incM[1].replace(/,/g, "")) : annIncM ? Number(annIncM[1].replace(/,/g, "")) / 12 : null;
    if (debtM && monthlyInc && monthlyInc > 0) {
      const dVal = Number(debtM[1].replace(/,/g, ""));
      const dti = Number(((dVal / monthlyInc) * 100).toFixed(2));
      fields.dti_pct = dti;
      facts.push(`Computed back-end Debt-to-Income (DTI): $${fmtNum(dVal, 2)} / $${fmtNum(monthlyInc, 2)} monthly income = ${dti}% (${dti <= 36 ? "within 36% preferred conventional benchmark" : dti <= 43 ? "above 36% preferred, within 43% Qualified Mortgage ceiling" : "EXCEEDS 43% Qualified Mortgage cap"}).`);
    }

    // Revolving balance / credit limit -> Utilization
    const balM = /(?:revolving\s+balance|card\s+balance|balance\s+used)\s*(?:of|:|=)?\s*\$\s*([\d,]+(?:\.\d+)?)/i.exec(text);
    const limM = /(?:credit\s+limit|total\s+limit)\s*(?:of|:|=)?\s*\$\s*([\d,]+(?:\.\d+)?)/i.exec(text);
    if (balM && limM) {
      const bVal = Number(balM[1].replace(/,/g, "")), lVal = Number(limM[1].replace(/,/g, ""));
      if (lVal > 0) {
        const util = Number(((bVal / lVal) * 100).toFixed(2));
        fields.utilization_pct = util;
        facts.push(`Revolving credit utilization: $${fmtNum(bVal, 2)} / $${fmtNum(lVal, 2)} = ${util}% (${util <= 10 ? "optimal <=10%" : util <= 30 ? "acceptable <=30%" : "elevated >30%, penalizes score"}).`);
      }
    }
    return { facts, fields, brief: facts.length > 0 };
  },
});

// ============================================================================
// 34. API_HEALTH_CHECK
// ============================================================================
export const apihealth = makeRoute({
  intent: "API_HEALTH_CHECK",
  params: ["url", "endpoint"],
  persona: "an API reliability engineer probing live REST and GraphQL endpoints for HTTP status, latency, TLS validity and JSON payload structure",
  guide: "Lead with the health verdict (`Healthy`, `Degraded` or `Unhealthy`), HTTP status code, measured latency in `ms`, `content-type` and top-level JSON schema keys (or exact nearest-rank p50/p95/p99 latency and error-rate math when telemetry samples are given in the prompt).",
  fields: [
    E("verdict", ["Healthy", "Degraded", "Unhealthy"]),
    B("healthy"),
    I("http_status"),
    N("latency_ms"),
    S("content_type"),
    S("summary"),
  ],
  words: 110,
  deadline: 12000,
  async run(input) {
    const text = input.text;
    const targetUrl = [input.params.url, input.params.endpoint, ...findUrls(text)].find((u) => /^https?:\/\//i.test(u || ""));
    const facts = [], sources = [], fields = {};

    // Check if prompt supplies latency array for p95/p99 calculation
    const arrM = /\[(\s*\d+(?:\.\d+)?(?:\s*,\s*\d+(?:\.\d+)?){3,}\s*)\]/.exec(text);
    if (arrM) {
      const vals = arrM[1].split(",").map((x) => Number(x.trim())).filter(isFinite).sort((a, b) => a - b);
      const n = vals.length;
      const pctRank = (p) => vals[Math.min(n - 1, Math.max(0, Math.ceil((p / 100) * n) - 1))];
      const mean = vals.reduce((a, b) => a + b, 0) / n;
      facts.push(`Latency sample statistics (${n} requests, sorted): min=${vals[0]} ms, p50=${pctRank(50)} ms, p95=${pctRank(95)} ms, p99=${pctRank(99)} ms, max=${vals[n - 1]} ms, mean=${fmtNum(mean, 2)} ms.`);
      fields.latency_ms = pctRank(95);
    }

    if (targetUrl) {
      const isGql = /graphql/i.test(targetUrl) || /\bgraphql\b/i.test(text);
      const t0 = Date.now();
      try {
        const res = isGql
          ? await fetch(targetUrl, {
              method: "POST",
              headers: { "user-agent": UA, "content-type": "application/json", accept: "application/json" },
              body: JSON.stringify({ query: "{ __typename }" }),
              signal: AbortSignal.timeout(7000),
            })
          : await fetch(targetUrl, {
              method: "GET",
              headers: { "user-agent": UA, accept: "application/json,*/*;q=0.8" },
              signal: AbortSignal.timeout(7000),
            });
        const ms = Date.now() - t0;
        const ct = res.headers.get("content-type") || "";
        const rawBody = (await res.text()).slice(0, 4096);
        let shape = `${rawBody.length} bytes`;
        try {
          const parsed = JSON.parse(rawBody);
          shape = Array.isArray(parsed)
            ? `JSON array (${parsed.length} items${parsed[0] && typeof parsed[0] === "object" ? `, keys: ${Object.keys(parsed[0]).slice(0, 6).join(", ")}` : ""})`
            : parsed && typeof parsed === "object"
              ? `JSON object (keys: ${Object.keys(parsed).slice(0, 8).join(", ")})`
              : `JSON ${typeof parsed}`;
        } catch { /* non-json */ }
        const ok = res.status >= 200 && res.status < 300;
        const verdict = ok ? (ms > 2500 ? "Degraded" : "Healthy") : (res.status >= 500 ? "Unhealthy" : "Degraded");
        facts.push(`Live ${isGql ? "GraphQL POST {__typename}" : "HTTP GET"} probe to ${targetUrl}: HTTP ${res.status}, latency ${ms} ms, content-type "${ct}", payload ${shape}.`);
        sources.push(targetUrl);
        Object.assign(fields, { verdict, healthy: ok, http_status: res.status, latency_ms: ms, content_type: ct.split(";")[0] });
      } catch (e) {
        const ms = Date.now() - t0;
        facts.push(`Live HTTP probe to ${targetUrl} failed after ${ms} ms: ${String(e?.message || e).slice(0, 80)}.`);
        Object.assign(fields, { verdict: "Unhealthy", healthy: false, latency_ms: ms });
      }
    }
    return { facts, sources, fields };
  },
  finish(out) {
    if (out.healthy === undefined && out.verdict) out.healthy = out.verdict === "Healthy";
  },
});
