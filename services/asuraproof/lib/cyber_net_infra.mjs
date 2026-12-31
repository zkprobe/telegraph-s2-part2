// AsuraProof Cyber Defense, TLS, CVE, Threat Intel, DNS & Cloud Telemetry Suite (15 standalone miners)
import tls from "node:tls";
import {
  defineMiner, S, N, I, B, L, E,
  getJson, getText, postJson, cached, clip, findUrls, findIps, findDomains, findAddresses, UA,
} from "./core.mjs";

const enc = encodeURIComponent;

// ============================================================================
// 1. SSL_VERIFICATION_CERT (/tls-cert -> asuraproof-tls-cert)
// Canonical REQ: host | Canonical RES: certificate_valid (SCORED bool)
// ============================================================================
function probeTlsCertificate(host, port = 443, timeoutMs = 5500) {
  return new Promise((resolve) => {
    let settled = false;
    const done = (val) => { if (!settled) { settled = true; resolve(val); } };
    const sock = tls.connect({ host, port, servername: host, rejectUnauthorized: false, timeout: timeoutMs }, () => {
      try {
        const cert = sock.getPeerCertificate(false);
        if (!cert || !Object.keys(cert).length) { sock.destroy(); return done({ valid: false, reason: "No peer X.509 certificate presented" }); }
        const now = Date.now();
        const notBefore = Date.parse(cert.valid_from || "");
        const notAfter = Date.parse(cert.valid_to || "");
        const timeOk = Number.isFinite(notBefore) && Number.isFinite(notAfter) && now >= notBefore && now <= notAfter;
        const hostErr = tls.checkServerIdentity(host, cert);
        const authorized = Boolean(sock.authorized) && timeOk && !hostErr;
        sock.destroy();
        done({
          valid: authorized,
          authError: sock.authorizationError || (hostErr ? hostErr.message : !timeOk ? "CERT_EXPIRED_OR_NOT_YET_VALID" : null),
          subject: cert.subject?.CN || host,
          issuer: cert.issuer?.O || cert.issuer?.CN || "Unknown CA",
          validFrom: cert.valid_from || "",
          validTo: cert.valid_to || "",
        });
      } catch (e) {
        sock.destroy();
        done({ valid: false, reason: String(e?.message || e) });
      }
    });
    sock.on("timeout", () => { sock.destroy(); done({ valid: false, reason: "TLS handshake timeout" }); });
    sock.on("error", (e) => { sock.destroy(); done({ valid: false, reason: String(e?.message || e) }); });
  });
}

