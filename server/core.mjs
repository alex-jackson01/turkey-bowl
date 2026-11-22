// Core server logic with no Node-only imports, so it runs both in the Node server and in the in-browser demo.
import * as L from "../shared/logic.mjs";
import * as realEspn from "./espn.mjs";

const SEASON = 2026;
const NFL_WEEK = 12;

const rndBytes = (n) => { const a = new Uint8Array(n); globalThis.crypto.getRandomValues(a); return a; };
const rnd = (n = 8) => Array.from(rndBytes(n), (b) => b.toString(16).padStart(2, "0")).join("");
const CODE_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const makeCode = () => Array.from(rndBytes(5), (b) => CODE_CHARS[b % CODE_CHARS.length]).join("");

export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const bad = (msg) => new HttpError(400, msg);

// opts: { db, persist(db), now(), espn, feedEnabled, demo }
export function createCore(opts = {}) {
  const feedEnabled = opts.feedEnabled ?? true;
  const espn = opts.espn || realEspn;
  const now = opts.now || (() => Date.now());

  let db = opts.db || { users: {}, tokens: {}, leagues: {}, feed: null };
  db.users ||= {}; db.tokens ||= {}; db.leagues ||= {};
  db.feed ||= { games: {}, players: {}, dst: {}, warnings: {}, rev: 0, lastOk: 0, lastErr: "", lastErrAt: 0, nextPollAt: 0 };

  let saveTimer = null;
  const save = () => {
    if (!opts.persist) return;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveNow, 250);
  };
  function saveNow() {
    if (!opts.persist) return;
    clearTimeout(saveTimer);
    opts.persist(db);
  }


  /* ---------------- settings ---------------- */
  const SLOT_MAX = { QB: 1, RB: 3, WR: 4, TE: 2, FLEX: 3, K: 1, DST: 1 };
  const PICK_SECS = [0, 30, 45, 60, 90, 120, 180, 300];
  function cleanSettings(s = {}, base = L.DEFAULT_SETTINGS) {
    const num = (v, lo, hi, d) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n))) : d; };
    const slots = {};
    Object.keys(SLOT_MAX).forEach((k) => { slots[k] = num(s.slots?.[k], 0, SLOT_MAX[k], base.slots[k]); });
    const pick = Number(s.pickSeconds);
    return {
      max: num(s.max, 2, 16, base.max),
      groupCount: num(s.groupCount, 1, 4, base.groupCount),
      scoring: ["ppr", "half", "std"].includes(s.scoring) ? s.scoring : base.scoring,
      pickSeconds: PICK_SECS.includes(pick) ? pick : base.pickSeconds,
      winPts: num(s.winPts, 0, 50, base.winPts),
      includeWed: s.includeWed === undefined ? !!base.includeWed : !!s.includeWed,
      includeFri: s.includeFri === undefined ? !!base.includeFri : !!s.includeFri,
      slots,
    };
  }

  /* ---------------- feed ---------------- */
  const feedState = { busy: false };
  const gameKey = (g) => g.id;
  const mapState = (s) => (s === "in" ? "live" : s === "post" ? "final" : "pre");

  function feedWanted(t) {
    return L.GAMES.some((g) => {
      const k = Date.parse(g.kickoff);
      const f = db.feed.games[gameKey(g)];
      if (t < k - 45 * 60000) return false;
      if (f?.state === "final" && f.finalAt && t > f.finalAt + 3 * 3600000) return false;
      return t < k + 8 * 3600000;
    });
  }

  async function pollFeed(force = false) {
    if (!feedEnabled || feedState.busy) return { skipped: true };
    const t = now();
    if (!force && (t < (db.feed.nextPollAt || 0) || !feedWanted(t))) return { skipped: true };
    feedState.busy = true;
    try {
      const events = await espn.getScoreboard("20261125-20261127");
      let anyLive = false;
      for (const g of L.GAMES) {
        const ev = events.find((e) => e.away.abbr === g.away && e.home.abbr === g.home);
        if (!ev) continue;
        const prev = db.feed.games[g.id] || {};
        const st = mapState(ev.state);
        const rec = {
          espnId: ev.espnId, state: st, away: ev.away.score, home: ev.home.score,
          clock: st === "live" ? ev.detail : "", finalAt: prev.finalAt, fetches: prev.fetches || 0, lastSummaryAt: prev.lastSummaryAt || 0,
        };
        if (st === "final" && !rec.finalAt) rec.finalAt = t;
        if (st === "live") anyLive = true;
        const needSummary = st === "live" || (st === "final" && (t - (rec.lastSummaryAt || 0) > 10 * 60000 || !rec.lastSummaryAt) && t < (rec.finalAt || t) + 3 * 3600000) || (force && st !== "pre");
        if (needSummary) {
          try {
            const parsed = espn.parseSummary(await espn.getSummary(ev.espnId));
            const sides = [g.away, g.home];
            Object.keys(db.feed.players).forEach((k) => { if (sides.includes(k.split("|")[1])) delete db.feed.players[k]; });
            Object.assign(db.feed.players, parsed.players);
            sides.forEach((tm) => { if (parsed.dst[tm]) db.feed.dst[tm] = parsed.dst[tm]; });
            db.feed.warnings[g.id] = parsed.warnings;
            rec.lastSummaryAt = t;
            rec.fetches += 1;
          } catch (e) {
            db.feed.warnings[g.id] = [`Box score fetch failed: ${e.message}`];
          }
        }
        db.feed.games[g.id] = rec;
      }
      db.feed.lastOk = t; db.feed.lastErr = ""; db.feed.rev += 1;
      db.feed.nextPollAt = t + (anyLive ? 30000 : 60000);
      save();
      return { ok: true };
    } catch (e) {
      db.feed.lastErr = e.message; db.feed.lastErrAt = t; db.feed.nextPollAt = t + 60000; db.feed.rev += 1;
      save();
      return { error: e.message };
    } finally {
      feedState.busy = false;
    }
  }

  function effectiveStats(l) {
    const slate = L.slateFor(l.settings);
    const games = {};
    slate.forEach((g) => {
      const f = db.feed.games[g.id];
      const base = f ? { state: f.state, away: f.away, home: f.home, clock: f.clock } : {};
      games[g.id] = { ...base, ...(l.gameOverrides?.[g.id] || {}) };
    });
    const players = {};
    l.players.forEach((p) => {
      if (l.statOverrides?.[p.id]) { players[p.id] = l.statOverrides[p.id]; return; }
      const g = L.TEAM_GAME[p.team];
      const gs = g && games[g.id];
      if (!gs || !gs.state || gs.state === "pre") return;
      if (p.pos === "DST") { if (db.feed.dst[p.team]) players[p.id] = db.feed.dst[p.team]; }
      else players[p.id] = db.feed.players[`${L.normName(p.name)}|${p.team}`] || {};
    });
    return { games, players };
  }

  /* ---------------- helpers ---------------- */
  const getUser = (token) => {
    // Demo mode only: "as:<memberId>" lets one browser act as any member, including test players.
    if (opts.demo && token.startsWith("as:")) {
      const id = token.slice(3);
      for (const l of Object.values(db.leagues)) { const m = l.members.find((x) => x.id === id); if (m) return { id: m.id, name: m.name }; }
      return null;
    }
    return db.users[db.tokens[token]] || null;
  };
  const needComm = (l, u) => { if (l.commissionerId !== u.id) throw new HttpError(403, "Only the commissioner can do that."); };
  const allSetup = (l) => l.groups.every((g) => g.status === "setup");
  const findGroup = (l, gid) => { const g = l.groups.find((x) => x.id === gid); if (!g) throw bad("Group not found."); return g; };
  const pmap = (l) => { const m = {}; l.players.forEach((p) => (m[p.id] = p)); return m; };
  const allPickIds = (l) => new Set(l.groups.flatMap((g) => g.picks.map((k) => k.pid)));

  function setDeadline(l, g) {
    g.paused = false;
    g.pausedMs = null;
    g.deadline = l.settings.pickSeconds ? now() + l.settings.pickSeconds * 1000 : null;
  }

  function doPick(l, g, mid, pid, auto = false) {
    if (g.picks.some((k) => k.pid === pid)) throw bad("That player was just drafted in this group.");
    const pl = l.players.find((p) => p.id === pid);
    if (!pl) throw bad("Player not found.");
    if (!L.canFit(L.rosterPos(l, g, mid), pl.pos, l.settings.slots)) throw bad(`No open ${pl.pos} spot on that roster.`);
    g.picks.push({ n: g.pointer, mid, pid, t: now(), ...(auto ? { auto: true } : {}) });
    g.pointer = L.advance(l, g, g.pointer + 1);
    if (g.pointer < 0) { g.status = "done"; g.deadline = null; g.paused = false; }
    else setDeadline(l, g);
  }

  function sampleFor(p) {
    const r = (a, b) => Math.floor(a + Math.random() * (b - a + 1));
    if (p.pos === "QB") return { py: r(150, 380), pt: r(0, 4), int: r(0, 2), ry: r(0, 40), rt: r(0, 1) };
    if (p.pos === "RB") return { ry: r(20, 130), rt: r(0, 2), rec: r(0, 6), cy: r(0, 50) };
    if (p.pos === "K") return { fg39: r(0, 3), fg49: r(0, 2), fg50: r(0, 1), xp: r(0, 4), fm39: r(0, 1) };
    if (p.pos === "DST") return { sk: r(0, 5), di: r(0, 2), fr: r(0, 2), dt: r(0, 1), pa: r(3, 35), ya: r(150, 450) };
    return { rec: r(1, 9), cy: r(10, 120), ct: r(0, 2) };
  }

  /* ---------------- league state for clients ---------------- */
  function revOf(l) {
    const slate = L.slateFor(l.settings);
    const t = now();
    return `${l.rev}:${db.feed.rev}:${slate.filter((g) => t >= Date.parse(g.kickoff)).length}`;
  }

  function stateFor(l, uid) {
    const t = now();
    const gp = {};
    Object.entries(l.gp || {}).forEach(([mid, picks]) => {
      gp[mid] = {};
      Object.entries(picks).forEach(([gid, team]) => {
        const g = L.GAMES.find((x) => x.id === gid);
        gp[mid][gid] = mid === uid || (g && t >= Date.parse(g.kickoff)) ? team : "?";
      });
    });
    const { statOverrides, gameOverrides, gp: _gp, ...pub } = l;
    const out = {
      ok: true, rev: revOf(l), serverNow: t, me: uid,
      league: { ...pub, statOverrideIds: Object.keys(statOverrides || {}), gameOverrideIds: Object.keys(gameOverrides || {}) },
      stats: effectiveStats(l), gp,
      feed: { lastOk: db.feed.lastOk, lastErr: db.feed.lastErr, enabled: feedEnabled },
    };
    if (l.commissionerId === uid) {
      const warnings = [];
      L.slateFor(l.settings).forEach((g) => (db.feed.warnings[g.id] || []).forEach((w) => warnings.push(`${L.TEAMS[g.away]} at ${L.TEAMS[g.home]}: ${w}`)));
      const names = new Set(l.players.map((p) => `${L.normName(p.name)}|${p.team}`));
      const teams = new Set(L.teamsFor(l.settings));
      const unmatched = Object.entries(db.feed.players)
        .filter(([k, v]) => teams.has(k.split("|")[1]) && !names.has(k) && (v.rec || v.ry || v.py || v.fg39 || v.fg49 || v.fg50))
        .slice(0, 20).map(([k, v]) => ({ key: k, stats: v }));
      out.diag = { warnings, unmatched, games: db.feed.games };
    }
    return out;
  }

  /* ---------------- actions ---------------- */
  const A = {};

  A["settings.save"] = (l, u, a) => {
    needComm(l, u);
    if (!allSetup(l)) throw bad("Settings are locked once a draft starts.");
    const s = cleanSettings(a.settings, l.settings);
    s.max = Math.max(s.max, l.members.length);
    const pool = L.rebuildPool(l.players, s, new Set());
    const cap = L.capacity(pool, s.slots);
    const perGroup = Math.ceil(s.max / s.groupCount);
    if (perGroup > cap) throw bad(`That lineup supports ${cap} players per draft but you planned for ${perGroup}. Lower roster spots, add players or add groups.`);
    l.settings = s;
    l.players = pool;
    L.syncGroups(l);
  };
  A["settings.live"] = (l, u, a) => {
    needComm(l, u);
    const s = cleanSettings({ ...l.settings, ...a.settings, slots: l.settings.slots }, l.settings);
    l.settings.winPts = s.winPts;
    l.settings.pickSeconds = s.pickSeconds;
    l.settings.scoring = s.scoring;
  };

  A["groups.randomize"] = (l, u) => {
    needComm(l, u);
    if (!allSetup(l)) throw bad("Drafts have started. Reset them first to re-randomize.");
    L.dealGroups(l, L.shuffle(l.members.map((m) => m.id)));
  };
  A["groups.shuffle"] = (l, u, a) => {
    needComm(l, u);
    const g = findGroup(l, a.gid);
    if (g.status !== "setup") throw bad("That draft has already started.");
    g.order = L.shuffle(g.order);
  };
  A["groups.reorder"] = (l, u, a) => {
    needComm(l, u);
    const g = findGroup(l, a.gid);
    if (g.status !== "setup") throw bad("That draft has already started.");
    const i = g.order.indexOf(a.mid);
    const j = i + (a.dir < 0 ? -1 : 1);
    if (i < 0 || j < 0 || j >= g.order.length) return;
    [g.order[i], g.order[j]] = [g.order[j], g.order[i]];
  };
  A["groups.move"] = (l, u, a) => {
    needComm(l, u);
    const from = L.groupOf(l, a.mid);
    const to = findGroup(l, a.gid);
    if (!from || from.id === to.id) return;
    if (from.status !== "setup" || to.status !== "setup") throw bad("Players can't move once a draft has started.");
    from.order = from.order.filter((id) => id !== a.mid);
    to.order.push(a.mid);
  };
  A["member.remove"] = (l, u, a) => {
    needComm(l, u);
    const g = L.groupOf(l, a.mid);
    if (g && g.status !== "setup") throw bad("Players can't be removed once their draft has started.");
    if (a.mid === l.commissionerId) throw bad("The commissioner can't be removed.");
    l.members = l.members.filter((m) => m.id !== a.mid);
    delete l.gp[a.mid];
    L.syncGroups(l);
  };

  A["draft.start"] = (l, u, a) => {
    needComm(l, u);
    const targets = l.groups.filter((g) => g.status === "setup" && (a.gid === "all" || g.id === a.gid));
    if (!targets.length) throw bad("There's no draft to start.");
    const cap = L.capacity(l.players, l.settings.slots);
    targets.forEach((g) => {
      if (g.order.length < 2) throw bad(`${g.name} needs at least 2 players.`);
      if (g.order.length > cap) throw bad(`${g.name} has ${g.order.length} players but the pool supports ${cap} with this lineup.`);
    });
    targets.forEach((g) => {
      g.picks = [];
      g.status = "drafting";
      g.pointer = L.advance(l, g, 0);
      if (g.pointer < 0) g.status = "done"; else setDeadline(l, g);
    });
  };
  A["draft.pick"] = (l, u, a) => {
    const g = findGroup(l, a.gid);
    if (g.status !== "drafting") throw bad("That draft is not running.");
    if (g.paused) throw bad("The draft is paused.");
    const mid = L.seqMember(g.order, g.pointer);
    if (a.expect && a.expect !== mid) throw bad("The pick changed. Someone else just picked.");
    if (u.id !== mid && u.id !== l.commissionerId) throw new HttpError(403, "It's not your pick.");
    doPick(l, g, mid, a.pid);
  };
  A["draft.pause"] = (l, u, a) => {
    needComm(l, u);
    const g = findGroup(l, a.gid);
    if (g.status !== "drafting" || g.paused) return;
    g.paused = true;
    g.pausedMs = g.deadline ? Math.max(0, g.deadline - now()) : null;
    g.deadline = null;
  };
  A["draft.resume"] = (l, u, a) => {
    needComm(l, u);
    const g = findGroup(l, a.gid);
    if (g.status !== "drafting" || !g.paused) return;
    g.paused = false;
    g.deadline = l.settings.pickSeconds ? now() + (g.pausedMs ?? l.settings.pickSeconds * 1000) : null;
    g.pausedMs = null;
  };
  A["draft.reset"] = (l, u) => {
    needComm(l, u);
    l.groups.forEach((g) => { g.picks = []; g.pointer = -1; g.status = "setup"; g.deadline = null; g.paused = false; g.pausedMs = null; });
  };

  A["pool.add"] = (l, u, a) => {
    needComm(l, u);
    const name = String(a.name || "").trim().slice(0, 40);
    if (!name || !L.TEAMS[a.team] || !L.POSITIONS.includes(a.pos)) throw bad("Enter a name, team and position.");
    const id = L.slug(`${name}-${a.team}`);
    if (l.players.some((p) => p.id === id)) throw bad("That player is already in the pool.");
    l.players.push({ id, name, team: a.team, pos: a.pos, rank: 999, custom: true });
  };
  A["pool.remove"] = (l, u, a) => {
    needComm(l, u);
    if (allPickIds(l).has(a.pid)) throw bad("Drafted players can't be removed.");
    l.players = l.players.filter((p) => p.id !== a.pid);
  };

  A["proj.import"] = (l, u, a) => {
    needComm(l, u);
    const { updates, unmatched } = L.matchProjections(a.text || "", l.players);
    const n = Object.keys(updates).length;
    if (!n) throw bad("No players matched. Use one player per line: name, then projected points.");
    l.players.forEach((p) => { if (updates[p.id] !== undefined) p.proj = updates[p.id]; });
    l.projMeta = { at: now(), source: "pasted from ESPN" };
    return { message: `Updated ${n} projections.${unmatched.length ? ` ${unmatched.length} line(s) didn't match: ${unmatched.slice(0, 4).join("; ")}` : ""}` };
  };
  A["proj.fetch"] = async (l, u) => {
    needComm(l, u);
    const rows = await espn.fetchProjections(SEASON, NFL_WEEK);
    if (!rows.length) throw bad("ESPN returned no projections. Paste them in instead.");
    const idx = {};
    rows.forEach((r) => { idx[r.pos === "DST" ? `dst|${r.team}` : `${L.normName(r.name)}|${r.team}`] = r.proj; });
    let n = 0;
    l.players.forEach((p) => {
      const v = idx[p.pos === "DST" ? `dst|${p.team}` : `${L.normName(p.name)}|${p.team}`];
      if (v !== undefined) { p.proj = v; n++; }
    });
    if (!n) throw bad("No ESPN projections matched this pool. Paste them in instead.");
    l.projMeta = { at: now(), source: "ESPN fantasy projections, Week 12" };
    return { message: `Loaded ${n} of ${l.players.length} projections from ESPN.` };
  };

  A["stats.set"] = (l, u, a) => {
    needComm(l, u);
    if (!l.players.some((p) => p.id === a.pid)) throw bad("Player not found.");
    l.statOverrides ||= {};
    if (a.stats === null) delete l.statOverrides[a.pid];
    else {
      const clean = {};
      Object.entries(a.stats || {}).forEach(([k, v]) => { const n = Number(v); if (Number.isFinite(n)) clean[k] = n; });
      l.statOverrides[a.pid] = clean;
    }
  };
  A["game.set"] = (l, u, a) => {
    needComm(l, u);
    if (!L.slateFor(l.settings).some((g) => g.id === a.gid)) throw bad("Game not in this league's slate.");
    l.gameOverrides ||= {};
    if (a.fields === null) { delete l.gameOverrides[a.gid]; return; }
    const cur = l.gameOverrides[a.gid] || {};
    const f = a.fields || {};
    if (["pre", "live", "final"].includes(f.state)) cur.state = f.state;
    ["away", "home"].forEach((k) => { if (k in f) cur[k] = f[k] === null || f[k] === "" ? null : Number(f[k]); });
    if ("clock" in f) cur.clock = String(f.clock || "").slice(0, 20);
    l.gameOverrides[a.gid] = cur;
  };

  A["pick.set"] = (l, u, a) => {
    const g = L.slateFor(l.settings).find((x) => x.id === a.gid);
    if (!g) throw bad("Game not in this league's slate.");
    if (![g.away, g.home].includes(a.team)) throw bad("Pick one of the two teams.");
    let mid = u.id;
    if (a.mid && a.mid !== u.id) {
      needComm(l, u);
      const m = l.members.find((x) => x.id === a.mid);
      if (!m?.bot) throw bad("You can only pick for test players.");
      mid = a.mid;
    }
    if (!l.members.some((m) => m.id === mid)) throw new HttpError(403, "Join the league first.");
    if (now() >= Date.parse(g.kickoff)) throw bad("That game has kicked off. Picks are locked.");
    l.gp[mid] = { ...(l.gp[mid] || {}), [a.gid]: a.team };
  };

  A["feed.refresh"] = async (l, u) => {
    if (!feedEnabled) throw bad("The live feed is turned off on this server.");
    if (now() - (db.feed.lastManualAt || 0) < 15000) throw bad("Scores were just refreshed. Try again in a few seconds.");
    db.feed.lastManualAt = now();
    const r = await pollFeed(true);
    if (r.error) throw bad(`ESPN feed error: ${r.error}`);
    return { message: "Scores refreshed." };
  };
  A["feed.check"] = async (l, u, a) => {
    needComm(l, u);
    const date = String(a.date || "").replace(/\D/g, "");
    if (!/^\d{8}$/.test(date)) throw bad("Enter a date like 2026-11-15.");
    const events = await espn.getScoreboard(date);
    const games = [];
    for (const ev of events.slice(0, 16)) {
      const entry = { teams: `${ev.away.abbr} at ${ev.home.abbr}`, score: `${ev.away.score ?? "-"} to ${ev.home.score ?? "-"}`, state: ev.state, players: 0, sample: [], dst: [], warnings: [] };
      if (ev.state !== "pre") {
        try {
          const parsed = espn.parseSummary(await espn.getSummary(ev.espnId));
          const rows = Object.entries(parsed.players);
          entry.players = rows.length;
          entry.sample = rows.slice(0, 40).map(([k, v]) => `${k.replace("|", " ")}: ${JSON.stringify(v)}`);
          entry.dst = Object.entries(parsed.dst).map(([k, v]) => `${k} D/ST: ${JSON.stringify(v)}`);
          entry.warnings = parsed.warnings;
        } catch (e) { entry.warnings = [`Box score fetch failed: ${e.message}`]; }
      }
      games.push(entry);
    }
    return { games };
  };

  A["history.save"] = (l, u) => {
    needComm(l, u);
    if (!l.groups.every((g) => g.picks.length > 0)) throw bad("Nothing to save yet. Finish the drafts first.");
    const stats = effectiveStats(l);
    const st = L.computeStandings(l, stats, l.gp);
    const slate = L.slateFor(l.settings);
    const entry = {
      year: SEASON, savedAt: now(),
      complete: slate.every((g) => stats.games[g.id]?.state === "final"),
      leagueName: l.name, scoring: l.settings.scoring, winPts: l.settings.winPts,
      winner: st.all[0] ? { name: st.all[0].m.name, group: st.all[0].gid, total: st.all[0].total } : null,
      standings: st.all.map((t, i) => ({ rank: i + 1, name: t.m.name, group: t.gid, total: t.total, playerPts: t.playerPts, pickPts: t.pickPts })),
      groupWinners: l.groups.map((g) => { const t = st.byGroup[g.id]?.[0]; return t ? { group: g.id, name: t.m.name, total: t.total } : null; }).filter(Boolean),
    };
    l.history = (l.history || []).filter((h) => h.year !== SEASON);
    l.history.unshift(entry);
    return { message: `Saved the ${SEASON} season to history.` };
  };

  A["league.delete"] = (l, u) => {
    needComm(l, u);
    delete db.leagues[l.code];
    return { deleted: true };
  };

  /* ---- testing tools ---- */
  A["test.addBot"] = (l, u, a) => {
    needComm(l, u);
    const name = String(a.name || "").trim().slice(0, 24);
    if (!name) throw bad("Enter a name for the test player.");
    if (!allSetup(l)) throw bad("Test players can only be added before drafting.");
    if (l.members.length >= l.settings.max) throw bad("League is full. Raise max players in Settings first.");
    l.members.push({ id: `bot-${rnd(4)}`, name, bot: true });
    L.syncGroups(l);
  };
  A["test.fillBots"] = (l, u) => {
    needComm(l, u);
    if (!allSetup(l)) throw bad("Test players can only be added before drafting.");
    let i = l.members.filter((m) => m.bot).length;
    while (l.members.length < l.settings.max) { i++; l.members.push({ id: `bot-${rnd(4)}`, name: `Test ${i}`, bot: true }); }
    L.syncGroups(l);
  };
  A["test.autoDraft"] = (l, u, a) => {
    needComm(l, u);
    const g = findGroup(l, a.gid);
    if (g.status !== "drafting") throw bad("That draft isn't running.");
    let guard = 0;
    while (g.status === "drafting" && guard++ < 2000) {
      const mid = L.seqMember(g.order, g.pointer);
      const pl = L.bestAvailable(l, g, mid);
      if (!pl) break;
      doPick(l, g, mid, pl.id, true);
    }
  };
  A["test.sample"] = (l, u) => {
    needComm(l, u);
    l.statOverrides ||= {};
    const pm = pmap(l);
    allPickIds(l).forEach((pid) => { if (pm[pid]) l.statOverrides[pid] = sampleFor(pm[pid]); });
    l.gameOverrides ||= {};
    L.slateFor(l.settings).forEach((g) => {
      const x = 10 + Math.floor(Math.random() * 29);
      let y = 10 + Math.floor(Math.random() * 29);
      if (x === y) y += 3;
      l.gameOverrides[g.id] = { state: "final", away: x, home: y, clock: "" };
    });
    l.members.filter((m) => m.bot).forEach((m) => {
      l.gp[m.id] = {};
      L.slateFor(l.settings).forEach((g) => { l.gp[m.id][g.id] = Math.random() < 0.5 ? g.away : g.home; });
    });
  };
  A["test.clear"] = (l, u) => {
    needComm(l, u);
    l.statOverrides = {};
    l.gameOverrides = {};
  };

  /* ---------------- request handling ---------------- */
  const leagueFor = (code) => {
    const l = db.leagues[String(code || "").toUpperCase()];
    if (!l) throw new HttpError(404, "No league found with that code.");
    return l;
  };

  async function route(req) {
    const p = req.path;
    const search = req.search instanceof URLSearchParams ? req.search : new URLSearchParams(req.search || "");
    const user = getUser(req.token || "");
    const method = req.method;
    const json = (_res, status, body) => ({ status, body });
    const res = null;
    const readBody = async () => req.body || {};

    if (p === "/api/health") return json(res, 200, { ok: true, time: now(), feed: { enabled: feedEnabled, lastOk: db.feed.lastOk, lastErr: db.feed.lastErr } });

    if (p === "/api/identify" && method === "POST") {
      const body = await readBody();
      const name = String(body.name || "").trim().slice(0, 24);
      if (!name) throw bad("Enter a name.");
      let u = user;
      if (u) u.name = name;
      else {
        u = { id: `u_${rnd(5)}`, name, createdAt: now() };
        const tk = rnd(18);
        db.users[u.id] = u;
        db.tokens[tk] = u.id;
        u.token = tk;
      }
      // keep member display names in sync
      Object.values(db.leagues).forEach((l) => l.members.forEach((m) => { if (m.id === u.id) m.name = name; }));
      save();
      return json(res, 200, { ok: true, token: u.token || token, user: { id: u.id, name: u.name } });
    }

    if (!user) throw new HttpError(401, "Please enter your name first.");

    if (p === "/api/me" && method === "GET") {
      const leagues = Object.values(db.leagues).filter((l) => l.members.some((m) => m.id === user.id))
        .map((l) => ({ code: l.code, name: l.name, role: l.commissionerId === user.id ? "commissioner" : "player" }));
      return json(res, 200, { ok: true, user: { id: user.id, name: user.name }, leagues });
    }

    if (p === "/api/leagues" && method === "POST") {
      const body = await readBody();
      const name = String(body.name || "").trim().slice(0, 40);
      if (!name) throw bad("Give your league a name.");
      const settings = cleanSettings(body.settings, L.DEFAULT_SETTINGS);
      const players = L.seedPlayers(L.teamsFor(settings));
      const cap = L.capacity(players, settings.slots);
      const perGroup = Math.ceil(settings.max / settings.groupCount);
      if (perGroup > cap) throw bad(`This lineup supports up to ${cap} players per draft. Lower roster spots or add groups.`);
      let code = makeCode();
      while (db.leagues[code]) code = makeCode();
      const league = {
        code, name, rev: 1, createdAt: now(), commissionerId: user.id, status: "lobby", settings,
        members: [{ id: user.id, name: user.name }], groups: null, players, projMeta: null,
        statOverrides: {}, gameOverrides: {}, gp: {}, history: [],
      };
      L.syncGroups(league);
      db.leagues[code] = league;
      save();
      return json(res, 200, { ok: true, code });
    }

    const m = p.match(/^\/api\/leagues\/([A-Za-z0-9]{4,8})(?:\/(join|action|preview))?$/);
    if (m) {
      const l = leagueFor(m[1]);
      const sub = m[2];

      if (sub === "preview" && method === "GET") {
        return json(res, 200, { ok: true, name: l.name, players: l.members.length, max: l.settings.max, status: l.status });
      }
      if (sub === "join" && method === "POST") {
        if (!l.members.some((x) => x.id === user.id)) {
          if (deriveStatusSafe(l) !== "lobby") throw bad("That league has already started drafting.");
          if (l.members.length >= l.settings.max) throw bad("That league is full.");
          l.members.push({ id: user.id, name: user.name });
          L.syncGroups(l);
          l.rev++; save();
        }
        return json(res, 200, { ok: true, code: l.code, name: l.name });
      }
      if (!l.members.some((x) => x.id === user.id)) throw new HttpError(403, "Join this league with its code first.");

      if (!sub && method === "GET") {
        if (search.get("rev") === revOf(l)) return json(res, 200, { ok: true, unchanged: true, serverNow: now() });
        return json(res, 200, stateFor(l, user.id));
      }
      if (sub === "action" && method === "POST") {
        const body = await readBody();
        const fn = A[body.type];
        if (!fn) throw bad("Unknown action.");
        const result = (await fn(l, user, body)) || {};
        if (result.deleted) { save(); return json(res, 200, { ok: true, deleted: true }); }
        l.status = L.deriveStatus(l);
        l.rev++;
        save();
        return json(res, 200, { ...stateFor(l, user.id), result });
      }
    }
    throw new HttpError(404, "Not found.");
  }

  async function handle(req) {
    try {
      return await route(req);
    } catch (e) {
      const status = e.status || 500;
      if (status === 500) console.error(e);
      return { status, body: { ok: false, error: status === 500 ? "Something went wrong on the server." : e.message } };
    }
  }
  const deriveStatusSafe = (l) => L.deriveStatus(l);

  /* ---------------- ticking: pick timers and feed ---------------- */
  function tickDrafts() {
    const t = now();
    let changed = false;
    Object.values(db.leagues).forEach((l) => {
      l.groups.forEach((g) => {
        if (g.status !== "drafting" || g.paused || !g.deadline || t < g.deadline) return;
        try {
          const mid = L.seqMember(g.order, g.pointer);
          const pl = L.bestAvailable(l, g, mid);
          if (pl) doPick(l, g, mid, pl.id, true);
          else { g.pointer = L.advance(l, g, g.pointer + 1); if (g.pointer < 0) { g.status = "done"; g.deadline = null; } else setDeadline(l, g); }
          l.status = L.deriveStatus(l);
          l.rev++;
          changed = true;
        } catch (e) { console.error("auto-pick failed", e.message); g.deadline = t + 5000; }
      });
    });
    if (changed) save();
  }

  function startTimers() {
    return [setInterval(tickDrafts, 1000), setInterval(() => { pollFeed(false).catch(() => {}); }, 5000)];
  }

  return { handle, startTimers, db: () => db, tickDrafts, pollFeed, effectiveStats, saveNow };
}
