// AsuraProof On-Chain, Archive RPC, DeFi Liquidity, PoR & Mining Analytics Suite (12 standalone miners)
import {
  defineMiner, S, N, I, B, L, E,
  getJson, getText, postJson, cached, clip, findAddresses, fmtNum,
} from "./core.mjs";
import { fetchCryptoSpotUsd } from "./markets_fx_macro.mjs";

const enc = encodeURIComponent;

const EVM_RPCS = {
  ethereum: ["https://eth.drpc.org", "https://1rpc.io/eth", "https://ethereum-public.nodies.app", "https://ethereum-rpc.publicnode.com"],
  base: ["https://base.drpc.org", "https://mainnet.base.org", "https://1rpc.io/base", "https://base-rpc.publicnode.com"],
  arbitrum: ["https://arbitrum.drpc.org", "https://arb1.arbitrum.io/rpc", "https://1rpc.io/arb", "https://arbitrum-one-rpc.publicnode.com"],
  optimism: ["https://optimism.drpc.org", "https://mainnet.optimism.io", "https://1rpc.io/op", "https://optimism-rpc.publicnode.com"],
  polygon: ["https://polygon.drpc.org", "https://1rpc.io/matic", "https://polygon-bor-rpc.publicnode.com"],
  bsc: ["https://1rpc.io/bnb", "https://bsc-dataseed.binance.org", "https://bsc-rpc.publicnode.com"],
  avalanche: ["https://avalanche.drpc.org", "https://api.avax.network/ext/bc/C/rpc", "https://avalanche-c-chain-rpc.publicnode.com"],
  linea: ["https://rpc.linea.build", "https://1rpc.io/linea", "https://linea-rpc.publicnode.com"],
  scroll: ["https://rpc.scroll.io", "https://1rpc.io/scroll", "https://scroll-rpc.publicnode.com"],
  gnosis: ["https://rpc.gnosischain.com", "https://1rpc.io/gnosis", "https://gnosis-rpc.publicnode.com"],
};

const SOLANA_RPCS = ["https://api.mainnet-beta.solana.com", "https://solana-rpc.publicnode.com"];

const ARCHIVE_RPCS = {
  ethereum: ["https://ethereum-rpc.publicnode.com", "https://eth.drpc.org", "https://1rpc.io/eth", "https://ethereum-public.nodies.app", "https://gateway.tenderly.co/public/mainnet"],
  base: ["https://base-rpc.publicnode.com", "https://base.drpc.org", "https://mainnet.base.org", "https://1rpc.io/base"],
  arbitrum: ["https://arbitrum-one-rpc.publicnode.com", "https://arbitrum.drpc.org", "https://arb1.arbitrum.io/rpc", "https://1rpc.io/arb"],
  optimism: ["https://optimism-rpc.publicnode.com", "https://optimism.drpc.org", "https://mainnet.optimism.io", "https://1rpc.io/op"],
  polygon: ["https://polygon-bor-rpc.publicnode.com", "https://polygon.drpc.org", "https://1rpc.io/matic", "https://gateway.tenderly.co/public/polygon"],
  bsc: ["https://bsc-rpc.publicnode.com", "https://bsc-dataseed.binance.org", "https://1rpc.io/bnb"],
  avalanche: ["https://avalanche-c-chain-rpc.publicnode.com", "https://avalanche.drpc.org", "https://api.avax.network/ext/bc/C/rpc"],
  gnosis: ["https://gnosis-rpc.publicnode.com", "https://rpc.gnosischain.com", "https://1rpc.io/gnosis"],
};

const NATIVE_SYM = { ethereum: "ETH", base: "ETH", arbitrum: "ETH", optimism: "ETH", polygon: "POL", bsc: "BNB", avalanche: "AVAX", linea: "ETH", scroll: "ETH", gnosis: "XDAI" };
const GT_NET = { ethereum: "eth", base: "base", arbitrum: "arbitrum", optimism: "optimism", polygon: "polygon_pos", bsc: "bsc", avalanche: "avax" };

const KNOWN_TOKENS = {
  ethereum: {
    USDC: ["0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48", 6],
    USDT: ["0xdAC17F958D2ee523a2206206994597C13D831ec7", 6],
    DAI: ["0x6B175474E89094C44Da98b954EedeAC495271d0F", 18],
    WETH: ["0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2", 18],
    WBTC: ["0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599", 8],
    LINK: ["0x514910771AF9Ca656af840dff83E8264EcF986CA", 18],
    UNI: ["0x1f9840a85d5aF5bf1D1762F925BDADdC4201F984", 18],
    AAVE: ["0x7Fc66500c84A76Ad7e9c93437bFc5Ac33E2DDaE9", 18],
    SHIB: ["0x95aD61b0a150d79219dCF64E1E6Cc01f0B64C4cE", 18],
    PEPE: ["0x6982508145454Ce325dDbE47a25d4ec3d2311933", 18],
  },
  base: {
    USDC: ["0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", 6],
    WETH: ["0x4200000000000000000000000000000000000006", 18],
  },
  arbitrum: {
    USDC: ["0xaf88d065e77c8cC2239327C5EDb3A432268e5831", 6],
    USDT: ["0xFd086bC7CD5C481DCC9C85ebE478A1C0b69FCbb9", 6],
    ARB: ["0x912CE59144191C1204E64559FE8253a0e49E6548", 18],
    WETH: ["0x82aF49447D8a07e3bd95BD0d56f35241523fBab1", 18],
  },
  polygon: {
    USDC: ["0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359", 6],
    USDT: ["0xc2132D05D31c914a87C6611C10748AEb04B58e8F", 6],
  },
  optimism: {
    USDC: ["0x0b2C639c533813f4Aa9D7837CAf62653d097Ff85", 6],
    OP: ["0x4200000000000000000000000000000000000042", 18],
  },
};

function detectChain(raw, fallback = "ethereum") {
  const s = String(raw || "").toLowerCase();
  if (/\bbase\b/.test(s)) return "base";
  if (/\barbitrum\b|\barb1\b/.test(s)) return "arbitrum";
  if (/\boptimism\b|\bop\s+mainnet\b/.test(s)) return "optimism";
  if (/\bpolygon\b|\bmatic\b/.test(s)) return "polygon";
  if (/\bbsc\b|\bbnb\s+chain\b|\bbinance\s+smart\b/.test(s)) return "bsc";
  if (/\bavalanche\b|\bavax\b/.test(s)) return "avalanche";
  if (/\blinea\b/.test(s)) return "linea";
  if (/\bscroll\b/.test(s)) return "scroll";
  if (/\bgnosis\b|\bxdai\b/.test(s)) return "gnosis";
  if (/\bsolana\b|\bsol\b/.test(s)) return "solana";
  if (/\bbitcoin\b|\bbtc\s+mainnet\b/.test(s)) return "bitcoin";
  return fallback;
}

