// Dedicated Maritime IMO, MMSI Flag-State & Live Chainalysis On-Chain Sanctions Auditor (/maritime-wallet-audit)
import { screen, compact } from "./answer.mjs";

const MID_FLAGS = {
  "273": "Russian Federation", "422": "Iran", "445": "Democratic People's Republic of Korea",
  "351": "Panama", "352": "Panama", "353": "Panama", "354": "Panama", "370": "Panama", "371": "Panama", "372": "Panama",
  "636": "Liberia", "538": "Marshall Islands", "477": "Hong Kong", "563": "Singapore", "564": "Singapore",
  "249": "Malta", "212": "Cyprus", "311": "Bahamas", "232": "United Kingdom", "366": "United States",
};

export function checkImoDigits(text) {
  const m = /\bIMO\s*[:#-]?\s*(\d{7})\b/i.exec(String(text || ""));
  if (!m) return null;
  const d = m[1];
  const expected = (
    Number(d[0]) * 7 + Number(d[1]) * 6 + Number(d[2]) * 5 +
    Number(d[3]) * 4 + Number(d[4]) * 3 + Number(d[5]) * 2
  ) % 10;
  return { imo: d, checksum_valid: expected === Number(d[6]), expected_check_digit: expected };
}

export function checkMmsiFlag(text) {
  const m = /\bMMSI\s*[:#-]?\s*([2-7]\d{8})\b/i.exec(String(text || ""));
  if (!m) return null;
  const mid = m[1].slice(0, 3);
  return { mmsi: m[1], mid, flag_state: MID_FLAGS[mid] || "ITU Maritime Registry" };
}

export async function checkChainalysisOracle(text) {
  const m = /\b(0x[0-9a-fA-F]{40})\b/.exec(String(text || ""));
  if (!m) return null;
  const addr = m[1];
  const pad = addr.slice(2).toLowerCase().padStart(64, "0");
  try {
    const res = await fetch("https://eth.merkle.io", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0", id: 1, method: "eth_call",
        params: [{ to: "0x40C57923924B5c5c5455c48D93317139ADDaC8fb", data: `0xdf592f7d${pad}` }, "latest"],
      }),
      signal: AbortSignal.timeout(4500),
    }).then((r) => r.json());
    if (res?.result) {
      return { address: addr, oracle: "0x40C57923924B5c5c5455c48D93317139ADDaC8fb", sanctioned_on_chain: BigInt(res.result) === 1n };
    }
  } catch { /* index fallback */ }
  return null;
}

export async function maritimeWalletAudit(S, input) {
  const combined = `${input.name || ""} ${input.question || ""}`;
  const [imoInfo, mmsiInfo, oracleInfo] = await Promise.all([
    Promise.resolve(checkImoDigits(combined)),
    Promise.resolve(checkMmsiFlag(combined)),
    checkChainalysisOracle(combined),
  ]);

  const base = compact(screen(S, input));
  if (oracleInfo?.sanctioned_on_chain && !base.matched) {
    base.matched = true;
    base.match_score = 1;
    base.matches = [`${oracleInfo.address} (Chainalysis OFAC SDN On-Chain Oracle 0x40C5...C8fb; wallet)`];
    if (!base.lists.includes("OFAC SDN")) base.lists.unshift("OFAC SDN");
    base.answer = `Listed: wallet ${oracleInfo.address} is designated on the Chainalysis OFAC SDN on-chain oracle.`;
  }

  const notes = [];
  if (imoInfo) notes.push(`IMO ${imoInfo.imo} mod-10 check=${imoInfo.checksum_valid ? "valid" : "INVALID"}`);
  if (mmsiInfo) notes.push(`MMSI ${mmsiInfo.mmsi} flag=${mmsiInfo.flag_state}`);
  if (oracleInfo) notes.push(`Chainalysis OFAC Oracle=${oracleInfo.sanctioned_on_chain ? "DESIGNATED" : "CLEAR"}`);
  if (notes.length) base.answer = `${base.answer} [${notes.join("; ")}]`;

  return {
    ...base,
    verdict: base.matched ? "matched" : "clear",
    reason: base.answer,
    confidence: base.matched ? 0.99 : 0.96,
    ...(imoInfo ? { imo_verification: imoInfo } : {}),
    ...(mmsiInfo ? { mmsi_flag: mmsiInfo } : {}),
    ...(oracleInfo ? { onchain_oracle: oracleInfo } : {}),
  };
}