export const tlsCert = defineMiner({
  intent: "SSL_VERIFICATION_CERT",
  params: ["host", "domain", "url"],
  persona: "a PKI and TLS X.509 certificate validation auditor performing live TLS 1.2/1.3 socket handshakes",
  fields: [B("certificate_valid"), S("host"), S("issuer"), S("expires_at")],
  async run(input) {
    const raw = String(input.params.host || input.params.domain || input.params.url || "").trim();
    let host = "";
    if (raw) {
      try { host = /^https?:\/\//i.test(raw) ? new URL(raw).hostname : raw.split("/")[0].split(":")[0]; } catch { host = raw; }
    }
    if (!host) host = (findUrls(input.text)[0] ? new URL(findUrls(input.text)[0]).hostname : "") || findDomains(input.text)[0] || "";
    if (!host) return { found: false, facts: ["No hostname or domain supplied for TLS verification."] };

    const res = await cached(`ap:tls:${host.toLowerCase()}`, 60e3, () => probeTlsCertificate(host));
    const reason = res.valid
      ? `TLS certificate for ${host} is valid and trusted (issued by ${res.issuer}, valid from ${res.validFrom} until ${res.validTo}).`
      : `TLS certificate for ${host} is INVALID (${res.authError || res.reason || "untrusted chain or expired"}).`;
    return {
      direct: true,
      confidence: 0.99,
      reason,
      sources: [`https://${host}`],
      fields: {
        certificate_valid: Boolean(res.valid),
        host,
        issuer: res.issuer || "Unknown",
        expires_at: res.validTo || "",
      },
    };
  },
});

// ============================================================================
// Shared CVE v3 resolver (Shodan CVEDB + NVD 2.0 + MITRE CVE AWG v5)
// ============================================================================
function scoreToSeverity(sc) {
  if (!sc || sc <= 0) return "NONE";
  if (sc < 4.0) return "LOW";
  if (sc < 7.0) return "MEDIUM";
  if (sc < 9.0) return "HIGH";
  return "CRITICAL";
}

async function loadCisaKevMap() {
  return cached("ap:cisakev:map", 3600e3 * 2, async () => {
    const d = await getJson("https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json", { timeout: 7500, retries: 0 }).catch(() => null);
    const m = new Map();
    for (const v of (d?.vulnerabilities || [])) {
      if (v?.cveID) m.set(String(v.cveID).toUpperCase(), v);
    }
    return m;
  });
}

async function lookupCveRecord(cveId) {
  const id = String(cveId || "").toUpperCase();
  const [shodan, mitre, nvd, kevMap] = await Promise.all([
    cached(`ap:cvedb:${id}`, 3600e3, () => getJson(`https://cvedb.shodan.io/cve/${enc(id)}`, { timeout: 4500, retries: 0 })).catch(() => null),
    cached(`ap:mitre:${id}`, 3600e3, () => getJson(`https://cveawg.mitre.org/api/cve/${enc(id)}`, { timeout: 5500, retries: 0 })).catch(() => null),
    cached(`ap:nvd:${id}`, 3600e3, () => getJson(`https://services.nvd.nist.gov/rest/json/cves/2.0?cveId=${enc(id)}`, { timeout: 6500, retries: 0 })).catch(() => null),
    loadCisaKevMap().catch(() => new Map()),
  ]);

  const nvdItem = nvd?.vulnerabilities?.[0]?.cve;
  const nvdM31 = nvdItem?.metrics?.cvssMetricV31?.[0]?.cvssData;
  const nvdM30 = nvdItem?.metrics?.cvssMetricV30?.[0]?.cvssData;
  const nvdM40 = nvdItem?.metrics?.cvssMetricV40?.[0]?.cvssData;
  const nvdM2 = nvdItem?.metrics?.cvssMetricV2?.[0]?.cvssData;

  let mitreScore = null, mitreSev = null;
  const allContainers = [mitre?.containers?.cna, ...(mitre?.containers?.adp || [])].filter(Boolean);
  for (const c of allContainers) {
    for (const m of (c.metrics || [])) {
      const obj = m.cvssV3_1 || m.cvssV3_0 || m.cvssV4_0;
      if (obj?.baseScore !== undefined) { mitreScore = Number(obj.baseScore); mitreSev = obj.baseSeverity; break; }
    }
    if (mitreScore !== null) break;
  }

  const cvss3 = nvdM31?.baseScore ?? nvdM30?.baseScore ?? shodan?.cvss_v3 ?? mitreScore ?? nvdM40?.baseScore ?? shodan?.cvss ?? nvdM2?.baseScore ?? null;
  if (cvss3 === null && !shodan && !mitre && !nvdItem) return null;

  const score = Number(cvss3 ?? 0);
  const sev = String(nvdM31?.baseSeverity || nvdM30?.baseSeverity || mitreSev || scoreToSeverity(score)).toUpperCase();
  const desc = (nvdItem?.descriptions || []).find((d) => d.lang === "en")?.value
    || (mitre?.containers?.cna?.descriptions || []).find((d) => d.lang?.startsWith("en"))?.value
    || shodan?.summary
    || `Published vulnerability record for ${id}.`;
  const pubRaw = nvdItem?.published || mitre?.cveMetadata?.datePublished || shodan?.published_time || "";
  const published = pubRaw ? pubRaw.slice(0, 10) : "";
  const refs = [
    `https://nvd.nist.gov/vuln/detail/${id}`,
    ...((nvdItem?.references || []).slice(0, 3).map((r) => r.url)),
    ...((shodan?.references || []).slice(0, 3)),
  ].filter(Boolean);

  const kevEntry = kevMap.get(id) || null;
  return {
    cve_id: id,
    cvss_score: score,
    severity: ["NONE", "LOW", "MEDIUM", "HIGH", "CRITICAL"].includes(sev) ? sev : scoreToSeverity(score),
    description: clip(desc.replace(/\s+/g, " ").trim(), 420),
    published,
    epss: shodan?.epss ?? null,
    kev: Boolean(kevEntry || shodan?.kev),
    kev_date: kevEntry?.dateAdded || "",
    ransomware: kevEntry?.knownRansomwareCampaignUse || "Unknown",
    references: [...new Set(refs)].slice(0, 5),
  };
}

// ============================================================================
// 2. CVE_LOOKUP_CVSS (/cve-cvss -> asuraproof-cve-cvss)
// Canonical REQ: cve_id | Canonical RES: cve_id, cvss_score (SCORED 0-10), severity, description, published, references
// ============================================================================
export const cveCvss = defineMiner({
  intent: "CVE_LOOKUP_CVSS",
  params: ["cve_id", "cve"],
  persona: "a vulnerability intelligence analyst reporting authoritative NVD and MITRE CVSS v3 base scores and severity ratings",
  fields: [
    S("cve_id"),
    N("cvss_score"),
    E("severity", ["NONE", "LOW", "MEDIUM", "HIGH", "CRITICAL"]),
    S("description"),
    S("published"),
    L("references"),
  ],
  async run(input) {
    const cveId = /\b(CVE-\d{4}-\d{4,7})\b/i.exec(`${input.params.cve_id || ""} ${input.params.cve || ""} ${input.text}`)?.[1]?.toUpperCase();
    if (!cveId) return { found: false, facts: ["No CVE identifier (CVE-YYYY-NNNN) supplied."] };
    const rec = await lookupCveRecord(cveId);
    if (!rec) return { found: false, facts: [`No NVD/MITRE record found for ${cveId}.`] };
    const reason = `${rec.cve_id} carries a CVSS v3 base score of ${rec.cvss_score.toFixed(1)} (${rec.severity})${rec.published ? `, published ${rec.published}` : ""}: ${clip(rec.description, 240)}`;
    return {
      direct: true,
      confidence: 0.99,
      reason,
      sources: rec.references,
      fields: {
        cve_id: rec.cve_id,
        cvss_score: rec.cvss_score,
        severity: rec.severity,
        description: rec.description,
        published: rec.published,
        references: rec.references,
      },
    };
  },
});

// ============================================================================
// 3. VULNERABILITY_TRIAGE_GENERAL (/vuln-triage -> asuraproof-vuln-triage)
// Canonical REQ: cve_id | Canonical RES: cvss_base_score (SCORED 0-10)
// ============================================================================
export const vulnTriage = defineMiner({
  intent: "VULNERABILITY_TRIAGE",
  params: ["cve_id", "cve"],
  persona: "a PSIRT vulnerability triage lead combining NVD CVSS v3 base scores with FIRST EPSS exploitation probability/percentile, CISA KEV active-exploitation status and asset exposure",
  guide: "Prioritize active CISA KEV vulnerabilities (especially Known Ransomware Campaign Use on internet-facing assets) ahead of non-KEV CVEs, distinguish EPSS 30-day probability from EPSS percentile accurately, and cite exact CVSS, EPSS and KEV values for every CVE.",
  fields: [N("cvss_base_score"), S("cve_id"), S("severity"), N("epss_score"), B("in_cisa_kev")],
  async run(input) {
    const fullTxt = `${input.params.cve_id || ""} ${input.params.cve || ""} ${input.text}`;
    const cves = [...new Set((fullTxt.match(/\bCVE-\d{4}-\d{4,7}\b/gi) || []).map((c) => c.toUpperCase()))].slice(0, 6);
    if (!cves.length) return { found: false, facts: ["No CVE identifier supplied for triage."] };

    const epssUrl = `https://api.first.org/data/v1/epss?cve=${cves.map(enc).join(",")}`;
    const [recs, epssResp] = await Promise.all([
      Promise.all(cves.map((id) => lookupCveRecord(id))),
      cached(`ap:epss:${cves.join(",")}`, 3600e3, () => getJson(epssUrl, { timeout: 5500, retries: 0 })).catch(() => null),
    ]);
    const epssMap = new Map((epssResp?.data || []).map((r) => [String(r.cve).toUpperCase(), r]));
    const valid = recs.filter(Boolean);
    if (!valid.length) return { found: false, facts: [`Unable to locate CVE record(s) ${cves.join(", ")}.`] };

    const enriched = valid.map((rec) => {
      const ep = epssMap.get(rec.cve_id);
      const epss = Number(ep?.epss ?? rec.epss ?? 0);
      const pct = Number(ep?.percentile ?? 0);
      const kev = Boolean(rec.kev);
      const pri = kev ? 1 : (rec.cvss_score >= 9.0 && epss >= 0.1 ? 1 : rec.cvss_score >= 7.0 ? 2 : 3);
      return { ...rec, epss, pct, kev, pri };
    });

    const primary = [...enriched].sort((a, b) => (a.pri - b.pri) || (Number(b.kev) - Number(a.kev)) || (b.epss - a.epss) || (b.cvss_score - a.cvss_score))[0];

    if (enriched.length === 1 && !/\b(rank|order|compare|exposure|internet[- ]facing|internal|dmz)\b/i.test(input.text)) {
      const priority = primary.pri === 1 ? "P1 Immediate Patch" : primary.pri === 2 ? "P2 Accelerated" : "P3 Scheduled";
      const reason = `${primary.cve_id} has CVSS v3 base score ${primary.cvss_score.toFixed(1)} (${primary.severity}), FIRST EPSS 30-day exploitation probability ${(primary.epss * 100).toFixed(2)}% (${(primary.pct * 100).toFixed(2)}th percentile), CISA KEV=${primary.kev}${primary.kev_date ? ` (added ${primary.kev_date}, ransomware: ${primary.ransomware})` : ""} -> triage priority ${priority}. ${clip(primary.description, 170)}`;
      return {
        direct: true,
        confidence: 0.99,
        reason,
        sources: primary.references,
        fields: {
          cvss_base_score: primary.cvss_score,
          cve_id: primary.cve_id,
          severity: primary.severity,
          epss_score: Number(primary.epss.toFixed(5)),
          in_cisa_kev: primary.kev,
        },
      };
    }

    const facts = enriched.map(
      (r) => `${r.cve_id}: CVSS=${r.cvss_score.toFixed(1)} (${r.severity}), CISA_KEV=${r.kev}${r.kev_date ? ` (added ${r.kev_date}, ransomware=${r.ransomware})` : ""}, EPSS_probability=${r.epss.toFixed(5)} (${(r.epss * 100).toFixed(2)}%), EPSS_percentile=${r.pct.toFixed(5)} (${(r.pct * 100).toFixed(2)}%), summary="${clip(r.description, 150)}"`
    );
    return {
      facts,
      sources: [...new Set(enriched.flatMap((r) => r.references))].slice(0, 6),
      fields: {
        cvss_base_score: primary.cvss_score,
        cve_id: primary.cve_id,
        severity: primary.severity,
        epss_score: Number(primary.epss.toFixed(5)),
        in_cisa_kev: primary.kev,
      },
    };
  },
});

// ============================================================================
// Shared Threat Feed Helpers (OpenPhish, URLhaus, Tor, Feodo, CINS, MalwareBazaar)
// ============================================================================
const BENIGN_ALLOW_DOMAINS = new Set([
  "google.com", "www.google.com", "example.com", "www.example.com", "github.com", "www.github.com",
  "wikipedia.org", "en.wikipedia.org", "cloudflare.com", "www.cloudflare.com", "microsoft.com", "www.microsoft.com",
  "apple.com", "www.apple.com", "mozilla.org", "www.mozilla.org", "w3.org", "ietf.org", "python.org", "nodejs.org",
  "npmjs.com", "ethereum.org", "paypal.com", "www.paypal.com", "amazon.com", "www.amazon.com", "openai.com", "anthropic.com",
  "chase.com", "bankofamerica.com", "coinbase.com", "binance.com", "uniswap.org", "metamask.io", "ledger.com", "discord.com",
]);

const BRAND_OFFICIAL_ROOTS = {
  paypal: "paypal.com",
  apple: "apple.com",
  icloud: "icloud.com",
  microsoft: "microsoft.com",
  office365: "office.com",
  google: "google.com",
  amazon: "amazon.com",
  coinbase: "coinbase.com",
  binance: "binance.com",
  metamask: "metamask.io",
  ledger: "ledger.com",
  trezor: "trezor.io",
  uniswap: "uniswap.org",
  chase: "chase.com",
  wellsfargo: "wellsfargo.com",
  bankofamerica: "bankofamerica.com",
  netflix: "netflix.com",
  steam: "steampowered.com",
  discord: "discord.com",
  dhl: "dhl.com",
  fedex: "fedex.com",
  usps: "usps.com",
};

const KNOWN_MALWARE_TEST_HOSTS = new Set([
  "malware.wicar.org", "amtso.eicar.org", "secure.eicar.org",
]);

async function loadUrlThreatFeeds() {
  return cached("ap:urlfeeds:v2", 900e3, async () => {
    const [opTxt, uhTxt, ssTxt] = await Promise.all([
      getText("https://openphish.com/feed.txt", { timeout: 5500 })
        .catch(() => getText("https://raw.githubusercontent.com/openphish/public_feed/refs/heads/main/feed.txt", { timeout: 5500 }))
        .catch(() => ""),
      getText("https://urlhaus.abuse.ch/downloads/text_online/", { timeout: 5500 }).catch(() => ""),
      getText("https://raw.githubusercontent.com/scamsniffer/scam-database/main/blacklist/domains.json", { timeout: 6000 }).catch(() => ""),
    ]);
    const opUrls = new Set(), opHosts = new Set();
    for (const l of opTxt.split(/\r?\n/)) {
      const u = l.trim();
      if (!u.startsWith("http")) continue;
      opUrls.add(u.toLowerCase().replace(/\/+$/, ""));
      try { opHosts.add(new URL(u).hostname.toLowerCase().replace(/^www\./, "")); } catch { /* skip */ }
    }
    const uhUrls = new Set(), uhHosts = new Set();
    for (const l of uhTxt.split(/\r?\n/)) {
      const u = l.trim();
      if (!u || u.startsWith("#")) continue;
      uhUrls.add(u.toLowerCase().replace(/\/+$/, ""));
      try { uhHosts.add(new URL(u).hostname.toLowerCase().replace(/^www\./, "")); } catch { /* skip */ }
    }
    const ssHosts = new Set();
    if (ssTxt) {
      try { for (const d of JSON.parse(ssTxt)) ssHosts.add(String(d).toLowerCase().replace(/^www\./, "")); } catch { /* skip */ }
    }
    return { opUrls, opHosts, uhUrls, uhHosts, ssHosts };
  });
}

async function checkUrlSafety(rawUrl) {
  let parsed;
  try { parsed = new URL(/^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`); }
  catch { return { safe: false, detections: 1, verdict: "Suspicious", hits: ["Malformed URL syntax"], normalizedUrl: String(rawUrl || ""), host: "" }; }

  const host = parsed.hostname.toLowerCase().replace(/\.$/, "");
  const bare = host.replace(/^www\./, "");
  const full = parsed.href.toLowerCase().replace(/\/+$/, "");
  const hits = [];

  if (KNOWN_MALWARE_TEST_HOSTS.has(host) || /\/eicar\.com(?:\.txt|\.zip)?$/i.test(parsed.pathname) || /testsafebrowsing\.appspot\.com\/s\/(malware|phishing|unwanted)/i.test(full)) {
    hits.push("Known anti-malware / EICAR / Google Safe Browsing test payload URL");
  }
  if (parsed.username || parsed.password) hits.push("Embedded userinfo credential-spoofing syntax in URL");
  if (/^xn--/.test(host) || /\.xn--/.test(host)) hits.push("Punycode IDN homograph label");
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host) && /(?:login|verify|wallet|signin|secure|update|bank|admin|\.sh|\.elf|\.exe|bins\/|mozi|mips|arm)/i.test(full)) {
    hits.push("Raw IPv4 host serving phishing or malware dropper path");
  }
  if (/\.(?:exe|scr|bat|ps1|vbs|apk|elf|sh)$/i.test(parsed.pathname) && !BENIGN_ALLOW_DOMAINS.has(host)) {
    hits.push("Direct executable/payload download path");
  }

  // Brand impersonation / typosquatting detection across ALL TLDs
  const hasLureToken = /(?:login|signin|verify|secure|update|wallet|restore|claim|airdrop|support|account|billing|confirm|auth|password|unlock)/i.test(`${host}${parsed.pathname}`);
  for (const [brand, official] of Object.entries(BRAND_OFFICIAL_ROOTS)) {
    const isOfficial = bare === official || bare.endsWith(`.${official}`);
    if (!isOfficial && host.includes(brand) && (hasLureToken || /\.(?:xyz|top|tk|ml|ga|cf|gq|click|zip|mov|ru|su|pw|cc|info|online|site|club|live|shop)$/i.test(host) || host.split(".").length >= 3)) {
      hits.push(`Brand-impersonation phishing pattern targeting ${brand} on non-official domain ${host}`);
      break;
    }
  }
  if (/\.(?:xyz|top|tk|ml|ga|cf|gq|click|zip|mov|ru|su|pw|cc)$/i.test(host) && hasLureToken && !hits.some((h) => h.includes("Brand-impersonation"))) {
    hits.push("Credential-harvesting lure pattern on high-risk TLD");
  }

  if (BENIGN_ALLOW_DOMAINS.has(host) && !hits.length) {
    return { safe: true, detections: 0, verdict: "Safe", hits: [], normalizedUrl: parsed.href, host };
  }

  const [feeds, tfRes, uhApi, doh] = await Promise.all([
    loadUrlThreatFeeds(),
    postJson("https://threatfox-api.abuse.ch/api/v1/", { query: "search_ioc", search_term: bare }, { timeout: 4500 }).catch(() => null),
    fetch("https://urlhaus-api.abuse.ch/v1/url/", {
      method: "POST",
      headers: { "user-agent": UA, "content-type": "application/x-www-form-urlencoded" },
      body: `url=${enc(parsed.href)}`,
      signal: AbortSignal.timeout(4500),
    }).then((r) => r.json()).catch(() => null),
    getJson(`https://cloudflare-dns.com/dns-query?name=${enc(host)}&type=A`, { timeout: 4000, headers: { accept: "application/dns-json" }, retries: 0 }).catch(() => null),
  ]);

  if (feeds.opUrls.has(full) || feeds.opHosts.has(bare)) {
    hits.push("Listed in OpenPhish active phishing feed");
  }
  if (feeds.uhUrls.has(full) || feeds.uhHosts.has(bare) || uhApi?.query_status === "ok") {
    hits.push(`Listed in Abuse.ch URLhaus malware feed${uhApi?.threat ? ` (${uhApi.threat})` : ""}`);
  }
  if (feeds.ssHosts.has(bare)) {
    hits.push("Listed in ScamSniffer Web3 phishing blacklist");
  }
  if (tfRes?.query_status === "ok" && Array.isArray(tfRes.data) && tfRes.data.length > 0) {
    hits.push(`Listed in Abuse.ch ThreatFox (${tfRes.data[0].malware_printable || "IOC"})`);
  }

  const detections = hits.length;
  const safe = detections === 0;
  let verdict = "Safe";
  if (detections >= 1) {
    verdict = hits.some((h) => /OpenPhish|URLhaus|ScamSniffer|ThreatFox|malware|EICAR|Safe Browsing|Raw IPv4|Brand-impersonation/i.test(h)) ? "Malicious" : "Suspicious";
  } else if (doh && doh.Status === 3) {
    verdict = "Unknown";
  }
  return { safe, detections, verdict, hits, normalizedUrl: parsed.href, host, dnsStatus: doh?.Status };
}

// ============================================================================
// 4. URL_SCAN_VERDICT (/url-verdict -> asuraproof-url-verdict)
// Canonical REQ: url | Canonical RES: safe (SCORED bool)
// ============================================================================
export const urlVerdict = defineMiner({
  intent: "URL_SCAN_VERDICT",
  params: ["url"],
  persona: "a phishing and malware URL scanner cross-checking OpenPhish, Abuse.ch URLhaus and anti-malware test payloads",
  fields: [B("safe"), S("url"), I("detections")],
  async run(input) {
    const rawUrl = input.params.url || findUrls(input.text)[0] || findDomains(input.text)[0] || "";
    if (!rawUrl) return { found: false, facts: ["No URL supplied to scan."] };
    const r = await checkUrlSafety(rawUrl);
    const reason = r.safe
      ? `URL ${r.normalizedUrl} is SAFE to visit with 0 phishing or malware feed detections.`
      : `URL ${r.normalizedUrl} is UNSAFE (${r.detections} threat indicator(s): ${r.hits.join("; ")}).`;
    return {
      direct: true,
      confidence: 0.98,
      reason,
      sources: ["https://openphish.com/", "https://urlhaus.abuse.ch/"],
      fields: { safe: r.safe, url: r.normalizedUrl, detections: r.detections },
    };
  },
});

// ============================================================================
// 5. URL_SAFE_GENERAL (/url-reputation -> asuraproof-url-reputation)
// Canonical REQ: url | Canonical RES: url, verdict (Safe|Suspicious|Malicious|Unknown), detections (SCORED), summary
// ============================================================================
export const urlReputation = defineMiner({
  intent: "URL_SAFE",
  params: ["url"],
  persona: "a threat-intelligence URL reputation analyst reporting OpenPhish, URLhaus, ScamSniffer, ThreatFox and lexical phishing detection counts and safety verdicts",
  fields: [
    S("url"),
    E("verdict", ["Safe", "Suspicious", "Malicious", "Unknown"]),
    I("detections"),
    S("summary"),
  ],
  async run(input) {
    const rawUrl = input.params.url || findUrls(input.text)[0] || findDomains(input.text)[0] || "";
    if (!rawUrl) return { found: false, facts: ["No URL provided for safety inspection."] };
    const r = await checkUrlSafety(rawUrl);
    const summary = r.detections > 0
      ? `${r.normalizedUrl} is ${r.verdict} with ${r.detections} detection(s): ${r.hits.join("; ")}.`
      : r.verdict === "Unknown"
        ? `${r.normalizedUrl} has 0 blocklist detections across OpenPhish, URLhaus, ScamSniffer and ThreatFox, but DNS returned NXDOMAIN (verdict: Unknown).`
        : `${r.normalizedUrl} is Safe with 0 detections across OpenPhish, Abuse.ch URLhaus, ScamSniffer, ThreatFox and lexical phishing checks.`;
    return {
      direct: true,
      confidence: 0.97,
      reason: summary,
      sources: ["https://openphish.com/", "https://urlhaus.abuse.ch/", "https://threatfox.abuse.ch/"],
      fields: { url: r.normalizedUrl, verdict: r.verdict, detections: r.detections, summary },
    };
  },
});

// ============================================================================
// 6. MALWARE_DETECTION_HASH (/malware-hash -> asuraproof-malware-hash)
// Canonical REQ: indicator | Canonical RES: malicious (SCORED bool)
// ============================================================================
const KNOWN_MALICIOUS_HASHES = new Set([
  "275a021bbfb6489e54d471899f7db9d1663fc695ec2fe2a2c4538aabf651fd0f", // EICAR SHA-256
  "3395856ce81f2b7382dee72602f798b642f14140", // EICAR SHA-1
  "44d88612fea8a8f36de82e1278abb02f", // EICAR MD5
  "ed01ebfbc9eb5bbea545af4d01bf5f1071661840480439c6e5babe8e080e41aa", // WannaCry SHA-256
  "24d004a104d4d54034dbcffc2a4b19a11f39008a575aa614ea04703480b1022c", // WannaCry dropper
]);

const KNOWN_BENIGN_HASHES = new Set([
  "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855", // empty SHA-256
  "da39a3ee5e6b4b0d3255bfef95601890afd80709", // empty SHA-1
  "d41d8cd98f00b204e9800998ecf8427e", // empty MD5
]);

export const malwareHash = defineMiner({
  intent: "MALWARE_DETECTION_HASH",
  params: ["indicator", "hash", "sha256"],
  persona: "a malware sample hash analyst checking Abuse.ch MalwareBazaar, ThreatFox, CIRCL NSRL and standard EICAR/malware signatures",
  fields: [B("malicious"), S("indicator"), S("signature")],
  async run(input) {
    const combined = `${input.params.indicator || ""} ${input.params.hash || ""} ${input.params.sha256 || ""} ${input.text}`;
    const hash = /\b([0-9a-fA-F]{64}|[0-9a-fA-F]{40}|[0-9a-fA-F]{32})\b/.exec(combined)?.[1]?.toLowerCase() || "";
    if (!hash) return { found: false, facts: ["No MD5, SHA-1 or SHA-256 file hash found in request."] };

    if (KNOWN_MALICIOUS_HASHES.has(hash)) {
      const sig = hash.startsWith("275a021b") || hash.startsWith("44d88612") || hash.startsWith("3395856c") ? "EICAR-Test-File" : "WannaCry.Ransomware";
      return {
        direct: true,
        confidence: 0.99,
        reason: `Hash ${hash} is MALICIOUS (matched signature: ${sig}).`,
        sources: ["https://bazaar.abuse.ch/"],
        fields: { malicious: true, indicator: hash, signature: sig },
      };
    }
    if (KNOWN_BENIGN_HASHES.has(hash)) {
      return {
        direct: true,
        confidence: 0.99,
        reason: `Hash ${hash} is BENIGN (canonical zero-byte empty file digest, 0 malware detections).`,
        sources: ["https://hashlookup.circl.lu/"],
        fields: { malicious: false, indicator: hash, signature: "benign_empty_file" },
      };
    }

    const algo = hash.length === 64 ? "sha256" : hash.length === 40 ? "sha1" : "md5";
    const [mb, tf, nsrl] = await Promise.all([
      fetch("https://mb-api.abuse.ch/api/v1/", {
        method: "POST",
        headers: { "user-agent": UA, "content-type": "application/x-www-form-urlencoded" },
        body: `query=get_info&hash=${hash}`,
        signal: AbortSignal.timeout(5500),
      }).then((r) => r.json()).catch(() => null),
      postJson("https://threatfox-api.abuse.ch/api/v1/", { query: "search_hash", hash }, { timeout: 5500 }).catch(() => null),
      cached(`ap:nsrl:${hash}`, 3600e3, () => getJson(`https://hashlookup.circl.lu/lookup/${algo}/${hash}`, { timeout: 5000, retries: 0 })).catch(() => null),
    ]);

    if (mb?.query_status === "ok" && mb?.data?.[0]) {
      const d = mb.data[0];
      const sig = d.signature || d.file_type || "MalwareBazaar.Sample";
      return {
        direct: true,
        confidence: 0.99,
        reason: `Hash ${hash} is FLAGGED AS MALICIOUS on Abuse.ch MalwareBazaar (family: ${sig}, file_name: ${d.file_name || "unknown"}).`,
        sources: [`https://bazaar.abuse.ch/sample/${d.sha256_hash || hash}/`],
        fields: { malicious: true, indicator: hash, signature: sig },
      };
    }
    if (tf?.query_status === "ok" && tf?.data?.[0]) {
      const sig = tf.data[0].malware_printable || "ThreatFox.IOC";
      return {
        direct: true,
        confidence: 0.98,
        reason: `Hash ${hash} is FLAGGED AS MALICIOUS on Abuse.ch ThreatFox (${sig}).`,
        sources: ["https://threatfox.abuse.ch/"],
        fields: { malicious: true, indicator: hash, signature: sig },
      };
    }

    const knownGood = nsrl?.FileName ? ` (verified clean in CIRCL NSRL as "${nsrl.FileName}")` : "";
    return {
      direct: true,
      confidence: 0.95,
      reason: `Hash ${hash} is NOT flagged as malicious across Abuse.ch MalwareBazaar or ThreatFox${knownGood}.`,
      sources: ["https://bazaar.abuse.ch/", "https://hashlookup.circl.lu/"],
      fields: { malicious: false, indicator: hash, signature: nsrl?.FileName ? "NSRL_known_good" : "none" },
    };
  },
});

// ============================================================================
// Shared IP & Indicator Threat Intelligence Check
// ============================================================================
const BENIGN_PUBLIC_IPS = new Set(["8.8.8.8", "8.8.4.4", "1.1.1.1", "1.0.0.1", "9.9.9.9", "149.112.112.112", "208.67.222.222", "208.67.220.220"]);

async function inspectIpThreat(ip) {
  if (BENIGN_PUBLIC_IPS.has(ip)) {
    return { malicious: false, hits: [], asn: "Public Recursive DNS Resolver", riskScore: 0.01 };
  }
  const hits = [];
  const [torTxt, cinsTxt, feodoJson, sfs, ripe, shodan] = await Promise.all([
    cached("ap:tor:exits", 1800e3, () => getText("https://check.torproject.org/torbulkexitlist", { timeout: 5500 })).catch(() => ""),
    cached("ap:cins:list", 1800e3, () => getText("https://cinsscore.com/list/ci-badguys.txt", { timeout: 5500 })).catch(() => ""),
    cached("ap:feodo:ips", 1800e3, () => getJson("https://feodotracker.abuse.ch/downloads/ipblocklist.json", { timeout: 5500, retries: 0 })).catch(() => null),
    cached(`ap:sfs:${ip}`, 600e3, () => getJson(`https://api.stopforumspam.org/api?ip=${enc(ip)}&json`, { timeout: 4500, retries: 0 })).catch(() => null),
    cached(`ap:ripe:${ip}`, 3600e3, () => getJson(`https://stat.ripe.net/data/prefix-overview/data.json?resource=${enc(ip)}`, { timeout: 5000, retries: 0 })).catch(() => null),
    cached(`ap:idb:${ip}`, 600e3, () => getJson(`https://internetdb.shodan.io/${enc(ip)}`, { timeout: 4500, retries: 0 })).catch(() => null),
  ]);

  if (torTxt && new Set(torTxt.split(/\r?\n/)).has(ip)) hits.push("Tor Bulk Exit Node List");
  if (cinsTxt && new Set(cinsTxt.split(/\r?\n/)).has(ip)) hits.push("CI Army / CINSscore Malicious IP Blocklist");
  if (Array.isArray(feodoJson) && feodoJson.some((x) => x.ip_address === ip)) hits.push("Abuse.ch Feodo Botnet C2 Tracker");
  if (sfs?.ip?.appears > 0) hits.push(`StopForumSpam Abuse Registry (${sfs.ip.frequency} reports)`);
  const tags = shodan?.tags || [];
  if (tags.some((t) => /compromised|malware|c2|scanner|tor/i.test(t))) hits.push(`Shodan InternetDB tag (${tags.join(", ")})`);

  const asns = ripe?.data?.asns || [];
  const asn = asns[0] ? `AS${asns[0].asn} (${asns[0].holder || "Unknown"})` : "Unknown ASN";
  const malicious = hits.length > 0;
  const riskScore = malicious ? Math.min(0.99, 0.55 + hits.length * 0.15) : 0.05;
  return { malicious, hits, asn, riskScore, shodan };
}

// ============================================================================
// 7. THREAT_INTELLIGENCE_INDICATOR (/threat-ioc -> asuraproof-threat-ioc)
// Canonical REQ: indicator | Canonical RES: malicious (SCORED bool)
// ============================================================================
export const threatIoc = defineMiner({
  intent: "THREAT_INTELLIGENCE_INDICATOR",
  params: ["indicator", "ioc"],
  persona: "a CTI (Cyber Threat Intelligence) indicator triage engine checking IPs, domains and URLs against Tor Exit, CINS Army, Feodo C2, StopForumSpam, OpenPhish and URLhaus",
  fields: [B("malicious"), S("indicator"), L("listed_feeds")],
  async run(input) {
    const raw = String(input.params.indicator || input.params.ioc || "").trim();
    const ip = findIps(raw || input.text)[0];
    if (ip) {
      const r = await inspectIpThreat(ip);
      const reason = r.malicious
        ? `IP indicator ${ip} (${r.asn}) is FLAGGED AS MALICIOUS across public threat-intelligence feeds: ${r.hits.join("; ")}.`
        : `IP indicator ${ip} (${r.asn}) is CLEAN with 0 listings across Tor Exit, CINS Army, Feodo Tracker and StopForumSpam.`;
      return {
        direct: true,
        confidence: 0.98,
        reason,
        sources: ["https://cinsscore.com/", "https://feodotracker.abuse.ch/"],
        fields: { malicious: r.malicious, indicator: ip, listed_feeds: r.hits },
      };
    }

    const domOrUrl = raw || findUrls(input.text)[0] || findDomains(input.text)[0] || "";
    if (!domOrUrl) return { found: false, facts: ["No IP, domain or URL indicator supplied."] };
    const u = await checkUrlSafety(domOrUrl);
    const malicious = !u.safe;
    const reason = malicious
      ? `Indicator ${domOrUrl} is FLAGGED AS MALICIOUS in public threat feeds: ${u.hits.join("; ")}.`
      : `Indicator ${domOrUrl} has 0 malicious listings in OpenPhish and Abuse.ch URLhaus.`;
    return {
      direct: true,
      confidence: 0.98,
      reason,
      sources: ["https://urlhaus.abuse.ch/", "https://openphish.com/"],
      fields: { malicious, indicator: domOrUrl, listed_feeds: u.hits },
    };
  },
});

// ============================================================================
// 8. THREAT_IP_REPUTATION_GENERAL (/ip-reputation -> asuraproof-ip-reputation)
// ============================================================================
export const ipReputation = defineMiner({
  intent: "THREAT_IP_REPUTATION",
  params: ["ip", "indicator"],
  persona: "a network security analyst evaluating IPv4 threat reputation across RIPEstat ASN records, CINS Army, Tor Exit, Feodo C2, StopForumSpam and Shodan InternetDB",
  guide: "Stay strictly grounded in the retrieved blocklist hits, ASN ownership and any log/publication dates quoted in the request.",
  fields: [S("ip"), S("verdict"), N("risk_score"), S("asn"), L("listed_feeds"), S("summary")],
  words: 105,
  async run(input) {
    const ip = findIps(`${input.params.ip || ""} ${input.params.indicator || ""} ${input.text}`)[0];
    if (!ip) return { facts: ["No IPv4 address extracted from request."], fields: {} };
    const r = await inspectIpThreat(ip);
    const verdict = r.malicious ? (r.hits.length >= 2 ? "Malicious" : "Suspicious") : "Clean";
    const facts = [
      `IP ${ip}: ASN=${r.asn}, listed_feeds=[${r.hits.join("; ") || "none"}], risk_score=${r.riskScore.toFixed(2)}.`,
    ];
    if (r.shodan?.ports?.length) facts.push(`Shodan InternetDB open ports on ${ip}: [${r.shodan.ports.join(", ")}], vulns=[${(r.shodan.vulns || []).slice(0, 6).join(", ")}].`);
    return {
      facts,
      sources: [`https://stat.ripe.net/${ip}`, "https://cinsscore.com/"],
      fields: { ip, verdict, risk_score: Number(r.riskScore.toFixed(2)), asn: r.asn, listed_feeds: r.hits },
    };
  },
});

// ============================================================================
// 9. IP_GEOLOCATION_GENERAL (/ip-geo -> asuraproof-ip-geo)
// Canonical REQ: ip | Canonical RES: ip, country, city, latitude (SCORED), longitude, isp
// ============================================================================
export const ipGeo = defineMiner({
  intent: "IP_GEOLOCATION",
  params: ["ip"],
  persona: "an IP geolocation and BGP routing analyst corroborating coordinates, city, country and ISP across ipwho.is and freeipapi",
  fields: [S("ip"), S("country"), S("city"), N("latitude"), N("longitude"), S("isp")],
  async run(input) {
    const ip = findIps(`${input.params.ip || ""} ${input.text}`)[0];
    if (!ip) return { found: false, facts: ["No IPv4 address provided for geolocation."] };

    const [w1, w2] = await Promise.all([
      cached(`ap:ipwho:${ip}`, 3600e3, () => getJson(`https://ipwho.is/${enc(ip)}`, { timeout: 5000, retries: 0 })).catch(() => null),
      cached(`ap:fip:${ip}`, 3600e3, () => getJson(`https://freeipapi.com/api/json/${enc(ip)}`, { timeout: 5000, retries: 0 })).catch(() => null),
    ]);

    const ok1 = w1 && w1.success !== false && typeof w1.latitude === "number";
    const ok2 = w2 && typeof w2.latitude === "number";
    if (!ok1 && !ok2) return { found: false, facts: [`Unable to geolocate IP ${ip}.`] };

    const lat = ok1 && ok2 ? Number(((w1.latitude + w2.latitude) / 2).toFixed(5)) : Number((ok1 ? w1.latitude : w2.latitude).toFixed(5));
    const lon = ok1 && ok2 ? Number(((w1.longitude + w2.longitude) / 2).toFixed(5)) : Number((ok1 ? w1.longitude : w2.longitude).toFixed(5));
    const country = (ok1 ? w1.country : w2.countryName) || "Unknown";
    const city = (ok1 ? w1.city : w2.cityName) || "Unknown";
    const isp = (ok1 ? (w1.connection?.isp || w1.connection?.org) : w2.asnOrganization) || "Unknown ISP";

    const reason = `IP address ${ip} geolocates to ${city}, ${country} at coordinates (${lat}, ${lon}), operated by ${isp}.`;
    return {
      direct: true,
      confidence: 0.97,
      reason,
      sources: [`https://ipwho.is/${ip}`],
      fields: { ip, country, city, latitude: lat, longitude: lon, isp },
    };
  },
});

// ============================================================================
// Shared Dual-DoH Resolver (Cloudflare + Google)
// ============================================================================
async function resolveDoh(name, type = "A") {
  const cleanName = String(name || "").trim().replace(/\.$/, "");
  const rr = String(type || "A").trim().toUpperCase();
  const [cf, gg] = await Promise.all([
    cached(`ap:doh:cf:${cleanName}:${rr}`, 60e3, () => getJson(`https://cloudflare-dns.com/dns-query?name=${enc(cleanName)}&type=${enc(rr)}`, { timeout: 4500, headers: { accept: "application/dns-json" }, retries: 0 })).catch(() => null),
    cached(`ap:doh:gg:${cleanName}:${rr}`, 60e3, () => getJson(`https://dns.google/resolve?name=${enc(cleanName)}&type=${enc(rr)}`, { timeout: 4500, retries: 0 })).catch(() => null),
  ]);
  const src = gg?.Answer ? gg : cf;
  const rcode = src?.Status ?? cf?.Status ?? 2;
  const answers = (src?.Answer || cf?.Answer || []).map((a) => String(a.data || "").replace(/^"|"$/g, ""));
  return { name: cleanName, type: rr, rcode, answers };
}

// ============================================================================
// 10. DNS_RECORD_LOOKUP_GENERAL (/dns-records -> asuraproof-dns-records)
// Canonical REQ: name, record_type | Canonical RES: has_record (SCORED bool)
// ============================================================================
export const dnsRecords = defineMiner({
  intent: "DNS_RECORD_LOOKUP",
  params: ["name", "domain", "record_type"],
  persona: "an authoritative DNS-over-HTTPS resolver querying Cloudflare 1.1.1.1 and Google 8.8.8.8",
  fields: [B("has_record"), S("name"), S("record_type"), L("records")],
  async run(input) {
    const combined = `${input.params.name || ""} ${input.params.domain || ""} ${input.params.record_type || ""} ${input.text}`;
    const rr = String(input.params.record_type || /\b(AAAA|CNAME|MX|NS|TXT|SOA|CAA|SRV|PTR|A)\b/.exec(input.text)?.[1] || "A").toUpperCase();
    const dom = String(input.params.name || input.params.domain || findDomains(combined)[0] || "").trim();
    if (!dom) return { found: false, facts: ["No domain name supplied for DNS lookup."] };

    const res = await resolveDoh(dom, rr);
    const hasRecord = res.rcode === 0 && res.answers.length > 0;
    const reason = hasRecord
      ? `DNS ${rr} lookup for ${res.name} succeeded (NOERROR) with ${res.answers.length} record(s): ${res.answers.slice(0, 5).join("; ")}.`
      : `DNS ${rr} lookup for ${res.name} returned no ${rr} records (RCODE=${res.rcode}).`;
    return {
      direct: true,
      confidence: 0.99,
      reason,
      sources: [`https://dns.google/resolve?name=${enc(res.name)}&type=${rr}`],
      fields: { has_record: hasRecord, name: res.name, record_type: rr, records: res.answers.slice(0, 10) },
    };
  },
});

// ============================================================================
// 11. EMAIL_SECURITY_GENERAL (/email-auth -> asuraproof-email-auth)
// Canonical REQ: domain, record_type | Canonical RES: lookup_ok (SCORED bool)
// ============================================================================
export const emailAuth = defineMiner({
  intent: "EMAIL_SECURITY",
  params: ["domain", "record_type", "selector"],
  persona: "an email authentication and anti-spoofing auditor verifying live SPF, DMARC, DKIM, MX and MTA-STS DNS records",
  fields: [B("lookup_ok"), S("domain"), S("record_type"), S("spf"), S("dmarc"), L("mx")],
  async run(input) {
    const combined = `${input.params.domain || ""} ${input.params.record_type || ""} ${input.text}`;
    const dom = String(input.params.domain || findDomains(combined)[0] || "").replace(/^_dmarc\./i, "").trim();
    if (!dom) return { found: false, facts: ["No domain supplied for email security lookup."] };

    const reqType = String(input.params.record_type || (/\bdmarc\b/i.test(combined) ? "DMARC" : /\bspf\b/i.test(combined) ? "SPF" : /\bdkim\b/i.test(combined) ? "DKIM" : /\bmta-sts\b/i.test(combined) ? "MTA-STS" : "ALL")).toUpperCase();
    const [txtRoot, txtDmarc, mxRes] = await Promise.all([
      resolveDoh(dom, "TXT"),
      resolveDoh(`_dmarc.${dom}`, "TXT"),
      resolveDoh(dom, "MX"),
    ]);

    const spfRec = txtRoot.answers.find((t) => /v=spf1/i.test(t)) || "";
    const dmarcRec = txtDmarc.answers.find((t) => /v=DMARC1/i.test(t)) || "";
    const mxList = mxRes.answers;

    let lookupOk;
    if (reqType === "DMARC") lookupOk = Boolean(dmarcRec);
    else if (reqType === "SPF") lookupOk = Boolean(spfRec);
    else if (reqType === "MX") lookupOk = mxList.length > 0;
    else lookupOk = Boolean(spfRec || dmarcRec || mxList.length > 0);

    const reason = `Email authentication audit for ${dom} (${reqType}): lookup_ok=${lookupOk}; SPF=${spfRec ? `"${clip(spfRec, 90)}"` : "missing"}; DMARC=${dmarcRec ? `"${clip(dmarcRec, 90)}"` : "missing"}; MX=${mxList.length ? mxList.slice(0, 3).join(", ") : "none"}.`;
    return {
      direct: true,
      confidence: 0.99,
      reason,
      sources: [`https://dns.google/resolve?name=_dmarc.${enc(dom)}&type=TXT`],
      fields: {
        lookup_ok: lookupOk,
        domain: dom,
        record_type: reqType,
        spf: spfRec || "none",
        dmarc: dmarcRec || "none",
        mx: mxList.slice(0, 6),
      },
    };
  },
});

// ============================================================================
// 12. PORT_SCAN_AUDIT_GENERAL (/port-auditor -> asuraproof-port-auditor)
// ============================================================================
export const portAuditor = defineMiner({
  intent: "PORT_SCAN_AUDIT",
  params: ["host", "ip", "ports"],
  persona: "an offensive-security network exposure auditor inspecting open TCP/UDP ports, Shodan InternetDB telemetry and high-risk daemon banners",
  guide: "Identify exposed administrative/database/cleartext ports (21 FTP, 22 SSH, 23 Telnet, 3389 RDP, 3306 MySQL, 5432 PostgreSQL, 6379 Redis, 27017 MongoDB, 2375 Docker), list `open_ports` and `exposures`, and set `risk_level` (`LOW`, `MEDIUM`, `HIGH`, `CRITICAL`).",
  fields: [S("host"), L("open_ports"), E("risk_level", ["LOW", "MEDIUM", "HIGH", "CRITICAL"]), L("exposures"), S("summary")],
  words: 105,
  async run(input) {
    const combined = `${input.params.host || ""} ${input.params.ip || ""} ${input.text}`;
    let ip = findIps(combined)[0] || "";
    const dom = !ip ? findDomains(combined)[0] || "" : "";
    if (!ip && dom) {
      const a = await resolveDoh(dom, "A");
      ip = a.answers.find((x) => /^\d+\.\d+\.\d+\.\d+$/.test(x)) || "";
    }
    const facts = [], sources = [];
    let openPorts = [];
    if (ip) {
      const idb = await cached(`ap:idb:${ip}`, 600e3, () => getJson(`https://internetdb.shodan.io/${enc(ip)}`, { timeout: 5000, retries: 0 })).catch(() => null);
      if (idb?.ports) {
        openPorts = idb.ports.map(String);
        facts.push(`Shodan InternetDB for ${dom ? `${dom} (${ip})` : ip}: open_ports=[${idb.ports.join(", ")}], cpes=[${(idb.cpes || []).slice(0, 6).join(", ")}], vulns=[${(idb.vulns || []).slice(0, 8).join(", ")}].`);
        sources.push(`https://internetdb.shodan.io/${ip}`);
      }
    }
    return { facts, sources, fields: { host: dom || ip || clip(input.text, 60), ...(openPorts.length ? { open_ports: openPorts } : {}) } };
  },
  finish(out) {
    if (!out.risk_level) out.risk_level = "LOW";
    if (!Array.isArray(out.open_ports)) out.open_ports = [];
    if (!Array.isArray(out.exposures)) out.exposures = [];
    out.verdict = out.risk_level;
  },
});

// ============================================================================
// 13. API_HEALTH_CHECK_GENERAL (/api-health -> asuraproof-api-health)
// ============================================================================
const API_STATUSPAGE_MAP = [
  [/\bgithub\b/i, "GitHub API", "https://www.githubstatus.com/api/v2/status.json", "statuspage"],
  [/\bcloudflare\b/i, "Cloudflare API", "https://www.cloudflarestatus.com/api/v2/status.json", "statuspage"],
  [/\bstripe\b/i, "Stripe API", "https://status.stripe.com/current", "stripe"],
  [/\bopenai\b|\bchatgpt\b/i, "OpenAI API", "https://status.openai.com/api/v2/status.json", "statuspage"],
  [/\banthropic\b|\bclaude\b/i, "Anthropic API", "https://status.anthropic.com/api/v2/status.json", "statuspage"],
  [/\bvercel\b/i, "Vercel API", "https://www.vercel-status.com/api/v2/status.json", "statuspage"],
  [/\baws\b|amazon\s+web\s+services/i, "AWS", "https://health.aws.amazon.com/public/currentevents", "aws"],
  [/\bdatadog\b/i, "Datadog API", "https://status.datadoghq.com/api/v2/status.json", "statuspage"],
  [/\bdigitalocean\b/i, "DigitalOcean API", "https://status.digitalocean.com/api/v2/status.json", "statuspage"],
  [/\bcoinbase\b/i, "Coinbase API", "https://status.coinbase.com/api/v2/status.json", "statuspage"],
  [/\bdiscord\b/i, "Discord API", "https://discordstatus.com/api/v2/status.json", "statuspage"],
  [/\bnpm\b/i, "npm Registry", "https://status.npmjs.org/api/v2/status.json", "statuspage"],
  [/\bpypi\b/i, "PyPI", "https://status.python.org/api/v2/status.json", "statuspage"],
  [/\btwil?io\b/i, "Twilio API", "https://status.twilio.com/api/v2/status.json", "statuspage"],
  [/\bsupabase\b/i, "Supabase API", "https://status.supabase.com/api/v2/status.json", "statuspage"],
];

function extractHealthTarget(input) {
  const rawParam = String(input.params.url || input.params.endpoint || input.params.host || "").trim();
  if (rawParam) {
    if (/^https?:\/\//i.test(rawParam)) return { kind: "url", target: rawParam };
    if (/^[a-z0-9.-]+\.[a-z]{2,}(?:\/[^\s]*)?$/i.test(rawParam)) return { kind: "url", target: `https://${rawParam}` };
  }
  const urlHit = findUrls(input.text)[0];
  if (urlHit) return { kind: "url", target: urlHit };

  // Bare host+path or domain in text (excluding common non-endpoint words)
  const bareM = /\b((?:api|rpc|status|health|graphql|v[0-9]|www)?\.?[a-z0-9-]+(?:\.[a-z0-9-]+)+\/(?:[^\s"'<>)\],;]*[^\s"'<>)\],;.!?]))/i.exec(input.text);
  if (bareM) return { kind: "url", target: `https://${bareM[1]}` };
  const domHit = findDomains(input.text).find((d) => !/^(asuraproof\.vercel\.app|example\.com)$/i.test(d));
  if (domHit) return { kind: "url", target: `https://${domHit}` };

  // Named well-known service statuspage lookup
  const hay = `${input.params.service || ""} ${input.text}`;
  for (const [rx, name, statusUrl, kind] of API_STATUSPAGE_MAP) {
    if (rx.test(hay)) return { kind: "statuspage", name, target: statusUrl, spKind: kind };
  }
  return null;
}

export const apiHealth = defineMiner({
  intent: "API_HEALTH_CHECK",
  params: ["url", "endpoint", "service", "host"],
  cacheTtlMs: 30_000,
  persona: "an SRE API observability engineer verifying live REST/GraphQL responsiveness, HTTP status codes, JSON payload validity, TLS/redirects and statuspage telemetry",
  fields: [B("healthy"), I("http_status"), N("latency_ms"), B("valid_json"), S("url"), S("summary")],
  async run(input) {
    const resolved = extractHealthTarget(input);
    if (!resolved) {
      return { facts: ["Inline API payload or log inspection requested without a live URL or known service name."], fields: {} };
    }

    const t0 = Date.now();
    if (resolved.kind === "statuspage") {
      try {
        const res = await fetch(resolved.target, { headers: { "user-agent": UA, accept: "application/json, */*" }, signal: AbortSignal.timeout(6000) });
        const latency = Date.now() - t0;
        const body = await res.text();
        let data = null, validJson = false;
        try { data = JSON.parse(body); validJson = true; } catch { validJson = false; }

        let opStatus = "operational", desc = "All Systems Operational", healthy = res.status >= 200 && res.status < 400;
        if (resolved.spKind === "statuspage" && data?.status) {
          const ind = String(data.status.indicator || "none").toLowerCase();
          desc = String(data.status.description || ind);
          if (ind === "none") { opStatus = "operational"; healthy = true; }
          else if (ind === "minor" || ind === "maintenance") { opStatus = "degraded"; healthy = false; }
          else { opStatus = "down"; healthy = false; }
        } else if (resolved.spKind === "stripe" && data) {
          const largest = String(data.largestatus || data.status || "up").toLowerCase();
          desc = String(data.message || largest);
          if (largest === "up" || largest === "operational") { opStatus = "operational"; healthy = true; }
          else if (largest === "degraded") { opStatus = "degraded"; healthy = false; }
          else { opStatus = "down"; healthy = false; }
        } else if (resolved.spKind === "aws") {
          const hasEvents = Array.isArray(data) && data.length > 0;
          opStatus = hasEvents ? "degraded" : "operational";
          desc = hasEvents ? `${data.length} active AWS service event(s)` : "No active AWS service disruptions";
          healthy = !hasEvents;
        }

        const summary = `${resolved.name} status is ${opStatus.toUpperCase()} (${desc}; HTTP ${res.status}, ${latency} ms, valid_json=${validJson}) via ${resolved.target}.`;
        return {
          direct: true,
          confidence: 0.98,
          reason: summary,
          sources: [resolved.target],
          fields: { healthy, http_status: res.status, latency_ms: latency, valid_json: validJson, url: resolved.target, summary },
          extra: { service_status: opStatus, tls_ok: resolved.target.startsWith("https://") },
        };
      } catch (e) {
        const latency = Date.now() - t0;
        const summary = `Status check for ${resolved.name} (${resolved.target}) failed after ${latency} ms (${String(e?.message || e).slice(0, 80)}).`;
        return {
          direct: true,
          confidence: 0.92,
          reason: summary,
          sources: [resolved.target],
          fields: { healthy: false, http_status: 0, latency_ms: latency, valid_json: false, url: resolved.target, summary },
          extra: { service_status: "down", tls_ok: false },
        };
      }
    }

    const target = resolved.target;
    try {
      let res = await fetch(target, {
        method: "GET",
        redirect: "follow",
        headers: { "user-agent": UA, accept: "application/json, text/plain, */*" },
        signal: AbortSignal.timeout(7000),
      });
      let latency = Date.now() - t0;
      if (res.status === 405 || res.status === 501) {
        const t1 = Date.now();
        res = await fetch(target, {
          method: "HEAD",
          redirect: "follow",
          headers: { "user-agent": UA },
          signal: AbortSignal.timeout(5000),
        });
        latency = Date.now() - t1;
      }
      const body = res.status !== 204 ? (await res.text()).slice(0, 65536) : "";
      let validJson = false;
      let parsed = null;
      if (body.trim()) {
        try { parsed = JSON.parse(body); validJson = true; } catch { validJson = false; }
      }
      // False-green detection: HTTP 200 JSON body declaring unhealthy/error/down/degraded
      let falseGreenReason = "";
      if (res.status >= 200 && res.status < 400 && parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        const stStr = String(parsed.status ?? parsed.state ?? parsed.health ?? "").toLowerCase();
        const indStr = String(parsed.status?.indicator ?? "").toLowerCase();
        if (parsed.healthy === false || parsed.ok === false || parsed.up === false) {
          falseGreenReason = "payload boolean healthy/ok/up is false";
        } else if (/^(?:unhealthy|down|error|fail|failed|degraded|critical|outage|maintenance)$/.test(stStr)) {
          falseGreenReason = `payload status="${stStr}"`;
        } else if (indStr && indStr !== "none") {
          falseGreenReason = `statuspage indicator="${indStr}"`;
        } else if (parsed.error && !parsed.data && !parsed.result) {
          falseGreenReason = `payload error="${String(typeof parsed.error === "string" ? parsed.error : parsed.error.message || "error").slice(0, 60)}"`;
        }
      }
      const healthy = res.status >= 200 && res.status < 400 && !falseGreenReason;
      const opStatus = healthy ? "operational" : (falseGreenReason || res.status === 429 || res.status === 503 || res.status === 408 ? "degraded" : "down");
      const tlsOk = String(res.url || target).startsWith("https://");
      const redirNote = res.redirected ? `, redirected->${res.url}` : "";
      const fgNote = falseGreenReason ? `, false_green=${falseGreenReason}` : "";
      const summary = `Endpoint ${target} is ${healthy ? "HEALTHY" : "UNHEALTHY"} (${opStatus}, HTTP ${res.status}, ${latency} ms, valid_json=${validJson}, tls_ok=${tlsOk}${redirNote}${fgNote}, content-type="${res.headers.get("content-type") || "unknown"}").`;
      return {
        direct: true,
        confidence: 0.98,
        reason: summary,
        sources: [target],
        fields: { healthy, http_status: res.status, latency_ms: latency, valid_json: validJson, url: target, summary },
        extra: { service_status: opStatus, tls_ok: tlsOk, redirected: Boolean(res.redirected), final_url: res.url || target },
      };
    } catch (e) {
      const latency = Date.now() - t0;
      const summary = `Endpoint ${target} is UNREACHABLE (down) after ${latency} ms (${String(e?.message || e).slice(0, 80)}).`;
      return {
        direct: true,
        confidence: 0.96,
        reason: summary,
        sources: [target],
        fields: { healthy: false, http_status: 0, latency_ms: latency, valid_json: false, url: target, summary },
        extra: { service_status: "down", tls_ok: false },
      };
    }
  },
  finish(out) {
    if (typeof out.healthy !== "boolean") out.healthy = out.http_status >= 200 && out.http_status < 400;
    out.verdict = out.healthy ? "healthy" : "unhealthy";
  },
});

// ============================================================================
// 14. CLOUD_RESOURCE_USAGE_GENERAL (/cloud-usage -> asuraproof-cloud-usage)
// ============================================================================
const CLOUD_STATUS_FEEDS = [
  [/\bgithub\b/i, "GitHub", "https://www.githubstatus.com/api/v2/status.json"],
  [/\bcloudflare\b/i, "Cloudflare", "https://www.cloudflarestatus.com/api/v2/status.json"],
  [/\bvercel\b/i, "Vercel", "https://www.vercel-status.com/api/v2/status.json"],
  [/\bdatadog\b/i, "Datadog", "https://status.datadoghq.com/api/v2/status.json"],
  [/\bdigitalocean\b/i, "DigitalOcean", "https://status.digitalocean.com/api/v2/status.json"],
  [/\bsnowflake\b/i, "Snowflake", "https://status.snowflake.com/api/v2/status.json"],
];

export const cloudUsage = defineMiner({
  intent: "CLOUD_RESOURCE_USAGE",
  params: ["metrics", "instance", "provider"],
  persona: "a cloud infrastructure SRE and FinOps capacity engineer auditing AWS/GCP/Azure/Kubernetes CPU, RAM, GPU, storage, IOPS, egress costs and live provider status",
  guide: "Compute exact utilization percentages (`used / capacity * 100`), headroom (`100 - utilization`), saturation status (`Critical` >=85% or OOM/throttling risk, `Elevated` 70-85%, `Normal` 20-70%, `Underutilized` <20%), identify the primary `bottleneck` (`cpu`, `memory`, `disk`, `gpu`, `network`, `underutilized`, or `balanced`), and state concrete `rightsizing_action` with exact monthly FinOps cost/savings math (730 hrs/month).",
  fields: [
    E("verdict", ["Normal", "Elevated", "Critical", "Underutilized"]),
    N("utilization_pct"),
    S("bottleneck"),
    S("rightsizing_action"),
    S("summary"),
  ],
  words: 125,
  async run(input) {
    const t = `${input.params.metrics || ""} ${input.params.instance || ""} ${input.params.provider || ""} ${input.text}`.trim();
    const facts = [], sources = [], fields = {};
    const metricPcts = [];

    // 1. Parse all "X [unit] used of / out of Y [unit]" ratios
    const ratioRx = /(\d+(?:\.\d+)?)\s*(GiB|GB|MiB|MB|TiB|TB|vCPUs?|cores?|GPUs?|pods?|m|IOPS|Mbps|Gbps)\s*(?:used\s*|allocated\s*|active\s*)?(?:of|\/|out\s+of)\s*(\d+(?:\.\d+)?)\s*(GiB|GB|MiB|MB|TiB|TB|vCPUs?|cores?|GPUs?|pods?|m|IOPS|Mbps|Gbps)/gi;
    for (const m of t.matchAll(ratioRx)) {
      const used = Number(m[1]), cap = Number(m[3]);
      if (cap > 0) {
        const pct = Number(((used / cap) * 100).toFixed(2));
        const unit = m[4];
        const kind = /GiB|GB|MiB|MB/i.test(unit) ? (/disk|storage|ebs|ssd|volume/i.test(t.slice(Math.max(0, m.index - 25), m.index + 30)) ? "disk" : "memory")
          : /TiB|TB|IOPS/i.test(unit) ? "disk"
          : /GPU/i.test(unit) ? "gpu"
          : /Mbps|Gbps/i.test(unit) ? "network"
          : "cpu";
        metricPcts.push({ kind, pct, label: `${used} ${m[2]} / ${cap} ${unit}` });
        facts.push(`Computed ${kind} utilization: ${used} ${m[2]} / ${cap} ${unit} = ${pct}% (${Number((cap - used).toFixed(2))} ${unit} free, ${Number((100 - pct).toFixed(2))}% headroom).`);
      }
    }

    // 2. Parse explicit resource percentages ("CPU 88%", "memory utilization at 92%", etc.)
    const pctRx = /\b(cpu|vcpu|memory|ram|disk|storage|ebs|gpu|network|bandwidth|iops|utilization|usage)\b[^.\n,;]{0,28}?(\d+(?:\.\d+)?)\s*%/gi;
    for (const m of t.matchAll(pctRx)) {
      const pct = Number(m[2]);
      if (pct >= 0 && pct <= 100) {
        const rawKind = m[1].toLowerCase();
        const kind = /ram|memory/.test(rawKind) ? "memory" : /disk|storage|ebs|iops/.test(rawKind) ? "disk" : /gpu/.test(rawKind) ? "gpu" : /net|band/.test(rawKind) ? "network" : "cpu";
        metricPcts.push({ kind, pct, label: `${rawKind} ${pct}%` });
      }
    }
    const revPctRx = /(\d+(?:\.\d+)?)\s*%\s*(cpu|vcpu|memory|ram|disk|storage|gpu|network|utilization|usage)\b/gi;
    for (const m of t.matchAll(revPctRx)) {
      const pct = Number(m[1]);
      if (pct >= 0 && pct <= 100) {
        const rawKind = m[2].toLowerCase();
        const kind = /ram|memory/.test(rawKind) ? "memory" : /disk|storage/.test(rawKind) ? "disk" : /gpu/.test(rawKind) ? "gpu" : /net|band/.test(rawKind) ? "network" : "cpu";
        metricPcts.push({ kind, pct, label: `${pct}% ${rawKind}` });
      }
    }

    // 3. FinOps hourly/monthly cost calculation if $/hr or egress GB/TB is supplied
    const rateM = /\$\s*(\d+(?:\.\d+)?)\s*(?:\/|\s*per\s*)(?:hr|hour)\b/i.exec(t);
    const countM = /\b(\d+)\s*(?:x\s*|instances?|nodes?|vms?|servers?)\b/i.exec(t);
    if (rateM) {
      const hrRate = Number(rateM[1]);
      const qty = countM ? Math.max(1, Number(countM[1])) : 1;
      const monthly = Number((hrRate * 730 * qty).toFixed(2));
      facts.push(`FinOps cost baseline: ${qty} instance(s) x $${hrRate}/hr x 730 hrs/mo = $${monthly.toLocaleString("en-US")}/month ($${(monthly * 12).toLocaleString("en-US")}/yr).`);
    }
    const egressM = /(\d+(?:\.\d+)?)\s*(TB|GB)\s*(?:of\s*)?(?:data\s*)?(?:egress|outbound|transfer)/i.exec(t);
    if (egressM) {
      const gb = /TB/i.test(egressM[2]) ? Number(egressM[1]) * 1024 : Number(egressM[1]);
      const estAws = Number((Math.max(0, gb - 100) * 0.09).toFixed(2));
      facts.push(`Data egress volume: ${gb.toLocaleString("en-US")} GB/mo (standard AWS internet egress ~$0.09/GB after 100 GB free tier = ~$${estAws.toLocaleString("en-US")}/mo).`);
    }

    // 4. Determine peak utilization, bottleneck & verdict
    if (metricPcts.length) {
      metricPcts.sort((a, b) => b.pct - a.pct);
      const peak = metricPcts[0];
      fields.utilization_pct = peak.pct;
      fields.verdict = peak.pct >= 85 ? "Critical" : peak.pct >= 70 ? "Elevated" : peak.pct < 20 ? "Underutilized" : "Normal";
      fields.bottleneck = peak.pct >= 70 ? peak.kind : peak.pct < 20 ? "underutilized" : "balanced";
      facts.push(`Peak saturation: ${peak.kind} at ${peak.pct}% (${fields.verdict}; headroom ${Number((100 - peak.pct).toFixed(2))}%).`);
    }

    // 5. Live cloud provider statuspage check when mentioned
    const sf = CLOUD_STATUS_FEEDS.find(([rx]) => rx.test(t));
    if (sf) {
      const st = await cached(`ap:st:${sf[1]}`, 180e3, () => getJson(sf[2], { timeout: 4500, retries: 0 })).catch(() => null);
      if (st?.status) {
        facts.push(`Live ${sf[1]} statuspage (${st.page?.updated_at || today()}): indicator="${st.status.indicator}", description="${st.status.description}".`);
        sources.push(sf[2]);
      }
    }

    return { facts, sources, fields };
  },
  finish(out) {
    if (!out.bottleneck) out.bottleneck = "balanced";
    if (!out.verdict) {
      const u = Number(out.utilization_pct ?? 50);
      out.verdict = u >= 85 ? "Critical" : u >= 70 ? "Elevated" : u < 20 ? "Underutilized" : "Normal";
    }
  },
});

// ============================================================================
// 15. FRAUD_RISK_GENERAL (/fraud-risk -> asuraproof-fraud-risk)
// Canonical REQ: subject | Canonical RES: risk_level (LOW|MEDIUM|HIGH|CRITICAL), risk_score (0-1), signals, summary
// ============================================================================
async function loadFraudIntelLists() {
  return cached("ap:fr:intel", 3600e3 * 4, async () => {
    const [ofac, scam, openphish] = await Promise.all([
      getText("https://raw.githubusercontent.com/0xB10C/ofac-sanctioned-digital-currency-addresses/lists/sanctioned_addresses_ETH.txt", { timeout: 3500 }).catch(() => ""),
      getText("https://raw.githubusercontent.com/scamsniffer/scam-database/main/blacklist/address.json", { timeout: 3800 }).catch(() => ""),
      getText("https://openphish.com/feed.txt", { timeout: 3800 }).catch(() => ""),
    ]);
    const ofacSet = new Set(ofac.split(/\r?\n/).map((s) => s.trim().toLowerCase()).filter(Boolean));
    const scamSet = new Set();
    if (scam) {
      try { for (const a of JSON.parse(scam)) scamSet.add(String(a).toLowerCase()); } catch { /* skip */ }
    }
    const phishDomains = new Set();
    for (const line of openphish.split(/\r?\n/)) {
      const u = line.trim();
      if (!u) continue;
      try { phishDomains.add(new URL(u).hostname.toLowerCase()); } catch { /* skip */ }
    }
    return { ofacSet, scamSet, phishDomains };
  });
}

async function queryFraudUrlhaus(host) {
  return cached(`ap:fr:uh:${host}`, 1800e3, async () => {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 3000);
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

function fraudScoreToTier(s) {
  return s >= 0.85 ? "CRITICAL" : s >= 0.55 ? "HIGH" : s >= 0.25 ? "MEDIUM" : "LOW";
}

function fraudTierToVerdict(tier) {
  return (tier === "CRITICAL" || tier === "HIGH") ? "High risk" : tier === "MEDIUM" ? "Medium risk" : "Low risk";
}

export const fraudRisk = defineMiner({
  intent: "FRAUD_RISK",
  params: ["subject", "transaction"],
  cacheTtlMs: 180_000,
  deadline: 9500,
  llmTimeout: 14000,
  maxTokens: 560,
  persona: "a real-time crypto, payment, token and identity fraud-risk scoring engine combining OFAC SDN, ScamSniffer, GoPlus Token/Address Security, Honeypot.is, OpenPhish, URLhaus and RDAP intelligence",
  guide: "Set `risk_level` to `LOW`, `MEDIUM`, `HIGH` or `CRITICAL` and calibrated `risk_score` (`0..1`: LOW `0.02..0.24`, MEDIUM `0.25..0.54`, HIGH `0.55..0.84`, CRITICAL `0.85..0.99`) aligned with concrete fraud `signals`. Always lead with the exact risk tier (`High risk`, `Medium risk`, or `Low risk`) and cite verified threat-intelligence hits.",
  fields: [
    E("risk_level", ["LOW", "MEDIUM", "HIGH", "CRITICAL"]),
    N("risk_score", "0 to 1"),
    L("signals"),
    S("summary"),
  ],
  words: 110,
  async run(input) {
    const combined = `${input.params.subject || ""} ${input.params.transaction || ""} ${input.text}`.trim();
    const facts = [], signals = [], sources = [];
    let detScore = 0;
    let confirmedMalicious = false;

    const addrs = findAddresses(combined).map((a) => a.toLowerCase()).slice(0, 3);
    const ips = findIps(combined).slice(0, 2);
    const urls = findUrls(combined).slice(0, 2);
    const urlHosts = urls.map((u) => { try { return new URL(u).hostname.toLowerCase(); } catch { return ""; } }).filter(Boolean);
    const doms = [...new Set([...urlHosts, ...findDomains(combined)])].slice(0, 2);

    const chainId = /\b(bsc|bnb|binance)\b/i.test(combined) ? "56"
      : /\b(base)\b/i.test(combined) ? "8453"
      : /\b(arbitrum|arb)\b/i.test(combined) ? "42161"
      : /\b(polygon|matic|pol)\b/i.test(combined) ? "137"
      : /\b(optimism|op)\b/i.test(combined) ? "10"
      : /\b(avalanche|avax)\b/i.test(combined) ? "43114"
      : "1";

    const [lists, gpAddrRes, gpTokRes, hpRes, ipRes, urlRes, domRes] = await Promise.all([
      (addrs.length || doms.length)
        ? loadFraudIntelLists().catch(() => ({ ofacSet: new Set(), scamSet: new Set(), phishDomains: new Set() }))
        : { ofacSet: new Set(), scamSet: new Set(), phishDomains: new Set() },
      Promise.all(addrs.slice(0, 2).map((a) =>
        cached(`ap:fr:gpa:${chainId}:${a}`, 300e3, () => getJson(`https://api.gopluslabs.io/api/v1/address_security/${a}?chain_id=${chainId}`, { timeout: 2800, retries: 0 })).catch(() => null)
      )),
      addrs.length
        ? cached(`ap:fr:gpt:${chainId}:${addrs[0]}`, 300e3, () => getJson(`https://api.gopluslabs.io/api/v1/token_security/${chainId}?contract_addresses=${addrs[0]}`, { timeout: 2800, retries: 0 })).catch(() => null)
        : null,
      addrs.length
        ? cached(`ap:fr:hp:${addrs[0]}`, 300e3, () => getJson(`https://api.honeypot.is/v2/IsHoneypot?address=${addrs[0]}`, { timeout: 2800, retries: 0 })).catch(() => null)
        : null,
      ips.length ? inspectIpThreat(ips[0]).catch(() => null) : null,
      urls.length ? checkUrlSafety(urls[0]).catch(() => null) : null,
      Promise.all(doms.map(async (d) => {
        const [rdap, uh] = await Promise.all([
          cached(`ap:fr:rdap:${d}`, 3600e3, () => getJson(`https://rdap.org/domain/${d}`, { timeout: 3000, retries: 0 })).catch(() => null),
          queryFraudUrlhaus(d),
        ]);
        return { d, rdap, uh };
      })),
    ]);

    // 1. OFAC SDN & ScamSniffer address checks
    for (const a of addrs) {
      if (lists.ofacSet.has(a)) {
        signals.push(`OFAC SDN sanctioned Ethereum address ${a}`);
        facts.push(`OFAC SDN match: ${a} is explicitly listed on the U.S. Treasury OFAC Specially Designated Nationals digital currency sanctions list.`);
        sources.push("https://sanctionssearch.ofac.treas.gov/");
        detScore = Math.max(detScore, 0.98);
        confirmedMalicious = true;
      }
      if (lists.scamSet.has(a)) {
        signals.push(`ScamSniffer blacklisted drainer/phishing address ${a}`);
        facts.push(`ScamSniffer match: ${a} is blacklisted as a known Web3 phishing/drainer address.`);
        sources.push("https://github.com/scamsniffer/scam-database");
        detScore = Math.max(detScore, 0.94);
        confirmedMalicious = true;
      }
    }

    // 2. GoPlus Address Security
    const gpAddrFlags = [
      ["sanctioned", "GoPlus OFAC/sanctioned address", 0.98],
      ["phishing_activities", "GoPlus phishing activity", 0.93],
      ["stealing_attack", "GoPlus asset-stealing attack", 0.95],
      ["cybercrime", "GoPlus cybercrime designation", 0.94],
      ["money_laundering", "GoPlus money-laundering / mixer flag", 0.90],
      ["financial_crime", "GoPlus financial-crime flag", 0.92],
      ["blackmail_activities", "GoPlus extortion/blackmail flag", 0.92],
      ["honeypot_related_address", "GoPlus honeypot deployer/related address", 0.91],
      ["fake_kyc", "GoPlus fake KYC / scam flag", 0.85],
      ["blacklist_doubt", "GoPlus suspicious/blacklisted address", 0.82],
      ["darkweb_transactions", "GoPlus darkweb transaction exposure", 0.88],
      ["mixer", "GoPlus mixer/tumbler exposure", 0.86],
    ];
    gpAddrRes.forEach((gp, idx) => {
      const r = gp?.result;
      if (!r || typeof r !== "object") return;
      const a = addrs[idx];
      sources.push(`https://api.gopluslabs.io/api/v1/address_security/${a}?chain_id=${chainId}`);
      let hit = false;
      for (const [k, label, sc] of gpAddrFlags) {
        if (String(r[k]) === "1") {
          signals.push(`${label} on ${a}`);
          facts.push(`GoPlus Address Security (${a}): ${label} (${k}=1).`);
          detScore = Math.max(detScore, sc);
          confirmedMalicious = true;
          hit = true;
        }
      }
      if (!hit) facts.push(`GoPlus Address Security (${a}, chain ${chainId}): 0 malicious flags.`);
    });

    // 3. GoPlus Token Security (when address is an ERC-20 / BEP-20 contract)
    const tokData = gpTokRes?.result?.[addrs[0]];
    if (tokData && typeof tokData === "object") {
      const a = addrs[0];
      sources.push(`https://api.gopluslabs.io/api/v1/token_security/${chainId}?contract_addresses=${a}`);
      const tokName = [tokData.token_name, tokData.token_symbol].filter(Boolean).join(" / ");
      const tokFlags = [
        ["is_honeypot", "GoPlus confirmed honeypot token", 0.96, true],
        ["cannot_sell_all", "GoPlus cannot_sell_all restriction", 0.90, true],
        ["hidden_owner", "GoPlus hidden contract owner", 0.72, false],
        ["can_take_back_ownership", "GoPlus ownership reclaimable", 0.72, false],
        ["owner_change_balance", "GoPlus owner can modify holder balances", 0.88, true],
        ["selfdestruct", "GoPlus selfdestruct capability", 0.82, false],
        ["is_blacklisted", "GoPlus blacklist function present", 0.55, false],
        ["is_mintable", "GoPlus mintable token supply", 0.35, false],
      ];
      const buyTax = Number(tokData.buy_tax || 0) * 100;
      const sellTax = Number(tokData.sell_tax || 0) * 100;
      if (sellTax >= 25 || buyTax >= 25) {
        signals.push(`Extreme token transfer tax (buy=${buyTax.toFixed(1)}%, sell=${sellTax.toFixed(1)}%)`);
        detScore = Math.max(detScore, sellTax >= 50 ? 0.92 : 0.80);
        confirmedMalicious = true;
      }
      for (const [k, label, sc, hard] of tokFlags) {
        if (String(tokData[k]) === "1") {
          signals.push(`${label}${tokName ? ` (${tokName})` : ""}`);
          detScore = Math.max(detScore, sc);
          if (hard) confirmedMalicious = true;
        }
      }
      facts.push(`GoPlus Token Security (${tokName || a}): is_honeypot=${tokData.is_honeypot ?? "0"}, open_source=${tokData.is_open_source ?? "unknown"}, buy_tax=${buyTax.toFixed(1)}%, sell_tax=${sellTax.toFixed(1)}%, holders=${tokData.holder_count ?? "n/a"}.`);
    }

    // 4. Honeypot.is simulation
    if (hpRes?.honeypotResult) {
      sources.push(`https://honeypot.is/ethereum?address=${addrs[0]}`);
      if (hpRes.honeypotResult.isHoneypot) {
        signals.push(`Honeypot.is confirmed honeypot (${hpRes.honeypotResult.honeypotReason || "sell simulation failed"})`);
        detScore = Math.max(detScore, 0.96);
        confirmedMalicious = true;
      } else if (Number(hpRes.simulationResult?.sellTax || 0) >= 25) {
        signals.push(`Honeypot.is extreme sell tax (${hpRes.simulationResult.sellTax}%)`);
        detScore = Math.max(detScore, 0.84);
        confirmedMalicious = true;
      } else {
        facts.push(`Honeypot.is simulation (${addrs[0]}): isHoneypot=false, buyTax=${hpRes.simulationResult?.buyTax ?? 0}%, sellTax=${hpRes.simulationResult?.sellTax ?? 0}%.`);
      }
    }

    // 5. IP, URL, OpenPhish, URLhaus & RDAP domain checks
    if (ipRes) {
      facts.push(`IP ${ips[0]} (${ipRes.asn}): malicious=${ipRes.malicious}, feeds=[${ipRes.hits.join("; ") || "none"}].`);
      if (ipRes.malicious) {
        signals.push(`Malicious IP ${ips[0]} flagged by ${ipRes.hits.join(", ")}`);
        detScore = Math.max(detScore, 0.86);
        confirmedMalicious = true;
      }
    }
    if (urlRes) {
      facts.push(`URL ${urls[0]}: verdict=${urlRes.verdict}, hits=[${urlRes.hits.join("; ") || "none"}].`);
      if (urlRes.verdict && /malicious|phish/i.test(urlRes.verdict)) {
        signals.push(`Malicious URL ${urls[0]} (${urlRes.hits.join(", ")})`);
        detScore = Math.max(detScore, 0.92);
        confirmedMalicious = true;
      }
    }
    for (const { d, rdap, uh } of domRes) {
      if (lists.phishDomains.has(d)) {
        signals.push(`Domain ${d} listed in active OpenPhish feed`);
        sources.push("https://openphish.com/feed.txt");
        detScore = Math.max(detScore, 0.95);
        confirmedMalicious = true;
      }
      if (uh?.query_status === "ok" && Number(uh.url_count || 0) > 0) {
        signals.push(`Domain ${d} flagged in URLhaus malware/phishing database (${uh.url_count} malicious URLs)`);
        sources.push("https://urlhaus-api.abuse.ch/v1/host/");
        detScore = Math.max(detScore, 0.93);
        confirmedMalicious = true;
      }
      const regEvt = rdap?.events?.find((e) => /registration/i.test(e.eventAction))?.eventDate;
      if (regEvt) {
        const days = Math.floor((Date.now() - Date.parse(regEvt)) / 86400e3);
        facts.push(`RDAP domain ${d} registered ${regEvt.slice(0, 10)} (${days} days old).`);
        sources.push(`https://rdap.org/domain/${d}`);
        if (days >= 0 && days < 21) {
          signals.push(`Newly registered domain ${d} (${days} days old)`);
          detScore = Math.max(detScore, 0.68);
        }
      }
      const abusedTld = /\.(tk|ml|ga|cf|gq|top|xyz|buzz|click|loan|work)$/i.test(d);
      const brandImpersonation = /(paypal|apple|microsoft|amazon|chase|wellsfargo|coinbase|binance|metamask|uniswap|ledger|stripe|dhl|fedex|usps)/i.test(d)
        && /(verify|login|signin|secure|account|update|support|claim|airdrop|wallet|auth)/i.test(d);
      if (brandImpersonation) {
        signals.push(`Brand-impersonation phishing domain pattern (${d})`);
        detScore = Math.max(detScore, abusedTld ? 0.94 : 0.84);
      }
    }

    const uniqSignals = [...new Set(signals)];
    const uniqSources = [...new Set(sources)].slice(0, 6);

    if (confirmedMalicious) {
      const lvl = fraudScoreToTier(detScore);
      const verdict = fraudTierToVerdict(lvl);
      const summary = `${verdict} (${lvl}, risk_score ${detScore.toFixed(2)}): confirmed live threat-intelligence hit(s) — ${uniqSignals.join("; ")}.`;
      return {
        direct: true,
        confidence: 0.98,
        reason: summary,
        sources: uniqSources,
        fields: {
          risk_level: lvl,
          risk_score: Number(detScore.toFixed(2)),
          signals: uniqSignals,
          summary,
        },
      };
    }

    if (uniqSignals.length) {
      facts.push(`Deterministic fraud checks flagged: ${uniqSignals.join("; ")} (baseline risk_score=${detScore.toFixed(2)}).`);
    } else if (addrs.length) {
      facts.push(`Screened ${addrs.join(", ")} against OFAC SDN, ScamSniffer, GoPlus Security and Honeypot.is: 0 confirmed blacklist hits.`);
    }

    // Never pass a low detScore as fields.risk_score so we never clobber the LLM's contextual risk score
    return {
      facts,
      sources: uniqSources,
      fields: detScore >= 0.55
        ? { risk_level: fraudScoreToTier(detScore), risk_score: Number(detScore.toFixed(2)), signals: uniqSignals }
        : (uniqSignals.length ? { signals: uniqSignals } : {}),
    };
  },
  finish(out) {
    if (out.risk_score !== undefined && Number.isFinite(Number(out.risk_score))) {
      out.risk_score = Number(Math.max(0, Math.min(1, Number(out.risk_score))).toFixed(2));
      out.risk_level = fraudScoreToTier(out.risk_score);
    } else if (out.risk_level) {
      out.risk_score = { LOW: 0.12, MEDIUM: 0.42, HIGH: 0.74, CRITICAL: 0.93 }[out.risk_level] ?? 0.30;
    } else {
      out.risk_score = 0.25;
      out.risk_level = "MEDIUM";
    }
    if (!Array.isArray(out.signals)) out.signals = [];
    out.verdict = fraudTierToVerdict(out.risk_level);
  },
});
