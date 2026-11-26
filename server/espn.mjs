// ESPN's public JSON endpoints (unofficial, no key needed). If ESPN changes their format, the parser
// degrades to partial data and the commissioner can fix stats by hand in the app.
import { normName } from "../shared/logic.mjs";

const SITE = "https://site.api.espn.com/apis/site/v2/sports/football/nfl";
const UA = "Mozilla/5.0 (compatible; TurkeyBowl/1.0)";

export async function getJson(url, headers = {}, ms = 12000) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    const res = await fetch(url, { headers: { accept: "application/json", "user-agent": UA, ...headers }, signal: ctl.signal });
    if (!res.ok) { const u = new URL(url); throw new Error(`HTTP ${res.status} from ${u.host}${u.pathname.replace("/apis/site/v2/sports/football/nfl", "")}${u.search}`); }
    return await res.json();
  } finally {
    clearTimeout(t);
  }
}

/* ------------------------------------------------------------------ */
/*  Scoreboard                                                         */
/* ------------------------------------------------------------------ */

export function normalizeScoreboard(j) {
  return (j.events || []).map((ev) => {
    const c = (ev.competitions || [])[0] || {};
    const comp = c.competitors || [];
    const home = comp.find((x) => x.homeAway === "home") || {};
    const away = comp.find((x) => x.homeAway === "away") || {};
    const st = ev.status || c.status || {};
    const type = st.type || {};
    const num = (x) => (x === undefined || x === null || x === "" ? null : Number(x));
    return {
      espnId: String(ev.id),
      date: ev.date,
      away: { abbr: away.team?.abbreviation, score: num(away.score) },
      home: { abbr: home.team?.abbreviation, score: num(home.score) },
      state: type.state || "pre", // pre | in | post
      completed: !!type.completed,
      detail: type.shortDetail || type.detail || "",
      clock: st.displayClock || "",
      period: st.period || 0,
    };
  });
}

// "20261125-20261127" becomes ["20261125", "20261126", "20261127"]. A single date stays as it is.
export function expandDates(spec) {
  const m = String(spec).match(/^(\d{8})(?:-(\d{8}))?$/);
  if (!m) return [String(spec)];
  const toDate = (d) => new Date(Date.UTC(+d.slice(0, 4), +d.slice(4, 6) - 1, +d.slice(6, 8)));
  const out = [];
  for (let d = toDate(m[1]); d <= toDate(m[2] || m[1]) && out.length < 10; d = new Date(d.getTime() + 86400000)) {
    out.push(d.toISOString().slice(0, 10).replace(/-/g, ""));
  }
  return out;
}

// Asks ESPN for one day at a time with the simplest URL. If every day fails or comes back empty,
// falls back to ESPN's plain "current games" scoreboard. A failure on one day doesn't stop the others.
export async function getScoreboard(dates) {
  const found = new Map();
  const errors = [];
  let anyOk = false;
  const add = (events) => events.forEach((e) => found.set(e.espnId, e));
  for (const day of expandDates(dates)) {
    try { add(normalizeScoreboard(await getJson(`${SITE}/scoreboard?dates=${day}`))); anyOk = true; }
    catch (e) { errors.push(e.message); }
  }
  if (!found.size) {
    try { add(normalizeScoreboard(await getJson(`${SITE}/scoreboard`))); anyOk = true; }
    catch (e) { errors.push(e.message); }
  }
  if (!anyOk) throw new Error(errors.slice(0, 3).join(" | "));
  return [...found.values()];
}

export async function getSummary(espnId) {
  return getJson(`${SITE}/summary?event=${espnId}`);
}

/* ------------------------------------------------------------------ */
/*  Box score parsing                                                  */
/* ------------------------------------------------------------------ */