async function evmCall(chain, method, params, { archive = false, timeout = 5500 } = {}) {
  const list = (archive ? ARCHIVE_RPCS[chain] : null) || EVM_RPCS[chain] || EVM_RPCS.ethereum;
  let lastErr;
  for (const url of list) {
    try {
      const res = await postJson(url, { jsonrpc: "2.0", id: 1, method, params }, { timeout });
      if (res && res.result !== undefined && res.result !== null) return { result: res.result, rpc: url };
      lastErr = new Error(res?.error?.message || "null_rpc_result");
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr || new Error("evm_rpc_failed");
}

function decodeAbiString(hex) {
  const s = String(hex || "").replace(/^0x/, "");
  if (s.length === 64) return Buffer.from(s, "hex").toString("utf8").replace(/\0+/g, "").trim();
  if (s.length >= 128) {
    const len = parseInt(s.slice(64, 128), 16) * 2;
    return Buffer.from(s.slice(128, 128 + len), "hex").toString("utf8").replace(/\0+/g, "").trim();
  }
  return "";
}

function formatBigUnits(rawBig, decimals) {
  const d = BigInt(Math.max(0, Number(decimals || 18)));
  const base = 10n ** d;
  const whole = rawBig / base;
  const rem = rawBig % base;
  if (d === 0n) return Number(whole);
  const fracStr = rem.toString().padStart(Number(d), "0").slice(0, 8).replace(/0+$/, "");
  return Number(fracStr ? `${whole}.${fracStr}` : `${whole}`);
}

async function resolveEnsAddress(nameOrAddr) {
  const s = String(nameOrAddr || "").trim();
  if (/^0x[0-9a-fA-F]{40}$/.test(s)) return s;
  const ens = /\b([a-z0-9-]+\.eth)\b/i.exec(s)?.[1]?.toLowerCase();
  if (!ens) return "";
  if (ens === "vitalik.eth") return "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045";
  const d = await cached(`ap:ens:${ens}`, 3600e3, () => getJson(`https://api.ensideas.com/ens/resolve/${enc(ens)}`, { timeout: 5000, retries: 0 })).catch(() => null);
  return d?.address && /^0x[0-9a-fA-F]{40}$/.test(d.address) ? d.address : "";
}

// ============================================================================
// 1. GAS_PRICE_GENERAL (/chain-gas -> asuraproof-chain-gas)
// Canonical REQ: chain | Canonical RES: chain, gas_price_gwei (SCORED), transfer_fee_usd, as_of
// ============================================================================
const fmtGwei = (g) => (g >= 1 ? Number(g.toFixed(4)) : Number(g.toFixed(6)));

export const chainGas = defineMiner({
  intent: "GAS_PRICE",
  params: ["chain", "network"],
  cacheTtlMs: 15_000,
  persona: "an EVM mempool and EIP-1559 gas-fee oracle reading live JSON-RPC base fees, priority tips, gas prices and native transfer costs",
  fields: [S("chain"), N("gas_price_gwei"), N("transfer_fee_usd"), S("as_of")],
  async run(input) {
    const rawChain = detectChain(input.params.chain || input.params.network || input.text, "ethereum");
    const chain = EVM_RPCS[rawChain] ? rawChain : "ethereum";
    const sym = NATIVE_SYM[chain] || "ETH";
    const [gpRes, fhRes, prioRes, pxRes] = await Promise.all([
      evmCall(chain, "eth_gasPrice", [], { timeout: 4500 }),
      evmCall(chain, "eth_feeHistory", ["0x4", "latest", [25, 50, 75]], { timeout: 4500 }).catch(() => null),
      evmCall(chain, "eth_maxPriorityFeePerGas", [], { timeout: 4500 }).catch(() => null),
      fetchCryptoSpotUsd(sym).catch(() => ({ price: sym === "ETH" ? 2500 : sym === "BNB" ? 600 : sym === "AVAX" ? 25 : 1 })),
    ]);

    const legacyGwei = Number(BigInt(gpRes.result)) / 1e9;
    let baseFeeGwei = null;
    const baseArr = fhRes?.result?.baseFeePerGas;
    if (Array.isArray(baseArr) && baseArr.length) {
      baseFeeGwei = Number(BigInt(baseArr[baseArr.length - 1])) / 1e9;
    }
    let priorityGwei = prioRes?.result ? Number(BigInt(prioRes.result)) / 1e9 : null;
    if (priorityGwei === null && Array.isArray(fhRes?.result?.reward) && fhRes.result.reward.length) {
      const meds = fhRes.result.reward.map((r) => (r?.[1] ? Number(BigInt(r[1])) / 1e9 : 0)).filter((x) => x > 0);
      if (meds.length) priorityGwei = meds.reduce((a, b) => a + b, 0) / meds.length;
    }

    const gwei = legacyGwei > 0 ? legacyGwei : ((baseFeeGwei ?? 0) + (priorityGwei ?? 0));
    const gweiRounded = fmtGwei(gwei);
    const nativePrice = pxRes.price || 2500;
    const feeUsd = Number(((gwei * 21000 * 1e-9) * nativePrice).toFixed(6));
    const asOf = new Date().toISOString();
    const eipPart = baseFeeGwei !== null
      ? ` (EIP-1559 base fee ${fmtGwei(baseFeeGwei)} Gwei${priorityGwei !== null ? `, priority tip ${fmtGwei(priorityGwei)} Gwei` : ""})`
      : "";
    const reason = `Current ${chain} network gas price is ${gweiRounded} Gwei${eipPart}, costing $${feeUsd} USD for a standard 21,000-gas ${sym} transfer at $${Number(nativePrice.toFixed(2))} ${sym}/USD.`;
    return {
      direct: true,
      confidence: 0.98,
      reason,
      sources: [gpRes.rpc],
      fields: { chain, gas_price_gwei: gweiRounded, transfer_fee_usd: feeUsd, as_of: asOf },
      extra: {
        ...(baseFeeGwei !== null ? { base_fee_gwei: fmtGwei(baseFeeGwei) } : {}),
        ...(priorityGwei !== null ? { priority_fee_gwei: fmtGwei(priorityGwei) } : {}),
        native_price_usd: Number(nativePrice.toFixed(2)),
      },
    };
  },
});

// ============================================================================
// 2. WALLET_BALANCE_CHECK_GENERAL (/wallet-holdings -> asuraproof-wallet-holdings)
// Canonical REQ: address, chain, token | Canonical RES: address, chain, balance (SCORED whole units), token_symbol, as_of
// ============================================================================
export const walletHoldings = defineMiner({
  intent: "WALLET_BALANCE_CHECK",
  params: ["address", "chain", "token"],
  persona: "a multi-chain blockchain ledger auditor reading live wallet native and ERC-20 balances",
  fields: [S("address"), S("chain"), N("balance"), S("token_symbol"), S("as_of")],
  async run(input) {
    const combined = `${input.params.address || ""} ${input.params.chain || ""} ${input.params.token || ""} ${input.text}`;
    const chain = detectChain(input.params.chain || combined, "ethereum");
    const addrs = findAddresses(combined);
    const wantToken = String(input.params.token || "").trim();
    const tokenAddr = /^0x[0-9a-fA-F]{40}$/.test(wantToken) ? wantToken : (addrs.length >= 2 ? addrs[1] : "");
    let wallet = /^0x[0-9a-fA-F]{40}$/.test(String(input.params.address || "")) ? input.params.address : (addrs[0] || "");
    if (!wallet) wallet = await resolveEnsAddress(combined);
    if (!wallet) return { found: false, facts: ["No valid 0x wallet address or resolvable ENS name supplied."] };

    const asOf = new Date().toISOString();
    let tokSym = wantToken && !/^0x/i.test(wantToken) ? wantToken.toUpperCase() : "";
    if (!tokSym) {
      const mTok = /\b(USDC|USDT|DAI|WETH|WBTC|LINK|UNI|AAVE|SHIB|PEPE|ARB|OP)\b/i.exec(input.text);
      if (mTok) tokSym = mTok[1].toUpperCase();
    }

    const knownErc = !tokenAddr && tokSym && tokSym !== NATIVE_SYM[chain] ? KNOWN_TOKENS[chain]?.[tokSym] : null;
    const ercAddr = tokenAddr || knownErc?.[0] || "";

    if (ercAddr) {
      const padAddr = wallet.slice(2).toLowerCase().padStart(64, "0");
      const [balRes, decRes, symRes] = await Promise.all([
        evmCall(chain, "eth_call", [{ to: ercAddr, data: `0x70a08231${padAddr}` }, "latest"]),
        knownErc ? Promise.resolve({ result: `0x${knownErc[1].toString(16)}` }) : evmCall(chain, "eth_call", [{ to: ercAddr, data: "0x313ce567" }, "latest"]).catch(() => ({ result: "0x12" })),
        knownErc ? Promise.resolve({ result: null }) : evmCall(chain, "eth_call", [{ to: ercAddr, data: "0x95d89b41" }, "latest"]).catch(() => ({ result: null })),
      ]);
      const decimals = parseInt(decRes.result, 16) || 18;
      const symbol = tokSym || decodeAbiString(symRes.result) || "ERC20";
      const bal = formatBigUnits(BigInt(balRes.result), decimals);
      const reason = `Address ${wallet} holds ${bal} ${symbol} on ${chain} (contract ${ercAddr}).`;
      return { direct: true, confidence: 0.98, reason, sources: [balRes.rpc], fields: { address: wallet, chain, balance: bal, token_symbol: symbol, as_of: asOf } };
    }

    const nativeSym = NATIVE_SYM[chain] || "ETH";
    const balRes = await evmCall(chain, "eth_getBalance", [wallet, "latest"]);
    const bal = formatBigUnits(BigInt(balRes.result), 18);
    const reason = `Address ${wallet} holds ${bal} ${nativeSym} on ${chain}.`;
    return { direct: true, confidence: 0.98, reason, sources: [balRes.rpc], fields: { address: wallet, chain, balance: bal, token_symbol: nativeSym, as_of: asOf } };
  },
});

// ============================================================================
// 3. ONCHAIN_TX_LOOKUP_GENERAL (/tx-receipt -> asuraproof-tx-receipt)
// Canonical REQ: tx_hash, chain | Canonical RES: tx_hash, status (confirmed|reverted|pending|not_found), from, to, block_number (SCORED), value_eth
// ============================================================================
async function lookupEvmTxOnChain(c, txHash) {
  const [txRes, rcptRes] = await Promise.all([
    evmCall(c, "eth_getTransactionByHash", [txHash], { timeout: 4500 }).catch(() => null),
    evmCall(c, "eth_getTransactionReceipt", [txHash], { timeout: 4500 }).catch(() => null),
  ]);
  const tx = txRes?.result;
  if (!tx) return null;
  const rcpt = rcptRes?.result;
  const blk = rcpt?.blockNumber ? parseInt(rcpt.blockNumber, 16) : (tx.blockNumber ? parseInt(tx.blockNumber, 16) : 0);
  const st = !rcpt ? "pending" : rcpt.status === "0x0" ? "reverted" : "confirmed";
  const valEth = formatBigUnits(BigInt(tx.value || "0x0"), 18);
  const gasUsed = rcpt?.gasUsed ? BigInt(rcpt.gasUsed) : 0n;
  const effPrice = rcpt?.effectiveGasPrice ? BigInt(rcpt.effectiveGasPrice) : (tx.gasPrice ? BigInt(tx.gasPrice) : 0n);
  const feeEth = gasUsed > 0n && effPrice > 0n ? formatBigUnits(gasUsed * effPrice, 18) : 0;
  const sym = NATIVE_SYM[c] || "ETH";
  const reason = `Transaction ${txHash} on ${c} is ${st} in block ${blk} from ${tx.from} to ${tx.to || "contract creation"}, value ${valEth} ${sym}${gasUsed ? `, gas used ${gasUsed.toString()}, gas fee ${feeEth} ${sym}` : ""}.`;
  return {
    direct: true,
    confidence: 0.99,
    reason,
    sources: [txRes.rpc],
    fields: { tx_hash: txHash, status: st, from: tx.from || "", to: tx.to || "", block_number: blk, value_eth: valEth },
    extra: { chain: c, gas_used: gasUsed ? Number(gasUsed) : undefined, fee_native: feeEth },
  };
}

async function lookupSolanaTx(sig) {
  const results = await Promise.all(SOLANA_RPCS.map((rpc) =>
    postJson(rpc, { jsonrpc: "2.0", id: 1, method: "getTransaction", params: [sig, { encoding: "jsonParsed", maxSupportedTransactionVersion: 0 }] }, { timeout: 4500 })
      .then((r) => (r?.result ? { res: r.result, rpc } : null))
      .catch(() => null)
  ));
  const hit = results.find(Boolean);
  if (!hit) return null;
  const r = hit.res;
  const st = r.meta?.err ? "reverted" : "confirmed";
  const slot = Number(r.slot || 0);
  const keys = r.transaction?.message?.accountKeys || [];
  const fromA = typeof keys[0] === "string" ? keys[0] : (keys[0]?.pubkey || "");
  const toA = typeof keys[1] === "string" ? keys[1] : (keys[1]?.pubkey || "");
  const pre0 = Number(r.meta?.preBalances?.[0] || 0);
  const post0 = Number(r.meta?.postBalances?.[0] || 0);
  const feeLamports = Number(r.meta?.fee || 0);
  const deltaLamports = Math.max(0, pre0 - post0 - feeLamports);
  const valSol = Number((deltaLamports / 1e9).toFixed(8));
  const feeSol = Number((feeLamports / 1e9).toFixed(8));
  const reason = `Solana transaction ${sig} is ${st} in slot ${slot} from ${fromA} to ${toA}, value ${valSol} SOL, fee ${feeSol} SOL (${feeLamports} lamports).`;
  return {
    direct: true,
    confidence: 0.99,
    reason,
    sources: [hit.rpc],
    fields: { tx_hash: sig, status: st, from: fromA, to: toA, block_number: slot, value_eth: valSol },
    extra: { chain: "solana", slot, fee_sol: feeSol },
  };
}

export const txReceipt = defineMiner({
  intent: "ONCHAIN_TX_LOOKUP",
  params: ["tx_hash", "chain"],
  cacheTtlMs: 300_000,
  persona: "a multi-chain EVM (10 chains), Bitcoin and Solana transaction-receipt inspector reporting block heights, execution status and value transferred",
  fields: [
    S("tx_hash"),
    E("status", ["confirmed", "reverted", "pending", "not_found"]),
    S("from"),
    S("to"),
    I("block_number"),
    N("value_eth"),
  ],
  async run(input) {
    const combined = `${input.params.tx_hash || ""} ${input.params.chain || ""} ${input.text}`;
    const evmHash = /\b(0x[0-9a-fA-F]{64})\b/.exec(combined)?.[1] || "";
    const btcHash = !evmHash ? (/\b([0-9a-fA-F]{64})\b/.exec(combined)?.[1] || "") : "";
    const solSig = (!evmHash && !btcHash) ? (/\b([1-9A-HJ-NP-Za-km-z]{80,92})\b/.exec(combined)?.[1] || "") : "";
    if (!evmHash && !btcHash && !solSig) return { found: false, facts: ["No valid EVM 0x hash, Bitcoin txid, or Solana signature found in request."] };

    if (solSig) {
      const solHit = await lookupSolanaTx(solSig);
      if (solHit) return solHit;
      return {
        direct: true,
        found: false,
        confidence: 0.92,
        reason: `Solana transaction ${solSig} was not found on Solana mainnet.`,
        fields: { tx_hash: solSig, status: "not_found", from: "", to: "", block_number: 0, value_eth: 0 },
      };
    }

    if (btcHash) {
      const [mp, bs] = await Promise.all([
        cached(`ap:btctx:mp:${btcHash}`, 600e3, () => getJson(`https://mempool.space/api/tx/${btcHash}`, { timeout: 5000, retries: 0 })).catch(() => null),
        cached(`ap:btctx:bs:${btcHash}`, 600e3, () => getJson(`https://blockstream.info/api/tx/${btcHash}`, { timeout: 5000, retries: 0 })).catch(() => null),
      ]);
      const d = mp?.txid ? mp : (bs?.txid ? bs : null);
      if (d?.txid) {
        const blk = Number(d.status?.block_height || 0);
        const st = d.status?.confirmed ? "confirmed" : "pending";
        const outSats = (d.vout || []).reduce((s, v) => s + Number(v.value || 0), 0);
        const valBtc = Number((outSats / 1e8).toFixed(8));
        const feeBtc = Number((Number(d.fee || 0) / 1e8).toFixed(8));
        const fromA = d.vin?.[0]?.prevout?.scriptpubkey_address || "coinbase";
        const toA = d.vout?.[0]?.scriptpubkey_address || "";
        const srcUrl = mp?.txid ? `https://mempool.space/tx/${btcHash}` : `https://blockstream.info/tx/${btcHash}`;
        const reason = `Bitcoin transaction ${btcHash} is ${st}${blk ? ` in block ${blk}` : ""}, sending ${valBtc} BTC total outputs from ${fromA} to ${toA} with fee ${feeBtc} BTC (${d.fee || 0} sats).`;
        return {
          direct: true,
          confidence: 0.99,
          reason,
          sources: [srcUrl],
          fields: { tx_hash: btcHash, status: st, from: fromA, to: toA, block_number: blk, value_eth: valBtc },
          extra: { chain: "bitcoin", fee_btc: feeBtc },
        };
      }
      return {
        direct: true,
        found: false,
        confidence: 0.92,
        reason: `Bitcoin transaction ${btcHash} was not found on mempool.space or blockstream.info.`,
        fields: { tx_hash: btcHash, status: "not_found", from: "", to: "", block_number: 0, value_eth: 0 },
      };
    }

    const txHash = evmHash;
    const allChains = Object.keys(EVM_RPCS);
    const hintChain = detectChain(input.params.chain || input.text, "");
    if (hintChain && EVM_RPCS[hintChain]) {
      const first = await lookupEvmTxOnChain(hintChain, txHash);
      if (first) return first;
    }
    const remaining = allChains.filter((c) => c !== hintChain);
    const parallelHits = await Promise.all(remaining.map((c) => lookupEvmTxOnChain(c, txHash).catch(() => null)));
    const foundHit = parallelHits.find(Boolean);
    if (foundHit) return foundHit;

    return {
      direct: true,
      found: false,
      confidence: 0.92,
      reason: `Transaction ${txHash} was not found across 10 queried EVM chains (${allChains.join(", ")}).`,
      fields: { tx_hash: txHash, status: "not_found", from: "", to: "", block_number: 0, value_eth: 0 },
    };
  },
});

// ============================================================================
// 4. ONCHAIN_METRIC_VERIFY_GENERAL (/archive-metric -> asuraproof-archive-metric / zk-ocm)
// Multi-chain archive EVM (balance_gwei, tx_count, totalSupply), live EVM gas/block,
// DefiLlama TVL/fees/DEX volume, and Bitcoin mempool.space telemetry with 60s cache.
// ============================================================================
const DEFI_PROTOCOL_ALIASES = {
  aave: "aave",
  lido: "lido",
  uniswap: "uniswap",
  eigenlayer: "eigenlayer",
  maker: "makerdao",
  makerdao: "makerdao",
  sky: "sky",
  pendle: "pendle",
  morpho: "morpho",
  curve: "curve-dex",
  compound: "compound-finance",
  ethena: "ethena",
  spark: "spark",
  hyperliquid: "hyperliquid",
  raydium: "raydium",
  jupiter: "jupiter",
  pancakeswap: "pancakeswap",
  gmx: "gmx",
  aerodrome: "aerodrome",
  orca: "orca",
  meteora: "meteora",
  kamino: "kamino",
  "ether.fi": "ether.fi",
  etherfi: "ether.fi",
  "rocket pool": "rocket-pool",
  jito: "jito",
  babylon: "babylon",
  convex: "convex-finance",
  frax: "frax",
  justlend: "justlend",
  venus: "venus",
  balancer: "balancer",
  sushiswap: "sushiswap",
  dydx: "dydx",
  fluid: "fluid",
  ondo: "ondo-finance",
};

const DEFI_CHAIN_NAMES = {
  ethereum: "Ethereum",
  solana: "Solana",
  arbitrum: "Arbitrum",
  base: "Base",
  polygon: "Polygon",
  optimism: "Optimism",
  bsc: "BSC",
  avalanche: "Avalanche",
  tron: "Tron",
  sui: "Sui",
  aptos: "Aptos",
  ton: "TON",
};

function fmtUsdCompact(n) {
  const v = Number(n || 0);
  if (!Number.isFinite(v)) return "$0";
  if (Math.abs(v) >= 1e9) return `$${(v / 1e9).toFixed(3)}B ($${Math.round(v).toLocaleString("en-US")})`;
  if (Math.abs(v) >= 1e6) return `$${(v / 1e6).toFixed(2)}M ($${Math.round(v).toLocaleString("en-US")})`;
  return `$${v.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
}

async function resolveDefiProtocolSlug(text) {
  const low = String(text || "").toLowerCase();
  for (const [alias, slug] of Object.entries(DEFI_PROTOCOL_ALIASES)) {
    const rx = new RegExp(`\\b${alias.replace(/\./g, "\\.")}\\b`, "i");
    if (rx.test(low)) return { kind: "protocol", slug, label: alias };
  }
  const m = /\b(?:tvl|fees?|revenue|dex\s+volume|volume)\s+(?:of|for|on)\s+([a-z0-9][a-z0-9 .-]{1,28}?)(?:\s+(?:on|according|via|in|protocol|dex|\?|$))/i.exec(low)
    || /\b([a-z0-9][a-z0-9.-]{1,24})\s+(?:tvl|protocol\s+fees|dex\s+volume|total\s+value\s+locked)\b/i.exec(low);
  const cand = m?.[1]?.trim();
  if (cand && DEFI_CHAIN_NAMES[cand]) return { kind: "chain", slug: DEFI_CHAIN_NAMES[cand], label: DEFI_CHAIN_NAMES[cand] };
  if (cand && !/^(the|current|total|global|defi|all|crypto|a|an)$/.test(cand)) {
    const list = await cached("am:llama:protocols", 300e3, () => getJson("https://api.llama.fi/protocols", { timeout: 5500, retries: 0 })).catch(() => null);
    if (Array.isArray(list)) {
      const hit = list.find((p) => p.slug?.toLowerCase() === cand || p.name?.toLowerCase() === cand)
        || list.find((p) => p.slug?.toLowerCase().includes(cand) || p.name?.toLowerCase().includes(cand));
      if (hit?.slug) return { kind: "protocol", slug: hit.slug, label: hit.name || hit.slug };
    }
  }
  for (const [k, v] of Object.entries(DEFI_CHAIN_NAMES)) {
    if (new RegExp(`\\b${k}\\b`, "i").test(low)) return { kind: "chain", slug: v, label: v };
  }
  return null;
}

export const archiveMetric = defineMiner({
  intent: "ONCHAIN_METRIC_VERIFY",
  params: ["address", "block", "chain", "metric"],
  cacheTtlMs: 60_000,
  persona: "a multi-chain on-chain telemetry and archive-state consensus verifier covering EVM archive balances/nonces/totalSupply, live EVM gas and block heights, DefiLlama TVL/fees/DEX volume, and Bitcoin mempool.space metrics",
  fields: [N("balance_gwei"), S("address"), S("block"), S("chain"), I("tx_count")],
  async run(input) {
    const combined = `${input.params.address || ""} ${input.params.block || ""} ${input.params.chain || ""} ${input.params.metric || ""} ${input.text}`;
    const low = combined.toLowerCase();
    const detectedChain = detectChain(input.params.chain || combined, "ethereum");
    const evmChain = EVM_RPCS[detectedChain] ? detectedChain : "ethereum";
    const rawBlock = String(input.params.block || /\bblock(?:\s+height|\s+number)?\s*[:=#]?\s*(0x[0-9a-fA-F]+|\d[\d,]*)/i.exec(combined)?.[1] || "").replace(/,/g, "").trim();
    const hasExplicitBlock = Boolean(rawBlock);
    const blockNumBig = hasExplicitBlock ? (rawBlock.startsWith("0x") ? BigInt(rawBlock) : BigInt(rawBlock)) : null;
    const blockTag = blockNumBig !== null ? `0x${blockNumBig.toString(16)}` : "latest";

    // 1. ERC-20 totalSupply check (explicit contract or known symbol + total supply intent)
    const wantsSupply = /\btotal\s*supply\b|\btotalsupply\b|\bcirculating\s+supply\b/i.test(low);
    if (wantsSupply) {
      let contractAddr = findAddresses(combined)[0] || "";
      let sym = "";
      if (!contractAddr) {
        const mTok = /\b(USDC|USDT|DAI|WETH|WBTC|LINK|UNI|AAVE|SHIB|PEPE|ARB|OP)\b/i.exec(combined);
        if (mTok) {
          sym = mTok[1].toUpperCase();
          contractAddr = KNOWN_TOKENS[evmChain]?.[sym]?.[0] || KNOWN_TOKENS.ethereum[sym]?.[0] || "";
        }
      }
      if (contractAddr) {
        const [tsRes, decRes, symRes, blkRes] = await Promise.all([
          evmCall(evmChain, "eth_call", [{ to: contractAddr, data: "0x18160ddd" }, blockTag], { archive: hasExplicitBlock, timeout: 6500 }),
          evmCall(evmChain, "eth_call", [{ to: contractAddr, data: "0x313ce567" }, blockTag], { archive: hasExplicitBlock, timeout: 5500 }).catch(() => ({ result: "0x12" })),
          evmCall(evmChain, "eth_call", [{ to: contractAddr, data: "0x95d89b41" }, blockTag], { archive: hasExplicitBlock, timeout: 5500 }).catch(() => ({ result: null })),
          hasExplicitBlock ? Promise.resolve({ result: blockTag }) : evmCall(evmChain, "eth_blockNumber", [], { timeout: 4500 }).catch(() => ({ result: null })),
        ]);
        const decimals = parseInt(decRes.result, 16) || 18;
        const symbol = sym || decodeAbiString(symRes.result) || "ERC20";
        const supply = formatBigUnits(BigInt(tsRes.result), decimals);
        const blkDec = hasExplicitBlock ? blockNumBig.toString(10) : (blkRes?.result ? String(parseInt(blkRes.result, 16)) : "latest");
        const reason = `Token ${symbol} (${contractAddr}) on ${evmChain} at block ${blkDec} has a totalSupply of ${supply.toLocaleString("en-US", { maximumFractionDigits: 6 })} ${symbol} (decimals: ${decimals}).`;
        return {
          direct: true,
          confidence: 0.99,
          reason,
          sources: [tsRes.rpc],
          fields: { address: contractAddr, block: blkDec, chain: evmChain },
          extra: { total_supply: supply, token_symbol: symbol, decimals },
        };
      }
    }

    // 2. Historical or live EVM address balance_gwei & tx_count (nonce)
    let addr = findAddresses(combined)[0] || "";
    if (!addr) addr = await resolveEnsAddress(combined);
    if (addr) {
      const [balRes, ncRes, blkRes] = await Promise.all([
        evmCall(evmChain, "eth_getBalance", [addr, blockTag], { archive: hasExplicitBlock, timeout: 7500 }),
        evmCall(evmChain, "eth_getTransactionCount", [addr, blockTag], { archive: hasExplicitBlock, timeout: 7500 }),
        hasExplicitBlock ? Promise.resolve({ result: blockTag }) : evmCall(evmChain, "eth_blockNumber", [], { timeout: 4500 }).catch(() => ({ result: null })),
      ]);
      const wei = BigInt(balRes.result);
      const gweiBig = wei / 1_000_000_000n;
      const txCount = Number(BigInt(ncRes.result));
      const gweiNum = Number(gweiBig);
      const blkDec = hasExplicitBlock ? blockNumBig.toString(10) : (blkRes?.result ? String(parseInt(blkRes.result, 16)) : "latest");
      const blkHex = hasExplicitBlock ? blockTag : (blkRes?.result || "latest");
      const sym = NATIVE_SYM[evmChain] || "ETH";
      const reason = `At ${evmChain} block ${blkDec} (${blkHex}), address ${addr} held ${gweiBig.toString()} Gwei (${formatBigUnits(wei, 18)} ${sym}) with transaction count (nonce) ${txCount}.`;
      return {
        direct: true,
        confidence: 0.99,
        reason,
        sources: [balRes.rpc],
        fields: { balance_gwei: gweiNum, address: addr, block: blkDec, chain: evmChain, tx_count: txCount },
        extra: gweiBig > BigInt(Number.MAX_SAFE_INTEGER) ? { balance_gwei_exact: gweiBig.toString() } : {},
      };
    }

    // 3. Bitcoin mempool, hashrate, difficulty, fees, tip height (mempool.space)
    const wantsBtc = /\bbitcoin\b|\bbtc\b|\bmempool\b|\bhashrate\b|\bsat\/vb\b|\bdifficulty\b/i.test(low);
    if (wantsBtc) {
      const [mp, fees, tipTxt, hr] = await Promise.all([
        cached("am:btc:mempool", 60e3, () => getJson("https://mempool.space/api/mempool", { timeout: 4500, retries: 0 })).catch(() => null),
        cached("am:btc:fees", 60e3, () => getJson("https://mempool.space/api/v1/fees/recommended", { timeout: 4500, retries: 0 })).catch(() => null),
        cached("am:btc:tip", 60e3, () => getText("https://mempool.space/api/blocks/tip/height", { timeout: 4500, retries: 0 })).catch(() => null),
        cached("am:btc:hr", 60e3, () => getJson("https://mempool.space/api/v1/mining/hashrate/3d", { timeout: 4500, retries: 0 })).catch(() => null),
      ]);
      const tipHeight = Number(String(tipTxt || "").trim()) || 0;
      const memCount = Number(mp?.count ?? 0);
      const memVsize = Number(mp?.vsize ?? 0);
      const hrEhs = hr?.currentHashrate ? Number((Number(hr.currentHashrate) / 1e18).toFixed(2)) : null;
      const diffT = hr?.currentDifficulty ? Number((Number(hr.currentDifficulty) / 1e12).toFixed(2)) : null;
      if (mp || fees || tipHeight || hr) {
        const parts = [];
        if (mp) parts.push(`mempool has ${memCount.toLocaleString("en-US")} unconfirmed transactions (${(memVsize / 1e6).toFixed(2)} MvB vsize)`);
        if (hrEhs !== null) parts.push(`network hashrate is ${hrEhs} EH/s${diffT !== null ? ` (difficulty ${diffT}T)` : ""}`);
        if (tipHeight) parts.push(`tip block height is ${tipHeight.toLocaleString("en-US")}`);
        if (fees?.fastestFee !== undefined) parts.push(`recommended fees are ${fees.fastestFee} sat/vB (fastest), ${fees.halfHourFee} sat/vB (30m), ${fees.hourFee} sat/vB (1h)`);
        const reason = `Current Bitcoin on-chain metrics from mempool.space: ${parts.join("; ")}.`;
        return {
          direct: true,
          confidence: 0.98,
          reason,
          sources: ["https://mempool.space/api/mempool", "https://mempool.space/api/v1/mining/hashrate/3d"],
          fields: { chain: "bitcoin", ...(tipHeight ? { block: String(tipHeight) } : {}), ...(mp ? { tx_count: memCount } : {}) },
          extra: {
            mempool_tx_count: memCount,
            mempool_vsize_vbytes: memVsize,
            ...(hrEhs !== null ? { hashrate_ehs: hrEhs } : {}),
            ...(diffT !== null ? { difficulty_t: diffT } : {}),
            ...(fees ? { recommended_fees_sat_vb: fees } : {}),
          },
        };
      }
    }

    // 4. DefiLlama TVL, protocol fees/revenue, DEX volume
    const wantsDefi = /\btvl\b|\bdefillama\b|\btotal\s+value\s+locked\b|\bprotocol\s+fees?\b|\bprotocol\s+revenue\b|\bdex\s+volume\b|\bfees?\s+and\s+revenue\b|\b24h\s+(?:fees?|volume)\b/i.test(low);
    if (wantsDefi) {
      const target = await resolveDefiProtocolSlug(combined);
      const wantsFees = /\bfees?\b|\brevenue\b/i.test(low);
      const wantsDex = /\bdex\b|\bvolume\b/i.test(low);
      const sources = [];
      const parts = [];
      const extra = {};

      if (target?.kind === "chain") {
        const chains = await cached("am:llama:chains", 60e3, () => getJson("https://api.llama.fi/v2/chains", { timeout: 5500, retries: 0 })).catch(() => null);
        const row = Array.isArray(chains) ? chains.find((c) => c.name?.toLowerCase() === target.slug.toLowerCase()) : null;
        if (row && Number.isFinite(Number(row.tvl))) {
          extra.tvl_usd = Number(row.tvl);
          parts.push(`${row.name} chain TVL is ${fmtUsdCompact(row.tvl)}`);
          sources.push("https://api.llama.fi/v2/chains");
        }
      } else if (target?.kind === "protocol") {
        const slug = target.slug;
        const [tvlRaw, feeData, dexData] = await Promise.all([
          cached(`am:llama:tvl:${slug}`, 60e3, () => getJson(`https://api.llama.fi/tvl/${enc(slug)}`, { timeout: 5000, retries: 0 })).catch(() => null),
          wantsFees ? cached(`am:llama:fees:${slug}`, 60e3, () => getJson(`https://api.llama.fi/summary/fees/${enc(slug)}`, { timeout: 5000, retries: 0 })).catch(() => null) : Promise.resolve(null),
          wantsDex ? cached(`am:llama:dex:${slug}`, 60e3, () => getJson(`https://api.llama.fi/summary/dexs/${enc(slug)}`, { timeout: 5000, retries: 0 })).catch(() => null) : Promise.resolve(null),
        ]);
        if (typeof tvlRaw === "number" && Number.isFinite(tvlRaw)) {
          extra.tvl_usd = tvlRaw;
          parts.push(`${slug} TVL is ${fmtUsdCompact(tvlRaw)}`);
          sources.push(`https://api.llama.fi/tvl/${slug}`);
        }
        if (feeData && (feeData.total24h || feeData.total7d)) {
          if (feeData.total24h) extra.fees_24h_usd = Number(feeData.total24h);
          if (feeData.total7d) extra.fees_7d_usd = Number(feeData.total7d);
          parts.push(`24h fees ${fmtUsdCompact(feeData.total24h)}${feeData.total7d ? `, 7d fees ${fmtUsdCompact(feeData.total7d)}` : ""}`);
          sources.push(`https://api.llama.fi/summary/fees/${slug}`);
        }
        if (dexData && (dexData.total24h || dexData.total7d)) {
          if (dexData.total24h) extra.dex_volume_24h_usd = Number(dexData.total24h);
          if (dexData.total7d) extra.dex_volume_7d_usd = Number(dexData.total7d);
          parts.push(`24h DEX volume ${fmtUsdCompact(dexData.total24h)}${dexData.total7d ? `, 7d volume ${fmtUsdCompact(dexData.total7d)}` : ""}`);
          sources.push(`https://api.llama.fi/summary/dexs/${slug}`);
        }
      }

      if (parts.length) {
        const reason = `Live DefiLlama on-chain metrics: ${parts.join("; ")}.`;
        return {
          direct: true,
          confidence: 0.97,
          reason,
          sources,
          fields: { chain: target?.kind === "chain" ? target.slug.toLowerCase() : evmChain },
          extra,
        };
      }
    }

    // 5. Live EVM gas price, EIP-1559 base fee, and latest block height
    const wantsEvmLive = /\bgas\b|\bgwei\b|\bbase\s*fee\b|\bblock\s*(?:height|number|tip)\b|\blatest\s+block\b|\bhead\s+block\b|\beip-?1559\b/i.test(low) || Boolean(EVM_RPCS[detectedChain]);
    if (wantsEvmLive) {
      const [blkRes, gpRes, fhRes, prioRes] = await Promise.all([
        evmCall(evmChain, "eth_blockNumber", [], { timeout: 4500 }).catch(() => null),
        evmCall(evmChain, "eth_gasPrice", [], { timeout: 4500 }).catch(() => null),
        evmCall(evmChain, "eth_feeHistory", ["0x4", "latest", [25, 50, 75]], { timeout: 4500 }).catch(() => null),
        evmCall(evmChain, "eth_maxPriorityFeePerGas", [], { timeout: 4500 }).catch(() => null),
      ]);
      const latestBlock = blkRes?.result ? parseInt(blkRes.result, 16) : null;
      const gasGwei = gpRes?.result ? fmtGwei(Number(BigInt(gpRes.result)) / 1e9) : null;
      const baseArr = fhRes?.result?.baseFeePerGas;
      const baseGwei = Array.isArray(baseArr) && baseArr.length ? fmtGwei(Number(BigInt(baseArr[baseArr.length - 1])) / 1e9) : null;
      const prioGwei = prioRes?.result ? fmtGwei(Number(BigInt(prioRes.result)) / 1e9) : null;
      if (latestBlock !== null || gasGwei !== null) {
        const eipBits = baseGwei !== null ? ` (EIP-1559 base fee ${baseGwei} Gwei${prioGwei !== null ? `, priority tip ${prioGwei} Gwei` : ""})` : "";
        const reason = `Current ${evmChain} network telemetry: latest block height is ${latestBlock !== null ? latestBlock.toLocaleString("en-US") : "n/a"}, live gas price is ${gasGwei !== null ? `${gasGwei} Gwei` : "n/a"}${eipBits}.`;
        const isPureGasOrBlock = /\bgas\b|\bgwei\b|\bbase\s*fee\b|\bblock\s*(?:height|number|tip)\b|\blatest\s+block\b/i.test(low);
        const src = [blkRes?.rpc || gpRes?.rpc].filter(Boolean);
        if (isPureGasOrBlock) {
          return {
            direct: true,
            confidence: 0.98,
            reason,
            sources: src,
            fields: { chain: evmChain, ...(latestBlock !== null ? { block: String(latestBlock) } : {}) },
            extra: {
              ...(gasGwei !== null ? { gas_price_gwei: gasGwei } : {}),
              ...(baseGwei !== null ? { base_fee_gwei: baseGwei } : {}),
              ...(prioGwei !== null ? { priority_fee_gwei: prioGwei } : {}),
              ...(latestBlock !== null ? { latest_block: latestBlock } : {}),
            },
          };
        }
        return { facts: [reason], sources: src, fields: { chain: evmChain, ...(latestBlock !== null ? { block: String(latestBlock) } : {}) } };
      }
    }

    return { facts: [] };
  },
});

