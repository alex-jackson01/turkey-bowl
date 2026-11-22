// End-to-end test. Starts the real server in-process with a controllable clock and a fake ESPN client.
// Run with: node test/run.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createApp } from "../server/app.mjs";
import * as L from "../shared/logic.mjs";
import { parseSummary } from "../server/espn.mjs";

let passed = 0;
const ok = (name, fn) => Promise.resolve().then(fn).then(() => { passed++; console.log(`  ok   ${name}`); }, (e) => { console.error(`  FAIL ${name}\n       ${e.message}`); process.exitCode = 1; });

/* ---------------- sample ESPN-style payload ---------------- */
function fixture({ withDrives = true } = {}) {
  const abbr = (id) => (id === "3" ? "CHI" : "DET");
  const stat = (name, displayValue) => ({ name, displayValue });
  const ath = (displayName, stats) => ({ athlete: { displayName }, stats });
  return {
    header: { competitions: [{ competitors: [
      { homeAway: "home", score: "23", team: { id: "8", abbreviation: "DET" } },
      { homeAway: "away", score: "10", team: { id: "3", abbreviation: "CHI" } },
    ] }] },
    boxscore: {
      teams: [
        { team: { id: "3", abbreviation: "CHI" }, statistics: [stat("totalYards", "310"), stat("sacksYardsLost", "3-21"), stat("interceptions", "1"), stat("fumblesLost", "0")] },
        { team: { id: "8", abbreviation: "DET" }, statistics: [stat("totalYards", "402"), stat("sacksYardsLost", "1-7"), stat("interceptions", "0"), stat("fumblesLost", "1")] },
      ],
      players: [
        { team: { id: "3", abbreviation: "CHI" }, statistics: [
          { name: "passing", labels: ["C/ATT", "YDS", "AVG", "TD", "INT", "SACKS", "QBR", "RTG"], athletes: [ath("Caleb Williams", ["20/30", "250", "8.3", "1", "1", "3-21", "60", "90"])] },
          { name: "rushing", labels: ["CAR", "YDS", "AVG", "TD", "LONG"], athletes: [ath("D'Andre Swift", ["15", "70", "4.7", "0", "20"])] },
          { name: "receiving", labels: ["REC", "YDS", "AVG", "TD", "LONG", "TGTS"], athletes: [ath("Rome Odunze", ["6", "88", "14.7", "1", "30", "9"])] },
          { name: "fumbles", labels: ["FUM", "LOST", "REC"], athletes: [ath("Caleb Williams", ["1", "0", "0"])] },
          { name: "kicking", labels: ["FG", "PCT", "LONG", "XP", "PTS"], athletes: [ath("Cairo Santos", ["1/1", "100.0", "41", "1/1", "4"])] },
          { name: "defensive", labels: ["TOT", "SOLO", "SACKS", "TFL", "PD", "QB HTS", "TD"], athletes: [ath("Montez Sweat", ["4", "3", "1.0", "1", "0", "2", "0"])] },
          { name: "interceptions", labels: ["INT", "YDS", "TD"], athletes: [ath("Jaylon Johnson", ["1", "12", "0"])] },
        ] },
        { team: { id: "8", abbreviation: "DET" }, statistics: [
          { name: "passing", labels: ["C/ATT", "YDS", "AVG", "TD", "INT", "SACKS", "QBR", "RTG"], athletes: [ath("Jared Goff", ["25/35", "290", "8.3", "2", "0", "1-7", "70", "105"])] },
          { name: "rushing", labels: ["CAR", "YDS", "AVG", "TD", "LONG"], athletes: [ath("Jahmyr Gibbs", ["18", "110", "6.1", "1", "40"])] },
          { name: "receiving", labels: ["REC", "YDS", "AVG", "TD", "LONG", "TGTS"], athletes: [ath("Amon-Ra St. Brown", ["9", "101", "11.2", "1", "25", "12"]), ath("Jahmyr Gibbs", ["4", "30", "7.5", "0", "12", "5"])] },
          { name: "fumbles", labels: ["FUM", "LOST", "REC"], athletes: [ath("Jahmyr Gibbs", ["1", "1", "0"])] },
          { name: "kicking", labels: ["FG", "PCT", "LONG", "XP", "PTS"], athletes: [ath("Jake Bates", ["2/3", "66.7", "52", "3/3", "9"])] },
          { name: "defensive", labels: ["TOT", "SOLO", "SACKS", "TFL", "PD", "QB HTS", "TD"], athletes: [ath("Aidan Hutchinson", ["5", "4", "2.0", "2", "0", "3", "0"]), ath("Alim McNeill", ["3", "2", "1.0", "1", "0", "1", "0"])] },
          { name: "interceptions", labels: ["INT", "YDS", "TD"], athletes: [ath("Brian Branch", ["1", "30", "1"])] },
        ] },
      ],
    },
    scoringPlays: [
      { team: { id: "8" }, type: { text: "Field Goal" }, awayScore: 0, homeScore: 3, text: "Jake Bates 52 Yd Field Goal" },
      { team: { id: "3" }, type: { text: "Passing Touchdown" }, awayScore: 7, homeScore: 3, text: "Caleb Williams pass to Rome Odunze" },
      { team: { id: "8" }, type: { text: "Interception Return Touchdown" }, awayScore: 7, homeScore: 10, text: "Brian Branch 30 Yd Interception Return" },
      { team: { id: "8" }, type: { text: "Field Goal" }, awayScore: 7, homeScore: 13, text: "Jake Bates 38 Yd Field Goal" },
      { team: { id: "3" }, type: { text: "Field Goal" }, awayScore: 10, homeScore: 13, text: "Cairo Santos 41 Yd Field Goal" },
      { team: { id: "8" }, type: { text: "Rushing Touchdown" }, awayScore: 10, homeScore: 20, text: "Jahmyr Gibbs 5 Yd Run" },
      { team: { id: "8" }, type: { text: "Field Goal" }, awayScore: 10, homeScore: 23, text: "Jake Bates 30 Yd Field Goal" },
    ],
    drives: withDrives ? { previous: [
      { team: { id: "8" }, plays: [
        { type: { text: "Field Goal Good" }, text: "Jake Bates 52 Yd Field Goal" },
        { type: { text: "Field Goal Good" }, text: "Jake Bates 38 Yd Field Goal" },
        { type: { text: "Field Goal Missed" }, text: "Jake Bates 44 Yd Field Goal is No Good, Wide Left" },
      ] },
      { team: { id: "3" }, plays: [{ type: { text: "Field Goal Good" }, text: "Cairo Santos 41 Yd Field Goal" }] },
    ] } : undefined,
  };
}

