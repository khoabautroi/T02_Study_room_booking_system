const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const { createServer } = require("node:http");
const path = require("node:path");
const { chromium } = require("playwright-core");
const esbuild = require("esbuild");
const { journey } = require("./journey.cjs");

const root = path.resolve(__dirname, "../..");
const dependency = name => path.dirname(require.resolve(name + "/package.json"));
const html = '<!doctype html><html lang="vi"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><style>html,body,#app{height:100%;margin:0}#app{display:flex}</style><div id="app"></div><script src="/app.js"></script></html>';

async function run() {
  const bundle = await esbuild.build({
    absWorkingDir: root, entryPoints: [path.join(__dirname, "entry.jsx")], bundle: true, write: false, jsx: "automatic",
    resolveExtensions: [".web.tsx", ".web.ts", ".web.js", ".tsx", ".ts", ".jsx", ".js", ".json"],
    alias: { "react-native": dependency("react-native-web"), "react-native-web": dependency("react-native-web"),
      react: dependency("react"), "react-dom": dependency("react-dom") },
    define: { __DEV__: "true", "process.env.NODE_ENV": '"development"', "process.env.EXPO_PUBLIC_MY_BOOKINGS_FIXTURE": '"error"',
      "process.env.EXPO_PUBLIC_AUTH_FIXTURE": '"data"', "process.env.EXPO_PUBLIC_ROOM_SCENARIO": '"detail-error"' },
  });
  const bytes = bundle.outputFiles[0].contents;
  console.log("SHA-256", createHash("sha256").update(bytes).digest("hex"));
  const server = createServer((req, res) => {
    if (req.url === "/app.js") { res.setHeader("Content-Type", "text/javascript"); res.end(bytes); }
    else { res.setHeader("Content-Type", "text/html; charset=utf-8"); res.end(html); }
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  let browser;
  try {
    browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
    for (const viewport of [{width: 360, height: 640}, {width: 412, height: 915}]) {
      const context = await browser.newContext({ viewport, deviceScaleFactor: 1, isMobile: true, hasTouch: true,
        timezoneId: "Asia/Ho_Chi_Minh", locale: "vi-VN" });
      try {
        const page = await context.newPage();
        page.setDefaultTimeout(9000);
        const errors = [];
        page.on("pageerror", err => errors.push(err.message));
        const cdp = await context.newCDPSession(page);
        await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets: {top: 24, bottom: 20, left: 0, right: 0} });
        await page.clock.install({time: new Date("2026-12-14T08:35:00+07:00")});
        await page.goto("http://127.0.0.1:" + server.address().port);
        await journey(page, viewport);
        assert.deepEqual(errors, []);
        console.log("PASS", viewport, "guest / student / staff / student");
      } finally { await context.close(); }
    }
  } finally {
    if (browser) await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
}
run().catch(err => { console.error(err); process.exitCode = 1; });