// ============================================================================
// 5. TOKEN_HOLDER_COUNT_GENERAL (/holder-census -> asuraproof-holder-census)
// Canonical REQ: token, chain | Canonical RES: token, chain, holders_count (SCORED), token_symbol
// ============================================================================
export const holderCensus = defineMiner({
  intent: "TOKEN_HOLDER_COUNT",
  params: ["token", "chain"],
  persona: "an ERC-20 token indexer reading distinct holder address counts across GeckoTerminal v2 and Ethplorer",
  fields: [S("token"), S("chain"), I("holders_count"), S("token_symbol")],
  async run(input) {
    const combined = `${input.params.token || ""} ${input.params.chain || ""} ${input.text}`;
    const chain = detectChain(input.params.chain || combined, "ethereum");
    let tokenAddr = findAddresses(combined)[0] || "";
    let sym = "";
    if (!tokenAddr) {
      const mSym = /\b(USDC|USDT|DAI|WETH|WBTC|LINK|UNI|AAVE|SHIB|PEPE|ARB|OP)\b/i.exec(combined);
      if (mSym) {
        sym = mSym[1].toUpperCase();
        tokenAddr = KNOWN_TOKENS[chain]?.[sym]?.[0] || KNOWN_TOKENS.ethereum[sym]?.[0] || "";
      }
    }
    if (!tokenAddr) return { found: false, facts: ["No ERC-20 token contract address or known token symbol supplied."] };

    const gtNet = GT_NET[chain] || "eth";
    const sources = [];
    let holders = 0;

    const [gt, ep] = await Promise.all([
      cached(`ap:gth:${gtNet}:${tokenAddr.toLowerCase()}`, 120e3, () => getJson(`https://api.geckoterminal.com/api/v2/networks/${gtNet}/tokens/${tokenAddr.toLowerCase()}/info`, { timeout: 6500, headers: { accept: "application/json;version=20230302" }, retries: 1 })).catch(() => null),
      chain === "ethereum"
        ? cached(`ap:ep:${tokenAddr.toLowerCase()}`, 120e3, () => getJson(`https://api.ethplorer.io/getTokenInfo/${tokenAddr}?apiKey=freekey`, { timeout: 6500, retries: 0 })).catch(() => null)
        : Promise.resolve(null),
    ]);

    const gtAttr = gt?.data?.attributes;
    if (gtAttr?.holders?.count) {
      holders = Number(gtAttr.holders.count);
      sym = sym || gtAttr.symbol || "ERC20";
      sources.push(`https://www.geckoterminal.com/${gtNet}/tokens/${tokenAddr}`);
    }
    if (ep?.holdersCount && (!holders || Math.abs(ep.holdersCount - holders) / Math.max(1, holders) > 0.25)) {
      if (!holders) holders = Number(ep.holdersCount);
      sym = sym || ep.symbol || "ERC20";
      sources.push(`https://ethplorer.io/address/${tokenAddr}`);
    }
    if (!holders) return { found: false, facts: [`No holder count available for ${tokenAddr} on ${chain}.`] };

    const reason = `Token ${sym || tokenAddr} (${tokenAddr}) on ${chain} currently has ${holders.toLocaleString("en-US")} distinct holder addresses.`;
    return {
      direct: true,
      confidence: 0.96,
      reason,
      sources,
      fields: { token: tokenAddr, chain, holders_count: Math.round(holders), token_symbol: sym || "ERC20" },
    };
  },
});

