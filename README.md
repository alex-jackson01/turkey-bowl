# Turkey Bowl

A Thanksgiving fantasy football league as a real web app. One link for everyone.

- Create a league, share an invite link, up to 16 players
- Split into 1 to 4 groups (for example 12 players as two groups of 6). Each group drafts live from the same player pool, and one overall leaderboard decides the winner
- Random or manual groups and draft order
- Live snake drafts with a pick timer. When time runs out the server picks the best available player, even if nobody has the page open
- ESPN-style scoring (see below), positional rankings from ESPN projections
- Pick the winner of each game for bonus points (default 5, commissioner can change it)
- Live scores and box-score stats from ESPN, fixable by hand
- Optional Wednesday (Packers at Rams) and Black Friday (Broncos at Steelers) games, off by default
- Season history page

It has no dependencies. You only need Node 20 or newer.

## Run it on your computer

```
node server.mjs
```

Open http://localhost:3000. Data is saved in `./data/db.json`.

To change the code, edit `client/app.jsx` and run `npm install` then `npm run build`. The built file `public/app.js` is already included, so you don't need to do this just to run it.

## Try it first, without hosting

`demo/turkey-bowl-demo.html` is the same app in a single file, with the server simulated inside the page. You can open it in a browser or as an artifact in Claude. Everything runs in one window, so it's for exploring and testing the drafts and scoring on your own, not for playing with other people:

- Use Testing tools (League tab) to fill the league with test players, randomize groups, start the drafts and auto-draft them, then load sample stats.
- The "Playing as" menu at the top lets you act as any player, including the test players, so you can make picks and winner picks as different people.
- The live ESPN feed is off in the demo. Rebuild it after code changes with `node tools/build-demo.mjs`.

## Get a link your friends can open

Pick one.

### Option 1: Render (recommended, about $7 a month)

1. Put this folder in a GitHub repository.
2. On render.com choose New, then Blueprint, and select the repo. It reads `render.yaml`. (Or create a Web Service by hand: runtime Node, start command `node server.mjs`, plan Starter, add a 1 GB disk mounted at `/var/data`, and set the environment variable `DATA_DIR=/var/data`.)
3. When it's live you get a link like `https://turkey-bowl.onrender.com`. That's the link you share.

Use a paid plan with a disk. Render's free plan sleeps when idle and wipes its files on every restart, which would lose your league and make the pick timer and live scores stop.

### Option 2: Railway or Fly.io

Both work the same way: deploy this folder, set the start command to `node server.mjs`, attach a volume, and set `DATA_DIR` to the volume's path. They provide the `PORT` automatically.

### Option 3: free, from your own computer, for the day

1. Run `node server.mjs`.
2. Install Cloudflare's `cloudflared` and run `cloudflared tunnel --url http://localhost:3000`. It prints a public `https://...trycloudflare.com` link.
3. Your computer has to stay on, awake and online the whole time, including during the draft and the games. It's fine for a trial, risky for game day.

## Before game day: test it

```
npm test
```

Runs 27 checks: a simulated 12-person league with two groups, live drafts, pick timer, auto-picks, winner picks, scoring, history, and restart persistence.

**Try it with yourself.** Create a league, open the League tab, and use Testing tools: "Fill to 12 players", randomize the groups, start both drafts, "Auto-draft to the end", then "Load sample stats and scores". Clear the stats before game day, or delete the test league and make a fresh one.

**Test it with real people.** Send the link to a few friends a few days early. Have two of them join, start a draft, and make a few picks.

**Test the ESPN feed.** On the deployed site, open League, scroll to "Live stats feed", pick a past game day, and press "Run feed test". Or from your computer:

```
node tools/feed-check.mjs 20261115
```

Compare a few of the printed lines to ESPN's box score for that game. I could not reach ESPN from where I built this, so this step matters. See "What I couldn't verify" below.

## Game-day checklist

1. Wednesday night: check the injury reports, fix the player pool (League tab), and load ESPN projections (Rankings tab).
2. Make sure everyone has joined, then randomize or edit the groups and draft order.
3. Start both drafts. Use Pause if you need to wait for someone.
4. Everyone makes their winner picks before each game's kickoff.
5. During the games the scores update by themselves. If a stat looks wrong, open Players and press Edit on that player. Edited stats stop following the feed. "Go back to feed" undoes it.
6. When the last game is final, save the season on the History tab.

## Scoring

ESPN's standard rules: 1 point per 25 passing yards, 4 per passing TD, -2 per interception or fumble lost, 1 per 10 rushing or receiving yards, 6 per rushing or receiving TD, 2 per 2-point conversion, and 1, 0.5 or 0 per catch (the commissioner chooses). Kickers: 3 for a field goal of 0 to 39 yards, 4 for 40 to 49, 5 for 50 or more, 1 per extra point, -2 for a missed 0 to 39 yard field goal, -1 for a missed 40 to 49 yard field goal, -1 for a missed extra point. Defense: sack 1, interception 2, fumble recovery 2, touchdown 6, safety 2, blocked kick 2, plus ESPN's points-allowed and yards-allowed tiers (a defense starts at 10 and loses points as it gives up more). A pick-six against a defense doesn't count against it.

Not included: ESPN's bonus points for 40-plus yard touchdowns and 100-yard games, and 2-point conversions from the live feed (the feed doesn't report them, so add them by hand with Edit). The kicker miss penalties follow ESPN's published standard rules, so check them against your own league's scoring page if you want an exact match. The commissioner can change scoring at any time, which recalculates everyone's totals.

Ties in the standings break by player points, then by number of correct winner picks.

## How people sign in

There are no passwords. Everyone picks a name the first time they open a link, and their browser remembers them. If someone switches devices or clears their browser, they can use "Copy my sign-in link" on the league page from the old device and open it on the new one. Anyone who has someone else's sign-in link can act as them, which is fine for a group of friends and not for strangers.

## What I couldn't verify

- **The ESPN feed.** It uses ESPN's public (unofficial) data endpoints, with no key. I wrote the parser against the format I expect and tested it with sample data, but I couldn't reach ESPN from where I built this, so I haven't seen it read a real game. ESPN can also change or block these endpoints. Run the feed test on a past game day to check, and keep Edit and the game override ready as a backup. Field-goal distances come from play-by-play; if they can't be read, kicks are counted as 0 to 39 yards and the app warns you.
- **Hosting.** I couldn't deploy it for you or test the Render file, so follow your host's current instructions if a step differs.
- **ESPN projections.** "Fetch from ESPN" calls ESPN's fantasy API, which I couldn't test. Pasting the numbers always works.
- **Player pool.** Built from depth charts and injury reports dated Nov 10 to Nov 17. Kickers weren't checked. Review it before the draft.

## Notes

- One server instance only. The league is kept in memory and saved to disk, so don't run two copies.
- Back up `data/db.json` (or your host's disk) if the league matters to you.
- Environment variables: `PORT` (default 3000), `DATA_DIR` (default `./data`), `FEED_ENABLED=false` to switch the ESPN feed off.
- The games and teams are set for Thanksgiving 2026 in `shared/logic.mjs`. A future year means updating that file.