/* ---------------- parser ---------------- */
console.log("ESPN parser (against a sample payload in the format I expect from ESPN)");
await ok("reads passing, rushing, receiving, fumbles", () => {
  const p = parseSummary(fixture());
  assert.deepEqual({ py: p.players["jared goff|DET"].py, pt: p.players["jared goff|DET"].pt }, { py: 290, pt: 2 });
  assert.equal(p.players["caleb williams|CHI"].int, 1);
  assert.equal(p.players["jahmyr gibbs|DET"].ry, 110);
  assert.equal(p.players["jahmyr gibbs|DET"].rec, 4);
  assert.equal(p.players["jahmyr gibbs|DET"].fl, 1);
  assert.equal(p.players["amon ra st brown|DET"].cy, 101);
  assert.equal(p.players["dandre swift|CHI"].ry, 70);
});
await ok("kicker distances come from play-by-play", () => {
  const p = parseSummary(fixture());
  const k = p.players["jake bates|DET"];
  assert.equal(k.fg50, 1); assert.equal(k.fg39, 1); assert.equal(k.fm49, 1); assert.equal(k.xp, 3);
  assert.equal(p.players["cairo santos|CHI"].fg49, 1);
});
await ok("kicker falls back to 0-39 with a warning when distances are missing", () => {
  const p = parseSummary(fixture({ withDrives: false }));
  assert.equal(p.players["jake bates|DET"].fg39, 2);
  assert.ok(p.warnings.some((w) => /Jake Bates/.test(w)));
});
await ok("defense: sacks, ints, fumbles, TDs, yards allowed", () => {
  const p = parseSummary(fixture());
  assert.equal(p.dst.DET.sk, 3); assert.equal(p.dst.DET.di, 1); assert.equal(p.dst.DET.fr, 0);
  assert.equal(p.dst.DET.dt, 1); assert.equal(p.dst.DET.ya, 310);
  assert.equal(p.dst.CHI.sk, 1); assert.equal(p.dst.CHI.di, 1); assert.equal(p.dst.CHI.fr, 1); assert.equal(p.dst.CHI.ya, 402);
});
await ok("defense: points allowed excludes the opponent's pick-six", () => {
  const p = parseSummary(fixture());
  assert.equal(p.dst.CHI.pa, 16); // DET scored 23 including a 7-point pick-six
  assert.equal(p.dst.DET.pa, 10);
});

