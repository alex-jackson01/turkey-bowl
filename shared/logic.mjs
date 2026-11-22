// Shared rules for Turkey Bowl. Runs on the server (authoritative) and in the browser (display).
// No Node-only or browser-only APIs in this file.

/* ------------------------------------------------------------------ */
/*  Games and teams                                                    */
/* ------------------------------------------------------------------ */

export const TEAMS = {
  CHI: "Bears", DET: "Lions", PHI: "Eagles", DAL: "Cowboys", KC: "Chiefs", BUF: "Bills",
  GB: "Packers", LAR: "Rams", DEN: "Broncos", PIT: "Steelers",
};

// ESPN uses the same abbreviations except where noted here.
export const ESPN_ABBR = { LAR: "LAR" };

export const GAMES = [
  { id: "gb-lar", day: "wed", away: "GB", home: "LAR", kickoff: "2026-11-26T01:00:00Z", time: "8:00 PM ET", net: "Netflix", dayLabel: "Wednesday, Nov 25", espnDate: "20261125" },
  { id: "chi-det", day: "thu", away: "CHI", home: "DET", kickoff: "2026-11-26T18:00:00Z", time: "1:00 PM ET", net: "CBS", dayLabel: "Thursday, Nov 26", espnDate: "20261126" },
  { id: "phi-dal", day: "thu", away: "PHI", home: "DAL", kickoff: "2026-11-26T21:30:00Z", time: "4:30 PM ET", net: "FOX", dayLabel: "Thursday, Nov 26", espnDate: "20261126" },
  { id: "kc-buf", day: "thu", away: "KC", home: "BUF", kickoff: "2026-11-27T01:20:00Z", time: "8:20 PM ET", net: "NBC", dayLabel: "Thursday, Nov 26", espnDate: "20261126" },
  { id: "den-pit", day: "fri", away: "DEN", home: "PIT", kickoff: "2026-11-27T20:00:00Z", time: "3:00 PM ET", net: "Prime Video", dayLabel: "Friday, Nov 27", espnDate: "20261127" },
];

export function slateFor(settings) {
  return GAMES.filter((g) => g.day === "thu" || (g.day === "wed" && settings?.includeWed) || (g.day === "fri" && settings?.includeFri))
    .sort((a, b) => new Date(a.kickoff) - new Date(b.kickoff));
}
export const THURSDAY_SLATE = slateFor({});
export const teamsFor = (settings) => slateFor(settings).flatMap((g) => [g.away, g.home]);
export const TEAM_GAME = {};
GAMES.forEach((g) => { TEAM_GAME[g.away] = g; TEAM_GAME[g.home] = g; });

export const POSITIONS = ["QB", "RB", "WR", "TE", "K", "DST"];
export const GROUP_IDS = ["A", "B", "C", "D"];

/* ------------------------------------------------------------------ */
/*  Player pool (depth charts and injury reports, Nov 10 to Nov 17)    */
/* ------------------------------------------------------------------ */

