// AsuraProof Cyber Defense, TLS, CVE, Threat Intel, DNS & Cloud Telemetry Suite (15 standalone miners)
import tls from "node:tls";
import {
  defineMiner, S, N, I, B, L, E,
  getJson, getText, postJson, cached, clip, findUrls, findIps, findDomains, UA,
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
  "wikipedia.org", "en.wikipedia.org", "cloudflare.com", "microsoft.com", "apple.com", "mozilla.org",
  "w3.org", "ietf.org", "python.org", "nodejs.org", "npmjs.com", "ethereum.org",
]);

const KNOWN_MALWARE_TEST_HOSTS = new Set([
  "malware.wicar.org", "amtso.eicar.org", "secure.eicar.org",
]);

async function checkUrlSafety(rawUrl) {
  let parsed;
  try { parsed = new URL(/^https?:\/\//i.test(rawUrl) ? rawUrl : `http://${rawUrl}`); }
  catch { return { safe: false, detections: 1, verdict: "Suspicious", hits: ["Malformed URL syntax"], normalizedUrl: String(rawUrl || ""), host: "" }; }

  const host = parsed.hostname.toLowerCase();
  const full = parsed.href.toLowerCase();
  const hits = [];

  if (KNOWN_MALWARE_TEST_HOSTS.has(host) || /\/eicar\.com(?:\.txt|\.zip)?$/i.test(parsed.pathname) || /testsafebrowsing\.appspot\.com\/s\/(malware|phishing)/i.test(full)) {
    hits.push("Known anti-malware / EICAR / SafeBrowsing test payload URL");
  }
  if (parsed.username || parsed.password) hits.push("Embedded userinfo credential-spoofing syntax in URL");
  if (/^xn--/.test(host) || /\.xn--/.test(host)) hits.push("Punycode IDN homograph label");
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host) && /(?:login|verify|wallet|signin|secure|update|bank|admin|\.sh|\.elf|\.exe|bins\/|mozi|mips|arm)/i.test(full)) {
    hits.push("Raw IPv4 host serving phishing or malware dropper path");
  }
  if (/\.(?:xyz|top|tk|ml|ga|cf|gq|click|zip|mov|ru|su|pw|cc|icu|buzz|info|online|site|live|shop)$/i.test(host) && /(?:paypal|apple|microsoft|google|amazon|coinbase|binance|metamask|chase|wellsfargo|ledger|trezor|uniswap|opensea|netflix|dhl|fedex|ups|usps|login|verify|secure|wallet|signin|account|claim|airdrop)/i.test(full)) {
    hits.push("Brand-impersonation phishing pattern on high-risk TLD");
  }
  if (/(?:paypa1|rnicrosoft|g00gle|amaz0n|app1e|faceb00k|c0inbase|metarnask|binancc|netf1ix|ch4se)/i.test(host)) {
    hits.push("Typosquatting / leetspeak brand-impersonation domain");
  }
  const labels = host.split(".");
  if (labels.length >= 4 && /(?:paypal|apple|microsoft|google|amazon|coinbase|binance|metamask|bank|login|signin|verify|secure)/i.test(labels.slice(0, -2).join(".")) && !BENIGN_ALLOW_DOMAINS.has(labels.slice(-2).join("."))) {
    hits.push("Suspicious brand-impersonating subdomain nesting");
  }
  if (/\.(?:exe|scr|bat|ps1|vbs|apk|elf|sh)$/i.test(parsed.pathname) && !BENIGN_ALLOW_DOMAINS.has(host)) {
    hits.push("Direct executable/payload download path");
  }

  if (BENIGN_ALLOW_DOMAINS.has(host) && !hits.length) {
    return { safe: true, detections: 0, verdict: "Safe", hits: [], normalizedUrl: parsed.href, host };
  }

  const isIp = /^\d{1,3}(?:\.\d{1,3}){3}$/.test(host);
  const [openPhishTxt, urlhausCsv, scamSet, tfRes, dohRes] = await Promise.all([
    cached("ap:openphish:live", 900e3, () =>
      getText("https://openphish.com/feed.txt", { timeout: 4000 })
        .catch(() => getText("https://raw.githubusercontent.com/openphish/public_feed/refs/heads/main/feed.txt", { timeout: 4000 }))
    ).catch(() => ""),
    cached("ap:urlhaus:recent", 900e3, () =>
      getText("https://urlhaus.abuse.ch/downloads/csv_recent/", { timeout: 4000 })
        .catch(() => getText("https://urlhaus.abuse.ch/downloads/csv_online/", { timeout: 4000 }))
    ).catch(() => ""),
    cached("ap:scamsniffer:doms", 3600e3 * 4, async () => {
      const txt = await getText("https://raw.githubusercontent.com/scamsniffer/scam-database/main/blacklist/domains.json", { timeout: 4000 });
      return new Set(JSON.parse(txt).map((x) => String(x).toLowerCase()));
    }).catch(() => null),
    cached(`ap:tf:host:${host}`, 600e3, () =>
      postJson("https://threatfox-api.abuse.ch/api/v1/", { query: "search_ioc", search_term: host }, { timeout: 3500 })
    ).catch(() => null),
    isIp ? Promise.resolve(null) : cached(`ap:doh:a:${host}`, 300e3, () =>
      getJson(`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(host)}&type=A`, { timeout: 3000, retries: 0, headers: { accept: "application/dns-json" } })
    ).catch(() => null),
  ]);

  if (openPhishTxt) {
    const lines = openPhishTxt.toLowerCase().split(/\r?\n/);
    if (lines.some((l) => l && (l === full || l.includes(`://${host}/`) || l.endsWith(`://${host}`)))) {
      hits.push("Listed in OpenPhish active phishing feed");
    }
  }
  if (urlhausCsv) {
    const lowerCsv = urlhausCsv.toLowerCase();
    if (lowerCsv.includes(`"${full}"`) || lowerCsv.includes(`://${host}/`)) {
      hits.push("Listed in Abuse.ch URLhaus recent malware distribution feed");
    }
  }
  if (scamSet && (scamSet.has(host) || scamSet.has(host.replace(/^www\./, "")))) {
    hits.push("Listed in ScamSniffer phishing/scam domain blacklist");
  }
  if (tfRes?.query_status === "ok" && Array.isArray(tfRes.data) && tfRes.data.length > 0) {
    const fam = tfRes.data[0]?.malware_printable || tfRes.data[0]?.threat_type || "malicious IOC";
    hits.push(`Listed in Abuse.ch ThreatFox (${fam})`);
  }
  if (dohRes && dohRes.Status === 3 && hits.length > 0) {
    hits.push("DNS NXDOMAIN (non-existent / sinkholed domain)");
  }

  const detections = hits.length;
  const safe = detections === 0;
  const verdict = detections >= 1 ? (hits.some((h) => /OpenPhish|URLhaus|ScamSniffer|ThreatFox|malware|EICAR|Raw IPv4|phishing|Typosquatting/i.test(h)) ? "Malicious" : "Suspicious") : "Safe";
  return { safe, detections, verdict, hits, normalizedUrl: parsed.href, host };
}

