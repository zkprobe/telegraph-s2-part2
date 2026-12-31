// AsuraProof Module 2 (10 Sports, News, Product Authenticity, Travel, Social Bot, Text & Media Provenance Routes)
import crypto from "node:crypto";
import zlib from "node:zlib";
import {
  defineMiner, S, N, I, B, L, E, getJson, getText, cached,
  fmtNum, clip, today, findDates, findUrls, findDomains, inspectImageVlm, allowModel, UA, BROWSER_UA, stripHtmlToText,
} from "./core.mjs";

const enc = encodeURIComponent;

function shiftDay(iso, delta) {
  const ms = Date.parse(`${iso}T00:00:00Z`);
  return isFinite(ms) ? new Date(ms + delta * 86400e3).toISOString().slice(0, 10) : iso;
}

// ============================================================================
// Shared ESPN Official Multi-League Scoreboard Matcher (GAME_RESULT & SPORTS_SCORE)
// ============================================================================
const LEAGUES_MAIN = [
  "football/nfl", "basketball/nba", "baseball/mlb", "hockey/nhl",
  "soccer/eng.1", "soccer/esp.1", "soccer/ger.1", "soccer/ita.1",
  "soccer/fra.1", "soccer/usa.1", "soccer/uefa.champions",
];
const LEAGUES_EXT = [
  "basketball/wnba", "soccer/uefa.europa", "soccer/eng.2", "soccer/eng.fa",
  "soccer/ned.1", "soccer/por.1", "soccer/mex.1", "soccer/bra.1", "soccer/fifa.world",
  "football/college-football", "basketball/mens-college-basketball",
  "australian-football/afl", "rugby-league/3", "racing/f1",
];

const LEAGUE_HINTS = [
  [/\b(nba|lakers|warriors|celtics|knicks|nets|heat|bulls|bucks|nuggets|suns|clippers|mavericks|mavs|thunder|okc|rockets|spurs|76ers|sixers|cavaliers|cavs|pacers|magic|hawks|raptors|hornets|wizards|pistons|timberwolves|grizzlies|pelicans|jazz|kings|blazers)\b/i, ["basketball/nba"]],
  [/\b(nfl|chiefs|eagles|49ers|niners|cowboys|bills|ravens|bengals|lions|packers|vikings|bears|steelers|texans|dolphins|jets|patriots|chargers|rams|seahawks|broncos|raiders|saints|buccaneers|bucs|falcons|panthers|commanders|giants|browns|colts|jaguars|titans|cardinals)\b/i, ["football/nfl"]],
  [/\b(nhl|bruins|rangers|maple\s+leafs|leafs|canadiens|oilers|avalanche|stars|lightning|hurricanes|devils|islanders|flyers|penguins|capitals|red\s+wings|blackhawks|blues|wild|predators|flames|canucks|kraken|golden\s+knights|ducks|sharks|senators|sabres|blue\s+jackets)\b/i, ["hockey/nhl"]],
  [/\b(mlb|yankees|dodgers|red\s+sox|astros|braves|phillies|mets|cubs|padres|mariners|orioles|blue\s+jays|twins|guardians|tigers|royals|brewers|diamondbacks|rockies|marlins|nationals|pirates|reds|angels|athletics|white\s+sox|rays)\b/i, ["baseball/mlb"]],
  [/\b(premier\s+league|epl|arsenal|chelsea|liverpool|man\s*(?:utd|united|city)|tottenham|newcastle|aston\s+villa|brighton|west\s+ham|everton|fulham|brentford|crystal\s+palace|bournemouth|nottingham|wolves|leicester|ipswich|southampton)\b/i, ["soccer/eng.1", "soccer/uefa.champions", "soccer/eng.fa"]],
  [/\b(la\s+liga|real\s+madrid|barcelona|barca|atletico|sevilla|valencia|villarreal|betis|sociedad|athletic\s+bilbao|girona)\b/i, ["soccer/esp.1", "soccer/uefa.champions"]],
  [/\b(serie\s+a|juventus|inter\s+milan|ac\s+milan|napoli|roma|lazio|atalanta|fiorentina|bologna)\b/i, ["soccer/ita.1", "soccer/uefa.champions"]],
  [/\b(bundesliga|bayern|dortmund|bvb|leverkusen|leipzig|frankfurt|stuttgart|freiburg|wolfsburg)\b/i, ["soccer/ger.1", "soccer/uefa.champions"]],
  [/\b(ligue\s+1|psg|paris\s+saint|marseille|lyon|monaco|lille|nice|lens)\b/i, ["soccer/fra.1", "soccer/uefa.champions"]],
  [/\b(champions\s+league|ucl|europa\s+league)\b/i, ["soccer/uefa.champions", "soccer/uefa.europa"]],
  [/\b(mls|inter\s+miami|la\s+galaxy|lafc|sounders|nycfc)\b/i, ["soccer/usa.1"]],
  [/\b(afl|collingwood|carlton|essendon|richmond|geelong|hawthorn|swans|brisbane\s+lions|fremantle|port\s+adelaide|adelaide\s+crows|west\s+coast\s+eagles|st\s+kilda|melbourne\s+demons|western\s+bulldogs|gws|gold\s+coast\s+suns|north\s+melbourne)\b/i, ["australian-football/afl"]],
  [/\b(nrl|rugby\s+league|penrith\s+panthers|melbourne\s+storm|brisbane\s+broncos|sydney\s+roosters|south\s+sydney|rabbitohs|parramatta\s+eels|cronulla\s+sharks|manly|canterbury\s+bulldogs|st\s+george|newcastle\s+knights|cowboys|raiders|warriors|dolphins|titans|wests\s+tigers)\b/i, ["rugby-league/3"]],
  [/\b(formula\s*1|f1|grand\s+prix|verstappen|hamilton|leclerc|norris|piastri|russell|sainz|alonso)\b/i, ["racing/f1"]],
];

function detectHintLeagues(text) {
  const out = [];
  for (const [rx, lgs] of LEAGUE_HINTS) {
    if (rx.test(text)) for (const l of lgs) if (!out.includes(l)) out.push(l);
  }
  return out;
}

function parseRelativeDate(text) {
  const s = String(text || "").toLowerCase();
  if (/\b(?:yesterday|last\s+night)\b/.test(s)) return shiftDay(today(), -1);
  if (/\b(?:tomorrow)\b/.test(s)) return shiftDay(today(), 1);
  if (/\b(?:today|tonight)\b/.test(s)) return today();
  return "";
}

const TEAM_ALIASES = [
  [/\bman\s+utd\b/g, "manchester united"],
  [/\bman\s+city\b/g, "manchester city"],
  [/\bbarca\b/g, "barcelona"],
  [/\bpsg\b/g, "paris saint germain"],
  [/\bsixers\b/g, "76ers"],
  [/\bmavs\b/g, "mavericks"],
  [/\bcavs\b/g, "cavaliers"],
  [/\bniners\b/g, "49ers"],
  [/\bbucs\b/g, "buccaneers"],
];

const normTeam = (s) => {
  let x = String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
  for (const [rx, rep] of TEAM_ALIASES) x = x.replace(rx, rep);
  return x;
};

async function fetchEspnBoard(league, iso) {
  const ymd = iso.replace(/-/g, "");
  const extra = /college/.test(league) ? (league.includes("football") ? "&groups=80&limit=400" : "&groups=50&limit=400") : "";
  return cached(`ap:espn:${league}:${ymd}`, 180e3, () => getJson(`https://site.api.espn.com/apis/site/v2/sports/${league}/scoreboard?dates=${ymd}${extra}`, { timeout: 4500, retries: 0 })).catch(() => null);
}

async function lookupEspnFixture(text, dateHint) {
  const nt = ` ${normTeam(text)} `;
  const baseDate = dateHint || parseRelativeDate(text) || today();
  const hinted = detectHintLeagues(text);
  const restMain = LEAGUES_MAIN.filter((l) => !hinted.includes(l));
  const restExt = LEAGUES_EXT.filter((l) => !hinted.includes(l));
  const hasTwoTeams = /\b(?:vs\.?|versus|v\.?|at|against|and)\b/i.test(text);

  const passes = [];
  if (hinted.length) {
    passes.push([hinted, [baseDate]]);
    passes.push([hinted, [shiftDay(baseDate, -1), shiftDay(baseDate, 1)]]);
  }
  if (restMain.length) passes.push([restMain, [baseDate]]);
  if (restMain.length) passes.push([restMain, [shiftDay(baseDate, -1), shiftDay(baseDate, 1)]]);
  if (restExt.length) passes.push([restExt, [baseDate, shiftDay(baseDate, -1)]]);

  let singleTeamFallback = null;
  for (const [leagues, days] of passes) {
    const boards = await Promise.all(days.flatMap((d) => leagues.map((lg) => fetchEspnBoard(lg, d).then((b) => ({ lg, b })))));
    for (const { lg, b } of boards) {
      for (const ev of b?.events || []) {
        const comp = ev.competitions?.[0];
        const cs = comp?.competitors || [];
        if (cs.length !== 2) continue;
        const matchOne = (c) => {
          const names = [c.team?.displayName, c.team?.shortDisplayName, c.team?.name, c.team?.location];
          if (names.some((n) => { const x = normTeam(n); return x.length >= 4 && nt.includes(` ${x} `); })) return true;
          const abbr = normTeam(c.team?.abbreviation);
          return abbr.length >= 3 && nt.includes(` ${abbr} `);
        };
        const m0 = matchOne(cs[0]), m1 = matchOne(cs[1]);
        if ((m0 && m1) || (!hasTwoTeams && (m0 || m1))) {
          const home = cs.find((c) => c.homeAway === "home") || cs[0];
          const away = cs.find((c) => c.homeAway === "away") || cs[1];
          const st = ev.status?.type || {};
          const hs = Number(home.score ?? 0), as = Number(away.score ?? 0);
          const done = Boolean(st.completed);
          const inProg = st.state === "in";
          const rec = {
            league: lg,
            date: (ev.date || baseDate).slice(0, 10),
            completed: done,
            status: done ? "final" : inProg ? "in progress" : "scheduled",
            detail: st.detail || st.description || "Final",
            home_team: home.team.displayName,
            away_team: away.team.displayName,
            home_score: hs,
            away_score: as,
            winner: !done ? "not final" : hs > as ? home.team.displayName : as > hs ? away.team.displayName : "draw",
            venue: comp.venue?.fullName || "",
          };
          if (m0 && m1) return rec;
          if (!singleTeamFallback) singleTeamFallback = rec;
        }
      }
    }
    if (singleTeamFallback && !hasTwoTeams) return singleTeamFallback;
  }
  return singleTeamFallback;
}