/* ---------------- scoring ---------------- */
console.log("ESPN-style scoring");
await ok("skill positions", () => {
  const p = { pos: "RB" };
  const s = { ry: 110, rt: 1, rec: 4, cy: 30, fl: 1 };
  assert.equal(L.scorePlayer(p, s, "ppr"), 11 + 6 + 4 + 3 - 2);
  assert.equal(L.scorePlayer(p, s, "half"), 11 + 6 + 2 + 3 - 2);
  assert.equal(L.scorePlayer(p, s, "std"), 11 + 6 + 0 + 3 - 2);
  assert.equal(L.scorePlayer({ pos: "QB" }, { py: 290, pt: 2, int: 1 }, "ppr"), 11.6 + 8 - 2);
});
await ok("kickers by distance", () => {
  assert.equal(L.scorePlayer({ pos: "K" }, { fg39: 1, fg49: 1, fg50: 1, xp: 3, fm49: 1 }, "ppr"), 3 + 4 + 5 + 3 - 1);
});
await ok("defense tiers", () => {
  assert.equal(L.paPoints(0), 5); assert.equal(L.paPoints(6), 4); assert.equal(L.paPoints(13), 3); assert.equal(L.paPoints(17), 1);
  assert.equal(L.paPoints(21), 0); assert.equal(L.paPoints(27), -1); assert.equal(L.paPoints(34), -3); assert.equal(L.paPoints(45), -5); assert.equal(L.paPoints(46), -7);
  assert.equal(L.yaPoints(99), 5); assert.equal(L.yaPoints(100), 3); assert.equal(L.yaPoints(299), 2); assert.equal(L.yaPoints(349), 0); assert.equal(L.yaPoints(549), -6); assert.equal(L.yaPoints(550), -7);
  assert.equal(L.scorePlayer({ pos: "DST" }, { sk: 3, di: 1, dt: 1, pa: 10, ya: 310 }, "ppr"), 3 + 2 + 6 + 3 + 0);
});

