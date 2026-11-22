import { createApp } from "./server/app.mjs";

const port = Number(process.env.PORT) || 3000;
const app = createApp();
app.start(port).then((p) => {
  console.log(`Turkey Bowl is running on http://localhost:${p}`);
  console.log(`Data folder: ${process.env.DATA_DIR || "./data"}`);
});

const shutdown = () => { app.stop().then(() => process.exit(0)); };
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