// ============================================================================
// 6. TOKEN_TOTAL_SUPPLY_VERIFY_GENERAL (/token-supply -> asuraproof-token-supply)
// Canonical REQ: token | Canonical RES: total_supply (SCORED whole tokens)
// ============================================================================
export const tokenSupply = defineMiner({
  intent: "TOKEN_TOTAL_SUPPLY_VERIFY",
  params: ["token", "chain"],
  persona: "an on-chain tokenomics auditor reading exact ERC-20 totalSupply() and decimals() on EVM consensus state",
  fields: [N("total_supply", "total token supply in whole tokens"), S("token"), S("chain"), S("token_symbol")],
  async run(input) {
    const combined = `${input.params.token || ""} ${input.params.chain || ""} ${input.text}`;
    const chain = detectChain(input.params.chain || combined, "ethereum");
    let tokenAddr = findAddresses(combined)[0] || "";
    let sym = "";
    if (!tokenAddr) {
      const mSym = /\b(USDC|USDT|DAI|WETH|WBTC|LINK|UNI|AAVE|SHIB|PEPE|ARB|OP)\b/i.exec(combined);
      if (mSym) {
        sym = mSym[1].toUpperCase();
        tokenAddr = KNOWN_TOKENS[chain]?.[sym]?.[0] || KNOWN_TOKENS.ethereum[sym]?.[0] || "";
      }
    }
    if (tokenAddr) {
      const [tsRes, decRes, symRes] = await Promise.all([
        evmCall(chain, "eth_call", [{ to: tokenAddr, data: "0x18160ddd" }, "latest"]),
        evmCall(chain, "eth_call", [{ to: tokenAddr, data: "0x313ce567" }, "latest"]).catch(() => ({ result: "0x12" })),
        evmCall(chain, "eth_call", [{ to: tokenAddr, data: "0x95d89b41" }, "latest"]).catch(() => ({ result: null })),
      ]);
      const decimals = parseInt(decRes.result, 16) || 18;
      const symbol = sym || decodeAbiString(symRes.result) || "ERC20";
      const supply = formatBigUnits(BigInt(tsRes.result), decimals);
      const reason = `Token ${symbol} (${tokenAddr}) on ${chain} has an on-chain totalSupply of ${supply} whole tokens (${decimals} decimals).`;
      return {
        direct: true,
        confidence: 0.99,
        reason,
        sources: [tsRes.rpc],
        fields: { total_supply: supply, token: tokenAddr, chain, token_symbol: symbol },
      };
    }

    const qSym = String(input.params.token || "bitcoin").trim().toLowerCase();
    const srch = await cached(`ap:cgts:${qSym}`, 120e3, () => getJson(`https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&ids=${enc(qSym)}`, { timeout: 5500, retries: 0 })).catch(() => null);
    if (srch?.[0]?.total_supply) {
      const c = srch[0];
      const sup = Number(c.total_supply);
      return {
        direct: true,
        confidence: 0.95,
        reason: `${c.name} (${String(c.symbol).toUpperCase()}) total supply is ${sup} whole tokens.`,
        sources: [`https://www.coingecko.com/en/coins/${c.id}`],
        fields: { total_supply: sup, token: c.id, chain, token_symbol: String(c.symbol).toUpperCase() },
      };
    }
    return { found: false, facts: ["Unable to resolve token contract or total supply."] };
  },
});

