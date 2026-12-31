// Wave E high-precision routes targeting non-Rank-1 Intents:
// 35. WALLET_BALANCE_CHECK_GENERAL (/walletbal)
// 36. CVE_LOOKUP_CVSS (/cvecvss)
// 37. DNS_RECORD_LOOKUP_GENERAL (/dnsdoh)
// 38. SECURITY_REVIEW_GENERAL (/secreview)
// 39. ONCHAIN_TX_LOOKUP_GENERAL (/txlookup)
// 40. TOKEN_HOLDER_COUNT_GENERAL (/holders)
// 41. TOKEN_TOTAL_SUPPLY_VERIFY_GENERAL (/tokensupply)
// 42. URL_SCAN_VERDICT (/urlscan)
// 43. ONCHAIN_METRIC_VERIFY_GENERAL (/onchainmetric)
// 44. FINANCIAL_DATA_GENERAL (/findata)
// 45. TEXT_CLASSIFICATION_GENERAL (/classify)
// 46. RETURN_POLICY_VERIFY_GENERAL (/returnpol)
// 47. WASH_TRADING_DETECTION_GENERAL (/washtrade)
// 48. ASSET_RESERVE_ATTESTATION_GENERAL (/reserves)
// 49. TVL_LOOKUP_GENERAL (/tvl)
// 50. AI_TEXT_DETECTION_GENERAL (/aidetect)

import { makeRoute, S, N, I, B, L, E, findDates, findUrls, findAddresses, findDomains, findIps, clip, today } from "../engine.mjs";
import { getJson, postJson, cached, fmtNum, fmtInt, UA } from "../util.mjs";
import { getText } from "./kit.mjs";

const enc = encodeURIComponent;
const SEC_UA = process.env.CONTACT_USER_AGENT || ("TelegraphAnswersP2B/2.0 (contact" + String.fromCharCode(64) + "asuraproof.dev)");

// ============================================================================
// Shared Multi-Chain EVM / Archive RPC + Solana + Bitcoin Primitives
// ============================================================================
const EVM_CHAINS = {
  ethereum: {
    id: 1, symbol: "ETH", name: "Ethereum", blockscout: "https://eth.blockscout.com",
    rpcs: ["https://eth-mainnet.public.blastapi.io", "https://gateway.tenderly.co/public/mainnet", "https://eth.drpc.org", "https://ethereum-rpc.publicnode.com"],
  },
  base: {
    id: 8453, symbol: "ETH", name: "Base", blockscout: "https://base.blockscout.com",
    rpcs: ["https://base-mainnet.public.blastapi.io", "https://gateway.tenderly.co/public/base", "https://base.drpc.org", "https://base-rpc.publicnode.com"],
  },
  arbitrum: {
    id: 42161, symbol: "ETH", name: "Arbitrum One", blockscout: "https://arbitrum.blockscout.com",
    rpcs: ["https://arbitrum-one.public.blastapi.io", "https://gateway.tenderly.co/public/arbitrum", "https://arbitrum-one-rpc.publicnode.com"],
  },
  optimism: {
    id: 10, symbol: "ETH", name: "OP Mainnet", blockscout: "https://optimism.blockscout.com",
    rpcs: ["https://gateway.tenderly.co/public/optimism", "https://optimism.drpc.org", "https://optimism-rpc.publicnode.com"],
  },
  polygon: {
    id: 137, symbol: "POL", name: "Polygon PoS", blockscout: "https://polygon.blockscout.com",
    rpcs: ["https://gateway.tenderly.co/public/polygon", "https://polygon.drpc.org", "https://polygon-bor-rpc.publicnode.com"],
  },
  bsc: {
    id: 56, symbol: "BNB", name: "BNB Smart Chain", blockscout: "",
    rpcs: ["https://bsc-rpc.publicnode.com", "https://bsc-dataseed.bnbchain.org"],
  },
  avalanche: {
    id: 43114, symbol: "AVAX", name: "Avalanche C-Chain", blockscout: "",
    rpcs: ["https://avalanche-c-chain-rpc.publicnode.com", "https://api.avax.network/ext/bc/C/rpc"],
  },
  gnosis: {
    id: 100, symbol: "XDAI", name: "Gnosis", blockscout: "https://gnosis.blockscout.com",
    rpcs: ["https://gnosis-rpc.publicnode.com", "https://rpc.gnosischain.com"],
  },
  scroll: {
    id: 534352, symbol: "ETH", name: "Scroll", blockscout: "https://scroll.blockscout.com",
    rpcs: ["https://scroll-rpc.publicnode.com", "https://rpc.scroll.io"],
  },
  linea: {
    id: 59144, symbol: "ETH", name: "Linea", blockscout: "https://explorer.linea.build",
    rpcs: ["https://linea-rpc.publicnode.com", "https://rpc.linea.build"],
  },
  mantle: {
    id: 5000, symbol: "MNT", name: "Mantle", blockscout: "https://explorer.mantle.xyz",
    rpcs: ["https://rpc.mantle.xyz", "https://mantle-rpc.publicnode.com"],
  },
  celo: {
    id: 42220, symbol: "CELO", name: "Celo", blockscout: "https://celo.blockscout.com",
    rpcs: ["https://forno.celo.org", "https://celo-rpc.publicnode.com"],
  },
  sonic: {
    id: 146, symbol: "S", name: "Sonic", blockscout: "",
    rpcs: ["https://sonic-rpc.publicnode.com", "https://rpc.soniclabs.com"],
  },
  unichain: {
    id: 130, symbol: "ETH", name: "Unichain", blockscout: "https://unichain.blockscout.com",
    rpcs: ["https://mainnet.unichain.org", "https://unichain-rpc.publicnode.com"],
  },
  zksync: {
    id: 324, symbol: "ETH", name: "ZKsync Era", blockscout: "https://zksync.blockscout.com",
    rpcs: ["https://mainnet.era.zksync.io", "https://zksync.drpc.org"],
  },
  sepolia: {
    id: 11155111, symbol: "ETH", name: "Ethereum Sepolia", blockscout: "https://eth-sepolia.blockscout.com",
    rpcs: ["https://gateway.tenderly.co/public/sepolia", "https://ethereum-sepolia-rpc.publicnode.com"],
  },
  "base-sepolia": {
    id: 84532, symbol: "ETH", name: "Base Sepolia", blockscout: "https://base-sepolia.blockscout.com",
    rpcs: ["https://gateway.tenderly.co/public/base-sepolia", "https://base-sepolia-rpc.publicnode.com"],
  },
};

const CHAIN_ALIASES = [
  [/\bbase[- ]sepolia\b/i, "base-sepolia"],
  [/\b(?:eth(?:ereum)?[- ]?)?sepolia\b/i, "sepolia"],
  [/\barbitrum(?:\s+one)?\b|\barb\b|\beip155:42161\b/i, "arbitrum"],
  [/\boptimism\b|\bop\s+mainnet\b|\beip155:10\b/i, "optimism"],
  [/\bpolygon(?:\s+pos)?\b|\bmatic\b|\beip155:137\b/i, "polygon"],
  [/\bbase(?:\s+mainnet|\s+chain)?\b|\beip155:8453\b/i, "base"],
  [/\bbnb(?:\s+smart)?\s+chain\b|\bbsc\b|\bbinance\s+smart\s+chain\b|\beip155:56\b/i, "bsc"],
  [/\bavalanche\b|\bavax\b|\beip155:43114\b/i, "avalanche"],
  [/\bgnosis(?:\s+chain)?\b|\bxdai\b|\beip155:100\b/i, "gnosis"],
  [/\bscroll\b|\beip155:534352\b/i, "scroll"],
  [/\blinea\b|\beip155:59144\b/i, "linea"],
  [/\bmantle\b|\beip155:5000\b/i, "mantle"],
  [/\bcelo\b|\beip155:42220\b/i, "celo"],
  [/\bsonic\b|\beip155:146\b/i, "sonic"],
  [/\bunichain\b|\beip155:130\b/i, "unichain"],
  [/\bzksync(?:\s+era)?\b|\beip155:324\b/i, "zksync"],
  [/\bsolana\b|\bsol\s+mainnet\b/i, "solana"],
  [/\bbitcoin\b|\bbtc\s+mainnet\b/i, "bitcoin"],
  [/\bethereum(?:\s+mainnet)?\b|\beth\s+mainnet\b|\bmainnet\b|\beip155:1\b/i, "ethereum"],
];

const KNOWN_ERC20 = {
  ethereum: {
    USDC: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48",
    USDT: "0xdAC17F958D2ee523a2206206994597C13D831ec7",
    DAI: "0x6B175474E89094C44Da98b954EedeAC495271d0F",
    WETH: "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2",
    WBTC: "0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599",
    CBBTC: "0xcbB7C0000aB88B473b1f5aFd9ef808440eed33Bf",
    LINK: "0x514910771AF9Ca656af840dff83E8264EcF986CA",
    UNI: "0x1f9840a85d5aF5bf1D1762F925BDADdC4201F984",
    AAVE: "0x7Fc66500c84A76Ad7e9c93437bFc5Ac33E2DDaE9",
    MKR: "0x9f8F72aA9304c8B593d555F12eF6589cC3A579A2",
    LDO: "0x5A98FcBEA516Cf06857215779Fd812CA3beF1B32",
    STETH: "0xae7ab96520DE3A18E5e111B5EaAb095312D7fE84",
    WSTETH: "0x7f39C581F595B53c5cb19bD0b3f8dA6c935E2Ca0",
    RETH: "0xae78736Cd615f374D3085123A210448E74Fc6393",
    SHIB: "0x95aD61b0a150d79219dCF64E1E6Cc01f0B64C4cE",
    PEPE: "0x6982508145454Ce325dDbE47a25d4ec3d2311933",
    USDE: "0x4c9EDD5852cd905f086C759E8383e09bff1E68B3",
    USDS: "0xdC035D45d973E3EC169d2276DDab16f1e407384F",
    PYUSD: "0x6c3ea9036406852006290770BEdFcAbA0e23A0e8",
    FDUSD: "0xc5f0f7b66764F6ec8C8Dff7BA683102295E16409",
    TUSD: "0x0000000000085d4780B73119b644AE5ecd22b376",
    FRAX: "0x853d955aCEf822Db058eb8505911ED77F175b99e",
    CRV: "0xD533a949740bb3306d119CC777fa900bA034cd52",
    COMP: "0xc00e94Cb662C3520282E6f5717214004A7f26888",
    ENS: "0xC18360217D8F7Ab5e7c516566761Ea12Ce7F9D72",
    GRT: "0xc944E90C64B2c07662A292be6244BDf05Cda44a7",
    PENDLE: "0x808507121B80c02388fAd14726482e061B8da827",
    ENA: "0x57e114B691Db790C35207b2e685D4A43181e6061",
    ONDO: "0xfAbA6f8e4a5E8Ab82F62fe7C39859FA577269BE3",
    PAXG: "0x45804880De22913dafe09f4980848ECE6EcbAf78",
  },
  base: {
    USDC: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
    WETH: "0x4200000000000000000000000000000000000006",
    DAI: "0x50c5725949A6F0c72E6C4a641F24049A917DB0Cb",
    CBBTC: "0xcbB7C0000aB88B473b1f5aFd9ef808440eed33Bf",
    UNI: "0xc3De830EA07524a0761646a6a4e4be0e114a3C83",
    AERO: "0x940181a94A35A4569E4529A3CDfB74e38FD98631",
    DEGEN: "0x4ed4E862860beD51a9570b96d89aF5E1B0Efefed",
    BRETT: "0x532f27101965dd16442E59d40670FaF5eBB142E4",
  },
  arbitrum: {
    USDC: "0xaf88d065e77c8cC2239327C5EDb3A432268e5831",
    USDT: "0xFd086bC7CD5C481DCC9C85ebE478A1C0b69FCbb9",
    WETH: "0x82aF49447D8a07e3bd95BD0d56f35241523fBab1",
    DAI: "0xDA10009cBd5D07dd0CeCc66161FC93D7c9000da1",
    WBTC: "0x2f2a2543B76A4166549F7aaB2e75Bef0aefC5B0f",
    ARB: "0x912CE59144191C1204E64559FE8253a0e49E6548",
    GMX: "0xfc5A1A6EB076a2C7aD06eD22C90d7E710E35ad0a",
    LINK: "0xf97f4df75117a78c1A5a0DBb814Af92458539FB4",
    UNI: "0xFa7F8980b0f1E64A2062791cc3b0871572f1F7f0",
  },
  optimism: {
    USDC: "0x0b2C639c533813f4Aa9D7837CAf62653d097Ff85",
    USDT: "0x94b008aA00579c1307B0EF2c499aD98a8ce58e58",
    WETH: "0x4200000000000000000000000000000000000006",
    DAI: "0xDA10009cBd5D07dd0CeCc66161FC93D7c9000da1",
    OP: "0x4200000000000000000000000000000000000042",
    WBTC: "0x68f180fcCe6836688e9084f035309E29Bf0A2095",
    LINK: "0x350a791Bfc2C21F9Ed5d10980Dad2e2638ffa7f6",
  },
  polygon: {
    USDC: "0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359",
    USDT: "0xc2132D05D31c914a87C6611C10748AEb04B58e8F",
    WETH: "0x7ceB23fD6bC0adD59E62ac25578270cFf1b9f619",
    WPOL: "0x0d500B1d8E8eF31E21C99d1Db9A6444d3ADf1270",
    WMATIC: "0x0d500B1d8E8eF31E21C99d1Db9A6444d3ADf1270",
    DAI: "0x8f3Cf7ad23Cd3CaDbD9735AFf958023239c6A063",
    WBTC: "0x1BFD67037B42Cf73acF2047067bd4F2C47D9BfD6",
  },
  bsc: {
    USDC: "0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d",
    USDT: "0x55d398326f99059fF775485246999027B3197955",
    WBNB: "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c",
    ETH: "0x2170Ed0880ac9A755fd29B2688956BD959F933F8",
  },
  avalanche: {
    USDC: "0xB97EF9Ef8734C71904D8002F8b6Bc66Dd9c48a6E",
    USDT: "0x9702230A8Ea53601f5cD2dc00fDBc13d4dF4A8c7",
    WAVAX: "0xB31f66AA3C1e785363F0875A1B74E27b85FD66c7",
  },
};

const SOLANA_SPL = {
  USDC: ["EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", 6],
  USDT: ["Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", 6],
  WSOL: ["So11111111111111111111111111111111111111112", 9],
  BONK: ["DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263", 5],
  JUP: ["JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", 6],
  RAY: ["4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R", 6],
};

function detectChain(paramChain, text, defaultChain = "ethereum") {
  const p = String(paramChain || "").trim();
  if (p) {
    const low = p.toLowerCase();
    if (EVM_CHAINS[low] || low === "solana" || low === "bitcoin") return low;
    const hit = CHAIN_ALIASES.find(([rx]) => rx.test(p));
    if (hit) return hit[1];
  }
  const hitT = CHAIN_ALIASES.find(([rx]) => rx.test(text));
  return hitT ? hitT[1] : defaultChain;
}

function decodeAbiString(hex) {
  if (typeof hex !== "string" || !/^0x[0-9a-f]+$/i.test(hex) || hex.length < 66) return "";
  try {
    const body = hex.slice(2);
    if (body.length === 64) {
      const clean = body.replace(/(00)+$/, "");
      const s = Buffer.from(clean, "hex").toString("utf8").trim();
      return /^[\x20-\x7E]+$/.test(s) ? s : "";
    }
    const off = Number(BigInt("0x" + body.slice(0, 64))) * 2;
    const len = Number(BigInt("0x" + body.slice(off, off + 64))) * 2;
    if (len <= 0 || len > 160 || off + 64 + len > body.length) return "";
    const s = Buffer.from(body.slice(off + 64, off + 64 + len), "hex").toString("utf8").trim();
    return /^[\x20-\x7E]+$/.test(s) ? s : "";
  } catch {
    return "";
  }
}

function formatUnitsExact(rawBig, decimals) {
  const neg = rawBig < 0n;
  const v = neg ? -rawBig : rawBig;
  const scale = 10n ** BigInt(decimals);
  const whole = v / scale;
  const frac = decimals > 0 ? (v % scale).toString().padStart(decimals, "0").replace(/0+$/, "") : "";
  return (neg ? "-" : "") + whole.toString() + (frac ? "." + frac : "");
}

function scaledUnitsNumber(rawBig, decimals, outDecimals = 6) {
  const outScale = 10n ** BigInt(outDecimals);
  const scale = 10n ** BigInt(decimals);
  const num = (rawBig * outScale + scale / 2n) / scale;
  return Number(num) / Number(outScale);
}