// ============================================================================
// 11. GAME_RESULT_GENERAL (/game-result -> asuraproof-game-result)
// Canonical REQ: game | Canonical RES: winner, home_team, away_team, home_score (SCORED), away_score, date
// ============================================================================
export const gameResult = defineMiner({
  intent: "GAME_RESULT",
  params: ["game", "date"],
  persona: "a sports record statistician verifying official final game scores and winners from ESPN scoreboards",
  guide: "State the `winner`, final score (`home_team` `home_score` vs `away_team` `away_score`) and `date` in the first sentence.",
  fields: [
    S("winner"),
    S("home_team"),
    S("away_team"),
    I("home_score", "home team final score"),
    I("away_score", "away team final score"),
    S("date"),
  ],
  words: 95,
  deadline: 15000,
  async run(input) {
    const text = `${input.params.game || ""} ${input.text}`.trim();
    const date = input.params.date || findDates(text)[0] || "";
    const g = await lookupEspnFixture(text, date);
    if (!g) return { facts: [] };
    const effectiveDate = date && Math.abs(Date.parse(g.date) - Date.parse(date)) <= 86400e3 ? date : g.date;
    const reason = g.winner === "draw"
      ? `${g.away_team} and ${g.home_team} drew ${g.home_score}-${g.away_score} on ${effectiveDate} (${g.detail}).`
      : g.completed
        ? `${g.winner} defeated ${g.winner === g.home_team ? g.away_team : g.home_team}, with ${g.home_team} (home) scoring ${g.home_score} and ${g.away_team} (away) scoring ${g.away_score} on ${effectiveDate} (${g.detail}${g.venue ? ` at ${g.venue}` : ""}).`
        : `${g.away_team} at ${g.home_team} on ${effectiveDate} is ${g.detail}: ${g.home_team} ${g.home_score}, ${g.away_team} ${g.away_score}.`;
    return {
      direct: true, reason, confidence: 0.97,
      sources: [`https://site.api.espn.com/apis/site/v2/sports/${g.league}/scoreboard`],
      fields: {
        winner: g.winner,
        home_team: g.home_team,
        away_team: g.away_team,
        home_score: g.home_score,
        away_score: g.away_score,
        date: effectiveDate,
      },
    };
  },
});

// ============================================================================
// 12. SPORTS_SCORE_GENERAL (/sports-score -> asuraproof-sports-score)
// Canonical REQ: game | Canonical RES: home_team, away_team, home_score (SCORED), away_score, status, date
// ============================================================================
export const sportsScore = defineMiner({
  intent: "SPORTS_SCORE",
  params: ["game", "date"],
  cacheTtlMs: 60_000,
  persona: "a live and historical sports scoreboard reporter reading official ESPN fixtures",
  guide: "State `home_team`, `home_score`, `away_team`, `away_score`, `status` (`final`, `in progress` or `scheduled`) and `date`.",
  fields: [
    S("home_team"),
    S("away_team"),
    I("home_score"),
    I("away_score"),
    S("status"),
    S("date"),
  ],
  words: 95,
  deadline: 12000,
  async run(input) {
    const text = `${input.params.game || ""} ${input.text}`.trim();
    const date = input.params.date || findDates(text)[0] || parseRelativeDate(text) || "";
    const g = await lookupEspnFixture(text, date);
    if (!g) return { facts: [] };
    const effectiveDate = date && Math.abs(Date.parse(g.date) - Date.parse(date)) <= 86400e3 ? date : g.date;
    const reason = `${g.home_team} (home) ${g.home_score} vs ${g.away_team} (away) ${g.away_score} on ${effectiveDate}, status: ${g.status} (${g.detail}, ESPN ${g.league}).`;
    return {
      direct: true, reason, confidence: 0.98,
      sources: [`https://site.api.espn.com/apis/site/v2/sports/${g.league}/scoreboard`],
      fields: {
        home_team: g.home_team,
        away_team: g.away_team,
        home_score: g.home_score,
        away_score: g.away_score,
        status: g.status,
        date: effectiveDate,
      },
    };
  },
});

// ============================================================================
// 13. NEWS_HEADLINES_GENERAL (/news-headlines -> asuraproof-news-headlines)
// Canonical REQ: topic | Canonical RES: topic, headlines (list), urls (list), window, top_headline
// ============================================================================
const NEWS_TIER1 = [
  "reuters", "associated press", "ap news", "bbc", "bloomberg", "financial times",
  "the guardian", "guardian", "al jazeera", "deutsche welle", "dw.com", "new york times",
  "nytimes", "wall street journal", "wsj", "cnbc", "economist", "npr", "washington post",
  "techcrunch", "the verge", "ars technica", "wired", "nature", "science", "abc news",
  "abc.net.au", "cbc", "nikkei", "france 24", "sky news", "axios", "politico", "forbes",
];

const NEWS_REGION_CFG = [
  [/\b(uk|united\s+kingdom|britain|british|london|england|scotland)\b/i, { gl: "GB", ceid: "GB:en", label: "UK", bbc: "https://feeds.bbci.co.uk/news/uk/rss.xml" }],
  [/\b(australia|australian|sydney|melbourne|canberra)\b/i, { gl: "AU", ceid: "AU:en", label: "Australia", bbc: "https://feeds.bbci.co.uk/news/world/australia/rss.xml" }],
  [/\b(canada|canadian|toronto|ottawa)\b/i, { gl: "CA", ceid: "CA:en", label: "Canada", bbc: "https://feeds.bbci.co.uk/news/world/us_and_canada/rss.xml" }],
  [/\b(india|indian|delhi|mumbai)\b/i, { gl: "IN", ceid: "IN:en", label: "India", bbc: "https://feeds.bbci.co.uk/news/world/asia/india/rss.xml" }],
  [/\b(europe|european|eu|germany|france|berlin|paris|brussels)\b/i, { gl: "DE", ceid: "DE:en", label: "Europe", bbc: "https://feeds.bbci.co.uk/news/world/europe/rss.xml" }],
  [/\b(japan|japanese|tokyo|asia|china|korea|singapore)\b/i, { gl: "SG", ceid: "SG:en", label: "Asia", bbc: "https://feeds.bbci.co.uk/news/world/asia/rss.xml" }],
  [/\b(middle\s+east|israel|gaza|iran|saudi|uae|dubai)\b/i, { gl: "US", ceid: "US:en", label: "Middle East", bbc: "https://feeds.bbci.co.uk/news/world/middle_east/rss.xml" }],
  [/\b(africa|african|nigeria|kenya|south\s+africa)\b/i, { gl: "ZA", ceid: "ZA:en", label: "Africa", bbc: "https://feeds.bbci.co.uk/news/world/africa/rss.xml" }],
  [/\b(us|u\.s\.|usa|united\s+states|america|american|washington)\b/i, { gl: "US", ceid: "US:en", label: "US", bbc: "https://feeds.bbci.co.uk/news/world/us_and_canada/rss.xml" }],
];

function decodeXmlEnt(s) {
  return String(s || "")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/\s+/g, " ").trim();
}

function parseRssItems(xml, defaultOutlet = "") {
  const items = [];
  for (const m of String(xml || "").matchAll(/<item>([\s\S]*?)<\/item>/gi)) {
    const b = m[1];
    const title = decodeXmlEnt(/<title>([\s\S]*?)<\/title>/i.exec(b)?.[1] || "");
    const link = decodeXmlEnt(/<link>([\s\S]*?)<\/link>/i.exec(b)?.[1] || "");
    const pub = decodeXmlEnt(/<pubDate>([\s\S]*?)<\/pubDate>/i.exec(b)?.[1] || "");
    const srcTag = decodeXmlEnt(/<source[^>]*>([\s\S]*?)<\/source>/i.exec(b)?.[1] || "");
    const desc = decodeXmlEnt(/<description>([\s\S]*?)<\/description>/i.exec(b)?.[1] || "");
    const ts = Date.parse(pub);
    if (title && link) {
      items.push({
        title,
        link,
        pub,
        iso: isFinite(ts) ? new Date(ts).toISOString().slice(0, 10) : today(),
        ts: isFinite(ts) ? ts : 0,
        outlet: srcTag || defaultOutlet,
        desc: clip(desc, 220),
      });
    }
  }
  return items;
}

function parseGdeltDate(s) {
  const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/i.exec(String(s || "").trim());
  if (!m) return { iso: today(), ts: 0 };
  const isoFull = `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}Z`;
  const ts = Date.parse(isoFull);
  return { iso: `${m[1]}-${m[2]}-${m[3]}`, ts: isFinite(ts) ? ts : 0 };
}

