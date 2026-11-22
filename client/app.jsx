import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { createRoot } from "react-dom/client";
import * as L from "../shared/logic.mjs";

const { TEAMS, POSITIONS } = L;

/* ------------------------------------------------------------------ */
/*  API helpers                                                        */
/* ------------------------------------------------------------------ */

// Storage can be blocked (for example inside a sandboxed frame), so fall back to memory.
const store = (() => {
  try { const k = "__tb"; localStorage.setItem(k, "1"); localStorage.removeItem(k); return localStorage; }
  catch (e) { const m = {}; return { getItem: (k) => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); } }; }
})();
const DEMO = typeof window !== "undefined" && !!window.__TB_DEMO__;
const ORIGIN = (() => { try { return location.origin && location.origin !== "null" ? location.origin : ""; } catch (e) { return ""; } })();
let TOKEN = store.getItem("tb_token") || "";
let SKEW = 0; // server time minus browser time
const setToken = (t, persist = true) => { TOKEN = t; if (persist) { store.setItem("tb_token", t); try { window.__TB_SAVE_TOKEN__ && window.__TB_SAVE_TOKEN__(t); } catch (e) { /* ignore */ } } };

// In-app dialogs (the browser's confirm and prompt don't work in every environment).
const ask = (message) => new Promise((resolve) => window.dispatchEvent(new CustomEvent("tb-dialog", { detail: { type: "confirm", message, resolve } })));
const askText = (message, value) => new Promise((resolve) => window.dispatchEvent(new CustomEvent("tb-dialog", { detail: { type: "prompt", message, value, resolve } })));
const nowMs = () => Date.now() + SKEW;