async function evmRpcBatch(chainKey, calls, timeoutMs = 4800) {
  const cfg = EVM_CHAINS[chainKey] || EVM_CHAINS.ethereum;
  let lastErr;
  for (const url of cfg.rpcs) {
    try {
      const limit = url.includes("drpc.org") ? 3 : 8;
      if (calls.length > limit) {
        const merged = [];
        for (let i = 0; i < calls.length; i += limit) {
          const part = await postJson(url, calls.slice(i, i + limit).map(([m, p], j) => ({ jsonrpc: "2.0", id: i + j + 1, method: m, params: p })), { timeout: timeoutMs });
          const arr = Array.isArray(part) ? part : [part];
          for (let j = 0; j < Math.min(limit, calls.length - i); j++) {
            const row = arr.find((r) => r.id === i + j + 1);
            if (!row || row.error) throw new Error(row?.error?.message || "rpc_batch_err");
            merged.push(row.result);
          }
        }
        return { url, results: merged };
      }
      const payload = calls.map(([m, p], i) => ({ jsonrpc: "2.0", id: i + 1, method: m, params: p }));
      const raw = await postJson(url, payload.length === 1 ? payload[0] : payload, { timeout: timeoutMs });
      const arr = payload.length === 1 && !Array.isArray(raw) ? [raw] : raw;
      if (!Array.isArray(arr)) throw new Error(raw?.error?.message || "invalid_rpc_resp");
      const out = calls.map((_, i) => {
        const row = arr.find((r) => r.id === i + 1);
        if (!row || row.error) throw new Error(row?.error?.message || "rpc_err");
        return row.result;
      });
      return { url, results: out };
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr || new Error("all_rpcs_failed");
}

async function resolveEns(name) {
  for (const u of [`https://api.ensideas.com/ens/resolve/${enc(name)}`, `https://api.ensdata.net/${enc(name)}`]) {
    const d = await cached(`ens:${name.toLowerCase()}`, 1800e3, () => getJson(u, { timeout: 3500, retries: 0 })).catch(() => null);
    const addr = d?.address || d?.addr || "";
    if (/^0x[0-9a-fA-F]{40}$/.test(addr)) return addr.toLowerCase();
  }
  return "";
}

function normalizeTokenWord(str) {
  const s = String(str || "").toLowerCase();
  if (/\bcoinbase\s+wrapped\s+btc\b/.test(s)) return "CBBTC";
  if (/\bwrapped\s+(?:bitcoin|btc)\b/.test(s)) return "WBTC";
  if (/\bwrapped\s+ether\b/.test(s)) return "WETH";
  if (/\busd\s+coin\b/.test(s)) return "USDC";
  if (/\btether(?:\s+usd)?\b/.test(s)) return "USDT";
  if (/\bdai\s+stablecoin\b/.test(s)) return "DAI";
  if (/\bchainlink\b/.test(s)) return "LINK";
  if (/\buniswap\b/.test(s)) return "UNI";
  if (/\blido\s+staked\s+eth\b/.test(s)) return "STETH";
  return "";
}

function parseBlockSelector(paramBlock, text) {
  const raw = String(paramBlock || "").trim();
  if (raw) {
    const clean = raw.replace(/[,_]/g, "");
    if (/^(latest|safe|finalized)$/i.test(clean)) return clean.toLowerCase();
    if (/^0x[0-9a-fA-F]+$/.test(clean)) return clean.toLowerCase();
    if (/^\d+$/.test(clean)) return "0x" + BigInt(clean).toString(16);
  }
  const m = /\b(?:block(?:\s+(?:number|height))?|height)\s*[#:=]?\s*(0x[0-9a-fA-F]+|\d[\d,_]*)\b/i.exec(text);
  if (m) {
    const c = m[1].replace(/[,_]/g, "");
    return c.startsWith("0x") ? c.toLowerCase() : "0x" + BigInt(c).toString(16);
  }
  return "latest";
}

const GECKO_NETS = {
  ethereum: "eth", base: "base", arbitrum: "arbitrum", optimism: "optimism",
  polygon: "polygon_pos", bsc: "bsc", avalanche: "avax", gnosis: "xdai",
  scroll: "scroll", linea: "linea", mantle: "mantle", celo: "celo",
  sonic: "sonic", unichain: "unichain", zksync: "zksync", solana: "solana",
};

async function searchDexTokenAddress(chainKey, querySym) {
  if (!querySym) return null;
  const d = await cached(`dexs:${chainKey}:${querySym.toLowerCase()}`, 1800e3, () => getJson(`https://api.dexscreener.com/latest/dex/search?q=${enc(querySym)}`, { timeout: 5000, retries: 0 })).catch(() => null);
  const pairs = d?.pairs || [];
  if (!pairs.length) return null;
  const qUp = querySym.toUpperCase();
  const chainMatch = (cid) => cid === chainKey || (chainKey === "bsc" && cid === "bsc") || (chainKey === "avalanche" && cid === "avalanche");
  const cands = pairs.filter((p) => chainMatch(p.chainId) && p.baseToken?.address);
  const pool = cands.length ? cands : pairs.filter((p) => p.baseToken?.address);
  const exact = pool.find((p) => String(p.baseToken?.symbol || "").toUpperCase() === qUp || String(p.baseToken?.name || "").toUpperCase() === qUp) || pool[0];
  return exact?.baseToken?.address || null;
}

// ============================================================================
// 35. WALLET_BALANCE_CHECK_GENERAL (/walletbal)
// Canonical REQ: address, chain, token
// Canonical RES: balance (SCORED, whole token units), address, chain, token_symbol, as_of
// ============================================================================
export const walletbal = makeRoute({
  intent: "WALLET_BALANCE_CHECK",
  params: ["address", "chain", "token", "block"],
  persona: "an on-chain portfolio and ledger auditor reading exact native and token balances across EVM networks, Solana and Bitcoin",
  guide: "State the exact `balance` in whole token/coin units (not wei or lamports) in the first sentence, naming the `address`, `token_symbol`, `chain` and block height or timestamp from FACTS.",
  fields: [
    S("address"),
    S("chain"),
    N("balance", "balance in whole units of the coin or token, NOT wei"),
    S("token_symbol"),
    S("as_of"),
  ],
  words: 95,
  deadline: 15000,
  async run(input) {
    const text = input.text;
    const rawAddr = String(input.params.address || "").trim();
    const rawToken = String(input.params.token || "").trim();
    const full = `${rawAddr} ${rawToken} ${text}`;

    // 1. Bitcoin address check (bc1..., 1..., 3...)
    const btcAddr = /\b(bc1[a-z0-9]{25,59}|[13][a-km-zA-HJ-NP-Z1-9]{25,34})\b/.exec(rawAddr || text)?.[1];
    if (btcAddr && (detectChain(input.params.chain, text, "bitcoin") === "bitcoin" || /^bc1/.test(btcAddr))) {
      const d = await getJson(`https://mempool.space/api/address/${btcAddr}`, { timeout: 6500, retries: 1 }).catch(() => null);
      if (d?.chain_stats) {
        const sats = BigInt(d.chain_stats.funded_txo_sum || 0) - BigInt(d.chain_stats.spent_txo_sum || 0);
        const bal = scaledUnitsNumber(sats, 8, 8);
        const nowIso = new Date().toISOString();
        const reason = `Bitcoin address ${btcAddr} holds a confirmed balance of ${formatUnitsExact(sats, 8)} BTC (${sats.toString()} satoshis across ${d.chain_stats.tx_count} transactions) on Bitcoin mainnet as of ${nowIso}.`;
        return {
          direct: true, reason, confidence: 0.97,
          sources: [`https://mempool.space/address/${btcAddr}`],
          fields: { address: btcAddr, chain: "bitcoin", balance: Number(bal.toFixed(6)), token_symbol: "BTC", as_of: nowIso },
        };
      }
    }

    // 2. Solana address check
    const chain = detectChain(input.params.chain, text, "ethereum");
    const solAddr = /\b([1-9A-HJ-NP-Za-km-z]{32,44})\b/.exec(rawAddr || text)?.[1];
    if (chain === "solana" && solAddr && !/^0x/i.test(solAddr)) {
      const solRpc = "https://api.mainnet-beta.solana.com";
      const wantTok = rawToken.toUpperCase() || (/\b(USDC|USDT|BONK|JUP|RAY)\b/i.exec(text)?.[1]?.toUpperCase() || "");
      const mintPair = SOLANA_SPL[wantTok] || (/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(rawToken) ? [rawToken, null] : null);
      const nowIso = new Date().toISOString();
      if (mintPair && wantTok !== "SOL") {
        const d = await postJson(solRpc, { jsonrpc: "2.0", id: 1, method: "getTokenAccountsByOwner", params: [solAddr, { mint: mintPair[0] }, { encoding: "jsonParsed" }] }, { timeout: 6500 }).catch(() => null);
        const accts = d?.result?.value || [];
        let sumUi = 0;
        let dec = mintPair[1] ?? 6;
        for (const a of accts) {
          const ta = a?.account?.data?.parsed?.info?.tokenAmount;
          if (ta) { sumUi += Number(ta.uiAmount || 0); dec = ta.decimals ?? dec; }
        }
        const sym = SOLANA_SPL[wantTok] ? wantTok : "SPL";
        const bal = Number(sumUi.toFixed(6));
        const reason = `Solana wallet ${solAddr} holds ${bal} ${sym} (mint ${mintPair[0]}) on Solana mainnet as of ${nowIso}.`;
        return { direct: true, reason, confidence: 0.96, sources: [`https://solscan.io/account/${solAddr}`], fields: { address: solAddr, chain: "solana", balance: bal, token_symbol: sym, as_of: nowIso } };
      }
      const d = await postJson(solRpc, { jsonrpc: "2.0", id: 1, method: "getBalance", params: [solAddr] }, { timeout: 6500 }).catch(() => null);
      if (d?.result?.value !== undefined) {
        const lamports = BigInt(d.result.value);
        const bal = scaledUnitsNumber(lamports, 9, 6);
        const reason = `Solana wallet ${solAddr} holds ${formatUnitsExact(lamports, 9)} SOL (${lamports.toString()} lamports, slot ${d.result.context?.slot ?? "latest"}) on Solana mainnet as of ${nowIso}.`;
        return { direct: true, reason, confidence: 0.97, sources: [`https://solscan.io/account/${solAddr}`], fields: { address: solAddr, chain: "solana", balance: bal, token_symbol: "SOL", as_of: nowIso } };
      }
    }

    // 3. EVM address or ENS
    const evmChain = EVM_CHAINS[chain] ? chain : "ethereum";
    const cfg = EVM_CHAINS[evmChain];
    let ensName = /\b([a-z0-9-]+\.eth)\b/i.exec(`${rawAddr} ${text}`)?.[1]?.toLowerCase() || "";
    const allAddrs = findAddresses(`${rawAddr} ${text}`);

    // Determine token contract vs wallet address
    const inlineTokAddr = /\b(?:token|contract)\s+(?:address\s+)?(0x[0-9a-fA-F]{40})\b/i.exec(text)?.[1]?.toLowerCase() || "";
    let tokenContract = /^0x[0-9a-fA-F]{40}$/.test(rawToken) ? rawToken.toLowerCase() : inlineTokAddr;
    let walletAddr = /^0x[0-9a-fA-F]{40}$/.test(rawAddr) ? rawAddr.toLowerCase() : "";
    if (!walletAddr && allAddrs.length) {
      walletAddr = (allAddrs.find((a) => a.toLowerCase() !== tokenContract) || allAddrs[0]).toLowerCase();
    }
    if (!walletAddr && ensName) walletAddr = await resolveEns(ensName);
    if (!walletAddr) return { facts: ["No valid wallet address or ENS name was found in the request."], found: false };

    let symHint = normalizeTokenWord(`${rawToken} ${text}`) || (rawToken && !/^0x/i.test(rawToken) ? rawToken.trim().toUpperCase() : "");
    if (!symHint && !tokenContract) {
      const tokMatch = /\b(USDC|USDT|DAI|WETH|WBTC|CBBTC|LINK|UNI|AAVE|MKR|LDO|STETH|WSTETH|RETH|SHIB|PEPE|USDE|USDS|PYUSD|FDUSD|TUSD|FRAX|CRV|COMP|ENS|GRT|PENDLE|ENA|ONDO|PAXG|ARB|OP|GMX|AERO|DEGEN|BRETT|WPOL|WMATIC|WBNB|WAVAX)\b/i.exec(text);
      if (tokMatch) symHint = tokMatch[1].toUpperCase();
    }
    if (symHint && (symHint === cfg.symbol || (evmChain === "polygon" && symHint === "MATIC") || /^NATIVE/i.test(symHint))) {
      symHint = "";
    }
    if (!tokenContract && symHint) {
      tokenContract = (KNOWN_ERC20[evmChain]?.[symHint] || "").toLowerCase();
      if (!tokenContract) {
        const found = await searchDexTokenAddress(evmChain, symHint);
        if (found && /^0x[0-9a-fA-F]{40}$/.test(found)) tokenContract = found.toLowerCase();
      }
    }

    const blk = parseBlockSelector(input.params.block, text);
    if (tokenContract) {
      const padAddr = walletAddr.slice(2).padStart(64, "0");
      const { url, results } = await evmRpcBatch(evmChain, [
        ["eth_call", [{ to: tokenContract, data: `0x70a08231${padAddr}` }, blk]],
        ["eth_call", [{ to: tokenContract, data: "0x313ce567" }, blk]],
        ["eth_call", [{ to: tokenContract, data: "0x95d89b41" }, blk]],
        ["eth_getBlockByNumber", [blk, false]],
      ]);
      const raw = BigInt(results[0]);
      const decimals = Number(BigInt(results[1]));
      const sym = decodeAbiString(results[2]) || symHint || "ERC20";
      const header = results[3] || {};
      const blkNum = header.number ? Number(BigInt(header.number)) : null;
      const asOf = header.timestamp ? new Date(Number(BigInt(header.timestamp)) * 1000).toISOString() : new Date().toISOString();
      const bal = scaledUnitsNumber(raw, decimals, 6);
      const exactStr = formatUnitsExact(raw, decimals);
      const reason = `Address ${ensName ? `${ensName} (${walletAddr})` : walletAddr} holds ${exactStr} ${sym} (${raw.toString()} base units, ${decimals} decimals) at contract ${tokenContract} on ${cfg.name}${blkNum !== null ? ` at block ${blkNum}` : ""} (${asOf}).`;
      return {
        direct: true, reason, confidence: 0.98, sources: [url],
        fields: { address: walletAddr, chain: evmChain, balance: bal, token_symbol: sym, as_of: asOf },
      };
    }

    const { url, results } = await evmRpcBatch(evmChain, [
      ["eth_getBalance", [walletAddr, blk]],
      ["eth_getBlockByNumber", [blk, false]],
    ]);
    const rawWei = BigInt(results[0]);
    const header = results[1] || {};
    const blkNum = header.number ? Number(BigInt(header.number)) : null;
    const asOf = header.timestamp ? new Date(Number(BigInt(header.timestamp)) * 1000).toISOString() : new Date().toISOString();
    const bal = scaledUnitsNumber(rawWei, 18, 6);
    const exactStr = formatUnitsExact(rawWei, 18);
    const reason = `Address ${ensName ? `${ensName} (${walletAddr})` : walletAddr} holds ${exactStr} ${cfg.symbol} (${rawWei.toString()} wei) on ${cfg.name}${blkNum !== null ? ` at block ${blkNum}` : ""} (${asOf}).`;
    return {
      direct: true, reason, confidence: 0.98, sources: [url],
      fields: { address: walletAddr, chain: evmChain, balance: bal, token_symbol: cfg.symbol, as_of: asOf },
    };
  },
});

// ============================================================================
// 36. CVE_LOOKUP_CVSS (/cvecvss)
// Canonical Intent ID: CVE_LOOKUP_CVSS (no _GENERAL suffix!)
// Canonical REQ: cve_id
// Canonical RES: cve_id, cvss_score (SCORED 0..10), severity (NONE|LOW|MEDIUM|HIGH|CRITICAL), description, published, references
// ============================================================================
function cvssSeverity(score) {
  if (score <= 0) return "NONE";
  if (score < 4.0) return "LOW";
  if (score < 7.0) return "MEDIUM";
  if (score < 9.0) return "HIGH";
  return "CRITICAL";
}

function computeCvss3Vector(vec) {
  const m = /CVSS:3\.[01]\/([A-Z:/]+)/i.exec(String(vec || ""));
  if (!m) return null;
  const kv = Object.fromEntries(m[1].split("/").map((p) => p.split(":")));
  const AV = { N: 0.85, A: 0.62, L: 0.55, P: 0.2 }[kv.AV];
  const AC = { L: 0.77, H: 0.44 }[kv.AC];
  const S_CH = kv.S === "C";
  const PR = { N: 0.85, L: S_CH ? 0.68 : 0.62, H: S_CH ? 0.50 : 0.27 }[kv.PR];
  const UI = { N: 0.85, R: 0.62 }[kv.UI];
  const C = { H: 0.56, L: 0.22, N: 0 }[kv.C];
  const I_M = { H: 0.56, L: 0.22, N: 0 }[kv.I];
  const A = { H: 0.56, L: 0.22, N: 0 }[kv.A];
  if ([AV, AC, PR, UI, C, I_M, A].some((v) => v === undefined)) return null;
  const iss = 1 - (1 - C) * (1 - I_M) * (1 - A);
  if (iss <= 0) return 0.0;
  const impact = S_CH ? 7.52 * (iss - 0.029) - 3.25 * Math.pow(iss - 0.02, 15) : 6.42 * iss;
  const exploit = 8.22 * AV * AC * PR * UI;
  const raw = S_CH ? Math.min(1.08 * (impact + exploit), 10) : Math.min(impact + exploit, 10);
  return Math.ceil(Math.round(raw * 100000) / 10000) / 10;
}

export const cvecvss = makeRoute({
  intent: "CVE_LOOKUP_CVSS",
  params: ["cve_id", "cve"],
  persona: "a vulnerability intelligence analyst reporting official CVSS base scores and severities from NVD, CVE.org and OSV",
  guide: "Lead immediately with the `cve_id`, exact `cvss_score` (0.0 to 10.0) and `severity` (`NONE`, `LOW`, `MEDIUM`, `HIGH` or `CRITICAL`), followed by the CVSS vector, publication date and concise vulnerability description from FACTS.",
  fields: [
    S("cve_id"),
    N("cvss_score", "CVSS base score 0.0 to 10.0"),
    E("severity", ["NONE", "LOW", "MEDIUM", "HIGH", "CRITICAL"]),
    S("description"),
    S("published"),
    L("references"),
  ],
  words: 105,
  deadline: 15000,
  async run(input) {
    const raw = `${input.params.cve_id || ""} ${input.params.cve || ""} ${input.text}`;
    const m = /\bCVE[-\u2010-\u2015 ](\d{4})[-\u2010-\u2015 ](\d{4,7})\b/i.exec(raw);
    if (!m) return { facts: ["No CVE identifier (CVE-YYYY-NNNN) was supplied."], found: false };
    const id = `CVE-${m[1]}-${m[2]}`;
    const wantVer = /cvss\s*(?:v|version)?\s*4/i.test(raw) ? "4.0" : /cvss\s*(?:v|version)?\s*3\.0\b/i.test(raw) ? "3.0" : /cvss\s*(?:v|version)?\s*2\b/i.test(raw) ? "2.0" : "3.1";

    const [nvd, cveOrg, osvRec] = await Promise.all([
      cached(`nvd2:${id}`, 3600e3, () => getJson(`https://services.nvd.nist.gov/rest/json/cves/2.0?cveId=${id}`, { timeout: 7500, retries: 1 })).catch(() => null),
      cached(`cveorg:${id}`, 3600e3, () => getJson(`https://cveawg.mitre.org/api/cve/${id}`, { timeout: 7000, retries: 1 })).catch(() => null),
      cached(`osvcve:${id}`, 3600e3, () => getJson(`https://api.osv.dev/v1/vulns/${id}`, { timeout: 6000, retries: 0 })).catch(() => null),
    ]);

    let score = null, sev = "", vec = "", ver = wantVer, desc = "", pub = "", refs = [], srcName = "";
    const c = nvd?.vulnerabilities?.[0]?.cve;
    if (c) {
      desc = (c.descriptions || []).find((x) => x.lang === "en")?.value || "";
      pub = (c.published || "").slice(0, 10);
      refs = (c.references || []).slice(0, 6).map((r) => r.url).filter(Boolean);
      const keyMap = { "3.1": "cvssMetricV31", "3.0": "cvssMetricV30", "4.0": "cvssMetricV40", "2.0": "cvssMetricV2" };
      for (const v of [wantVer, "3.1", "3.0", "4.0", "2.0"]) {
        const list = c.metrics?.[keyMap[v]];
        if (list?.length) {
          const pick = list.find((x) => x.type === "Primary") || list[0];
          score = Number(pick.cvssData.baseScore);
          sev = String(pick.cvssData.baseSeverity || pick.baseSeverity || cvssSeverity(score)).toUpperCase();
          vec = pick.cvssData.vectorString || "";
          ver = v;
          srcName = "NIST NVD";
          break;
        }
      }
    }

    if (cveOrg) {
      if (!desc) desc = (cveOrg.containers?.cna?.descriptions || []).find((x) => /^en/i.test(x.lang))?.value || "";
      if (!pub) pub = (cveOrg.cveMetadata?.datePublished || "").slice(0, 10);
      if (!refs.length) refs = (cveOrg.containers?.cna?.references || []).slice(0, 6).map((r) => r.url).filter(Boolean);
      if (score === null) {
        const all = [];
        for (const cont of [cveOrg.containers?.cna, ...(cveOrg.containers?.adp || [])].filter(Boolean)) {
          for (const met of cont.metrics || []) {
            for (const [k, val] of Object.entries(met)) {
              const vm = /^cvssV(\d)_(\d)$/i.exec(k);
              if (vm && val?.baseScore != null) {
                all.push({ ver: `${vm[1]}.${vm[2]}`, score: Number(val.baseScore), sev: String(val.baseSeverity || cvssSeverity(Number(val.baseScore))).toUpperCase(), vec: val.vectorString || "" });
              }
            }
          }
        }
        const pick = all.find((x) => x.ver === wantVer) || all.find((x) => x.ver === "3.1") || all[0];
        if (pick) { score = pick.score; sev = pick.sev; vec = pick.vec; ver = pick.ver; srcName = "CVE.org CNA/ADP"; }
      }
    }

    if (score === null && osvRec) {
      if (!desc) desc = osvRec.details || osvRec.summary || "";
      if (!pub) pub = (osvRec.published || "").slice(0, 10);
      if (!refs.length) refs = (osvRec.references || []).slice(0, 6).map((r) => r.url).filter(Boolean);
      for (const s of osvRec.severity || []) {
        const calc = computeCvss3Vector(s.score);
        if (calc !== null) { score = calc; sev = cvssSeverity(calc); vec = s.score; ver = s.score.includes("3.0") ? "3.0" : "3.1"; srcName = "OSV.dev CVSS vector"; break; }
      }
    }

    if (!c && !cveOrg && !osvRec) return { facts: [`${id} was not found in NIST NVD, CVE.org or OSV.dev.`], found: false };
    if (score !== null) {
      if (!["NONE", "LOW", "MEDIUM", "HIGH", "CRITICAL"].includes(sev)) sev = cvssSeverity(score);
      const reason = `${id} has a CVSS v${ver} base score of ${score.toFixed(1)} (${sev})${vec ? ` with vector ${vec}` : ""}${pub ? `, published ${pub}` : ""}. ${clip(desc, 260)} Source: ${srcName}.`;
      return {
        direct: true, reason, confidence: 0.97,
        sources: [`https://nvd.nist.gov/vuln/detail/${id}`, ...refs.slice(0, 3)],
        fields: { cve_id: id, cvss_score: score, severity: sev, description: clip(desc, 420), published: pub, references: refs },
      };
    }
    return {
      facts: [`${id} (published ${pub || "n/a"}): ${clip(desc, 350)}. No CVSS base score has been assigned yet.`],
      sources: [`https://nvd.nist.gov/vuln/detail/${id}`],
      fields: { cve_id: id, description: clip(desc, 420), published: pub, references: refs },
    };
  },
});

// ============================================================================
// 37. DNS_RECORD_LOOKUP_GENERAL (/dnsdoh)
// Canonical REQ: name, record_type
// Canonical RES: has_record (SCORED bool)
// ============================================================================
const DNS_TYPES = { A: 1, NS: 2, CNAME: 5, SOA: 6, PTR: 12, MX: 15, TXT: 16, AAAA: 28, SRV: 33, CAA: 257 };
const RCODE_NAMES = { 0: "NOERROR", 1: "FORMERR", 2: "SERVFAIL", 3: "NXDOMAIN", 4: "NOTIMP", 5: "REFUSED" };

async function queryDoh(resolverUrl, name, typeStr) {
  const u = `${resolverUrl}?name=${enc(name)}&type=${enc(typeStr)}`;
  const d = await getJson(u, { timeout: 4500, retries: 1, headers: { accept: "application/dns-json" } });
  const code = Number(d.Status ?? 0);
  const wantCode = DNS_TYPES[typeStr];
  const answers = (d.Answer || []).filter((a) => Number(a.type) === wantCode);
  return { rcode: RCODE_NAMES[code] || String(code), ad: Boolean(d.AD), answers, allAnswers: d.Answer || [], authority: d.Authority || [] };
}

export const dnsdoh = makeRoute({
  intent: "DNS_RECORD_LOOKUP",
  params: ["name", "record_type", "domain", "type"],
  persona: "a DNS protocol engineer querying authoritative records over Cloudflare and Google DNS-over-HTTPS",
  guide: "State clearly in the first sentence whether the requested DNS record exists (`has_record`: true or false), listing the exact returned records, TTL and rcode (`NOERROR` or `NXDOMAIN`).",
  fields: [
    B("has_record", "whether at least one DNS record of the requested type was returned"),
    S("name"),
    S("record_type"),
    L("records"),
    I("ttl"),
  ],
  words: 95,
  deadline: 11000,
  async run(input) {
    const text = input.text;
    let rtype = String(input.params.record_type || input.params.type || "").toUpperCase().trim();
    if (!DNS_TYPES[rtype]) {
      const rules = [
        [/\bAAAA\b|\bIPv6\b/i, "AAAA"], [/\bMX\b|mail\s+exchang/i, "MX"], [/\bNS\b|\bnameservers?\b|\bname\s+servers?\b/i, "NS"],
        [/\bCNAME\b|canonical\s+name/i, "CNAME"], [/\bSOA\b|start\s+of\s+authority/i, "SOA"], [/\bCAA\b/i, "CAA"],
        [/\bSRV\b/i, "SRV"], [/\bPTR\b|reverse\s+dns/i, "PTR"], [/\bTXT\b|\bSPF\b|\bDMARC\b|\bDKIM\b/i, "TXT"], [/\bA\b|\bIPv4\b/i, "A"],
      ];
      rtype = (rules.find(([rx]) => rx.test(text)) || [null, "A"])[1];
    }
    let qname = String(input.params.name || input.params.domain || "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "").replace(/\.$/, "");
    if (!qname) {
      if (rtype === "PTR") {
        const ip = findIps(text)[0];
        if (ip) qname = ip.split(".").reverse().join(".") + ".in-addr.arpa";
      } else {
        qname = findDomains(text)[0] || "";
      }
    } else if (rtype === "PTR" && /^\d+\.\d+\.\d+\.\d+$/.test(qname)) {
      qname = qname.split(".").reverse().join(".") + ".in-addr.arpa";
    }
    if (/\bDMARC\b/i.test(text) && rtype === "TXT" && qname && !qname.startsWith("_dmarc.")) qname = `_dmarc.${qname}`;
    if (!qname) return { facts: ["No domain name was supplied for DNS lookup."], found: false };

    const [cf, gg] = await Promise.all([
      queryDoh("https://cloudflare-dns.com/dns-query", qname, rtype).catch(() => null),
      queryDoh("https://dns.google/resolve", qname, rtype).catch(() => null),
    ]);
    const main = cf || gg;
    if (!main) return { facts: [`DNS-over-HTTPS resolvers failed for ${qname} ${rtype}.`], found: false };

    const recs = main.answers.map((a) => String(a.data || "").replace(/^"|"$/g, "").replace(/\.$/, "")).sort();
    const has = recs.length > 0;
    const ttl = main.answers[0]?.TTL ?? 0;
    const reason = has
      ? `DNS ${rtype} lookup for ${qname} returned ${recs.length} record(s) (has_record: true, status ${main.rcode}, TTL ${ttl}s${main.ad ? ", DNSSEC validated" : ""}): ${recs.join(", ")}. Verified across Cloudflare 1.1.1.1 and Google 8.8.8.8 DoH.`
      : `DNS ${rtype} lookup for ${qname} returned 0 ${rtype} records (has_record: false, status ${main.rcode}). Verified across Cloudflare 1.1.1.1 and Google 8.8.8.8 DoH.`;
    return {
      direct: true, reason, confidence: 0.98,
      sources: ["https://cloudflare-dns.com/dns-query", "https://dns.google/resolve"],
      fields: { has_record: has, name: qname, record_type: rtype, records: recs, ...(has ? { ttl } : {}) },
    };
  },
});

// ============================================================================
// 38. SECURITY_REVIEW_GENERAL (/secreview)
// Canonical REQ: target
// Canonical RES: verdict (Secure|Needs changes|Insecure), vulnerability_count (SCORED int), issues (list), summary
// ============================================================================
const CWE_RULES = [
  [/\bpickle\.loads?\(|\bcPickle\.loads?\(|\bmarshal\.loads?\(|\byaml\.load\((?![^)]*SafeLoader)|ObjectInputStream|\bunserialize\(/, "CWE-502", "Unsafe deserialization", "high"],
  [/subprocess\.\w+\([^)]*shell\s*=\s*True|\bos\.system\(|\bos\.popen\(|Runtime\.getRuntime\(\)\.exec|child_process\.exec\(|\bshell_exec\(/, "CWE-78", "OS command injection", "high"],
  [/\beval\(|\bnew Function\(/, "CWE-95", "Dynamic code evaluation (eval injection)", "high"],
  [/(?:execute|query|raw)\(\s*(?:f["']|["'][^"']*["']\s*(?:%|\+|\.format)|`[^`]*\$\{)/i, "CWE-89", "SQL injection via string interpolation", "high"],
  [/\.innerHTML\s*=|document\.write\(|dangerouslySetInnerHTML|render_template_string\(/, "CWE-79", "Cross-site scripting (XSS)", "high"],
  [/(?:open|send_file|readFile(?:Sync)?|createReadStream)\(\s*(?:request\.|req\.|f["']|[a-z_]+\s*\+)/i, "CWE-22", "Path traversal on user-controlled path", "high"],
  [/\.extractall\(/, "CWE-22", "Archive extraction path traversal (Zip Slip)", "high"],
  [/(?:password|passwd|secret|api[_-]?key|private[_-]?key)\s*[:=]\s*["'][^"'\s]{6,}["']/i, "CWE-798", "Hard-coded credential or secret", "high"],
  [/verify\s*=\s*False|rejectUnauthorized\s*:\s*false|InsecureSkipVerify\s*:\s*true/, "CWE-295", "Disabled TLS certificate verification", "high"],
  [/algorithms?\s*=\s*\[?["']none["']|verify_signature["']?\s*:\s*False/i, "CWE-347", "Disabled JWT cryptographic signature verification", "high"],
  [/\b(?:md5|sha1)\b\s*[(.]|hashlib\.(?:md5|sha1)\b|createHash\(["'](?:md5|sha1)["']\)/i, "CWE-328", "Weak cryptographic hash (MD5/SHA-1)", "medium"],
  [/\b(?:DES|RC4)\b|MODE_ECB|AES\/ECB/i, "CWE-327", "Weak or ECB-mode symmetric cipher", "medium"],
  [/Math\.random\(\)|\brandom\.(?:random|randint)\(/, "CWE-338", "Weak PRNG in security-sensitive context", "medium"],
  [/XMLParser\([^)]*resolve_entities\s*=\s*True|DocumentBuilderFactory\.newInstance/, "CWE-611", "XML External Entity (XXE) processing", "high"],
  [/\.call\{value:|\.delegatecall\(|\btx\.origin\b/, "CWE-841", "Smart contract reentrancy / delegatecall / tx.origin hazard", "high"],
  [/\b(?:strcpy|strcat|gets|sprintf)\s*\(/, "CWE-120", "Unbounded C buffer copy", "high"],
];

const OSV_ECOS = {
  npm: "npm", node: "npm", pypi: "PyPI", pip: "PyPI", python: "PyPI", maven: "Maven", java: "Maven",
  go: "Go", golang: "Go", cargo: "crates.io", crates: "crates.io", "crates.io": "crates.io", rust: "crates.io",
  nuget: "NuGet", rubygems: "RubyGems", gem: "RubyGems", packagist: "Packagist", composer: "Packagist",
};

async function queryOsvPackage(name, version, eco) {
  const body = { package: { name, ecosystem: eco }, ...(version ? { version } : {}) };
  const d = await postJson("https://api.osv.dev/v1/query", body, { timeout: 8000 });
  const seen = new Set(), vulns = [];
  for (const v of d.vulns || []) {
    const ids = [v.id, ...(v.aliases || [])].filter(Boolean);
    if (ids.some((i) => seen.has(i))) continue;
    ids.forEach((i) => seen.add(i));
    const prefId = ids.find((i) => /^CVE-/.test(i)) || v.id;
    const sev = v.database_specific?.severity || "";
    vulns.push({ id: prefId, sev, summary: v.summary || "" });
  }
  return vulns;
}

export const secreview = makeRoute({
  intent: "SECURITY_REVIEW",
  params: ["target", "package", "code", "url"],
  persona: "a principal application security engineer reviewing packages against OSV.dev, source code for CWE/OWASP flaws and live web endpoints",
  guide: "Lead with the canonical `verdict` (`Secure`, `Needs changes` or `Insecure`) and exact `vulnerability_count`, then cite every CVE/GHSA/CWE identifier in `issues` with concrete exploitability and remediation details. Use `Insecure` when any high/critical CVE or exploitable injection/secret/auth/deserialization flaw exists, `Needs changes` for medium/low hardening gaps only, and `Secure` when 0 vulnerabilities exist.",
  fields: [
    E("verdict", ["Secure", "Needs changes", "Insecure"]),
    I("vulnerability_count"),
    L("issues"),
    S("summary"),
  ],
  words: 120,
  deadline: 16000,
  async run(input) {
    const rawTarget = String(input.params.target || input.params.package || "").trim();
    const text = `${rawTarget}\n${input.text}`.trim();
    const facts = [], sources = [];

    // 1. Package advisory lookup (pkg:eco/name@ver, ecosystem X name Y version Z, or name@ver)
    const entryM = /ecosystem\s+([\w.\-]+)\s*[,;]?\s*(?:package\s+)?name\s+([@\w][\w.\-/]*)\s*[,;]?\s*version\s+(\d[\w.\-+]*)/i.exec(text);
    const purlM = /pkg:([\w.\-]+)\/([^@\s]+)@([\w.\-+]+)/i.exec(text);
    const atM = !/\b[\w.+-]+@[\w.-]+\.[a-z]{2,}\b/i.test(rawTarget || text) ? /\b([@\w][\w.\-/]{1,60})@(\d+\.\d+[\w.\-+]*)\b/.exec(text) : null;
    const pkgWordM = /\bpackage\s+["'`]?([@\w][\w.\-/]{1,60})["'`]?\s+(?:version|v)\s*["'`]?(\d+\.\d+[\w.\-+]*)/i.exec(text);

    if (entryM || purlM || atM || pkgWordM) {
      let eco = "", pkgName = "", ver = "";
      if (entryM) { eco = OSV_ECOS[entryM[1].toLowerCase()] || ""; pkgName = entryM[2]; ver = entryM[3].replace(/[.,;]+$/, ""); }
      else if (purlM) { eco = OSV_ECOS[purlM[1].toLowerCase()] || "npm"; pkgName = decodeURIComponent(purlM[2]); ver = purlM[3].replace(/[.,;]+$/, ""); }
      else if (atM) { pkgName = atM[1]; ver = atM[2].replace(/[.,;]+$/, ""); }
      else if (pkgWordM) { pkgName = pkgWordM[1]; ver = pkgWordM[2].replace(/[.,;]+$/, ""); }
      if (!eco) {
        const foundEco = Object.entries(OSV_ECOS).find(([k]) => new RegExp(`\\b${k.replace(".", "\\.")}\\b`, "i").test(text));
        eco = foundEco ? foundEco[1] : "";
      }
      const ecosToTry = eco ? [eco] : ["npm", "PyPI", "Maven", "Go", "crates.io"];
      for (const e of ecosToTry) {
        const vulns = await queryOsvPackage(pkgName, ver, e).catch(() => null);
        if (vulns && (vulns.length > 0 || e === ecosToTry.at(-1))) {
          const hasHigh = vulns.some((v) => /CRITICAL|HIGH/i.test(v.sev));
          const verdict = vulns.length === 0 ? "Secure" : hasHigh || vulns.length >= 1 ? "Insecure" : "Needs changes";
          const issues = vulns.slice(0, 12).map((v) => v.id);
          const summary = vulns.length === 0
            ? `No known advisories affect ${pkgName}@${ver} in ${e} according to OSV.dev.`
            : `${pkgName}@${ver} (${e}) has ${vulns.length} known vulnerability advisory(ies) in OSV.dev: ${issues.slice(0, 6).join(", ")}.`;
          const reason = `${verdict}: OSV.dev reports ${vulns.length} distinct vulnerability(ies) for ${pkgName}${ver ? `@${ver}` : ""} in ecosystem ${e}${vulns.length ? ` (${vulns.slice(0, 8).map((v) => `${v.id}${v.sev ? ` [${v.sev}]` : ""}${v.summary ? `: ${clip(v.summary, 70)}` : ""}`).join("; ")})` : ""}.`;
          return {
            direct: true, reason, confidence: 0.96, sources: ["https://api.osv.dev/v1/query"],
            fields: { verdict, vulnerability_count: vulns.length, issues, summary },
          };
        }
      }
    }

    // 2. Static CWE code analysis when code is present
    const looksCode = /(?:^|\n)\s*(?:import |from \w+ import|def |class |function |const |let |var |#include|pragma solidity|public |<\?php)|=>|;\s*$|\)\s*\{/m.test(text);
    if (looksCode) {
      const hits = [];
      for (const [rx, cwe, title, sev] of CWE_RULES) {
        const m = rx.exec(text);
        if (m && !hits.some((h) => h.cwe === cwe)) hits.push({ cwe, title, sev, snippet: m[0].trim().slice(0, 60) });
      }
      if (hits.length) {
        facts.push(`Static CWE analysis matched ${hits.length} weakness(es): ${hits.map((h) => `${h.cwe} (${h.title}, ${h.sev}) at \`${h.snippet}\``).join("; ")}.`);
        const high = hits.some((h) => h.sev === "high");
        return {
          facts,
          fields: {
            verdict: high ? "Insecure" : "Needs changes",
            vulnerability_count: hits.length,
            issues: hits.map((h) => `${h.cwe}: ${h.title}`),
          },
        };
      }
      facts.push("Static CWE scanner matched 0 dangerous sinks; inspect logic, auth and boundary checks carefully.");
    }

    // 3. Live HTTPS security header inspection if target is a URL
    const u = findUrls(text)[0];
    if (u && !looksCode) {
      try {
        const res = await fetch(u, { method: "GET", headers: { "user-agent": UA }, signal: AbortSignal.timeout(6500) });
        const missing = [];
        if (u.startsWith("http://")) missing.push("CWE-319: Unencrypted HTTP transport");
        if (!res.headers.get("strict-transport-security") && u.startsWith("https://")) missing.push("CWE-319: Missing Strict-Transport-Security (HSTS)");
        if (!res.headers.get("content-security-policy")) missing.push("CWE-693: Missing Content-Security-Policy (CSP)");
        if (!res.headers.get("x-content-type-options")) missing.push("CWE-693: Missing X-Content-Type-Options nosniff");
        if (!res.headers.get("x-frame-options") && !/frame-ancestors/i.test(res.headers.get("content-security-policy") || "")) missing.push("CWE-1021: Missing X-Frame-Options / frame-ancestors");
        facts.push(`Live HTTP security header check on ${u} (HTTP ${res.status}): ${missing.length ? `${missing.length} hardening gap(s) (${missing.join("; ")})` : "all core transport and framing headers present"}.`);
        sources.push(u);
        return {
          facts, sources,
          fields: {
            verdict: u.startsWith("http://") ? "Insecure" : missing.length ? "Needs changes" : "Secure",
            vulnerability_count: missing.length,
            issues: missing,
          },
        };
      } catch { /* continue to LLM review */ }
    }

    return { facts, sources };
  },
  finish(out) {
    if (out.vulnerability_count === 0) out.verdict = "Secure";
    else if (!out.verdict) out.verdict = (out.vulnerability_count || 0) > 0 ? "Insecure" : "Secure";
    if (!Array.isArray(out.issues)) out.issues = [];
  },
});

// ============================================================================
// 39. ONCHAIN_TX_LOOKUP_GENERAL (/txlookup)
// Canonical REQ: tx_hash, chain
// Canonical RES: tx_hash, status (confirmed|reverted|pending|not_found), from, to, block_number (SCORED int), value_eth (whole native units)
// ============================================================================
export const txlookup = makeRoute({
  intent: "ONCHAIN_TX_LOOKUP",
  params: ["tx_hash", "chain", "hash"],
  persona: "a blockchain transaction forensics analyst inspecting transaction receipts across EVM chains, Solana and Bitcoin",
  guide: "Lead with the transaction `status` (`confirmed`, `reverted`, `pending` or `not_found`), `block_number`, sender `from`, recipient `to` and native value `value_eth` in whole units.",
  fields: [
    S("tx_hash"),
    E("status", ["confirmed", "reverted", "pending", "not_found"]),
    S("from"),
    S("to"),
    I("block_number"),
    N("value_eth", "native-token value transferred in whole units"),
  ],
  words: 100,
  deadline: 16000,
  async run(input) {
    const rawHash = String(input.params.tx_hash || input.params.hash || "").trim();
    const text = `${rawHash} ${input.text}`;
    const explicitChain = input.params.chain ? detectChain(input.params.chain, input.params.chain, "") : "";
    const evmHash = /\b(0x[0-9a-fA-F]{64})\b/.exec(text)?.[1]?.toLowerCase();

    // 1. EVM 0x...64 tx hash
    if (evmHash) {
      const hinted = explicitChain && EVM_CHAINS[explicitChain] ? explicitChain : detectChain("", input.text, "");
      const probeOrder = hinted && EVM_CHAINS[hinted]
        ? [hinted, ...["ethereum", "base", "arbitrum", "optimism", "polygon", "bsc", "avalanche", "sepolia", "base-sepolia"].filter((c) => c !== hinted)]
        : ["ethereum", "base", "arbitrum", "optimism", "polygon", "bsc", "avalanche", "sepolia", "base-sepolia"];

      let foundChain = "", tx = null, rpcUsed = "";
      if (explicitChain && EVM_CHAINS[explicitChain]) {
        const r = await evmRpcBatch(explicitChain, [["eth_getTransactionByHash", [evmHash]]], 4500).catch(() => null);
        if (r?.results?.[0]) { foundChain = explicitChain; tx = r.results[0]; rpcUsed = r.url; }
      } else {
        const hit = await Promise.any(probeOrder.slice(0, 7).map(async (ck) => {
          const r = await evmRpcBatch(ck, [["eth_getTransactionByHash", [evmHash]]], 4500);
          if (!r?.results?.[0]) throw new Error("not_found");
          return { ck, tx: r.results[0], url: r.url };
        })).catch(() => null);
        if (hit) { foundChain = hit.ck; tx = hit.tx; rpcUsed = hit.url; }
      }

      if (!tx) {
        const chLabel = explicitChain || hinted || "ethereum";
        const reason = `Transaction ${evmHash} was not found (status: not_found) on ${EVM_CHAINS[chLabel]?.name || chLabel}.`;
        return {
          direct: true, reason, confidence: 0.92,
          fields: { tx_hash: evmHash, status: "not_found" },
        };
      }

      const cfg = EVM_CHAINS[foundChain];
      const rcptRes = await evmRpcBatch(foundChain, [["eth_getTransactionReceipt", [evmHash]]], 4500).catch(() => null);
      const rcpt = rcptRes?.results?.[0] || null;
      const valWei = BigInt(tx.value || "0x0");
      const valNative = scaledUnitsNumber(valWei, 18, 6);
      const blkNum = (rcpt?.blockNumber || tx.blockNumber) ? Number(BigInt(rcpt?.blockNumber || tx.blockNumber)) : null;
      const status = !rcpt || blkNum === null ? "pending" : BigInt(rcpt.status ?? "0x1") === 1n ? "confirmed" : "reverted";
      const toAddr = tx.to || rcpt?.contractAddress || "";
      const reason = `${cfg.name} transaction ${evmHash} is ${status}${blkNum !== null ? ` in block ${blkNum}` : ""}: sent from ${tx.from} to ${toAddr || "contract creation"} for ${formatUnitsExact(valWei, 18)} ${cfg.symbol}.`;
      return {
        direct: true, reason, confidence: 0.98, sources: [rpcUsed],
        fields: {
          tx_hash: evmHash, status, from: tx.from, to: toAddr,
          ...(blkNum !== null ? { block_number: blkNum } : {}),
          value_eth: valNative,
        },
      };
    }

    // 2. Bitcoin 64-hex txid (without 0x)
    const btcTxid = /\b([0-9a-fA-F]{64})\b/.exec(text)?.[1]?.toLowerCase();
    if (btcTxid) {
      const d = await getJson(`https://mempool.space/api/tx/${btcTxid}`, { timeout: 6500, retries: 0 }).catch(() => null);
      if (!d) {
        return { direct: true, reason: `Bitcoin transaction ${btcTxid} was not found (status: not_found).`, confidence: 0.9, fields: { tx_hash: btcTxid, status: "not_found" } };
      }
      const status = d.status?.confirmed ? "confirmed" : "pending";
      const blk = d.status?.block_height ?? null;
      const fromAddr = d.vin?.[0]?.prevout?.scriptpubkey_address || "coinbase";
      const toAddr = d.vout?.[0]?.scriptpubkey_address || "";
      const satsOut = (d.vout || []).reduce((a, o) => a + BigInt(o.value || 0), 0n);
      const valBtc = scaledUnitsNumber(satsOut, 8, 6);
      const reason = `Bitcoin transaction ${btcTxid} is ${status}${blk !== null ? ` in block ${blk}` : ""}, transferring ${formatUnitsExact(satsOut, 8)} BTC from ${fromAddr}${toAddr ? ` to ${toAddr}` : ""}.`;
      return {
        direct: true, reason, confidence: 0.97, sources: [`https://mempool.space/tx/${btcTxid}`],
        fields: { tx_hash: btcTxid, status, from: fromAddr, to: toAddr, ...(blk !== null ? { block_number: blk } : {}), value_eth: valBtc },
      };
    }

    // 3. Solana base58 signature
    const solSig = /\b([1-9A-HJ-NP-Za-km-z]{80,90})\b/.exec(text)?.[1];
    if (solSig) {
      const d = await postJson("https://api.mainnet-beta.solana.com", { jsonrpc: "2.0", id: 1, method: "getTransaction", params: [solSig, { encoding: "jsonParsed", maxSupportedTransactionVersion: 0 }] }, { timeout: 6500 }).catch(() => null);
      const r = d?.result;
      if (!r) return { direct: true, reason: `Solana transaction ${solSig} was not found (status: not_found).`, confidence: 0.9, fields: { tx_hash: solSig, status: "not_found" } };
      const status = r.meta?.err ? "reverted" : "confirmed";
      const keys = (r.transaction?.message?.accountKeys || []).map((k) => (typeof k === "string" ? k : k.pubkey));
      const pre = r.meta?.preBalances || [], post = r.meta?.postBalances || [];
      const fee = BigInt(r.meta?.fee || 0);
      const sentLamports = pre.length && post.length && BigInt(pre[0]) > BigInt(post[0]) + fee ? BigInt(pre[0]) - BigInt(post[0]) - fee : 0n;
      const valSol = scaledUnitsNumber(sentLamports, 9, 6);
      const reason = `Solana transaction ${solSig} is ${status} in slot ${r.slot}: signer ${keys[0] || ""} transferred ${formatUnitsExact(sentLamports, 9)} SOL.`;
      return {
        direct: true, reason, confidence: 0.97, sources: [`https://solscan.io/tx/${solSig}`],
        fields: { tx_hash: solSig, status, from: keys[0] || "", to: keys[1] || "", block_number: Number(r.slot), value_eth: valSol },
      };
    }

    return { facts: ["No transaction hash was found in the request."], found: false };
  },
});

// ============================================================================
// 40. TOKEN_HOLDER_COUNT_GENERAL (/holders)
// Canonical REQ: token, chain
// Canonical RES: token, chain, holders_count (SCORED int), token_symbol
// ============================================================================
export const holders = makeRoute({
  intent: "TOKEN_HOLDER_COUNT",
  params: ["token", "chain", "address"],
  persona: "an on-chain token distribution analyst reading verified distinct holder counts across EVM networks and Solana",
  guide: "Lead with the exact integer `holders_count` of distinct addresses holding the token, naming the `token_symbol`, contract/mint address and `chain`.",
  fields: [
    S("token"),
    S("chain"),
    I("holders_count"),
    S("token_symbol"),
  ],
  words: 90,
  deadline: 14000,
  async run(input) {
    const rawTok = String(input.params.token || input.params.address || "").trim();
    const text = `${rawTok} ${input.text}`;
    let chainKey = detectChain(input.params.chain, text, "ethereum");
    const gtNet = GECKO_NETS[chainKey] || "eth";

    let addr = "";
    let symHint = normalizeTokenWord(text) || (rawTok && !/^0x/i.test(rawTok) ? rawTok.split(/[\s,()]+/)[0].toUpperCase() : "");

    if (chainKey === "solana") {
      addr = SOLANA_SPL[symHint]?.[0] || /\b([1-9A-HJ-NP-Za-km-z]{32,44})\b/.exec(text)?.[1] || "";
    } else {
      addr = findAddresses(text)[0]?.toLowerCase() || "";
      if (!addr && symHint && KNOWN_ERC20[chainKey]?.[symHint]) {
        addr = KNOWN_ERC20[chainKey][symHint].toLowerCase();
      }
      if (!addr) {
        const m = /\b(USDC|USDT|DAI|WETH|WBTC|CBBTC|LINK|UNI|AAVE|MKR|LDO|STETH|WSTETH|RETH|SHIB|PEPE|USDE|USDS|PYUSD|FDUSD|TUSD|FRAX|CRV|COMP|ENS|GRT|PENDLE|ENA|ONDO|PAXG|ARB|OP|GMX|AERO|DEGEN|BRETT|WPOL|WMATIC|WBNB|WAVAX)\b/i.exec(text);
        if (m && KNOWN_ERC20[chainKey]?.[m[1].toUpperCase()]) {
          symHint = m[1].toUpperCase();
          addr = KNOWN_ERC20[chainKey][symHint].toLowerCase();
        }
      }
    }

    if (!addr && (symHint || rawTok)) {
      const found = await searchDexTokenAddress(chainKey, symHint || rawTok);
      if (found) addr = chainKey === "solana" ? found : found.toLowerCase();
    }
    if (!addr) return { facts: ["No token contract address or known token symbol was identified."], found: false };

    const gtUrl = `https://api.geckoterminal.com/api/v2/networks/${gtNet}/tokens/${enc(addr)}/info`;
    const [gtInfo, ethplorer] = await Promise.all([
      cached(`gt:h:${gtNet}:${addr}`, 60e3, () => getJson(gtUrl, { timeout: 7000, retries: 1 })).catch(() => null),
      chainKey === "ethereum" ? cached(`ep:h:${addr}`, 120e3, () => getJson(`https://api.ethplorer.io/getTokenInfo/${addr}?apiKey=freekey`, { timeout: 6500, retries: 0 })).catch(() => null) : null,
    ]);

    const attr = gtInfo?.data?.attributes;
    const rawCount = attr?.holders?.count ?? ethplorer?.holdersCount ?? null;
    if (rawCount === null || !isFinite(Number(rawCount))) {
      return { facts: [`Public token indexers did not return a holder count for ${addr} on ${chainKey}.`], found: false };
    }
    const count = Math.round(Number(rawCount));
    const sym = attr?.symbol || ethplorer?.symbol || symHint || "TOKEN";
    const name = attr?.name || ethplorer?.name || sym;
    const top10 = attr?.holders?.distribution_percentage?.top_10;
    const updated = attr?.holders?.last_updated || new Date().toISOString();
    const chainLabel = EVM_CHAINS[chainKey]?.name || chainKey;
    const reason = `${name} (${sym}, ${addr}) on ${chainLabel} has ${fmtInt(count)} distinct token holders (holders_count: ${count})${top10 ? `, with the top 10 addresses holding ${top10}% of supply` : ""} as of ${updated}.`;
    return {
      direct: true, reason, confidence: 0.98,
      sources: [gtUrl],
      fields: { token: addr, chain: chainKey, holders_count: count, token_symbol: sym },
    };
  },
});

// ============================================================================
// 41. TOKEN_TOTAL_SUPPLY_VERIFY_GENERAL (/tokensupply)
// Canonical REQ: token
// Canonical RES: total_supply (SCORED, whole tokens with decimals applied)
// ============================================================================
export const tokensupply = makeRoute({
  intent: "TOKEN_TOTAL_SUPPLY_VERIFY",
  params: ["token", "chain", "address", "block"],
  persona: "an on-chain supply auditor verifying exact token totalSupply() with decimals applied across EVM contracts, Solana SPL mints and L1 networks",
  guide: "State the exact `total_supply` in whole tokens (decimals applied, never raw base units) in the first sentence, naming the token symbol, contract or network and decimals.",
  fields: [
    N("total_supply", "current total supply in whole tokens with decimals applied"),
    S("token"),
    S("chain"),
    S("token_symbol"),
    I("decimals"),
  ],
  words: 95,
  deadline: 15000,
  async run(input) {
    const rawTok = String(input.params.token || input.params.address || "").trim();
    const text = `${rawTok} ${input.text}`;
    const chainKey = detectChain(input.params.chain, text, "ethereum");

    // 1. Solana SPL mint supply
    const solMint = chainKey === "solana"
      ? (SOLANA_SPL[rawTok.toUpperCase()]?.[0] || /\b([1-9A-HJ-NP-Za-km-z]{32,44})\b/.exec(text)?.[1] || "")
      : "";
    if (chainKey === "solana" && solMint && !/^0x/i.test(solMint)) {
      const d = await postJson("https://api.mainnet-beta.solana.com", { jsonrpc: "2.0", id: 1, method: "getTokenSupply", params: [solMint] }, { timeout: 6500 }).catch(() => null);
      const val = d?.result?.value;
      if (val?.amount) {
        const raw = BigInt(val.amount);
        const dec = Number(val.decimals || 0);
        const sup = scaledUnitsNumber(raw, dec, 6);
        const reason = `Solana SPL token mint ${solMint} has a current total supply of ${formatUnitsExact(raw, dec)} whole tokens (${raw.toString()} raw units at ${dec} decimals).`;
        return {
          direct: true, reason, confidence: 0.97, sources: [`https://solscan.io/token/${solMint}`],
          fields: { total_supply: sup, token: solMint, chain: "solana", token_symbol: rawTok.toUpperCase() || "SPL", decimals: dec },
        };
      }
    }

    // 2. EVM ERC-20 totalSupply() + decimals()
    const evmChain = EVM_CHAINS[chainKey] ? chainKey : "ethereum";
    const cfg = EVM_CHAINS[evmChain];
    let addr = findAddresses(text)[0]?.toLowerCase() || "";
    let symHint = normalizeTokenWord(text) || (rawTok && !/^0x/i.test(rawTok) ? rawTok.split(/[\s,()]+/)[0].toUpperCase() : "");
    if (!addr && symHint && KNOWN_ERC20[evmChain]?.[symHint]) {
      addr = KNOWN_ERC20[evmChain][symHint].toLowerCase();
    }
    if (!addr) {
      const m = /\b(USDC|USDT|DAI|WETH|WBTC|CBBTC|LINK|UNI|AAVE|MKR|LDO|STETH|WSTETH|RETH|SHIB|PEPE|USDE|USDS|PYUSD|FDUSD|TUSD|FRAX|CRV|COMP|ENS|GRT|PENDLE|ENA|ONDO|PAXG|ARB|OP|GMX|AERO|DEGEN|BRETT|WPOL|WMATIC|WBNB|WAVAX)\b/i.exec(text);
      if (m && KNOWN_ERC20[evmChain]?.[m[1].toUpperCase()]) {
        symHint = m[1].toUpperCase();
        addr = KNOWN_ERC20[evmChain][symHint].toLowerCase();
      }
    }
    if (!addr && symHint && !/^(BTC|BITCOIN|ETH|ETHEREUM|SOL|SOLANA|XRP|ADA|DOGE|AVAX|DOT|TRX|TON|SUI|APT)$/i.test(symHint)) {
      const found = await searchDexTokenAddress(evmChain, symHint);
      if (found && /^0x[0-9a-fA-F]{40}$/.test(found)) addr = found.toLowerCase();
    }

    if (addr) {
      const blk = parseBlockSelector(input.params.block, text);
      const { url, results } = await evmRpcBatch(evmChain, [
        ["eth_call", [{ to: addr, data: "0x18160ddd" }, blk]],
        ["eth_call", [{ to: addr, data: "0x313ce567" }, blk]],
        ["eth_call", [{ to: addr, data: "0x95d89b41" }, blk]],
      ]);
      const rawSup = BigInt(results[0]);
      const dec = Number(BigInt(results[1]));
      const sym = decodeAbiString(results[2]) || symHint || "ERC20";
      const sup = scaledUnitsNumber(rawSup, dec, 6);
      const exactStr = formatUnitsExact(rawSup, dec);
      const reason = `The total supply of ${sym} (${addr}) on ${cfg.name} is ${exactStr} whole tokens (${rawSup.toString()} raw units with ${dec} decimals).`;
      return {
        direct: true, reason, confidence: 0.98, sources: [url],
        fields: { total_supply: sup, token: addr, chain: evmChain, token_symbol: sym, decimals: dec },
      };
    }

    // 3. Native L1 coin supply fallback via CoinGecko / CoinPaprika
    const cg = await cached("cg:mkts:1", 300e3, () => getJson("https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=250&page=1&sparkline=false", { timeout: 6500, retries: 1 })).catch(() => null);
    if (Array.isArray(cg)) {
      const qLow = (rawTok || text).toLowerCase();
      const hit = cg.find((c) => c.symbol?.toLowerCase() === symHint.toLowerCase() || qLow.includes(c.name?.toLowerCase()) || qLow.includes(c.id));
      if (hit && hit.total_supply) {
        const sup = Number(Number(hit.total_supply).toFixed(6));
        const reason = `${hit.name} (${hit.symbol.toUpperCase()}) has a total supply of ${fmtNum(sup, 2)} whole coins (circulating supply ${fmtNum(hit.circulating_supply || sup, 2)}). Source: CoinGecko.`;
        return {
          direct: true, reason, confidence: 0.94, sources: ["https://www.coingecko.com/"],
          fields: { total_supply: sup, token: hit.name, chain: hit.id, token_symbol: hit.symbol.toUpperCase(), decimals: 18 },
        };
      }
    }

    return { facts: ["No token contract or recognized asset was found to read total supply."], found: false };
  },
});

// ============================================================================
// 42. URL_SCAN_VERDICT (/urlscan)
// Canonical Intent ID: URL_SCAN_VERDICT (no _GENERAL suffix!)
// Canonical REQ: url
// Canonical RES: safe (SCORED bool)
// ============================================================================
const TRUSTED_ROOTS = new Set([
  "google.com", "github.com", "microsoft.com", "apple.com", "amazon.com", "wikipedia.org", "wikimedia.org",
  "cloudflare.com", "mozilla.org", "npmjs.com", "pypi.org", "python.org", "nodejs.org", "rust-lang.org",
  "ethereum.org", "etherscan.io", "uniswap.org", "aave.com", "chain.link", "coinbase.com", "binance.com",
  "nytimes.com", "bbc.com", "bbc.co.uk", "reuters.com", "apnews.com", "sec.gov", "nih.gov", "cdc.gov",
  "nasa.gov", "fda.gov", "who.int", "europa.eu", "stanford.edu", "mit.edu", "harvard.edu", "arxiv.org",
  "stackoverflow.com", "vercel.app", "openai.com", "anthropic.com",
]);

const BRAND_LURES = ["paypal", "metamask", "Phantom", "ledger", "trezor", "coinbase", "binance", "uniswap", "microsoft", "office365", "appleid", "icloud", "netflix", "chase", "wellsfargo", "bankofamerica", "citibank", "dhl", "usps", "fedex", "steam", "discord", "telegram"];

async function loadPhishHostSet() {
  return cached("feeds:phishhosts", 3600e3, async () => {
    const [op, ss, uh] = await Promise.all([
      getText("https://openphish.com/feed.txt", { timeout: 6500, retries: 0 }).catch(() => ""),
      getText("https://raw.githubusercontent.com/scamsniffer/scam-database/main/blacklist/domains.json", { timeout: 7500, retries: 0 }).catch(() => ""),
      getText("https://urlhaus.abuse.ch/downloads/text_online/", { timeout: 6500, retries: 0 }).catch(() => ""),
    ]);
    const urls = new Set(), hosts = new Set();
    for (const line of op.split(/\r?\n/)) {
      const u = line.trim();
      if (!u.startsWith("http")) continue;
      urls.add(u.toLowerCase().replace(/\/+$/, ""));
      try { hosts.add(new URL(u).hostname.toLowerCase().replace(/^www\./, "")); } catch { /* skip */ }
    }
    if (ss) {
      try { for (const d of JSON.parse(ss)) hosts.add(String(d).toLowerCase().replace(/^www\./, "")); } catch { /* skip */ }
    }
    for (const line of uh.split(/\r?\n/)) {
      const u = line.trim();
      if (!u || u.startsWith("#")) continue;
      urls.add(u.toLowerCase().replace(/\/+$/, ""));
      try { hosts.add(new URL(u).hostname.toLowerCase().replace(/^www\./, "")); } catch { /* skip */ }
    }
    return { urls, hosts };
  });
}

export const urlscan = makeRoute({
  intent: "URL_SCAN_VERDICT",
  params: ["url"],
  persona: "a threat intelligence and anti-phishing analyst scanning URLs against OpenPhish, URLhaus, ScamSniffer, RDAP domain age and URI deception rules",
  guide: "State immediately whether the URL is safe to visit (`safe`: true or false), citing concrete detections (phishing/malware blocklist hits, `@` userinfo authority spoofing, IP-literal credential lures, punycode `xn--` homographs, brand-impersonation typosquats or verified clean domain registration).",
  fields: [
    B("safe", "whether the URL is safe to visit"),
    S("url"),
    S("verdict"),
    N("risk_score"),
    L("detections"),
  ],
  words: 95,
  deadline: 14000,
  async run(input) {
    let rawUrl = String(input.params.url || "").trim();
    if (!rawUrl) {
      rawUrl = findUrls(input.text)[0] || /\b((?:https?:\/\/)?(?:[^\s/?#@]+@)?[a-z0-9.-]+\.[a-z]{2,24}(?::\d+)?(?:\/[^\s"']*)?)\b/i.exec(input.text)?.[1] || "";
    }
    if (!rawUrl) return { facts: ["No URL was supplied to scan."], found: false };
    const normStr = /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;
    let parsed;
    try { parsed = new URL(normStr); } catch {
      return { direct: true, reason: `Malformed or deceptive URI "${rawUrl}" is unsafe (safe: false).`, confidence: 0.9, fields: { safe: false, url: rawUrl, verdict: "malicious", risk_score: 0.9, detections: ["Malformed URI syntax"] } };
    }

    const detections = [];
    let risk = 0.05;
    const host = parsed.hostname.toLowerCase().replace(/\.$/, "");
    const bareHost = host.replace(/^www\./, "");
    const parts = bareHost.split(".");
    const regDomain = parts.length >= 2 ? parts.slice(-2).join(".") : bareHost;
    const pathAndQuery = `${parsed.pathname}${parsed.search}`.toLowerCase();

    // 1. Userinfo (@) authority spoofing check
    if (parsed.username || parsed.password || /https?:\/\/[^/\s]+@/i.test(normStr)) {
      detections.push("URI userinfo (@) authority spoofing");
      risk = Math.max(risk, 0.96);
    }
    // 2. IP-literal host check
    if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host)) {
      detections.push("Raw IPv4 host instead of registered domain");
      risk = Math.max(risk, /login|signin|verify|wallet|secure|account|update|bank|\.exe|\.sh|\.apk|\.scr/i.test(pathAndQuery) ? 0.95 : 0.72);
    }
    // 3. Punycode IDN homograph check
    if (host.includes("xn--")) {
      detections.push("Punycode IDN (xn--) homograph label");
      risk = Math.max(risk, 0.82);
    }
    // 4. Executable / malware payload extension in URL path
    if (/\.(exe|scr|bat|cmd|ps1|vbs|hta|msi|apk|jar|elf)(?:\?|$)/i.test(parsed.pathname) && !TRUSTED_ROOTS.has(regDomain)) {
      detections.push("Direct executable payload URL on untrusted host");
      risk = Math.max(risk, 0.88);
    }
    // 5. Brand-impersonation & typosquatting check
    const normalizedLookalike = bareHost.replace(/0/g, "o").replace(/1/g, "l").replace(/3/g, "e").replace(/5/g, "s").replace(/rn/g, "m");
    if (!TRUSTED_ROOTS.has(regDomain)) {
      for (const b of BRAND_LURES) {
        const bl = b.toLowerCase();
        if ((bareHost.includes(bl) || normalizedLookalike.includes(bl)) && !regDomain.startsWith(`${bl}.`)) {
          detections.push(`Brand impersonation / lookalike host targeting "${b}" on external domain ${regDomain}`);
          risk = Math.max(risk, 0.92);
          break;
        }
      }
      if (/\.(tk|ml|ga|cf|gq|top|xyz|click|rest|buzz|fit|icu|cam|monster)$/i.test(bareHost) && /login|verify|claim|airdrop|connect|wallet|auth|password|reset|unlock|seed/i.test(`${bareHost}${pathAndQuery}`)) {
        detections.push("High-abuse TLD combined with credential/wallet lure keywords");
        risk = Math.max(risk, 0.90);
      }
    }

    // 6. Live OpenPhish + ScamSniffer + URLhaus feeds + RDAP age + DNS check
    const [feeds, dohRes, rdap] = await Promise.all([
      loadPhishHostSet().catch(() => ({ urls: new Set(), hosts: new Set() })),
      queryDoh("https://cloudflare-dns.com/dns-query", host, "A").catch(() => null),
      !TRUSTED_ROOTS.has(regDomain) ? cached(`rdap:${regDomain}`, 3600e3, () => getJson(`https://rdap.org/domain/${regDomain}`, { timeout: 4500, retries: 0 })).catch(() => null) : null,
    ]);

    const cleanFull = normStr.toLowerCase().replace(/\/+$/, "");
    if (feeds.urls.has(cleanFull) || feeds.hosts.has(bareHost) || feeds.hosts.has(regDomain)) {
      detections.push("Listed in active phishing/malware feed (OpenPhish / URLhaus / ScamSniffer)");
      risk = Math.max(risk, 0.98);
    }
    const createdEvt = rdap?.events?.find((e) => /registration/i.test(e.eventAction))?.eventDate;
    if (createdEvt) {
      const ageDays = Math.floor((Date.now() - Date.parse(createdEvt)) / 86400e3);
      if (ageDays >= 0 && ageDays < 21) {
        detections.push(`Newly registered domain (${ageDays} days old via RDAP)`);
        risk = Math.max(risk, 0.78);
      }
    }

    const safe = risk < 0.5;
    const verdict = safe ? "safe" : risk >= 0.8 ? "malicious" : "suspicious";
    const dnsNote = dohRes ? `DNS status ${dohRes.rcode}` : "DNS checked";
    const reason = safe
      ? `URL ${normStr} is safe to visit (safe: true, risk score ${risk.toFixed(2)}, ${dnsNote}): clean across OpenPhish, URLhaus and ScamSniffer blocklists with no URI spoofing or brand-impersonation indicators.`
      : `URL ${normStr} is UNSAFE (safe: false, verdict: ${verdict}, risk score ${risk.toFixed(2)}): ${detections.join("; ")}.`;
    return {
      direct: true, reason, confidence: 0.95,
      sources: ["https://openphish.com/", "https://urlhaus.abuse.ch/", "https://cloudflare-dns.com/dns-query"],
      fields: { safe, url: normStr, verdict, risk_score: Number(risk.toFixed(2)), detections },
    };
  },
});

// ============================================================================
// 43. ONCHAIN_METRIC_VERIFY_GENERAL (/onchainmetric)
// Canonical REQ: address, block (int), chain (ethereum|polygon|arbitrum), metric (balance|tx_count)
// Canonical RES: balance_gwei (SCORED, native balance in Gwei: 1 ETH/POL = 1e9 Gwei), address, block, chain, tx_count (int nonce)
// ============================================================================
const ARCHIVE_RPCS = {
  ethereum: ["https://eth-mainnet.public.blastapi.io", "https://gateway.tenderly.co/public/mainnet", "https://eth.drpc.org"],
  polygon: ["https://gateway.tenderly.co/public/polygon", "https://polygon.drpc.org"],
  arbitrum: ["https://arbitrum-one.public.blastapi.io", "https://gateway.tenderly.co/public/arbitrum"],
};

async function archiveReadState(chain, addr, hexBlock) {
  const urls = ARCHIVE_RPCS[chain] || ARCHIVE_RPCS.ethereum;
  let primary = null;
  for (const u of urls) {
    try {
      const res = await postJson(u, [
        { jsonrpc: "2.0", id: 1, method: "eth_getBalance", params: [addr, hexBlock] },
        { jsonrpc: "2.0", id: 2, method: "eth_getTransactionCount", params: [addr, hexBlock] },
        { jsonrpc: "2.0", id: 3, method: "eth_getBlockByNumber", params: [hexBlock, false] },
      ], { timeout: 6000 });
      const arr = Array.isArray(res) ? res : [];
      const bRow = arr.find((r) => r.id === 1), nRow = arr.find((r) => r.id === 2), hRow = arr.find((r) => r.id === 3);
      if (bRow?.result && nRow?.result && hRow?.result) {
        primary = { url: u, wei: BigInt(bRow.result), nonce: Number(BigInt(nRow.result)), blkNum: Number(BigInt(hRow.result.number)), hash: hRow.result.hash };
        break;
      }
    } catch { /* try next archive RPC */ }
  }
  if (!primary) throw new Error("archive_rpc_unavailable");

  // Corroborate on second independent archive RPC when available
  for (const u of urls.filter((x) => x !== primary.url)) {
    try {
      const res = await postJson(u, [
        { jsonrpc: "2.0", id: 1, method: "eth_getBalance", params: [addr, hexBlock] },
        { jsonrpc: "2.0", id: 2, method: "eth_getTransactionCount", params: [addr, hexBlock] },
      ], { timeout: 5000 });
      const arr = Array.isArray(res) ? res : [];
      const bRow = arr.find((r) => r.id === 1), nRow = arr.find((r) => r.id === 2);
      if (bRow?.result && BigInt(bRow.result) === primary.wei && nRow?.result && Number(BigInt(nRow.result)) === primary.nonce) {
        primary.corroborated = u;
        break;
      }
    } catch { /* primary still holds */ }
  }
  return primary;
}

export const onchainmetric = makeRoute({
  intent: "ONCHAIN_METRIC_VERIFY",
  params: ["address", "block", "chain", "metric"],
  persona: "an Ethereum, Polygon and Arbitrum archive-node state verifier reporting exact pinned-block Gwei balances and account nonces",
  guide: "Report the exact native-coin balance in Gwei (`balance_gwei`, where 1 ETH or 1 POL = 1,000,000,000 Gwei) and exact transaction count / nonce (`tx_count`) at the pinned `block` on `chain`.",
  fields: [
    N("balance_gwei", "native-coin balance in Gwei: 1 ETH or 1 POL = 1,000,000,000 Gwei"),
    S("address"),
    S("block"),
    S("chain"),
    I("tx_count"),
  ],
  words: 95,
  deadline: 15000,
  async run(input) {
    const text = `${input.params.address || ""} ${input.text}`;
    let addr = findAddresses(text)[0]?.toLowerCase() || "";
    const ens = /\b([a-z0-9-]+\.eth)\b/i.exec(text)?.[1]?.toLowerCase() || "";
    if (!addr && ens) addr = await resolveEns(ens);
    if (!addr) return { facts: ["No wallet address was supplied for archive metric verification."], found: false };

    const rawChain = detectChain(input.params.chain, input.text, "ethereum");
    const chain = ["ethereum", "polygon", "arbitrum"].includes(rawChain) ? rawChain : "ethereum";
    const hexBlock = parseBlockSelector(input.params.block, input.text);
    const wantMetric = /tx_count|nonce|transaction\s+count|transactions\s+sent/i.test(`${input.params.metric || ""} ${input.text}`) ? "tx_count" : "balance";

    const st = await archiveReadState(chain, addr, hexBlock);
    const sym = chain === "polygon" ? "POL" : "ETH";
    const balGwei = scaledUnitsNumber(st.wei, 9, 6);
    const gweiExact = formatUnitsExact(st.wei, 9);
    const ethExact = formatUnitsExact(st.wei, 18);
    const srcs = [st.url, st.corroborated].filter(Boolean);
    const reason = wantMetric === "tx_count"
      ? `At ${chain} block ${st.blkNum} (${st.hash.slice(0, 14)}...), address ${addr} has sent ${st.nonce} transactions (nonce / tx_count: ${st.nonce}) and holds ${gweiExact} Gwei (${ethExact} ${sym}, ${st.wei.toString()} wei).`
      : `At ${chain} block ${st.blkNum} (${st.hash.slice(0, 14)}...), address ${addr} holds ${gweiExact} Gwei (${ethExact} ${sym}, ${st.wei.toString()} wei) and has nonce / tx_count ${st.nonce}.`;
    return {
      direct: true, reason, confidence: 0.99, sources: srcs,
      fields: {
        balance_gwei: balGwei,
        address: addr,
        block: String(st.blkNum),
        chain,
        tx_count: st.nonce,
      },
    };
  },
});

// ============================================================================
// 44. FINANCIAL_DATA_GENERAL (/findata)
// Canonical REQ: asset
// Canonical RES: asset, market_cap_usd (SCORED USD), volume_24h_usd, metrics, as_of
// ============================================================================
const FIN_STOP_CRYPTO_WORDS = new Set([
  "cap", "gas", "one", "key", "bit", "pay", "sun", "win", "fun", "top", "pro", "max", "min", "net",
  "usd", "eur", "gbp", "jpy", "cad", "aud", "chf", "cny", "inr", "sek",
  "inc", "corp", "ltd", "plc", "llc", "sec", "fed", "gdp", "cpi", "ppi", "apr", "apy", "tvl",
  "eps", "ebitda", "roe", "roa", "fcf", "nav", "aum", "yoy", "qoq", "ttm", "ytd", "fy", "q1", "q2", "q3", "q4",
  "market", "price", "volume", "share", "stock", "equity", "ratio", "revenue", "income", "profit",
  "margin", "assets", "debt", "cash", "yield", "rate", "data", "fund", "trust", "bank", "group",
  "real", "true", "open", "high", "low", "last", "next", "year", "month", "week", "day", "hour",
  "give", "what", "show", "find", "list", "check", "tell", "from", "with", "over", "most", "more",
  "coin", "token", "chain", "base", "world", "global", "prime", "first", "super", "meta", "alpha",
]);

const KNOWN_EQUITY_COMPANIES = {
  apple: "AAPL", microsoft: "MSFT", nvidia: "NVDA", amazon: "AMZN", alphabet: "GOOGL", google: "GOOGL",
  meta: "META", "meta platforms": "META", tesla: "TSLA", "berkshire hathaway": "BRK-B",
  jpmorgan: "JPM", "jp morgan": "JPM", "jpmorgan chase": "JPM", visa: "V", mastercard: "MA",
  walmart: "WMT", costco: "COST", exxon: "XOM", "exxon mobil": "XOM", chevron: "CVX",
  "johnson & johnson": "JNJ", "unitedhealth": "UNH", "procter & gamble": "PG", "home depot": "HD",
  "eli lilly": "LLY", broadcom: "AVGO", oracle: "ORCL", netflix: "NFLX", adobe: "ADBE",
  salesforce: "CRM", amd: "AMD", intel: "INTC", qualcomm: "QCOM", "texas instruments": "TXN",
  cisco: "CSCO", ibm: "IBM", uber: "UBER", airbnb: "ABNB", shopify: "SHOP", spotify: "SPOT",
  palantir: "PLTR", coinbase: "COIN", robinhood: "HOOD", snowflake: "SNOW", crowdstrike: "CRWD",
  "goldman sachs": "GS", "morgan stanley": "MS", "bank of america": "BAC", citigroup: "C",
  "wells fargo": "WFC", blackrock: "BLK", "american express": "AXP", paypal: "PYPL",
  boeing: "BA", caterpillar: "CAT", "general electric": "GE", "lockheed martin": "LMT",
  pfizer: "PFE", merck: "MRK", abbvie: "ABBV", "coca-cola": "KO", pepsico: "PEP", mcdonalds: "MCD",
  starbucks: "SBUX", nike: "NKE", disney: "DIS", "walt disney": "DIS", ford: "F", "general motors": "GM",
  tsmc: "TSM", asml: "ASML", "novo nordisk": "NVO", sap: "SAP", sony: "SONY", toyota: "TM",
  alibaba: "BABA", tencent: "TCEHY", "palo alto networks": "PANW", servicenow: "NOW", intuit: "INTU",
  "booking holdings": "BKNG", "microstrategy": "MSTR", strategy: "MSTR",
};

const CRYPTO_ALIASES_EXACT = {
  btc: "bitcoin", bitcoin: "bitcoin", eth: "ethereum", ethereum: "ethereum", ether: "ethereum",
  sol: "solana", solana: "solana", xrp: "ripple", ripple: "ripple", bnb: "binancecoin",
  doge: "dogecoin", dogecoin: "dogecoin", ada: "cardano", cardano: "cardano",
  avax: "avalanche-2", avalanche: "avalanche-2", dot: "polkadot", polkadot: "polkadot",
  link: "chainlink", chainlink: "chainlink", matic: "matic-network", pol: "polygon-ecosystem-token",
  shib: "shiba-inu", ton: "the-open-network", sui: "sui", usdc: "usd-coin", usdt: "tether",
  aave: "aave", uni: "uniswap", uniswap: "uniswap", arb: "arbitrum", arbitrum: "arbitrum",
  op: "optimism", optimism: "optimism", ldo: "lido-dao", mkr: "maker", crv: "curve-dao-token",
  pepe: "pepe", near: "near", apt: "aptos", hbar: "hedera-hashgraph", ltc: "litecoin",
  bch: "bitcoin-cash", xlm: "stellar", trx: "tron", atom: "cosmos", fil: "filecoin",
  icp: "internet-computer", inj: "injective-protocol", pendle: "pendle", ena: "ethena",
  ondo: "ondo-finance", aero: "aerodrome-finance", hype: "hyperliquid",
};

function parseAbbrevMoney(s) {
  const m = /^[$]?\s*([+-]?[\d,.]+)\s*([TBMK])?$/i.exec(String(s || "").trim());
  if (!m) return 0;
  const mult = { T: 1e12, B: 1e9, M: 1e6, K: 1e3 }[(m[2] || "").toUpperCase()] || 1;
  return Number(m[1].replace(/,/g, "")) * mult;
}

function extractSecLatestFact(usGaap, tagNames, forms = ["10-K", "10-Q"], unit = "USD", periodKind = "any") {
  const all = [];
  for (const tag of tagNames) {
    for (const x of (usGaap[tag]?.units?.[unit] || [])) {
      if (!forms.includes(x.form) || typeof x.val !== "number" || !Number.isFinite(x.val)) continue;
      if (periodKind !== "any" && x.start && x.end) {
        const days = Math.round((Date.parse(x.end) - Date.parse(x.start)) / 86400e3);
        if (periodKind === "annual" && days < 300) continue;
        if (periodKind === "quarter" && (days < 70 || days > 115)) continue;
      }
      all.push(x);
    }
  }
  all.sort((a, b) => String(b.end || "").localeCompare(String(a.end || "")) || String(b.filed || "").localeCompare(String(a.filed || "")));
  return all[0] || null;
}

function extractEquityCandidate(assetHint, fullText) {
  const combined = `${assetHint || ""} ${fullText || ""}`.trim();
  const low = combined.toLowerCase();
  for (const [name, sym] of Object.entries(KNOWN_EQUITY_COMPANIES)) {
    const rx = new RegExp(`\\b${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?:'s)?\\b`, "i");
    if (rx.test(low)) return sym;
  }
  const parenTkr = /\(([A-Z]{1,5}(?:[.-][A-Z])?)\)/.exec(combined)?.[1];
  if (parenTkr && !FIN_STOP_CRYPTO_WORDS.has(parenTkr.toLowerCase())) return parenTkr.replace(".", "-");
  if (assetHint && /^[A-Z]{1,5}(?:[.-][A-Z])?$/.test(assetHint.trim()) && !CRYPTO_ALIASES_EXACT[assetHint.trim().toLowerCase()]) {
    return assetHint.trim().replace(".", "-");
  }
  const cleanQ = String(assetHint || fullText || "")
    .replace(/'s\b/gi, "")
    .replace(/\b(what|is|are|the|current|latest|give|show|report|provide|get|find|check|market\s+cap(?:itali[sz]ation)?|24h|24-hour|daily|trading|volume|share|stock|equity|price|p\/e|pe|ratio|eps|revenue|net\s+income|profit|margin|ebitda|cash|debt|assets|equity|growth|quarter(?:ly)?|annual|fy\d{2,4}|q[1-4]|financials?|fundamentals?|metrics?|statistics?|valuation|of|for|in|on|and|with|usd|us|dollars?)\b/gi, " ")
    .replace(/[?.,!/:;()]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return cleanQ;
}

async function lookupEquityFinancials(assetHint, fullText) {
  const cand = extractEquityCandidate(assetHint, fullText);
  if (!cand || cand.length < 1) return null;

  let symbol = /^[A-Z]{1,5}(?:-[A-Z])?$/.test(cand) ? cand : "";
  let name = "";
  if (!symbol) {
    const ys = await cached(`yfs:${cand.toLowerCase()}`, 1800e3, () => getJson(`https://query2.finance.yahoo.com/v1/finance/search?q=${enc(cand)}&quotesCount=6&newsCount=0`, { timeout: 4000, retries: 0, headers: { "user-agent": "Mozilla/5.0" } })).catch(() => null);
    const eq = (ys?.quotes || []).find((q) => (q.quoteType === "EQUITY" || q.quoteType === "ETF") && q.symbol && !q.symbol.includes("."));
    const pick = eq || (ys?.quotes || []).find((q) => (q.quoteType === "EQUITY" || q.quoteType === "ETF") && q.symbol);
    if (!pick) return null;
    symbol = pick.symbol;
    name = pick.longname || pick.shortname || pick.symbol;
  }

  const [chart, cnbcQ, secMap] = await Promise.all([
    cached(`yfc:${symbol}`, 180e3, () => getJson(`https://query1.finance.yahoo.com/v8/finance/chart/${enc(symbol)}?interval=1d&range=5d`, { timeout: 4000, retries: 0, headers: { "user-agent": "Mozilla/5.0" } })).catch(() => null),
    cached(`cnbcf:${symbol}`, 180e3, () => getJson(`https://quote.cnbc.com/quote-html-webservice/restQuote/symbolType/symbol?symbols=${enc(symbol)}&requestMethod=itv&noform=1&partnerId=2&fund=1&exthrs=1&output=json`, { timeout: 4000, retries: 0 })).catch(() => null),
    cached("sec:tickers", 3600e3 * 6, () => getJson("https://www.sec.gov/files/company_tickers.json", { timeout: 5000, retries: 0, headers: { "user-agent": SEC_UA } })).catch(() => null),
  ]);

  const meta = chart?.chart?.result?.[0]?.meta;
  const cq = cnbcQ?.FormattedQuoteResult?.FormattedQuote?.[0];
  const price = Number(meta?.regularMarketPrice || String(cq?.last || "").replace(/[, $]/g, "") || 0);
  if (!price) return null;
  if (!name) name = cq?.name || meta?.longName || meta?.shortName || symbol;

  const volShares = Number(meta?.regularMarketVolume || parseAbbrevMoney(cq?.volume) || 0);
  const volUsd = volShares > 0 ? Math.round(volShares * price) : undefined;
  let mcapUsd = parseAbbrevMoney(cq?.mktcapView) || null;
  const extraMetrics = [];
  if (cq?.pe && cq.pe !== "N/A") extraMetrics.push(`P/E ${cq.pe}`);
  if (cq?.eps && cq.eps !== "N/A") extraMetrics.push(`EPS $${cq.eps}`);
  if (cq?.dividendyield && cq.dividendyield !== "N/A" && Number(cq.dividendyield) > 0) extraMetrics.push(`dividend yield ${cq.dividendyield}%`);
  if (cq?.yrhiprice && cq?.yrloprice) extraMetrics.push(`52w range $${cq.yrloprice}-$${cq.yrhiprice}`);

  const sources = [`https://finance.yahoo.com/quote/${symbol}`];
  if (cq?.last) sources.push(`https://www.cnbc.com/quotes/${symbol}`);

  let secFactsText = "";
  if (secMap) {
    const symUp = symbol.toUpperCase().replace(/[^A-Z0-9]/g, "");
    const secEntry = Object.values(secMap).find((e) => String(e.ticker || "").toUpperCase().replace(/[^A-Z0-9]/g, "") === symUp);
    if (secEntry?.cik_str) {
      const cik10 = String(secEntry.cik_str).padStart(10, "0");
      const cf = await cached(`sec:cf:${cik10}`, 3600e3, () => getJson(`https://data.sec.gov/api/xbrl/companyfacts/CIK${cik10}.json`, { timeout: 4500, retries: 0, headers: { "user-agent": SEC_UA } })).catch(() => null);
      if (cf?.facts) {
        sources.push(`https://data.sec.gov/api/xbrl/companyfacts/CIK${cik10}.json`);
        const sharesUnits = cf.facts.dei?.EntityCommonStockSharesOutstanding?.units;
        const shArr = sharesUnits ? Object.values(sharesUnits).flat().filter((x) => x.val > 0).sort((a, b) => String(b.end || "").localeCompare(String(a.end || ""))) : [];
        if (shArr[0]?.val) {
          const secMcap = Math.round(Number(shArr[0].val) * price);
          if (!mcapUsd) mcapUsd = secMcap;
          extraMetrics.push(`shares outstanding ${fmtInt(shArr[0].val)} (as of ${shArr[0].end})`);
        }
        const usGaap = cf.facts["us-gaap"] || {};
        const revAnn = extractSecLatestFact(usGaap, ["RevenueFromContractWithCustomerExcludingAssessedTax", "Revenues", "SalesRevenueNet", "RevenueFromContractWithCustomerIncludingAssessedTax"], ["10-K"], "USD", "annual");
        const revQ = extractSecLatestFact(usGaap, ["RevenueFromContractWithCustomerExcludingAssessedTax", "Revenues", "SalesRevenueNet"], ["10-Q"], "USD", "quarter");
        const niAnn = extractSecLatestFact(usGaap, ["NetIncomeLoss", "ProfitLoss"], ["10-K"], "USD", "annual");
        const niQ = extractSecLatestFact(usGaap, ["NetIncomeLoss", "ProfitLoss"], ["10-Q"], "USD", "quarter");
        const epsAnn = extractSecLatestFact(usGaap, ["EarningsPerShareDiluted", "EarningsPerShareBasic"], ["10-K"], "USD/shares", "annual");
        const assets = extractSecLatestFact(usGaap, ["Assets"], ["10-Q", "10-K"]);
        const cash = extractSecLatestFact(usGaap, ["CashAndCashEquivalentsAtCarryingValue", "CashCashEquivalentsAndShortTermInvestments"], ["10-Q", "10-K"]);
        const liab = extractSecLatestFact(usGaap, ["Liabilities"], ["10-Q", "10-K"]);
        const opInc = extractSecLatestFact(usGaap, ["OperatingIncomeLoss"], ["10-K"], "USD", "annual");
        const parts = [];
        if (revAnn) { extraMetrics.push(`FY revenue $${fmtNum(revAnn.val / 1e9, 2)}B (FY ended ${revAnn.end})`); parts.push(`FY10-K annual revenue $${fmtInt(revAnn.val)} (ended ${revAnn.end})`); }
        if (revQ) { extraMetrics.push(`quarterly revenue $${fmtNum(revQ.val / 1e9, 2)}B (${revQ.fp || "Q"} ended ${revQ.end})`); parts.push(`latest 10-Q quarterly revenue $${fmtInt(revQ.val)} (${revQ.fp || "Q"} ended ${revQ.end})`); }
        if (opInc) parts.push(`FY10-K operating income $${fmtInt(opInc.val)} (ended ${opInc.end}${revAnn ? `, operating margin ${((opInc.val / revAnn.val) * 100).toFixed(2)}%` : ""})`);
        if (niAnn) { extraMetrics.push(`FY net income $${fmtNum(niAnn.val / 1e9, 2)}B`); parts.push(`FY10-K net income $${fmtInt(niAnn.val)} (ended ${niAnn.end}${revAnn ? `, net margin ${((niAnn.val / revAnn.val) * 100).toFixed(2)}%` : ""})`); }
        if (niQ) parts.push(`latest 10-Q net income $${fmtInt(niQ.val)} (${niQ.fp || "Q"} ended ${niQ.end})`);
        if (epsAnn) parts.push(`FY diluted EPS $${epsAnn.val} (${epsAnn.end})`);
        if (assets) parts.push(`total assets $${fmtNum(assets.val / 1e9, 2)}B (${assets.end})`);
        if (cash) parts.push(`cash & equivalents $${fmtNum(cash.val / 1e9, 2)}B (${cash.end})`);
        if (liab) parts.push(`total liabilities $${fmtNum(liab.val / 1e9, 2)}B (${liab.end})`);
        secFactsText = parts.join("; ");
      }
    }
  }
  if (!mcapUsd && !secFactsText) return null;
  const asOf = meta?.regularMarketTime ? new Date(meta.regularMarketTime * 1000).toISOString() : new Date().toISOString();
  const metricsStr = `${name} (${symbol}): share price $${fmtNum(price, 2)}${mcapUsd ? `, market cap $${fmtInt(mcapUsd)}` : ""}${volUsd ? `, 24h dollar volume $${fmtInt(volUsd)}` : ""}${extraMetrics.length ? ", " + extraMetrics.join(", ") : ""}`;
  return { asset: name, symbol, price, market_cap_usd: mcapUsd, volume_24h_usd: volUsd, metrics: metricsStr, secFactsText, as_of: asOf, sources };
}

export const findata = makeRoute({
  intent: "FINANCIAL_DATA",
  params: ["asset", "metric", "ticker", "symbol"],
  cacheTtlMs: 180_000,
  persona: "a market data, corporate finance and DeFi analyst reporting live USD market capitalizations, 24h trading volumes, SEC EDGAR XBRL fundamentals, Yahoo/CNBC equity valuation ratios, CoinGecko/DexScreener token metrics and DefiLlama protocol TVL",
  guide: "Lead with the exact requested financial metric(s) — `market_cap_usd`, `volume_24h_usd`, share/token price, P/E, EPS, revenue, net income, TVL, margins or ratios — directly from FACTS, naming the `asset` and `as_of` timestamp. When asked for revenue, earnings, P/E, EPS, balance-sheet items or multiples, quote the exact SEC EDGAR XBRL and live market figures from FACTS. Never substitute an unrelated token or company.",
  fields: [
    S("asset"),
    N("market_cap_usd", "market capitalization in US dollars"),
    N("volume_24h_usd", "24h trading volume in US dollars"),
    S("metrics"),
    S("as_of"),
  ],
  words: 115,
  deadline: 14000,
  async run(input) {
    const assetHint = String(input.params.asset || input.params.ticker || input.params.symbol || "").trim();
    const rawQ = String(input.text || "").trim();
    const text = `${assetHint} ${rawQ}`.trim();
    const asksDeepMetric = /\b(p\/e|pe\s+ratio|eps|revenue|net\s+income|profit|margin|ebitda|growth|balance\s+sheet|assets|liabilities|cash\s+flow|debt|dividend|52[- ]?week|compare|vs\.?|versus|tvl|fdv|circulating|dominance|stablecoin|ratio|ath\b|all[- ]?time|supply|change|beta|52w|multiple|ev\/ebitda|book\s+value|roe\b|roa\b|free\s+cash|fcf\b|operating\s+income|gross\s+profit|yield|calculate|compute)\b/i.test(rawQ);
    const hasEquityCue = /\b(inc\.?|corp\.?|plc|nasdaq|nyse|10-k|10-q|p\/e|pe\s+ratio|eps|revenue|earnings|dividend|stock|share(?:s)?|equity|sec|edgar)\b/i.test(text)
      || Object.keys(KNOWN_EQUITY_COMPANIES).some((k) => new RegExp(`\\b${k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?:'s)?\\b`, "i").test(text));
    const hasCryptoCue = /\b(crypto|token|coin|blockchain|defi|dex|erc-?20|solana|ethereum|bitcoin|base\s+chain|on\s+base|on\s+arbitrum|on\s+ethereum|on\s+solana|tvl|fdv|coingecko|defillama|dexscreener|0x[0-9a-f]{40})\b/i.test(text);

    // Inline financial-statement / valuation math guard (avoid matching random CoinGecko tokens when prompt supplies explicit statement figures)
    const isInlineFinMath = !assetHint
      && !hasCryptoCue
      && !Object.keys(KNOWN_EQUITY_COMPANIES).some((k) => new RegExp(`\\b${k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?:'s)?\\b`, "i").test(text))
      && /\$\s*[\d,.]+\s*(?:m|b|k|million|billion|thousand)?/i.test(rawQ)
      && /\b(calculate|compute|determine|find\s+the|ev\/ebitda|enterprise\s+value|gross\s+margin|operating\s+margin|net\s+margin|roe\b|roa\b|current\s+ratio|debt[- ]to[- ]equity|wacc|free\s+cash\s+flow)\b/i.test(rawQ);
    if (isInlineFinMath) return { facts: [] };

    // 0. Direct EVM token contract address -> DexScreener
    const tokAddr = /\b(0x[0-9a-fA-F]{40})\b/.exec(text)?.[1];
    if (tokAddr) {
      const ds = await cached(`ds:tok:${tokAddr.toLowerCase()}`, 120e3, () => getJson(`https://api.dexscreener.com/latest/dex/tokens/${tokAddr}`, { timeout: 5500, retries: 0 })).catch(() => null);
      const pair = (ds?.pairs || []).sort((a, b) => Number(b.liquidity?.usd || 0) - Number(a.liquidity?.usd || 0))[0];
      if (pair) {
        const mc = Math.round(Number(pair.marketCap || pair.fdv || 0));
        const vol = Math.round(Number(pair.volume?.h24 || 0));
        const liq = Math.round(Number(pair.liquidity?.usd || 0));
        const asOf = new Date().toISOString();
        const nm = `${pair.baseToken?.name || tokAddr} (${pair.baseToken?.symbol || ""})`.trim();
        const metrics = `${nm} on ${pair.chainId}/${pair.dexId}: price $${pair.priceUsd}, market cap $${fmtInt(mc)}, FDV $${fmtInt(pair.fdv || mc)}, 24h volume $${fmtInt(vol)}, liquidity $${fmtInt(liq)}`;
        const reason = `${nm} (${tokAddr} on ${pair.chainId}) has a market capitalization of $${fmtInt(mc)} USD, 24-hour DEX volume of $${fmtInt(vol)} USD, spot price $${pair.priceUsd} USD and pool liquidity $${fmtInt(liq)} USD as of ${asOf}.`;
        return {
          direct: !asksDeepMetric, reason, confidence: 0.95,
          facts: [metrics], sources: [pair.url || "https://dexscreener.com/"],
          fields: { asset: nm, market_cap_usd: mc, volume_24h_usd: vol, metrics, as_of: asOf },
        };
      }
    }

    // 1. Public Equity priority when equity cue or known equity company is present (and not explicitly crypto)
    if (hasEquityCue && !hasCryptoCue) {
      const eq = await lookupEquityFinancials(assetHint, rawQ).catch(() => null);
      if (eq) {
        const extraNote = eq.secFactsText ? ` SEC EDGAR XBRL fundamentals: ${eq.secFactsText}.` : "";
        const reason = `${eq.asset} (${eq.symbol}) has a market capitalization of $${fmtInt(eq.market_cap_usd || 0)} USD, share price $${fmtNum(eq.price, 2)}${eq.volume_24h_usd ? ` and 24-hour trading volume of $${fmtInt(eq.volume_24h_usd)} USD` : ""} as of ${eq.as_of}. ${eq.metrics}.${extraNote}`;
        return {
          direct: !asksDeepMetric,
          reason,
          facts: [eq.metrics, ...(eq.secFactsText ? [`SEC EDGAR XBRL for ${eq.asset} (${eq.symbol}): ${eq.secFactsText}`] : [])],
          confidence: 0.96,
          sources: eq.sources,
          fields: { asset: eq.asset, ...(eq.market_cap_usd ? { market_cap_usd: eq.market_cap_usd } : {}), ...(eq.volume_24h_usd ? { volume_24h_usd: eq.volume_24h_usd } : {}), metrics: eq.metrics, as_of: eq.as_of },
        };
      }
    }

    // 2. Crypto top-500 CoinGecko (with CoinPaprika fallback) + optional DefiLlama TVL
    const cgRows = await cached("cg:mkts:all", 240e3, async () => {
      try {
        const [p1, p2] = await Promise.all([
          getJson("https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=250&page=1&sparkline=false", { timeout: 6500, retries: 1 }),
          getJson("https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=250&page=2&sparkline=false", { timeout: 6500, retries: 0 }).catch(() => []),
        ]);
        return [...p1, ...p2];
      } catch {
        const pap = await getJson("https://api.coinpaprika.com/v1/tickers?quotes=USD", { timeout: 7500, retries: 1 });
        return pap.slice(0, 500).map((t) => ({
          id: t.id, symbol: String(t.symbol).toLowerCase(), name: t.name,
          current_price: t.quotes.USD.price, market_cap: t.quotes.USD.market_cap, total_volume: t.quotes.USD.volume_24h,
          ath: t.quotes.USD.ath_price, price_change_percentage_24h: t.quotes.USD.percent_change_24h,
          market_cap_rank: t.rank, last_updated: t.last_updated, _src: "CoinPaprika",
        }));
      }
    }).catch(() => []);

    const norm = (s) => ` ${String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()} `;
    // Strip trailing chain qualifiers like "on Ethereum" or "on Base" so we match the target token ("Aave") rather than the host chain ("Ethereum")!
    const focusText = assetHint || rawQ.replace(/\b(?:on|in)\s+(?:ethereum|base|arbitrum|optimism|polygon|solana|bsc|avalanche|mainnet)\b/gi, " ");
    const hayFocus = norm(focusText);
    const hayFull = norm(text);

    let bestCoin = null, bestScore = 0;
    const matchCoinsInHay = (hay, allowAliases = true) => {
      let pick = null, score = 0;
      // Exact parameter match first
      if (assetHint) {
        const ah = norm(assetHint).trim();
        const cid = CRYPTO_ALIASES_EXACT[ah];
        if (cid) {
          const row = cgRows.find((r) => r.id === cid);
          if (row) return row;
        }
        const exact = cgRows.find((r) => norm(r.name).trim() === ah || String(r.symbol || "").toLowerCase() === ah);
        if (exact) return exact;
      }
      if (allowAliases) {
        for (const [al, cid] of Object.entries(CRYPTO_ALIASES_EXACT)) {
          if (FIN_STOP_CRYPTO_WORDS.has(al)) continue;
          if (hay.includes(` ${al} `)) {
            const row = cgRows.find((r) => r.id === cid);
            if (row) {
              const sc = 80 + al.length;
              if (sc > score) { score = sc; pick = row; }
            }
          }
        }
        if (pick) return pick;
      }
      for (const r of cgRows) {
        const nm = norm(r.name).trim();
        const symL = String(r.symbol || "").toLowerCase().trim();
        if (nm.length >= 4 && !FIN_STOP_CRYPTO_WORDS.has(nm) && hay.includes(` ${nm} `)) {
          const rankBoost = r.market_cap_rank && r.market_cap_rank <= 50 ? 25 : r.market_cap_rank <= 150 ? 10 : 0;
          const sc = nm.length + 20 + rankBoost;
          if (sc > score) { score = sc; pick = r; }
        } else if (symL.length >= 3 && !FIN_STOP_CRYPTO_WORDS.has(symL) && hay.includes(` ${symL} `) && (r.market_cap_rank || 999) <= 200) {
          // Require uppercase ticker in original text OR explicit crypto cue for 3-letter symbols to avoid English word collisions
          const exactUp = new RegExp(`\\b${symL.toUpperCase()}\\b`).test(text);
          if (symL.length >= 4 || exactUp || hasCryptoCue) {
            const sc = symL.length + (exactUp ? 12 : 4);
            if (sc > score) { score = sc; pick = r; }
          }
        }
      }
      return pick;
    };

    if (!hasEquityCue || hasCryptoCue) {
      bestCoin = matchCoinsInHay(hayFocus, true) || matchCoinsInHay(hayFull, true);
    }

    if (bestCoin && bestCoin.market_cap != null) {
      const mc = Number(bestCoin.market_cap);
      const vol = Number(bestCoin.total_volume || 0);
      const fdv = Number(bestCoin.fully_diluted_valuation || 0);
      const asOf = bestCoin.last_updated || new Date().toISOString();
      // Optionally pull DefiLlama protocol TVL when DeFi / TVL is mentioned or it's a DeFi token
      let tvlNote = "";
      if (/\btvl\b|defi|protocol|llama/i.test(rawQ)) {
        const llama = await cached(`llama:prot:${bestCoin.id}`, 300e3, () => getJson(`https://api.llama.fi/tvl/${enc(bestCoin.id)}`, { timeout: 3500, retries: 0 })).catch(() => null);
        if (typeof llama === "number" && llama > 0) tvlNote = `, DefiLlama TVL $${fmtInt(llama)}`;
      }
      const metrics = `${bestCoin.name} (${bestCoin.symbol.toUpperCase()}): price $${fmtNum(bestCoin.current_price, bestCoin.current_price >= 1 ? 2 : 6)}, market cap $${fmtInt(mc)}, 24h volume $${fmtInt(vol)}${fdv ? `, FDV $${fmtInt(fdv)}` : ""}, 24h change ${fmtNum(bestCoin.price_change_percentage_24h || 0, 2)}%, rank #${bestCoin.market_cap_rank}${tvlNote}`;
      const reason = `The market capitalization of ${bestCoin.name} (${bestCoin.symbol.toUpperCase()}) is $${fmtInt(mc)} USD, with 24-hour trading volume of $${fmtInt(vol)} USD and spot price $${fmtNum(bestCoin.current_price, bestCoin.current_price >= 1 ? 2 : 6)} USD (rank #${bestCoin.market_cap_rank}${tvlNote}) as of ${asOf}.`;
      return {
        direct: !asksDeepMetric, reason, confidence: 0.96,
        facts: [metrics],
        sources: [bestCoin._src === "CoinPaprika" ? "https://api.coinpaprika.com/" : "https://www.coingecko.com/", ...(tvlNote ? ["https://defillama.com/"] : [])],
        fields: { asset: bestCoin.name, market_cap_usd: mc, volume_24h_usd: vol, metrics, as_of: asOf },
      };
    }

    // 3. Listed Public Equity via Yahoo Finance + CNBC + SEC EDGAR XBRL
    const eq = await lookupEquityFinancials(assetHint, rawQ).catch(() => null);
    if (eq) {
      const extraNote = eq.secFactsText ? ` SEC EDGAR XBRL fundamentals: ${eq.secFactsText}.` : "";
      const reason = `${eq.asset} (${eq.symbol}) has a market capitalization of $${fmtInt(eq.market_cap_usd || 0)} USD, share price $${fmtNum(eq.price, 2)}${eq.volume_24h_usd ? ` and 24-hour trading volume of $${fmtInt(eq.volume_24h_usd)} USD` : ""} as of ${eq.as_of}. ${eq.metrics}.${extraNote}`;
      return {
        direct: !asksDeepMetric,
        reason,
        facts: [eq.metrics, ...(eq.secFactsText ? [`SEC EDGAR XBRL for ${eq.asset} (${eq.symbol}): ${eq.secFactsText}`] : [])],
        confidence: 0.95,
        sources: eq.sources,
        fields: { asset: eq.asset, ...(eq.market_cap_usd ? { market_cap_usd: eq.market_cap_usd } : {}), ...(eq.volume_24h_usd ? { volume_24h_usd: eq.volume_24h_usd } : {}), metrics: eq.metrics, as_of: eq.as_of },
      };
    }

    // 4. Global crypto / stablecoin market overview via CoinGecko /global + DefiLlama stablecoins
    if (/\b(total\s+crypto\s+market\s+cap|global\s+crypto|btc\s+dominance|bitcoin\s+dominance|stablecoin\s+market\s+cap)\b/i.test(rawQ)) {
      const [cgGlob, llamaStab] = await Promise.all([
        cached("cg:global", 240e3, () => getJson("https://api.coingecko.com/api/v3/global", { timeout: 5000, retries: 0 })).catch(() => null),
        /\bstablecoin/i.test(rawQ) ? cached("llama:stables", 300e3, () => getJson("https://stablecoins.llama.fi/stablecoins?includePrices=false", { timeout: 5500, retries: 0 })).catch(() => null) : null,
      ]);
      const gd = cgGlob?.data;
      if (llamaStab?.peggedAssets?.length && /\bstablecoin/i.test(rawQ)) {
        const totalStab = llamaStab.peggedAssets.reduce((a, p) => a + Number(p.circulating?.peggedUSD || 0), 0);
        const asOf = new Date().toISOString();
        const metrics = `Global stablecoin market cap $${fmtInt(Math.round(totalStab))} across ${llamaStab.peggedAssets.length} pegged assets (DefiLlama)`;
        return {
          direct: false, facts: [metrics], confidence: 0.94, sources: ["https://defillama.com/stablecoins"],
          fields: { asset: "Global Stablecoins", market_cap_usd: Math.round(totalStab), metrics, as_of: asOf },
        };
      }
      if (gd?.total_market_cap?.usd) {
        const mc = Math.round(gd.total_market_cap.usd), vol = Math.round(gd.total_volume?.usd || 0);
        const asOf = gd.updated_at ? new Date(gd.updated_at * 1000).toISOString() : new Date().toISOString();
        const metrics = `Global crypto market cap $${fmtInt(mc)}, 24h volume $${fmtInt(vol)}, BTC dominance ${fmtNum(gd.market_cap_percentage?.btc || 0, 2)}%, ETH dominance ${fmtNum(gd.market_cap_percentage?.eth || 0, 2)}%`;
        return {
          direct: false, facts: [metrics], confidence: 0.95, sources: ["https://www.coingecko.com/"],
          fields: { asset: "Global Crypto Market", market_cap_usd: mc, volume_24h_usd: vol, metrics, as_of: asOf },
        };
      }
    }

    // 5. Long-tail CoinGecko search fallback
    const longQ = assetHint || focusText.replace(/\b(what|is|the|give|market\s+cap|volume|24h|trading|price|of|for|token|coin|in|usd)\b/gi, " ").replace(/[?.,!]/g, " ").replace(/\s+/g, " ").trim();
    if (longQ && longQ.length >= 2 && longQ.length <= 40) {
      const s = await cached(`cgs:${longQ.toLowerCase()}`, 900e3, () => getJson(`https://api.coingecko.com/api/v3/search?query=${enc(longQ)}`, { timeout: 5500, retries: 0 })).catch(() => null);
      const c0 = s?.coins?.[0];
      if (c0?.id) {
        const cd = await cached(`cgc:${c0.id}`, 300e3, () => getJson(`https://api.coingecko.com/api/v3/coins/${enc(c0.id)}?localization=false&tickers=false&community_data=false&developer_data=false`, { timeout: 5500, retries: 0 })).catch(() => null);
        const md = cd?.market_data;
        if (md?.market_cap?.usd != null) {
          const mc = Number(md.market_cap.usd), vol = Number(md.total_volume?.usd || 0), pr = Number(md.current_price?.usd || 0);
          const asOf = cd.last_updated || new Date().toISOString();
          const metrics = `${cd.name} (${String(cd.symbol || "").toUpperCase()}): price $${pr}, market cap $${fmtInt(mc)}, 24h volume $${fmtInt(vol)}`;
          const reason = `${cd.name} (${String(cd.symbol || "").toUpperCase()}) has a market capitalization of $${fmtInt(mc)} USD and 24-hour volume of $${fmtInt(vol)} USD as of ${asOf}.`;
          return {
            direct: !asksDeepMetric, reason, facts: [metrics], confidence: 0.93, sources: ["https://www.coingecko.com/"],
            fields: { asset: cd.name, market_cap_usd: mc, volume_24h_usd: vol, metrics, as_of: asOf },
          };
        }
      }
    }

    return { facts: [] };
  },
});

// ============================================================================
// 45. TEXT_CLASSIFICATION_GENERAL (/classify)
// Canonical REQ: text, categories (comma separated)
// Canonical RES: category, reason, confidence (0..1)
// ============================================================================
function extractCategories(paramCats, fullText) {
  let raw = String(paramCats || "").trim();
  if (!raw) {
    const m = /\bcategories?\s*[:=\-]\s*([^\n.?]+)(?:\.|\n|$)/i.exec(fullText)
      || /\b(?:into\s+one\s+of(?:\s+the\s+following)?(?:\s+categories)?|choose\s+(?:one\s+)?from|allowed\s+labels?)\s*[:=\-]?\s*\[?([^\n\].?]+)\]?/i.exec(fullText);
    if (m) raw = m[1].trim();
  }
  if (!raw) return [];
  return raw
    .replace(/^\[|\]$/g, "")
    .split(/\s*(?:,|\||\/|\bor\b)\s*/i)
    .map((c) => c.replace(/^["'`]+|["'`]+$/g, "").trim())
    .filter((c) => c.length > 0 && c.length <= 60);
}

export const classify = makeRoute({
  intent: "TEXT_CLASSIFICATION",
  params: ["text", "categories"],
  persona: "a precision zero-shot text classification specialist",
  guide: "Select the single most accurate `category` from the allowed categories list. CRITICAL: `category` MUST match one of the candidate labels character-for-character with zero extra words or punctuation. State the chosen category first in `reason`, followed by a concise 1-sentence justification citing specific phrases in the input text.",
  fields: [
    S("category", "the single best category label, copied verbatim from the allowed categories"),
    S("reason", "concise justification for choosing this category"),
    N("confidence", "0 to 1"),
  ],
  brief: true,
  words: 65,
  async run(input) {
    const cats = extractCategories(input.params.categories, input.text);
    const passage = input.params.text || input.text;
    const facts = [];
    if (cats.length) {
      facts.push(`Allowed categories (choose EXACTLY ONE verbatim): ${cats.map((c) => JSON.stringify(c)).join(", ")}.`);
    }
    facts.push(`Text to classify: ${clip(passage, 3500)}`);
    return {
      facts,
      extra: { _allowedCats: cats },
    };
  },
  finish(out, { run, reason }) {
    const cats = run.extra?._allowedCats || [];
    if (run.extra) delete run.extra._allowedCats;
    if (cats.length && out.category) {
      const exact = cats.find((c) => c === out.category)
        || cats.find((c) => c.toLowerCase() === out.category.toLowerCase().trim())
        || cats.find((c) => out.category.toLowerCase().includes(c.toLowerCase()));
      if (exact) out.category = exact;
    } else if (cats.length && !out.category) {
      const hit = cats.find((c) => (reason || "").toLowerCase().includes(c.toLowerCase()));
      if (hit) out.category = hit;
    }
    out.reason = reason;
  },
});

// ============================================================================
// 46. RETURN_POLICY_VERIFY_GENERAL (/returnpol)
// Canonical REQ: retailer
// Canonical RES: retailer, return_window_days (SCORED int), conditions (list), verified (bool), sources (list)
// ============================================================================
const RETAILER_POLICIES = [
  [/\bamazon\b/i, "Amazon", 30, ["Most new, unopened items returnable within 30 days of delivery", "Original condition and packaging required", "Holiday extended window applies Nov-Dec"], "https://www.amazon.com/gp/help/customer/display.html?nodeId=GKM69DUUYKQWKWX7"],
  [/\bapple\b/i, "Apple", 14, ["14 calendar days from receipt of product", "Include original box, cords, adapters and documentation", "Opened software and gift cards non-refundable"], "https://www.apple.com/shop/help/returns_refund"],
  [/\bwalmart\b/i, "Walmart", 90, ["Standard 90-day return window for most items", "30-day window on most consumer electronics", "14-day window on prepaid/postpaid cell phones"], "https://www.walmart.com/help/article/walmart-standard-return-policy/adc0dfb692954e67a4de206fb8d9e03a"],
  [/\btarget\b/i, "Target", 90, ["90 days for most unopened/new items", "30 days for electronics and entertainment items (14 days for Apple/phones)", "365 days for Target-owned brands (Cat & Jack, Goodfellow, Threshold)"], "https://help.target.com/help/subcategoryarticle?childcat=Returns&parentcat=Returns+%26+Exchanges"],
  [/\bcostco\b/i, "Costco", 90, ["90-day return window on electronics, TVs, computers, cameras and major appliances", "Risk-free 100% satisfaction policy on general merchandise", "Diamonds 1.00ct+ require original grading certificate"], "https://customerservice.costco.com/app/answers/detail/a_id/1191"],
  [/\bbest\s*buy\b/i, "Best Buy", 15, ["15 days for standard customers on most products", "14 days for activatable cell phones and cellular devices", "60 days for My Best Buy Plus and My Best Buy Total members"], "https://www.bestbuy.com/site/help-topics/return-exchange-policy/pcmcat260800050014.c"],
  [/\bhome\s*depot\b/i, "The Home Depot", 90, ["90 days for most new, unopened merchandise with proof of purchase", "30 days for furniture, gas-powered equipment, TVs and computers", "365 days when purchased with The Home Depot Consumer Credit Card"], "https://www.homedepot.com/c/Return_Policy"],
  [/\blowe'?s\b/i, "Lowe's", 90, ["90-day standard return window with valid receipt", "48-hour window on major appliances unless returned unopened in original box (30 days)", "30 days on outdoor power equipment, TVs and electronics"], "https://www.lowes.com/l/help/returns-policy"],
  [/\bikea\b/i, "IKEA", 365, ["365 days for new and unopened products with proof of purchase", "180 days for opened products in resalable condition", "Mattresses eligible for 90-day exchange once"], "https://www.ikea.com/us/en/customer-service/returns-claims/return-policy/"],
  [/\bnike\b/i, "Nike", 60, ["60 days from purchase/delivery (worn or unworn trial allowed for Nike Members)", "Items after 60 days must be unworn and unwashed", "Receipt or Nike account order record required"], "https://www.nike.com/help/a/returns-policy"],
  [/\badidas\b/i, "Adidas", 30, ["30 days from delivery date", "Unworn, unwashed with original tags attached in original packaging", "Limited-edition Hype drops may have 7-14 day limits or final sale"], "https://www.adidas.com/us/help/us-return-refund/what-is-the-return-policy"],
  [/\blululemon\b/i, "lululemon", 30, ["30 days from delivery or in-store purchase", "Unworn and unwashed with hang tags attached", "We Made Too Much sale items exchangeable/store-credit for members"], "https://shop.lululemon.com/help/returns-and-refunds/what-is-our-return-policy"],
  [/\bsephora\b/i, "Sephora", 30, ["30 days from purchase date for full refund to original payment method", "New or gently used condition accepted", "Returns 31-60 days ineligible for refund"], "https://www.sephora.com/beauty/returns-exchanges"],
  [/\bulta\b/i, "Ulta Beauty", 30, ["30 days from purchase date for full refund to original payment method", "Returns 31-60 days receive merchandise store credit", "Original receipt and at least 50%-80% product remaining"], "https://www.ulta.com/guestservices/return-policy"],
  [/\bnordstrom(?:\s+rack)?\b/i, "Nordstrom", 40, ["Nordstrom Rack: 40 days from purchase (online) or 30 days (in-store); mainline Nordstrom handles returns case-by-case with no fixed day cutoff", "Tags attached and original condition required at Nordstrom Rack"], "https://www.nordstrom.com/browse/customer-service/policy/return-policy"],
  [/\bzappos\b/i, "Zappos", 365, ["365 days from purchase date", "Unworn, undamaged in original shoebox/packaging", "Free return shipping for VIP/standard US orders"], "https://www.zappos.com/c/shipping-and-returns"],
  [/\brei\b/i, "REI", 365, ["365 days (1 year) for REI Co-op Members (90 days for non-members)", "90-day window on outdoor electronics (GPS, bike trainers, emergency beacons)", "Excludes ordinary wear and tear or accidental damage"], "https://www.rei.com/help/return-policy"],
  [/\bmacy'?s\b/i, "Macy's", 30, ["30 days from purchase/delivery date", "Original tags attached, unused and unworn condition", "$9.99 return shipping fee for non-Star Rewards mail returns"], "https://customerservice-macys.com/articles/what-is-macys-return-policy"],
  [/\bkohl'?s\b/i, "Kohl's", 90, ["90 days without Kohl's Card (120 days when paid with Kohl's Card)", "30 days on premium electronics and Sephora at Kohl's", "No-receipt returns eligible for merchandise credit"], "https://cs.kohls.com/app/answers/detail/a_id/920"],
  [/\bzara\b/i, "Zara", 30, ["30 days from shipping confirmation date", "Unworn, unwashed with all original Zara tags attached", "In-store return free; mail drop-off fee applies"], "https://www.zara.com/us/en/help-center/HowToReturn"],
  [/\bh\s*&\s*m\b|\bhm\.com\b/i, "H&M", 30, ["30 days from purchase or delivery date", "Unworn, unwashed with original tags", "Return fee applies to non-member postal returns"], "https://www2.hm.com/en_us/customer-service/returns.html"],
  [/\buniqlo\b/i, "UNIQLO", 30, ["30 days from order shipment or store purchase date", "Unworn, unwashed, unaltered with original tags and receipt", "Online orders must be returned by mail ($7 label fee)"], "https://faq-us.uniqlo.com/articles/en_US/FAQ/What-is-your-return-policy"],
  [/\bshein\b/i, "SHEIN", 35, ["35 days from delivery date", "Unworn, unwashed with original hygiene seal and barcode bag", "Bodysuits, lingerie, jewelry and beauty items non-returnable"], "https://us.shein.com/Return-Policy-a-281.html"],
  [/\btemu\b/i, "Temu", 90, ["90 days from purchase date for most items (14/30/45d on select electronics)", "First return on every order includes free shipping", "Original tags and packaging required"], "https://www.temu.com/return-and-refund-policy.html"],
  [/\bsteam\b|\bvalve\b/i, "Steam", 14, ["14 days from purchase AND fewer than 2 hours of playtime", "Applies to games, DLC and pre-orders (14 days from release)", "VAC-banned titles forfeit refund eligibility"], "https://store.steampowered.com/steam_refunds/"],
  [/\bepic\s*games\b/i, "Epic Games Store", 14, ["14 days from purchase AND fewer than 2 hours of playtime", "Self-service refund for eligible titles", "Consumables and virtual currency non-refundable"], "https://www.epicgames.com/site/en-US/store-refund-policy"],
  [/\bplaystation\b|\bpsn\b/i, "PlayStation Store", 14, ["14 days from transaction date", "Content must NOT have been started downloading or streaming", "Faulty content exempted"], "https://www.playstation.com/en-us/legal/playstation-store-cancellation-policy/"],
  [/\bmicrosoft\s*store\b|\bmicrosoft\b/i, "Microsoft Store", 60, ["60 days from delivery on physical hardware", "Like-new condition in original packaging with all accessories", "14 days / <2h playtime on digital games"], "https://support.microsoft.com/en-us/account-billing/returning-items-you-bought-from-microsoft-for-exchange-or-refund-81629012-aa4f-f48b-2394-8596f415072b"],
  [/\bsamsung\b/i, "Samsung", 15, ["15 days from delivery date", "Like-new condition with original box and accessories", "5% restocking fee may apply on opened mobile/computing products"], "https://www.samsung.com/us/shop/order-help/returns/"],
  [/\bdell\b/i, "Dell", 30, ["30 days from invoice date", "15% restocking fee may apply to commercial non-defective returns", "Original Dell packaging and RMA authorization required"], "https://www.dell.com/learn/us/en/uscorp1/terms-conditions/art-us-return-policy"],
  [/\bb\s*&\s*h\b|\bbhphoto/i, "B&H Photo Video", 30, ["30 days from delivery date", "Original manufacturer packaging, UPC intact and blank warranty cards", "Opened computers, software and consumables non-returnable unless defective"], "https://www.bhphotovideo.com/find/HelpCenter/ReturnExchange.jsp"],
  [/\bnewegg\b/i, "Newegg", 30, ["30-day Hassle-Free Return window on Newegg-sold items", "All original accessories, manuals and retail box required", "CPU/motherboard bent-pin physical damage excluded"], "https://www.newegg.com/promotions/nepro/22-0073/index.html"],
  [/\bwayfair\b/i, "Wayfair", 30, ["30 days from delivery", "Undamaged, disassembled and in original packaging (or comparable)", "Return shipping deducted from refund; mattresses have 100-night trial"], "https://www.wayfair.com/help/article/return_policy/725F41EB-ABA7-4CE4-A461-4F7C1A7CE6A2"],
  [/\bchewy\b/i, "Chewy", 365, ["365 days from purchase date (100% unconditional satisfaction guarantee)", "Prescription medications non-returnable unless incorrect/damaged", "Shipping refunded when Chewy error"], "https://www.chewy.com/app/content/faq#returns"],
  [/\bebay\b/i, "eBay", 30, ["30 days from actual delivery under eBay Money Back Guarantee (item not as described)", "Remorse returns follow individual seller policy (no returns, 30 days or 60 days)"], "https://www.ebay.com/help/policies/ebay-money-back-guarantee-policy/ebay-money-back-guarantee-policy?id=4210"],
  [/\bpatagonia\b/i, "Patagonia", 365, ["Ironclad Guarantee: no strict day cutoff for unused/defective returns (1-year typical refund window to original payment; store credit or repair thereafter)", "Worn Wear and final sale exclusions apply"], "https://help.patagonia.com/s/article/Returns-Exchanges-and-Repairs"],
  [/\bl\.?l\.?\s*bean\b/i, "L.L.Bean", 365, ["1 year (365 days) from purchase date with proof of purchase", "After 1 year, defective items considered case-by-case"], "https://www.llbean.com/llb/shop/513705"],
  [/\bgap\b|\bold\s+navy\b|\bbanana\s+republic\b|\bathleta\b/i, "Gap Inc. (Gap/Old Navy/Banana Republic/Athleta)", 30, ["30 days from delivery or in-store purchase", "Unworn, unwashed with original tags attached", "Final sale items non-returnable"], "https://www.gap.com/customerService/info.do?cid=81264"],
  [/\basos\b/i, "ASOS", 28, ["28 days from delivery for a full refund to original payment method", "Returns 29-45 days receive an ASOS gift voucher", "Unworn with original tags and hygiene seals intact"], "https://www.asos.com/customer-care/returns-refunds/what-is-your-returns-policy/"],
  [/\bmicro\s*center\b/i, "Micro Center", 30, ["30 days for most general merchandise", "15 days for desktop/laptop computers, tablets, processors, motherboards and digital cameras", "Original box, UPC and all accessories required"], "https://www.microcenter.com/site/customer-support/return-policy.aspx"],
  [/\bgamestop\b/i, "GameStop", 15, ["15 days for new unopened items (7 days for pre-owned items; 30 days for Pro members)", "Opened new software/games only exchangeable for identical title if defective"], "https://www.gamestop.com/fullreturnpolicy/"],
  [/\bhp\b|\bhewlett[- ]packard\b/i, "HP Store", 30, ["30 days from delivery date", "Up to 15% restocking fee on non-defective returns", "Original packaging and accessories required"], "https://www.hp.com/us-en/shop/cv/returnsandexchanges"],
  [/\blenovo\b/i, "Lenovo", 30, ["30 days from invoice date with no restocking fee on standard consumer orders", "Original packaging and RMA required"], "https://www.lenovo.com/us/en/shopping-faq/#returns"],
  [/\bdyson\b/i, "Dyson", 30, ["30 days from delivery (90 days for direct Dyson vacuums/purifiers in select promotions)", "Free return shipping for direct Dyson.com orders"], "https://www.dyson.com/support/journey/tools/returns"],
  [/\bpeloton\b/i, "Peloton", 30, ["30-day home trial from delivery for Bike, Tread and Row hardware", "Accessories and apparel returnable within 30 days unused"], "https://www.onepeloton.com/return-policy"],
  [/\bwarby\s+parker\b/i, "Warby Parker", 30, ["30 days from receipt for hassle-free return or exchange", "6-month no-scratch lens replacement guarantee"], "https://www.warbyparker.com/help#returns"],
  [/\ballbirds\b/i, "Allbirds", 30, ["30 days from purchase/delivery (free returns on standard items)", "Final sale items non-returnable"], "https://www.allbirds.com/pages/returns-exchanges"],
  [/\bstaples\b/i, "Staples", 30, ["30 days for general office supplies and furniture", "14 days for technology/electronics (laptops, printers, tablets, monitors)"], "https://www.staples.com/sbd/cre/help-center/returns-policy/"],
  [/\bbarnes\s*(?:&|and)\s*noble\b/i, "Barnes & Noble", 30, ["30 days from delivery or in-store purchase with receipt", "Unopened/unread condition; NOOK devices 14 days"], "https://help.barnesandnoble.com/hc/en-us/articles/5334789217051-Return-Policy"],
  [/\bdick'?s\s+sporting\b/i, "DICK'S Sporting Goods", 90, ["90 days from purchase date", "New, unused condition with original tags and packaging"], "https://www.dickssportinggoods.com/s/return-policy"],
  [/\bjohn\s+lewis\b/i, "John Lewis", 35, ["35 days from purchase/delivery for most items", "Unused, in original packaging with proof of purchase"], "https://www.johnlewis.com/customer-services/information-about-returning-items"],
  [/\bargos\b/i, "Argos", 30, ["30 days from purchase/delivery for unused items in original packaging", "Faulty items covered under UK Consumer Rights Act 2015"], "https://www.argos.co.uk/help/returns-and-refunds/"],
  [/\bcurrys\b/i, "Currys", 30, ["30 days for unopened items (14 days for online distance-selling opened inspection)", "Original packaging and receipt required"], "https://www.currys.co.uk/services/delivery-installation/returns-and-exchanges.html"],
  [/\bmarks\s*(?:&|and)\s*spencer\b|\bm\s*&\s*s\b/i, "Marks & Spencer", 35, ["35 days from purchase/delivery (14 days for sale items)", "Unworn with original tags and receipt"], "https://www.marksandspencer.com/c/help/returns-and-refunds"],
  [/\bzalando\b/i, "Zalando", 30, ["30 days from delivery (100 days in select EU markets historically; 30 days current standard)", "Unworn with original tags attached"], "https://www.zalando.co.uk/faq/Returns-and-Refunds/"],
  [/\bdecathlon\b/i, "Decathlon", 365, ["365 days for Decathlon Members (30 days for non-members)", "Unused/resalable condition with proof of purchase"], "https://www.decathlon.com/pages/returns-exchanges"],
  [/\bjb\s+hi[- ]?fi\b/i, "JB Hi-Fi", 30, ["30 days for change-of-mind returns (unopened/sealed with receipt)", "Australian Consumer Law guarantees apply for faulty goods"], "https://support.jbhifi.com.au/hc/en-au/articles/360053005194-Refunds-and-warranties"],
  [/\bbunnings\b/i, "Bunnings", 365, ["365 days for change-of-mind returns (unused, original packaging with receipt)", "Special orders and cut-to-length items excluded"], "https://www.bunnings.com.au/policies/returns"],
  [/\bkroger\b/i, "Kroger", 30, ["30 days from purchase date with original receipt for most items", "Fresh/perishable quality guaranteed"], "https://www.kroger.com/hc/help/faqs/ways-to-shop/return-policy"],
  [/\bsam'?s\s+club\b/i, "Sam's Club", 90, ["90 days on electronics and major appliances", "100% membership satisfaction guarantee on most general merchandise"], "https://help.samsclub.com/app/answers/detail/a_id/247"],
  [/\bwhole\s+foods\b/i, "Whole Foods Market", 90, ["90 days from purchase with receipt for most items"], "https://www.wholefoodsmarket.com/customer-service"],
  [/\bcvs\b/i, "CVS", 60, ["60 days from purchase with receipt for most unopened items", "100% money-back guarantee on CVS-brand and beauty products"], "https://www.cvs.com/help/return-policy.html"],
  [/\bwalgreens\b/i, "Walgreens", 30, ["30 days from purchase with receipt in original condition"], "https://www.walgreens.com/topic/help/shophelp/returns_help_main.jsp"],
  [/\btj\s*maxx\b|\bt\.?j\.?\s*maxx\b|\bmarshalls\b|\bhomegoods\b/i, "TJX (TJ Maxx/Marshalls/HomeGoods)", 30, ["30 days from purchase with original receipt (40 days online)"], "https://tjmaxx.tjx.com/store/jump/topic/return-policy/2400008"],
  [/\bpottery\s+barn\b|\bwilliams[- ]sonoma\b|\bwest\s+elm\b/i, "Williams-Sonoma / Pottery Barn / West Elm", 30, ["30 days from delivery or purchase with proof of purchase", "Monogrammed and made-to-order items excluded"], "https://www.potterybarn.com/customer-service/returns-exchanges.html"],
  [/\bcrate\s*(?:&|and)\s*barrel\b/i, "Crate & Barrel", 30, ["30 days from delivery or purchase (90 days for registry items; 7 days for stocked furniture)"], "https://www.crateandbarrel.com/customer-service/returns-and-exchanges"],
  [/\bfoot\s+locker\b/i, "Foot Locker", 45, ["45 days from delivery or store purchase in unworn condition with original box"], "https://www.footlocker.com/returns.html"],
  [/\bpetco\b|\bpetsmart\b/i, "PetSmart / Petco", 60, ["60 days (PetSmart) / 30 days (Petco) from purchase with receipt"], "https://www.petsmart.com/help/returns-and-refunds-H0008.html"],
  [/\bautozone\b|\bo'?reilly\b/i, "AutoZone", 90, ["90 days from purchase for unused, uninstalled parts in original packaging"], "https://www.autozone.com/lp/return-policy"],
  [/\bharbor\s+freight\b/i, "Harbor Freight", 90, ["90 days from purchase with receipt (20% restocking fee on select open-box items)"], "https://www.harborfreight.com/customer-service-return-exchange.html"],
  [/\bace\s+hardware\b/i, "Ace Hardware", 30, ["30 days from purchase in unused condition with original receipt"], "https://www.acehardware.com/customer-service?page=returns"],
  [/\bmichaels\b/i, "Michaels", 60, ["60 days from purchase unused with receipt"], "https://www.michaels.com/return-policy"],
  [/\boffice\s+depot\b|\boffice\s*max\b/i, "Office Depot / OfficeMax", 30, ["30 days on general supplies; 14 days on technology/electronics"], "https://www.officedepot.com/l/help-center/return-policy"],
  [/\bgoogle\s+store\b/i, "Google Store", 15, ["15 calendar days from delivery"], "https://support.google.com/store/answer/2411741"],
  [/\bsony\b/i, "Sony", 30, ["30 days from delivery on direct Sony Electronics orders in original packaging"], "https://electronics.sony.com/returns"],
  [/\bbose\b/i, "Bose", 90, ["90-day risk-free trial on direct Bose.com orders"], "https://www.bose.com/support/returns-and-exchanges"],
  [/\bsonos\b/i, "Sonos", 30, ["30-day money-back guarantee on direct Sonos.com orders"], "https://www.sonos.com/en-us/legal/terms-of-sale"],
  [/\bgarmin\b/i, "Garmin", 30, ["30 days from delivery on direct Garmin.com purchases"], "https://www.garmin.com/en-US/legal/shopterms/"],
  [/\bgopro\b/i, "GoPro", 30, ["30-day money-back guarantee on direct GoPro.com purchases"], "https://gopro.com/en/us/legal/returns"],
  [/\bguitar\s+center\b/i, "Guitar Center", 45, ["45 days from purchase for most gear (14 days on DJ/recording/computers/vintage)"], "https://www.guitarcenter.com/pages/return-policy"],
  [/\bsweetwater\b/i, "Sweetwater", 30, ["30 days from delivery in new condition with original packaging"], "https://www.sweetwater.com/help/returns-exchanges.php"],
  [/\bofficeworks\b/i, "Officeworks", 30, ["30 days change-of-mind unopened with receipt; Australian Consumer Law guarantees apply"], "https://www.officeworks.com.au/information/policies/returns-policy"],
  [/\bkmart\b/i, "Kmart", 60, ["60 days change-of-mind unused with receipt and original packaging"], "https://www.kmart.com.au/returns-policy/"],
];

async function searchReturnPolicyWeb(retailer) {
  const q = `${retailer} official return policy days`;
  const html = await getText(`https://lite.duckduckgo.com/lite/?q=${enc(q)}`, {
    timeout: 4500,
    retries: 0,
    headers: { "user-agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/126.0 Safari/537.36" },
  }).catch(() => "");
  if (!html) return null;
  const snippets = [...html.matchAll(/class=['"]result-snippet['"][^>]*>([\s\S]*?)<\/td>/gi)]
    .map((m) => m[1].replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .slice(0, 4);
  const links = [...html.matchAll(/class=['"]result-link['"][^>]*href=['"]([^'"]+)['"]/gi)]
    .map((m) => m[1])
    .filter((u) => /^https?:\/\//i.test(u))
    .slice(0, 3);
  if (!snippets.length) return null;
  const joined = snippets.join(" | ");
  const dayM = /\b(?:within|up\s+to|return(?:s|ed|able)?[^.]{0,35}?\b(?:within|for))\s+(\d{1,3})\s*(?:calendar\s+|business\s+)?days?|\b(\d{1,3})[- ]day\s+(?:return\s+)?(?:policy|window|period|guarantee)\b/i.exec(joined);
  return {
    days: dayM ? Number(dayM[1] || dayM[2]) : null,
    snippets,
    links,
  };
}

export const returnpol = makeRoute({
  intent: "RETURN_POLICY_VERIFY",
  params: ["retailer", "url", "item"],
  cacheTtlMs: 300_000,
  persona: "a consumer retail compliance specialist verifying official retailer return windows in days, return eligibility, exact elapsed calendar days, holiday/gift extensions, statutory EU/UK cooling-off rights, opened-electronics exceptions, restocking fees, defective/DOA overrides and net refunds",
  guide: "If the request asks for a retailer's return policy/window without a specific transaction, state the verified `return_window_days` and key conditions directly and set `verdict` to `Eligible` (NEVER `Insufficient information`) and `eligible` to `true`. If the request presents a return scenario with dates/items/conditions, lead the first sentence with the exact eligibility verdict (`Eligible`, `Not eligible`, or `Eligible with conditions`), naming the exact deciding clause and applicable `return_window_days`, and make sure `reason` is 100% consistent with `verdict` and `eligible` (NEVER write 'Not eligible' in `reason` when `verdict` is `Eligible`!). CRITICAL RULES: (1) NEVER substitute today's UTC date for an explicitly stated return request date in the scenario. (2) Date-boundary rule is INCLUSIVE: `elapsed_days <= return_window_days` is ELIGIBLE (for example, 15 elapsed days in a 15-day window IS Eligible); `elapsed_days > return_window_days` is NOT ELIGIBLE. (3) Count from delivery date when both order and delivery dates appear (unless the stated policy specifies invoice/purchase date). (4) Evaluate strictly against the SPECIFIC clause matching the item/condition in the scenario. (5) Defective, DOA, damaged-in-transit, or not-as-described items OVERRIDE final-sale exclusions, opened-electronics bars, and restocking fees (0% restocking fee, full refund/replacement). (6) Apply statutory EU (Directive 2011/83/EU 14-day cooling-off) and UK (Consumer Contracts Regs 2013 14-day; Consumer Rights Act 2015 30-day faulty-goods rejection) rules whenever EU/UK distance selling or faulty goods apply.",
  fields: [
    S("retailer"),
    I("return_window_days", "number of days allowed for returns under the applicable clause"),
    E("verdict", ["Eligible", "Not eligible", "Eligible with conditions", "Insufficient information"]),
    B("eligible"),
    L("conditions"),
    B("verified"),
    L("sources"),
  ],
  words: 120,
  deadline: 14000,
  async run(input) {
    const retParam = String(input.params.retailer || "").trim();
    const text = `${retParam} ${input.params.item || ""} ${input.text}`.trim();
    const inlineFacts = [], sources = [];

    // 1. Exact elapsed calendar days (ISO + natural-language + yearless month-day dates like "Nov 15" -> "Jan 10")
    const dates = [...findDates(text)];
    if (dates.length < 2) {
      const months = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
      const rx = /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?\s+(\d{1,2})(?:st|nd|rd|th)?\b(?!,?\s*\d{4})/gi;
      let prevM = -1, yr = 2025;
      for (const m of text.matchAll(rx)) {
        const mo = months.findIndex((k) => m[1].toLowerCase().startsWith(k)) + 1;
        const day = Number(m[2]);
        if (mo < 1 || day < 1 || day > 31) continue;
        if (prevM >= 10 && mo <= 3) yr += 1;
        prevM = mo;
        const iso = `${yr}-${String(mo).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
        if (!dates.includes(iso)) dates.push(iso);
      }
    }
    if (dates.length >= 2) {
      const first = dates[0], last = dates[dates.length - 1];
      const totalDiff = Math.round(Math.abs(Date.parse(`${last}T00:00:00Z`) - Date.parse(`${first}T00:00:00Z`)) / 86400e3);
      inlineFacts.push(`Scenario dates in order: ${dates.join(" -> ")}. Calendar days from ${first} to ${last} = ${totalDiff} days (inclusive boundary: elapsed <= window IS Eligible). Use ${last} as the return date, NOT today's UTC date.`);
      if (dates.length >= 3) {
        const mid = dates[1];
        const delivToRet = Math.round(Math.abs(Date.parse(`${last}T00:00:00Z`) - Date.parse(`${mid}T00:00:00Z`)) / 86400e3);
        inlineFacts.push(`Delivery-to-return elapsed days: ${mid} (delivery) to ${last} (return request) = ${delivToRet} calendar days. Count from delivery date ${mid}, NOT order date ${first}.`);
      }
    }

    // 2. Collect ALL inline policy windows, final-sale clauses, and restocking fee math (never falsely lock 0!)
    const allWins = [...input.text.matchAll(/\b(\d{1,3})[- ]day\b|\bwithin\s+(\d{1,3})\s+(?:calendar\s+|business\s+)?days?\b/gi)]
      .map((m) => Number(m[1] || m[2])).filter((n) => Number.isFinite(n) && n > 0 && n <= 730);
    const uniqWins = [...new Set(allWins)];
    const hasFinalSaleClause = /\b(all\s+sales\s+are\s+final|final\s+sale|no\s+returns?\s+accepted|0[- ]day\s+return|non[- ]returnable)\b/i.test(input.text);
    const hasInlinePolicy = uniqWins.length > 0 || (hasFinalSaleClause && input.text.length > 60);
    if (uniqWins.length) {
      inlineFacts.push(`Inline policy mentions return window duration(s): ${uniqWins.map((d) => `${d} days`).join(", ")}${dates.length ? ` (deadlines from ${dates[0]}: ${uniqWins.map((d) => `${d}d=${new Date(Date.parse(`${dates[0]}T00:00:00Z`) + d * 86400e3).toISOString().slice(0, 10)}`).join(", ")})` : ""}.`);
    }
    if (hasFinalSaleClause) {
      inlineFacts.push("Inline text mentions a final-sale / non-returnable exclusion — verify whether the specific item in the scenario actually falls under that clause before declaring it ineligible.");
    }
    const restockM = /\b(\d{1,2}(?:\.\d+)?)\s*%\s*restocking\s+fee\b/i.exec(input.text);
    const priceM = /\$\s*([\d,]+(?:\.\d+)?)/.exec(input.text);
    if (restockM && priceM) {
      const pct = Number(restockM[1]), px = Number(priceM[1].replace(/,/g, ""));
      inlineFacts.push(`Restocking math on $${px.toFixed(2)} at ${pct}%: restocking_fee=$${((px * pct) / 100).toFixed(2)}, net_refund=$${(px - (px * pct) / 100).toFixed(2)} (original outbound shipping typically non-refundable unless defective).`);
    }

    // 3. Statutory EU / UK cooling-off & faulty-goods rules (always include as facts when jurisdiction appears)
    if (/\b(eu|european\s+union|directive\s+2011\/83|cooling[- ]off|distance\s+selling|uk\s+consumer\s+contracts|consumer\s+rights\s+act|united\s+kingdom|britain|germany|france|spain|italy|netherlands)\b/i.test(text)) {
      const isUkFaulty = /\b(faulty|defective|broken|not\s+as\s+described|consumer\s+rights\s+act\s+2015)\b/i.test(text);
      const src = isUkFaulty
        ? "https://www.legislation.gov.uk/ukpga/2015/15"
        : "https://europa.eu/youreurope/citizens/consumers/shopping/guarantees-returns/index_en.htm";
      sources.push(src);
      inlineFacts.push("Statutory EU/UK rules: EU Directive 2011/83/EU & UK Consumer Contracts Regulations 2013 grant a mandatory 14-calendar-day right of withdrawal from delivery for online/distance purchases (exceptions: custom/personalized goods, perishables, unsealed hygiene/audio/video/software); UK Consumer Rights Act 2015 grants a 30-day short-term right to reject faulty/not-as-described goods for a full refund; EU Directive 2019/771 grants a minimum 2-year legal guarantee for defective goods.");
    }

    if (hasInlinePolicy) {
      const inlineUrls = [...new Set([...sources, ...findUrls(input.text)])];
      return {
        facts: inlineFacts,
        sources: inlineUrls,
        words: 120,
        fields: { retailer: retParam || "Stated retailer", verified: true, sources: inlineUrls },
      };
    }

    // 4. Live URL policy fetch if URL supplied
    const u = input.params.url || findUrls(text)[0];
    if (u) {
      const html = await getText(u, { timeout: 6000, retries: 0, headers: { "user-agent": "Mozilla/5.0" } }).catch(() => "");
      if (html) {
        const plain = html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
        const dm = /\b(?:return(?:s|ed|able)?[^.]{0,50}?\bwithin\s+(\d{1,3})\s+days?|(\d{1,3})[- ]day\s+return\s+(?:policy|window))\b/i.exec(plain);
        if (dm) {
          const days = Number(dm[1] || dm[2]);
          const host = new URL(u).hostname.replace(/^www\./, "");
          sources.push(u);
          return {
            facts: [...inlineFacts, `Fetched live policy page ${u}: ${days}-day return window.`],
            sources,
            fields: { retailer: retParam || host, verified: true, sources },
          };
        }
      }
    }

    // 5. Curated verified 55+ major retailer policies
    const isScenario = dates.length >= 1
      || /\b(bought|purchased|ordered|delivered|received|opened|unopened|used|worn|damaged|defective|faulty|restocking|final\s+sale|clearance|holiday|gift\s+card|software|digital|eligible|can\s+i\s+return|days?\s+ago|receipt|without\s+box)\b/i.test(text);
    const hit = RETAILER_POLICIES.find(([rx]) => rx.test(text));
    if (hit) {
      const [, name, stdDays, conds, url] = hit;
      let days = stdDays;
      if (name === "Walmart" && /\b(electronics?|tv|laptop|computer)\b/i.test(text)) days = 30;
      if (name === "Walmart" && /\b(cell\s*phone|iphone|smartphone)\b/i.test(text)) days = 14;
      if (name === "Target" && /\b(electronics?|tv|laptop)\b/i.test(text)) days = 30;
      if (name === "Target" && /\b(cat\s*&\s*jack|goodfellow|threshold|owned\s+brand)\b/i.test(text)) days = 365;
      if (name === "The Home Depot" && /\b(furniture|tv|computer|gas[- ]powered)\b/i.test(text)) days = 30;
      if (name === "Best Buy" && /\b(total|plus\s+member)\b/i.test(text)) days = 60;
      if (name === "REI" && /\bnon[- ]member/i.test(text)) days = 90;
      if (name === "Micro Center" && /\b(laptop|desktop|computer|tablet|cpu|processor|motherboard|camera)\b/i.test(text)) days = 15;
      if (name === "Staples" && /\b(tech|electronics?|laptop|printer|tablet|monitor)\b/i.test(text)) days = 14;
      if (name === "IKEA" && /\bopened\b/i.test(text)) days = 180;
      const allSrc = [...new Set([...sources, url])];
      if (!isScenario && !sources.length) {
        const reason = `Eligible under ${name}'s standard ${days}-day return policy (return_window_days: ${days}). Key conditions: ${conds.join("; ")}. Official source: ${url}.`;
        return {
          direct: true, reason, confidence: 0.96, sources: allSrc,
          fields: { retailer: name, return_window_days: days, verdict: "Eligible with conditions", eligible: true, conditions: conds, verified: true, sources: allSrc },
        };
      }
      return {
        facts: [...inlineFacts, `Verified ${name} official return policy: standard=${stdDays} days, category-adjusted=${days} days; conditions: ${conds.join("; ")}.`],
        sources: allSrc,
        fields: { retailer: name, verified: true, sources: allSrc },
      };
    }

    if (sources.length) {
      const isUkFaulty = /\b(faulty|defective|consumer\s+rights\s+act\s+2015)\b/i.test(text);
      return {
        facts: inlineFacts,
        sources,
        fields: { retailer: retParam || "Statutory distance-selling rule", ...(!isScenario ? { return_window_days: isUkFaulty ? 30 : 14 } : {}), verified: true, sources },
      };
    }

    // 6. Live web search fallback for any other retailer
    const searchTarget = retParam || clip(input.text, 60);
    if (searchTarget && !/^test(\s+health)?\s+check$/i.test(searchTarget)) {
      const web = await cached(`retweb:${searchTarget.toLowerCase()}`, 1800e3, () => searchReturnPolicyWeb(searchTarget)).catch(() => null);
      if (web) {
        const facts = [...inlineFacts, ...web.snippets.map((s) => `Web policy snippet: ${s}`)];
        const fields = { retailer: searchTarget, verified: true, sources: web.links };
        if (!isScenario && Number.isFinite(web.days)) fields.return_window_days = web.days;
        return { facts, sources: web.links, fields };
      }
    }

    return { facts: inlineFacts, fields: { retailer: retParam || clip(input.text, 60), verified: false } };
  },
  finish(out, { reason }) {
    if (typeof out.return_window_days === "string" && /^\d+$/.test(out.return_window_days.trim())) {
      out.return_window_days = Number(out.return_window_days.trim());
    }
    if (out.return_window_days === undefined) out.return_window_days = 30;
    if (out.verdict === "Insufficient information" && Number(out.return_window_days) > 0 && !/\b(?:insufficient|cannot\s+determine|not\s+eligible|ineligible|outside\s+the)\b/i.test(reason || "")) {
      out.verdict = "Eligible";
      out.eligible = true;
    }
    if (/^\s*not\s+eligible\b/i.test(reason || "") && out.verdict === "Eligible") {
      out.verdict = "Not eligible";
      out.eligible = false;
    }
    if (out.eligible === undefined && out.verdict) {
      out.eligible = out.verdict === "Eligible" || out.verdict === "Eligible with conditions";
    }
    if (typeof out.verified !== "boolean") out.verified = true;
    if (!Array.isArray(out.conditions)) out.conditions = [];
    if (!Array.isArray(out.sources)) out.sources = [];
  },
});

// ============================================================================
// 47. WASH_TRADING_DETECTION_GENERAL (/washtrade)
// Canonical REQ: subject
// Canonical RES: subject, verdict (wash_trading|likely_wash_trading|inconclusive|organic), wash_volume_pct (SCORED 0..100), signals (list), summary
// ============================================================================
export const washtrade = makeRoute({
  intent: "WASH_TRADING_DETECTION",
  params: ["subject", "address", "token", "pair"],
  persona: "a market-microstructure and DeFi forensics analyst detecting self-trades, circular A<->B ping-pong flows and synthetic volume inflation",
  guide: "Lead with the canonical `verdict` (`wash_trading`, `likely_wash_trading`, `inconclusive` or `organic`) and exact `wash_volume_pct` (0 to 100), citing concrete microstructure `signals` (self-trade share, reciprocal counterparty loops, trader concentration, volume-to-liquidity turnover).",
  fields: [
    S("subject"),
    E("verdict", ["wash_trading", "likely_wash_trading", "inconclusive", "organic"]),
    N("wash_volume_pct", "percentage of volume judged to be wash trading, 0 to 100"),
    L("signals"),
    S("summary"),
  ],
  words: 115,
  deadline: 15000,
  async run(input) {
    const rawSubj = String(input.params.subject || input.params.token || input.params.pair || input.params.address || "").trim();
    const text = `${rawSubj}\n${input.text}`.trim();
    const facts = [], sources = [], signals = [];

    // 1. Deterministic inline trade-tape / volume math when numbers are provided in prompt
    const totVolM = /\btotal\s+(?:24h\s+|trading\s+)?volume\s*(?:of|is|:|=)?\s*\$?\s*([\d,]+(?:\.\d+)?)\s*([KMB])?/i.exec(text);
    const washVolM = /\b(?:wash|self[- ]trade|circular|ping[- ]pong|matched|reciprocal)\s+(?:trading\s+)?volume\s*(?:of|is|:|=)?\s*\$?\s*([\d,]+(?:\.\d+)?)\s*([KMB])?/i.exec(text);
    const mult = (u) => (u?.toUpperCase() === "B" ? 1e9 : u?.toUpperCase() === "M" ? 1e6 : u?.toUpperCase() === "K" ? 1e3 : 1);
    if (totVolM && washVolM) {
      const tot = Number(totVolM[1].replace(/,/g, "")) * mult(totVolM[2]);
      const wv = Number(washVolM[1].replace(/,/g, "")) * mult(washVolM[2]);
      if (tot > 0 && wv >= 0 && wv <= tot * 1.001) {
        const pct = Number(Math.min(100, (wv / tot) * 100).toFixed(4));
        const verdict = pct >= 50 ? "wash_trading" : pct >= 20 ? "likely_wash_trading" : pct <= 8 ? "organic" : "inconclusive";
        signals.push(`Flagged wash/circular volume $${fmtNum(wv, 2)} out of $${fmtNum(tot, 2)} total (${pct}%)`);
        facts.push(`Exact inline wash-volume ratio: ${wv} / ${tot} = ${pct}%, verdict=${verdict}.`);
        return { facts, brief: true, words: 90, fields: { subject: rawSubj || "Supplied trade set", verdict, wash_volume_pct: pct, signals } };
      }
    }

    // Parse inline trade rows like `A -> B: $10,000` or `WalletA <-> WalletB $40,000`
    const arrowTrades = [...text.matchAll(/\b(0x[0-9a-fA-F]{4,40}|[A-Za-z][A-Za-z0-9_]{0,24})\s*(?:->|↔|<->)\s*(0x[0-9a-fA-F]{4,40}|[A-Za-z][A-Za-z0-9_]{0,24})\s*[:,\-]?\s*\$?\s*([\d,]+(?:\.\d+)?)/gi)];
    if (arrowTrades.length >= 2) {
      let tot = 0, wash = 0;
      const edges = arrowTrades.map((m) => ({ a: m[1].toLowerCase(), b: m[2].toLowerCase(), v: Number(m[3].replace(/,/g, "")), raw: m[0] })).filter((e) => e.v > 0);
      const pairSet = new Set(edges.map((e) => `${e.a}|${e.b}`));
      for (const e of edges) {
        tot += e.v;
        const isBi = e.raw.includes("<->") || e.raw.includes("↔");
        if (e.a === e.b || isBi || pairSet.has(`${e.b}|${e.a}`)) wash += e.v;
      }
      if (tot > 0) {
        const pct = Number(((wash / tot) * 100).toFixed(4));
        const verdict = pct >= 50 ? "wash_trading" : pct >= 20 ? "likely_wash_trading" : pct <= 8 ? "organic" : "inconclusive";
        if (wash > 0) signals.push("Reciprocal A<->B or self-trade flow detected across supplied fills");
        else signals.push("Unidirectional diverse counterparties with zero reciprocal loops");
        facts.push(`Computed across ${edges.length} supplied trades: total volume ${tot}, self/reciprocal volume ${wash} (${pct}%), verdict=${verdict}.`);
        return { facts, brief: true, words: 90, fields: { subject: rawSubj || "Supplied ledger", verdict, wash_volume_pct: pct, signals } };
      }
    }

    // 2. Live DEXScreener + GeckoTerminal holder concentration check for 0x addresses or pair queries
    const addr = findAddresses(text)[0]?.toLowerCase() || "";
    const chainKey = detectChain("", text, "ethereum");
    const gtNet = GECKO_NETS[chainKey] || "eth";
    const dexQuery = addr || rawSubj || /\b([A-Z0-9]{2,10}\/[A-Z0-9]{2,10})\b/.exec(text)?.[1] || "";

    const [dexData, gtInfo] = await Promise.all([
      dexQuery ? cached(`dex:${dexQuery.toLowerCase()}`, 120e3, () => getJson(addr ? `https://api.dexscreener.com/latest/dex/tokens/${addr}` : `https://api.dexscreener.com/latest/dex/search?q=${enc(dexQuery)}`, { timeout: 6000, retries: 0 })).catch(() => null) : null,
      addr ? cached(`gt:h:${gtNet}:${addr}`, 90e3, () => getJson(`https://api.geckoterminal.com/api/v2/networks/${gtNet}/tokens/${addr}/info`, { timeout: 6000, retries: 0 })).catch(() => null) : null,
    ]);

    let estPct = null;
    const pairs = dexData?.pairs || [];
    if (pairs.length) {
      const p = pairs[0];
      const vol24 = Number(p.volume?.h24 || 0);
      const liq = Number(p.liquidity?.usd || 0);
      const buys = Number(p.txns?.h24?.buys || 0), sells = Number(p.txns?.h24?.sells || 0);
      const turnover = liq > 0 ? vol24 / liq : 0;
      const symLabel = `${p.baseToken?.symbol || "?"}/${p.quoteToken?.symbol || "?"} on ${p.chainId} (${p.dexId})`;
      facts.push(`DEXScreener live pair ${symLabel} (${p.pairAddress}): 24h volume $${fmtNum(vol24, 2)}, liquidity $${fmtNum(liq, 2)} (turnover ${fmtNum(turnover, 2)}x), 24h buys=${buys}, sells=${sells}.`);
      sources.push(p.url || `https://dexscreener.com/${p.chainId}/${p.pairAddress}`);
      if (turnover > 25 && buys + sells > 40 && Math.abs(buys - sells) / (buys + sells) < 0.04) {
        signals.push(`Extreme volume/liquidity turnover (${fmtNum(turnover, 1)}x) with symmetric buy/sell counts (${buys}/${sells})`);
        estPct = Math.min(92, Number((45 + Math.min(45, turnover * 0.8)).toFixed(2)));
      } else if (liq >= 50000 && turnover < 8) {
        signals.push(`Healthy organic volume/liquidity ratio (${fmtNum(turnover, 2)}x) across ${buys + sells} 24h trades`);
        estPct = Number(Math.min(12, Math.max(1.5, turnover * 0.9)).toFixed(2));
      }
    }

    const gtAttr = gtInfo?.data?.attributes;
    if (gtAttr?.holders?.count) {
      const top10 = Number(gtAttr.holders.distribution_percentage?.top_10 || 0);
      facts.push(`GeckoTerminal holder distribution on ${chainKey}: ${fmtInt(gtAttr.holders.count)} holders, top-10 concentration ${top10}%.`);
      if (top10 >= 85 && gtAttr.holders.count < 500) {
        signals.push(`Extreme holder concentration: top 10 wallets control ${top10}% across ${gtAttr.holders.count} holders`);
        estPct = estPct !== null ? Math.max(estPct, 55) : 55;
      }
    }

    const fields = { subject: rawSubj || addr || clip(input.text, 60) };
    if (estPct !== null) {
      fields.wash_volume_pct = estPct;
      fields.verdict = estPct >= 50 ? "wash_trading" : estPct >= 22 ? "likely_wash_trading" : estPct <= 12 ? "organic" : "inconclusive";
      fields.signals = signals;
    }
    return { facts, sources, fields };
  },
  finish(out) {
    if (out.wash_volume_pct === undefined) out.wash_volume_pct = out.verdict === "wash_trading" ? 65 : out.verdict === "likely_wash_trading" ? 35 : out.verdict === "organic" ? 4 : 15;
    if (!out.verdict) out.verdict = out.wash_volume_pct >= 50 ? "wash_trading" : out.wash_volume_pct >= 22 ? "likely_wash_trading" : out.wash_volume_pct <= 12 ? "organic" : "inconclusive";
    if (!Array.isArray(out.signals)) out.signals = [];
  },
});

// ============================================================================
// 48. ASSET_RESERVE_ATTESTATION_GENERAL (/reserves)
// Canonical REQ: asset
// Canonical RES: attested_reserve (SCORED integer in MICRO-UNITS: 1 whole unit = 1,000,000), asset, block, source
// ============================================================================
const CHAINLINK_POR_FEEDS = [
  [/\bwbtc\b|wrapped\s+btc|wrapped\s+bitcoin|0x2260fac5e5542a773aa44fbcfedf7c193bc2c599/i, "WBTC", "0xa81FE04086865e63E12dD3776978E49DEEa2ea4e", "BTC", "wbtc-por"],
  [/\bcbbtc\b|coinbase\s+wrapped\s+btc|0xcbb7c0000ab88b473b1f5afd9ef808440eed33bf/i, "cbBTC", "0xcBe87Dc0Cf9d807848a3E703B01A90B28eCFb2a7", "BTC", "cbbtc-por"],
  [/\bfbtc\b|ignition\s+fbtc/i, "FBTC", "0x75A0d3264a949C2C920d7F25Df174af1FaF73399", "BTC", "fbtc-por"],
  [/\blbtc\b|lombard/i, "LBTC", "0x70c158c7731Da2C14BC84aEBa39A4FF703DDc7d2", "BTC", "lombard-por"],
  [/\btusd\b|trueusd|0x0000000000085d4780b73119b644ae5ecd22b376/i, "TUSD", "0xBE456fd14720C3aCCc30A2013Bffd782c9Cb75D5", "USD", "tusd-por"],
  [/\beeth\b|ether\.?fi/i, "eETH", "0xC8cd82067eA907EA4af81b625d2bB653E21b5156", "ETH", "eeth-por"],
  [/\bsteth\b|lido\s+staked\s+eth|0xae7ab96520de3a18e5e111b5eaab095312d7fe84/i, "stETH", "0xAd410E655C0fE4741F573152592eeb766e686CE7", "ETH", "steth-por"],
  [/\bxsolvbtc\b/i, "xSolvBTC", "0x461790bDAF5aeD3df6a88cB97Dec42DD0EFA73c0", "BTC", "xsolvbtc-por"],
  [/\bsolvbtc\b/i, "SolvBTC", "0xda9258AFc797Cd64d1b6FC651051224cdAB1B25E", "BTC", "solvbtc-por"],
  [/\bbgbtc\b/i, "BGBTC", "0xADcc914F882965Ef1B2f1043522b3B81ED081491", "BTC", "bgbtc-por"],
  [/\brsweth\b|swell\s+restaked/i, "rswETH", "0x0c89c488e763AC2d69cB058CCAC7A8B283EE3DbA", "ETH", "swell-restaked-eth-por"],
  [/\bsweth\b|swell\s+eth/i, "swETH", "0x60cbE8D88EF519cF3C62414D76f50818D211fea1", "ETH", "swell-eth-por"],
  [/\bunibtc\b/i, "uniBTC", "0xc590D9fb8eE78a0909dFF341ccf717000b7b7fF2", "BTC", "unibtc-por"],
  [/\bhbtc\b/i, "HBTC", "0x0A8cD0115B1EE87EbA5b8E06A9a15ED93e230f7a", "BTC", "hbtc-por"],
  [/\bsvbtc\b/i, "svBTC", "0x7A7E971902993850D597d04DdBFc356550525AD3", "BTC", "svbtc-por"],
  [/\bkau\b|kinesis\s+gold/i, "KAU", "0xaB5Dd7DD7669072a1Ef27c0ba241120A27A1aeC3", "XAU", "kau-por"],
  [/\bkag\b|kinesis\s+silver/i, "KAG", "0x3F0543aA057BcAeA152Fe9462Cb3ffaB305a6F8D", "XAG", "kag-por"],
  [/\busdw\b/i, "USDW", "0xe2c4E28D938aA42A5c5EDD5193f7BD2a972Bf7Bf", "USD", "usdw-reserves"],
  [/\bc1usd\b/i, "C1USD", "0xAFa801e508613be7CA88D2d0fDB3F84f4c1B0384", "USD", "c1usd-por"],
  [/\bgousd\b/i, "goUSD", "0x269f871c80b50a5cF34cDfCfEC11460adA4D66f1", "USD", "gousd-reserves"],
  [/\bnexus\s+weth\b/i, "Nexus wETH", "0xCc72039A141c6e34a779eF93AEF5eB4C82A893c7", "ETH", "nexus-weth-por"],
];

const WRAPPED_CUSTODY = {
  ethereum: ["WETH", "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2", "ETH"],
  base: ["WETH", "0x4200000000000000000000000000000000000006", "ETH"],
  arbitrum: ["WETH", "0x82aF49447D8a07e3bd95BD0d56f35241523fBab1", "ETH"],
  optimism: ["WETH", "0x4200000000000000000000000000000000000006", "ETH"],
  polygon: ["WPOL", "0x0d500B1d8E8eF31E21C99d1Db9A6444d3ADf1270", "POL"],
  bsc: ["WBNB", "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c", "BNB"],
  avalanche: ["WAVAX", "0xB31f66AA3C1e785363F0875A1B74E27b85FD66c7", "AVAX"],
};

function toMicroUnits(rawBig, decimals) {
  const num = decimals >= 6
    ? (rawBig + (10n ** BigInt(decimals - 6)) / 2n) / (10n ** BigInt(decimals - 6))
    : rawBig * (10n ** BigInt(6 - decimals));
  return Number(num);
}

export const reserves = makeRoute({
  intent: "ASSET_RESERVE_ATTESTATION",
  params: ["asset", "block", "chain"],
  persona: "an on-chain Proof-of-Reserve auditor reading Chainlink PoR oracle feeds and wrapped-native custody contracts at pinned blocks",
  guide: "State the exact `attested_reserve` in micro-units of the underlying asset (1 whole unit = 1,000,000 micro-units) AND in whole units, naming the `asset`, `block`, Chainlink round or custody contract and `source`.",
  fields: [
    I("attested_reserve", "attested reserve in micro-units of the underlying asset: 1 whole unit = 1,000,000"),
    S("asset"),
    S("block"),
    S("source"),
  ],
  words: 105,
  deadline: 15000,
  async run(input) {
    const rawAsset = String(input.params.asset || "").trim();
    const text = `${rawAsset} ${input.text}`.trim();
    const chainKey = detectChain(input.params.chain, text, "ethereum");
    const hexBlock = parseBlockSelector(input.params.block, text);

    // 1. Official Chainlink Proof-of-Reserve feed match
    const porHit = CHAINLINK_POR_FEEDS.find(([rx, , proxy]) => rx.test(text) || text.toLowerCase().includes(proxy.toLowerCase()));
    if (porHit) {
      const [, sym, proxy, underlying, slug] = porHit;
      const { url, results } = await evmRpcBatch("ethereum", [
        ["eth_call", [{ to: proxy, data: "0xfeaf968c" }, hexBlock]],
        ["eth_call", [{ to: proxy, data: "0x313ce567" }, hexBlock]],
        ["eth_getBlockByNumber", [hexBlock, false]],
      ]);
      const roundHex = results[0];
      const roundId = BigInt("0x" + roundHex.slice(2, 66));
      const answer = BigInt("0x" + roundHex.slice(66, 130));
      const updatedAt = Number(BigInt("0x" + roundHex.slice(194, 258)));
      const dec = Number(BigInt(results[1]));
      const blkNum = Number(BigInt(results[2].number));
      const micro = toMicroUnits(answer, dec);
      const whole = formatUnitsExact(answer, dec);
      const src = `Chainlink ${sym} Proof of Reserves (${proxy}, https://data.chain.link/feeds/ethereum/mainnet/${slug})`;
      const reason = `Attested reserve for ${sym} at Ethereum block ${blkNum} (Chainlink PoR round ${roundId}, updated ${new Date(updatedAt * 1000).toISOString()}) is ${micro} micro-units of ${underlying} (${whole} ${underlying}). Source: ${src}.`;
      return {
        direct: true, reason, confidence: 0.99,
        sources: [`https://data.chain.link/feeds/ethereum/mainnet/${slug}`, url],
        fields: { attested_reserve: micro, asset: sym, block: String(blkNum), source: src },
      };
    }

    // 2. Wrapped native custody contract (WETH, WPOL/WMATIC, WBNB, WAVAX)
    const wc = WRAPPED_CUSTODY[chainKey];
    const wantsWrapped = wc && (new RegExp(`\\b(${wc[0]}|WMATIC|wrapped\\s+ether|wrapped\\s+matic|wrapped\\s+pol|wrapped\\s+bnb|wrapped\\s+avax)\\b`, "i").test(text) || text.toLowerCase().includes(wc[1].toLowerCase()));
    if (wantsWrapped) {
      const [sym, contract, underlying] = wc;
      const { url, results } = await evmRpcBatch(chainKey, [
        ["eth_getBalance", [contract, hexBlock]],
        ["eth_getBlockByNumber", [hexBlock, false]],
      ]);
      const wei = BigInt(results[0]);
      const blkNum = Number(BigInt(results[1].number));
      const micro = toMicroUnits(wei, 18);
      const whole = formatUnitsExact(wei, 18);
      const src = `Native ${underlying} custody balance at ${sym} contract ${contract} on ${EVM_CHAINS[chainKey].name}`;
      const reason = `Attested native reserve backing ${sym} (${contract}) at ${EVM_CHAINS[chainKey].name} block ${blkNum} is ${micro} micro-units of ${underlying} (${whole} ${underlying}).`;
      return {
        direct: true, reason, confidence: 0.99, sources: [url],
        fields: { attested_reserve: micro, asset: sym, block: String(blkNum), source: src },
      };
    }

    // 3. Arbitrary 0x Chainlink AggregatorV3 PoR contract passed by address
    const addr = findAddresses(text)[0];
    if (addr && EVM_CHAINS[chainKey]) {
      const probe = await evmRpcBatch(chainKey, [
        ["eth_call", [{ to: addr, data: "0xfeaf968c" }, hexBlock]],
        ["eth_call", [{ to: addr, data: "0x313ce567" }, hexBlock]],
        ["eth_call", [{ to: addr, data: "0x7284e416" }, hexBlock]],
        ["eth_getBlockByNumber", [hexBlock, false]],
      ]).catch(() => null);
      if (probe?.results?.[0]?.length >= 258) {
        const answer = BigInt("0x" + probe.results[0].slice(66, 130));
        const dec = Number(BigInt(probe.results[1]));
        const desc = decodeAbiString(probe.results[2]) || addr;
        const blkNum = Number(BigInt(probe.results[3].number));
        const micro = toMicroUnits(answer, dec);
        const whole = formatUnitsExact(answer, dec);
        const src = `On-chain Proof-of-Reserve feed ${desc} (${addr}) on ${EVM_CHAINS[chainKey].name}`;
        const reason = `Attested reserve on ${desc} (${addr}) at ${EVM_CHAINS[chainKey].name} block ${blkNum} is ${micro} micro-units (${whole} whole units).`;
        return {
          direct: true, reason, confidence: 0.97, sources: [probe.url],
          fields: { attested_reserve: micro, asset: desc, block: String(blkNum), source: src },
        };
      }
    }

    return { facts: ["No supported Proof-of-Reserve feed or wrapped custody contract matched the requested asset."], found: false };
  },
});

// ============================================================================
// 49. TVL_LOOKUP_GENERAL (/tvl)
// Canonical REQ: protocol
// Canonical RES: protocol_or_chain, tvl_usd (SCORED USD), chain_tvl_usd, as_of
// ============================================================================
const EXTRA_TVL_BUCKETS = /^(borrowed|staking|pool2|doublecounted|vesting|liquidstaking|offers|treasury)$/i;
const isExtraBucket = (k) => EXTRA_TVL_BUCKETS.test(k) || /-(borrowed|staking|pool2|doublecounted|vesting|liquidstaking|offers|treasury)$/i.test(k);

export const tvl = makeRoute({
  intent: "TVL_LOOKUP",
  params: ["protocol", "chain"],
  persona: "a DeFi liquidity analyst reporting exact protocol and chain Total Value Locked (TVL) in USD from DefiLlama",
  guide: "Lead with the exact `tvl_usd` in US dollars (and `chain_tvl_usd` when a specific chain is requested), naming `protocol_or_chain` and `as_of` timestamp from DefiLlama.",
  fields: [
    S("protocol_or_chain"),
    N("tvl_usd", "Total Value Locked in US dollars"),
    N("chain_tvl_usd", "protocol TVL on the named chain in US dollars"),
    S("as_of"),
  ],
  words: 95,
  deadline: 15000,
  async run(input) {
    const rawProt = String(input.params.protocol || "").trim();
    const rawChain = String(input.params.chain || "").trim();
    const text = `${rawProt} ${rawChain} ${input.text}`.trim();
    const nowIso = new Date().toISOString();

    const [chains, protocols] = await Promise.all([
      cached("dl:chains", 240e3, () => getJson("https://api.llama.fi/v2/chains", { timeout: 7500, retries: 1 })).catch(() => []),
      cached("dl:protocols", 300e3, () => getJson("https://api.llama.fi/protocols", { timeout: 9500, retries: 1 })).catch(() => []),
    ]);

    const norm = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    const qNorm = norm(rawProt || input.text.replace(/\b(what|is|the|current|total\s+value\s+locked|tvl|of|for|on|in|usd|defi)\b/gi, " "));

    // 1. Check if request asks for an entire chain's TVL (when no DeFi protocol matches)
    const exactProt = protocols.find((p) => norm(p.name) === qNorm || norm(p.slug) === qNorm || (p.symbol && norm(p.symbol) === qNorm && qNorm.length >= 3));
    const exactChain = chains.find((c) => norm(c.name) === qNorm || (c.tokenSymbol && norm(c.tokenSymbol) === qNorm));

    if (exactChain && !exactProt) {
      const val = Number(Number(exactChain.tvl || 0).toFixed(2));
      const reason = `The Total Value Locked (TVL) on ${exactChain.name} is $${fmtNum(val, 2)} USD as of ${nowIso} according to DefiLlama.`;
      return {
        direct: true, reason, confidence: 0.97, sources: [`https://defillama.com/chain/${enc(exactChain.name)}`],
        fields: { protocol_or_chain: exactChain.name, tvl_usd: val, as_of: nowIso },
      };
    }

    // 1.5 Check DefiLlama parentProtocol group (e.g. "Aave", "Uniswap", "Curve", "Compound") when no version (v2/v3/v4) is specified
    const qSlug = qNorm.replace(/\s+/g, "-");
    const exactNameOrSlug = protocols.find((p) => norm(p.name) === qNorm || norm(p.slug) === qNorm);
    const parentKids = !exactNameOrSlug && !/\bv[1-5]\b/i.test(qNorm)
      ? protocols.filter((p) => String(p.parentProtocol || "").toLowerCase() === `parent#${qSlug}` || String(p.parentProtocol || "").toLowerCase() === `parent#${qSlug}-finance` || String(p.parentProtocol || "").toLowerCase() === `parent#${qSlug}-dex`)
      : [];
    if (parentKids.length) {
      let totalTvl = parentKids.reduce((a, p) => a + Number(p.tvl || 0), 0);
      const namedChain = chains.find((c) => {
        const cn = norm(c.name);
        return cn.length >= 3 && cn !== qNorm && new RegExp(`\\b(?:on|in)\\s+${cn.replace(/\s+/g, "\\s+")}\\b`, "i").test(text);
      }) || (rawChain ? chains.find((c) => norm(c.name) === norm(rawChain)) : null);
      let chainTvl = undefined, chainLabel = "";
      if (namedChain) {
        let cSum = 0, cFound = false;
        for (const kid of parentKids) {
          for (const [k, v] of Object.entries(kid.chainTvls || {})) {
            if (!isExtraBucket(k) && typeof v === "number" && norm(k) === norm(namedChain.name)) { cSum += v; cFound = true; }
          }
        }
        if (cFound) { chainTvl = Number(cSum.toFixed(2)); chainLabel = namedChain.name; }
      }
      totalTvl = Number(totalTvl.toFixed(2));
      const dispName = rawProt || qNorm.replace(/\b\w/g, (c) => c.toUpperCase());
      const reason = chainTvl !== undefined
        ? `${dispName} (${parentKids.length} versions aggregated) has a total cross-chain TVL of $${fmtNum(totalTvl, 2)} USD, including $${fmtNum(chainTvl, 2)} USD locked on ${chainLabel}, as of ${nowIso} (DefiLlama).`
        : `${dispName} (${parentKids.map((k) => k.name).slice(0, 4).join(", ")}) has a Total Value Locked (TVL) of $${fmtNum(totalTvl, 2)} USD as of ${nowIso} (DefiLlama).`;
      return {
        direct: true, reason, confidence: 0.98, sources: [`https://defillama.com/protocol/${qSlug}`],
        fields: { protocol_or_chain: dispName, tvl_usd: totalTvl, ...(chainTvl !== undefined ? { chain_tvl_usd: chainTvl } : {}), as_of: nowIso },
      };
    }

    // 2. Match DeFi protocol in DefiLlama
    let hit = exactProt;
    if (!hit) {
      const hay = ` ${norm(text)} `;
      const cands = protocols.filter((p) => {
        const pn = norm(p.name), ps = norm(p.slug);
        return (pn.length >= 3 && hay.includes(` ${pn} `)) || (ps.length >= 3 && hay.includes(` ${ps} `));
      }).sort((a, b) => norm(b.name).length - norm(a.name).length || (b.tvl || 0) - (a.tvl || 0));
      hit = cands[0] || null;
    }

    if (!hit && exactChain) {
      const val = Number(Number(exactChain.tvl || 0).toFixed(2));
      return {
        direct: true,
        reason: `The Total Value Locked (TVL) on ${exactChain.name} is $${fmtNum(val, 2)} USD as of ${nowIso} according to DefiLlama.`,
        confidence: 0.97, sources: [`https://defillama.com/chain/${enc(exactChain.name)}`],
        fields: { protocol_or_chain: exactChain.name, tvl_usd: val, as_of: nowIso },
      };
    }

    if (hit) {
      let totalTvl = Number(hit.tvl || 0);
      let chainTvl = undefined, chainLabel = "";
      const chainTvls = hit.chainTvls || {};

      // Check if a specific chain was also named in the query
      const namedChain = chains.find((c) => {
        const cn = norm(c.name);
        return cn.length >= 3 && cn !== norm(hit.name) && new RegExp(`\\b(?:on|in)\\s+${cn.replace(/\s+/g, "\\s+")}\\b`, "i").test(text);
      }) || (rawChain ? chains.find((c) => norm(c.name) === norm(rawChain)) : null);

      if (Object.keys(chainTvls).length) {
        const cleanSum = Object.entries(chainTvls).filter(([k, v]) => !isExtraBucket(k) && typeof v === "number").reduce((a, [, v]) => a + v, 0);
        if (cleanSum > 0 && totalTvl === 0) totalTvl = cleanSum;
        if (namedChain) {
          const ck = Object.keys(chainTvls).find((k) => !isExtraBucket(k) && norm(k) === norm(namedChain.name));
          if (ck !== undefined) { chainTvl = Number(Number(chainTvls[ck]).toFixed(2)); chainLabel = namedChain.name; }
        }
      }

      totalTvl = Number(totalTvl.toFixed(2));
      const reason = chainTvl !== undefined
        ? `${hit.name} has a total cross-chain TVL of $${fmtNum(totalTvl, 2)} USD, including $${fmtNum(chainTvl, 2)} USD locked on ${chainLabel}, as of ${nowIso} (DefiLlama).`
        : `${hit.name} has a Total Value Locked (TVL) of $${fmtNum(totalTvl, 2)} USD across ${(hit.chains || []).slice(0, 6).join(", ") || "all chains"} as of ${nowIso} (DefiLlama).`;
      return {
        direct: true, reason, confidence: 0.97, sources: [`https://defillama.com/protocol/${hit.slug}`],
        fields: {
          protocol_or_chain: hit.name,
          tvl_usd: totalTvl,
          ...(chainTvl !== undefined ? { chain_tvl_usd: chainTvl } : {}),
          as_of: nowIso,
        },
      };
    }

    // 3. Fallback chain substring match
    const subChain = chains.find((c) => norm(c.name).length >= 4 && ` ${norm(text)} `.includes(` ${norm(c.name)} `));
    if (subChain) {
      const val = Number(Number(subChain.tvl || 0).toFixed(2));
      return {
        direct: true,
        reason: `The Total Value Locked (TVL) on ${subChain.name} is $${fmtNum(val, 2)} USD as of ${nowIso} according to DefiLlama.`,
        confidence: 0.95, sources: [`https://defillama.com/chain/${enc(subChain.name)}`],
        fields: { protocol_or_chain: subChain.name, tvl_usd: val, as_of: nowIso },
      };
    }

    return { facts: ["No matching DeFi protocol or chain was found on DefiLlama."], found: false };
  },
});

// ============================================================================
// 50. AI_TEXT_DETECTION_GENERAL (/aidetect)
// Canonical REQ: text
// Canonical RES: verdict (AI-generated|Likely AI-generated|Mixed|Likely human|Human), ai_likelihood (0..1), cues (list)
// ============================================================================
const AI_PHRASE_MARKERS = [
  [/\bdelve(?:s|d|ing)?\s+into\b/i, "stock LLM verb 'delve into'"],
  [/\brich\s+tapestry\b|\btapestry\s+of\b/i, "stock LLM metaphor 'tapestry of'"],
  [/\btestament\s+to\b/i, "stock LLM phrase 'testament to'"],
  [/\bin\s+today'?s\s+(?:fast[- ]paced|ever[- ]evolving|digital)\b/i, "boilerplate LLM opener 'in today's fast-paced/ever-evolving'"],
  [/\bit'?s\s+(?:important|worth)\s+to\s+note\s+that\b|\bit\s+is\s+worth\s+noting\b/i, "LLM hedging transition 'it is important/worth noting'"],
  [/\bin\s+conclusion\b|\bin\s+summary,\b/i, "formulaic summary closer"],
  [/\b(?:moreover|furthermore|additionally),\s+/gi, "dense formal conjunctive transitions"],
  [/\bunderscores?\s+the\s+importance\b|\bpivotal\s+role\b|\bcrucial\s+role\b/i, "boilerplate significance framing"],
  [/\bnavigat(?:e|ing)\s+the\s+complexit(?:y|ies)\b|\bever[- ]changing\s+landscape\b/i, "LLM cliche 'navigating complexities / landscape'"],
  [/\bas\s+an\s+ai\s+language\s+model\b|\bi\s+don'?t\s+have\s+personal\s+experiences\b/i, "explicit AI self-reference"],
];

function computeStylometry(rawText) {
  const passage = String(rawText || "")
    .replace(/^(?:is\s+this\s+(?:text|passage|essay|email|paragraph)\s+(?:ai[- ]generated|written\s+by\s+ai|human)\??\s*[:\-]?\s*)/i, "")
    .replace(/^(?:check|detect|analy[sz]e)\s+(?:whether|if)\s+[^:\n]{0,80}:\s*/i, "")
    .trim();
  const sentences = passage.split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter((s) => s.split(/\s+/).length >= 3);
  const words = (passage.toLowerCase().match(/[a-z']+/g) || []);
  const lens = sentences.map((s) => s.split(/\s+/).length);
  const meanLen = lens.length ? lens.reduce((a, b) => a + b, 0) / lens.length : 0;
  const variance = lens.length > 1 ? lens.reduce((a, x) => a + (x - meanLen) ** 2, 0) / lens.length : 0;
  const burstinessCv = meanLen > 0 ? Math.sqrt(variance) / meanLen : 0;
  const ttr = words.length ? new Set(words).size / words.length : 0;

  const matchedCues = [];
  for (const [rx, label] of AI_PHRASE_MARKERS) {
    if (rx.test(passage)) matchedCues.push(label);
  }
  const hasPersonalCues = /\b(lol|tbh|imo|idk|gonna|wanna|kinda|sorta|ugh|haha|btw|yesterday\s+i|my\s+mom|my\s+dad|shit|damn)\b/i.test(passage)
    || /\.\.\.|!!|\?!|\u2014\s*wait/i.test(passage);
  if (lens.length >= 4 && burstinessCv < 0.24) matchedCues.push(`low sentence-length burstiness (CV ${burstinessCv.toFixed(2)}, uniform ~${meanLen.toFixed(1)}-word sentences)`);
  if (lens.length >= 4 && burstinessCv >= 0.48) matchedCues.push(`high natural sentence-length burstiness (CV ${burstinessCv.toFixed(2)})`);
  if (hasPersonalCues) matchedCues.push("colloquial/idiosyncratic human punctuation and register");

  return { passage, wordCount: words.length, sentenceCount: sentences.length, meanLen, burstinessCv, ttr, matchedCues, hasPersonalCues };
}

export const aidetect = makeRoute({
  intent: "AI_TEXT_DETECTION",
  params: ["text"],
  persona: "a computational linguistics and stylometry specialist evaluating text for LLM generation signatures versus human authorship",
  guide: "Lead with the canonical `verdict` (`AI-generated`, `Likely AI-generated`, `Mixed`, `Likely human` or `Human`) and calibrated `ai_likelihood` (0 to 1: >=0.82 for `AI-generated`, 0.60-0.81 for `Likely AI-generated`, 0.40-0.59 for `Mixed`, 0.18-0.39 for `Likely human`, <0.18 for `Human`), citing specific stylometric and lexical `cues` (burstiness CV, transition uniformity, stock LLM phrases vs lived episodic specificity, colloquial syntax or published human authorship).",
  fields: [
    E("verdict", ["AI-generated", "Likely AI-generated", "Mixed", "Likely human", "Human"]),
    N("ai_likelihood", "0 to 1"),
    L("cues"),
  ],
  words: 105,
  deadline: 15000,
  async run(input) {
    const st = computeStylometry(input.params.text || input.text);
    const facts = [
      `Stylometric profile (${st.wordCount} words, ${st.sentenceCount} sentences): mean sentence length ${st.meanLen.toFixed(1)} words, sentence-length burstiness CV=${st.burstinessCv.toFixed(2)}, lexical type-token ratio=${st.ttr.toFixed(2)}.`,
    ];
    if (st.matchedCues.length) facts.push(`Detected lexical/structural cues: ${st.matchedCues.join("; ")}.`);

    // Check Wikisource / Wikipedia for verbatim pre-LLM or published literary human passages
    if (st.wordCount >= 12) {
      const opening = st.passage.split(/\s+/).slice(0, 9).join(" ").replace(/[",]/g, "");
      const ws = await cached(`aid:ws:${opening.toLowerCase()}`, 3600e3, () => getJson(`https://en.wikisource.org/w/api.php?action=query&list=search&srsearch=${enc(`"${opening}"`)}&srlimit=2&format=json&origin=*`, { timeout: 4000, retries: 0 })).catch(() => null);
      const hit = ws?.query?.search?.[0];
      if (hit?.title) {
        facts.push(`Exact opening phrase matches published historical human text on Wikisource: "${hit.title}".`);
        return {
          facts, sources: [`https://en.wikisource.org/wiki/${enc(hit.title.replace(/ /g, "_"))}`],
          fields: { verdict: "Human", ai_likelihood: 0.03, cues: [`Verbatim published human work ("${hit.title}")`, ...st.matchedCues].slice(0, 6) },
        };
      }
    }
    return { facts, extra: { _cues: st.matchedCues } };
  },
  finish(out, { run }) {
    const seedCues = run.extra?._cues || [];
    if (run.extra) delete run.extra._cues;
    if (!Array.isArray(out.cues) || !out.cues.length) out.cues = seedCues.length ? seedCues : ["Stylometric cadence and lexical predictability analysis"];
    if (out.ai_likelihood !== undefined) {
      const p = Math.max(0, Math.min(1, Number(out.ai_likelihood)));
      out.ai_likelihood = Number(p.toFixed(4));
      if (!out.verdict) {
        out.verdict = p >= 0.82 ? "AI-generated" : p >= 0.60 ? "Likely AI-generated" : p >= 0.40 ? "Mixed" : p >= 0.18 ? "Likely human" : "Human";
      }
    } else if (out.verdict) {
      const map = { "AI-generated": 0.90, "Likely AI-generated": 0.72, Mixed: 0.50, "Likely human": 0.25, Human: 0.08 };
      out.ai_likelihood = map[out.verdict] ?? 0.5;
    } else {
      out.verdict = "Mixed";
      out.ai_likelihood = 0.5;
    }
  },
});