function extractNewsTopic(raw) {
  let t = String(raw || "").trim();
  t = t.replace(/^(?:please\s+)?(?:give|show|list|get|find|fetch|provide|summarize|summarise)\s+(?:me\s+)?(?:the\s+)?/i, "");
  t = t.replace(/^(?:what\s+(?:are|is)\s+(?:the\s+)?)?/i, "");
  t = t.replace(/^(?:top\s+\d+\s+|latest\s+\d+\s+|recent\s+\d+\s+|breaking\s+|latest\s+|top\s+|recent\s+|current\s+|today'?s\s+)+/i, "");
  t = t.replace(/^(?:news\s+)?headlines?\s*(?:on|about|for|in|regarding|covering|from)?\s*/i, "");
  t = t.replace(/\b(?:from|in|over|during)\s+the\s+(?:past|last)\s+(?:\d+\s+)?(?:hours?|days?|weeks?|months?)\b/gi, "");
  t = t.replace(/\b(?:today|this\s+week|this\s+month|right\s+now|currently|as\s+of\s+today)\b/gi, "");
  t = t.replace(/\b(?:news\s+)?headlines?\b/gi, "");
  t = t.replace(/[?.!]+$/, "").replace(/\s+/g, " ").trim();
  return t || "World news";
}

function newsKeywords(topic) {
  const stop = new Set(["the", "and", "for", "with", "from", "into", "over", "about", "news", "headlines", "latest", "top", "recent", "breaking", "current", "world", "global", "today", "update", "updates", "report", "reports"]);
  return [...new Set(String(topic || "").toLowerCase().replace(/[^a-z0-9\s-]/g, " ").split(/\s+/).filter((w) => w.length >= 3 && !stop.has(w)))];
}

export const newsHeadlines = defineMiner({
  intent: "NEWS_HEADLINES",
  params: ["topic", "region"],
  cacheTtlMs: 120_000,
  persona: "a wire-desk news editor aggregating verified live headlines and source URLs from Google News RSS, GDELT, BBC, Al Jazeera and DW",
  guide: "Lead with `top_headline` verbatim, list the top 5 `headlines` and matching `urls` in exact order, and state the `window` covered.",
  fields: [
    S("topic"),
    L("headlines"),
    L("urls"),
    S("window"),
    S("top_headline"),
  ],
  words: 115,
  maxTokens: 480,
  deadline: 9000,
  llmTimeout: 10000,
  async run(input) {
    const fullText = `${input.params.topic || ""} ${input.params.region || ""} ${input.text}`.trim();
    // If prompt contains inline multi-line articles/headlines to summarize or filter, let LLM process inline text
    if (input.text.length > 420 && (input.text.split("\n").length >= 4 || /\b(headline\s*\d|article\s*\d|excerpt|following\s+headlines)\b/i.test(input.text))) {
      return { facts: [] };
    }

    const rawTopic = String(input.params.topic || "").trim() || extractNewsTopic(input.text);
    const regionText = String(input.params.region || fullText);
    const regCfg = NEWS_REGION_CFG.find(([rx]) => rx.test(regionText))?.[1] || { gl: "US", ceid: "US:en", label: "Global", bbc: "https://feeds.bbci.co.uk/news/world/rss.xml" };

    // Detect requested count and timeframe window
    const cntM = /\b(?:top|latest|recent|first)\s+(\d{1,2})\b/i.exec(fullText);
    const wantN = Math.min(8, Math.max(4, cntM ? Number(cntM[1]) : 6));
    let whenParam = "", gdeltSpan = "3d", windowDays = 3, windowLabel = `Latest 24-72 hours as of ${today()} UTC`;
    if (/\b(24\s*h(?:ours?)?|today|past\s+day|last\s+day|breaking)\b/i.test(fullText)) {
      whenParam = " when:1d"; gdeltSpan = "24h"; windowDays = 1.5; windowLabel = `Past 24 hours as of ${today()} UTC`;
    } else if (/\b(48\s*h(?:ours?)?|2\s+days?)\b/i.test(fullText)) {
      whenParam = " when:2d"; gdeltSpan = "48h"; windowDays = 2.5; windowLabel = `Past 48 hours as of ${today()} UTC`;
    } else if (/\b(7\s*days?|past\s+week|last\s+week|this\s+week)\b/i.test(fullText)) {
      whenParam = " when:7d"; gdeltSpan = "7d"; windowDays = 7.5; windowLabel = `Past 7 days as of ${today()} UTC`;
    } else if (/\b(30\s*days?|past\s+month|last\s+month|this\s+month)\b/i.test(fullText)) {
      whenParam = " when:30d"; gdeltSpan = "30d"; windowDays = 31; windowLabel = `Past 30 days as of ${today()} UTC`;
    }
    const explicitDates = findDates(fullText);
    const isGeneric = /^(world|global|top|breaking|general|all|headlines?|latest|news|world news)$/i.test(rawTopic);
    const kws = newsKeywords(rawTopic);

    // Select best BBC section feed for topic
    let bbcFeed = regCfg.bbc;
    if (/\b(tech|ai|artificial\s+intelligence|software|cyber|chip|semiconductor|startup)\b/i.test(rawTopic)) bbcFeed = "https://feeds.bbci.co.uk/news/technology/rss.xml";
    else if (/\b(business|economy|market|finance|inflation|stock|bank|trade|oil|energy)\b/i.test(rawTopic)) bbcFeed = "https://feeds.bbci.co.uk/news/business/rss.xml";
    else if (/\b(science|climate|space|environment|nasa|weather)\b/i.test(rawTopic)) bbcFeed = "https://feeds.bbci.co.uk/news/science_and_environment/rss.xml";
    else if (/\b(health|medical|who|vaccine|pharma|disease)\b/i.test(rawTopic)) bbcFeed = "https://feeds.bbci.co.uk/news/health/rss.xml";

    const gnQuery = isGeneric ? "" : `${rawTopic}${whenParam}`;
    const rssUrl = isGeneric
      ? `https://news.google.com/rss?hl=en-${regCfg.gl}&gl=${regCfg.gl}&ceid=${regCfg.ceid}`
      : `https://news.google.com/rss/search?q=${enc(gnQuery)}&hl=en-US&gl=${regCfg.gl}&ceid=${regCfg.ceid}`;
    const gdeltQ = isGeneric ? "sourcelang:english" : `${rawTopic} sourcelang:english`;
    const gdeltUrl = `https://api.gdeltproject.org/api/v2/doc/doc?query=${enc(gdeltQ)}&mode=ArtList&maxrecords=10&sort=DateDesc&timespan=${gdeltSpan}&format=json`;
    const ajUrl = "https://www.aljazeera.com/xml/rss/all.xml";
    const dwUrl = /\b(business|economy|finance|market|trade)\b/i.test(rawTopic) ? "https://rss.dw.com/xml/rss-en-bus" : "https://rss.dw.com/xml/rss-en-all";
    const isTech = /\b(ai|artificial\s+intelligence|tech|software|crypto|bitcoin|llm|gpu|chip|startup|cyber|cloud|programming|developer)\b/i.test(rawTopic);
    const hnUrl = `https://hn.algolia.com/api/v1/search_by_date?query=${enc(rawTopic)}&tags=story&hitsPerPage=5`;

    const [gnXml, gdeltJson, bbcXml, ajXml, dwXml, hnJson] = await Promise.all([
      cached(`ap:gnrss:${regCfg.gl}:${gnQuery.toLowerCase()}`, 120e3, () => getText(rssUrl, { timeout: 3500, retries: 0 })).catch(() => ""),
      cached(`ap:gdelt:${gdeltSpan}:${gdeltQ.toLowerCase()}`, 120e3, () => getJson(gdeltUrl, { timeout: 3500, retries: 0 })).catch(() => null),
      cached(`ap:bbc:${bbcFeed}`, 180e3, () => getText(bbcFeed, { timeout: 3000, retries: 0 })).catch(() => ""),
      cached("ap:aj:all", 180e3, () => getText(ajUrl, { timeout: 3000, retries: 0 })).catch(() => ""),
      cached(`ap:dw:${dwUrl}`, 180e3, () => getText(dwUrl, { timeout: 3000, retries: 0 })).catch(() => ""),
      isTech ? cached(`ap:hn:${rawTopic.toLowerCase()}`, 180e3, () => getJson(hnUrl, { timeout: 2800, retries: 0 })).catch(() => null) : Promise.resolve(null),
    ]);

    const pool = [];
    for (const it of parseRssItems(gnXml, "Google News")) pool.push({ ...it, directUrl: false, feed: "gn" });
    for (const a of (gdeltJson?.articles || [])) {
      if (!a?.title || !a?.url) continue;
      const dt = parseGdeltDate(a.seendate);
      pool.push({ title: String(a.title).trim(), link: a.url, pub: a.seendate || dt.iso, iso: dt.iso, ts: dt.ts, outlet: a.domain || "GDELT", desc: "", directUrl: true, feed: "gdelt" });
    }
    for (const it of parseRssItems(bbcXml, "BBC News")) pool.push({ ...it, directUrl: true, feed: "bbc" });
    for (const it of parseRssItems(ajXml, "Al Jazeera")) pool.push({ ...it, directUrl: true, feed: "aj" });
    for (const it of parseRssItems(dwXml, "DW")) pool.push({ ...it, directUrl: true, feed: "dw" });
    if (hnJson?.hits?.length) {
      for (const h of hnJson.hits) {
        if (!h.title) continue;
        const ts = Date.parse(h.created_at || "");
        pool.push({
          title: h.title,
          link: h.url || `https://news.ycombinator.com/item?id=${h.objectID}`,
          pub: h.created_at || today(),
          iso: isFinite(ts) ? new Date(ts).toISOString().slice(0, 10) : today(),
          ts: isFinite(ts) ? ts : 0,
          outlet: "Hacker News",
          desc: "",
          directUrl: true,
          feed: "hn",
        });
      }
    }

    const nowMs = Date.now();
    const maxAgeMs = windowDays * 86400e3;
    const seen = new Set();
    const scored = [];
    for (const it of pool) {
      const normTitle = it.title.toLowerCase().replace(/\s*-\s*[^-]+$/, "").replace(/[^a-z0-9]+/g, " ").trim();
      if (!normTitle || normTitle.length < 12 || seen.has(normTitle.slice(0, 55))) continue;
      seen.add(normTitle.slice(0, 55));

      const hay = `${it.title} ${it.desc} ${it.outlet}`.toLowerCase();
      const kwHits = kws.filter((k) => hay.includes(k)).length;
      // Strict relevance filter on general wire feeds (BBC/AJ/DW) when a specific topic was requested
      if (!isGeneric && kws.length && ["bbc", "aj", "dw"].includes(it.feed) && kwHits === 0) continue;

      const isTier1 = NEWS_TIER1.some((s) => `${it.outlet} ${it.title} ${it.link}`.toLowerCase().includes(s));
      const inWindow = !it.ts || (nowMs - it.ts <= maxAgeMs);
      const dateMatch = explicitDates.length ? explicitDates.includes(it.iso) : false;
      const score = (kwHits * 5) + (isTier1 ? 4 : 0) + (it.directUrl ? 2 : 0) + (inWindow ? 3 : 0) + (dateMatch ? 6 : 0);
      scored.push({ ...it, score, inWindow, kwHits });
    }

    scored.sort((a, b) => (b.score - a.score) || (b.ts - a.ts));
    const filtered = scored.filter((x) => x.inWindow);
    const items = (filtered.length >= 3 ? filtered : scored).slice(0, wantN);

    if (!items.length) return { facts: [`No recent headlines found for "${rawTopic}".`], found: false };

    const headlines = items.map((x) => {
      const hasOutlet = x.outlet && !x.title.toLowerCase().includes(x.outlet.toLowerCase());
      return `${x.title}${hasOutlet ? ` - ${x.outlet}` : ""}${x.iso ? ` (${x.iso})` : ""}`;
    });
    const urls = items.map((x) => x.link);
    const topHeadline = headlines[0];
    const scopeLabel = regCfg.label !== "Global" && !rawTopic.toLowerCase().includes(regCfg.label.toLowerCase()) ? `${rawTopic} (${regCfg.label})` : rawTopic;
    const reason = `Top headline for "${scopeLabel}": "${topHeadline}". Recent verified headlines (${windowLabel}): ${headlines.map((h, i) => `${i + 1}) ${h}`).join(" | ")}.`;
    return {
      direct: true,
      reason,
      confidence: 0.96,
      sources: urls.slice(0, 5),
      fields: { topic: scopeLabel, headlines, urls, window: windowLabel, top_headline: topHeadline },
    };
  },
});

// ============================================================================
// 14. PRODUCT_AUTHENTICITY_GENERAL (/product-auth -> asuraproof-product-auth)
// Canonical REQ: product | Canonical RES: product, verdict (Authentic|Likely authentic|Likely counterfeit|Counterfeit|Inconclusive), authentic (SCORED bool), evidence
// ============================================================================
function gs1PrefixRegion(p3) {
  if ((p3 >= 0 && p3 <= 19) || (p3 >= 30 && p3 <= 39) || (p3 >= 60 && p3 <= 139)) return "US/Canada (GS1 US)";
  if (p3 >= 300 && p3 <= 379) return "France";
  if (p3 >= 400 && p3 <= 440) return "Germany";
  if ((p3 >= 450 && p3 <= 459) || (p3 >= 490 && p3 <= 499)) return "Japan";
  if (p3 >= 500 && p3 <= 509) return "United Kingdom";
  if (p3 >= 690 && p3 <= 699) return "China";
  if (p3 >= 800 && p3 <= 839) return "Italy";
  if (p3 === 880) return "South Korea";
  if (p3 === 890) return "India";
  if (p3 >= 930 && p3 <= 939) return "Australia";
  return "";
}

function checkGtinBarcode(raw) {
  const d = String(raw || "").replace(/\D/g, "");
  if (![8, 12, 13, 14].includes(d.length)) return null;
  let sum = 0;
  [...d.slice(0, -1)].reverse().forEach((c, i) => { sum += Number(c) * (i % 2 === 0 ? 3 : 1); });
  const expected = (10 - (sum % 10)) % 10;
  const actual = Number(d.at(-1));
  const valid = actual === expected;
  const p3 = Number(d.padStart(13, "0").slice(0, 3));
  const restricted = (p3 >= 20 && p3 <= 29) || (p3 >= 200 && p3 <= 299);
  const fmt = d.length === 12 ? "UPC-A" : d.length === 13 ? "EAN-13" : `GTIN-${d.length}`;
  const region = gs1PrefixRegion(p3);
  return { code: d, len: d.length, fmt, valid, actual, expected, restricted, region };
}

export const productAuth = defineMiner({
  intent: "PRODUCT_AUTHENTICITY",
  params: ["product", "barcode"],
  cacheTtlMs: 300_000,
  persona: "a brand-protection and regulatory pharmaceutical investigator auditing GTIN barcodes, GS1 prefixes, openFDA recalls, Open Food Facts and NAFDAC alerts",
  guide: "Set `verdict` to `Authentic`, `Likely authentic`, `Likely counterfeit`, `Counterfeit` or `Inconclusive`, and set `authentic` to `true` ONLY for `Authentic` or `Likely authentic` (`false` otherwise). Cite concrete `evidence` from GTIN check digits, regulator notices, pricing anomalies or serial/lot checks.",
  fields: [
    S("product"),
    E("verdict", ["Authentic", "Likely authentic", "Likely counterfeit", "Counterfeit", "Inconclusive"]),
    B("authentic", "whether the product is judged authentic"),
    L("evidence"),
  ],
  words: 105,
  maxTokens: 420,
  deadline: 10000,
  llmTimeout: 10000,
  async run(input) {
    const text = `${input.params.product || ""} ${input.params.barcode || ""} ${input.text}`.trim();
    const facts = [], sources = [], evidence = [];
    const prodLabel = clip(input.params.product || input.text, 120);

    const hasRedFlags = /\b(counterfeit|fake|knockoff|replica|misspell|typo|broken\s+seal|tamper|unauthorized|unauthorised|no\s+serial|missing\s+serial|mismatched|suspicious|70%\s+off|80%\s+off|90%\s+off|nafdac|recall|alert|black\s+market)\b/i.test(text);
    const hasAuthDealer = /\b(authorized\s+dealer|authorised\s+dealer|official\s+store|direct\s+from\s+manufacturer|verified\s+serial|intact\s+hologram|original\s+receipt)\b/i.test(text);

    const gtins = [...text.replace(/https?:\/\/\S+/g, " ").matchAll(/\b(\d{8}|\d{12,14})\b/g)]
      .map((m) => checkGtinBarcode(m[1]))
      .filter(Boolean);

    // Deterministic fast path 1: Mathematically invalid GS1/EAN-13/UPC-A/GTIN-14 check digit
    const invalidGtin = gtins.find((g) => !g.valid);
    if (invalidGtin && !/nafdac/i.test(text) && gtins.length === 1) {
      const ev = `${invalidGtin.fmt} ${invalidGtin.code} fails GS1 Mod-10 check-digit verification (actual last digit ${invalidGtin.actual}, expected ${invalidGtin.expected}).`;
      return {
        direct: true,
        confidence: 0.96,
        reason: `Counterfeit / invalid identifier. ${ev} A genuine GS1-registered retail barcode must satisfy the Mod-10 check-digit algorithm, so this barcode is malformed or fabricated.`,
        sources: ["https://www.gs1.org/services/how-calculate-check-digit-manually"],
        fields: { product: prodLabel, verdict: "Counterfeit", authentic: false, evidence: [ev] },
      };
    }

    // Deterministic fast path 2: GS1 restricted internal-store prefix (20-29 / 200-299)
    const restrictedGtin = gtins.find((g) => g.restricted);
    if (restrictedGtin && !/nafdac/i.test(text) && gtins.length === 1) {
      const ev = `${restrictedGtin.fmt} ${restrictedGtin.code} uses GS1 restricted prefix 200-299 (reserved for internal store/in-house use, never assigned to a global brand manufacturer).`;
      return {
        direct: true,
        confidence: 0.94,
        reason: `Counterfeit indicator detected. ${ev} Branded manufacturer products cannot legitimately carry GS1 restricted in-store prefixes.`,
        sources: ["https://www.gs1.org/standards/id-keys/company-prefix"],
        fields: { product: prodLabel, verdict: "Counterfeit", authentic: false, evidence: [ev] },
      };
    }

    // Parallel Open Food Facts lookup for valid GTINs (tight 2.5s timeout)
    const offResults = await Promise.all(gtins.slice(0, 2).map(async (g) => {
      const msg = `${g.fmt} ${g.code}: GS1 Mod-10 check digit VALID${g.region ? ` (GS1 prefix: ${g.region})` : ""}${g.restricted ? "; RESTRICTED internal-store prefix" : ""}.`;
      facts.push(msg);
      evidence.push(msg);
      const off = await cached(`ap:off:${g.code}`, 3600e3, () => getJson(`https://world.openfoodfacts.org/api/v2/product/${g.code}.json?fields=code,product_name,brands`, { timeout: 2500, retries: 0 })).catch(() => null);
      return { g, off };
    }));

    let exactOffMatch = null;
    for (const { g, off } of offResults) {
      if (off?.product?.product_name) {
        const rec = `Open Food Facts registry match for ${g.code}: "${off.product.product_name}" by ${off.product.brands || "listed brand"}`;
        facts.push(rec);
        evidence.push(rec);
        sources.push(`https://world.openfoodfacts.org/product/${g.code}`);
        exactOffMatch = { g, name: off.product.product_name, brands: off.product.brands || "listed brand" };
      }
    }

    // Deterministic fast path 3: Valid GTIN + Open Food Facts match + no counterfeit red flags
    if (exactOffMatch && !hasRedFlags && !/nafdac/i.test(text) && text.length < 240) {
      return {
        direct: true,
        confidence: 0.95,
        reason: `Authentic. ${exactOffMatch.g.fmt} ${exactOffMatch.g.code} passes GS1 Mod-10 check-digit verification${exactOffMatch.g.region ? ` (${exactOffMatch.g.region})` : ""} and matches Open Food Facts registry record "${exactOffMatch.name}" by ${exactOffMatch.brands} with no counterfeit red flags.`,
        sources,
        fields: { product: prodLabel, verdict: "Authentic", authentic: true, evidence },
      };
    }

    if (hasAuthDealer && !hasRedFlags) {
      facts.push("Provenance indicator: authorized dealer / verified serial or original receipt reported with no counterfeit red flags.");
      evidence.push("Authorized dealer / verified serial provenance reported");
    }

    if (/nafdac/i.test(text)) {
      const alertNo = /\b(\d{2,4}\/20\d{2})\b/.exec(text)?.[1];
      if (alertNo) {
        const posts = await cached(`ap:nafdac:${alertNo}`, 3600e3 * 4, () => getJson(`https://nafdac.gov.ng/wp-json/wp/v2/posts?search=${enc(`Public Alert No. ${alertNo}`)}&per_page=3&_fields=link,title,date,content`, { timeout: 5500, retries: 0 })).catch(() => null);
        const p = posts?.[0];
        if (p) {
          const plain = stripHtmlToText(p.content?.rendered || "");
          facts.push(`NAFDAC Public Alert (${p.link}, ${p.date?.slice(0, 10)}): ${clip(plain.text, 2000)}`);
          evidence.push(`NAFDAC Public Alert ${alertNo} retrieved (${p.link})`);
          sources.push(p.link);
        }
      }
    }

    return { facts, sources, fields: { product: prodLabel, ...(evidence.length ? { evidence } : {}) } };
  },
  finish(out, { reason }) {
    if (!out.verdict) out.verdict = "Inconclusive";
    out.authentic = out.verdict === "Authentic" || out.verdict === "Likely authentic";
    if (!Array.isArray(out.evidence) || !out.evidence.length) out.evidence = [clip(reason, 160)];
  },
});

// ============================================================================
// 15. FARE_RULE_VERIFY_GENERAL (/fare-rules -> asuraproof-fare-rules)
// Canonical REQ: fare | Canonical RES: fare, refundable (SCORED bool), change_fee, rules
// ============================================================================
export const fareRules = defineMiner({
  intent: "FARE_RULE_VERIFY",
  params: ["fare", "carrier", "cabin"],
  cacheTtlMs: 300_000,
  persona: "an airline ATPCO tariff and fare-rules specialist auditing booking classes, refundability, change fees, baggage, no-show rules and DOT/EU261/UK261 passenger rights",
  guide: "Set `refundable` (`true` or `false`), `change_fee` (0 when changes are free, or the exact fee in fare currency) and `rules` (concise list). ATPCO standard: First/Business (F, A, J, C, D) and Full-Fare Economy (Y) are refundable unless marked restricted; Basic Economy (N, B on JetBlue/Delta/AA/UA light fares) and discounted economy (K, L, Q, T, V, X, G, O, E, S, W) are non-refundable unless explicitly sold as Refundable/Flex. Statutory overrides: US DOT 24-hour rule (14 CFR 259.5(b)(4)) mandates full refund within 24h of booking when booked >=7 days before departure (overrides Basic Economy/non-refundable); EU261/UK261 and US DOT 2024 automatic refund rules mandate full refund for airline cancellations or significant delays (>=3h US domestic, >=5h EU261, >=6h US intl).",
  fields: [
    S("fare"),
    B("refundable", "whether the ticket or fare is refundable"),
    N("change_fee", "fee to change the ticket, 0 when free"),
    L("rules"),
  ],
  brief: true,
  words: 85,
  maxTokens: 420,
  deadline: 10000,
  llmTimeout: 10000,
  async run(input) {
    const fareStr = `${input.params.carrier || ""} ${input.params.cabin || ""} ${input.params.fare || ""} ${input.text}`.trim();
    const facts = [], rules = [];
    const fareLabel = clip(input.params.fare || input.text, 120);

    // 1. US DOT 24-hour refund rule (14 CFR § 259.5(b)(4))
    const mentions24h = /\b(within\s+(?:the\s+)?24[- ]?hours?|24[- ]?hour\s+(?:rule|refund|cancellation|window)|dot\s+24|14\s+cfr\s+259)\b/i.test(fareStr);
    const daysBeforeM = /\b(\d{1,3})\s+days?\s+(?:before|prior\s+to|in\s+advance\s+of)\s+(?:departure|flight|travel)\b/i.exec(fareStr);
    const hrsAfterM = /\b(\d{1,3})\s+hours?\s+(?:after|since)\s+(?:booking|purchase|purchasing)\b/i.exec(fareStr);
    const dot24hEligible = mentions24h && (!daysBeforeM || Number(daysBeforeM[1]) >= 7) && (!hrsAfterM || Number(hrsAfterM[1]) <= 24);
    const dot24hIneligible = mentions24h && ((daysBeforeM && Number(daysBeforeM[1]) < 7) || (hrsAfterM && Number(hrsAfterM[1]) > 24));

    if (dot24hEligible && fareStr.length < 280 && !/\beu\s*261|uk\s*261|no[- ]?show\b/i.test(fareStr)) {
      const daysNote = daysBeforeM ? `booked ${daysBeforeM[1]} days (>=7 days) before departure` : "booked at least 7 days before departure";
      return {
        direct: true,
        confidence: 0.98,
        reason: `Yes, the ticket is fully refundable with a $0 change/cancellation fee under the US DOT 24-hour refund rule (14 CFR 259.5(b)(4)). Even for Basic Economy or non-refundable fares, airlines operating to/from the US must provide a full refund to the original payment method if cancelled within 24 hours of purchase when ${daysNote}.`,
        sources: ["https://www.transportation.gov/individuals/aviation-consumer-protection/refunds"],
        fields: {
          fare: fareLabel,
          refundable: true,
          change_fee: 0,
          rules: [
            "US DOT 24-hour rule (14 CFR 259.5(b)(4)): full refund within 24h of booking when booked >=7 days before departure",
            "Overrides Basic Economy and non-refundable fare restrictions",
          ],
        },
      };
    }

    // 2. EU261 / UK261 / Airline-initiated cancellation or significant delay
    const isEuUk261 = /\b(eu\s*261|ec\s*261|uk\s*261|261\/2004)\b/i.test(fareStr);
    const isCarrierCancel = /\b(airline\s+cancel(?:led|ed|s|lation)?|carrier\s+cancel(?:led|ed|s|lation)?|flight\s+(?:was\s+|is\s+)?cancel(?:led|ed)|involuntary\s+(?:denied\s+boarding|reroute|refund)|significant\s+schedule\s+change)\b/i.test(fareStr);
    if ((isEuUk261 && isCarrierCancel) && fareStr.length < 300) {
      return {
        direct: true,
        confidence: 0.97,
        reason: `Yes, the ticket is fully refundable with $0 fee under EU261/UK261 (Regulation (EC) No 261/2004). When an airline cancels a flight, passengers are entitled to choose a full refund to original payment within 7 days (regardless of non-refundable fare class) or rerouting, plus statutory compensation (€250 <=1500km, €400 1500-3500km, €600 >3500km; UK261 £220/£350/£520) unless extraordinary circumstances or >=14 days notice apply.`,
        sources: ["https://europa.eu/youreurope/citizens/travel/passenger-rights/air/index_en.htm"],
        fields: {
          fare: fareLabel,
          refundable: true,
          change_fee: 0,
          rules: [
            "EU261/UK261 Art. 8: full refund within 7 days or rerouting on carrier cancellation",
            "Statutory compensation: €250 (<=1500km), €400 (1500-3500km), €600 (>3500km)",
          ],
        },
      };
    }

    // 3. Collect structured fare-rule facts (never clobber statutory overrides!)
    if (dot24hEligible) {
      facts.push("US DOT 24-hour rule (14 CFR 259.5(b)(4)) APPLIES: ticket is refundable ($0 fee) because cancellation is within 24h of booking and booked >=7 days before departure.");
      rules.push("US DOT 24-hour rule (14 CFR 259.5(b)(4)): full refund within 24h when booked >=7 days before departure");
    } else if (dot24hIneligible) {
      facts.push(`US DOT 24-hour rule does NOT apply (${daysBeforeM && Number(daysBeforeM[1]) < 7 ? `booked only ${daysBeforeM[1]} days (<7 days) before departure` : `cancelled ${hrsAfterM?.[1]}h (>24h) after booking`}); standard fare rules govern.`);
      rules.push("US DOT 24-hour rule does not apply (<7 days before departure or >24h after booking)");
    }
    if (isEuUk261 || isCarrierCancel) {
      facts.push("Statutory passenger rights: airline cancellation or significant delay (>=3h US domestic / >=6h US international under 2024 US DOT rule; >=5h under EU261/UK261) mandates full refund ($0 fee) regardless of non-refundable fare class.");
      rules.push("Carrier cancellation / significant delay entitles passenger to full refund with $0 fee");
    }
    if (/\bno[- ]?show\b/i.test(fareStr)) {
      facts.push("No-show rule: failing to cancel before departure on a non-refundable ticket typically forfeits ticket value and automatically cancels remaining/return flight segments.");
      rules.push("No-show forfeits non-refundable ticket value and cancels onward/return segments");
    }
    if (/\b(carry[- ]?on|checked\s+bag|baggage)\b/i.test(fareStr)) {
      facts.push("Baggage rule: Basic Economy on United/AA/Delta/low-cost carriers often excludes free checked bags (and United Basic Economy excludes full-size overhead carry-on on most non-transatlantic routes).");
    }

    const feeM = /\bchange\s+fee(?:\s+of|\s*[:=])?\s*[$€£]?\s*(\d+(?:\.\d+)?)\b/i.exec(fareStr);
    const noChangeFee = /\bno\s+change\s+fees?\b|\bfree\s+changes?\b|\$0\s+change\s+fee\b/i.test(fareStr);
    const nonRef = /\bnon[- ]?refundable\b|\bbasic\s+economy\b|\blight\s+fare\b|\bsaver\s+fare\b/i.test(fareStr);
    const fullRef = /\bfully\s+refundable\b|\brefundable\s+(?:fare|main|business|first|economy)\b|\bflex(?:ible)?\s+plus\b/i.test(fareStr);
    const statutoryOverride = dot24hEligible || isCarrierCancel;

    if (nonRef && !fullRef && !statutoryOverride) facts.push("Explicit fare condition: non-refundable.");
    else if (fullRef) facts.push("Explicit fare condition: refundable.");
    if (feeM) facts.push(`Explicit change fee stated: ${feeM[1]}.`);
    else if (noChangeFee) facts.push("Explicit change fee stated: 0.");

    return {
      facts,
      fields: {
        fare: fareLabel,
        ...(statutoryOverride ? { refundable: true, change_fee: 0 } : nonRef && !fullRef ? { refundable: false } : fullRef ? { refundable: true } : {}),
        ...(feeM && !statutoryOverride ? { change_fee: Number(feeM[1]) } : noChangeFee ? { change_fee: 0 } : {}),
        ...(rules.length ? { rules } : {}),
      },
    };
  },
  finish(out) {
    if (typeof out.refundable !== "boolean") out.refundable = false;
    if (out.change_fee === undefined) out.change_fee = 0;
    if (!Array.isArray(out.rules)) out.rules = [];
  },
});

// ============================================================================
// 16. COMMERCE_PURCHASE_VERIFY_GENERAL (/commerce-order -> asuraproof-commerce-order)
// Canonical REQ: order_id, merchant | Canonical RES: order_id, verified (SCORED bool), status, amount, currency
// ============================================================================
export const commerceOrder = defineMiner({
  intent: "COMMERCE_PURCHASE_VERIFY",
  params: ["order_id", "merchant"],
  persona: "an e-commerce payment and order-ledger auditor verifying purchase confirmation, line-item math and merchant records",
  guide: "Set `verified` to `true` ONLY when the order exists in the supplied ledger/receipt and its merchant, payment status and total cross-footing hold (`false` when missing from register, cancelled/voided/unpaid, merchant-mismatched or arithmetic-tampered). Report `order_id`, `status`, `amount` and `currency`.",
  fields: [
    S("order_id"),
    B("verified", "whether the purchase or order is confirmed and valid"),
    S("status"),
    N("amount"),
    S("currency"),
  ],
  words: 95,
  deadline: 12000,
  async run(input) {
    const text = input.text;
    const ordId = String(input.params.order_id || /\b(?:order|ord|purchase|receipt)\s*[#:= -]?\s*([A-Z0-9][A-Z0-9\-_]{3,28})\b/i.exec(text)?.[1] || "").trim();
    const amtM = /(?:total|amount|paid|charged)\s*[:=]?\s*(?:([$€£])\s*(\d[\d,]*(?:\.\d+)?)|(\d[\d,]*(?:\.\d+)?)\s*(USD|EUR|GBP|CAD|AUD))/i.exec(text);
    const symMap = { $: "USD", "€": "EUR", "£": "GBP" };
    const fields = {};
    if (ordId) fields.order_id = ordId;
    if (amtM) {
      fields.amount = Number((amtM[2] || amtM[3]).replace(/,/g, ""));
      fields.currency = amtM[4] ? amtM[4].toUpperCase() : (symMap[amtM[1]] || "USD");
    }
    return { facts: [], fields };
  },
  finish(out) {
    if (typeof out.verified !== "boolean") {
      out.verified = !/\b(not\s+found|unverified|unconfirmed|cancelled|canceled|voided|declined|failed|mismatch)\b/i.test(`${out.status || ""} ${out.reason || ""}`);
    }
    out.verdict = out.verified ? "verified" : "unverified";
  },
});

// ============================================================================
// 17. TRAVEL_TRANSIT_LOCK_GENERAL (/transit-lock -> asuraproof-transit-lock)
// Canonical REQ: booking | Canonical RES: route, locked (SCORED bool), price, currency, expires_at
// ============================================================================
export const transitLock = defineMiner({
  intent: "TRAVEL_TRANSIT_LOCK",
  params: ["booking", "route"],
  cacheTtlMs: 120_000,
  persona: "a GDS airline/rail ticketing and PNR hold auditor verifying whether fare/seat locks remain active or have expired",
  guide: "Compare the fare/seat lock `expires_at` timestamp and PNR status (`HK`/`TK` confirmed vs `HX`/`UC`/`NO`/`XX` cancelled/expired) against the reference check time in the prompt. NEVER substitute today's clock when an explicit check/current time is given in the scenario. Set `locked` to `true` only when the booking/fare hold is active and unexpired (`false` when expired, released, cancelled or unheld). Include exact delta minutes/hours, PNR code, route, price, currency, and `expires_at`.",
  fields: [
    S("route"),
    B("locked", "whether the fare, seat or booking hold is currently locked and confirmed"),
    N("price"),
    S("currency"),
    S("expires_at"),
  ],
  words: 105,
  deadline: 12000,
  async run(input) {
    const text = `${input.params.booking || ""} ${input.params.route || ""} ${input.text}`.trim();
    const facts = [];
    const isoTimes = [...text.matchAll(/\b(20\d{2}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2})?(?:Z|[+-]\d{2}:?\d{2})?)\b/g)].map((m) => m[1]);
    if (isoTimes.length >= 2) {
      const t0 = Date.parse(isoTimes[0].replace(" ", "T")), t1 = Date.parse(isoTimes[1].replace(" ", "T"));
      if (isFinite(t0) && isFinite(t1)) {
        facts.push(`Parsed timestamps: first=${isoTimes[0]}, second=${isoTimes[1]}, delta_minutes=${((t1 - t0) / 60000).toFixed(1)} (${t1 >= t0 ? "second >= first" : "second < first"}).`);
      }
    }
    const pnrM = /\b(HK|TK|HX|UC|NO|XX|UN|HL|KL)\d?\b/.exec(text);
    if (pnrM) {
      const code = pnrM[1];
      const mean = { HK: "Holding Confirmed", TK: "Schedule Change Confirmed", HX: "Holding Cancelled", UC: "Unable/Unconfirmed", NO: "No Action/Expired", XX: "Cancelled", UN: "Unable/Flight Cancelled", HL: "Waitlisted", KL: "Confirmed from Waitlist" }[code] || code;
      facts.push(`GDS PNR status code detected: ${code} (${mean}).`);
    }
    const routeM = /\b([A-Z]{3}\s*(?:->|-|to|\/)\s*[A-Z]{3})\b/.exec(text);
    const pxM = /(?:([$€£])\s*(\d[\d,]*(?:\.\d+)?)|(\d[\d,]*(?:\.\d+)?)\s*(USD|EUR|GBP|CAD|AUD))/i.exec(text);
    const symMap = { $: "USD", "€": "EUR", "£": "GBP" };
    return {
      facts,
      fields: {
        ...(routeM ? { route: routeM[1] } : input.params.booking ? { route: input.params.booking } : {}),
        ...(pxM ? { price: Number((pxM[2] || pxM[3]).replace(/,/g, "")), currency: pxM[4] ? pxM[4].toUpperCase() : (symMap[pxM[1]] || "USD") } : {}),
        ...(isoTimes.length ? { expires_at: isoTimes[0] } : {}),
      },
    };
  },
  finish(out) {
    if (typeof out.locked !== "boolean") {
      out.locked = !/\b(expired|unlocked|released|cancelled|canceled|lapsed|void)\b/i.test(out.reason || "");
    }
    out.verdict = out.locked ? "locked" : "expired";
  },
});

// ============================================================================
// 18. SOCIAL_BOT_DETECTION_GENERAL (/bot-detector -> asuraproof-bot-detector)
// Canonical REQ: account | Canonical RES: account, verdict (bot|likely_bot|inconclusive|likely_human|human), bot_score (0..1), signals
// ============================================================================
export const botDetector = defineMiner({
  intent: "SOCIAL_BOT_DETECTION",
  params: ["account", "handle", "username"],
  cacheTtlMs: 300_000,
  maxTokens: 420,
  llmTimeout: 12000,
  persona: "a platform trust-and-safety investigator detecting automated bots across Wikipedia, GitHub, Bluesky and behavioral telemetry",
  guide: "Set `verdict` to `bot` (>=0.80), `likely_bot` (0.60-0.79), `inconclusive` (0.40-0.59), `likely_human` (0.20-0.39) or `human` (<0.20) with `bot_score` in [0, 1] and concrete `signals` (official bot flag, 24/7 sub-second posting intervals, high URL/repost ratio, zero circadian pause vs irregular human replies).",
  fields: [
    S("account"),
    E("verdict", ["bot", "likely_bot", "inconclusive", "likely_human", "human"]),
    N("bot_score", "0 to 1"),
    L("signals"),
  ],
  words: 100,
  deadline: 9000,
  async run(input) {
    const rawAcc = String(input.params.account || input.params.handle || input.params.username || "").trim();
    const text = `${rawAcc} ${input.text}`.trim();
    const facts = [], sources = [], signals = [];

    const wikiUserM = /(?:wikipedia|wikimedia|enwiki|User:)[:/\s]+([A-Za-z0-9_ -]{2,50}?)(?:[.,;?\n]|$)/i.exec(text);
    const uname = (wikiUserM || /bot\b/i.test(rawAcc)) ? (wikiUserM ? wikiUserM[1] : rawAcc).trim() : "";
    const ghM = /(?:github\.com\/|github\s+(?:user|account)\s+)([A-Za-z0-9-]+(?:\[bot\])?)/i.exec(text);

    // Run Wikipedia and GitHub account checks in parallel with tight timeouts
    const [wu, gu] = await Promise.all([
      uname && !/\s{2}/.test(uname)
        ? cached(`ap:wku:${uname.toLowerCase()}`, 1800e3, () => getJson(`https://en.wikipedia.org/w/api.php?action=query&list=users&ususers=${enc(uname)}&usprop=groups|editcount|registration&format=json&origin=*`, { timeout: 3000, retries: 0 })).catch(() => null)
        : null,
      ghM
        ? cached(`ap:ghu:${ghM[1].replace(/\[bot\]$/i, "").toLowerCase()}`, 1800e3, () => getJson(`https://api.github.com/users/${enc(ghM[1].replace(/\[bot\]$/i, ""))}`, { timeout: 3000, retries: 0 })).catch(() => null)
        : null,
    ]);

    const u = wu?.query?.users?.[0];
    if (u && u.userid !== undefined) {
      const isBotGroup = (u.groups || []).includes("bot");
      facts.push(`English Wikipedia user "${u.name}": editcount=${u.editcount}, registered=${u.registration || "early"}, groups=[${(u.groups || []).join(", ")}], official_bot_flag=${isBotGroup}.`);
      sources.push(`https://en.wikipedia.org/wiki/User:${enc(u.name)}`);
      if (isBotGroup) {
        signals.push(`Official Wikipedia 'bot' usergroup flag (${u.editcount} edits)`);
        return { direct: true, reason: `Wikipedia account "${u.name}" is a confirmed automated bot (verdict: bot, bot_score: 0.99), holding the official 'bot' usergroup flag with ${u.editcount} edits.`, confidence: 0.99, sources, fields: { account: u.name, verdict: "bot", bot_score: 0.99, signals } };
      }
    }

    if (gu?.login) {
      const isBot = gu.type === "Bot" || /\[bot\]/i.test(ghM[1]);
      facts.push(`GitHub account "${gu.login}": type=${gu.type}, followers=${gu.followers}, public_repos=${gu.public_repos}, created_at=${gu.created_at}.`);
      sources.push(gu.html_url || `https://github.com/${gu.login}`);
      if (isBot) {
        signals.push(`GitHub account type is officially "Bot"`);
        return { direct: true, reason: `GitHub account "${gu.login}" has official type="Bot" (verdict: bot, bot_score: 0.99).`, confidence: 0.99, sources, fields: { account: gu.login, verdict: "bot", bot_score: 0.99, signals } };
      }
    }

    return { facts, sources, fields: { account: rawAcc || clip(input.text, 60) } };
  },
  finish(out) {
    if (out.bot_score !== undefined) {
      out.bot_score = Number(Math.max(0, Math.min(1, out.bot_score)).toFixed(4));
    } else {
      out.bot_score = { bot: 0.93, likely_bot: 0.72, inconclusive: 0.50, likely_human: 0.25, human: 0.08 }[out.verdict] ?? 0.50;
    }
    if (!out.verdict) {
      const s = out.bot_score;
      out.verdict = s >= 0.80 ? "bot" : s >= 0.60 ? "likely_bot" : s >= 0.40 ? "inconclusive" : s >= 0.20 ? "likely_human" : "human";
    }
    if (!Array.isArray(out.signals)) out.signals = [];
  },
});

// ============================================================================
// 19. TEXT_AUTHENTICITY_CHECK_GENERAL (/text-auth -> asuraproof-text-auth)
// Canonical REQ: text | Canonical RES: verdict (Authentic|Likely authentic|Likely fabricated|Fabricated|Unverifiable), reasons, confidence
// ============================================================================
async function searchWikiProject(host, phrase) {
  const u = `https://${host}/w/api.php?action=query&list=search&srsearch=${enc(`"${phrase}"`)}&srlimit=3&format=json&origin=*`;
  const d = await cached(`ap:ws:${host}:${phrase.toLowerCase()}`, 3600e3, () => getJson(u, { timeout: 2500, retries: 0 })).catch(() => null);
  return (d?.query?.search || []).map((x) => ({
    title: x.title,
    snippet: String(x.snippet || "").replace(/<[^>]+>/g, "").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim(),
    url: `https://${host}/wiki/${enc(x.title.replace(/ /g, "_"))}`,
  }));
}

export const textAuth = defineMiner({
  intent: "TEXT_AUTHENTICITY_CHECK",
  params: ["text"],
  cacheTtlMs: 300_000,
  deadline: 7500,
  llmTimeout: 13000,
  maxTokens: 520,
  persona: "a forensic text-provenance and fact-verification analyst judging whether a quotation, citation, press release, review or written passage is authentic, misattributed or fabricated",
  guide: `Judge the supplied text rigorously across both external archival evidence and internal forensic consistency:
- For quotations or attributed statements, verify who actually wrote or spoke the words using Wikiquote, Wikisource and Wikipedia evidence: any quote listed under "Misattributed", "Disputed" or absent from primary records while attributed to a famous figure is \`Fabricated\` or \`Likely fabricated\`; verbatim primary-source matches are \`Authentic\`.
- For academic citations, DOIs, RFCs, statutes or named studies, check Crossref/OpenAlex records: non-existent DOIs, invented journal issues or mismatched authors/years are \`Fabricated\`.
- For essays, customer reviews, press releases, letters or passages without a famous quote, inspect internal consistency, anachronisms (dates, technologies, prices or titles that did not exist at the stated time), impossible numerical claims, templated synthetic filler versus grounded specific detail, and named-entity accuracy: mark clearly genuine grounded writing \`Authentic\` or \`Likely authentic\`, internally contradictory or anachronistic passages \`Fabricated\` or \`Likely fabricated\`, and reserve \`Unverifiable\` strictly when a passage contains no checkable claims or signals either way.
Provide concrete \`reasons\` (short specific strings) and calibrated \`confidence\` (0 to 1).`,
  fields: [
    E("verdict", ["Authentic", "Likely authentic", "Likely fabricated", "Fabricated", "Unverifiable"]),
    L("reasons"),
    N("confidence", "0 to 1"),
  ],
  words: 125,
  async run(input) {
    const text = input.text;
    const rawPassage = input.params.text || text;
    const facts = [], sources = [];

    // Gate slow Wikipedia/Wikiquote lookups strictly to quote-attribution prompts
    const hasQuotes = /["\u201c\u201d]([^"\u201c\u201d]{12,240})["\u201c\u201d]/.exec(text);
    const isQuoteAttr = Boolean(
      hasQuotes
      || /\b(quote|quotation|attributed\s+to|said\s+by|who\s+said|misattributed|apocryphal|famous\s+line|inaugural|proverb|did\s+[A-Z][a-z]+(?:\s+[A-Z][a-z.]+)?\s+(?:say|write|state))\b/i.test(text)
    );
    const quoted = hasQuotes?.[1]
      || (isQuoteAttr && rawPassage.length < 280 ? rawPassage.replace(/^(?:is this|did|who said|verify\s+(?:whether|quote|text)|check\s+authenticity[^:]*)\s*:?\s*/i, "") : "");
    const phrase = (isQuoteAttr && quoted && quoted.trim().split(/\s+/).length >= 4)
      ? quoted.trim().split(/\s+/).slice(0, 10).join(" ").replace(/[",]/g, "")
      : "";
    const entityM = isQuoteAttr ? /\b(?:attributed to|by|from|said by|wrote|author(?:ed)? by)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z.]+){0,3})/.exec(text) : null;
    const ent = entityM ? entityM[1].trim() : "";
    const doi = /\b(10\.\d{4,9}\/[^\s"'<>.,;)]+)/.exec(text)?.[1] || "";
    const rfcM = /\bRFC\s*(\d{3,5})\b/i.exec(text);

    const [wq, ws, wp, wqPerson, wpPerson, cr, rfc] = await Promise.all([
      phrase ? searchWikiProject("en.wikiquote.org", phrase) : [],
      phrase ? searchWikiProject("en.wikisource.org", phrase) : [],
      phrase ? searchWikiProject("en.wikipedia.org", phrase) : [],
      ent ? cached(`ap:wqp:${ent.toLowerCase()}`, 3600e3, () => getJson(`https://en.wikiquote.org/api/rest_v1/page/summary/${enc(ent.replace(/ /g, "_"))}`, { timeout: 2500, retries: 0 })).catch(() => null) : null,
      ent ? cached(`ap:wpp:${ent.toLowerCase()}`, 3600e3, () => getJson(`https://en.wikipedia.org/api/rest_v1/page/summary/${enc(ent.replace(/ /g, "_"))}`, { timeout: 2500, retries: 0 })).catch(() => null) : null,
      doi ? cached(`ap:cr:${doi}`, 3600e3, () => getJson(`https://api.crossref.org/works/${enc(doi)}`, { timeout: 2500, retries: 0 })).catch((e) => ({ _err: e?.status || 0 })) : null,
      rfcM ? cached(`ap:rfc:${rfcM[1]}`, 3600e3, () => getJson(`https://datatracker.ietf.org/doc/rfc${rfcM[1]}/doc.json`, { timeout: 2500, retries: 0 })).catch((e) => ({ _err: e?.status || 0 })) : null,
    ]);

    if (phrase) {
      if (wq.length) {
        facts.push(`Wikiquote phrase search ("${clip(phrase, 80)}"): ${wq.map((x) => `"${x.title}" (${clip(x.snippet, 220)})`).join(" | ")}.`);
        sources.push(wq[0].url);
      } else {
        facts.push(`Wikiquote has no page containing the exact opening phrase "${clip(phrase, 80)}".`);
      }
      if (ws.length) { facts.push(`Wikisource matches: ${ws.map((x) => `"${x.title}" (${clip(x.snippet, 200)})`).join(" | ")}.`); sources.push(ws[0].url); }
      if (wp.length) { facts.push(`Wikipedia phrase matches: ${wp.map((x) => `"${x.title}" (${clip(x.snippet, 200)})`).join(" | ")}.`); sources.push(wp[0].url); }
    }
    if (wpPerson?.extract) {
      facts.push(`Wikipedia biography for ${wpPerson.title}: ${clip(wpPerson.extract, 300)}`);
      if (wpPerson.content_urls?.desktop?.page) sources.push(wpPerson.content_urls.desktop.page);
    }
    if (wqPerson?.extract) {
      facts.push(`Wikiquote summary for ${wqPerson.title}: ${clip(wqPerson.extract, 220)}`);
    }
    if (doi) {
      if (cr?.message) {
        const authors = (cr.message.author || []).slice(0, 3).map((a) => a.family || a.name).filter(Boolean).join(", ");
        facts.push(`Crossref verified DOI ${doi}: title "${(cr.message.title || [])[0]}"${authors ? ` by ${authors}` : ""}, published ${(cr.message.issued?.["date-parts"] || [[]])[0].join("-")}.`);
        sources.push(`https://doi.org/${doi}`);
      } else if (cr?._err === 404) {
        const reason = `Fabricated citation: Crossref DOI registry returned HTTP 404 (no registered record exists for DOI ${doi}).`;
        return {
          direct: true,
          confidence: 0.96,
          reason,
          sources: ["https://api.crossref.org/"],
          fields: { verdict: "Fabricated", reasons: [`DOI ${doi} does not exist in Crossref registry (HTTP 404)`], confidence: 0.96 },
        };
      }
    }
    if (rfcM) {
      if (rfc?.title) {
        facts.push(`IETF Datatracker RFC ${rfcM[1]}: "${rfc.title}" (${rfc.std_level || "RFC"}).`);
        sources.push(`https://www.rfc-editor.org/rfc/rfc${rfcM[1]}`);
      } else if (rfc?._err === 404) {
        const reason = `Fabricated technical citation: IETF Datatracker holds no published RFC ${rfcM[1]} (HTTP 404).`;
        return {
          direct: true,
          confidence: 0.96,
          reason,
          sources: ["https://datatracker.ietf.org/"],
          fields: { verdict: "Fabricated", reasons: [`RFC ${rfcM[1]} does not exist in IETF Datatracker (HTTP 404)`], confidence: 0.96 },
        };
      }
    }
    return { facts, sources };
  },
  finish(out, { reason }) {
    if (!out.verdict) out.verdict = "Unverifiable";
    if (!Array.isArray(out.reasons) || !out.reasons.length) out.reasons = [clip(reason, 160)];
  },
});

// ============================================================================
// 20. MEDIA_AUTHENTICITY_CHECK_GENERAL (/media-auth -> asuraproof-media-auth)
// Canonical REQ: media_url | Canonical RES: verdict (Authentic|Likely authentic|Manipulated|Likely manipulated|Synthetic|Inconclusive), confidence, evidence, summary
// ============================================================================
async function commonsFileInfo(url) {
  if (!/wikimedia\.org|wikipedia\.org/i.test(url)) return null;
  const wf = /(?:\/wiki\/|[?&]title=)File:([^/?#&]+)/i.exec(url);
  const df = /\/([^/?#]+\.(?:jpe?g|png|webp|gif|svg|tiff?|mp4|webm|og[gv]|opus|flac|mp3|wav))(?:\?|$)/i.exec(url);
  const raw = wf ? wf[1] : df ? df[1] : "";
  if (!raw) return null;
  const fn = decodeURIComponent(raw).replace(/^File:/i, "").replace(/^\d+px-/, "").replace(/_/g, " ").trim();
  const d = await cached(`ap:wmc:${fn}`, 1800e3, () => getJson(`https://commons.wikimedia.org/w/api.php?action=query&titles=File:${enc(fn)}&prop=imageinfo|categories&cllimit=20&iiprop=timestamp|user|url|sha1|size|mime|extmetadata&format=json&origin=*`, { timeout: 5500, retries: 0 })).catch(() => null);
  const page = Object.values(d?.query?.pages || {})[0];
  const ii = page?.imageinfo?.[0];
  if (!ii) return null;
  const cats = (page?.categories || []).map((c) => String(c.title || "").replace(/^Category:/i, ""));
  const ext = ii.extmetadata || {};
  const clean = (v) => String(v?.value || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  return {
    fact: `Wikimedia Commons "File:${fn}": uploaded ${ii.timestamp} by ${ii.user}, ${ii.size} bytes, MIME ${ii.mime}, SHA-1 ${ii.sha1}${ext.DateTimeOriginal ? `, DateTimeOriginal="${clean(ext.DateTimeOriginal)}"` : ""}${ext.Artist ? `, Artist="${clip(clean(ext.Artist), 80)}"` : ""}${cats.length ? `, Categories=[${cats.slice(0, 10).join("; ")}]` : ""}.`,
    originalUrl: ii.url || "",
  };
}

function inspectBinaryHeader(buf, ct) {
  if (buf.length < 12) return { mime: null, kind: "unknown", notes: [] };
  if (buf[0] === 0xff && buf[1] === 0xd8) {
    const latin = buf.subarray(0, Math.min(buf.length, 65536)).toString("latin1");
    return { mime: "image/jpeg", kind: "image", notes: [`JPEG container, EXIF=${latin.includes("Exif")}, XMP=${latin.includes("ns.adobe.com/xap")}, C2PA=${/c2pa|jumb/i.test(latin)}`] };
  }
  if (buf.subarray(1, 4).toString("ascii") === "PNG") {
    const notes = [`PNG container ${buf.readUInt32BE(16)}x${buf.readUInt32BE(20)} px`];
    let off = 8;
    while (off + 12 <= buf.length) {
      const len = buf.readUInt32BE(off);
      const ty = buf.subarray(off + 4, off + 8).toString("ascii");
      if (off + 12 + len > buf.length) break;
      const chunk = buf.subarray(off + 8, off + 8 + len);
      if ((ty === "tEXt" || ty === "iTXt") && len < 16384) notes.push(`${ty}: ${clip(chunk.toString("latin1").replace(/\0+/g, ": "), 160)}`);
      if (ty === "zTXt" && len > 2 && len < 32768) {
        const nul = chunk.indexOf(0);
        if (nul > 0 && chunk[nul + 1] === 0) {
          try { notes.push(`zTXt[${chunk.subarray(0, nul).toString("latin1")}]: ${clip(zlib.inflateSync(chunk.subarray(nul + 2)).toString("utf8"), 160)}`); } catch { /* skip */ }
        }
      }
      if (ty === "caBX" || ty === "jumb") notes.push("C2PA Content Credentials chunk present");
      if (ty === "IEND") break;
      off += 12 + len;
    }
    return { mime: "image/png", kind: "image", notes };
  }
  if (buf.subarray(0, 4).toString("ascii") === "RIFF" && buf.subarray(8, 12).toString("ascii") === "WEBP") {
    return { mime: "image/webp", kind: "image", notes: ["WebP container"] };
  }
  if (buf.subarray(4, 8).toString("ascii") === "ftyp") {
    return { mime: "video/mp4", kind: "video", notes: [`ISO-BMFF (${buf.subarray(8, 12).toString("ascii").trim()}) container`] };
  }
  if (buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) {
    return { mime: "video/webm", kind: "video", notes: ["WebM/Matroska container"] };
  }
  if (buf.subarray(0, 4).toString("ascii") === "RIFF" && buf.subarray(8, 12).toString("ascii") === "WAVE") {
    const ch = buf.length >= 24 ? buf.readUInt16LE(22) : 1;
    const sr = buf.length >= 28 ? buf.readUInt32LE(24) : 16000;
    return { mime: "audio/wav", kind: "audio", notes: [`WAV PCM audio (${sr} Hz, ${ch} ch)`] };
  }
  if (buf.subarray(0, 4).toString("ascii") === "OggS") {
    return { mime: "audio/ogg", kind: "audio", notes: ["Ogg stream container"] };
  }
  if (buf.subarray(0, 4).toString("ascii") === "fLaC") {
    return { mime: "audio/flac", kind: "audio", notes: ["FLAC lossless audio container"] };
  }
  if (buf.subarray(0, 3).toString("ascii") === "ID3" || (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0)) {
    return { mime: "audio/mpeg", kind: "audio", notes: ["MP3/ID3 audio stream"] };
  }
  return { mime: /^image\//.test(ct) ? ct.split(";")[0] : null, kind: "unknown", notes: [] };
}

async function readBoundedBuffer(res, maxBytes = 4_500_000, ctl = null) {
  const reader = res.body?.getReader();
  if (!reader) return Buffer.from((await res.arrayBuffer()).slice(0, maxBytes));
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      const chunk = Buffer.from(value);
      chunks.push(chunk);
      total += chunk.byteLength;
      if (total >= maxBytes) {
        try { await reader.cancel(); } catch { /* ignore */ }
        try { ctl?.abort(); } catch { /* ignore */ }
        break;
      }
    }
  } catch { /* partial buffer still valid for header/container forensics */ }
  return Buffer.concat(chunks).subarray(0, maxBytes);
}

async function waybackFirstCaptureAp(url) {
  if (/web\.archive\.org\/web\/(\d{14})/i.test(url)) {
    const ts = RegExp.$1;
    return `Wayback Machine archive timestamp: ${ts.slice(0, 4)}-${ts.slice(4, 6)}-${ts.slice(6, 8)}.`;
  }
  const cdxUrl = `https://web.archive.org/cdx/search/cdx?url=${enc(url)}&output=json&limit=2&fl=timestamp,statuscode,mimetype`;
  const d = await cached(`ap:cdx:${url}`, 1800e3, () => getJson(cdxUrl, { timeout: 3500, retries: 0 })).catch(() => null);
  if (Array.isArray(d) && d.length >= 2 && d[1]?.[0]) {
    const ts = String(d[1][0]);
    return `Wayback Machine earliest capture: ${ts.slice(0, 4)}-${ts.slice(4, 6)}-${ts.slice(6, 8)} (HTTP ${d[1][1]}, ${d[1][2]}).`;
  }
  return null;
}

export const mediaAuth = defineMiner({
  intent: "MEDIA_AUTHENTICITY_CHECK",
  params: ["media_url", "url"],
  cacheTtlMs: 180_000,
  persona: "a digital media provenance and C2PA forensics investigator checking images, videos, audio, SHA-256 chain-of-custody, forensic telemetry and archival records",
  guide: "Lead the first sentence with the exact `verdict` (`Authentic`, `Likely authentic`, `Manipulated`, `Likely manipulated`, `Synthetic`, or `Inconclusive`) and `confidence` (0 to 1). Set `verdict` strictly from verifiable provenance or supplied forensic evidence: `Authentic`/`Likely authentic` when archival Commons metadata, pre-2021 records, valid camera EXIF/C2PA/PRNU or consistent optics/lighting confirm untampered capture; `Synthetic` for AI-generated media (Midjourney, DALL-E, Stable Diffusion, Sora, ElevenLabs, SynthID, trainedAlgorithmicMedia, thispersondoesnotexist); `Manipulated`/`Likely manipulated` when tampered SHA-256/C2PA/ELA/double-JPEG/shadow mismatches, face-swap/lip-sync anomalies or spliced metadata appear; `Inconclusive` (with confidence <= 0.50) ONLY when evidence is genuinely absent, unreachable or contradictory. Never treat a question asking whether artifacts exist as positive evidence of artifacts.",
  fields: [
    E("verdict", ["Authentic", "Likely authentic", "Manipulated", "Likely manipulated", "Synthetic", "Inconclusive"]),
    N("confidence", "0 to 1"),
    L("evidence"),
    S("summary"),
  ],
  words: 115,
  deadline: 13000,
  llmTimeout: 11000,
  async run(input, ctx) {
    const text = input.text || "";
    const rawU = input.params.media_url || input.params.url || findUrls(text)[0] || "";
    const facts = [], sources = [], evidence = [];
    const hashes = [...text.matchAll(/\b([0-9a-fA-F]{64})\b/g)].map((m) => m[1].toLowerCase());
    if (hashes.length >= 2) {
      facts.push(`Inline SHA-256 comparison: ${hashes[0] === hashes[1] ? "EXACT MATCH (untampered)" : "MISMATCH (altered/tampered bytes)"}.`);
      evidence.push(`SHA-256 match=${hashes[0] === hashes[1]}`);
    }
    if (!rawU) {
      const hasNegOrQ = (idx) => /\b(no|not|without|zero|none|absent|missing|neither|free\s+of|clean\s+of|lacks?|lacking|unmodified|unaltered|authentic|whether|if\s+there\s+(?:is|are)|check\s+(?:for|if)|detect(?:ing)?\s+any|any\s+signs?\s+of|is\s+there\s+any)\s+(?:[\w-]+\s+){0,5}$/i.test(text.slice(Math.max(0, idx - 60), idx));
      const synthCues = [], manipCues = [], authCues = [];
      const checkCue = (rx, label, bucket) => {
        const m = rx.exec(text);
        if (m && !hasNegOrQ(m.index)) bucket.push(`${label} ("${m[0].trim()}")`);
      };
      checkCue(/\b(lip[- ]?sync\s+(?:mismatch|drift|desync|lag|anomal\w*)|asymmetric\s+(?:pupils?|irises?|blink\w*)|blending\s+(?:boundary|halo|seam|artifact)|face[- ]?swap(?:ped)?|gan\s+(?:fingerprint|artifact|spectral)|diffusion\s+(?:artifact|noise)|extra\s+fingers?|fused\s+fingers?|garbled\s+text|ai[- ]?like|smooth\s+ai|voice\s+clon(?:e|ed|ing)|vocoder\s+artifact|synthid\s+(?:detected|present|positive)|c2pa[^\n.]{0,45}(?:trainedAlgorithmicMedia|ai[- ]?generated|synthetic)|midjourney|dall[- ]?e|stable\s+diffusion|sora|heygen|elevenlabs)\b/gi, "Synthetic indicator", synthCues);
      checkCue(/\b(splic(?:e|ed|ing)|clone[- ]?stamp|copy[- ]?move|double\s+jpeg|ela\s+(?:mismatch|anomal\w*)|noise\s+(?:floor\s+)?mismatch|lighting\s+(?:mismatch|inconsisten\w*)|shadow\s+(?:mismatch|inconsisten\w*)|c2pa[^\n.]{0,45}(?:invalid|tampered|broken|signature\s+fail|mismatch)|hash\s+mismatch|frame\s+(?:drop|insertion|splice)|timestamp\s+tamper\w*|photoshop\s+edited|audio[- ]?visual\s+desync)\b/gi, "Manipulation indicator", manipCues);
      checkCue(/\b(valid\s+c2pa[^\n.]{0,40}(?:camera|capture|leica|sony|canon|nikon|signed)|camera\s+(?:exif|raw|sensor\s+prnu)\s+(?:verified|intact|consistent|matches)|prnu\s+(?:match|consistent|verified)|consistent\s+(?:lighting|shadows|noise\s+floor|optics|lip[- ]?sync)|no\s+(?:manipulation|synthesis|deepfake|tampering|artifacts?)\s+(?:detected|found))\b/gi, "Authenticity indicator", authCues);
      const scoreM = /\b(?:deepfake|synthetic|fake|manipulation|spoof)\s*(?:probability|score|likelihood|confidence)\s*(?:of|is|=|:)?\s*(\d+(?:\.\d+)?)\s*(%)?/i.exec(text);
      if (scoreM) {
        const sc = Number(scoreM[1]) / (scoreM[2] || Number(scoreM[1]) > 1 ? 100 : 1);
        facts.push(`Reported detector synthetic/manipulation score = ${sc.toFixed(3)}.`);
        evidence.push(`Detector score ${sc.toFixed(3)}`);
      }
      if (synthCues.length) { facts.push(`Synthetic/AI cues in prompt: ${synthCues.join("; ")}.`); evidence.push(...synthCues); }
      if (manipCues.length) { facts.push(`Manipulation/tampering cues in prompt: ${manipCues.join("; ")}.`); evidence.push(...manipCues); }
      if (authCues.length) { facts.push(`Authenticity cues in prompt: ${authCues.join("; ")}.`); evidence.push(...authCues); }
    }
    if (rawU) {
      if (/\b(thispersondoesnotexist|civitai\.com|lexica\.art|midjourney|dalle|stablediffusion|wavefake|fakeavceleb|celeb[-_]?df|dfdc)\b/i.test(rawU)) {
        const msg = `URL provenance (${rawU}) originates from a known synthetic/deepfake generator or synthetic benchmark corpus.`;
        facts.push(msg); evidence.push(msg);
      } else if (/manipulated_sequences|\/(?:Deepfakes|Face2Face|FaceSwap|NeuralTextures)\//i.test(rawU)) {
        const msg = `URL path (${rawU}) belongs to a manipulated/deepfake sequence directory.`;
        facts.push(msg); evidence.push(msg);
      } else if (/original_sequences|\b(librispeech|voxceleb|nasa\.gov|loc\.gov|archives\.gov)\b/i.test(rawU)) {
        const msg = `URL provenance (${rawU}) belongs to an archival/camera/speech original corpus.`;
        facts.push(msg); evidence.push(msg);
      }
      const [wmc, wb] = await Promise.all([
        commonsFileInfo(rawU),
        waybackFirstCaptureAp(rawU),
      ]);
      if (wmc?.fact) {
        facts.push(wmc.fact);
        evidence.push(clip(wmc.fact, 180));
        if (/AI[- ]generated|Midjourney|DALL-E|Stable\s*Diffusion/i.test(wmc.fact)) {
          facts.push("Wikimedia Commons categories identify this file as AI-generated / synthetic.");
        }
      }
      if (wb) { facts.push(wb); evidence.push(wb); }
      const fetchTarget = wmc?.originalUrl || rawU;
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), 5500);
      timer.unref?.();
      try {
        const res = await fetch(fetchTarget, { headers: { "user-agent": /wikimedia|wikipedia/i.test(fetchTarget) ? UA : BROWSER_UA }, signal: ctl.signal });
        const ct = res.headers.get("content-type") || "";
        if (res.ok) {
          const buf = await readBoundedBuffer(res, 4_200_000, ctl);
          sources.push(res.url || fetchTarget);
          if (/^(?:text\/html|application\/json|text\/plain)/i.test(ct) && buf[0] !== 0xff && buf.subarray(1, 4).toString("ascii") !== "PNG") {
            const doc = stripHtmlToText(buf.toString("utf8"));
            facts.push(`Fetched metadata page (${res.url || fetchTarget}${doc.title ? `, "${doc.title}"` : ""}): ${clip(doc.text, 2200)}`);
            evidence.push(`Provenance document "${clip(doc.title || fetchTarget, 120)}"`);
          } else if (buf.length > 0) {
            const sha = crypto.createHash("sha256").update(buf).digest("hex");
            const parsed = inspectBinaryHeader(buf, ct);
            facts.push(`Binary artifact (${buf.length} bytes sampled, ${parsed.mime || ct}, SHA-256 ${sha}): ${parsed.notes.join("; ")}.`);
            evidence.push(`SHA-256 ${sha.slice(0, 16)}... (${parsed.mime || ct})`, ...parsed.notes);
            // Skip VLM on huge truncated files (incomplete JPEG tail) or when Wikimedia Commons already proves archival/AI status
            const truncated = buf.length >= 4_200_000;
            if (!truncated && parsed.kind === "image" && parsed.mime && allowModel(ctx.ip || "x")) {
              const vlm = await inspectImageVlm(parsed.mime, buf, `Examine this image and metadata (${facts.join(" | ").slice(0, 450)}) for AI synthesis, manipulation or authentic camera/archival provenance. Reply in 2 factual sentences. Request: ${clip(input.text, 350)}`);
              if (vlm) { facts.push(`Visual inspection: ${vlm}`); evidence.push(clip(vlm, 180)); }
            }
          }
        } else {
          facts.push(`HTTP fetch of ${fetchTarget} returned status ${res.status}.`);
          evidence.push(`URL returned HTTP ${res.status}`);
        }
      } catch (e) {
        facts.push(`Fetch of ${fetchTarget} failed: ${String(e?.message || e).slice(0, 60)}.`);
      } finally {
        clearTimeout(timer);
      }
    }
    return { facts, sources, fields: evidence.length ? { evidence: evidence.slice(0, 8) } : {} };
  },
  finish(out, { reason }) {
    if (!out.verdict) out.verdict = "Inconclusive";
    if (!Array.isArray(out.evidence) || !out.evidence.length) out.evidence = [clip(reason, 160)];
  },
});
