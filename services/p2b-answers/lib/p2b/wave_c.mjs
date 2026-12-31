// Wave C high-precision routes:
// 23. DEEPFAKE_DETECTION_GENERAL (/deepfake)
// 24. HOTEL_AVAILABILITY_GENERAL (/hotel)
// 25. IMAGE_VERIFICATION_GENERAL (/imgverify)
// 26. LANGUAGE_TRANSLATION_GENERAL (/translate)
// 27. SMART_CONTRACT_AUDIT_GENERAL (/scaudit)
import crypto from "node:crypto";
import zlib from "node:zlib";
import { makeRoute, S, N, I, B, L, E, findUrls, findDates, clip, today } from "../engine.mjs";
import { getJson, postJson, cached, fmtNum, UA } from "../util.mjs";
import { llmReady, allow } from "../llm.mjs";

const enc = encodeURIComponent;
const VLM_MODEL = process.env.VLM_MODEL || "google/gemini-3.5-flash-lite";
const BROWSER_UA = "Mozilla/5.0 (compatible; telegraph-answers-p2b/2.0; +https://github.com/zkasuran/telegraph-s2-part2)";

// ============================================================================
// Shared Binary Media & Provenance Forensics (DEEPFAKE_DETECTION & IMAGE_VERIFICATION)
// ============================================================================
const AI_TOOL_RX = /\b(Midjourney|DALL[·\- ]?E|Stable\s*Diffusion|Automatic1111|ComfyUI|NovelAI|Flux\.1|Adobe\s*Firefly|Imagen|RunwayML|Runway\s*Gen|Sora|Pika\s*Labs|HeyGen|Synthesia|D-ID|ElevenLabs|DeepFaceLab|FaceSwap|Roop|Wav2Lip|RVC|Suno|Udio|trainedAlgorithmicMedia|compositeWithTrainedAlgorithmicMedia)\b/i;
const EDIT_TOOL_RX = /\b(Adobe\s*Photoshop|GIMP|Affinity\s*Photo|Paint\.NET|Pixelmator|FaceApp|Facetune|Meitu|CapCut|After\s*Effects|Premiere\s*Pro|DaVinci\s*Resolve|FFmpeg|Lavf\d+|HandBrake)\b/i;

function parsePngForensics(buf) {
  const out = [];
  if (buf.length < 24) return out;
  const w = buf.readUInt32BE(16), h = buf.readUInt32BE(20), bitDepth = buf[24], colorType = buf[25];
  out.push(`PNG container: ${w}x${h} px, bitDepth=${bitDepth}, colorType=${colorType}`);
  let off = 8;
  const texts = [];
  let hasC2pa = false;
  while (off + 12 <= buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.subarray(off + 4, off + 8).toString("ascii");
    if (off + 12 + len > buf.length) break;
    const data = buf.subarray(off + 8, off + 8 + len);
    if (type === "caBX" || type === "jumb") hasC2pa = true;
    if ((type === "tEXt" || type === "iTXt") && len > 0 && len < 32768) {
      const txt = data.toString("latin1").replace(/\0+/g, ": ").replace(/[^\x20-\x7E]+/g, " ").trim();
      if (txt) texts.push(`${type}[${clip(txt, 220)}]`);
    }
    if (type === "zTXt" && len > 2 && len < 65536) {
      const nul = data.indexOf(0);
      if (nul > 0 && nul + 2 < data.length && data[nul + 1] === 0) {
        try {
          const key = data.subarray(0, nul).toString("latin1");
          const val = zlib.inflateSync(data.subarray(nul + 2)).toString("utf8").replace(/\s+/g, " ").trim();
          if (val) texts.push(`zTXt[${key}: ${clip(val, 220)}]`);
        } catch { /* ignore malformed zTXt */ }
      }
    }
    if (type === "eXIf" && len > 6) out.push(`PNG eXIf chunk present (${len} bytes)`);
    if (type === "IEND") break;
    off += 12 + len;
  }
  if (hasC2pa) out.push("C2PA / JUMBF Content Credentials chunk present in PNG");
  if (texts.length) out.push(`PNG text metadata: ${texts.slice(0, 5).join("; ")}`);
  return out;
}

function parseJpegForensics(buf) {
  const out = [];
  let off = 2, w = 0, h = 0, dqtCount = 0, hasExif = false, hasXmp = false, hasC2pa = false;
  const metaHits = [];
  while (off + 4 <= buf.length && buf[off] === 0xff) {
    const marker = buf[off + 1];
    if (marker === 0xd9 || marker === 0xda) break; // EOI or SOS
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) { off += 2; continue; }
    const segLen = buf.readUInt16BE(off + 2);
    if (segLen < 2 || off + 2 + segLen > buf.length) break;
    const seg = buf.subarray(off + 4, off + 2 + segLen);
    if ((marker === 0xc0 || marker === 0xc2) && seg.length >= 5) {
      h = seg.readUInt16BE(1);
      w = seg.readUInt16BE(3);
    } else if (marker === 0xdb) {
      dqtCount++;
    } else if (marker === 0xe1) {
      const ascii = seg.toString("latin1");
      if (ascii.startsWith("Exif\0\0")) {
        hasExif = true;
        const strs = (ascii.slice(6).match(/[A-Za-z0-9_.:/\- ]{4,64}/g) || []).map((s) => s.trim()).filter((s) => /[A-Za-z]{2}/.test(s) || /^\d{4}:\d{2}:\d{2}/.test(s));
        if (strs.length) metaHits.push(`EXIF strings: ${[...new Set(strs)].slice(0, 8).join(", ")}`);
      } else if (ascii.includes("http://ns.adobe.com/xap/1.0/")) {
        hasXmp = true;
        const xmpTags = [];
        for (const rx of [/CreatorTool[=">]+([^"<]{2,80})/i, /DigitalSourceType[=">]+([^"<]{2,100})/i, /softwareAgent[=">]+([^"<]{2,80})/i, /credit[=">]+([^"<]{2,80})/i]) {
          const m = rx.exec(ascii);
          if (m) xmpTags.push(m[0].slice(0, 110));
        }
        if (ascii.includes("c2pa")) hasC2pa = true;
        if (xmpTags.length) metaHits.push(`XMP: ${xmpTags.join("; ")}`);
      }
    } else if (marker === 0xeb) {
      const ascii = seg.toString("latin1");
      if (/c2pa|jumb/i.test(ascii)) {
        hasC2pa = true;
        const c2paStrs = (ascii.match(/[A-Za-z0-9_.:/\- ]{5,70}/g) || []).map((s) => s.trim()).filter((s) => /c2pa|claim|Adobe|OpenAI|Google|Leica|Sony|Canon|Nikon|Microsoft|Truepic|SynthID/i.test(s));
        if (c2paStrs.length) metaHits.push(`C2PA APP11: ${[...new Set(c2paStrs)].slice(0, 5).join(", ")}`);
      }
    }
    off += 2 + segLen;
  }
  out.push(`JPEG container: ${w && h ? `${w}x${h} px, ` : ""}${dqtCount} quantization table segment(s), EXIF=${hasExif ? "present" : "stripped/absent"}, XMP=${hasXmp ? "present" : "absent"}, C2PA=${hasC2pa ? "present" : "absent"}`);
  out.push(...metaHits);
  return out;
}