// Roughly in value order within each position. Projections override this order once loaded.
export const SEED = [
  // QB
  ["Josh Allen", "BUF", "QB"], ["Dak Prescott", "DAL", "QB"], ["Patrick Mahomes", "KC", "QB"], ["Matthew Stafford", "LAR", "QB"],
  ["Caleb Williams", "CHI", "QB"], ["Jordan Love", "GB", "QB"], ["Jared Goff", "DET", "QB"], ["Bo Nix", "DEN", "QB"],
  ["Aaron Rodgers", "PIT", "QB"], ["Joe Milton III", "PHI", "QB", "Eagles starter while Hurts is on IR"], ["Tanner McKee", "PHI", "QB"],
  ["Justin Fields", "KC", "QB"], ["Jarrett Stidham", "DEN", "QB"], ["Tyrod Taylor", "GB", "QB"], ["Joshua Dobbs", "DET", "QB"],
  ["Sam Howell", "DAL", "QB"], ["Tyson Bagent", "CHI", "QB"], ["Kyle Allen", "BUF", "QB"], ["Mason Rudolph", "PIT", "QB"],
  ["Stetson Bennett IV", "LAR", "QB"], ["Ty Simpson", "LAR", "QB"],
  // RB
  ["Jahmyr Gibbs", "DET", "RB"], ["James Cook III", "BUF", "RB"], ["Saquon Barkley", "PHI", "RB"],
  ["Kenneth Walker III", "KC", "RB", "Questionable (groin)"], ["Javonte Williams", "DAL", "RB"], ["Kyren Williams", "LAR", "RB"],
  ["D'Andre Swift", "CHI", "RB"], ["J.K. Dobbins", "DEN", "RB"], ["Jaylen Warren", "PIT", "RB"], ["Emmett Johnson", "KC", "RB"],
  ["Kaleb Johnson", "GB", "RB"], ["Kyle Monangai", "CHI", "RB"], ["RJ Harvey", "DEN", "RB"], ["Blake Corum", "LAR", "RB"],
  ["Rico Dowdle", "PIT", "RB"], ["MarShawn Lloyd", "GB", "RB"], ["Sione Vaki", "DET", "RB"], ["Jaydon Blue", "PHI", "RB"],
  ["Ty Johnson", "BUF", "RB"], ["Roschon Johnson", "CHI", "RB"], ["Will Shipley", "PHI", "RB"], ["Ray Davis", "BUF", "RB"],
  ["Jaydn Ott", "KC", "RB"], ["Emari Demercado", "DAL", "RB"], ["Jacob Saylors", "DET", "RB"], ["Chris Brooks", "GB", "RB"],
  ["Tyler Badie", "DEN", "RB"], ["Lew Nichols", "PIT", "RB"], ["Travis Homer", "PIT", "RB"], ["Tank Bigsby", "PHI", "RB"],
  ["Dameon Pierce", "PHI", "RB"], ["Zavier Scott", "CHI", "RB"],
  // WR
  ["CeeDee Lamb", "DAL", "WR"], ["Puka Nacua", "LAR", "WR"], ["Amon-Ra St. Brown", "DET", "WR"], ["Rashee Rice", "KC", "WR"],
  ["Jaylen Waddle", "DEN", "WR"], ["DK Metcalf", "PIT", "WR"], ["DJ Moore", "BUF", "WR", "Questionable"],
  ["George Pickens", "DAL", "WR", "Questionable"], ["DeVonta Smith", "PHI", "WR"], ["Courtland Sutton", "DEN", "WR"],
  ["Christian Watson", "GB", "WR"], ["Khalil Shakir", "BUF", "WR"], ["Jameson Williams", "DET", "WR"], ["Luther Burden III", "CHI", "WR"],
  ["Rome Odunze", "CHI", "WR"], ["Matthew Golden", "GB", "WR"], ["Xavier Worthy", "KC", "WR"], ["Keon Coleman", "BUF", "WR"],
  ["Makai Lemon", "PHI", "WR"], ["Josh Downs", "KC", "WR"], ["Troy Franklin", "DEN", "WR"], ["Konata Mumpfield", "LAR", "WR"],
  ["Dontayvion Wicks", "PHI", "WR"], ["Isaac TeSlaa", "DET", "WR"], ["Germie Bernard", "PIT", "WR"], ["Pat Bryant", "DEN", "WR"],
  ["Jayden Reed", "GB", "WR", "Check status"], ["Ryan Flournoy", "DAL", "WR"], ["Jordan Whittington", "LAR", "WR"],
  ["KaVontae Turpin", "DAL", "WR"], ["Joshua Palmer", "BUF", "WR"], ["Darius Cooper", "PHI", "WR"], ["Kalif Raymond", "CHI", "WR"],
  ["Skyy Moore", "GB", "WR"], ["Cyrus Allen", "KC", "WR"], ["Greg Dortch", "BUF", "WR"], ["Tay Martin", "DET", "WR"],
  ["Brandon Smith", "PIT", "WR"], ["Ben Skowronek", "PIT", "WR"], ["Tutu Atwell", "LAR", "WR"], ["Marvin Mims Jr.", "DEN", "WR"],
  ["Jalen Royals", "KC", "WR"], ["Kaden Wetjen", "PIT", "WR"], ["Hollywood Brown", "PHI", "WR"], ["Zavion Thomas", "CHI", "WR"],
  ["Bo Melton", "GB", "WR"], ["Lil'Jordan Humphrey", "DEN", "WR"], ["J. Michael Sturdivant", "GB", "WR"], ["Alex Bachman", "LAR", "WR"],
  ["CJ Daniels", "LAR", "WR"], ["Jonathan Mingo", "DAL", "WR"], ["Camden Brown", "DAL", "WR"],
  ["Michael Pittman Jr.", "PIT", "WR", "Returning from IR, check status"],
  // TE
  ["Travis Kelce", "KC", "TE"], ["Colston Loveland", "CHI", "TE"], ["Sam LaPorta", "DET", "TE"], ["Tucker Kraft", "GB", "TE"],
  ["Dalton Kincaid", "BUF", "TE"], ["Dallas Goedert", "PHI", "TE"], ["Evan Engram", "DEN", "TE"], ["Pat Freiermuth", "PIT", "TE"],
  ["Tyler Higbee", "LAR", "TE"], ["Colby Parkinson", "LAR", "TE"], ["Jake Ferguson", "DAL", "TE", "Listed out on Nov 11 injury report"],
  ["Brevyn Spann-Ford", "DAL", "TE"], ["Brock Wright", "DET", "TE"], ["Noah Gray", "KC", "TE"], ["Dawson Knox", "BUF", "TE"],
  ["Darnell Washington", "PIT", "TE"], ["Jonnu Smith", "GB", "TE"], ["Sam Roush", "CHI", "TE"], ["Luke Schoonmaker", "DAL", "TE"],
  ["Josh Whyle", "GB", "TE"], ["Jared Wiley", "KC", "TE"], ["Jackson Hawes", "BUF", "TE"], ["Davis Allen", "LAR", "TE"],
  ["Robert Tonyan", "PIT", "TE"],
  // K (not checked against depth charts, verify)
  ["Brandon Aubrey", "DAL", "K"], ["Harrison Butker", "KC", "K"], ["Jake Bates", "DET", "K"], ["Jake Elliott", "PHI", "K"],
  ["Cairo Santos", "CHI", "K"], ["Tyler Bass", "BUF", "K"], ["Brandon McManus", "GB", "K"], ["Joshua Karty", "LAR", "K"],
  ["Wil Lutz", "DEN", "K"], ["Chris Boswell", "PIT", "K"],
  // DST
  ["Bears D/ST", "CHI", "DST"], ["Bills D/ST", "BUF", "DST"], ["Eagles D/ST", "PHI", "DST"], ["Lions D/ST", "DET", "DST"],
  ["Chiefs D/ST", "KC", "DST"], ["Cowboys D/ST", "DAL", "DST"], ["Packers D/ST", "GB", "DST"], ["Rams D/ST", "LAR", "DST"],
  ["Broncos D/ST", "DEN", "DST"], ["Steelers D/ST", "PIT", "DST"],
];