async function api(path, body) {
  let res;
  try {
    res = await fetch(path, {
      method: body !== undefined ? "POST" : "GET",
      headers: { "Content-Type": "application/json", ...(TOKEN ? { Authorization: `Bearer ${TOKEN}` } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch (e) {
    throw Object.assign(new Error("Can't reach the server. Check your connection."), { status: 0 });
  }
  let j = {};
  try { j = await res.json(); } catch (e) { /* ignore */ }
  if (!res.ok || j.ok === false) throw Object.assign(new Error(j.error || "Request failed."), { status: res.status });
  if (j.serverNow) SKEW = j.serverNow - Date.now();
  return j;
}

const fmtPts = (n) => (Math.round(n * 10) / 10).toFixed(1);
const fmtTime = (ms) => new Date(ms).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
function fmtCountdown(ms) {
  const m = Math.max(0, Math.floor(ms / 60000));
  const d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), mm = m % 60;
  if (d > 0) return `${d}d ${h}h ${mm}m`;
  if (h > 0) return `${h}h ${mm}m`;
  return `${mm}m`;
}
function useTicker(ms) {
  const [, setN] = useState(0);
  useEffect(() => { const t = setInterval(() => setN((x) => x + 1), ms); return () => clearInterval(t); }, [ms]);
}
async function copyText(text) {
  try { if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(text); return true; } } catch (e) { /* fall through */ }
  try {
    const ta = document.createElement("textarea");
    ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0";
    document.body.appendChild(ta); ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch (e) { return false; }
}

const parseHashStr = (h) => {
  const m = String(h || "").match(/^#\/(league|join)\/([A-Za-z0-9]+)/);
  return m ? { name: m[1], code: m[2].toUpperCase() } : { name: "home" };
};
let ROUTE = (() => { try { return parseHashStr(location.hash); } catch (e) { return { name: "home" }; } })();
const go = (hash) => {
  ROUTE = parseHashStr(hash);
  try { location.hash = hash; } catch (e) { /* ignore */ }
  window.dispatchEvent(new Event("tb-route"));
};

/* ------------------------------------------------------------------ */
/*  Small components                                                   */
/* ------------------------------------------------------------------ */

function Scoreboard({ slate, games }) {
  useTicker(30000);
  return (
    <div className="board" role="list" aria-label="Games">
      {slate.map((g) => {
        const gs = games?.[g.id] || {};
        const k = Date.parse(g.kickoff);
        const t = nowMs();
        let label, live = false;
        if (gs.state === "final") label = "Final";
        else if (gs.state === "live") { label = gs.clock || "In progress"; live = true; }
        else if (t < k) label = `Kickoff in ${fmtCountdown(k - t)}`;
        else { label = "Waiting for score"; live = true; }
        const has = gs.away !== undefined && gs.away !== null;
        return (
          <div className={`tile${live ? " live" : ""}`} key={g.id} role="listitem">
            <div className="tr"><span className="abbr">{TEAMS[g.away]}</span><span className="sc">{has ? gs.away : "-"}</span></div>
            <div className="tr"><span className="abbr">{TEAMS[g.home]}</span><span className="sc">{has ? gs.home : "-"}</span></div>
            <div className="foot"><b>{label}</b><br />{g.dayLabel.split(",")[0]} {g.time} on {g.net}</div>
          </div>
        );
      })}
    </div>
  );
}

function Stepper({ label, value, min, max, onChange }) {
  return (
    <div className="row" style={{ justifyContent: "space-between" }}>
      <span style={{ fontWeight: 600 }}>{label}</span>
      <div className="stepper">
        <button type="button" aria-label={`Fewer ${label}`} onClick={() => onChange(Math.max(min, value - 1))}>-</button>
        <span aria-live="polite">{value}</span>
        <button type="button" aria-label={`More ${label}`} onClick={() => onChange(Math.min(max, value + 1))}>+</button>
      </div>
    </div>
  );
}

function SettingsForm({ s, onChange, pool }) {
  const players = pool || L.seedPlayers(L.teamsFor(s));
  const cap = L.capacity(players, s.slots);
  const gc = s.groupCount || 1;
  const perGroup = Math.ceil(s.max / gc);
  const setSlot = (k, v) => onChange({ ...s, slots: { ...s.slots, [k]: v } });
  return (
    <div className="stack">
      <div className="fgrid" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))" }}>
        <div>
          <label className="f" htmlFor="sf-max">Max players</label>
          <select id="sf-max" value={s.max} onChange={(e) => onChange({ ...s, max: Number(e.target.value) })}>
            {Array.from({ length: 15 }, (_, i) => i + 2).map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </div>
        <div>
          <label className="f" htmlFor="sf-gc">Drafts</label>
          <select id="sf-gc" value={gc} onChange={(e) => onChange({ ...s, groupCount: Number(e.target.value) })}>
            <option value={1}>1 draft</option><option value={2}>2 groups</option><option value={3}>3 groups</option><option value={4}>4 groups</option>
          </select>
        </div>
        <div>
          <label className="f" htmlFor="sf-sc">Scoring</label>
          <select id="sf-sc" value={s.scoring} onChange={(e) => onChange({ ...s, scoring: e.target.value })}>
            <option value="ppr">Full PPR</option><option value="half">Half PPR</option><option value="std">Standard</option>
          </select>
        </div>
        <div>
          <label className="f" htmlFor="sf-ps">Pick timer</label>
          <select id="sf-ps" value={s.pickSeconds} onChange={(e) => onChange({ ...s, pickSeconds: Number(e.target.value) })}>
            {[0, 30, 45, 60, 90, 120, 180, 300].map((n) => <option key={n} value={n}>{n === 0 ? "Off" : `${n} sec`}</option>)}
          </select>
        </div>
      </div>
      <div>
        <div className="h3">Games</div>
        <div className="stack small">
          <div>Thursday: Bears at Lions, Eagles at Cowboys, Chiefs at Bills (always on)</div>
          <label className="row" style={{ cursor: "pointer" }}><input type="checkbox" checked={!!s.includeWed} onChange={(e) => onChange({ ...s, includeWed: e.target.checked })} /> Wednesday night: Packers at Rams</label>
          <label className="row" style={{ cursor: "pointer" }}><input type="checkbox" checked={!!s.includeFri} onChange={(e) => onChange({ ...s, includeFri: e.target.checked })} /> Black Friday: Broncos at Steelers</label>
        </div>
      </div>
      <div>
        <div className="h3">Roster spots per player</div>
        <div className="stack" style={{ maxWidth: 320 }}>
          <Stepper label="QB" value={s.slots.QB} min={0} max={1} onChange={(v) => setSlot("QB", v)} />
          <Stepper label="RB" value={s.slots.RB} min={0} max={3} onChange={(v) => setSlot("RB", v)} />
          <Stepper label="WR" value={s.slots.WR} min={0} max={4} onChange={(v) => setSlot("WR", v)} />
          <Stepper label="TE" value={s.slots.TE} min={0} max={2} onChange={(v) => setSlot("TE", v)} />
          <Stepper label="Flex (RB, WR or TE)" value={s.slots.FLEX} min={0} max={3} onChange={(v) => setSlot("FLEX", v)} />
          <Stepper label="Kicker" value={s.slots.K} min={0} max={1} onChange={(v) => setSlot("K", v)} />
          <Stepper label="Defense" value={s.slots.DST} min={0} max={1} onChange={(v) => setSlot("DST", v)} />
        </div>
      </div>
      <div style={{ maxWidth: 320 }}>
        <Stepper label="Points per correct winner pick" value={s.winPts} min={0} max={50} onChange={(v) => onChange({ ...s, winPts: v })} />
      </div>
      <p className="small muted" style={{ margin: 0 }}>
        {L.slotTotal(s.slots)} picks each. {gc > 1 ? "Every group drafts from the same full player pool, and the overall winner is the top score across all groups. " : ""}
        This lineup supports up to <b style={{ color: "var(--ink)" }}>{cap}</b> players per draft; you're planning for {perGroup}.
        {perGroup > cap && <span className="warn"> Lower the roster spots or add groups before drafting.</span>}
      </p>
    </div>
  );
}

function NameForm({ onDone, toast, title = "What should your league call you?" }) {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    if (!name.trim()) return toast("Enter a name first.", true);
    setBusy(true);
    try {
      const j = await api("/api/identify", { name: name.trim() });
      setToken(j.token);
      onDone(j.user);
    } catch (e) { toast(e.message, true); }
    setBusy(false);
  };
  return (
    <section className="panel" aria-labelledby="who">
      <h2 className="h2" id="who">{title}</h2>
      <div className="row">
        <div className="grow" style={{ minWidth: 200 }}>
          <label className="f" htmlFor="nm">Your name</label>
          <input id="nm" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && submit()} maxLength={24} placeholder="Uncle Rick" />
        </div>
        <button className="btn" style={{ alignSelf: "flex-end" }} disabled={busy} onClick={submit}>Continue</button>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/*  Home and join                                                      */
/* ------------------------------------------------------------------ */

function Hero() {
  useTicker(30000);
  const first = Date.parse(L.THURSDAY_SLATE[0].kickoff);
  const t = nowMs();
  return (
    <header className="hero">
      <h1 className="title slab">Turkey Bowl</h1>
      <p>Fantasy football for the Thanksgiving games. Start a league, send friends the link, split into groups, draft live, and watch the scores come in.</p>
      <div className="count">
        <span className="slab">{t < first ? fmtCountdown(first - t) : "Game day"}</span>
        <span className="muted">{t < first ? "until the first Thursday kickoff" : "Thursday, Nov 26"}</span>
      </div>
    </header>
  );
}

function Home({ me, setMe, leagues, toast, reloadMe }) {
  const [mode, setMode] = useState(null);
  const [lname, setLname] = useState("");
  const [settings, setSettings] = useState(L.DEFAULT_SETTINGS);
  const [joinCode, setJoinCode] = useState("");
  const [busy, setBusy] = useState(false);

  const create = async () => {
    if (!lname.trim()) return toast("Give your league a name.", true);
    setBusy(true);
    try {
      const j = await api("/api/leagues", { name: lname.trim(), settings });
      await reloadMe();
      go(`#/league/${j.code}`);
    } catch (e) { toast(e.message, true); }
    setBusy(false);
  };
  const join = () => {
    const c = joinCode.trim().toUpperCase();
    if (c.length < 4) return toast("Enter the 5-character league code.", true);
    go(`#/join/${c}`);
  };

  return (
    <div className="wrap">
      <Hero />
      <Scoreboard slate={L.THURSDAY_SLATE} games={{}} />
      <div className="stack" style={{ marginTop: 28 }}>
        {!me ? (
          <NameForm onDone={(u) => { setMe(u); reloadMe(); }} toast={toast} />
        ) : (
          <>
            <section className="panel">
              <div className="row" style={{ justifyContent: "space-between" }}>
                <div>Playing as <b>{me.name}</b></div>
                <button className="btn ghost sm" onClick={async () => {
                  const n = await askText("New display name", me.name);
                  if (n && n.trim()) { try { const j = await api("/api/identify", { name: n.trim() }); setMe(j.user); } catch (e) { toast(e.message, true); } }
                }}>Change name</button>
              </div>
            </section>
            <div className="row">
              <button className="btn" onClick={() => setMode(mode === "create" ? null : "create")} aria-expanded={mode === "create"}>Create a league</button>
              <button className="btn ghost" onClick={() => setMode(mode === "join" ? null : "join")} aria-expanded={mode === "join"}>Join with a code</button>
            </div>
            {mode === "create" && (
              <section className="panel stack" aria-label="Create a league">
                <div>
                  <label className="f" htmlFor="ln">League name</label>
                  <input id="ln" value={lname} onChange={(e) => setLname(e.target.value)} maxLength={40} placeholder="The Gravy Train Invitational" />
                </div>
                <SettingsForm s={settings} onChange={setSettings} />
                <div><button className="btn" disabled={busy} onClick={create}>{busy ? "Creating..." : "Create league"}</button></div>
              </section>
            )}
            {mode === "join" && (
              <section className="panel" aria-label="Join a league">
                <label className="f" htmlFor="jc">League code</label>
                <div className="row">
                  <input id="jc" className="codein" style={{ maxWidth: 220 }} value={joinCode} onChange={(e) => setJoinCode(e.target.value.toUpperCase())} onKeyDown={(e) => e.key === "Enter" && join()} maxLength={5} placeholder="K7M2Q" />
                  <button className="btn" onClick={join}>Join league</button>
                </div>
              </section>
            )}
            {leagues.length > 0 && (
              <section className="panel flush" aria-label="Your leagues">
                <div style={{ padding: "14px 16px 6px" }} className="h3">Your leagues</div>
                <div className="divide">
                  {leagues.map((l) => (
                    <button key={l.code} onClick={() => go(`#/league/${l.code}`)} className="btn ghost" style={{ width: "100%", borderRadius: 0, border: 0, justifyContent: "space-between", display: "flex", padding: "14px 16px" }}>
                      <span>{l.name}</span><span className="muted">{l.code}</span>
                    </button>
                  ))}
                </div>
              </section>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function JoinFlow({ code, me, setMe, toast, reloadMe }) {
  const [preview, setPreview] = useState(null);
  const [err, setErr] = useState("");
  const joined = useRef(false);

  useEffect(() => {
    if (!me) return;
    if (joined.current) return;
    joined.current = true;
    (async () => {
      try {
        await api(`/api/leagues/${code}/join`, {});
        await reloadMe();
        go(`#/league/${code}`);
      } catch (e) { setErr(e.message); }
    })();
  }, [me, code]); // eslint-disable-line

  useEffect(() => {
    api(`/api/leagues/${code}/preview`).then(setPreview).catch(() => {});
  }, [code, me]);

  return (
    <div className="wrap">
      <Hero />
      <div className="stack">
        {preview && <section className="panel"><b>{preview.name}</b><div className="muted small">{preview.players} of {preview.max} players have joined</div></section>}
        {err && <section className="panel"><div className="warn"><b>{err}</b></div><div className="row" style={{ marginTop: 12 }}><button className="btn" onClick={() => go("#/")}>Back to home</button></div></section>}
        {!me && <NameForm title="Enter your name to join" onDone={(u) => { setMe(u); }} toast={toast} />}
        {me && !err && <p className="muted">Joining...</p>}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  League                                                             */
/* ------------------------------------------------------------------ */

function StatModal({ player, current, overridden, onSave, onReset, onClose }) {
  const fields = L.STAT_FIELDS[player.pos];
  const [vals, setVals] = useState(() => { const v = {}; fields.forEach(([k]) => (v[k] = current?.[k] ?? "")); return v; });
  return (
    <div className="scrim" role="dialog" aria-modal="true" aria-label={`Edit stats for ${player.name}`} onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h3 className="h2" style={{ marginBottom: 4 }}>{player.name}</h3>
        <p className="muted small" style={{ marginTop: 0 }}>{player.team} {player.pos}. Leave a field blank for zero. Saving locks this player's stats against feed updates.</p>
        <div className="fgrid">
          {fields.map(([k, label]) => (
            <div key={k}>
              <label className="f" htmlFor={`st-${k}`}>{label}</label>
              <input id={`st-${k}`} type="number" inputMode="numeric" value={vals[k]} onChange={(e) => setVals({ ...vals, [k]: e.target.value })} />
            </div>
          ))}
        </div>
        <div className="row" style={{ marginTop: 18, justifyContent: "flex-end" }}>
          {overridden && <button className="btn ghost" onClick={onReset}>Go back to feed</button>}
          <button className="btn ghost" onClick={onClose}>Cancel</button>
          <button className="btn" onClick={() => { const out = {}; Object.entries(vals).forEach(([k, v]) => { if (v !== "" && v !== null) out[k] = Number(v); }); onSave(out); }}>Save stats</button>
        </div>
      </div>
    </div>
  );
}

function PickClock({ group, settings, myTurn, name, round, isComm, onPause, onResume }) {
  useTicker(250);
  const total = (settings.pickSeconds || 0) * 1000;
  let remaining = null;
  if (group.paused) remaining = group.pausedMs;
  else if (group.deadline) remaining = Math.max(0, group.deadline - nowMs());
  const secs = remaining === null ? null : Math.ceil(remaining / 1000);
  const pct = remaining !== null && total ? Math.min(100, (remaining / total) * 100) : 0;
  const low = !group.paused && secs !== null && secs <= 10;
  return (
    <div className={`clock${myTurn ? " me" : ""}${low ? " low" : ""}`} aria-live="polite">
      <div className="row" style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
        <div>
          <div className="slab" style={{ fontSize: 24 }}>{group.paused ? "Draft paused" : myTurn ? "You're on the clock" : `${name} is on the clock`}</div>
          <div className="muted small">{round} {myTurn ? "Choose a player below." : isComm ? "As commissioner, you can pick for them." : "Waiting for their pick."} If time runs out, the best available player is picked.</div>
        </div>
        <div style={{ textAlign: "right" }}>
          {secs !== null && <div className="big" aria-label={`${secs} seconds left`}>{secs}s</div>}
          {isComm && (group.paused
            ? <button className="btn sm" style={{ marginTop: 8 }} onClick={onResume}>Resume</button>
            : <button className="btn ghost sm" style={{ marginTop: 8 }} onClick={onPause}>Pause</button>)}
        </div>
      </div>
      {total > 0 && <div className="bar" aria-hidden="true"><i style={{ width: `${pct}%` }} /></div>}
    </div>
  );
}

function FeedPanel({ league, feed, diag, act }) {
  const [date, setDate] = useState("2026-11-15");
  const [res, setRes] = useState(null);
  const [busy, setBusy] = useState(false);
  const check = async () => {
    setBusy(true);
    const j = await act("feed.check", { date });
    setBusy(false);
    if (j?.result?.games) setRes(j.result.games);
  };
  return (
    <section className="panel stack" aria-label="Stats feed">
      <h2 className="h2" style={{ margin: 0 }}>Live stats feed</h2>
      <p className="muted small" style={{ margin: 0 }}>
        The server pulls scores and box scores from ESPN every 30 to 60 seconds during games and re-checks finals for stat corrections. You can fix any player or game by hand, and your edits are never overwritten.
      </p>
      <div className="small">
        <span className={`dot${feed.lastErr ? " off" : ""}`} aria-hidden="true"></span>
        {!feed.enabled ? "Feed is turned off on this server." : feed.lastOk ? `Last successful update at ${fmtTime(feed.lastOk)}.` : "No updates yet. The feed starts about 45 minutes before the first kickoff."}
        {feed.lastErr && <span className="warn"> Last error: {feed.lastErr}</span>}
      </div>
      {diag?.warnings?.length > 0 && (
        <div className="small warn">{diag.warnings.slice(0, 8).map((w, i) => <div key={i}>{w}</div>)}</div>
      )}
      {diag?.unmatched?.length > 0 && (
        <div className="small">
          <b>Players in the feed who aren't in your pool</b> (add them in the pool editor if they matter):
          <div className="muted">{diag.unmatched.map((u) => `${u.key.replace("|", " ")} ${JSON.stringify(u.stats)}`).join("; ")}</div>
        </div>
      )}
      {DEMO && <p className="small muted" style={{ margin: 0 }}>The live ESPN feed isn't available in the demo. In the real app this panel shows feed status and lets you test it on past games. Here, use "Load sample stats and scores" in Testing tools.</p>}
      {!DEMO && <div className="fgrid" style={{ gridTemplateColumns: "1fr auto", alignItems: "end" }}>
        <div>
          <label className="f" htmlFor="fc-date">Test the feed on any past game day</label>
          <input id="fc-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </div>
        <button className="btn ghost" disabled={busy} onClick={check}>{busy ? "Checking..." : "Run feed test"}</button>
      </div>}
      {res && (
        <div className="stack">
          {res.length === 0 && <div className="muted small">ESPN returned no games for that date.</div>}
          {res.map((g, i) => (
            <details key={i} className="panel" style={{ padding: 12 }}>
              <summary style={{ cursor: "pointer", fontWeight: 700 }}>{g.teams}, {g.score}, {g.players} players read</summary>
              {g.warnings.map((w, k) => <div key={k} className="small warn">{w}</div>)}
              <div className="mono muted" style={{ marginTop: 8 }}>{[...g.dst, ...g.sample].join("\n") || "No stats yet."}</div>
            </details>
          ))}
          <p className="small muted" style={{ margin: 0 }}>Compare a few lines against ESPN's box score for that game. If they match, the feed is reading correctly.</p>
        </div>
      )}
    </section>
  );
}

function LeagueView({ code, me, toast, onExit, onSwitch }) {
  const [st, setSt] = useState(null);
  const [fatal, setFatal] = useState(null);
  const [conn, setConn] = useState("");
  const [tab, setTab] = useState(null);
  const [posFilter, setPosFilter] = useState("ALL");
  const [rankPos, setRankPos] = useState("ALL");
  const [query, setQuery] = useState("");
  const [viewGid, setViewGid] = useState(null);
  const [scoreView, setScoreView] = useState(null);
  const [editing, setEditing] = useState(null);
  const [draftSettings, setDraftSettings] = useState(null);
  const [newP, setNewP] = useState({ name: "", team: "CHI", pos: "WR" });
  const [importText, setImportText] = useState("");
  const [botName, setBotName] = useState("");
  const [busy, setBusy] = useState(false);
  const rev = useRef("");

  const apply = useCallback((j) => { rev.current = j.rev; setSt(j); }, []);
  const load = useCallback(async () => {
    try {
      const j = await api(`/api/leagues/${code}?rev=${encodeURIComponent(rev.current)}`);
      setConn("");
      if (!j.unchanged) apply(j);
    } catch (e) {
      if ([401, 403, 404].includes(e.status)) setFatal({ message: e.message, status: e.status });
      else setConn("Connection problem. Retrying...");
    }
  }, [code, apply]);

  useEffect(() => {
    load();
    const t = setInterval(() => { if (!document.hidden) load(); }, 2000);
    const vis = () => { if (!document.hidden) load(); };
    document.addEventListener("visibilitychange", vis);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", vis); };
  }, [load]);

  const status = st?.league.status;
  useEffect(() => {
    if (!status) return;
    setTab(status === "lobby" ? "league" : status === "drafting" ? "draft" : "scores");
  }, [status]);

  const act = useCallback(async (type, body = {}, okMsg) => {
    setBusy(true);
    try {
      const j = await api(`/api/leagues/${code}/action`, { type, ...body });
      if (j.deleted) { onExit(true); return j; }
      apply(j);
      const msg = j.result?.message || okMsg;
      if (msg) toast(msg);
      return j;
    } catch (e) {
      toast(e.message, true);
      load();
      return null;
    } finally { setBusy(false); }
  }, [code, apply, toast, load, onExit]);

  const league = st?.league;
  const stats = st?.stats;
  const gp = st?.gp;
  const pmap = useMemo(() => { const m = {}; (league?.players || []).forEach((p) => (m[p.id] = p)); return m; }, [league]);
  const { ranks, hasProj } = useMemo(() => league ? { ranks: L.rankMap(league.players), hasProj: L.hasProjections(league.players) } : { ranks: {}, hasProj: false }, [league]);
  const standings = useMemo(() => (league ? L.computeStandings(league, stats, gp) : { all: [], byGroup: {} }), [league, stats, gp]);
  const memberName = useCallback((id) => league?.members.find((m) => m.id === id)?.name || "Unknown", [league]);

  if (fatal) {
    return (
      <div className="wrap"><div className="panel stack">
        <h2 className="h2">{fatal.status === 403 ? "You're not in this league" : "League not found"}</h2>
        <p className="muted" style={{ margin: 0 }}>{fatal.message}</p>
        <div className="row">
          {fatal.status === 403 && <button className="btn" onClick={() => go(`#/join/${code}`)}>Join this league</button>}
          <button className="btn ghost" onClick={() => onExit(false)}>Back to home</button>
        </div>
      </div></div>
    );
  }
  if (!st || !tab) return <div className="wrap"><p className="muted">Loading league...</p></div>;

  const { feed, diag } = st;
  const isComm = league.commissionerId === me.id;
  const N = league.members.length;
  const slots = league.settings.slots;
  const winPts = league.settings.winPts;
  const slate = L.slateFor(league.settings);
  const multi = league.groups.length > 1;
  const myGroup = L.groupOf(league, me.id);
  const curGroup = league.groups.find((g) => g.id === viewGid) || myGroup || league.groups[0];
  const gLabel = (g) => (multi ? g.name : "Draft");
  const allSetup = league.groups.every((g) => g.status === "setup");
  const rounds = L.slotTotal(slots);
  const t0 = nowMs();
  const kickoffPassed = slate.some((g) => t0 >= Date.parse(g.kickoff));
  const allFinal = slate.every((g) => stats.games[g.id]?.state === "final");
  const sv = scoreView || (multi ? "overall" : league.groups[0].id);
  const scoreList = sv === "overall" ? standings.all : standings.byGroup[sv] || [];
  const leader = standings.all[0];
  const allPicks = league.groups.flatMap((g) => g.picks.map((k) => ({ ...k, gid: g.id })));
  const pickedIds = new Set(allPicks.map((k) => k.pid));
  const sizesUneven = multi && new Set(league.groups.map((g) => g.order.length)).size > 1;
  const overridden = new Set(league.statOverrideIds);
  const gameTime = (p) => { const g = L.TEAM_GAME[p.team]; return g ? g.time : ""; };

  const tabs = [["scores", "Scores"], ["draft", "Draft"], ["rankings", "Rankings"], ["picks", "Winner picks"], ["players", "Players"], ["history", "History"], ["league", "League"]];

  /* draft values for the group being viewed */
  const gN = curGroup.order.length;
  const onClockId = curGroup.status === "drafting" && curGroup.pointer >= 0 ? L.seqMember(curGroup.order, curGroup.pointer) : null;
  const myTurn = onClockId === me.id;
  const taken = new Set(curGroup.picks.map((k) => k.pid));
  const ros = onClockId ? L.rosterPos(league, curGroup, onClockId) : [];
  const available = league.players
    .filter((p) => !taken.has(p.id))
    .filter((p) => posFilter === "ALL" || p.pos === posFilter)
    .filter((p) => !query || p.name.toLowerCase().includes(query.toLowerCase()) || TEAMS[p.team]?.toLowerCase().includes(query.toLowerCase()))
    .sort(L.poolCompare(hasProj, ranks));
  const rosterOwner = curGroup.order.includes(me.id) ? me.id : (onClockId || curGroup.order[0]);
  const ownerPicks = curGroup.picks.filter((k) => k.mid === rosterOwner).map((k) => pmap[k.pid]).filter(Boolean);
  const ownerPos = ownerPicks.map((p) => p.pos);
  const slotStatus = ["QB", "RB", "WR", "TE", "K", "DST"].filter((p) => slots[p] > 0).map((p) => ({ k: p, have: Math.min(ownerPos.filter((x) => x === p).length, slots[p]), need: slots[p] }));
  const flexUsed = ["RB", "WR", "TE"].reduce((s, p) => s + Math.max(0, ownerPos.filter((x) => x === p).length - slots[p]), 0);
  if (slots.FLEX > 0) slotStatus.push({ k: "FLEX", have: Math.min(flexUsed, slots.FLEX), need: slots.FLEX });
  const inviteLink = DEMO || !ORIGIN ? "" : `${ORIGIN}/#/join/${code}`;

  return (
    <div className="wrap">
      <div className="row" style={{ justifyContent: "space-between", marginBottom: 14 }}>
        <button className="btn ghost sm" onClick={() => onExit(false)}>All leagues</button>
        <span className="row small muted">
          <span><span className={`dot${conn ? " off" : ""}`} aria-hidden="true"></span>{conn || "Live"}</span>
          {!DEMO && ORIGIN && <button className="btn ghost sm" onClick={async () => { const ok = await copyText(`${ORIGIN}/?t=${store.getItem("tb_token")}#/league/${code}`); toast(ok ? "Sign-in link copied. Open it on another device to continue as you." : "Couldn't copy.", !ok); }}>Copy my sign-in link</button>}
          {DEMO && (
            <label className="row small" style={{ gap: 6 }}>
              <span>Playing as</span>
              <select aria-label="Play as another member" style={{ width: "auto", minHeight: 34, padding: "4px 8px" }} value={me.id} onChange={(e) => onSwitch(e.target.value)}>
                {league.members.map((m) => <option key={m.id} value={m.id}>{m.name}{m.id === league.commissionerId ? " (commissioner)" : ""}{m.bot ? " (test)" : ""}</option>)}
              </select>
            </label>
          )}
        </span>
      </div>
      <h1 className="title slab" style={{ fontSize: "clamp(28px,6vw,42px)", marginBottom: 14 }}>{league.name}</h1>
      <Scoreboard slate={slate} games={stats.games} />

      <div className="tabs" role="tablist" aria-label="League sections">
        {tabs.map(([k, label]) => <button key={k} role="tab" aria-selected={tab === k} className="tab" onClick={() => setTab(k)}>{label}</button>)}
      </div>

      {/* ---------------- SCORES ---------------- */}
      {tab === "scores" && (
        <div className="stack">
          {league.status !== "live" && (
            <div className="panel"><b>{league.status === "lobby" ? "No drafts have started." : "Drafting is still in progress."}</b><span className="muted"> Team scores appear here once rosters are set.</span></div>
          )}
          {leader && leader.total > 0 && (
            <div className="leader" aria-live="polite">
              <div className="slab" style={{ fontSize: 22 }}>{allFinal ? "Overall winner" : "Overall leader"}: {leader.m.name}</div>
              <div className="muted small">{multi && leader.gid ? `${league.groups.find((g) => g.id === leader.gid)?.name}, ` : ""}{fmtPts(leader.total)} points{allFinal ? "" : " so far"}.</div>
            </div>
          )}
          {multi && (
            <div className="row" role="group" aria-label="Standings view">
              <button className="chip-btn" aria-pressed={sv === "overall"} onClick={() => setScoreView("overall")}>Overall</button>
              {league.groups.map((g) => <button key={g.id} className="chip-btn" aria-pressed={sv === g.id} onClick={() => setScoreView(g.id)}>{g.name}</button>)}
            </div>
          )}
          <div className="row" style={{ justifyContent: "space-between" }}>
            <div className="muted small">
              <span className={`dot${feed.lastErr ? " off" : ""}`} aria-hidden="true"></span>
              {feed.lastOk ? `Feed updated ${fmtTime(feed.lastOk)}` : "Feed starts about 45 minutes before kickoff"}
              {feed.lastErr && <span className="warn"> (feed error, scores may be behind)</span>}
            </div>
            <button className="btn sm" disabled={busy || !kickoffPassed || !feed.enabled} onClick={() => act("feed.refresh")}>Refresh now</button>
          </div>
          <section className="panel flush" aria-label="Standings">
            {scoreList.map((t, i) => (
              <details className="team" key={t.m.id} open={i === 0 && league.status === "live"}>
                <summary>
                  <span className="rank">{i + 1}</span>
                  <span><b>{t.m.name}</b>{t.m.id === me.id && <span className="me-tag"> You</span>}<br /><span className="muted small">{multi && t.gid ? `${league.groups.find((g) => g.id === t.gid)?.name}, ` : ""}{fmtPts(t.playerPts)} from players, {t.pickPts} from winner picks</span></span>
                  <span className="tot">{fmtPts(t.total)}</span>
                </summary>
                <div className="roster">
                  {t.rows.length === 0 && <div className="muted small" style={{ padding: "8px 0" }}>No players drafted yet.</div>}
                  {t.rows.map(({ p, pts }) => (
                    <div className="rrow" key={p.id}>
                      <span className={`pos ${p.pos}`}>{p.pos}</span>
                      <span><b>{p.name}</b> <span className="muted small">{p.team}</span><br /><span className="muted small">{L.statLine(p, stats.players[p.id])}</span></span>
                      <span className="pt">{fmtPts(pts)}</span>
                    </div>
                  ))}
                  {slate.map((g) => {
                    const wp = gp?.[t.m.id]?.[g.id];
                    const w = L.gameWinner(g, stats.games[g.id]);
                    const earned = w && w !== "TIE" && wp === w ? winPts : 0;
                    return (
                      <div className="rrow" key={g.id}>
                        <span className="pos">Pick</span>
                        <span><b>{TEAMS[g.away]} at {TEAMS[g.home]}</b> <span className="muted small">{!wp ? "No pick" : wp === "?" ? "Hidden until kickoff" : `Picked ${TEAMS[wp]}`}</span></span>
                        <span className="pt">{w ? earned : "-"}</span>
                      </div>
                    );
                  })}
                </div>
              </details>
            ))}
            {scoreList.length === 0 && <div className="muted" style={{ padding: 16 }}>No players in this view yet.</div>}
          </section>
          <p className="muted small" style={{ margin: 0 }}>
            Scoring follows ESPN's standard rules: 1 pt per 25 pass yds, 4 per pass TD, -2 per INT or fumble lost, 1 per 10 rush/rec yds, 6 per rush/rec TD, 2 per 2-pt conversion, {league.settings.scoring === "ppr" ? "1 per catch" : league.settings.scoring === "half" ? "0.5 per catch" : "no catch bonus"}. Kickers: 3, 4 or 5 per FG by distance (0-39, 40-49, 50+), 1 per XP, misses -2 (0-39), -1 (40-49), -1 per missed XP. Defense: sack 1, INT 2, fumble rec. 2, TD 6, safety 2, blocked kick 2, plus ESPN's points-allowed and yards-allowed tiers (a shutout with under 100 yards starts at 10). Each correct winner pick adds {winPts}. Ties in the standings break by player points, then correct picks. Stat corrections after the games can change scores.
          </p>
        </div>
      )}

      {/* ---------------- DRAFT ---------------- */}
      {tab === "draft" && (
        <div className="stack">
          {multi && (
            <div className="row" role="group" aria-label="Choose a draft to view">
              {league.groups.map((g) => <button key={g.id} className="chip-btn" aria-pressed={curGroup.id === g.id} onClick={() => setViewGid(g.id)}>{g.name}{myGroup?.id === g.id ? " (yours)" : ""}</button>)}
            </div>
          )}
          {curGroup.status === "setup" && <div className="panel">{gLabel(curGroup)} hasn't started. {isComm ? "Set groups and order, then start it from the League tab." : "The commissioner will start it from the League tab."}</div>}
          {curGroup.status === "drafting" && onClockId && (
            <PickClock
              group={curGroup} settings={league.settings} myTurn={myTurn} name={memberName(onClockId)} isComm={isComm}
              round={`Round ${Math.floor(curGroup.pointer / gN) + 1} of ${rounds}, pick ${curGroup.pointer + 1}.`}
              onPause={() => act("draft.pause", { gid: curGroup.id })} onResume={() => act("draft.resume", { gid: curGroup.id })}
            />
          )}
          {curGroup.status === "done" && <div className="panel"><b>{gLabel(curGroup)} is complete.</b> <span className="muted">{league.status === "live" ? "Head to Scores to follow the games." : "Other groups are still drafting."}</span></div>}

          {curGroup.status !== "setup" && (
            <>
              <section className="panel stack" aria-label="Player pool">
                <div className="row" style={{ justifyContent: "space-between" }}>
                  <h2 className="h2" style={{ margin: 0 }}>Available players</h2>
                  <div style={{ width: 200 }}><label className="f" htmlFor="q" style={{ position: "absolute", left: -9999 }}>Search players</label><input id="q" placeholder="Search name or team" value={query} onChange={(e) => setQuery(e.target.value)} /></div>
                </div>
                <div className="row" role="group" aria-label="Filter by position">
                  {["ALL", ...POSITIONS].map((p) => <button key={p} className="chip-btn" aria-pressed={posFilter === p} onClick={() => setPosFilter(p)}>{p === "ALL" ? "All" : p}</button>)}
                </div>
                <div className="scroll divide" style={{ border: "1px solid var(--line)", borderRadius: 10 }}>
                  {available.length === 0 && <div className="muted" style={{ padding: 16 }}>No players match.</div>}
                  {available.map((p) => {
                    const fits = onClockId ? L.canFit(ros, p.pos, slots) : false;
                    const canPick = curGroup.status === "drafting" && !curGroup.paused && (myTurn || isComm) && fits;
                    return (
                      <div className="prow" key={p.id}>
                        <span className={`pos ${p.pos}`}>{p.pos}</span>
                        <span>
                          <span className="nm">{p.name}</span><br />
                          <span className="muted small">{p.pos}{ranks[p.id]}{p.proj != null ? `, ${Number(p.proj).toFixed(1)} proj` : ""}, {TEAMS[p.team]} at {gameTime(p)}</span>
                          {p.note && <span className="small warn"> {p.note}</span>}
                        </span>
                        {curGroup.status === "drafting" && (
                          <button className="btn sm" disabled={!canPick || busy} onClick={() => act("draft.pick", { gid: curGroup.id, pid: p.id, expect: onClockId })}>
                            {!fits ? "No spot" : myTurn ? "Draft" : isComm ? "Pick for them" : "Draft"}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>

              <section className="panel stack" aria-label="Roster">
                <h2 className="h2" style={{ margin: 0 }}>{rosterOwner === me.id ? "Your roster" : `${memberName(rosterOwner)}'s roster`}</h2>
                <div className="row">{slotStatus.map((s) => <span key={s.k} className={`slotchip${s.have >= s.need ? " full" : ""}`}>{s.k} {s.have}/{s.need}</span>)}</div>
                {ownerPicks.length === 0 ? <div className="muted">No picks yet.</div> : (
                  <div className="divide">
                    {ownerPicks.map((p) => <div key={p.id} className="prow" style={{ padding: "8px 0" }}><span className={`pos ${p.pos}`}>{p.pos}</span><span className="nm">{p.name} <span className="muted small" style={{ fontWeight: 400 }}>{p.team}</span></span><span /></div>)}
                  </div>
                )}
              </section>

              <section className="panel stack" aria-label="Draft board">
                <h2 className="h2" style={{ margin: 0 }}>Draft board{multi ? `, ${curGroup.name}` : ""}</h2>
                <p className="muted small" style={{ margin: 0 }}>Snake order. The order reverses each round. "Auto" marks picks made when the timer ran out.</p>
                <div className="tbl-wrap">
                  <table className="db">
                    <thead><tr><th scope="col">Rd</th>{curGroup.order.map((id) => <th scope="col" key={id}>{memberName(id)}</th>)}</tr></thead>
                    <tbody>
                      {Array.from({ length: rounds }).map((_, r) => (
                        <tr key={r}>
                          <th scope="row">{r + 1}</th>
                          {curGroup.order.map((id, i) => {
                            const n = r * gN + (r % 2 === 0 ? i : gN - 1 - i);
                            const pick = curGroup.picks.find((k) => k.n === n);
                            const p = pick && pmap[pick.pid];
                            return (
                              <td key={id} className={n === curGroup.pointer && curGroup.status === "drafting" ? "cur" : ""}>
                                {p ? <><span className="pn">{p.name}</span><span className="muted">{p.pos}, {p.team}{pick.auto ? ", auto" : ""}</span></> : n < (curGroup.pointer < 0 ? 1e9 : curGroup.pointer) ? <span className="muted">Skipped</span> : ""}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </>
          )}
        </div>
      )}

      {/* ---------------- RANKINGS ---------------- */}
      {tab === "rankings" && (
        <div className="stack">
          <section className="panel stack" aria-label="Positional rankings">
            <h2 className="h2" style={{ margin: 0 }}>Positional rankings</h2>
            <p className="muted small" style={{ margin: 0 }}>
              {hasProj
                ? `Ranked by ESPN's Week 12 projected points. ${league.projMeta ? `Updated ${new Date(league.projMeta.at).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}, ${league.projMeta.source}.` : ""}`
                : "No projections loaded yet, so players appear in a rough preseason order. The commissioner can load ESPN projections below."}
            </p>
            <p className="muted small" style={{ margin: 0 }}>Injury notes come from reports dated Nov 10 to Nov 17. Check the final injury reports Thursday morning.</p>
            <div className="row" role="group" aria-label="Filter rankings by position">
              {["ALL", ...POSITIONS].map((p) => <button key={p} className="chip-btn" aria-pressed={rankPos === p} onClick={() => setRankPos(p)}>{p === "ALL" ? "All" : p}</button>)}
            </div>
          </section>
          {POSITIONS.filter((pos) => rankPos === "ALL" || pos === rankPos).map((pos) => (
            <section className="panel flush" key={pos} aria-label={`${pos} rankings`}>
              <div style={{ padding: "14px 16px 6px" }} className="h3">{pos}</div>
              <div className="divide">
                {league.players.filter((p) => p.pos === pos).sort((a, b) => ranks[a.id] - ranks[b.id]).map((p) => {
                  const g = L.TEAM_GAME[p.team];
                  const opp = g ? (p.team === g.home ? `vs ${TEAMS[g.away]}` : `at ${TEAMS[g.home]}`) : "";
                  const owners = league.groups.flatMap((gr) => gr.picks.filter((k) => k.pid === p.id).map((k) => memberName(k.mid)));
                  return (
                    <div className="prow" key={p.id}>
                      <span className="rk">{pos}{ranks[p.id]}</span>
                      <span>
                        <span className="nm">{p.name}</span> <span className="muted small">{TEAMS[p.team]} {opp}</span>
                        {p.note && <span className="small warn"> {p.note}</span>}
                        {owners.length > 0 && <><br /><span className="muted small">Drafted by {owners.join(", ")}</span></>}
                      </span>
                      <b style={{ fontVariantNumeric: "tabular-nums" }}>{p.proj != null ? Number(p.proj).toFixed(1) : "-"}</b>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
          {isComm && (
            <section className="panel stack" aria-label="Load projections">
              <h2 className="h2" style={{ margin: 0 }}>Load ESPN projections</h2>
              <p className="muted small" style={{ margin: 0 }}>
                The server can ask ESPN for its Week 12 projections directly. If ESPN doesn't return them, copy rows from ESPN's projections page and paste them below, one player per line with the projected points as the last number.
              </p>
              <div><button className="btn ghost sm" disabled={busy} onClick={() => act("proj.fetch")}>{busy ? "Working..." : "Fetch from ESPN"}</button></div>
              <div>
                <label className="f" htmlFor="imp">Paste projections</label>
                <textarea id="imp" rows={6} value={importText} onChange={(e) => setImportText(e.target.value)} placeholder={"Jahmyr Gibbs 21.4\nJosh Allen 24.8\nBears D/ST 7.5"} />
              </div>
              <div><button className="btn sm" disabled={!importText.trim() || busy} onClick={async () => { const j = await act("proj.import", { text: importText }); if (j) setImportText(""); }}>Apply projections</button></div>
            </section>
          )}
        </div>
      )}

      {/* ---------------- WINNER PICKS ---------------- */}
      {tab === "picks" && (
        <div className="stack">
          <section className="panel">
            <h2 className="h2" style={{ marginBottom: 6 }}>Pick the winners</h2>
            <p className="muted small" style={{ margin: 0 }}>
              Choose the outright winner of each game. Every correct pick adds {winPts} points to your team score. Picks lock at kickoff, and everyone's picks stay hidden until then. A tie scores nothing.
            </p>
          </section>
          {slate.map((g) => {
            const locked = t0 >= Date.parse(g.kickoff);
            const mine = gp?.[me.id]?.[g.id];
            const w = L.gameWinner(g, stats.games[g.id]);
            const count = league.members.filter((m) => gp?.[m.id]?.[g.id]).length;
            return (
              <section className="panel stack" key={g.id} aria-label={`${TEAMS[g.away]} at ${TEAMS[g.home]}`}>
                <div className="row" style={{ justifyContent: "space-between" }}>
                  <b>{TEAMS[g.away]} at {TEAMS[g.home]}</b>
                  <span className="muted small">{g.dayLabel.split(",")[0]} {g.time} on {g.net}{locked ? ", locked" : ""}</span>
                </div>
                <div className="pickgrid">
                  {[g.away, g.home].map((tm) => (
                    <button key={tm} className={`pickbtn${w === tm ? " won" : ""}`} aria-pressed={mine === tm} disabled={locked || busy} onClick={() => act("pick.set", { gid: g.id, team: tm })}>
                      {TEAMS[tm]}{w === tm ? " won" : ""}
                    </button>
                  ))}
                </div>
                <div className="muted small">
                  {w ? (w === "TIE" ? "Tie game, no points." : mine ? (mine === w ? `You picked correctly: +${winPts}.` : "Your pick lost.") : "You made no pick.")
                    : locked ? "Waiting for the final score." : `${count} of ${N} players have picked.`}
                </div>
                {locked && (
                  <div className="divide" style={{ border: "1px solid var(--line)", borderRadius: 10 }}>
                    {league.members.map((m) => {
                      const pk = gp?.[m.id]?.[g.id];
                      return (
                        <div className="prow" key={m.id} style={{ gridTemplateColumns: "1fr auto auto" }}>
                          <span className="nm">{m.name}</span>
                          <span>{pk && pk !== "?" ? TEAMS[pk] : "No pick"}</span>
                          <span className="muted small">{w && w !== "TIE" ? (pk === w ? "Correct" : "Wrong") : ""}</span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}

      {/* ---------------- PLAYERS ---------------- */}
      {tab === "players" && (
        <section className="panel flush" aria-label="Player stats">
          <div style={{ padding: "16px 16px 8px" }}>
            <h2 className="h2" style={{ marginBottom: 4 }}>Drafted players</h2>
            <p className="muted small" style={{ margin: 0 }}>{isComm ? "As commissioner you can correct any stat line. Edited lines stop following the feed." : "The commissioner can correct stat lines if the feed is wrong."} A player drafted in more than one group appears once per owner.</p>
          </div>
          <div className="divide">
            {allPicks.length === 0 && <div className="muted" style={{ padding: 16 }}>Nobody has been drafted yet.</div>}
            {allPicks.map((k) => ({ k, p: pmap[k.pid] })).filter((x) => x.p)
              .map((x) => ({ ...x, pts: L.scorePlayer(x.p, stats.players[x.p.id], league.settings.scoring) }))
              .sort((a, b) => b.pts - a.pts)
              .map(({ k, p, pts }) => (
                <div className="prow" key={`${k.gid}-${p.id}-${k.mid}`}>
                  <span className={`pos ${p.pos}`}>{p.pos}</span>
                  <span>
                    <span className="nm">{p.name}</span> <span className="muted small">{p.team}, {memberName(k.mid)}{multi ? `, ${league.groups.find((g) => g.id === k.gid)?.name}` : ""}</span>
                    {overridden.has(p.id) && <span className="small gold"> edited</span>}
                    <br /><span className="muted small">{L.statLine(p, stats.players[p.id])}</span>
                  </span>
                  <span className="row" style={{ gap: 10 }}>
                    <b style={{ fontVariantNumeric: "tabular-nums", minWidth: 36, textAlign: "right" }}>{fmtPts(pts)}</b>
                    {isComm && <button className="btn ghost sm" onClick={() => setEditing(p)}>Edit</button>}
                  </span>
                </div>
              ))}
          </div>
        </section>
      )}

      {/* ---------------- HISTORY ---------------- */}
      {tab === "history" && (
        <div className="stack">
          <section className="panel stack">
            <h2 className="h2" style={{ margin: 0 }}>Season history</h2>
            <p className="muted small" style={{ margin: 0 }}>Past results for this league. When the games are over, the commissioner saves the final standings here so they stay on record.</p>
            {isComm && <div><button className="btn" disabled={busy || allPicks.length === 0} onClick={() => act("history.save")}>Save this season to history</button></div>}
          </section>
          {(league.history || []).length === 0 && <div className="panel muted">No seasons saved yet.</div>}
          {(league.history || []).map((h) => (
            <section className="panel stack" key={h.year}>
              <div className="row" style={{ justifyContent: "space-between" }}>
                <h3 className="h2" style={{ margin: 0 }}>{h.year}</h3>
                <span className="muted small">Saved {new Date(h.savedAt).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}{h.complete ? "" : ", games not all final"}</span>
              </div>
              {h.winner && <div className="leader"><div className="slab" style={{ fontSize: 22 }}>Champion: {h.winner.name}</div><div className="muted small">{fmtPts(h.winner.total)} points{h.winner.group && h.groupWinners.length > 1 ? `, Group ${h.winner.group}` : ""}</div></div>}
              {h.groupWinners.length > 1 && <div className="small">Group winners: {h.groupWinners.map((w) => `Group ${w.group}: ${w.name} (${fmtPts(w.total)})`).join("; ")}</div>}
              <div className="divide" style={{ border: "1px solid var(--line)", borderRadius: 10 }}>
                {h.standings.map((s) => (
                  <div className="prow" key={s.rank} style={{ gridTemplateColumns: "28px 1fr auto" }}>
                    <span className="rk" style={{ minWidth: 0 }}>{s.rank}</span>
                    <span><span className="nm">{s.name}</span> <span className="muted small">{h.groupWinners.length > 1 && s.group ? `Group ${s.group}, ` : ""}{fmtPts(s.playerPts)} players + {s.pickPts} picks</span></span>
                    <b>{fmtPts(s.total)}</b>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}

      {/* ---------------- LEAGUE ---------------- */}
      {tab === "league" && (
        <div className="stack">
          <section className="panel stack" aria-label="Invite players">
            <h2 className="h2" style={{ margin: 0 }}>Invite players</h2>
            <div className="row" style={{ gap: 18 }}>
              <span className="code" aria-label={`League code ${code.split("").join(" ")}`}>{code}</span>
              {inviteLink && <button className="btn sm" onClick={async () => { const ok = await copyText(inviteLink); toast(ok ? "Invite link copied." : "Couldn't copy. Share the link below.", !ok); }}>Copy invite link</button>}
            </div>
            {inviteLink && <div className="small muted" style={{ wordBreak: "break-all" }}>{inviteLink}</div>}
            {DEMO && <div className="small muted">In the real app, friends join from an invite link. In this demo, use Testing tools below to add test players, and the "Playing as" menu at the top to act as anyone.</div>}
            <p className="muted small" style={{ margin: 0 }}>{N} of {league.settings.max} players have joined. Friends open the link, enter their name, and they're in. Joining closes when a draft starts.</p>
          </section>

          <section className="panel stack" aria-label="Groups and draft order">
            <div className="row" style={{ justifyContent: "space-between" }}>
              <h2 className="h2" style={{ margin: 0 }}>{multi ? "Groups and draft order" : "Draft order"}</h2>
              {isComm && allSetup && <button className="btn ghost sm" disabled={busy} onClick={() => act("groups.randomize", {}, multi ? "Groups and draft orders randomized." : "Draft order randomized.")}>{multi ? "Randomize groups and order" : "Randomize order"}</button>}
            </div>
            <p className="muted small" style={{ margin: 0 }}>
              {multi ? "Each group runs its own draft from the same player pool, so two people can draft the same player in different groups. Everyone is also ranked on one overall leaderboard." : "Draft order is the order shown below."}
              {isComm && " Use Up and Down to reorder and the menu to move someone to another group, until that draft starts."}
            </p>
            {sizesUneven && <p className="small warn" style={{ margin: 0 }}>Groups have different sizes. That works, but scores are less comparable across groups.</p>}
            <div className="groups">
              {league.groups.map((g) => {
                const editable = isComm && g.status === "setup";
                return (
                  <div className="gcard" key={g.id}>
                    <div className="row" style={{ justifyContent: "space-between" }}>
                      <b>{gLabel(g)}</b>
                      <span className="muted small">{g.order.length} players, {g.status === "setup" ? "not started" : g.status === "drafting" ? (g.paused ? "paused" : "drafting") : "complete"}</span>
                    </div>
                    <div style={{ marginTop: 8 }}>
                      {g.order.length === 0 && <div className="muted small">Nobody here yet.</div>}
                      {g.order.map((id, i) => {
                        const m = league.members.find((x) => x.id === id);
                        if (!m) return null;
                        return (
                          <div className="mrow" key={id}>
                            <span className="n">{i + 1}</span>
                            <span><b>{m.name}</b>{m.id === league.commissionerId && <span className="muted small"> Commissioner</span>}{m.id === me.id && <span className="me-tag"> You</span>}{m.bot && <span className="muted small"> Test player</span>}</span>
                            {editable && (
                              <span className="mctl">
                                <button className="btn ghost sm" disabled={i === 0 || busy} onClick={() => act("groups.reorder", { gid: g.id, mid: id, dir: -1 })} aria-label={`Move ${m.name} up in draft order`}>Up</button>
                                <button className="btn ghost sm" disabled={i === g.order.length - 1 || busy} onClick={() => act("groups.reorder", { gid: g.id, mid: id, dir: 1 })} aria-label={`Move ${m.name} down in draft order`}>Down</button>
                                {multi && (
                                  <select value="" aria-label={`Move ${m.name} to another group`} onChange={(e) => e.target.value && act("groups.move", { mid: id, gid: e.target.value }, "Player moved.")}>
                                    <option value="">Move to...</option>
                                    {league.groups.filter((o) => o.id !== g.id && o.status === "setup").map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                                  </select>
                                )}
                                {m.id !== league.commissionerId && <button className="btn danger sm" onClick={() => act("member.remove", { mid: id })} aria-label={`Remove ${m.name}`}>Remove</button>}
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                    {editable && (
                      <div className="row" style={{ marginTop: 12 }}>
                        <button className="btn ghost sm" disabled={g.order.length < 2 || busy} onClick={() => act("groups.shuffle", { gid: g.id }, "Draft order shuffled.")}>Shuffle order</button>
                        <button className="btn sm" disabled={g.order.length < 2 || busy} onClick={() => act("draft.start", { gid: g.id }, "Draft started.")}>Start {multi ? g.name : "draft"}</button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            {isComm && multi && league.groups.filter((g) => g.status === "setup").length > 1 && (
              <div><button className="btn" disabled={busy} onClick={() => act("draft.start", { gid: "all" }, "Drafts started.")}>Start all drafts</button></div>
            )}
          </section>

          {isComm && (
            <section className="panel stack" aria-label="Scoring and timer">
              <h2 className="h2" style={{ margin: 0 }}>Scoring, timer and winner picks</h2>
              <p className="muted small" style={{ margin: 0 }}>These can change at any time, even during the games. Changing scoring recalculates everyone's totals.</p>
              <div className="fgrid" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(160px,1fr))" }}>
                <div>
                  <label className="f" htmlFor="ls-sc">Scoring</label>
                  <select id="ls-sc" value={league.settings.scoring} onChange={(e) => act("settings.live", { settings: { scoring: e.target.value } }, "Scoring updated.")}>
                    <option value="ppr">Full PPR</option><option value="half">Half PPR</option><option value="std">Standard</option>
                  </select>
                </div>
                <div>
                  <label className="f" htmlFor="ls-pt">Pick timer (next pick onward)</label>
                  <select id="ls-pt" value={league.settings.pickSeconds} onChange={(e) => act("settings.live", { settings: { pickSeconds: Number(e.target.value) } }, "Timer updated.")}>
                    {[0, 30, 45, 60, 90, 120, 180, 300].map((n) => <option key={n} value={n}>{n === 0 ? "Off" : `${n} sec`}</option>)}
                  </select>
                </div>
              </div>
              <div style={{ maxWidth: 320 }}>
                <Stepper label="Points per correct winner pick" value={winPts} min={0} max={50} onChange={(v) => act("settings.live", { settings: { winPts: v } })} />
              </div>
            </section>
          )}

          {isComm && allSetup && (
            <section className="panel stack" aria-label="League settings">
              <h2 className="h2" style={{ margin: 0 }}>League setup</h2>
              <SettingsForm s={draftSettings || league.settings} onChange={setDraftSettings} pool={draftSettings ? undefined : league.players} />
              <p className="muted small" style={{ margin: 0 }}>Turning the Wednesday or Friday game on or off updates the player pool. Changing the number of groups redeals everyone in their current order, so randomize again afterward if you want a fresh shuffle.</p>
              <div><button className="btn ghost" disabled={!draftSettings || busy} onClick={async () => { const j = await act("settings.save", { settings: draftSettings }, "Settings saved."); if (j) setDraftSettings(null); }}>Save setup</button></div>
            </section>
          )}

          {isComm && (
            <section className="panel stack" aria-label="Player pool">
              <h2 className="h2" style={{ margin: 0 }}>Player pool</h2>
              <p className="muted small" style={{ margin: 0 }}>{league.players.length} players, built from depth charts and injury reports dated Nov 10 to Nov 17. Kickers were not checked against depth charts. Rosters change, so review the pool before drafting. Drafted players can't be removed.</p>
              <div className="fgrid" style={{ gridTemplateColumns: "2fr 1fr 1fr" }}>
                <div><label className="f" htmlFor="np-n">Player name</label><input id="np-n" value={newP.name} onChange={(e) => setNewP({ ...newP, name: e.target.value })} /></div>
                <div><label className="f" htmlFor="np-t">Team</label><select id="np-t" value={newP.team} onChange={(e) => setNewP({ ...newP, team: e.target.value })}>{L.teamsFor(league.settings).map((t) => <option key={t} value={t}>{t}</option>)}</select></div>
                <div><label className="f" htmlFor="np-p">Position</label><select id="np-p" value={newP.pos} onChange={(e) => setNewP({ ...newP, pos: e.target.value })}>{POSITIONS.map((t) => <option key={t} value={t}>{t}</option>)}</select></div>
              </div>
              <div><button className="btn sm" disabled={busy} onClick={async () => { const j = await act("pool.add", newP, `${newP.name} added to the pool.`); if (j) setNewP({ ...newP, name: "" }); }}>Add player</button></div>
              <details>
                <summary style={{ cursor: "pointer", fontWeight: 700 }}>Review pool ({league.players.length} players)</summary>
                <div className="scroll divide" style={{ marginTop: 10, border: "1px solid var(--line)", borderRadius: 10 }}>
                  {[...league.players].sort((a, b) => POSITIONS.indexOf(a.pos) - POSITIONS.indexOf(b.pos) || (a.rank ?? 999) - (b.rank ?? 999)).map((p) => (
                    <div className="prow" key={p.id}>
                      <span className={`pos ${p.pos}`}>{p.pos}</span>
                      <span><span className="nm">{p.name}</span> <span className="muted small">{p.team}</span>{p.note && <span className="small warn"> {p.note}</span>}</span>
                      <button className="btn danger sm" disabled={pickedIds.has(p.id) || busy} onClick={() => act("pool.remove", { pid: p.id })}>Remove</button>
                    </div>
                  ))}
                </div>
              </details>
            </section>
          )}

          {isComm && <FeedPanel league={league} feed={feed} diag={diag} act={act} />}

          {isComm && (
            <section className="panel stack" aria-label="Game scores override">
              <h2 className="h2" style={{ margin: 0 }}>Game score overrides</h2>
              <p className="muted small" style={{ margin: 0 }}>Normally scores come from the feed. Set a game here if the feed is wrong or late. "Go back to feed" removes your override.</p>
              {slate.map((g) => {
                const gs = stats.games[g.id] || {};
                const ov = league.gameOverrideIds.includes(g.id);
                return (
                  <div key={g.id} className="fgrid" style={{ gridTemplateColumns: "1.4fr 1fr 1fr 1fr auto", alignItems: "end" }}>
                    <div><label className="f" htmlFor={`gs-${g.id}`}>{TEAMS[g.away]} at {TEAMS[g.home]}</label>
                      <select id={`gs-${g.id}`} value={gs.state || "pre"} onChange={(e) => act("game.set", { gid: g.id, fields: { state: e.target.value } })}>
                        <option value="pre">Not started</option><option value="live">In progress</option><option value="final">Final</option>
                      </select></div>
                    <div><label className="f" htmlFor={`ga-${g.id}`}>{g.away}</label><input id={`ga-${g.id}`} type="number" defaultValue={gs.away ?? ""} key={`a${gs.away}`} onBlur={(e) => act("game.set", { gid: g.id, fields: { away: e.target.value } })} /></div>
                    <div><label className="f" htmlFor={`gh-${g.id}`}>{g.home}</label><input id={`gh-${g.id}`} type="number" defaultValue={gs.home ?? ""} key={`h${gs.home}`} onBlur={(e) => act("game.set", { gid: g.id, fields: { home: e.target.value } })} /></div>
                    <div><label className="f" htmlFor={`gc-${g.id}`}>Clock</label><input id={`gc-${g.id}`} placeholder="Q3 4:12" defaultValue={gs.clock ?? ""} key={`c${gs.clock}`} onBlur={(e) => act("game.set", { gid: g.id, fields: { clock: e.target.value } })} /></div>
                    {ov ? <button className="btn ghost sm" onClick={() => act("game.set", { gid: g.id, fields: null }, "Back to the feed.")}>Go back to feed</button> : <span />}
                  </div>
                );
              })}
            </section>
          )}

          {isComm && (
            <section className="panel stack" aria-label="Testing tools">
              <h2 className="h2" style={{ margin: 0 }}>Testing tools</h2>
              <p className="muted small" style={{ margin: 0 }}>Try the whole league on your own: fill it with fake players, randomize the groups, start the drafts, auto-draft them, then load sample stats. Clear everything before game day.</p>
              {allSetup && (
                <div className="row">
                  <div className="grow" style={{ minWidth: 180 }}>
                    <label className="f" htmlFor="bot">Test player name</label>
                    <input id="bot" value={botName} maxLength={24} onChange={(e) => setBotName(e.target.value)} placeholder="Test Tina" />
                  </div>
                  <button className="btn ghost" style={{ alignSelf: "flex-end" }} disabled={busy} onClick={async () => { const j = await act("test.addBot", { name: botName }); if (j) setBotName(""); }}>Add test player</button>
                  <button className="btn ghost" style={{ alignSelf: "flex-end" }} disabled={busy || N >= league.settings.max} onClick={() => act("test.fillBots", {}, "League filled with test players.")}>Fill to {league.settings.max} players</button>
                </div>
              )}
              <div className="row">
                {league.groups.filter((g) => g.status === "drafting").map((g) => <button key={g.id} className="btn ghost sm" disabled={busy} onClick={() => act("test.autoDraft", { gid: g.id }, "Draft finished with auto-picks.")}>Auto-draft {gLabel(g)} to the end</button>)}
                <button className="btn ghost sm" disabled={busy || allPicks.length === 0} onClick={async () => (await ask("Fill random stats and final scores? This overwrites current stat edits.")) && act("test.sample", {}, "Sample stats loaded. Check the Scores tab.")}>Load sample stats and scores</button>
                <button className="btn ghost sm" disabled={busy} onClick={async () => (await ask("Clear all hand-entered stats and game scores?")) && act("test.clear", {}, "Stats and scores cleared.")}>Clear stats and scores</button>
              </div>
            </section>
          )}

          {isComm && (
            <section className="panel row" aria-label="Danger zone">
              {!allSetup && <button className="btn danger sm" disabled={busy} onClick={async () => (await ask("Reset all drafts? Every pick is cleared. Groups and draft orders stay as they are.")) && act("draft.reset", {}, "Drafts reset.")}>Reset all drafts</button>}
              <button className="btn danger sm" disabled={busy} onClick={async () => (await ask("Delete this league for everyone? This can't be undone.")) && act("league.delete")}>Delete league</button>
            </section>
          )}
        </div>
      )}

      {editing && (
        <StatModal
          player={editing} current={stats.players[editing.id]} overridden={overridden.has(editing.id)}
          onClose={() => setEditing(null)}
          onSave={async (vals) => { const j = await act("stats.set", { pid: editing.id, stats: vals }, "Stats saved."); if (j) setEditing(null); }}
          onReset={async () => { const j = await act("stats.set", { pid: editing.id, stats: null }, "Back to the feed."); if (j) setEditing(null); }}
        />
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Root                                                               */
/* ------------------------------------------------------------------ */

function Dialog({ d, onClose }) {
  const [val, setVal] = useState(d.value || "");
  const done = (v) => { d.resolve(v); onClose(); };
  return (
    <div className="scrim" role="dialog" aria-modal="true" aria-label={d.message} onClick={() => done(d.type === "confirm" ? false : null)}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <p style={{ marginTop: 0 }}>{d.message}</p>
        {d.type === "prompt" && <input autoFocus value={val} maxLength={24} onChange={(e) => setVal(e.target.value)} onKeyDown={(e) => e.key === "Enter" && done(val)} aria-label={d.message} />}
        <div className="row" style={{ marginTop: 16, justifyContent: "flex-end" }}>
          <button className="btn ghost" onClick={() => done(d.type === "confirm" ? false : null)}>Cancel</button>
          <button className="btn" onClick={() => done(d.type === "confirm" ? true : val)}>{d.type === "confirm" ? "Yes, do it" : "Save"}</button>
        </div>
      </div>
    </div>
  );
}

function App() {
  const [ready, setReady] = useState(false);
  const [me, setMe] = useState(null);
  const [leagues, setLeagues] = useState([]);
  const [route, setRoute] = useState(ROUTE);
  const [toastMsg, setToastMsg] = useState(null);
  const [dialog, setDialog] = useState(null);
  const tRef = useRef(null);

  const toast = useCallback((text, err) => {
    setToastMsg({ text, err: !!err });
    clearTimeout(tRef.current);
    tRef.current = setTimeout(() => setToastMsg(null), 4000);
  }, []);

  const reloadMe = useCallback(async () => {
    try {
      const j = await api("/api/me");
      setMe(j.user);
      setLeagues(j.leagues);
    } catch (e) {
      if (e.status === 401) { setMe(null); setLeagues([]); }
    }
  }, []);

  useEffect(() => {
    try {
      const q = new URLSearchParams(location.search);
      const t = q.get("t");
      if (t) { setToken(t); history.replaceState(null, "", location.pathname + location.hash); }
    } catch (e) { /* ignore */ }
    reloadMe().finally(() => setReady(true));
    const onHash = () => { try { ROUTE = parseHashStr(location.hash); } catch (e) { /* ignore */ } setRoute(ROUTE); };
    const onRoute = () => setRoute(ROUTE);
    const onDialog = (e) => setDialog(e.detail);
    window.addEventListener("hashchange", onHash);
    window.addEventListener("tb-route", onRoute);
    window.addEventListener("tb-dialog", onDialog);
    return () => {
      window.removeEventListener("hashchange", onHash);
      window.removeEventListener("tb-route", onRoute);
      window.removeEventListener("tb-dialog", onDialog);
    };
  }, [reloadMe]);

  const exitLeague = useCallback(async () => { await reloadMe(); go("#/"); }, [reloadMe]);
  // Demo only: act as any member of the league (the demo server accepts "as:<memberId>").
  const onSwitch = useCallback(async (id) => { setToken(`as:${id}`, false); await reloadMe(); }, [reloadMe]);

  let page;
  if (!ready) page = <div className="wrap"><p className="muted">Loading...</p></div>;
  else if (route.name === "join") page = <JoinFlow code={route.code} me={me} setMe={setMe} toast={toast} reloadMe={reloadMe} />;
  else if (route.name === "league" && me) page = <LeagueView key={`${route.code}:${me.id}`} code={route.code} me={me} toast={toast} onExit={exitLeague} onSwitch={onSwitch} />;
  else if (route.name === "league" && !me) page = <JoinFlow code={route.code} me={me} setMe={setMe} toast={toast} reloadMe={reloadMe} />;
  else page = <Home me={me} setMe={setMe} leagues={leagues} toast={toast} reloadMe={reloadMe} />;

  return (
    <div className="tb">
      {DEMO && <div className="demo-banner">Demo mode: everything runs inside this window with a simulated server. Nothing is shared with other people and the live ESPN feed is off. Use Testing tools in the League tab, and "Playing as" to act as any player.</div>}
      {page}
      {dialog && <Dialog d={dialog} onClose={() => setDialog(null)} />}
      {toastMsg && <div className={`toast${toastMsg.err ? " err" : ""}`} role="status">{toastMsg.text}</div>}
    </div>
  );
}

export function initToken(t) { if (!TOKEN && t) TOKEN = t; }

export function mount() {
  createRoot(document.getElementById("root")).render(<App />);
}