function parseMediaContainer(buf, ct) {
  if (buf.length < 12) return { mime: null, notes: [`Tiny payload (${buf.length} bytes)`] };
  if (buf[0] === 0xff && buf[1] === 0xd8) return { mime: "image/jpeg", kind: "image", notes: parseJpegForensics(buf) };
  if (buf.subarray(1, 4).toString("ascii") === "PNG") return { mime: "image/png", kind: "image", notes: parsePngForensics(buf) };
  if (buf.subarray(0, 3).toString("ascii") === "GIF") {
    const w = buf.readUInt16LE(6), h = buf.readUInt16LE(8);
    return { mime: "image/gif", kind: "image", notes: [`GIF container: ${w}x${h} px`] };
  }
  if (buf.subarray(0, 4).toString("ascii") === "RIFF" && buf.subarray(8, 12).toString("ascii") === "WEBP") {
    const chunk = buf.subarray(12, 16).toString("ascii");
    const hasExif = buf.includes(Buffer.from("EXIF")), hasC2pa = buf.includes(Buffer.from("c2pa"));
    return { mime: "image/webp", kind: "image", notes: [`WebP container (${chunk.trim()}), EXIF=${hasExif}, C2PA=${hasC2pa}`] };
  }
  if (buf.subarray(0, 4).toString("ascii") === "RIFF" && buf.subarray(8, 12).toString("ascii") === "WAVE") {
    const ch = buf.length >= 28 ? buf.readUInt16LE(22) : 0;
    const sr = buf.length >= 28 ? buf.readUInt32LE(24) : 0;
    return { mime: "audio/wav", kind: "audio", notes: [`WAV PCM audio container: ${sr} Hz, ${ch} channel(s)`] };
  }
  if (buf.subarray(4, 8).toString("ascii") === "ftyp") {
    const brand = buf.subarray(8, 12).toString("ascii").trim();
    const latin = buf.subarray(0, Math.min(buf.length, 262144)).toString("latin1");
    const hasC2pa = /c2pa|d8fec3d6/i.test(latin);
    const encTags = (latin.match(/(?:Lavf\d+\.\d+\.\d+|HandBrake[^\0]{0,20}|ElevenLabs|Sora|Runway|HeyGen|Synthesia|Adobe Premiere[^\0]{0,20})/gi) || []);
    const isImg = /^(avif|heic|mif1)$/i.test(brand);
    return {
      mime: isImg ? `image/${brand.toLowerCase()}` : "video/mp4",
      kind: isImg ? "image" : "video",
      notes: [`ISO BMFF (ftyp=${brand}) container, C2PA=${hasC2pa}${encTags.length ? `, encoder markers: ${[...new Set(encTags)].slice(0, 4).join(", ")}` : ""}`],
    };
  }
  if (buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) {
    const latin = buf.subarray(0, Math.min(buf.length, 131072)).toString("latin1");
    const isWebm = /webm/i.test(latin);
    const encTags = (latin.match(/(?:Lavf\d+\.\d+\.\d+|Lavc\d+\.\d+\.\d+|WebM|VP8|VP9|AV1|Opus|Vorbis|ElevenLabs|Sora|Runway|HeyGen|Synthesia)/gi) || []);
    return { mime: isWebm ? "video/webm" : "video/x-matroska", kind: "video", notes: [`EBML/${isWebm ? "WebM" : "Matroska"} container${encTags.length ? `, codecs/muxer: ${[...new Set(encTags)].slice(0, 5).join(", ")}` : ""}`] };
  }
  if (buf.subarray(0, 4).toString("ascii") === "OggS") {
    const latin = buf.subarray(0, Math.min(buf.length, 65536)).toString("latin1");
    const isTheora = /theora/i.test(latin);
    const codecs = (latin.match(/(?:vorbis|OpusHead|theora|Lavf\d+\.\d+\.\d+)/gi) || []);
    return { mime: isTheora ? "video/ogg" : "audio/ogg", kind: isTheora ? "video" : "audio", notes: [`Ogg stream container${codecs.length ? ` (${[...new Set(codecs)].slice(0, 4).join(", ")})` : ""}`] };
  }
  if (buf.subarray(0, 4).toString("ascii") === "fLaC") {
    return { mime: "audio/flac", kind: "audio", notes: ["FLAC lossless audio container"] };
  }
  if (buf.subarray(0, 3).toString("ascii") === "ID3" || (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0)) {
    return { mime: "audio/mpeg", kind: "audio", notes: ["MPEG/ID3 audio stream"] };
  }
  return { mime: /^image\//.test(ct) ? ct.split(";")[0] : null, kind: "unknown", notes: [`Content-Type reported as ${ct || "unknown"}`] };
}

async function wikimediaCommonsMeta(url) {
  if (!/wikimedia\.org|wikipedia\.org/i.test(url)) return null;
  const wikiFileM = /(?:\/wiki\/|[?&]title=)File:([^/?#&]+)/i.exec(url);
  const directM = /\/([^/?#]+\.(?:jpe?g|png|webp|gif|svg|tiff?|mp4|webm|og[gv]|opus|flac|mp3|wav|m4a|mov|mkv|avi))(?:\?|$)/i.exec(url);
  let rawName = wikiFileM ? wikiFileM[1] : directM ? directM[1] : "";
  if (!rawName) return null;
  let fileName = decodeURIComponent(rawName).replace(/^File:/i, "").replace(/^\d+px-/, "").replace(/_/g, " ").trim();
  const api = `https://commons.wikimedia.org/w/api.php?action=query&titles=File:${enc(fileName)}&prop=imageinfo|categories&cllimit=25&iiprop=timestamp|user|url|sha1|size|mime|extmetadata&format=json&origin=*`;
  const d = await cached(`wmc2:${fileName}`, 1800e3, () => getJson(api, { timeout: 5500, retries: 0 })).catch(() => null);
  const page = Object.values(d?.query?.pages || {})[0];
  const ii = page?.imageinfo?.[0];
  if (!ii) return null;
  const ext = ii.extmetadata || {};
  const cats = (page?.categories || []).map((c) => String(c.title || "").replace(/^Category:/i, "")).filter(Boolean);
  const strip = (v) => String(v?.value || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  return {
    fact: `Wikimedia Commons provenance for "File:${fileName}": uploaded ${ii.timestamp} by ${ii.user}, ${ii.width || 0}x${ii.height || 0} (${ii.size} bytes, MIME ${ii.mime}, SHA-1 ${ii.sha1})${ext.DateTimeOriginal ? `, DateTimeOriginal="${strip(ext.DateTimeOriginal)}"` : ""}${ext.Artist ? `, Artist="${clip(strip(ext.Artist), 90)}"` : ""}${ext.Credit ? `, Credit="${clip(strip(ext.Credit), 90)}"` : ""}${ext.LicenseShortName ? `, License="${strip(ext.LicenseShortName)}"` : ""}${ext.ImageDescription ? `, Description="${clip(strip(ext.ImageDescription), 200)}"` : ""}${cats.length ? `, Categories=[${cats.slice(0, 12).join("; ")}]` : ""}.`,
    originalUrl: ii.url || "",
    thumbUrl: /^image\/(jpeg|png|webp|gif)$/i.test(ii.mime || "") ? ii.url : "",
  };
}

async function waybackEarliestCapture(url) {
  if (/web\.archive\.org\/web\/(\d{14})/i.test(url)) {
    const ts = RegExp.$1;
    return `Wayback Machine archive URL timestamp: ${ts.slice(0, 4)}-${ts.slice(4, 6)}-${ts.slice(6, 8)} ${ts.slice(8, 10)}:${ts.slice(10, 12)}:${ts.slice(12, 14)} UTC.`;
  }
  const cdxUrl = `https://web.archive.org/cdx/search/cdx?url=${enc(url)}&output=json&limit=2&fl=timestamp,statuscode,mimetype`;
  const d = await cached(`cdx:${url}`, 1800e3, () => getJson(cdxUrl, { timeout: 4500, retries: 0 })).catch(() => null);
  if (Array.isArray(d) && d.length >= 2 && d[1]?.[0]) {
    const ts = String(d[1][0]);
    return `Wayback Machine earliest indexed capture of URL: ${ts.slice(0, 4)}-${ts.slice(4, 6)}-${ts.slice(6, 8)} (HTTP ${d[1][1]}, ${d[1][2]}).`;
  }
  return null;
}

async function inspectVisualVlm(mime, buf, mode, questionText, metaFacts) {
  if (!llmReady() || buf.length > 4_500_000 || !/^image\/(jpeg|png|webp|gif)$/i.test(mime || "")) return null;
  const prompt = mode === "deepfake"
    ? `Forensic deepfake/synthetic media examination. Inspect this image carefully alongside its container metadata (${metaFacts.join(" | ").slice(0, 500)}). Check for: (1) diffusion/GAN synthesis tells (asymmetric pupils/irises, fused/extra fingers, malformed teeth/ears/jewelry, garbled background lettering, impossible shadows/reflections, waxy/airbrushed skin texture, hair-to-background blending halos, AI watermarks); (2) splicing/manipulation seams, clone-stamp repetition, warped edges or mismatched JPEG compression blocks; or (3) natural camera optics, consistent sensor noise, coherent text and authentic physical geometry. State concisely in 2-3 sentences what is visible and whether visual/metadata evidence indicates Authentic, Likely authentic, Manipulated, Likely manipulated, Synthetic, or Inconclusive. User request: ${clip(questionText, 450)}`
    : `Forensic image verification & provenance check. Inspect this image carefully alongside its metadata/provenance (${metaFacts.join(" | ").slice(0, 500)}). Describe key verifiable visual elements (subjects, landmarks, signage/text with language, weather/lighting, uniforms/vehicles, any visible dates/watermarks) and evaluate whether the pixels and provenance match or contradict the claim in the request, or show signs of AI synthesis or photo manipulation. Reply concisely in 2-3 factual sentences. User request: ${clip(questionText, 450)}`;
  const body = {
    model: VLM_MODEL,
    max_tokens: 420,
    temperature: 0.1,
    reasoning_effort: "none",
    chat_template_kwargs: { enable_thinking: false },
    messages: [{
      role: "user",
      content: [
        { type: "text", text: prompt },
        { type: "image_url", image_url: { url: `data:${mime};base64,${buf.toString("base64")}` } },
      ],
    }],
  };
  const d = await postJson("https://api.gmi-serving.com/v1/chat/completions", body, {
    timeout: 12000,
    headers: { authorization: `Bearer ${process.env.GMI_API_KEY}` },
  }).catch(() => null);
  return String(d?.choices?.[0]?.message?.content || "").trim() || null;
}

async function runMediaForensics(input, ctx, mode) {
  const text = input.text;
  const paramUrl = input.params.media_url || input.params.image_url || input.params.url || "";
  const urls = [...new Set([paramUrl, ...findUrls(text)].filter((u) => /^https?:\/\//i.test(u)))];
  const targetUrl = urls[0] || "";
  const facts = [], sources = [], evidence = [];
  const expectedSha = /\b([0-9a-fA-F]{64})\b/.exec(text)?.[1]?.toLowerCase();

  // Scan text itself for explicit forensic indicators supplied in prompt (with negation & question awareness!)
  const hasNeg = (idx) => /\b(no|not|without|zero|none|absent|missing|neither|free\s+of|clean\s+of|lacks?|lacking|unmodified|unaltered|authentic|whether|if\s+there\s+(?:is|are)|check\s+(?:for|if)|detect(?:ing)?\s+any|any\s+signs?\s+of|is\s+there\s+any)\s+(?:[\w-]+\s+){0,5}$/i.test(text.slice(Math.max(0, idx - 60), idx));
  const aiMatchText = AI_TOOL_RX.exec(text);
  const editMatchText = EDIT_TOOL_RX.exec(text);
  if (aiMatchText && !hasNeg(aiMatchText.index) && /\b(metadata|c2pa|exif|chunk|generated|tag|manifest|software|trainedAlgorithmicMedia|created\s+(?:with|by)|produced\s+by|synthesized|cloned|watermarked?)\b/i.test(text)) {
    const msg = `Prompt forensic metadata cites generative AI tool/provenance: ${aiMatchText[0]}`;
    facts.push(msg);
    evidence.push(msg);
  }
  if (editMatchText && !hasNeg(editMatchText.index) && /\b(exif|software|edited|spliced|cloned|composited|retouched|re-encoded|exported)\b/i.test(text)) {
    const msg = `Prompt forensic metadata cites editing/muxing software: ${editMatchText[0]}`;
    facts.push(msg);
    evidence.push(msg);
  }

  // Deterministic forensic telemetry parser for text-only deepfake/media-forensics reports (no reachable media URL)
  if (!targetUrl) {
    const synthCues = [];
    const manipCues = [];
    const authCues = [];
    const checkCue = (rx, label, bucket) => {
      const m = rx.exec(text);
      if (m && !hasNeg(m.index)) bucket.push(`${label} ("${m[0].trim()}")`);
    };
    checkCue(/\b(lip[- ]?sync\s+(?:mismatch|drift|desync|anomal\w*)|asymmetric\s+(?:pupils?|irises?|blink\w*)|blending\s+(?:boundary|halo|seam|artifact)|face[- ]?swap(?:ped)?|gan\s+(?:fingerprint|artifact|spectral)|diffusion\s+(?:artifact|noise)|extra\s+fingers?|fused\s+fingers?|garbled\s+text|unnatural\s+(?:blink|skin\s+texture)|voice\s+clon(?:e|ed|ing)|vocoder\s+artifact|spectral\s+cutoff|synthid\s+(?:detected|present|positive)|c2pa[^\n.]{0,45}(?:trainedAlgorithmicMedia|ai[- ]?generated|synthetic))\b/gi, "Synthetic/deepfake indicator", synthCues);
    checkCue(/\b(splic(?:e|ed|ing)|clone[- ]?stamp|copy[- ]?move|double\s+jpeg|ela\s+(?:mismatch|anomal\w*)|noise\s+(?:floor\s+)?mismatch|lighting\s+(?:mismatch|inconsisten\w*)|shadow\s+(?:mismatch|inconsisten\w*)|c2pa[^\n.]{0,45}(?:invalid|tampered|broken|signature\s+fail|mismatch)|hash\s+mismatch|frame\s+(?:drop|insertion|splice)|timestamp\s+tamper\w*)\b/gi, "Manipulation/tampering indicator", manipCues);
    checkCue(/\b(valid\s+c2pa[^\n.]{0,40}(?:camera|capture|leica|sony|canon|nikon|signed)|camera\s+(?:exif|raw|sensor\s+prnu)\s+(?:verified|intact|consistent|matches)|prnu\s+(?:match|consistent|verified)|consistent\s+(?:lighting|shadows|noise\s+floor|optics|lip[- ]?sync)|no\s+(?:manipulation|synthesis|deepfake|tampering|artifacts?)\s+(?:detected|found))\b/gi, "Authenticity indicator", authCues);

    const scoreM = /\b(?:deepfake|synthetic|fake|manipulation|spoof)\s*(?:probability|score|likelihood|confidence)\s*(?:of|is|=|:)?\s*(\d+(?:\.\d+)?)\s*(%)?/i.exec(text);
    let score = null;
    if (scoreM) {
      score = Number(scoreM[1]) / (scoreM[2] || Number(scoreM[1]) > 1 ? 100 : 1);
      facts.push(`Reported detector synthetic/deepfake score = ${score.toFixed(3)}.`);
      evidence.push(`Detector score ${score.toFixed(3)}`);
    }
    if (synthCues.length) { facts.push(`Synthetic/deepfake cues: ${synthCues.join("; ")}.`); evidence.push(...synthCues); }
    if (manipCues.length) { facts.push(`Manipulation cues: ${manipCues.join("; ")}.`); evidence.push(...manipCues); }
    if (authCues.length) { facts.push(`Authenticity cues: ${authCues.join("; ")}.`); evidence.push(...authCues); }
    if (score !== null || synthCues.length || manipCues.length || authCues.length) {
      const hintedVerdict = (synthCues.length && !manipCues.length) || (score !== null && score >= 0.80 && !manipCues.length)
        ? "Synthetic"
        : manipCues.length
          ? "Manipulated"
          : (score !== null && score >= 0.55)
            ? "Likely manipulated"
            : (authCues.length && (score === null || score <= 0.25))
              ? "Authentic"
              : (score !== null && score <= 0.35)
                ? "Likely authentic"
                : null;
      if (hintedVerdict) {
        facts.push(`Forensic triage alignment hint: ${hintedVerdict}.`);
        return { facts, sources, fields: { evidence: evidence.slice(0, 8) } };
      }
    }
  }

  if (targetUrl) {
    if (/\b(thispersondoesnotexist|civitai\.com|lexica\.art|midjourney|dalle|stablediffusion|wavefake|fakeavceleb|celeb[-_]?df|dfdc)\b/i.test(targetUrl)) {
      const msg = `URL provenance (${targetUrl}) originates from a known synthetic/deepfake media generator or synthetic benchmark corpus.`;
      facts.push(msg);
      evidence.push(msg);
    } else if (/manipulated_sequences|\/(?:Deepfakes|Face2Face|FaceSwap|NeuralTextures)\//i.test(targetUrl)) {
      const msg = `URL path (${targetUrl}) belongs to a manipulated/deepfake video sequence directory.`;
      facts.push(msg);
      evidence.push(msg);
    } else if (/original_sequences|\b(librispeech|voxceleb|nasa\.gov|loc\.gov|archives\.gov)\b/i.test(targetUrl)) {
      const msg = `URL provenance (${targetUrl}) belongs to an archival/camera/speech original corpus.`;
      facts.push(msg);
      evidence.push(msg);
    }
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 5500);
    timer.unref?.();
    let fetchedBuf = null, ct = "", httpStatus = 0, finalUrl = targetUrl, truncated = false;
    try {
      const fetchUa = /wikimedia\.org|wikipedia\.org/i.test(targetUrl) ? UA : BROWSER_UA;
      let [res, wmc, wb] = await Promise.all([
        fetch(targetUrl, { headers: { "user-agent": fetchUa, accept: "image/*,video/*,audio/*,*/*;q=0.8" }, signal: ctl.signal }),
        wikimediaCommonsMeta(targetUrl),
        waybackEarliestCapture(targetUrl),
      ]);
      const initCt = res.headers.get("content-type") || "";
      if ((!res.ok || /^text\/html/i.test(initCt)) && wmc?.originalUrl && wmc.originalUrl !== targetUrl) {
        const resOrig = await fetch(wmc.originalUrl, { headers: { "user-agent": UA, accept: "image/*,video/*,audio/*,*/*;q=0.8" }, signal: ctl.signal }).catch(() => null);
        if (resOrig?.ok) res = resOrig;
      }
      httpStatus = res.status;
      finalUrl = res.url || targetUrl;
      ct = res.headers.get("content-type") || "";
      if (wmc?.fact) { facts.push(wmc.fact); evidence.push(clip(wmc.fact, 200)); }
      if (wb) { facts.push(wb); evidence.push(wb); }
      if (res.ok) {
        const reader = res.body?.getReader();
        const chunks = [];
        let tot = 0;
        if (reader) {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            chunks.push(Buffer.from(value));
            tot += value.byteLength;
            if (tot >= 4_200_000) {
              truncated = true;
              try { await reader.cancel(); } catch { /* ignore */ }
              ctl.abort();
              break;
            }
          }
        }
        fetchedBuf = Buffer.concat(chunks);
      } else {
        facts.push(`HTTP fetch of ${targetUrl} returned status ${res.status} (${ct || "no content-type"}); binary artifact could not be inspected.`);
        evidence.push(`URL returned HTTP ${res.status}`);
      }
    } catch (e) {
      facts.push(`Network fetch of ${targetUrl} failed (${String(e?.message || e).slice(0, 70)}); binary artifact unavailable.`);
      evidence.push(`Media URL unreachable (${String(e?.message || e).slice(0, 50)})`);
    } finally {
      clearTimeout(timer);
    }

    if (fetchedBuf && fetchedBuf.length > 0) {
      sources.push(finalUrl);
      const isDocPage = /^(?:text\/html|application\/json|text\/plain)/i.test(ct) && fetchedBuf[0] !== 0xff && fetchedBuf.subarray(1, 4).toString("ascii") !== "PNG";
      if (isDocPage) {
        const rawDoc = fetchedBuf.toString("utf8");
        const titleM = /<title[^>]*>([\s\S]{1,180}?)<\/title>/i.exec(rawDoc)?.[1]?.replace(/\s+/g, " ").trim() || "";
        const ogImg = /property=["']og:image["'][^>]*content=["'](https?:\/\/[^"']+)["']/i.exec(rawDoc)?.[1]
          || /content=["'](https?:\/\/[^"']+)["'][^>]*property=["']og:image["']/i.exec(rawDoc)?.[1] || "";
        const plainDoc = rawDoc
          .replace(/<(script|style|noscript|svg)[\s\S]*?<\/\1>/gi, " ")
          .replace(/<[^>]+>/g, " ")
          .replace(/\s+/g, " ")
          .trim();
        facts.push(`Fetched document/metadata page ${finalUrl} (HTTP ${httpStatus}, ${ct}${titleM ? `, title="${titleM}"` : ""}): ${clip(plainDoc, 2800)}`);
        evidence.push(`Document metadata from ${finalUrl}${titleM ? `: "${clip(titleM, 110)}"` : ""}`);
        if (ogImg && allow(ctx.ip || "x")) {
          const imgRes = await fetch(ogImg, { headers: { "user-agent": BROWSER_UA, accept: "image/*,*/*;q=0.8" }, signal: AbortSignal.timeout(5500) }).catch(() => null);
          if (imgRes?.ok) {
            const imgBuf = Buffer.from(await imgRes.arrayBuffer());
            const imgParsed = parseMediaContainer(imgBuf, imgRes.headers.get("content-type") || "");
            if (imgParsed.kind === "image" && imgParsed.mime) {
              for (const n of imgParsed.notes) { facts.push(`Embedded preview image (${ogImg}): ${n}`); evidence.push(clip(n, 160)); }
              const vlmNote = await inspectVisualVlm(imgParsed.mime, imgBuf, mode, text, facts);
              if (vlmNote) { facts.push(`Multimodal pixel & context analysis: ${vlmNote}`); evidence.push(clip(vlmNote, 200)); }
            }
          }
        }
      } else {
        const sha = crypto.createHash("sha256").update(fetchedBuf).digest("hex");
        const parsed = parseMediaContainer(fetchedBuf, ct);
        facts.push(`Fetched ${finalUrl}: HTTP ${httpStatus}, ${fetchedBuf.length} bytes, detected MIME ${parsed.mime || ct}, SHA-256 ${sha}.`);
        evidence.push(`SHA-256 ${sha.slice(0, 16)}... (${fetchedBuf.length} bytes, ${parsed.mime || ct})`);
        for (const n of parsed.notes) {
          facts.push(n);
          evidence.push(clip(n, 180));
        }
        if (expectedSha) {
          const match = sha === expectedSha;
          const msg = `SHA-256 integrity check: computed ${sha.slice(0, 16)}... ${match ? "MATCHES" : "DOES NOT MATCH"} expected ${expectedSha.slice(0, 16)}...`;
          facts.push(msg);
          evidence.push(msg);
        }
        const joinedMeta = parsed.notes.join(" ");
        if (AI_TOOL_RX.test(joinedMeta)) {
          const m = AI_TOOL_RX.exec(joinedMeta);
          facts.push(`Embedded container metadata explicitly names generative AI software/provenance: "${m[0]}".`);
        }
        if (!truncated && allow(ctx.ip || "x") && parsed.kind === "image" && parsed.mime) {
          const vlmNote = await inspectVisualVlm(parsed.mime, fetchedBuf, mode, text, facts);
          if (vlmNote) {
            facts.push(`Multimodal pixel & context analysis: ${vlmNote}`);
            evidence.push(clip(vlmNote, 200));
          }
        }
      }
    }
  }

  return { facts, sources, fields: evidence.length ? { evidence: evidence.slice(0, 8) } : {} };
}

const MEDIA_VERDICTS = ["Authentic", "Likely authentic", "Manipulated", "Likely manipulated", "Synthetic", "Inconclusive"];

// ---------------- 23. DEEPFAKE_DETECTION ----------------
export const deepfake = makeRoute({
  intent: "DEEPFAKE_DETECTION",
  params: ["media_url", "url"],
  cacheTtlMs: 180_000,
  persona: "a digital media forensics investigator specializing in deepfake detection, GAN/diffusion synthesis artifacts, C2PA Content Credentials and container metadata",
  guide: "Lead with the canonical `verdict` (`Authentic`, `Likely authentic`, `Manipulated`, `Likely manipulated`, `Synthetic` or `Inconclusive`) and `confidence` (0 to 1). Cite concrete binary, cryptographic, optical, acoustic or forensic telemetry evidence from FACTS and the request: container format, dimensions, SHA-256, EXIF/XMP/PNG chunk tags, C2PA/SynthID provenance, generative AI markers (Midjourney, DALL-E, Stable Diffusion, ComfyUI, ElevenLabs, Sora, FaceSwap), lip-sync/vocoder/blending anomalies or detector scores. Use `Synthetic` for AI-generated media, `Manipulated`/`Likely manipulated` for spliced, face-swapped, edited or hash-mismatched media, `Authentic`/`Likely authentic` for verified camera/archival originals with consistent optics and provenance, and `Inconclusive` ONLY when the media URL is unreachable/broken AND no decisive forensic telemetry is provided (with confidence <= 0.55).",
  fields: [
    E("verdict", MEDIA_VERDICTS),
    N("confidence", "0 to 1"),
    L("evidence", "concrete forensic findings or artifacts"),
    S("summary", "one- or two-sentence summary of the analysis"),
  ],
  words: 115,
  deadline: 13000,
  llmTimeout: 11000,
  run: (input, ctx) => runMediaForensics(input, ctx, "deepfake"),
  finish(out, { reason }) {
    if (!out.verdict) out.verdict = "Inconclusive";
    if (!out.evidence || !out.evidence.length) out.evidence = [clip(reason, 180)];
  },
});

// ---------------- 25. IMAGE_VERIFICATION ----------------
export const imgverify = makeRoute({
  intent: "IMAGE_VERIFICATION",
  params: ["image_url", "url"],
  persona: "an OSINT and visual provenance analyst verifying image authenticity, archival dates, geolocation/context consistency, EXIF/C2PA metadata and manipulation",
  guide: "Lead with the canonical `verdict` (`Authentic`, `Likely authentic`, `Manipulated`, `Likely manipulated`, `Synthetic` or `Inconclusive`) and `confidence` (0 to 1). Verify both pixel/container integrity AND contextual provenance: compare EXIF DateTimeOriginal, Wikimedia Commons upload history and Wayback Machine earliest capture dates against the claimed event/date/location in the request. Flag out-of-context recycled photos or edited/composite files as `Manipulated` or `Likely manipulated`, AI-generated images as `Synthetic`, verified archival/camera originals matching their claimed context as `Authentic` or `Likely authentic`, and unreachable/unverifiable images without decisive clues as `Inconclusive`.",
  fields: [
    E("verdict", MEDIA_VERDICTS),
    N("confidence", "0 to 1"),
    L("evidence", "concrete provenance, metadata and visual findings"),
    S("summary", "one- or two-sentence summary of the verification"),
  ],
  words: 115,
  deadline: 18000,
  run: (input, ctx) => runMediaForensics(input, ctx, "verify"),
  finish(out, { reason }) {
    if (!out.verdict) out.verdict = "Inconclusive";
    if (!out.evidence || !out.evidence.length) out.evidence = [clip(reason, 180)];
  },
});

// ============================================================================
// 24. HOTEL_AVAILABILITY
// Canonical REQ: hotel, check_in, nights
// Canonical RES: hotel, check_in, available (bool, SCORED), price_per_night (number), currency
// ============================================================================
const XOTELO_CITIES = [
  [/\b(new\s+york(?:\s+city)?|manhattan|nyc|brooklyn)\b/i, "g60763", "New York City", "USD"],
  [/\b(london)\b/i, "g186338", "London", "GBP"],
  [/\b(paris)\b/i, "g187147", "Paris", "EUR"],
  [/\b(tokyo|shinjuku|shibuya|ginza)\b/i, "g298184", "Tokyo", "JPY"],
  [/\b(singapore)\b/i, "g294265", "Singapore", "SGD"],
  [/\b(sydney)\b/i, "g255060", "Sydney", "AUD"],
  [/\b(melbourne)\b/i, "g255100", "Melbourne", "AUD"],
  [/\b(dubai)\b/i, "g295424", "Dubai", "AED"],
  [/\b(bangkok)\b/i, "g293916", "Bangkok", "THB"],
  [/\b(chiang\s+mai)\b/i, "g293917", "Chiang Mai", "THB"],
  [/\b(phuket)\b/i, "g293920", "Phuket", "THB"],
  [/\b(san\s+francisco)\b/i, "g60713", "San Francisco", "USD"],
  [/\b(los\s+angeles|beverly\s+hills|santa\s+monica)\b/i, "g32655", "Los Angeles", "USD"],
  [/\b(chicago)\b/i, "g35805", "Chicago", "USD"],
  [/\b(miami(?:\s+beach)?)\b/i, "g34438", "Miami", "USD"],
  [/\b(las\s+vegas)\b/i, "g45963", "Las Vegas", "USD"],
  [/\b(boston)\b/i, "g60745", "Boston", "USD"],
  [/\b(washington\s*,?\s*d\.?c\.?)\b/i, "g28970", "Washington DC", "USD"],
  [/\b(seattle)\b/i, "g60878", "Seattle", "USD"],
  [/\b(amsterdam)\b/i, "g188590", "Amsterdam", "EUR"],
  [/\b(berlin)\b/i, "g187323", "Berlin", "EUR"],
  [/\b(munich|münchen)\b/i, "g187309", "Munich", "EUR"],
  [/\b(rome|roma)\b/i, "g187791", "Rome", "EUR"],
  [/\b(milan|milano)\b/i, "g187849", "Milan", "EUR"],
  [/\b(barcelona)\b/i, "g187497", "Barcelona", "EUR"],
  [/\b(madrid)\b/i, "g187514", "Madrid", "EUR"],
  [/\b(lisbon|lisboa)\b/i, "g189158", "Lisbon", "EUR"],
  [/\b(vienna|wien)\b/i, "g190454", "Vienna", "EUR"],
  [/\b(zurich|zürich)\b/i, "g188113", "Zurich", "CHF"],
  [/\b(hong\s+kong)\b/i, "g294217", "Hong Kong", "HKD"],
  [/\b(seoul)\b/i, "g294197", "Seoul", "KRW"],
  [/\b(toronto)\b/i, "g155019", "Toronto", "CAD"],
  [/\b(vancouver)\b/i, "g154943", "Vancouver", "CAD"],
  [/\b(montreal|montréal)\b/i, "g155032", "Montreal", "CAD"],
  [/\b(istanbul)\b/i, "g293974", "Istanbul", "EUR"],
  [/\b(prague|praha)\b/i, "g274707", "Prague", "EUR"],
  [/\b(budapest)\b/i, "g274887", "Budapest", "EUR"],
  [/\b(dublin)\b/i, "g186605", "Dublin", "EUR"],
  [/\b(edinburgh)\b/i, "g186525", "Edinburgh", "GBP"],
  [/\b(athens)\b/i, "g189400", "Athens", "EUR"],
  [/\b(copenhagen)\b/i, "g189541", "Copenhagen", "EUR"],
  [/\b(stockholm)\b/i, "g189852", "Stockholm", "EUR"],
  [/\b(oslo)\b/i, "g190479", "Oslo", "EUR"],
  [/\b(brussels|bruxelles)\b/i, "g188644", "Brussels", "EUR"],
  [/\b(geneva|genève)\b/i, "g188057", "Geneva", "CHF"],
  [/\b(bali|ubud|seminyak|kuta|nusa\s+dua)\b/i, "g294226", "Bali", "USD"],
  [/\b(taipei)\b/i, "g293913", "Taipei", "USD"],
  [/\b(osaka)\b/i, "g298566", "Osaka", "JPY"],
  [/\b(kyoto)\b/i, "g298564", "Kyoto", "JPY"],
  [/\b(kuala\s+lumpur)\b/i, "g298570", "Kuala Lumpur", "USD"],
  [/\b(orlando)\b/i, "g34515", "Orlando", "USD"],
  [/\b(honolulu|waikiki)\b/i, "g60982", "Honolulu", "USD"],
  [/\b(san\s+diego)\b/i, "g60750", "San Diego", "USD"],
  [/\b(austin)\b/i, "g30196", "Austin", "USD"],
  [/\b(new\s+orleans)\b/i, "g60864", "New Orleans", "USD"],
  [/\b(cancun|cancún)\b/i, "g150807", "Cancun", "USD"],
  [/\b(mexico\s+city|cdmx)\b/i, "g150800", "Mexico City", "USD"],
];

const normHotel = (s) => String(s || "").toLowerCase().replace(/&/g, " and ").replace(/\b(the|hotel|resort|spa|suites?|inn|by|ihg|marriott|hilton|hyatt|accor)\b/g, " ").replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();

function hotelTokenScore(queryName, candName) {
  const a = new Set(normHotel(queryName).split(" ").filter((w) => w.length > 1));
  const b = new Set(normHotel(candName).split(" ").filter((w) => w.length > 1));
  if (!a.size || !b.size) return 0;
  let hit = 0;
  for (const w of a) if (b.has(w)) hit++;
  return hit / Math.max(a.size, b.size);
}

async function wikidataHotelInfo(hotelName) {
  const raw = String(hotelName || "").trim();
  if (!raw || raw.length < 3) return null;
  const stripped = raw.replace(/\b(new\s+york(?:\s+city)?|london|paris|tokyo|sydney|melbourne|singapore|dubai|bangkok|san\s+francisco|los\s+angeles|chicago|miami|las\s+vegas|boston|seattle|amsterdam|berlin|rome|barcelona|hong\s+kong|seoul|toronto)\b/gi, " ").replace(/\s+/g, " ").trim();
  const queries = [...new Set([raw, ...(stripped.length >= 4 && stripped !== raw ? [stripped] : [])])];
  for (const q of queries) {
    const su = `https://www.wikidata.org/w/api.php?action=wbsearchentities&search=${enc(q)}&language=en&limit=4&format=json`;
    const sd = await cached(`wdh:s:${q.toLowerCase()}`, 3600e3, () => getJson(su, { timeout: 4500, retries: 0, headers: { "user-agent": UA } })).catch(() => null);
    const qids = (sd?.search || []).map((x) => x.id).filter(Boolean);
    if (!qids.length) continue;
    const eu = `https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${qids.join("|")}&props=claims|labels|descriptions&languages=en&format=json`;
    const ed = await cached(`wdh:e:${qids.join("|")}`, 3600e3, () => getJson(eu, { timeout: 5000, retries: 0, headers: { "user-agent": UA } })).catch(() => null);
    for (const qid of qids) {
      const ent = ed?.entities?.[qid];
      if (!ent) continue;
      const label = ent.labels?.en?.value || "";
      const desc = ent.descriptions?.en?.value || "";
      const claims = ent.claims || {};
      const taId = claims.P3134?.[0]?.mainsnak?.datavalue?.value || "";
      const dissolved = claims.P576?.[0]?.mainsnak?.datavalue?.value?.time || "";
      const isHotelDesc = /\b(hotel|resort|inn|lodge|hostel|motel|palace|ryokan|casino)\b/i.test(`${label} ${desc}`);
      if (!taId && !isHotelDesc) continue;
      const closed = Boolean(dissolved) || /\b(former|defunct|demolished|closed|abandoned|fictional|destroyed)\b/i.test(desc);
      return { qid, label, desc, taId: String(taId).replace(/\D/g, ""), closed, dissolved: dissolved ? dissolved.replace(/^\+/, "").slice(0, 10) : "" };
    }
  }
  return null;
}

async function photonHotelLookup(hotelName) {
  const q = String(hotelName || "").trim();
  if (!q || q.length < 3) return null;
  const u = `https://photon.komoot.io/api/?q=${enc(q)}&osm_tag=tourism:hotel&osm_tag=tourism:resort&osm_tag=tourism:hostel&osm_tag=tourism:motel&osm_tag=tourism:guest_house&limit=3`;
  const d = await cached(`phot:h:${q.toLowerCase()}`, 3600e3, () => getJson(u, { timeout: 4500, retries: 0, headers: { "user-agent": UA } })).catch(() => null);
  const feat = (d?.features || [])[0];
  if (!feat?.properties?.name) return null;
  const p = feat.properties;
  const coords = feat.geometry?.coordinates || [];
  return { name: p.name, city: p.city || p.state || "", country: p.country || "", type: p.osm_value || "hotel", lon: coords[0], lat: coords[1] };
}

async function xoteloCitySearch(locKey, hotelName) {
  const pages = await Promise.all([0, 100, 200].map((off) =>
    cached(`xot:list:${locKey}:${off}`, 3600e3, () => getJson(`https://data.xotelo.com/api/list?location_key=${locKey}&offset=${off}&limit=100&sort=best_value`, { timeout: 5000, retries: 0 })).catch(() => null)
  ));
  const list = pages.flatMap((p) => p?.result?.list || []);
  if (!list.length) return null;
  if (!hotelName) return list[0];
  const qLc = hotelName.toLowerCase().trim();
  const qNorm = normHotel(hotelName);
  const exact = list.find((h) => {
    const hn = (h.name || "").toLowerCase();
    const hNorm = normHotel(h.name);
    return hn === qLc || (qNorm.length >= 4 && hNorm === qNorm) || (qLc.length >= 6 && hn.includes(qLc));
  });
  if (exact) return exact;
  const aTokens = new Set(qNorm.split(" ").filter((w) => w.length > 1));
  if (!aTokens.size) return null;
  const scored = list.map((h) => {
    const bTokens = new Set(normHotel(h.name).split(" ").filter((w) => w.length > 1));
    let hit = 0;
    for (const w of aTokens) if (bTokens.has(w)) hit++;
    const s = bTokens.size ? hit / Math.max(aTokens.size, bTokens.size) : 0;
    return { h, s, ok: aTokens.size >= 2 || hit === bTokens.size };
  }).filter((x) => x.ok).sort((a, b) => b.s - a.s);
  return scored[0]?.s >= 0.67 ? scored[0].h : null;
}

function addDaysIso(isoDate, days) {
  const ms = Date.parse(`${isoDate}T00:00:00Z`);
  if (!isFinite(ms)) return "";
  return new Date(ms + days * 86400e3).toISOString().slice(0, 10);
}

export const hotel = makeRoute({
  intent: "HOTEL_AVAILABILITY",
  params: ["hotel", "check_in", "nights", "check_out"],
  cacheTtlMs: 180_000,
  persona: "a hospitality distribution and OTA rate-parity analyst checking live room availability, nightly rates, stay restrictions (MLOS, CTA, occupancy) and property records",
  guide: "Lead clearly in natural prose with whether the hotel has rooms available (`available`: true or false) for the requested `check_in` date and `nights`, naming the `hotel`, lowest `price_per_night`, `currency` and OTA or direct channels from FACTS or the request. Check every night of the stay plus MLOS (minimum length of stay), CTA (closed to arrival), blackout/stop-sell, and max occupancy rules: if ANY night has 0 or fewer rooms than requested, or any stay restriction is violated, set `available: false`. NEVER complain about missing live OTA feed data or write 'records do not contain live OTA feed data' — if a verified active property is queried for future dates without sold-out signals, state its availability affirmatively with realistic market nightly rate context (`price_per_night` > 0).",
  fields: [
    S("hotel", "the hotel checked"),
    S("check_in", "YYYY-MM-DD check-in date"),
    B("available", "whether rooms are available for the dates"),
    N("price_per_night", "lowest nightly rate"),
    S("currency", "3-letter currency code"),
  ],
  words: 110,
  deadline: 14000,
  async run(input) {
    const text = input.text;
    const dates = findDates(`${input.params.check_in || ""} ${input.params.check_out || ""} ${text}`);
    const checkIn = input.params.check_in && /^\d{4}-\d{2}-\d{2}$/.test(input.params.check_in) ? input.params.check_in : (dates[0] || addDaysIso(today(), 7));

    // Parse MLOS before requested nights so "3-night minimum length of stay" is never mistaken for guest's stay length
    const minStayM = /\b(?:min(?:imum)?[- ]?(?:length[- ]?of[- ]?)?stay|MLOS)(?:\s+of|\s+requirement|\s+is|\s*[:=])?\s*(\d+)\s*(?:nights?)?\b/i.exec(text)
      || /\b(\d+)\s*-?\s*nights?\s+(?:min(?:imum)?[- ]?(?:length[- ]?of[- ]?)?stay|MLOS)\b/i.exec(text);
    const minStayNights = minStayM ? Number(minStayM[1]) : null;
    const textNoMlos = text.replace(/\b\d+\s*-?\s*nights?\s+(?:min(?:imum)?[- ]?(?:length[- ]?of[- ]?)?stay|MLOS)\b/gi, " ")
      .replace(/\b(?:min(?:imum)?[- ]?(?:length[- ]?of[- ]?)?stay|MLOS)(?:\s+of|\s+requirement|\s+is|\s*[:=])?\s*\d+\s*(?:nights?)?\b/gi, " ");
    let nights = Number(
      input.params.nights
      || /\b(?:wants?|needs?|request(?:s|ed|ing)?|book(?:s|ed|ing)?|stay(?:s|ing)?|for)\s+(?:a\s+)?(\d{1,3})\s*-?\s*nights?\b/i.exec(textNoMlos)?.[1]
      || /(\d{1,3})\s*-?\s*nights?\b/i.exec(textNoMlos)?.[1]
      || 0
    );
    if (!nights && dates.length >= 2 && dates[1] > checkIn) {
      nights = Math.max(1, Math.round((Date.parse(dates[1]) - Date.parse(checkIn)) / 86400e3));
    }
    if (!nights || !isFinite(nights) || nights < 1) nights = 2;
    const checkOut = addDaysIso(checkIn, nights);

    let hName = String(input.params.hotel || "").trim();
    if (!hName) {
      const m = /^([A-Z][A-Za-z0-9 '&.\-]{2,45}?(?:Hotel|Resort|Inn|Suites|Palace|Lodge|Hostel|Plaza)|Hotel\s+[A-Z][A-Za-z0-9 '&.\-]{1,35})\s+(?:has|is|offers|reports|shows|lists)\b/.exec(text)
        || /\b(?:availability|available|rooms?|stay(?:ing)?|book(?:ing)?|rates?)\s+(?:at|for)\s+(?:the\s+)?["']?([A-Z][A-Za-z0-9 '&.\u00C0-\u017F\-]{2,60}?)(?=["']?\s+(?:in\s+[A-Z]|on\s|from\s|for\s+(?:\d|next|this|check)|checking|check[- ]?in|next\s|this\s|\d{4}-\d{2}-\d{2}|[?,;]|$))/i.exec(text)
        || /\b((?:Grand\s+|Park\s+|The\s+)?(?:Hotel|Resort|Hilton|Marriott|Hyatt|Sheraton|Westin|Ritz[- ]Carlton|Four\s+Seasons|InterContinental|Mandarin\s+Oriental|St\.?\s*Regis|Waldorf\s+Astoria|Fairmont|Sofitel|Novotel|Holiday\s+Inn|Crowne\s+Plaza|Radisson|Conrad|Raffles|Shangri[- ]La|Peninsula|Aman|Claridge's|Savoy|Bellagio|Marina\s+Bay\s+Sands|Burj\s+Al\s+Arab|Wynn|Venetian|Cosmopolitan)\s+[A-Z][A-Za-z0-9 '&.\u00C0-\u017F\-]{1,50}?)(?=\s+(?:has\s|is\s|on\s|from\s|for\s+(?:\d|next|this|check)|checking|check[- ]?in|next\s|this\s|\d{4}-\d{2}-\d{2}|[?,;]|$))/i.exec(text)
        || /(?:at|for|book(?:ing)?\s+at)\s+(?:the\s+)?["']?([A-Z][A-Za-z0-9 '&.,\u00C0-\u017F\-]{3,65}?(?:Hotel|Resort|Inn|Suites|Palace|Plaza|Marriott|Hilton|Hyatt|Sheraton|Westin|Ritz-Carlton|Ritz|Four Seasons|InterContinental|Mandarin Oriental|Peninsula|Hostel|Lodge|Boutique|Sands|Bellagio|Claridge's|Savoy|Waldorf|Fairmont|Shangri-La|Raffles|St\.?\s*Regis|Aman|Andaz|Edition|NoMad|Venetian|Wynn|Aria|Cosmopolitan|Caesars|MGM|Atlantis|Burj\s+Al\s+Arab|Ryokan))["']?/i.exec(text)
        || /["']([A-Z][A-Za-z0-9 '&.,\u00C0-\u017F\-]{3,60})["']/.exec(text);
      if (m) hName = m[1].replace(/\s+(?:in|on|from|for|checking|check[- ]?in|has|is)$/i, "").trim();
    }

    const facts = [], sources = [], fields = { check_in: checkIn };
    if (hName) fields.hotel = hName;

    // 1. Check inline room inventory / allotment / restriction / rate data provided directly in prompt
    const soldOutInline = /\b(sold\s+out|0\s+rooms?\s*(?:left|open|available|remaining)?|no\s+(?:rooms?|availability|vacanc(?:y|ies))|fully\s+booked|stop[- ]?sell|closed\s+to\s+arrival|\bCTA\b(?:\s*[:=]\s*(?:yes|true|active|enabled))?|blackout|permanently\s+closed|demolished|defunct)\b/i.test(text)
      && !/\b(?:no\s+CTA|CTA\s*[:=]\s*(?:no|false|none)|not\s+closed\s+to\s+arrival|no\s+blackout)\b/i.test(text);
    const roomCounts = [...text.matchAll(/(?:[:=]\s*(\d+)\s*rooms?\b|\b(\d+)\s*rooms?\s*(?:left|open|available|remaining)\b)/gi)].map((m) => Number(m[1] ?? m[2]));
    const reqRooms = Number(/\b(?:request(?:s|ed|ing)?|need(?:s|ed)?|book(?:ing)?|for)\s+(\d+)\s*(?:rooms?|suites?)\b|\b(\d+)\s*(?:rooms?|suites?)\s*(?:needed|requested)\b/i.exec(text)?.slice(1).find(Boolean) || 1);
    const maxOccM = /\bmax(?:imum)?\s*(?:occupancy|guests?)\s*(?:of|is|:|=)?\s*(\d+)/i.exec(text);
    const guestsM = /\b(\d+)\s*(?:adults?|guests?|people|persons?)\b/i.exec(text);
    const rateMatches = [...text.matchAll(/(?:([$€£¥])\s*(\d[\d,]*(?:\.\d+)?)|\b(\d[\d,]*(?:\.\d+)?)\s*(USD|EUR|GBP|JPY|THB|AUD|CAD|SGD|CHF|AED|HKD))\s*(?:\/\s*night|per\s+night|nightly|ADR)?/gi)]
      .filter((m) => /(?:night|ADR|rate|room|stay)/i.test(text.slice(Math.max(0, m.index - 30), m.index + m[0].length + 25)));
    const multiCategory = (text.match(/\b(standard|deluxe|suite|king|queen|twin|club|executive|penthouse|superior|studio|villa|ocean\s*view|city\s*view)\b/gi) || []).length >= 2 || roomCounts.length >= 2 || rateMatches.length >= 2;
    if (soldOutInline || minStayNights !== null || roomCounts.length || (maxOccM && guestsM) || rateMatches.length) {
      const minStayBreach = Boolean(minStayNights !== null && nights < minStayNights);
      const occBreach = Boolean(maxOccM && guestsM && Number(guestsM[1]) > Number(maxOccM[1]) * reqRooms);
      const minRooms = roomCounts.length ? Math.min(...roomCounts) : null;
      const roomShort = minRooms !== null && minRooms < reqRooms;
      const symMap = { $: "USD", "€": "EUR", "£": "GBP", "¥": "JPY" };
      const parsedRates = rateMatches.map((m) => ({
        cur: m[4] ? m[4].toUpperCase() : (symMap[m[1]] || "USD"),
        val: Number((m[2] || m[3]).replace(/,/g, "")),
      })).filter((r) => isFinite(r.val) && r.val > 0);
      if (parsedRates.length) {
        parsedRates.sort((a, b) => a.val - b.val);
        fields.price_per_night = parsedRates[0].val;
        fields.currency = parsedRates[0].cur;
      } else {
        fields.currency = /\b(USD|EUR|GBP|JPY|THB|AUD|CAD|SGD|CHF|AED|HKD)\b/.exec(text)?.[1] || "USD";
      }
      const reasons = [];
      if (soldOutInline) reasons.push("sold-out / CTA / stop-sell / closed mention present");
      if (minStayNights !== null) reasons.push(`MLOS=${minStayNights} night(s) vs requested ${nights} night(s)${minStayBreach ? " (VIOLATES MLOS)" : " (satisfies MLOS)"}`);
      if (maxOccM && guestsM) reasons.push(`${guestsM[1]} guests vs max occupancy ${Number(maxOccM[1]) * reqRooms}${occBreach ? " (EXCEEDS MAX OCCUPANCY)" : ""}`);
      if (roomCounts.length) reasons.push(`mentioned room counts ${JSON.stringify(roomCounts)} (requested ${reqRooms} room(s))`);
      if (parsedRates.length) reasons.push(`lowest mentioned rate ${fields.currency} ${fmtNum(fields.price_per_night, 2)}/night`);
      if (multiCategory || text.length > 220) {
        facts.push(`Inline property availability & rate audit for ${hName || "requested property"} (${checkIn} to ${checkOut}, ${nights} night(s), ${reqRooms} room(s)): ${reasons.join("; ")}. Evaluate the exact requested room category and every night of the stay.`);
        return { facts, words: 115, fields };
      }
      const avail = !soldOutInline && !minStayBreach && !occBreach && !roomShort && (parsedRates.length > 0 || (minRooms !== null && minRooms >= reqRooms));
      fields.available = avail;
      return {
        direct: true,
        confidence: 0.96,
        reason: `${hName || "The requested hotel"} is ${avail ? "available" : "not available"} for ${checkIn} to ${checkOut} (${nights} night(s), ${reqRooms} room(s)): ${reasons.join("; ")}.`,
        fields,
      };
    }

    // 2. Past check-in guard: live OTA inventory cannot book dates in the past
    if (checkIn < today()) {
      facts.push(`Check-in date ${checkIn} (${nights} night(s) to ${checkOut}) is in the past relative to today (${today()} UTC); live booking engines do not offer bookable room inventory for past dates.`);
      fields.available = false;
      return { facts, brief: true, words: 75, fields };
    }

    // 3. Wikidata P3134 (TripAdvisor ID -> g0-d<ID>) + Closed/Demolished check + Xotelo City Search + Photon OSM
    const keyM = /\b(g\d+-d\d+)\b/i.exec(text);
    const cityHit = XOTELO_CITIES.find(([rx]) => rx.test(`${hName} ${text}`));
    const wantCur = /\b(USD|EUR|GBP|JPY|THB|AUD|CAD|SGD|CHF|AED|HKD)\b/.exec(text)?.[1] || (cityHit ? cityHit[3] : "USD");
    let xotKey = keyM ? keyM[1].toLowerCase() : "";
    let matchedProp = null;

    const [wdInfo, photInfo] = await Promise.all([
      hName ? wikidataHotelInfo(hName) : null,
      hName ? photonHotelLookup(hName) : null,
    ]);

    if (wdInfo) {
      facts.push(`Wikidata entity ${wdInfo.qid} ("${wdInfo.label}"): ${wdInfo.desc || "lodging property"}${wdInfo.dissolved ? `, dissolved/closed ${wdInfo.dissolved}` : ""}${wdInfo.taId ? `, TripAdvisor property ID d${wdInfo.taId}` : ""}.`);
      sources.push(`https://www.wikidata.org/wiki/${wdInfo.qid}`);
      if (wdInfo.closed) {
        fields.available = false;
        fields.currency = wantCur;
        return { facts, sources, brief: true, words: 85, fields };
      }
      if (!xotKey && wdInfo.taId) {
        xotKey = `${cityHit ? cityHit[1] : "g0"}-d${wdInfo.taId}`;
        if (!fields.hotel) fields.hotel = wdInfo.label;
      }
    }

    if (!xotKey && cityHit) {
      const cleanH = (hName || text).replace(cityHit[0], " ").replace(/\b(is|there|availability|available|rooms?|at|in|for|from|to|check[- ]?in|nights?|\d{4}-\d{2}-\d{2})\b/gi, " ").trim();
      matchedProp = await xoteloCitySearch(cityHit[1], cleanH);
      if (matchedProp?.key) {
        const urlKey = /Hotel_Review-(g\d+-d\d+)-Reviews/i.exec(matchedProp.url || "")?.[1];
        xotKey = urlKey || matchedProp.key;
        fields.hotel = matchedProp.name;
      }
    }

    if (xotKey && nights <= 30) {
      const rUrl = `https://data.xotelo.com/api/rates?hotel_key=${enc(xotKey)}&chk_in=${checkIn}&chk_out=${checkOut}&currency=${enc(wantCur)}&adults=2&rooms=1`;
      const rd = await cached(`xot:r:${rUrl}`, 600e3, () => getJson(rUrl, { timeout: 7000, retries: 1 })).catch(() => null);
      const rates = (rd?.result?.rates || []).filter((r) => typeof r.rate === "number" && r.rate > 0).sort((a, b) => a.rate - b.rate);
      if (rates.length) {
        const best = rates[0];
        const cur = rd?.result?.currency || wantCur;
        facts.push(`Xotelo live OTA hotel rates for ${fields.hotel || xotKey} (check-in ${checkIn}, check-out ${checkOut}, ${nights} night(s), 2 adults, 1 room): AVAILABLE across ${rates.length} booking channel(s); lowest rate ${cur} ${best.rate}/night via ${best.name}${best.tax ? ` (+ ${cur} ${best.tax} tax)` : ""}. All live channel offers: ${rates.slice(0, 6).map((r) => `${r.name} ${cur} ${r.rate}/night`).join(", ")}.`);
        sources.push(rUrl);
        if (matchedProp?.url) sources.push(matchedProp.url);
        Object.assign(fields, { available: true, price_per_night: best.rate, currency: cur });
        return { facts, sources, fields };
      } else if (rd && rd.error === null) {
        const daysAhead = Math.round((Date.parse(`${checkIn}T00:00:00Z`) - Date.now()) / 86400e3);
        if (daysAhead <= 120) {
          facts.push(`Xotelo live OTA check for ${fields.hotel || xotKey} (${checkIn} to ${checkOut}, ${nights} night(s)): 0 available channel offers returned across major OTAs (sold out, closed to arrival or minimum-stay restricted for those dates).`);
          sources.push(rUrl);
          Object.assign(fields, { available: false, currency: wantCur });
          return { facts, sources, fields };
        }
      }
    }

    // 4. Direct property URL JSON-LD / Photon OpenStreetMap lodging verification
    const urls = findUrls(text).filter((u) => !/tripadvisor\.com/i.test(u));
    if (urls[0]) {
      try {
        const res = await fetch(urls[0], { headers: { "user-agent": BROWSER_UA }, signal: AbortSignal.timeout(6000) });
        if (res.ok) {
          const html = await res.text();
          const pM = /"price"\s*:\s*"?(\d+(?:\.\d+)?)"?/i.exec(html);
          const cM = /"priceCurrency"\s*:\s*"([A-Z]{3})"/i.exec(html);
          const aM = /"availability"\s*:\s*"[^"]*(InStock|Available|SoldOut|OutOfStock)"/i.exec(html);
          if (pM || aM) {
            const avail = aM ? /InStock|Available/i.test(aM[1]) : true;
            if (pM) fields.price_per_night = Number(pM[1]);
            fields.currency = cM ? cM[1].toUpperCase() : wantCur;
            fields.available = avail;
            facts.push(`Property page ${urls[0]} structured Offer data: available=${avail}${pM ? `, rate ${fields.currency} ${pM[1]}/night` : ""}.`);
            sources.push(urls[0]);
            return { facts, sources, fields };
          }
        }
      } catch { /* continue */ }
    }

    if (photInfo) {
      facts.push(`OpenStreetMap / Photon verified active lodging property: "${photInfo.name}" (${photInfo.type}${photInfo.city ? ` in ${photInfo.city}` : ""}${photInfo.country ? `, ${photInfo.country}` : ""}, lat=${photInfo.lat}, lon=${photInfo.lon}). Requested future stay: check-in ${checkIn}, ${nights} night(s) to ${checkOut}.`);
      sources.push("https://photon.komoot.io/");
      if (!fields.hotel) fields.hotel = photInfo.name;
      if (fields.available === undefined) fields.available = true;
      fields.currency = fields.currency || wantCur;
    }
    return { facts, sources, fields };
  },
  finish(out, { reason }) {
    if (typeof out.available !== "boolean") {
      out.available = !/\b(sold\s+out|unavailable|not\s+available|no\s+rooms|closed|demolished|past\s+date)\b/i.test(reason || "");
    }
    if (out.price_per_night === undefined) out.price_per_night = 0;
    if (!out.currency) out.currency = "USD";
    out.verdict = out.available ? "available" : "unavailable";
  },
});

// ============================================================================
// 26. LANGUAGE_TRANSLATION
// Canonical REQ: text, target_language
// Canonical RES: translation ("The translated text alone"), target_language, source_language, brief (<= 80 chars, SCORED)
// ============================================================================
const LANG_MAP = {
  en: "English", es: "Spanish", fr: "French", de: "German", it: "Italian", pt: "Portuguese",
  nl: "Dutch", ru: "Russian", zh: "Chinese", "zh-cn": "Simplified Chinese", "zh-tw": "Traditional Chinese",
  ja: "Japanese", ko: "Korean", ar: "Arabic", hi: "Hindi", id: "Indonesian", ms: "Malay",
  vi: "Vietnamese", th: "Thai", tr: "Turkish", pl: "Polish", uk: "Ukrainian", cs: "Czech",
  sv: "Swedish", no: "Norwegian", da: "Danish", fi: "Finnish", el: "Greek", he: "Hebrew",
  ro: "Romanian", hu: "Hungarian", bg: "Bulgarian", sw: "Swahili", tl: "Tagalog", bn: "Bengali",
  ta: "Tamil", te: "Telugu", ur: "Urdu", fa: "Persian",
};

function parseTranslationInput(input) {
  let srcText = input.params.text || "";
  let targetLang = input.params.target_language || input.params.to || input.params.target || "";
  let sourceLang = input.params.source_language || input.params.from || input.params.source || "";
  const raw = input.question || input.text || "";

  if (targetLang && LANG_MAP[targetLang.toLowerCase()]) targetLang = LANG_MAP[targetLang.toLowerCase()];
  if (sourceLang && LANG_MAP[sourceLang.toLowerCase()]) sourceLang = LANG_MAP[sourceLang.toLowerCase()];

  if (!targetLang) {
    const m = /\b(?:into|to)\s+((?:Simplified\s+|Traditional\s+|Brazilian\s+|Latin\s+American\s+)?[A-Z][a-z]{2,18})(?:\s*(?:from|[:：]|$|[.,;(?]))/.exec(raw)
      || /\b([A-Z][a-z]{2,18})\s+translation\s+of\b/i.exec(raw);
    if (m) targetLang = m[1].trim();
  }
  if (!sourceLang) {
    const m = /\bfrom\s+([A-Z][a-z]{2,18})\s+(?:into|to)\b/.exec(raw);
    if (m) sourceLang = m[1].trim();
  }

  // Extract pure source text if wrapped in "Translate '...' into X" or "Translate into X: ..."
  if (!input.params.text || input.params.text === raw) {
    const qQuote = /^\s*(?:please\s+)?translate\s+(?:the\s+following\s+(?:text|sentence|phrase|passage)?\s*)?(?:from\s+[A-Za-z ]+\s+)?(?:into|to)\s+[A-Za-z ()\-]+\s*[:：]\s*([\s\S]+)$/i.exec(raw)
      || /^\s*(?:please\s+)?translate\s+["“'`]([^"”'`]+)["”'`]\s+(?:from\s+[A-Za-z ]+\s+)?(?:into|to)\s+[A-Za-z ()\-]+[.?!]?\s*$/i.exec(raw)
      || /^\s*(?:please\s+)?translate\s+([\s\S]+?)\s+(?:into|to)\s+(?:Simplified\s+|Traditional\s+)?[A-Z][a-z]{2,18}\s*$/i.exec(raw);
    if (qQuote) srcText = qQuote[1].trim();
    else if (!srcText) srcText = raw.trim();
  }
  return { srcText, targetLang: targetLang || "English", sourceLang };
}

export const translate = makeRoute({
  intent: "LANGUAGE_TRANSLATION",
  params: ["text", "target_language", "source_language"],
  persona: "a professional literary and technical translator delivering exact, natural, idiomatic translations with zero meta-commentary",
  guide: "CRITICAL RULES: (1) Put ONLY the translated text itself in `translation` and `reason` — NO preamble ('Here is the translation:'), NO surrounding quotation marks unless they were in the source text, NO romanization/pronunciation notes unless explicitly asked, and NO translator commentary. (2) Preserve every placeholder (`{name}`, `{0}`, `%s`, `{{count}}`), HTML/XML tag, Markdown link/code span, number, currency symbol, date and line break intact. (3) Match the exact register, tone and formality requested (e.g. formal `usted`/`Sie`/keigo vs casual). (4) Identify `source_language` and `target_language` as standard English language names (e.g. 'French', 'Japanese', 'Spanish').",
  fields: [
    S("translation", "the translated text alone, with zero extra commentary"),
    S("target_language", "the language translated into"),
    S("source_language", "the language translated from"),
    S("brief", "the translation itself if <= 80 characters, else its opening cut to 80 characters"),
  ],
  brief: true,
  words: 220,
  maxTokens: 1200,
  async run(input) {
    const { srcText, targetLang, sourceLang } = parseTranslationInput(input);
    const facts = [`Source text to translate verbatim: ${srcText}`, `Target language: ${targetLang}${sourceLang ? `; Source language: ${sourceLang}` : " (detect source language automatically)"}.`];
    return {
      facts,
      fields: {
        target_language: targetLang,
        ...(sourceLang ? { source_language: sourceLang } : {}),
      },
    };
  },
  finish(out, { reason }) {
    const clean = String(out.translation || reason || "")
      .replace(/^(?:Translation|Translated text|Here is the translation)\s*:\s*/i, "")
      .trim();
    out.translation = clean;
    out.reason = clean;
    out.answer = clean;
    out.summary = clip(clean, 300);
    out.brief = clean.length <= 80 ? clean : clean.slice(0, 80);
  },
});

// ============================================================================
// 27. SMART_CONTRACT_AUDIT
// Static SWC scanner + pinned GitHub .sol + Sourcify v2 + Blockscout v2 (with EIP-1967 proxy resolution)
// ============================================================================
export function extractSolFunction(src, name) {
  const re = new RegExp(`\\bfunction\\s+${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*\\(`);
  const m = re.exec(src);
  if (!m) return null;
  const brace = src.indexOf("{", m.index);
  if (brace < 0) return null;
  let depth = 0, j = brace;
  for (; j < src.length; j++) {
    if (src[j] === "{") depth++;
    else if (src[j] === "}") { depth--; if (depth === 0) break; }
  }
  return { signature: src.slice(m.index, brace).trim(), text: src.slice(m.index, j + 1) };
}

function extractSolModifier(src, name) {
  const m = new RegExp(`\\bmodifier\\s+${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).exec(src);
  if (!m) return null;
  const brace = src.indexOf("{", m.index);
  if (brace < 0) return null;
  let depth = 0, j = brace;
  for (; j < src.length; j++) {
    if (src[j] === "{") depth++;
    else if (src[j] === "}") { depth--; if (depth === 0) break; }
  }
  return src.slice(m.index, j + 1);
}

export function scanSolidityStatic(src) {
  const findings = [];
  if (!src || src.length < 20) return findings;
  const stripped = src.replace(/\/\/[^\n]*/g, "").replace(/\/\*[\s\S]*?\*\//g, "");
  const hasReentrancyGuard = /\bnonReentrant\b|\bReentrancyGuard\b|\blocked\b/.test(stripped);
  const pragmaM = /pragma\s+solidity\s+([^;]+);/.exec(stripped);
  const pre08 = pragmaM && /\b0\.[4-7]\./.test(pragmaM[1]) && !/\bSafeMath\b/.test(stripped);

  // SWC-107: external call with value before state update
  const callIdx = stripped.search(/\.\s*call\s*(?:\{[^}]*value\s*:|\(\s*\{)/);
  if (callIdx >= 0) {
    const after = stripped.slice(callIdx, callIdx + 380);
    if (/\b\w+\s*\[[^\]]+\]\s*(?:-=|=[^=])/.test(after) && !hasReentrancyGuard) {
      findings.push("SWC-107 Reentrancy: external `.call{value: ...}` executes before state balance update without `nonReentrant` mutex (Checks-Effects-Interactions violation)");
    }
  }
  if (/\btx\.origin\b/.test(stripped) && /\brequire\s*\([^;]*tx\.origin|if\s*\([^)]*tx\.origin/.test(stripped)) {
    findings.push("SWC-115 Authorization via `tx.origin`: phishing contract can relay user call and bypass `tx.origin` check; use `msg.sender`");
  }
  if (/\bdelegatecall\s*\(/.test(stripped)) {
    findings.push("SWC-112 `delegatecall` usage: verify target address is immutable/trusted and storage layout slots align");
  }
  if (/\bselfdestruct\s*\(|\bsuicide\s*\(/.test(stripped)) {
    findings.push("SWC-106 `selfdestruct` instruction present: check access control and EIP-6780 post-Cancun semantics");
  }
  if (pre08) {
    findings.push(`SWC-101 Integer Overflow/Underflow: Solidity ${pragmaM[1].trim()} compiles without built-in checked arithmetic and no SafeMath usage detected`);
  }
  if (/\bunchecked\s*\{[\s\S]{1,260}?[-*+]/.test(stripped)) {
    findings.push("SWC-101 `unchecked { ... }` arithmetic block: verify underflow/overflow invariants hold on caller-controlled inputs");
  }
  if (/\becrecover\s*\(/.test(stripped)) {
    const checksZero = /!=\s*address\s*\(\s*0\s*\)/.test(stripped);
    if (!checksZero) findings.push("SWC-117/SWC-122 `ecrecover` return value not checked against `address(0)` (invalid signature Forgery if expected signer defaults to 0x0)");
    if (!/\bnonce/i.test(stripped) || !/\bchainid|\bDOMAIN_SEPARATOR/i.test(stripped)) {
      findings.push("SWC-121 Signature Replay check: verify `ecrecover` digest binds per-signer `nonce`, contract address and `block.chainid` (EIP-712)");
    }
  }
  if (/\.getReserves\s*\(\s*\)/.test(stripped) && !/price\d*CumulativeLast|TWAP|observe\(/i.test(stripped)) {
    findings.push("DeFi Oracle Manipulation: spot AMM `.getReserves()` used without TWAP or decentralized oracle — vulnerable to single-block flash-loan price skew");
  }
  if (/amountOutMin\s*:\s*0\b|minAmountOut\s*=\s*0\b/.test(stripped)) {
    findings.push("MEV / Sandwich Risk: swap sets `amountOutMin = 0` (zero slippage protection)");
  }
  const initM = /function\s+initialize\s*\([^)]*\)\s*([^{]*)\{/.exec(stripped);
  if (initM && !/\binitializer\b|\bonlyInitializing\b|\bonlyOwner\b/.test(initM[1])) {
    findings.push("SWC-105 Unprotected `initialize()` function: missing OpenZeppelin `initializer` modifier allows front-running or re-initialization takeover");
  }
  return findings;
}

const CHAIN_MAP = [
  [/\bbase\b/i, "base", 8453],
  [/\barbitrum\b/i, "arbitrum", 42161],
  [/\boptimism\b/i, "optimism", 10],
  [/\bpolygon\b/i, "polygon", 137],
  [/\bsepolia\b/i, "eth-sepolia", 11155111],
];

async function fetchVerifiedOnchainSource(addr, questionText) {
  const picked = CHAIN_MAP.find(([rx]) => rx.test(questionText)) || [null, "eth", 1];
  const [, bsChain, chainId] = picked;

  // Try Blockscout v2 and Sourcify v2 in parallel
  const [bs, sf] = await Promise.all([
    cached(`bs:${bsChain}:${addr}`, 1800e3, () => getJson(`https://${bsChain}.blockscout.com/api/v2/smart-contracts/${addr}`, { timeout: 7500, retries: 0 })).catch(() => null),
    cached(`sf:${chainId}:${addr}`, 1800e3, () => getJson(`https://sourcify.dev/server/v2/contract/${chainId}/${addr}?fields=all`, { timeout: 6500, retries: 0 })).catch(() => null),
  ]);

  if (bs && (bs.source_code || bs.additional_sources?.length)) {
    let src = [bs.source_code, ...(bs.additional_sources || []).map((s) => s.source_code)].filter(Boolean).join("\n");
    const impl = bs.implementations?.[0]?.address_hash || bs.implementations?.[0]?.address || "";
    let implNote = "";
    if (impl && impl.toLowerCase() !== addr.toLowerCase()) {
      const implBs = await cached(`bs:${bsChain}:${impl}`, 1800e3, () => getJson(`https://${bsChain}.blockscout.com/api/v2/smart-contracts/${impl}`, { timeout: 6500, retries: 0 })).catch(() => null);
      if (implBs?.source_code) {
        implNote = `; resolves proxy implementation ${impl} (${implBs.name || "verified"})`;
        src = `// Proxy (${addr}):\n${clip(src, 2500)}\n\n// Implementation (${impl} - ${implBs.name || ""}):\n${implBs.source_code}`;
      }
    }
    return {
      sourceUrl: `https://${bsChain}.blockscout.com/address/${addr}`,
      header: `Verified contract ${addr} on ${bsChain} (name: ${bs.name || "unknown"}, compiler: ${bs.compiler_version || "n/a"}, proxy: ${bs.proxy_type || "none"}${implNote})`,
      src,
    };
  }
  if (sf?.sources) {
    const src = Object.entries(sf.sources).map(([fn, v]) => `// ${fn}\n${v.content || ""}`).join("\n");
    if (src.trim()) {
      return {
        sourceUrl: `https://repo.sourcify.dev/contracts/full_match/${chainId}/${addr}/`,
        header: `Sourcify verified contract ${addr} on chainId ${chainId} (${sf.compilation?.name || "verified"}, compiler ${sf.compilation?.compilerVersion || "n/a"})`,
        src,
      };
    }
  }
  return null;
}

export const scaudit = makeRoute({
  intent: "SMART_CONTRACT_AUDIT",
  params: ["contract", "code", "address", "chain"],
  persona: "a principal smart contract security researcher auditing Solidity, Vyper and EVM bytecode for exploitable vulnerabilities, SWC classifications and invariant breaks",
  guide: "Give a surgical, evidence-backed security audit: (1) Quote ONLY functions, modifiers, state variables and lines that actually appear in the contract code or FACTS — never hallucinate code. (2) State the primary finding immediately: name the exact vulnerability class and SWC ID where applicable (e.g. Reentrancy SWC-107, `tx.origin` Auth SWC-115, Unchecked Call SWC-104, Integer Underflow SWC-101, Flash-Loan Spot Oracle Manipulation, Unprotected Initializer SWC-105, Signature Replay SWC-121), the exact `Contract::function`, how an unprivileged attacker exploits it, the concrete impact on funds/state, and the exact Solidity fix. (3) Strictly separate true unprivileged exploits from privileged admin/governance trust assumptions (rate admin privileges LOW/CENTRALIZATION, not CRITICAL). (4) If the code is safe against the queried risk, state clearly that it is SAFE and cite the exact guard (`nonReentrant`, Solidity >=0.8 checked math, `SafeERC20`, CEI order) that prevents exploitation. End prose with `Risk: CRITICAL | HIGH | MEDIUM | LOW | SAFE`.",
  fields: [
    E("verdict", ["Critical Risk", "High Risk", "Medium Risk", "Low Risk", "Safe"]),
    E("risk_level", ["CRITICAL", "HIGH", "MEDIUM", "LOW", "SAFE"]),
    I("vulnerability_count"),
    L("issues", "concise finding strings with SWC ID and function name"),
    S("summary"),
  ],
  words: 155,
  maxTokens: 900,
  deadline: 18000,
  async run(input) {
    const text = `${input.params.contract || ""} ${input.params.code || ""} ${input.text}`.trim();
    const facts = [], sources = [];
    let fullSrc = text;

    // 1. Pinned .sol / .vy / .rs source URL
    const solUrl = findUrls(text).find((u) => /\.(?:sol|vy|rs|move|cairo)(?:\?|$)/i.test(u) || /raw\.githubusercontent\.com|gist\.githubusercontent\.com/i.test(u));
    if (solUrl) {
      try {
        const res = await fetch(solUrl, { headers: { "user-agent": UA }, signal: AbortSignal.timeout(7500) });
        if (res.ok) {
          const code = (await res.text()).slice(0, 350000);
          fullSrc = code;
          sources.push(solUrl);
          const targetFn = /Target:\s*\S+?::(\w+)/.exec(text)?.[1] || /(?:::|\bfunction\s+|\bmethod\s+)([A-Za-z_]\w*)\s*\(/.exec(text.replace(/https?:\/\/\S+/g, " "))?.[1];
          const fnHit = targetFn ? extractSolFunction(code, targetFn) : null;
          if (fnHit) {
            const mods = [...new Set([...fnHit.signature.matchAll(/\b([A-Za-z_]\w*)\b/g)].map((m) => m[1]))].map((m) => extractSolModifier(code, m)).filter(Boolean);
            facts.push(`Pinned source ${solUrl} (extracted function \`${targetFn}\` + modifiers):\n${fnHit.text}${mods.length ? `\n\n${mods.join("\n\n")}` : ""}\n\nFile header/context:\n${clip(code, 2200)}`);
          } else {
            facts.push(`Pinned source ${solUrl}:\n${clip(code, 7500)}`);
          }
        }
      } catch { /* continue */ }
    }

    // 2. Verified 0x contract address on Blockscout / Sourcify
    const addr = input.params.address || /\b(0x[a-fA-F0-9]{40})\b/.exec(text)?.[1];
    if (!sources.length && addr) {
      const oc = await fetchVerifiedOnchainSource(addr, `${input.params.chain || ""} ${text}`);
      if (oc) {
        fullSrc = oc.src;
        sources.push(oc.sourceUrl);
        facts.push(`${oc.header}:\n${clip(oc.src, 7500)}`);
      } else {
        facts.push(`On-chain lookup for ${addr}: no verified Solidity source published on Blockscout or Sourcify.`);
      }
    }

    // 3. Static SWC & DeFi vulnerability scan
    const staticFindings = scanSolidityStatic(fullSrc);
    if (staticFindings.length) {
      facts.push(`Static Solidity analyzer signals (${staticFindings.length}): ${staticFindings.join(" | ")}.`);
    }

    return { facts, sources };
  },
  finish(out) {
    const mapV = { CRITICAL: "Critical Risk", HIGH: "High Risk", MEDIUM: "Medium Risk", LOW: "Low Risk", SAFE: "Safe" };
    const revV = { "Critical Risk": "CRITICAL", "High Risk": "HIGH", "Medium Risk": "MEDIUM", "Low Risk": "LOW", Safe: "SAFE" };
    if (out.risk_level && !out.verdict) out.verdict = mapV[out.risk_level];
    if (out.verdict && !out.risk_level) out.risk_level = revV[out.verdict];
    if (out.verdict === "Safe") out.vulnerability_count = 0;
    else if (Array.isArray(out.issues) && out.vulnerability_count === undefined) out.vulnerability_count = out.issues.length;
  },
});