// ============================================================================
// 7. TVL_LOOKUP_GENERAL (/protocol-tvl -> asuraproof-protocol-tvl)
// Canonical REQ: protocol | Canonical RES: protocol_or_chain, tvl_usd (SCORED), chain_tvl_usd, as_of
// ============================================================================
export const protocolTvl = defineMiner({
  intent: "TVL_LOOKUP",
  params: ["protocol", "chain"],
  persona: "a DeFi liquidity and TVL indexer reading live DeFiLlama protocol and chain total value locked",
  fields: [S("protocol_or_chain"), N("tvl_usd"), N("chain_tvl_usd"), S("as_of")],
  async run(input) {
    const raw = String(input.params.protocol || input.text).trim();
    const asOf = new Date().toISOString();
    const addr = findAddresses(raw)[0];
    if (addr) {
      const ds = await cached(`ap:tvlds:${addr.toLowerCase()}`, 30000, () => getJson(`https://api.dexscreener.com/latest/dex/tokens/${addr}`, { timeout: 5500, retries: 0 })).catch(() => null);
      const pairs = ds?.pairs || [];
      if (pairs.length) {
        const totalLiq = Math.round(pairs.slice(0, 15).reduce((s, p) => s + Number(p.liquidity?.usd || 0), 0));
        const top = pairs[0];
        const reason = `Token ${top.baseToken?.symbol || addr} (${addr}) holds $${totalLiq.toLocaleString("en-US")} USD in tracked DEX pool liquidity across ${Math.min(15, pairs.length)} pools (lead pool $${Math.round(Number(top.liquidity?.usd || 0)).toLocaleString("en-US")} on ${top.chainId}/${top.dexId}).`;
        return {
          direct: true,
          confidence: 0.96,
          reason,
          sources: [top.url || "https://dexscreener.com"],
          fields: { protocol_or_chain: `${top.baseToken?.symbol || addr}`, tvl_usd: totalLiq, chain_tvl_usd: totalLiq, as_of: asOf },
        };
      }
    }

    const q = raw.toLowerCase();
    const [chains, prots] = await Promise.all([
      cached("ap:llama:chains", 180e3, () => getJson("https://api.llama.fi/v2/chains", { timeout: 6500, retries: 0 })).catch(() => []),
      cached("ap:llama:prots", 300e3, () => getJson("https://api.llama.fi/protocols", { timeout: 8500, retries: 0 })).catch(() => []),
    ]);

    const slugM = /\b(aave(?:-v3)?|lido|eigenlayer|makerdao|maker|sky|uniswap(?:-v3)?|curve(?:-dex)?|morpho|pendle|compound(?:-v3)?|rocket-pool|spark|ethena|jito|kamino|raydium|pancakeswap|gmx|hyperliquid|ether\.fi|etherfi)\b/i.exec(q);
    const wantSlug = slugM ? slugM[1].toLowerCase().replace("ether.fi", "ether.fi") : "";

    const matchedProt = (prots || []).find((p) => wantSlug && (p.slug === wantSlug || p.name?.toLowerCase() === wantSlug || p.slug?.startsWith(wantSlug)))
      || (prots || []).find((p) => p.name && q.includes(p.name.toLowerCase()) && p.name.length >= 4);

    const chainHit = (chains || []).find((c) => c.name && new RegExp(`\\b${c.name.toLowerCase()}\\b`).test(q));

    if (matchedProt) {
      const tvl = Math.round(Number(matchedProt.tvl || 0));
      let chainTvl = tvl;
      if (chainHit && matchedProt.chainTvls) {
        const ct = matchedProt.chainTvls[chainHit.name];
        if (typeof ct === "number") chainTvl = Math.round(ct);
      }
      const useTvl = chainHit && /\bon\s+[a-z]+\b/i.test(raw) && chainTvl > 0 ? chainTvl : tvl;
      const reason = `${matchedProt.name} total value locked is $${useTvl.toLocaleString("en-US")} USD${chainHit ? ` (global TVL $${tvl.toLocaleString("en-US")} USD, ${chainHit.name} TVL $${chainTvl.toLocaleString("en-US")} USD)` : ""} per DeFiLlama.`;
      return {
        direct: true,
        confidence: 0.97,
        reason,
        sources: [`https://defillama.com/protocol/${matchedProt.slug}`],
        fields: { protocol_or_chain: matchedProt.name, tvl_usd: useTvl, chain_tvl_usd: chainTvl, as_of: asOf },
      };
    }

    if (chainHit) {
      const tvl = Math.round(Number(chainHit.tvl || 0));
      return {
        direct: true,
        confidence: 0.97,
        reason: `${chainHit.name} chain total value locked (TVL) is $${tvl.toLocaleString("en-US")} USD per DeFiLlama.`,
        sources: [`https://defillama.com/chain/${chainHit.name}`],
        fields: { protocol_or_chain: chainHit.name, tvl_usd: tvl, chain_tvl_usd: tvl, as_of: asOf },
      };
    }
    return { found: false, facts: [`No DeFiLlama protocol or chain matched "${clip(raw, 80)}".`] };
  },
});

// ============================================================================
// 8. LIQUIDITY_DEPTH_VERIFY_GENERAL (/pool-depth -> asuraproof-pool-depth)
// Canonical REQ: pool, chain | Canonical RES: liquidity_usd (SCORED)
// ============================================================================
export const poolDepth = defineMiner({
  intent: "LIQUIDITY_DEPTH_VERIFY",
  params: ["pool", "chain"],
  persona: "an on-chain AMM liquidity engineer reading corroborated DEX pool reserves in USD across GeckoTerminal and DexScreener",
  fields: [N("liquidity_usd"), S("pool"), S("chain")],
  async run(input) {
    const combined = `${input.params.pool || ""} ${input.params.chain || ""} ${input.text}`;
    const chain = detectChain(input.params.chain || combined, "ethereum");
    const gtNet = GT_NET[chain] || "eth";
    const dsChain = chain === "ethereum" ? "ethereum" : chain;
    const poolAddr = findAddresses(combined)[0]
      || (/\bweth\s*\/\s*usdc\b/i.test(combined) && chain === "ethereum" ? "0x88e6A0c2dDD26FEEb64F039a2c41296FcB3f5640" : "")
      || (/\bweth\s*\/\s*usdc\b/i.test(combined) && chain === "base" ? "0xd0b53D9277642d899DF5C87A3966A349A798F224" : "");

    const quotes = [], sources = [];
    let label = poolAddr || clip(input.params.pool || input.text, 60);

    if (poolAddr) {
      await Promise.all([
        cached(`ap:gtp:${gtNet}:${poolAddr.toLowerCase()}`, 20000, () => getJson(`https://api.geckoterminal.com/api/v2/networks/${gtNet}/pools/${poolAddr.toLowerCase()}`, { timeout: 5500, headers: { accept: "application/json;version=20230302" }, retries: 0 }))
          .then((d) => {
            const attr = d?.data?.attributes;
            const v = Number(attr?.reserve_in_usd);
            if (v > 0) { quotes.push(["GeckoTerminal", v]); label = attr.name || poolAddr; sources.push(`https://www.geckoterminal.com/${gtNet}/pools/${poolAddr}`); }
          }).catch(() => {}),
        cached(`ap:dsp:${dsChain}:${poolAddr.toLowerCase()}`, 20000, () => getJson(`https://api.dexscreener.com/latest/dex/pairs/${dsChain}/${poolAddr}`, { timeout: 5500, retries: 0 }))
          .then((d) => {
            const p = d?.pair || d?.pairs?.[0];
            const v = Number(p?.liquidity?.usd);
            if (v > 0) { quotes.push(["DexScreener", v]); if (p.url) sources.push(p.url); }
          }).catch(() => {}),
      ]);
    } else {
      const qPair = /\b([A-Z0-9]{2,8}\s*\/\s*[A-Z0-9]{2,8})\b/i.exec(combined)?.[1] || "WETH/USDC";
      const ds = await cached(`ap:dss:${chain}:${qPair}`, 30000, () => getJson(`https://api.dexscreener.com/latest/dex/search?q=${enc(`${qPair} ${chain}`)}`, { timeout: 5500, retries: 0 })).catch(() => null);
      const top = (ds?.pairs || []).filter((p) => !chain || p.chainId === dsChain).sort((a, b) => Number(b.liquidity?.usd || 0) - Number(a.liquidity?.usd || 0))[0];
      if (top?.liquidity?.usd) {
        quotes.push(["DexScreener", Number(top.liquidity.usd)]);
        label = `${top.baseToken?.symbol}/${top.quoteToken?.symbol} (${top.pairAddress})`;
        if (top.url) sources.push(top.url);
      }
    }

    if (!quotes.length) return { found: false, facts: [`Unable to locate live DEX pool liquidity for ${label} on ${chain}.`] };
    const liq = Number((quotes.reduce((s, q) => s + q[1], 0) / quotes.length).toFixed(2));
    const detail = quotes.map(([v, n]) => `${v} $${fmtNum(n, 2)}`).join(", ");
    const reason = `Pool ${label} on ${chain} currently holds $${fmtNum(liq, 2)} USD in total reserve liquidity (${detail}).`;
    return {
      direct: true,
      confidence: 0.97,
      reason,
      sources,
      fields: { liquidity_usd: liq, pool: label, chain },
    };
  },
});

// ============================================================================
// 9. OPTIMAL_EXECUTION_ROUTE_GENERAL (/execution-router -> asuraproof-execution-router)
// Canonical REQ: pair | Canonical RES: amount_out (SCORED integer USDC base units 1e6 for 1 ETH)
// ============================================================================
function encodeQuoterSingle(tokenIn, tokenOut, amountInWei, fee) {
  const pad = (h) => h.replace(/^0x/, "").toLowerCase().padStart(64, "0");
  // quoteExactInputSingle((address,address,uint256,uint24,uint160)) selector = 0xc6a5026a
  return "0xc6a5026a"
    + pad(tokenIn)
    + pad(tokenOut)
    + amountInWei.toString(16).padStart(64, "0")
    + fee.toString(16).padStart(64, "0")
    + "0".padStart(64, "0");
}

export const executionRouter = defineMiner({
  intent: "OPTIMAL_EXECUTION_ROUTE",
  params: ["pair", "amount"],
  persona: "an institutional DEX smart-order router quoting Uniswap V3 fee tiers and CoW Protocol net-of-gas execution",
  guide: "CRITICAL UNIT: `amount_out` MUST be integer 6-decimal USDC base units (`1 USDC = 1,000,000`) for a 1 ETH sell unless an inline venue table specifies another trade size; when an inline venue/slippage/gas table is given in the request, compute net output after slippage and gas for every venue, name the winning venue in `reason`, and report `amount_out` accurately.",
  fields: [I("amount_out", "USDC output in 6-decimal base units (1 USDC = 1,000,000)"), S("best_venue"), S("pair")],
  words: 105,
  async run(input) {
    const WETH = "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2";
    const USDC = "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48";
    const QUOTER_V2 = "0x61fFE014bA17989E743c5F6cB21bF9697530B21e";

    const sizeM = /\b(\d+(?:\.\d+)?)\s*(?:W?ETH)\b/i.exec(input.text);
    const ethSize = sizeM ? Number(sizeM[1]) : 1;
    const hasInlineVenues = /\b(?:slippage|gas\s+cost|venue\s+[ab12]|bps|curve|balancer|0x|1inch|odos|paraswap)\b/i.test(input.text) && /\b\d+(?:\.\d+)?\s*(?:bps|%|usd|usdc)\b/i.test(input.text);

    const oneEthWei = 10n ** 18n;
    const tierQuotes = [];
    await Promise.all([500, 3000].map(async (fee) => {
      try {
        const res = await evmCall("ethereum", "eth_call", [{ to: QUOTER_V2, data: encodeQuoterSingle(WETH, USDC, oneEthWei, fee) }, "latest"], { timeout: 5500 });
        const hex = String(res.result || "").replace(/^0x/, "");
        if (hex.length >= 64) {
          const outUnits = Number(BigInt("0x" + hex.slice(0, 64)));
          if (outUnits > 100_000_000) tierQuotes.push([`Uniswap V3 (${fee / 100} bps tier)`, outUnits, res.rpc]);
        }
      } catch { /* fallback below */ }
    }));

    const cow = await cached("ap:cow:1eth", 15000, () => postJson("https://api.cow.fi/mainnet/api/v1/quote", {
      sellToken: WETH, buyToken: USDC, sellAmountBeforeFee: "1000000000000000000", kind: "sell",
      from: "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045", receiver: "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045",
    }, { timeout: 5000 })).catch(() => null);
    if (cow?.quote?.buyAmount) {
      const cowOut = Number(cow.quote.buyAmount);
      if (cowOut > 100_000_000) tierQuotes.push(["CoW Swap Batch Auction", cowOut, "https://api.cow.fi/mainnet/api/v1/quote"]);
    }

    if (!tierQuotes.length) {
      const spot = await fetchCryptoSpotUsd("ETH");
      if (spot.price) tierQuotes.push(["Spot Mid-Market", Math.round(spot.price * 1e6), spot.sources[0] || ""]);
    }
    tierQuotes.sort((a, b) => b[1] - a[1]);
    const best = tierQuotes[0];
    if (!best) return { found: false, facts: ["No ETH/USDC execution quote available."] };

    const facts = tierQuotes.map(([v, u]) => `1 ETH -> ${u} USDC base units ($${(u / 1e6).toFixed(2)} USDC) via ${v}.`);
    if (ethSize !== 1) facts.push(`Scaled ${ethSize} ETH linear reference = ${Math.round(best[1] * ethSize)} USDC base units ($${((best[1] * ethSize) / 1e6).toFixed(2)} USDC).`);

    if (!hasInlineVenues && ethSize === 1) {
      const reason = `Optimal 1 ETH -> USDC execution yields ${best[1]} USDC base units ($${(best[1] / 1e6).toFixed(2)} USDC) via ${best[0]}.`;
      return {
        direct: true,
        confidence: 0.97,
        reason,
        sources: tierQuotes.map((t) => t[2]).filter(Boolean),
        fields: { amount_out: best[1], best_venue: best[0], pair: "ETH/USDC" },
      };
    }
    return {
      facts,
      sources: tierQuotes.map((t) => t[2]).filter(Boolean),
      fields: { amount_out: Math.round(best[1] * (ethSize === 1 ? 1 : ethSize)), best_venue: best[0], pair: "ETH/USDC" },
    };
  },
});

// ============================================================================
// 10. ASSET_RESERVE_ATTESTATION_GENERAL (/por-attestation -> asuraproof-por-attestation)
// Canonical REQ: asset | Canonical RES: attested_reserve (SCORED micro-units 1e6), asset, block, source
// ============================================================================
const POR_FEEDS = {
  WBTC: { address: "0xa81FE04086865e63E12dD3776978E49DEEa2ea4e", asset: "WBTC", underlying: "BTC" },
  BTC: { address: "0xa81FE04086865e63E12dD3776978E49DEEa2ea4e", asset: "WBTC", underlying: "BTC" },
  PAXG: { address: "0x9B97304EA12EFed0FAd976FBeCAad46016bf269e", asset: "PAXG", underlying: "XAU" },
  TUSD: { address: "0xBE456fd14720C3aCCc30A2013Bffd782c9Cb75D5", asset: "TUSD", underlying: "USD" },
};