const toNum = (x) => {
  if (x === undefined || x === null) return 0;
  const n = parseFloat(String(x).replace(/[^0-9.\-]/g, ""));
  return Number.isFinite(n) ? n : 0;
};
const ratio = (s) => {
  const m = String(s ?? "").match(/(\d+)\s*[\/-]\s*(\d+)/);
  return m ? [Number(m[1]), Number(m[2])] : [toNum(s), 0];
};
const add = (obj, k, v) => { if (v) obj[k] = (obj[k] || 0) + v; };

function statByName(teamBlock, names) {
  const list = teamBlock?.statistics || [];
  const want = names.map((n) => n.toLowerCase());
  const hit = list.find((s) => want.includes(String(s.name || "").toLowerCase()) || want.includes(String(s.label || "").toLowerCase()));
  return hit ? (hit.displayValue ?? hit.value) : undefined;
}

// Returns { players: {"normname|TEAM": {...}}, dst: {TEAM: {...}}, teams: {TEAM: {score}}, warnings: [] }
export function parseSummary(sum) {
  const out = { players: {}, dst: {}, teams: {}, warnings: [] };
  const comps = sum.header?.competitions?.[0]?.competitors || [];
  const abbrById = {};
  comps.forEach((c) => {
    if (c.team?.id) abbrById[String(c.team.id)] = c.team.abbreviation;
    if (c.team?.abbreviation) out.teams[c.team.abbreviation] = { score: toNum(c.score), id: String(c.team.id) };
  });
  (sum.boxscore?.teams || []).forEach((t) => { if (t.team?.id) abbrById[String(t.team.id)] = t.team.abbreviation; });
  const abbrs = Object.keys(out.teams);
  const other = (a) => abbrs.find((x) => x !== a);

  const player = (name, team) => {
    const key = `${normName(name)}|${team}`;
    return (out.players[key] = out.players[key] || {});
  };

  const teamSacks = {}, teamInts = {};
  const kickBox = {}; // key -> {fgMade, fgAtt, xpMade, xpAtt}

  (sum.boxscore?.players || []).forEach((tb) => {
    const team = tb.team?.abbreviation || abbrById[String(tb.team?.id)];
    if (!team) return;
    (tb.statistics || []).forEach((cat) => {
      const labels = (cat.labels || []).map((l) => String(l).toUpperCase());
      const col = (l) => labels.indexOf(l);
      const name = String(cat.name || "").toLowerCase();
      (cat.athletes || []).forEach((a) => {
        const nm = a.athlete?.displayName || a.athlete?.shortName;
        const s = a.stats || [];
        if (!nm || !s.length) return;
        const v = (l) => (col(l) >= 0 ? s[col(l)] : undefined);
        if (name === "passing") {
          const p = player(nm, team);
          add(p, "py", toNum(v("YDS"))); add(p, "pt", toNum(v("TD"))); add(p, "int", toNum(v("INT")));
        } else if (name === "rushing") {
          const p = player(nm, team);
          add(p, "ry", toNum(v("YDS"))); add(p, "rt", toNum(v("TD")));
        } else if (name === "receiving") {
          const p = player(nm, team);
          add(p, "rec", toNum(v("REC"))); add(p, "cy", toNum(v("YDS"))); add(p, "ct", toNum(v("TD")));
        } else if (name === "fumbles") {
          const p = player(nm, team);
          add(p, "fl", toNum(v("LOST")));
        } else if (name === "kicking") {
          const [fgMade, fgAtt] = ratio(v("FG"));
          const [xpMade, xpAtt] = ratio(v("XP"));
          kickBox[`${normName(nm)}|${team}`] = { fgMade, fgAtt, xpMade, xpAtt, team, nm };
        } else if (name === "defensive") {
          teamSacks[team] = (teamSacks[team] || 0) + toNum(v("SACKS"));
        } else if (name === "interceptions") {
          teamInts[team] = (teamInts[team] || 0) + toNum(v("INT"));
        }
      });
    });
  });

  /* ---- scoring plays: defensive TDs, safeties, offense-only points allowed ---- */
  const plays = (sum.scoringPlays || []).slice();
  const awayAbbr = comps.find((c) => c.homeAway === "away")?.team?.abbreviation;
  const homeAbbr = comps.find((c) => c.homeAway === "home")?.team?.abbreviation;
  const run = {}; // running score by team abbr
  const dTD = {}, safeties = {}, defPtsAgainst = {}; // defPtsAgainst[X] = points X scored on defense/safety (excluded from opp PA)
  plays.forEach((p) => {
    const team = abbrById[String(p.team?.id)] || p.team?.abbreviation;
    const before = { ...run };
    if (awayAbbr && p.awayScore !== undefined) run[awayAbbr] = toNum(p.awayScore);
    if (homeAbbr && p.homeScore !== undefined) run[homeAbbr] = toNum(p.homeScore);
    if (!team) return;
    const delta = (run[team] || 0) - (before[team] || 0);
    const t = String(p.type?.text || "").toLowerCase();
    const isDefTD = /interception return|fumble return|fumble recovery \(opp|defensive touchdown|pick.?six/.test(t);
    const isSTTD = /punt return|kickoff return|blocked punt|blocked (field goal|kick)|missed field goal return/.test(t) && /touchdown|td/.test(t + " " + String(p.text || "").toLowerCase());
    const isSafety = /^safety$|safety/.test(t) && !/touchdown/.test(t);
    if (isDefTD) { dTD[team] = (dTD[team] || 0) + 1; defPtsAgainst[team] = (defPtsAgainst[team] || 0) + delta; }
    else if (isSTTD) { dTD[team] = (dTD[team] || 0) + 1; }
    else if (isSafety) { safeties[team] = (safeties[team] || 0) + 1; defPtsAgainst[team] = (defPtsAgainst[team] || 0) + delta; }
  });

  /* ---- kicker distances from play-by-play ---- */
  const drives = [...(sum.drives?.previous || []), ...(sum.drives?.current ? [sum.drives.current] : [])];
  const kickPlays = {}; // key -> {fg39, fg49, fg50, fm39, fm49, fm50}
  drives.forEach((d) => {
    const dteam = abbrById[String(d.team?.id)] || d.team?.abbreviation;
    (d.plays || []).forEach((pl) => {
      const t = String(pl.type?.text || "").toLowerCase();
      const text = String(pl.text || pl.shortText || "");
      if (!(/field goal/.test(t) || /field goal/i.test(text))) return;
      if (/extra point|two.?point|conversion/i.test(t + " " + text)) return;
      const dist = text.match(/(\d+)\s*(?:yd|yard)/i);
      const nm = text.match(/^\s*([A-Z][A-Za-z.'\-]+(?:\s+[A-Za-z.'\-]+){0,3}?)\s+\d+\s*(?:yd|yard)/i);
      if (!dist || !nm || !dteam) return;
      const yards = Number(dist[1]);
      const missed = /no good|missed|blocked|wide (left|right)|doink|hit the (upright|post)/i.test(text) || /missed|blocked/.test(t);
      const made = !missed;
      const key = `${normName(nm[1])}|${dteam}`;
      const k = (kickPlays[key] = kickPlays[key] || {});
      if (made) add(k, yards >= 50 ? "fg50" : yards >= 40 ? "fg49" : "fg39", 1);
      else add(k, yards >= 50 ? "fm50" : yards >= 40 ? "fm49" : "fm39", 1);
    });
  });
  Object.entries(kickBox).forEach(([key, kb]) => {
    const p = (out.players[key] = out.players[key] || {});
    const kp = kickPlays[key];
    const madeFromPlays = kp ? (kp.fg39 || 0) + (kp.fg49 || 0) + (kp.fg50 || 0) : 0;
    if (kp && madeFromPlays === kb.fgMade) {
      Object.assign(p, kp);
    } else if (kb.fgAtt || kb.fgMade) {
      // Distances unavailable or didn't reconcile with the box score: count makes as 0-39 and flag it.
      add(p, "fg39", kb.fgMade);
      add(p, "fm39", Math.max(0, kb.fgAtt - kb.fgMade));
      out.warnings.push(`${kb.nm}: FG distances unavailable, counted as 0-39 yard kicks. Check the stat line.`);
    }
    add(p, "xp", kb.xpMade);
    add(p, "xm", Math.max(0, kb.xpAtt - kb.xpMade));
  });
  Object.keys(out.players).forEach((k) => { if (Object.keys(out.players[k]).length === 0) delete out.players[k]; });

  /* ---- team defenses ---- */
  const teamBlocks = {};
  (sum.boxscore?.teams || []).forEach((t) => { teamBlocks[t.team?.abbreviation || abbrById[String(t.team?.id)]] = t; });
  abbrs.forEach((T) => {
    const O = other(T);
    if (!O || !teamBlocks[O]) return;
    const oBlock = teamBlocks[O];
    const yards = statByName(oBlock, ["totalYards", "Total Yards"]);
    const sackStr = statByName(oBlock, ["sacksYardsLost", "Sacks-Yards Lost"]);
    const intsThrown = statByName(oBlock, ["interceptions", "Interceptions"]);
    const fumLost = statByName(oBlock, ["fumblesLost", "Fumbles Lost"]);
    const sacks = teamSacks[T] !== undefined ? teamSacks[T] : (sackStr !== undefined ? ratio(sackStr)[0] : 0);
    const ints = teamInts[T] !== undefined ? teamInts[T] : toNum(intsThrown);
    const d = {
      sk: sacks, di: ints, fr: toNum(fumLost), dt: dTD[T] || 0, sf: safeties[T] || 0,
      pa: Math.max(0, (out.teams[O]?.score || 0) - (defPtsAgainst[O] || 0)),
      ya: yards !== undefined ? toNum(yards) : null,
    };
    if (d.ya === null) { delete d.ya; out.warnings.push(`${T} D/ST: yards allowed missing from feed.`); }
    out.dst[T] = d;
  });

  if (!(sum.boxscore?.players || []).length) out.warnings.push("Box score has no player stats yet.");
  return out;
}