export const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");

export function seedPlayers(teams) {
  const set = new Set(teams);
  return SEED.map(([name, team, pos, note], i) => ({ id: slug(`${name}-${team}`), name, team, pos, rank: i, seed: true, ...(note ? { note } : {}) }))
    .filter((p) => set.has(p.team));
}

// Add or drop seeded players when games are switched on or off. Drafted players and custom players stay.
export function rebuildPool(players, settings, draftedIds = new Set()) {
  const teams = new Set(teamsFor(settings));
  const keep = players.filter((p) => teams.has(p.team) || draftedIds.has(p.id));
  const have = new Set(keep.map((p) => p.id));
  const add = seedPlayers([...teams]).filter((p) => !have.has(p.id));
  return [...keep, ...add];
}

export const DEFAULT_SETTINGS = {
  max: 12,
  groupCount: 2,
  scoring: "ppr",
  pickSeconds: 90,
  winPts: 5,
  includeWed: false,
  includeFri: false,
  slots: { QB: 1, RB: 2, WR: 2, TE: 1, FLEX: 1, K: 1, DST: 1 },
};

/* ------------------------------------------------------------------ */
/*  Scoring (ESPN-style)                                               */
/* ------------------------------------------------------------------ */

export const STAT_FIELDS = {
  QB: [["py", "Pass yds"], ["pt", "Pass TD"], ["int", "INT"], ["ry", "Rush yds"], ["rt", "Rush TD"], ["fl", "Fumbles lost"], ["tp", "2-pt conv"]],
  RB: [["ry", "Rush yds"], ["rt", "Rush TD"], ["rec", "Catches"], ["cy", "Rec yds"], ["ct", "Rec TD"], ["fl", "Fumbles lost"], ["tp", "2-pt conv"]],
  WR: [["rec", "Catches"], ["cy", "Rec yds"], ["ct", "Rec TD"], ["ry", "Rush yds"], ["rt", "Rush TD"], ["fl", "Fumbles lost"], ["tp", "2-pt conv"]],
  TE: [["rec", "Catches"], ["cy", "Rec yds"], ["ct", "Rec TD"], ["ry", "Rush yds"], ["rt", "Rush TD"], ["fl", "Fumbles lost"], ["tp", "2-pt conv"]],
  K: [["fg39", "FG made, 0-39"], ["fg49", "FG made, 40-49"], ["fg50", "FG made, 50+"], ["fm39", "FG missed, 0-39"], ["fm49", "FG missed, 40-49"], ["xp", "XP made"], ["xm", "XP missed"]],
  DST: [["sk", "Sacks"], ["di", "Interceptions"], ["fr", "Fumble rec."], ["dt", "Defensive/ST TD"], ["sf", "Safeties"], ["bk", "Blocked kicks"], ["pa", "Points allowed"], ["ya", "Yards allowed"]],
};