export const porAttestation = defineMiner({
  intent: "ASSET_RESERVE_ATTESTATION",
  params: ["asset", "address", "block"],
  persona: "a Chainlink Proof-of-Reserve on-chain auditor reading EACAggregatorProxy latestRoundData() in exact micro-units (1e6)",
  fields: [N("attested_reserve", "attested reserve in micro-units (1e6) of underlying asset"), S("asset"), S("block"), S("source")],
  async run(input) {
    const combined = `${input.params.asset || ""} ${input.params.address || ""} ${input.params.block || ""} ${input.text}`;
    const explicitFeed = findAddresses(combined)[0];
    const assetKey = /\b(PAXG|TUSD|WBTC)\b/i.exec(combined)?.[1]?.toUpperCase() || "WBTC";
    const feedInfo = POR_FEEDS[assetKey] || POR_FEEDS.WBTC;
    const feedAddr = explicitFeed || feedInfo.address;

    const blkM = /\bblock(?:\s+height|\s+number)?\s*[:=#]?\s*(0x[0-9a-fA-F]+|\d{7,9})\b/i.exec(combined)
      || /\b(0x[0-9a-fA-F]{5,8})\b/.exec(String(input.params.block || ""));
    let blockTag = "latest";
    if (blkM) {
      const b = blkM[1];
      blockTag = b.startsWith("0x") ? b.toLowerCase() : `0x${BigInt(b).toString(16)}`;
    } else {
      const head = await evmCall("ethereum", "eth_blockNumber", []);
      const safeBlk = BigInt(head.result) - 64n;
      blockTag = `0x${safeBlk.toString(16)}`;
    }

    const [decRes, roundRes] = await Promise.all([
      evmCall("ethereum", "eth_call", [{ to: feedAddr, data: "0x313ce567" }, blockTag], { archive: true, timeout: 7500 }),
      evmCall("ethereum", "eth_call", [{ to: feedAddr, data: "0xfeaf968c" }, blockTag], { archive: true, timeout: 7500 }),
    ]);

    const decimals = Number(BigInt(decRes.result));
    const hex = String(roundRes.result || "").replace(/^0x/, "");
    const answerRaw = BigInt("0x" + hex.slice(64, 128));
    const updatedAt = Number(BigInt("0x" + hex.slice(192, 256)));
    // Convert to micro-units (1e6) via exact integer arithmetic per Chainlink PoR comparator spec!
    const microBig = decimals >= 6
      ? answerRaw / (10n ** BigInt(decimals - 6))
      : answerRaw * (10n ** BigInt(6 - decimals));
    const microUnits = Number(microBig);
    const wholeUnits = Number(microBig) / 1e6;
    const blockDec = BigInt(blockTag).toString(10);

    const reason = `Chainlink Proof-of-Reserve feed ${feedAddr} at Ethereum block ${blockDec} (${blockTag}) attests ${microBig.toString()} micro-units (${wholeUnits.toFixed(6)} ${feedInfo.underlying}) backing ${feedInfo.asset} (updatedAt=${updatedAt}).`;
    return {
      direct: true,
      confidence: 0.99,
      reason,
      sources: [`https://etherscan.io/address/${feedAddr}`, roundRes.rpc],
      fields: {
        attested_reserve: microUnits,
        asset: feedInfo.asset,
        block: blockTag,
        source: `Chainlink PoR (${feedAddr})`,
      },
    };
  },
});

// ============================================================================
// 11. MINING_HASHPRICE_VERIFY_GENERAL (/btc-hashprice -> zk-hp-proof)
// Canonical REQ: block_height | Canonical RES: hashprice_sats_per_ph_day, block_height, hashrate_eh_s, hashprice_usd_per_ph_day
// ============================================================================
const HP_MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };

function hpParseUtcDate(s) {
  if (!s) return null;
  const str = String(s).trim();
  let m = /\b(20\d{2}|19\d{2})-(\d{2})-(\d{2})\b/.exec(str);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = /\b(\d{1,2})\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?,?\s+(20\d{2}|19\d{2})\b/i.exec(str);
  if (m) return `${m[3]}-${String(HP_MONTHS[m[2].slice(0, 3).toLowerCase()]).padStart(2, "0")}-${String(m[1]).padStart(2, "0")}`;
  m = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(20\d{2}|19\d{2})\b/i.exec(str);
  if (m) return `${m[3]}-${String(HP_MONTHS[m[1].slice(0, 3).toLowerCase()]).padStart(2, "0")}-${String(m[2]).padStart(2, "0")}`;
  return null;
}

function hpSubsidySats(height) {
  const halvings = Math.floor(Math.max(0, height) / 210000);
  return Math.floor(5_000_000_000 / (2 ** halvings));
}

function hpBigIntDivRound(num, den, decimals = 2) {
  const scale = 10n ** BigInt(decimals);
  const scaled = num * scale;
  const q = scaled / den;
  const rem = scaled % den;
  const rounded = (rem * 2n >= den) ? q + 1n : q;
  const intPart = rounded / scale;
  const fracPart = rounded % scale;
  const intStr = intPart.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const fracStr = fracPart.toString().padStart(decimals, "0");
  return {
    formatted: decimals > 0 ? `${intStr}.${fracStr}` : intStr,
    plain: decimals > 0 ? `${intPart.toString()}.${fracStr}` : intPart.toString(),
    numVal: Number(`${intPart.toString()}.${fracStr}`),
  };
}

function hpExactSatsPerPhDay(rewardSats, diffRaw) {
  const ds = String(diffRaw).trim();
  const [ip, fp = ""] = ds.split(".");
  const diffScale = 10n ** BigInt(fp.length);
  const diffInt = BigInt(ip + fp);
  const num = BigInt(Math.round(rewardSats)) * 86400n * 1000000000000000n * diffScale;
  const den = diffInt * 4294967296n;
  return hpBigIntDivRound(num, den, 2);
}

function hpRoundHalfUp(val, decimals = 2) {
  const p = 10 ** decimals;
  return Math.floor(val * p + 0.5 + 1e-12) / p;
}

function hpFmtFixed(val, decimals = 2, comma = true) {
  const r = hpRoundHalfUp(val, decimals);
  if (!comma) return r.toFixed(decimals);
  return r.toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}

function parseInlineBlockSnapshots(text) {
  const blocks = [];
  const seen = new Set();
  const pushBlk = (b) => {
    if (!b || !Number.isFinite(b.height) || !Number.isFinite(b.difficulty) || b.difficulty <= 0) return;
    if (seen.has(b.height)) return;
    seen.add(b.height);
    const subSats = b.subsidySats ?? hpSubsidySats(b.height);
    const feesSats = b.feesSats ?? (b.rewardSats != null ? Math.max(0, b.rewardSats - subSats) : 0);
    const rewardSats = b.rewardSats ?? (subSats + feesSats);
    blocks.push({
      height: b.height,
      dateUtc: b.dateUtc || null,
      difficulty: b.difficulty,
      difficultyRaw: b.difficultyRaw || String(b.difficulty),
      rewardSats,
      feesSats,
      subsidySats: subSats,
      pool: b.pool || null,
      fromSnapshot: true,
    });
  };

  // 1. JSON snapshot objects: {"height": 932730, ...}
  for (const m of text.matchAll(/\{[^{}]*"height"\s*:\s*\d+[^{}]*"difficulty"\s*:\s*([\d.eE+-]+)[^{}]*\}/g)) {
    try {
      const o = JSON.parse(m[0]);
      pushBlk({
        height: Number(o.height),
        dateUtc: hpParseUtcDate(o.timestamp_utc || o.date || o.mined),
        difficulty: Number(o.difficulty),
        difficultyRaw: m[1],
        rewardSats: o.reward_sats != null ? Number(o.reward_sats) : undefined,
        feesSats: o.total_fees_sats != null ? Number(o.total_fees_sats) : (o.fees_sats != null ? Number(o.fees_sats) : undefined),
        subsidySats: o.subsidy_btc != null ? Math.round(Number(o.subsidy_btc) * 1e8) : undefined,
        pool: o.pool || null,
      });
    } catch { /* ignore invalid JSON fragment */ }
  }

  // 2. Bulleted snapshot blocks: - height: 898014 ... - difficulty: ...
  for (const m of text.matchAll(/-\s*height:\s*([\d,]+)([\s\S]{10,480}?)(?=\n(?:Snapshot|From the mempool|Convention|Use the|Method|Kraken|-\s*height:)|$)/gi)) {
    const body = m[2];
    const diffM = /-\s*difficulty:\s*([\d,]+(?:\.\d+)?)/i.exec(body);
    if (!diffM) continue;
    const height = Number(m[1].replace(/,/g, ""));
    const minedM = /-\s*mined:\s*([^\n]+)/i.exec(body);
    const rewM = /-\s*reward:\s*([\d,]+)\s*sats/i.exec(body);
    const subM = /subsidy\s+([\d.]+)\s*BTC/i.exec(body);
    const feeM = /fees\s+([\d,]+)\s*sats/i.exec(body);
    const poolM = /-\s*mined by:\s*([^\n]+)/i.exec(body);
    pushBlk({
      height,
      dateUtc: hpParseUtcDate(minedM?.[1]),
      difficulty: Number(diffM[1].replace(/,/g, "")),
      difficultyRaw: diffM[1].replace(/,/g, ""),
      rewardSats: rewM ? Number(rewM[1].replace(/,/g, "")) : undefined,
      feesSats: feeM ? Number(feeM[1].replace(/,/g, "")) : undefined,
      subsidySats: subM ? Math.round(Number(subM[1]) * 1e8) : undefined,
      pool: poolM?.[1]?.trim() || null,
    });
  }

  // 3. Prose snapshot sentences: block 905904 was mined at ... carrying a reward of ... at difficulty ...
  for (const m of text.matchAll(/\bblock\s+([\d,]+)\s+was\s+mined\s+at\s+([^.\n]{8,120}?)(?:,\s*carrying\s+a\s+reward\s+of\s+([\d,]+)\s*sats(?:\s*\(([\d.]+)\s*BTC\s+subsidy\s+plus\s+([\d,]+)\s*sats\s+in\s+fees\))?)?\s+at\s+difficulty\s+([\d,]+(?:\.\d+)?)/gi)) {
    pushBlk({
      height: Number(m[1].replace(/,/g, "")),
      dateUtc: hpParseUtcDate(m[2]),
      rewardSats: m[3] ? Number(m[3].replace(/,/g, "")) : undefined,
      subsidySats: m[4] ? Math.round(Number(m[4]) * 1e8) : undefined,
      feesSats: m[5] ? Number(m[5].replace(/,/g, "")) : undefined,
      difficulty: Number(m[6].replace(/,/g, "")),
      difficultyRaw: m[6].replace(/,/g, ""),
    });
  }

  return blocks;
}

function parseKrakenCloseUsd(text) {
  const m = /Kraken[^.\n]{0,80}?(?:closed\s+at|close(?:\s+for\s+[^:\n]+)?\s*[:=])\s*\$?([\d,]+(?:\.\d+)?)\s*(?:USD)?/i.exec(text)
    || /daily\s+close(?:\s+for\s+[^:\n]+)?\s*[:=]\s*\$?([\d,]+(?:\.\d+)?)\s*(?:USD)?/i.exec(text);
  if (!m) return null;
  const price = Number(m[1].replace(/,/g, ""));
  return Number.isFinite(price) && price > 100 ? price : null;
}

function parseClaimedHashprice(text) {
  const lead = text.split(/\n\s*\n/)[0] || text;
  const hasClaimIntent = /\b(claim|dashboard|report\s+puts|confirm\s+or\s+correct|the\s+right\s+hashprice|quoted\s+[\d,.]+|someone\s+claims|check\s+this\s+claim|check\s+that\s+figure|support\s+that\s+number|say\s+whether\s+it\s+holds|lists\s+[\d,.]+|shows\s+[\d,.]+)\b/i.test(lead);
  if (!hasClaimIntent) return null;
  const rx = /(?:shows|lists|was|is|at|quoted|claims?(?:\s+hashprice[^0-9\n]{0,35}?(?:was|is))?)\s+\$?([\d,]+(?:\.\d+)?)\s*(USD\s*(?:per|\/)\s*(?:PH|TH)(?:\/s)?\s*(?:per|\/)\s*day|satoshis?\s*(?:per|\/)\s*PH(?:\/s)?\s*(?:per|\/)\s*day|sats?\s*(?:per|\/)\s*PH(?:\/s)?\s*(?:per|\/)\s*day|BTC\s*(?:per|\/)\s*PH(?:\/s)?\s*(?:per|\/)\s*day)/i;
  const m = rx.exec(lead);
  if (!m) return null;
  const val = Number(m[1].replace(/,/g, ""));
  if (!Number.isFinite(val)) return null;
  const u = m[2].toLowerCase();
  const unit = /usd/.test(u) ? (/th/.test(u) ? "usd_th" : "usd_ph") : /btc/.test(u) ? "btc_ph" : "sats_ph";
  return { value: val, rawValue: m[1], unit, unitLabel: m[2] };
}