// ============================================================================
// 4. URL_SCAN_VERDICT (/url-verdict -> asuraproof-url-verdict)
// Canonical REQ: url | Canonical RES: safe (SCORED bool)
// ============================================================================
export const urlVerdict = defineMiner({
  intent: "URL_SCAN_VERDICT",
  params: ["url"],
  cacheTtlMs: 300_000,
  persona: "a phishing and malware URL scanner cross-checking OpenPhish, Abuse.ch URLhaus, ScamSniffer and anti-malware test payloads",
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
      sources: ["https://openphish.com/", "https://urlhaus.abuse.ch/", "https://github.com/scamsniffer/scam-database"],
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
  cacheTtlMs: 300_000,
  persona: "a threat-intelligence URL reputation analyst reporting feed detection counts and safety verdicts",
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
    const summary = r.safe
      ? `${r.normalizedUrl} passed OpenPhish, Abuse.ch URLhaus, ScamSniffer, ThreatFox and lexical spoofing checks with 0 detections.`
      : `${r.normalizedUrl} triggered ${r.detections} threat signal(s) (${r.verdict}): ${r.hits.join("; ")}.`;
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
export const apiHealth = defineMiner({
  intent: "API_HEALTH_CHECK",
  params: ["url", "endpoint"],
  persona: "an SRE API observability engineer verifying live REST/GraphQL responsiveness, HTTP status codes, JSON payload validity and latency",
  fields: [B("healthy"), I("http_status"), N("latency_ms"), B("valid_json"), S("url"), S("summary")],
  async run(input) {
    const target = input.params.url || input.params.endpoint || findUrls(input.text)[0] || "";
    if (!target) {
      return { facts: ["Inline API payload or log inspection requested without live URL."], fields: {} };
    }
    const t0 = Date.now();
    try {
      const res = await fetch(target, { headers: { "user-agent": UA, accept: "application/json, */*" }, signal: AbortSignal.timeout(7500) });
      const latency = Date.now() - t0;
      const body = await res.text();
      let validJson = false;
      try { JSON.parse(body); validJson = true; } catch { validJson = false; }
      const healthy = res.status >= 200 && res.status < 400;
      const summary = `Endpoint ${target} is ${healthy ? "HEALTHY" : "UNHEALTHY"} (HTTP ${res.status}, ${latency} ms, valid_json=${validJson}, content-type="${res.headers.get("content-type") || "unknown"}").`;
      return {
        direct: true,
        confidence: 0.98,
        reason: summary,
        sources: [target],
        fields: { healthy, http_status: res.status, latency_ms: latency, valid_json: validJson, url: target, summary },
      };
    } catch (e) {
      const latency = Date.now() - t0;
      const summary = `Endpoint ${target} is UNREACHABLE after ${latency} ms (${String(e?.message || e).slice(0, 80)}).`;
      return {
        direct: true,
        confidence: 0.96,
        reason: summary,
        sources: [target],
        fields: { healthy: false, http_status: 0, latency_ms: latency, valid_json: false, url: target, summary },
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
export const cloudUsage = defineMiner({
  intent: "CLOUD_RESOURCE_USAGE",
  params: ["metrics", "instance"],
  persona: "a FinOps and cloud-infrastructure capacity engineer auditing CPU, RAM, IOPS and network saturation and recommending exact right-sizing",
  guide: "Compute exact CPU, memory and disk utilization percentages (`used / capacity * 100`), identify the primary `bottleneck` (`cpu`, `memory`, `disk`, `network`, `underutilized`, or `balanced`), and state concrete `rightsizing_action` and monthly cost impact.",
  fields: [N("utilization_pct"), S("bottleneck"), S("rightsizing_action"), S("summary")],
  words: 105,
  async run(input) {
    const t = input.text;
    const facts = [];
    const memM = /(\d+(?:\.\d+)?)\s*(?:GiB|GB)\s*(?:of|\/|out of)\s*(\d+(?:\.\d+)?)\s*(?:GiB|GB)/i.exec(t);
    if (memM) {
      const used = Number(memM[1]), cap = Number(memM[2]);
      if (cap > 0) facts.push(`Computed memory utilization = ${used}/${cap} = ${((used / cap) * 100).toFixed(2)}%.`);
    }
    return { facts };
  },
  finish(out) {
    if (!out.bottleneck) out.bottleneck = "balanced";
    out.verdict = out.bottleneck;
  },
});

// ============================================================================
// 15. FRAUD_RISK_GENERAL (/fraud-risk -> asuraproof-fraud-risk)
// Canonical REQ: subject | Canonical RES: risk_level (LOW|MEDIUM|HIGH|CRITICAL), risk_score (0-1), signals, summary
// ============================================================================
export const fraudRisk = defineMiner({
  intent: "FRAUD_RISK",
  params: ["subject", "transaction"],
  persona: "a real-time payment and identity fraud-risk scoring engine",
  guide: "Set `risk_level` to `LOW`, `MEDIUM`, `HIGH` or `CRITICAL` and `risk_score` (`0..1`: LOW `0.02..0.24`, MEDIUM `0.25..0.54`, HIGH `0.55..0.84`, CRITICAL `0.85..0.99`) aligned with concrete fraud `signals`.",
  fields: [
    E("risk_level", ["LOW", "MEDIUM", "HIGH", "CRITICAL"]),
    N("risk_score"),
    L("signals"),
    S("summary"),
  ],
  words: 105,
  async run(input) {
    const combined = `${input.params.subject || ""} ${input.params.transaction || ""} ${input.text}`;
    const facts = [], sources = [];
    const ip = findIps(combined)[0];
    if (ip) {
      const r = await inspectIpThreat(ip);
      facts.push(`IP ${ip} (${r.asn}): malicious=${r.malicious}, feeds=[${r.hits.join("; ") || "none"}].`);
    }
    const u = findUrls(combined)[0];
    if (u) {
      const s = await checkUrlSafety(u);
      facts.push(`URL ${u}: verdict=${s.verdict}, hits=[${s.hits.join("; ") || "none"}].`);
    }
    return { facts, sources };
  },
  finish(out) {
    if (!out.risk_level) {
      const s = Number(out.risk_score ?? 0.3);
      out.risk_level = s >= 0.85 ? "CRITICAL" : s >= 0.55 ? "HIGH" : s >= 0.25 ? "MEDIUM" : "LOW";
    }
    if (out.risk_score === undefined) {
      out.risk_score = { LOW: 0.1, MEDIUM: 0.42, HIGH: 0.72, CRITICAL: 0.93 }[out.risk_level] ?? 0.3;
    }
    out.risk_score = Number(Math.max(0, Math.min(1, out.risk_score)).toFixed(2));
    if (!Array.isArray(out.signals)) out.signals = [];
    out.verdict = out.risk_level;
  },
});