const none = (x) => x === null || x === undefined || x === "";

// ESPN D/ST points-allowed tiers (offense and special teams points only; pick-sixes don't count against you).
export function paPoints(pa) {
  if (none(pa)) return 0;
  const n = Number(pa);
  if (n === 0) return 5;
  if (n <= 6) return 4;
  if (n <= 13) return 3;
  if (n <= 17) return 1;
  if (n <= 21) return 0;
  if (n <= 27) return -1;
  if (n <= 34) return -3;
  if (n <= 45) return -5;
  return -7;
}
export function yaPoints(ya) {
  if (none(ya)) return 0;
  const n = Number(ya);
  if (n <= 99) return 5;
  if (n <= 199) return 3;
  if (n <= 299) return 2;
  if (n <= 349) return 0;
  if (n <= 399) return -1;
  if (n <= 449) return -3;
  if (n <= 499) return -5;
  if (n <= 549) return -6;
  return -7;
}

export function scorePlayer(p, st, scoring) {
  if (!st) return 0;
  const g = (k) => Number(st[k]) || 0;
  const ppr = scoring === "ppr" ? 1 : scoring === "half" ? 0.5 : 0;
  let pts = 0;
  if (p.pos === "K") {
    pts = g("fg39") * 3 + g("fg49") * 4 + g("fg50") * 5 + g("xp") - g("fm39") * 2 - g("fm49") - g("xm");
  } else if (p.pos === "DST") {
    pts = g("sk") + g("di") * 2 + g("fr") * 2 + g("dt") * 6 + g("sf") * 2 + g("bk") * 2 + paPoints(st.pa) + yaPoints(st.ya);
  } else {
    pts = g("py") * 0.04 + g("pt") * 4 - g("int") * 2 + g("ry") * 0.1 + g("rt") * 6 +
      g("rec") * ppr + g("cy") * 0.1 + g("ct") * 6 - g("fl") * 2 + g("tp") * 2;
  }
  return Math.round(pts * 100) / 100;
}

export function statLine(p, st) {
  if (!st || Object.keys(st).length === 0) return "No stats yet";
  const g = (k) => Number(st[k]) || 0;
  const bits = [];
  if (p.pos === "K") {
    const made = g("fg39") + g("fg49") + g("fg50");
    if (made) bits.push(`${made} FG (${g("fg39")}/${g("fg49")}/${g("fg50")} by range)`);
    const miss = g("fm39") + g("fm49");
    if (miss) bits.push(`${miss} missed`);
    if (g("xp")) bits.push(`${g("xp")} XP`);
  } else if (p.pos === "DST") {
    if (!none(st.pa)) bits.push(`${st.pa} pts allowed`);
    if (!none(st.ya)) bits.push(`${st.ya} yds allowed`);
    if (g("sk")) bits.push(`${g("sk")} sack`);
    if (g("di")) bits.push(`${g("di")} INT`);
    if (g("fr")) bits.push(`${g("fr")} fum rec`);
    if (g("dt")) bits.push(`${g("dt")} TD`);
    if (g("sf")) bits.push(`${g("sf")} safety`);
  } else {
    if (g("py") || g("pt") || g("int")) bits.push(`${g("py")} pass yds, ${g("pt")} TD, ${g("int")} INT`);
    if (g("ry") || g("rt")) bits.push(`${g("ry")} rush yds${g("rt") ? `, ${g("rt")} TD` : ""}`);
    if (g("rec") || g("cy") || g("ct")) bits.push(`${g("rec")} rec, ${g("cy")} yds${g("ct") ? `, ${g("ct")} TD` : ""}`);
    if (g("fl")) bits.push(`${g("fl")} fumble lost`);
    if (g("tp")) bits.push(`${g("tp")} 2-pt`);
  }
  return bits.length ? bits.join(" / ") : "No stats yet";
}