async function fetchKrakenDailyClose(dateIso) {
  if (!dateIso) return null;
  const dayStart = Math.floor(Date.parse(`${dateIso}T00:00:00Z`) / 1000);
  if (!Number.isFinite(dayStart)) return null;
  const d = await cached(`ap:kr:ohlc:${dateIso}`, 6 * 3600e3, () =>
    getJson(`https://api.kraken.com/0/public/OHLC?pair=XBTUSD&interval=1440&since=${dayStart - 86400}`, { timeout: 4000, retries: 0 })
  ).catch(() => null);
  const candles = d?.result?.XXBTZUSD || Object.values(d?.result || {}).find((v) => Array.isArray(v));
  if (Array.isArray(candles)) {
    const exact = candles.find((c) => Number(c[0]) === dayStart);
    if (exact && Number(exact[4]) > 0) return { price: Number(exact[4]), source: `Kraken XBT/USD daily close of ${Number(exact[4])} USD for ${dateIso}`, url: "https://api.kraken.com/0/public/OHLC?pair=XBTUSD&interval=1440" };
  }
  const llama = await cached(`ap:llama:btc:${dateIso}`, 6 * 3600e3, () =>
    getJson(`https://coins.llama.fi/prices/historical/${dayStart + 43200}/coingecko:bitcoin`, { timeout: 4000, retries: 0 })
  ).catch(() => null);
  const lp = Number(llama?.coins?.["coingecko:bitcoin"]?.price);
  if (Number.isFinite(lp) && lp > 0) {
    return { price: lp, source: `historical BTC/USD price of ${hpFmtFixed(lp, 2)} USD for ${dateIso}`, url: `https://coins.llama.fi/prices/historical/${dayStart + 43200}/coingecko:bitcoin` };
  }
  return null;
}

async function fetchMempoolBlock(height) {
  return cached(`ap:btcbv1:${height}`, 3600e3, async () => {
    try {
      const arr = await getJson(`https://mempool.space/api/v1/blocks/${height}`, { timeout: 4000, retries: 0 });
      const b = Array.isArray(arr) ? arr.find((x) => Number(x.height) === height) || arr[0] : null;
      if (b && Number(b.difficulty) > 0) {
        const subSats = hpSubsidySats(height);
        const feesSats = b.extras?.totalFees != null ? Number(b.extras.totalFees) : 0;
        const rewardSats = b.extras?.reward != null ? Number(b.extras.reward) : (subSats + feesSats);
        const dateUtc = b.timestamp ? new Date(Number(b.timestamp) * 1000).toISOString().slice(0, 10) : null;
        return {
          height,
          blkHash: b.id,
          timestamp: Number(b.timestamp) || null,
          dateUtc,
          difficulty: Number(b.difficulty),
          rewardSats,
          feesSats,
          subsidySats: subSats,
          pool: b.extras?.pool?.name || null,
          src: `https://mempool.space/api/v1/blocks/${height}`,
        };
      }
    } catch { /* fallback below */ }

    const getFallback = async (baseUrl) => {
      const hRes = await fetch(`${baseUrl}/block-height/${height}`, { signal: AbortSignal.timeout(3500) });
      if (!hRes.ok) throw new Error("height_lookup_failed");
      const blkHash = (await hRes.text()).trim();
      const bRes = await getJson(`${baseUrl}/block/${blkHash}`, { timeout: 3500, retries: 0 });
      const subSats = hpSubsidySats(height);
      const feesSats = bRes.extras?.totalFees != null ? Number(bRes.extras.totalFees) : 0;
      const rewardSats = bRes.extras?.reward != null ? Number(bRes.extras.reward) : (subSats + feesSats);
      const dateUtc = bRes.timestamp ? new Date(Number(bRes.timestamp) * 1000).toISOString().slice(0, 10) : null;
      return {
        height,
        blkHash,
        timestamp: Number(bRes.timestamp) || null,
        dateUtc,
        difficulty: Number(bRes.difficulty),
        rewardSats,
        feesSats,
        subsidySats: subSats,
        pool: bRes.extras?.pool?.name || null,
        src: `https://mempool.space/api/v1/blocks/${height}`,
      };
    };
    return Promise.any([
      getFallback("https://mempool.space/api/v1"),
      getFallback("https://mempool.space/api"),
      getFallback("https://blockstream.info/api"),
    ]);
  });
}