/* ------------------------------------------------------------------ */
/*  ESPN fantasy projections (best effort)                             */
/* ------------------------------------------------------------------ */

const PRO_TEAM = { 2: "BUF", 3: "CHI", 6: "DAL", 7: "DEN", 8: "DET", 9: "GB", 12: "KC", 14: "LAR", 21: "PHI", 23: "PIT" };
const POS_ID = { 1: "QB", 2: "RB", 3: "WR", 4: "TE", 5: "K", 16: "DST" };

export async function fetchProjections(season, week) {
  const filter = {
    players: {
      filterStatus: { value: ["FREEAGENT", "WAIVERS", "ONTEAM"] },
      filterSlotIds: { value: [0, 2, 4, 6, 16, 17] },
      limit: 1500,
      sortPercOwned: { sortPriority: 1, sortAsc: false },
      filterStatsForTopScoringPeriodIds: { value: 2, additionalValue: [`00${season}`, `10${season}`, `11${season}${week}`, `02${season}`] },
    },
  };
  const url = `https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl/seasons/${season}/segments/0/leaguedefaults/3?view=kona_player_info`;
  const j = await getJson(url, { "x-fantasy-filter": JSON.stringify(filter) }, 20000);
  const rows = [];
  (j.players || []).forEach((row) => {
    const pl = row.player || {};
    const pos = POS_ID[pl.defaultPositionId];
    const team = PRO_TEAM[pl.proTeamId];
    if (!pos || !team) return;
    const stat = (pl.stats || []).find((s) => s.statSourceId === 1 && s.statSplitTypeId === 1 && Number(s.scoringPeriodId) === week);
    if (!stat || typeof stat.appliedTotal !== "number") return;
    rows.push({ name: pl.fullName, pos, team, proj: Math.round(stat.appliedTotal * 10) / 10 });
  });
  return rows;
}