/* ------------------------------------------------------------------ */
/*  Draft logic                                                        */
/* ------------------------------------------------------------------ */

export const slotTotal = (slots) => Object.values(slots).reduce((a, b) => a + b, 0);

// Max players per group the pool can support (each group drafts from the full pool).
export function capacity(pool, slots) {
  const c = (pos) => pool.filter((p) => p.pos === pos).length;
  const lims = [];
  ["QB", "K", "DST", "RB", "WR", "TE"].forEach((pos) => { if (slots[pos] > 0) lims.push(Math.floor(c(pos) / slots[pos])); });
  const need = slots.RB + slots.WR + slots.TE + slots.FLEX;
  if (need > 0) lims.push(Math.floor((c("RB") + c("WR") + c("TE")) / need));
  return lims.length ? Math.min(...lims) : 0;
}

export function canFit(rosterPos, pos, slots) {
  const cnt = (p) => rosterPos.filter((x) => x === p).length;
  if (["QB", "K", "DST"].includes(pos)) return cnt(pos) < slots[pos];
  if (cnt(pos) < slots[pos]) return true;
  const over = ["RB", "WR", "TE"].reduce((s, p) => s + Math.max(0, cnt(p) - slots[p]), 0);
  return over < slots.FLEX;
}

export function seqMember(order, n) {
  const N = order.length;
  const r = Math.floor(n / N);
  const i = n % N;
  return order[r % 2 === 0 ? i : N - 1 - i];
}

export function rosterPos(league, group, mid) {
  const pm = {};
  league.players.forEach((p) => (pm[p.id] = p));
  return group.picks.filter((k) => k.mid === mid).map((k) => pm[k.pid]?.pos).filter(Boolean);
}

export function hasLegalPick(league, group, mid) {
  const taken = new Set(group.picks.map((k) => k.pid));
  const ros = rosterPos(league, group, mid);
  return league.players.some((p) => !taken.has(p.id) && canFit(ros, p.pos, league.settings.slots));
}

export function advance(league, group, from) {
  const N = group.order.length;
  const total = N * slotTotal(league.settings.slots);
  for (let n = from; n < total; n++) {
    if (hasLegalPick(league, group, seqMember(group.order, n))) return n;
  }
  return -1;
}

export function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function rankMap(players) {
  const by = {};
  POSITIONS.forEach((pos) => {
    players.filter((p) => p.pos === pos)
      .sort((a, b) => (b.proj ?? -1) - (a.proj ?? -1) || (a.rank ?? 999) - (b.rank ?? 999))
      .forEach((p, i) => { by[p.id] = i + 1; });
  });
  return by;
}

export const hasProjections = (players) => players.some((p) => p.proj !== null && p.proj !== undefined);

// Draft-pool ordering: by projection when loaded, otherwise the best of each position first.
export function poolCompare(hasProj, ranks) {
  return (a, b) => hasProj
    ? (b.proj ?? -1) - (a.proj ?? -1) || (a.rank ?? 999) - (b.rank ?? 999)
    : (ranks[a.id] ?? 99) - (ranks[b.id] ?? 99) || POSITIONS.indexOf(a.pos) - POSITIONS.indexOf(b.pos);
}

// Best available legal pick for whoever is on the clock (used for timeouts and test auto-draft).
export function bestAvailable(league, group, mid) {
  const taken = new Set(group.picks.map((k) => k.pid));
  const ros = rosterPos(league, group, mid);
  const cmp = poolCompare(hasProjections(league.players), rankMap(league.players));
  return [...league.players].sort(cmp).find((p) => !taken.has(p.id) && canFit(ros, p.pos, league.settings.slots)) || null;
}

/* ------------------------------------------------------------------ */
/*  Groups                                                             */
/* ------------------------------------------------------------------ */

export function makeGroups(count) {
  return Array.from({ length: count }, (_, i) => ({
    id: GROUP_IDS[i], name: `Group ${GROUP_IDS[i]}`, order: [], picks: [], pointer: -1, status: "setup", deadline: null, pausedMs: null,
  }));
}

export function dealGroups(l, ids) {
  const gs = makeGroups(Math.min(Math.max(l.settings.groupCount || 1, 1), 4));
  ids.forEach((id, i) => gs[i % gs.length].order.push(id));
  l.groups = gs;
}