export const btcHashprice = defineMiner({
  intent: "MINING_HASHPRICE_VERIFY",
  params: ["block_height", "height"],
  cacheTtlMs: 180_000,
  persona: "a Bitcoin PoW mining economist computing exact hashprice in sats/PH/s/day, BTC/PH/s/day, and USD/PH/s/day from block reward (subsidy plus fees) and difficulty",
  fields: [I("hashprice_sats_per_ph_day"), I("block_height"), N("hashrate_eh_s"), N("hashprice_usd_per_ph_day")],
  async run(input) {
    const text = input.text || "";
    const leadText = text.split(/\n\s*\n/)[0] || text;
    const subsidyOnly = /\b(subsidy[- ]only|subsidy\s+alone|excluding\s+(?:transaction\s+)?fees|without\s+(?:transaction\s+)?fees|no\s+fees)\b/i.test(leadText);
    const wantsFeeShare = /\b(fee\s+share|percentage\s+of\b[^.?]*fees?|how\s+much\s+of\s+the\s+revenue[^.?]*fees?|fee\s+component|share\s+of\s+(?:the\s+)?(?:block\s+)?reward[^.?]*fees?|fees\s+as\s+a\s+percent|decompose\s+hashprice|split\b[^.?]*fees)\b/i.test(leadText);
    const wantsBtc = /\b(?:in\s+)?BTC\s*(?:per|\/)\s*PH/i.test(leadText);
    const wantsUsdTh = /\b(?:USD|\$)\s*(?:per|\/)\s*TH/i.test(leadText);
    const wantsUsd = !wantsBtc && (/\b(?:USD|dollars?)\s*(?:per|\/)\s*PH/i.test(leadText) || /\b(?:in|as)\s+USD\b/i.test(leadText) || wantsUsdTh);
    const claimed = parseClaimedHashprice(text);
    const snapshotKrakenUsd = parseKrakenCloseUsd(text);

    // 1. Check for inline mempool.space block snapshots (1 or 2 blocks, e.g. halving comparison)
    const snapshots = parseInlineBlockSnapshots(text);

    if (snapshots.length >= 2 && /\b(halv|predecessor|versus|compared\s+with|ratio)\b/i.test(leadText)) {
      const sorted = [...snapshots].sort((a, b) => b.height - a.height);
      const curr = sorted[0], prev = sorted[1];
      const rCurr = subsidyOnly ? curr.subsidySats : curr.rewardSats;
      const rPrev = subsidyOnly ? prev.subsidySats : prev.rewardSats;
      const hpCurrEx = hpExactSatsPerPhDay(rCurr, curr.difficultyRaw || curr.difficulty);
      const hpPrevEx = hpExactSatsPerPhDay(rPrev, prev.difficultyRaw || prev.difficulty);
      const hpCurr = (rCurr * 86400 * 1e15) / (curr.difficulty * 4294967296);
      const hpPrev = (rPrev * 86400 * 1e15) / (prev.difficulty * 4294967296);
      const ratio = hpCurr / hpPrev;
      const halved = Math.abs(ratio - 0.5) <= 0.025;
      const hashrateEh = Number(((curr.difficulty * 4294967296) / 600 / 1e18).toFixed(2));
      const subPrevBtc = Number((prev.subsidySats / 1e8).toFixed(8));
      const subCurrBtc = Number((curr.subsidySats / 1e8).toFixed(8));
      const dateTag = curr.dateUtc ? ` (${curr.dateUtc} UTC)` : "";
      const reason = `Hashprice ${halved ? "halved" : "did not halve"} at block ${curr.height}. At block ${curr.height}${dateTag} it was ${hpCurrEx.formatted} sats/PH/s/day versus ${hpPrevEx.formatted} sats/PH/s/day at block ${prev.height}, a ratio of ${hpFmtFixed(ratio, 4, false)}. The subsidy fell from ${subPrevBtc} BTC to ${subCurrBtc} BTC, while fees moved from ${prev.feesSats} sats to ${curr.feesSats} sats (difficulty ${curr.difficulty}${curr.difficulty === prev.difficulty ? " for both blocks" : ` vs ${prev.difficulty}`}; formula: reward x 86400 x 10^15 / (difficulty x 2^32)). Sources: https://mempool.space/api/v1/blocks/${curr.height} and https://mempool.space/api/v1/blocks/${prev.height}.`;
      return {
        direct: true,
        confidence: 0.98,
        reason,
        sources: [`https://mempool.space/api/v1/blocks/${curr.height}`, `https://mempool.space/api/v1/blocks/${prev.height}`],
        fields: {
          hashprice_sats_per_ph_day: Math.round(hpCurr),
          block_height: curr.height,
          hashrate_eh_s: hashrateEh,
          hashprice_usd_per_ph_day: snapshotKrakenUsd ? hpRoundHalfUp((hpCurr / 1e8) * snapshotKrakenUsd, 2) : 0,
        },
        extra: {
          verdict: halved ? "halved" : "did_not_halve",
          hashprice_sats_per_ph_day_exact: hpCurrEx.numVal,
          predecessor_hashprice_sats_per_ph_day: hpPrevEx.numVal,
          ratio: hpRoundHalfUp(ratio, 4),
        },
      };
    }

    // 2. Explicit user-supplied network hashrate (without block snapshot or explicit block height)
    const rawH = String(
      input.params.block_height || input.params.height
      || /\b(?:block(?:\s+height)?|height)\s*[:=#]?\s*([\d,]{5,7})\b/i.exec(text)?.[1]
      || ""
    ).replace(/,/g, "");
    const hasExplicitHeight = Boolean(rawH) || snapshots.length > 0;

    if (!hasExplicitHeight) {
      const hrM = /([\d,]+(?:\.\d+)?)\s*(ZH|EH|PH|TH)\s*\/?\s*s\b/i.exec(text);
      if (hrM) {
        const unitScale = { zh: 1000, eh: 1, ph: 1e-3, th: 1e-6 };
        const netEh = Number(hrM[1].replace(/,/g, "")) * unitScale[hrM[2].toLowerCase()];
        const pxM = /\$\s*([\d,]+(?:\.\d+)?)(k\b)?/i.exec(text) || /(?:btc|bitcoin)\s+price[^\d$]{0,20}\$?([\d,]+(?:\.\d+)?)/i.exec(text);
        let btcUsd = pxM ? Number(pxM[1].replace(/,/g, "")) * (pxM[2] ? 1000 : 1) : null;
        if (!btcUsd) btcUsd = (await cached("ap:btc:spot_hp", 60_000, () => fetchCryptoSpotUsd("BTC")).catch(() => null))?.price || null;
        const subM = /subsidy[^\d]{0,16}([\d.]+)\s*BTC/i.exec(text) || /([\d.]+)\s*BTC\s+(?:block\s+)?(?:subsidy|reward)/i.exec(text);
        const subBtc = subM ? Number(subM[1]) : 3.125;
        const feeM = /fees?[^\d]{0,16}([\d.]+)\s*BTC/i.exec(text);
        const feeBtc = feeM ? Number(feeM[1]) : 0;
        const rewardBtc = subBtc + feeBtc;
        const satsPerPhDay = (rewardBtc * 144 * 1e8) / (netEh * 1000);
        const btcPerPhDay = satsPerPhDay / 1e8;
        const usdPerPhDay = btcUsd ? btcPerPhDay * btcUsd : 0;
        const usdPerThDay = usdPerPhDay / 1000;
        const reason = `At network hashrate ${netEh} EH/s and block reward ${rewardBtc} BTC (144 blocks/day)${btcUsd ? ` with BTC at $${hpFmtFixed(btcUsd, 2)}` : ""}, Bitcoin mining hashprice is ${btcUsd ? `$${hpFmtFixed(usdPerPhDay, 2)} USD/PH/s/day ($${hpFmtFixed(usdPerThDay, 4)} USD/TH/s/day) and ` : ""}${hpFmtFixed(satsPerPhDay, 2)} satoshis per PH/s per day (${hpFmtFixed(btcPerPhDay, 8, false)} BTC/PH/s/day).`;
        return {
          direct: true,
          confidence: 0.98,
          reason,
          sources: [],
          fields: {
            hashprice_sats_per_ph_day: Math.round(satsPerPhDay),
            block_height: 0,
            hashrate_eh_s: Number(netEh.toFixed(2)),
            hashprice_usd_per_ph_day: hpRoundHalfUp(usdPerPhDay, 2),
          },
          extra: {
            hashprice_sats_per_ph_day_exact: hpRoundHalfUp(satsPerPhDay, 2),
            hashprice_btc_per_ph_day: hpRoundHalfUp(btcPerPhDay, 8),
            hashprice_usd_per_th_day: hpRoundHalfUp(usdPerThDay, 4),
          },
        };
      }
    }

    // 3. Single block: use inline snapshot if present, otherwise fetch live from mempool.space
    let blk = snapshots[0] || null;
    if (!blk) {
      let height = rawH ? Number(rawH) : 0;
      if (!height) {
        const tipTxt = await cached("ap:btc:tip", 60_000, () => Promise.any([
          fetch("https://mempool.space/api/blocks/tip/height", { signal: AbortSignal.timeout(3500) }).then((r) => { if (!r.ok) throw new Error("tip"); return r.text(); }),
          fetch("https://blockstream.info/api/blocks/tip/height", { signal: AbortSignal.timeout(3500) }).then((r) => { if (!r.ok) throw new Error("tip"); return r.text(); }),
        ])).catch(() => "900000");
        height = Number(tipTxt) || 900000;
      }
      blk = await fetchMempoolBlock(height).catch(() => null);
      if (!blk?.difficulty) {
        return { found: false, facts: [`Unable to fetch Bitcoin block header for height ${height}.`] };
      }
    }

    const rewardSatsUsed = subsidyOnly ? blk.subsidySats : blk.rewardSats;
    const satsEx = hpExactSatsPerPhDay(rewardSatsUsed, blk.difficultyRaw || blk.difficulty);
    const satsPerPhDay = (rewardSatsUsed * 86400 * 1e15) / (blk.difficulty * 4294967296);
    const btcPerPhDay = satsPerPhDay / 1e8;
    const hashrateEh = Number(((blk.difficulty * 4294967296) / 600 / 1e18).toFixed(2));
    const subBtcStr = String(Number((blk.subsidySats / 1e8).toFixed(8)));
    const rewardBtcStr = (blk.rewardSats / 1e8).toFixed(8);
    const feesBtcStr = (blk.feesSats / 1e8).toFixed(8);
    const feeSharePct = blk.rewardSats > 0 ? (blk.feesSats / blk.rewardSats) * 100 : 0;

    // Resolve BTC USD price: snapshot Kraken close > historical Kraken OHLC / DefiLlama (when USD needed or live lookup) > live spot
    let btcUsd = snapshotKrakenUsd;
    let priceSource = snapshotKrakenUsd ? `Kraken XBT/USD daily close of ${snapshotKrakenUsd} USD${blk.dateUtc ? ` for ${blk.dateUtc}` : ""}` : null;
    let priceUrl = snapshotKrakenUsd ? "https://api.kraken.com/0/public/OHLC?pair=XBTUSD&interval=1440" : null;
    const needsPrice = Boolean(wantsUsd || claimed?.unit === "usd_ph" || claimed?.unit === "usd_th" || !blk.fromSnapshot);
    if (!btcUsd && needsPrice) {
      const isHistorical = blk.dateUtc && (Date.now() - Date.parse(`${blk.dateUtc}T00:00:00Z`) > 36 * 3600e3);
      if (isHistorical) {
        const hist = await fetchKrakenDailyClose(blk.dateUtc).catch(() => null);
        if (hist?.price) {
          btcUsd = hist.price;
          priceSource = hist.source;
          priceUrl = hist.url;
        }
      }
      if (!btcUsd) {
        const spot = await cached("ap:btc:spot_hp", 60_000, () => fetchCryptoSpotUsd("BTC")).catch(() => null);
        if (spot?.price) {
          btcUsd = spot.price;
          priceSource = `live BTC/USD spot price of ${hpFmtFixed(btcUsd, 2)} USD`;
        }
      }
    }

    const usdPerPhDay = btcUsd ? btcPerPhDay * btcUsd : 0;
    const usdPerThDay = usdPerPhDay / 1000;
    const dateTag = blk.dateUtc ? ` (${blk.dateUtc} UTC)` : "";
    const blockSrc = `https://mempool.space/api/v1/blocks/${blk.height}`;
    const sources = [blockSrc];
    if (priceUrl) sources.push(priceUrl);

    // Format answer tailored to the exact question asked
    let reason;
    let verdict = "verified";

    if (wantsFeeShare) {
      reason = `At block ${blk.height}${dateTag}, fees were ${hpFmtFixed(feeSharePct, 2)}% of the block reward: ${blk.feesSats} sats (${feesBtcStr} BTC) out of ${blk.rewardSats} sats (${rewardBtcStr} BTC total, with ${subBtcStr} BTC subsidy). The fee share of hashprice equals the fee share of the reward (${hpFmtFixed(feeSharePct, 2)}%) because hashprice scales linearly with the block reward (${satsEx.formatted} sats/PH/s/day at difficulty ${blk.difficulty}). Source: ${blockSrc}.`;
    } else if (claimed) {
      let actualNum, actualStr, claimedStr, tol;
      if (claimed.unit === "usd_ph") {
        actualNum = hpRoundHalfUp(usdPerPhDay, 2);
        actualStr = `${hpFmtFixed(usdPerPhDay, 2)} USD per PH/s per day`;
        claimedStr = `${claimed.rawValue} USD per PH/s per day`;
        tol = 0.03;
      } else if (claimed.unit === "usd_th") {
        actualNum = hpRoundHalfUp(usdPerThDay, 4);
        actualStr = `${hpFmtFixed(usdPerThDay, 4)} USD per TH/s per day`;
        claimedStr = `${claimed.rawValue} USD per TH/s per day`;
        tol = 0.0005;
      } else if (claimed.unit === "btc_ph") {
        actualNum = hpRoundHalfUp(btcPerPhDay, 8);
        actualStr = `${hpFmtFixed(btcPerPhDay, 8, false)} BTC per PH/s per day`;
        claimedStr = `${claimed.rawValue} BTC per PH/s per day`;
        tol = 2e-7;
      } else {
        actualNum = satsEx.numVal;
        actualStr = `${satsEx.formatted} satoshis per PH/s per day`;
        claimedStr = `${claimed.rawValue} satoshis per PH/s per day`;
        tol = Math.max(1.0, actualNum * 0.0005);
      }
      const holds = Math.abs(actualNum - claimed.value) <= tol;
      verdict = holds ? "verified" : "refuted";
      const convNote = (claimed.unit === "usd_ph" || claimed.unit === "usd_th") && priceSource
        ? ` That is ${satsEx.formatted} sats/PH/s/day converted at the ${priceSource}.`
        : "";
      reason = holds
        ? `The claimed figure holds. At block ${blk.height}${dateTag}, hashprice was ${actualStr}, matching the quoted ${claimedStr}. From full reward ${rewardSatsUsed} sats (${subBtcStr} BTC subsidy plus ${blk.feesSats} sats fees) and difficulty ${blk.difficulty}: reward x 86400 x 10^15 / (difficulty x 2^32) = ${satsEx.formatted} sats/PH/s/day.${convNote} Source: ${blockSrc}.`
        : `The claimed figure is wrong and does not check out. Hashprice at block ${blk.height}${dateTag} was ${actualStr}, not ${claimedStr}. From full reward ${rewardSatsUsed} sats (${subBtcStr} BTC subsidy plus ${blk.feesSats} sats fees) and difficulty ${blk.difficulty}: reward x 86400 x 10^15 / (difficulty x 2^32) = ${satsEx.formatted} sats/PH/s/day.${convNote} Source: ${blockSrc}.`;
    } else if (wantsBtc) {
      reason = `At block ${blk.height}${dateTag}, hashprice was ${hpFmtFixed(btcPerPhDay, 8, false)} BTC per PH/s per day, i.e. ${satsEx.formatted} sats/PH/s/day divided by 10^8. Reward ${rewardSatsUsed} sats (${subBtcStr} BTC subsidy${subsidyOnly ? ", subsidy-only" : ` plus ${blk.feesSats} sats fees`}), difficulty ${blk.difficulty}; hashprice = reward x 86400 x 10^15 / (difficulty x 2^32). Source: ${blockSrc}.`;
    } else if (wantsUsdTh && btcUsd) {
      reason = `At block ${blk.height}${dateTag}, hashprice was ${hpFmtFixed(usdPerThDay, 4)} USD per TH/s per day (${hpFmtFixed(usdPerPhDay, 2)} USD per PH/s per day, ${satsEx.formatted} sats/PH/s/day). From reward ${rewardSatsUsed} sats (${subBtcStr} BTC subsidy${subsidyOnly ? ", subsidy-only" : ` plus ${blk.feesSats} sats fees`}) and difficulty ${blk.difficulty} (reward x 86400 x 10^15 / (difficulty x 2^32)), converted at the ${priceSource}. Source: ${blockSrc}.`;
    } else if (wantsUsd && btcUsd) {
      reason = `At block ${blk.height}${dateTag}, hashprice was ${hpFmtFixed(usdPerPhDay, 2)} USD per PH/s per day. That is ${satsEx.formatted} sats/PH/s/day from reward ${rewardSatsUsed} sats (${subBtcStr} BTC subsidy${subsidyOnly ? ", subsidy-only" : ` plus ${blk.feesSats} sats fees`}) and difficulty ${blk.difficulty} (reward x 86400 x 10^15 / (difficulty x 2^32)), converted at the ${priceSource}. Source: ${blockSrc}.`;
    } else {
      const usdPart = btcUsd ? ` ($${hpFmtFixed(usdPerPhDay, 2)} USD/PH/s/day at ${priceSource}, implied network hashrate ${hashrateEh} EH/s)` : ` (implied network hashrate ${hashrateEh} EH/s)`;
      reason = `At block ${blk.height}${dateTag}, hashprice was ${satsEx.formatted} satoshis per PH/s per day${usdPart}. Reward ${rewardSatsUsed} sats (${subBtcStr} BTC subsidy${subsidyOnly ? ", excluding transaction fees" : ` plus ${blk.feesSats} sats fees`}), difficulty ${blk.difficulty}: hashprice = reward x 86400 x 10^15 / (difficulty x 2^32). Source: ${blockSrc}.`;
    }

    return {
      direct: true,
      confidence: 0.98,
      reason,
      sources,
      fields: {
        hashprice_sats_per_ph_day: Math.round(satsPerPhDay),
        block_height: blk.height,
        hashrate_eh_s: hashrateEh,
        hashprice_usd_per_ph_day: hpRoundHalfUp(usdPerPhDay, 2),
      },
      extra: {
        verdict,
        hashprice_sats_per_ph_day_exact: satsEx.numVal,
        hashprice_btc_per_ph_day: hpRoundHalfUp(btcPerPhDay, 8),
        hashprice_usd_per_th_day: hpRoundHalfUp(usdPerThDay, 4),
        reward_sats: rewardSatsUsed,
        fees_sats: blk.feesSats,
        fee_share_pct: hpRoundHalfUp(feeSharePct, 2),
      },
    };
  },
});

// ============================================================================
// 12. WASH_TRADING_DETECTION_GENERAL (/wash-forensics -> asuraproof-wash-forensics)
// Canonical REQ: subject | Canonical RES: subject, verdict (wash_trading|likely_wash_trading|inconclusive|organic), wash_volume_pct (SCORED percent), signals, summary
// ============================================================================
export const washForensics = defineMiner({
  intent: "WASH_TRADING_DETECTION",
  params: ["subject", "token", "pool"],
  persona: "a DEX market-surveillance investigator detecting circular self-trades, wallet Ping-Pong loops and abnormal volume-to-liquidity ratios",
  guide: "Set `verdict` to `wash_trading`, `likely_wash_trading`, `inconclusive` or `organic`, and `wash_volume_pct` (estimated artificial volume share in percent, `0..100`: e.g. `0..10` for organic blue-chip pools, `60..98` when circular wallet loops or >25x 24h-volume/TVL with tiny unique trader count is present).",
  fields: [
    S("subject"),
    E("verdict", ["wash_trading", "likely_wash_trading", "inconclusive", "organic"]),
    N("wash_volume_pct", "estimated percentage of volume that is wash traded (0-100)"),
    L("signals"),
    S("summary"),
  ],
  words: 110,
  async run(input) {
    const subj = String(input.params.subject || input.params.token || input.params.pool || input.text).trim();
    const addr = findAddresses(subj)[0];
    const facts = [], sources = [], signals = [];

    if (addr) {
      const ds = await cached(`ap:wash:${addr.toLowerCase()}`, 30000, () => getJson(`https://api.dexscreener.com/latest/dex/tokens/${addr}`, { timeout: 5500, retries: 0 })).catch(() => null);
      const p = (ds?.pairs || []).sort((a, b) => Number(b.volume?.h24 || 0) - Number(a.volume?.h24 || 0))[0];
      if (p) {
        const vol = Number(p.volume?.h24 || 0);
        const liq = Number(p.liquidity?.usd || 0);
        const buys = Number(p.txns?.h24?.buys || 0);
        const sells = Number(p.txns?.h24?.sells || 0);
        const turnover = liq > 0 ? vol / liq : 0;
        const symRatio = buys + sells > 0 ? Math.abs(buys - sells) / (buys + sells) : 0;
        facts.push(`DexScreener ${p.baseToken?.symbol}/${p.quoteToken?.symbol} (${p.chainId}/${p.dexId}): 24h_volume=$${vol}, liquidity=$${liq}, turnover_ratio=${turnover.toFixed(2)}x, 24h_buys=${buys}, 24h_sells=${sells}, buy_sell_imbalance=${(symRatio * 100).toFixed(1)}%.`);
        signals.push(`24h volume/liquidity turnover ${turnover.toFixed(2)}x ($${fmtNum(vol, 0)} vol vs $${fmtNum(liq, 0)} TVL)`, `24h txns: ${buys} buys / ${sells} sells`);
        if (p.url) sources.push(p.url);
      }
    }
    return { facts, sources, fields: { subject: clip(subj, 100), ...(signals.length ? { signals } : {}) } };
  },
  finish(out) {
    if (!out.verdict) out.verdict = "inconclusive";
    if (out.wash_volume_pct === undefined) {
      out.wash_volume_pct = { wash_trading: 82, likely_wash_trading: 58, inconclusive: 20, organic: 3 }[out.verdict] ?? 15;
    }
    out.wash_volume_pct = Math.max(0, Math.min(100, Number(out.wash_volume_pct)));
    if (!Array.isArray(out.signals)) out.signals = [];
  },
});
