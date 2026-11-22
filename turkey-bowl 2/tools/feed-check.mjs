// Checks the ESPN feed against any past game day so you can verify it before Thanksgiving.
// Usage: node tools/feed-check.mjs 20261115        (a date, YYYYMMDD; default is Sunday Nov 15, 2026)
//        node tools/feed-check.mjs 20261115 --full  (print every player line)
import { getScoreboard, getSummary, parseSummary } from "../server/espn.mjs";

const date = (process.argv[2] || "20261115").replace(/\D/g, "");
const full = process.argv.includes("--full");

try {
  const events = await getScoreboard(date);
  if (!events.length) console.log(`ESPN returned no games for ${date}.`);
  for (const ev of events) {
    console.log(`\n${ev.away.abbr} at ${ev.home.abbr}   ${ev.away.score ?? "-"} to ${ev.home.score ?? "-"}   (${ev.state})`);
    if (ev.state === "pre") continue;
    try {
      const parsed = parseSummary(await getSummary(ev.espnId));
      const rows = Object.entries(parsed.players);
      console.log(`  ${rows.length} players read`);
      Object.entries(parsed.dst).forEach(([t, v]) => console.log(`  ${t} D/ST ${JSON.stringify(v)}`));
      (full ? rows : rows.slice(0, 12)).forEach(([k, v]) => console.log(`  ${k.replace("|", " ")} ${JSON.stringify(v)}`));
      if (!full && rows.length > 12) console.log(`  ... ${rows.length - 12} more (use --full)`);
      parsed.warnings.forEach((w) => console.log(`  WARNING: ${w}`));
    } catch (e) {
      console.log(`  Box score failed: ${e.message}`);
    }
  }
  console.log("\nCompare a few lines against ESPN's box score for the same game. If they match, the feed is reading correctly.");
} catch (e) {
  console.error(`Could not reach ESPN: ${e.message}`);
  process.exitCode = 1;
}