/* ---------------- server ---------------- */
console.log("Server: 12 players, two groups, live drafts");
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "tb-"));
const clock = { t: Date.parse("2026-11-20T15:00:00Z") };
const fakeEspn = {
  scoreboardState: "in",
  getScoreboard: async () => [
    { espnId: "100", away: { abbr: "CHI", score: 10 }, home: { abbr: "DET", score: 23 }, state: fakeEspn.scoreboardState, detail: "4:12 - 3rd" },
    { espnId: "101", away: { abbr: "PHI", score: null }, home: { abbr: "DAL", score: null }, state: "pre", detail: "4:30 PM" },
  ],
  getSummary: async () => fixture(),
  parseSummary,
  fetchProjections: async () => [
    { name: "Jahmyr Gibbs", pos: "RB", team: "DET", proj: 21.4 }, { name: "Josh Allen", pos: "QB", team: "BUF", proj: 24.8 },
    { name: "Bears D/ST", pos: "DST", team: "CHI", proj: 7.5 },
  ],
};
let app = createApp({ dataDir, now: () => clock.t, espn: fakeEspn });
const port = await app.start(0);
const base = `http://127.0.0.1:${port}`;
async function call(token, method, p, body) {
  const res = await fetch(base + p, { method, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, j: await res.json() };
}
const users = [];
for (let i = 0; i < 12; i++) {
  const r = await call(null, "POST", "/api/identify", { name: i === 0 ? "Commish" : `Player${i}` });
  users.push({ id: r.j.user.id, token: r.j.token, name: r.j.user.name });
}
const C = users[0];
const act = (u, code, type, body = {}) => call(u.token, "POST", `/api/leagues/${code}/action`, { type, ...body });

let code;
await ok("create league with defaults (12 players, 2 groups, 90s timer, 5 pts)", async () => {
  const r = await call(C.token, "POST", "/api/leagues", { name: "Gravy Bowl", settings: { pickSeconds: 30 } });
  assert.equal(r.status, 200);
  code = r.j.code;
  const s = await call(C.token, "GET", `/api/leagues/${code}`);
  assert.equal(s.j.league.settings.max, 12); assert.equal(s.j.league.settings.groupCount, 2);
  assert.equal(s.j.league.settings.winPts, 5); assert.equal(s.j.league.settings.pickSeconds, 30);
  assert.equal(s.j.league.players.length, 87);
});
await ok("11 friends join by code; strangers are blocked", async () => {
  for (const u of users.slice(1)) assert.equal((await call(u.token, "POST", `/api/leagues/${code}/join`, {})).status, 200);
  const outsider = await call(null, "POST", "/api/identify", { name: "Outsider" });
  assert.equal((await call(outsider.j.token, "GET", `/api/leagues/${code}`)).status, 403);
  assert.equal((await call(null, "GET", `/api/leagues/${code}`)).status, 401);
  const s = await call(C.token, "GET", `/api/leagues/${code}`);
  assert.deepEqual(s.j.league.groups.map((g) => g.order.length), [6, 6]);
});
await ok("randomize, manual reorder and move work; non-commissioner can't", async () => {
  assert.equal((await act(users[1], code, "groups.randomize")).status, 403);
  const r = await act(C, code, "groups.randomize");
  assert.deepEqual(r.j.league.groups.map((g) => g.order.length), [6, 6]);
  const g0 = r.j.league.groups[0];
  const first = g0.order[0];
  const r2 = await act(C, code, "groups.reorder", { gid: "A", mid: first, dir: 1 });
  assert.equal(r2.j.league.groups[0].order[1], first);
  const r3 = await act(C, code, "groups.move", { mid: first, gid: "B" });
  assert.deepEqual(r3.j.league.groups.map((g) => g.order.length), [5, 7]);
  const r4 = await act(C, code, "groups.move", { mid: first, gid: "A" });
  assert.deepEqual(r4.j.league.groups.map((g) => g.order.length), [6, 6]);
});
await ok("Wednesday and Friday toggles change the pool", async () => {
  const r = await act(C, code, "settings.save", { settings: { includeWed: true, includeFri: true } });
  assert.equal(r.j.league.players.length, 87 + 0 + (L.SEED.length - 87));
  assert.ok(r.j.league.players.some((p) => p.team === "PIT"));
  const r2 = await act(C, code, "settings.save", { settings: { includeWed: false, includeFri: false } });
  assert.equal(r2.j.league.players.length, 87);
  assert.equal(L.slateFor(r2.j.league.settings).length, 3);
});
await ok("commissioner can set winner-pick points", async () => {
  const r = await act(C, code, "settings.live", { settings: { winPts: 8 } });
  assert.equal(r.j.league.settings.winPts, 8);
  await act(C, code, "settings.live", { settings: { winPts: 5 } });
});

let S;
await ok("start both drafts; timers set", async () => {
  const r = await act(C, code, "draft.start", { gid: "all" });
  S = r.j;
  assert.deepEqual(S.league.groups.map((g) => g.status), ["drafting", "drafting"]);
  assert.ok(S.league.groups.every((g) => g.deadline === clock.t + 30000));
  assert.equal(S.league.status, "drafting");
});
await ok("only the player on the clock can pick; stale picks are rejected", async () => {
  const g = S.league.groups[0];
  const onClock = L.seqMember(g.order, g.pointer);
  const other = users.find((u) => g.order.includes(u.id) && u.id !== onClock && u.id !== C.id);
  const best = L.bestAvailable(S.league, g, onClock);
  assert.equal((await act(other, code, "draft.pick", { gid: "A", pid: best.id })).status, 403);
  assert.equal((await act(users.find((u) => u.id === onClock), code, "draft.pick", { gid: "A", pid: best.id, expect: other.id })).status, 400);
  const r = await act(users.find((u) => u.id === onClock), code, "draft.pick", { gid: "A", pid: best.id, expect: onClock });
  assert.equal(r.status, 200);
  S = r.j;
  assert.equal(S.league.groups[0].picks.length, 1);
});
await ok("same player can be drafted in the other group", async () => {
  const gB = S.league.groups[1];
  const onClock = L.seqMember(gB.order, gB.pointer);
  const pid = S.league.groups[0].picks[0].pid;
  const r = await act(users.find((u) => u.id === onClock), code, "draft.pick", { gid: "B", pid });
  assert.equal(r.status, 200);
  S = r.j;
  assert.equal(S.league.groups[1].picks[0].pid, pid);
});
await ok("timer expiry makes an auto-pick on the server", async () => {
  const before = S.league.groups[0].picks.length;
  clock.t += 31000;
  app.tickDrafts();
  const r = await call(C.token, "GET", `/api/leagues/${code}`);
  S = r.j;
  assert.equal(S.league.groups[0].picks.length, before + 1);
  assert.ok(S.league.groups[0].picks.at(-1).auto);
  assert.ok(S.league.groups[0].deadline > clock.t);
});
await ok("pause stops the clock; resume restores the remaining time", async () => {
  clock.t += 10000;
  const r = await act(C, code, "draft.pause", { gid: "A" });
  const g = r.j.league.groups[0];
  assert.ok(g.paused && g.deadline === null && g.pausedMs > 0 && g.pausedMs <= 20000);
  const picks = g.picks.length;
  clock.t += 120000;
  app.tickDrafts();
  assert.equal((await call(C.token, "GET", `/api/leagues/${code}`)).j.league.groups[0].picks.length, picks);
  const pausedMs = g.pausedMs;
  const r2 = await act(C, code, "draft.resume", { gid: "A" });
  assert.equal(r2.j.league.groups[0].deadline, clock.t + pausedMs);
});
await ok("auto-draft both groups to the end (9 picks each x 6 players)", async () => {
  await act(C, code, "test.autoDraft", { gid: "A" });
  const r = await act(C, code, "test.autoDraft", { gid: "B" });
  S = r.j;
  assert.deepEqual(S.league.groups.map((g) => g.picks.length), [54, 54]);
  assert.equal(S.league.status, "live");
  for (const g of S.league.groups) for (const id of g.order) {
    const pos = L.rosterPos(S.league, g, id);
    assert.equal(pos.length, 9);
    assert.equal(pos.filter((x) => x === "QB").length >= 1, true);
    assert.equal(pos.filter((x) => x === "K").length, 1);
    assert.equal(pos.filter((x) => x === "DST").length, 1);
  }
});

console.log("Winner picks, feed, scoring, history, persistence");
await ok("winner picks hide until kickoff, then lock", async () => {
  assert.equal((await act(users[1], code, "pick.set", { gid: "chi-det", team: "DET" })).status, 200);
  assert.equal((await act(users[2], code, "pick.set", { gid: "chi-det", team: "CHI" })).status, 200);
  let s = await call(users[2].token, "GET", `/api/leagues/${code}`);
  assert.equal(s.j.gp[users[1].id]["chi-det"], "?");
  assert.equal(s.j.gp[users[2].id]["chi-det"], "CHI");
  clock.t = Date.parse("2026-11-26T18:05:00Z");
  s = await call(users[2].token, "GET", `/api/leagues/${code}`);
  assert.equal(s.j.gp[users[1].id]["chi-det"], "DET");
  assert.equal((await act(users[3], code, "pick.set", { gid: "chi-det", team: "DET" })).status, 400);
  assert.equal((await act(users[3], code, "pick.set", { gid: "phi-dal", team: "DAL" })).status, 200);
});
await ok("feed poll fills game status and player stats", async () => {
  const r = await app.pollFeed(true);
  assert.ok(r.ok);
  const s = await call(C.token, "GET", `/api/leagues/${code}`);
  assert.equal(s.j.stats.games["chi-det"].state, "live");
  assert.equal(s.j.stats.games["chi-det"].away, 10);
  assert.equal(s.j.stats.players["jahmyr-gibbs-det"].ry, 110);
  assert.equal(s.j.stats.players["lions-d-st-det"].sk, 3);
  assert.equal(s.j.stats.players["bears-d-st-chi"].pa, 16);
  assert.equal(s.j.stats.games["phi-dal"].state, "pre");
});
await ok("manual edits win over the feed and can be reverted", async () => {
  await act(C, code, "stats.set", { pid: "jahmyr-gibbs-det", stats: { ry: 5 } });
  let s = await call(C.token, "GET", `/api/leagues/${code}`);
  assert.equal(s.j.stats.players["jahmyr-gibbs-det"].ry, 5);
  assert.ok(s.j.league.statOverrideIds.includes("jahmyr-gibbs-det"));
  await app.pollFeed(true);
  s = await call(C.token, "GET", `/api/leagues/${code}`);
  assert.equal(s.j.stats.players["jahmyr-gibbs-det"].ry, 5);
  await act(C, code, "stats.set", { pid: "jahmyr-gibbs-det", stats: null });
  s = await call(C.token, "GET", `/api/leagues/${code}`);
  assert.equal(s.j.stats.players["jahmyr-gibbs-det"].ry, 110);
});
await ok("game goes final: winner picks pay out, standings and tiebreaks", async () => {
  fakeEspn.scoreboardState = "post";
  clock.t += 20 * 60000;
  await app.pollFeed(true);
  const s = await call(C.token, "GET", `/api/leagues/${code}`);
  assert.equal(s.j.stats.games["chi-det"].state, "final");
  const st = L.computeStandings(s.j.league, s.j.stats, s.j.gp);
  const p1 = st.all.find((t) => t.m.id === users[1].id), p2 = st.all.find((t) => t.m.id === users[2].id);
  assert.equal(p1.pickPts, 5); assert.equal(p2.pickPts, 0); // DET won 23-10
  for (let i = 1; i < st.all.length; i++) assert.ok(st.all[i - 1].total >= st.all[i].total);
  assert.equal(st.all.length, 12);
  assert.equal(Object.values(st.byGroup).reduce((a, g) => a + g.length, 0), 12);
});
await ok("tiebreak: equal totals sort by player points, then correct picks", () => {
  const league = { members: [{ id: "a" }, { id: "b" }], groups: [{ id: "A", order: ["a", "b"], picks: [] }], players: [], settings: { scoring: "ppr", winPts: 5, slots: L.DEFAULT_SETTINGS.slots } };
  const stats = { games: { "chi-det": { state: "final", away: 1, home: 2 } }, players: {} };
  const r = L.computeStandings(league, stats, { a: { "chi-det": "DET" }, b: {} });
  assert.equal(r.all[0].m.id, "a");
});
await ok("ESPN projections load and rank by position", async () => {
  const r = await act(C, code, "proj.fetch");
  assert.equal(r.status, 200);
  const gibbs = r.j.league.players.find((p) => p.id === "jahmyr-gibbs-det");
  assert.equal(gibbs.proj, 21.4);
  assert.equal(L.rankMap(r.j.league.players)["jahmyr-gibbs-det"], 1);
  const r2 = await act(C, code, "proj.import", { text: "James Cook III 18.2\nSaquon Barkley 19.9" });
  assert.equal(r2.status, 200);
  const rm = L.rankMap(r2.j.league.players);
  assert.equal(rm["jahmyr-gibbs-det"], 1); assert.equal(rm["saquon-barkley-phi"], 2); assert.equal(rm["james-cook-iii-buf"], 3);
});
await ok("save season to history", async () => {
  const r = await act(C, code, "history.save");
  assert.equal(r.status, 200);
  assert.equal(r.j.league.history.length, 1);
  assert.equal(r.j.league.history[0].standings.length, 12);
  assert.ok(r.j.league.history[0].winner.name);
  assert.equal(r.j.league.history[0].groupWinners.length, 2);
});
await ok("data survives a server restart", async () => {
  await app.stop();
  clock.t += 1000;
  app = createApp({ dataDir, now: () => clock.t, espn: fakeEspn });
  const p2 = await app.start(0);
  const s = await fetch(`http://127.0.0.1:${p2}/api/leagues/${code}`, { headers: { authorization: `Bearer ${C.token}` } }).then((r) => r.json());
  assert.equal(s.league.name, "Gravy Bowl");
  assert.deepEqual(s.league.groups.map((g) => g.picks.length), [54, 54]);
  assert.equal(s.league.history.length, 1);
  assert.equal(s.stats.games["chi-det"].state, "final");
});
await app.stop();
fs.rmSync(dataDir, { recursive: true, force: true });
console.log(`\n${passed} checks passed${process.exitCode ? ", with failures above" : ""}.`);