export function syncGroups(l) {
  const gc = Math.min(Math.max(l.settings.groupCount || 1, 1), 4);
  const memberIds = l.members.map((m) => m.id);
  if (!l.groups || l.groups.length !== gc) {
    const flat = (l.groups || []).flatMap((g) => g.order).filter((id) => memberIds.includes(id));
    const rest = memberIds.filter((id) => !flat.includes(id));
    dealGroups(l, [...flat, ...rest]);
    return l;
  }
  const ids = new Set(memberIds);
  l.groups.forEach((g) => { g.order = g.order.filter((id) => ids.has(id)); });
  const assigned = new Set(l.groups.flatMap((g) => g.order));
  l.members.filter((m) => !assigned.has(m.id)).forEach((m) => {
    const target = l.groups.reduce((a, b) => (b.order.length < a.order.length ? b : a));
    target.order.push(m.id);
  });
  return l;
}

export function deriveStatus(l) {
  const gs = l.groups || [];
  if (!gs.length || gs.every((g) => g.status === "setup")) return "lobby";
  if (gs.every((g) => g.status === "done")) return "live";
  return "drafting";
}

export const groupOf = (league, mid) => league.groups.find((g) => g.order.includes(mid));

/* ------------------------------------------------------------------ */
/*  Names, projections import                                          */
/* ------------------------------------------------------------------ */

const NAME_SUFFIXES = new Set(["jr", "sr", "ii", "iii", "iv", "v"]);
export function normName(s) {
  return String(s).toLowerCase().replace(/[.'’]/g, "").replace(/[^a-z\s]/g, " ")
    .split(/\s+/).filter((t) => t && !NAME_SUFFIXES.has(t)).join(" ");
}

// One player per line: a name, then projected points as the last number on the line.
export function matchProjections(text, players) {
  const updates = {};
  const unmatched = [];
  String(text).split(/\r?\n/).forEach((raw) => {
    const line = raw.trim();
    if (!line) return;
    const nums = line.match(/-?\d+(?:\.\d+)?/g);
    if (!nums) { unmatched.push(line.slice(0, 32)); return; }
    const val = Number(nums[nums.length - 1]);
    const norm = ` ${normName(line)} `;
    let hit = players.find((p) => p.pos !== "DST" && norm.includes(` ${normName(p.name)} `));
    if (!hit && /\s(d st|dst|defense|d)\s/.test(norm)) {
      hit = players.find((p) => p.pos === "DST" && norm.includes(` ${TEAMS[p.team].toLowerCase()} `));
    }
    if (hit) updates[hit.id] = val;
    else unmatched.push(line.slice(0, 32));
  });
  return { updates, unmatched };
}

/* ------------------------------------------------------------------ */
/*  Winner picks and standings                                         */
/* ------------------------------------------------------------------ */

export function gameWinner(g, gs) {
  if (!gs || gs.state !== "final") return null;
  if (none(gs.away) || none(gs.home)) return null;
  const a = Number(gs.away);
  const h = Number(gs.home);
  return a === h ? "TIE" : a > h ? g.away : g.home;
}

// stats = { games: {gid: {...}}, players: {pid: {...}} }, gp = { memberId: { gid: team } }
export function computeStandings(league, stats, gp) {
  const pm = {};
  league.players.forEach((p) => (pm[p.id] = p));
  const slate = slateFor(league.settings);
  const winPts = league.settings.winPts ?? 5;
  const all = league.members.map((m) => {
    const g = groupOf(league, m.id);
    const rows = (g ? g.picks : []).filter((k) => k.mid === m.id).map((k) => pm[k.pid]).filter(Boolean)
      .map((p) => ({ p, pts: scorePlayer(p, stats.players[p.id], league.settings.scoring) }));
    const playerPts = rows.reduce((s, r) => s + r.pts, 0);
    const mine = gp?.[m.id] || {};
    let correct = 0;
    slate.forEach((gm) => {
      const w = gameWinner(gm, stats.games[gm.id]);
      if (w && w !== "TIE" && mine[gm.id] === w) correct++;
    });
    const pickPts = correct * winPts;
    return { m, gid: g?.id, rows, playerPts, pickPts, correct, total: playerPts + pickPts };
  }).sort((a, b) => b.total - a.total || b.playerPts - a.playerPts || b.correct - a.correct);
  const byGroup = {};
  league.groups.forEach((g) => { byGroup[g.id] = all.filter((t) => t.gid === g.id); });
  return { all, byGroup };
}
