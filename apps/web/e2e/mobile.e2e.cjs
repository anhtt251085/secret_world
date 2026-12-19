/**
 * Sparkle Quest on a phone and a tablet (one-thumb controls, game/touch.ts): the play-full-screen card, the
 * floating thumb stick, auto-cast, the flick dash, the menu, and the left-hand wheel. Real touch input
 * (Chrome DevTools touch events), so the browser makes touch pointers just as a phone does.
 *
 * Needs the static demo served: npm run build:factory, then serve var/factory-demo/dist (python3 -m http.server 8765).
 * Usage: node e2e/mobile.e2e.cjs [URL] (default http://localhost:8765/factory.html); OUT_DIR for screenshots.
 */
const { chromium, devices } = require("playwright");

const URL_ = process.argv[2] || "http://localhost:8765/factory.html";
const OUT = process.env.OUT_DIR || ".";
const SAVE = {
  version: 1, score: 0, best: 0, coins: 10, gems: 0, xp: 130, stars: [], calmed: {},
  upgrades: { heart: 0, mana: 0, power: 0, treat: 0 }, pet: "puffbun", found: {}, won: false,
  story: { seen: ["prologue", "arrive:env_sakura_hills"], hero: "Mimi", you: "Alex", heart: 20, lullColor: null },
};

let failed = 0;
const step = async (name, fn) => {
  try {
    const note = await fn();
    console.log(`ok   ${name}${note ? ` — ${note}` : ""}`);
  } catch (e) {
    failed++;
    console.log(`FAIL ${name}: ${e.message}`);
  }
};
const must = (cond, msg) => {
  if (!cond) throw new Error(msg);
};

async function openGame(browser, device, name) {
  const ctx = await browser.newContext({ ...devices[device], locale: "en-US" });
  await ctx.addInitScript((save) => {
    if (!sessionStorage.getItem("seeded")) {
      sessionStorage.setItem("seeded", "1");
      localStorage.setItem("tla.game.v1", JSON.stringify(save));
    }
  }, SAVE);
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(URL_);
  await page.waitForSelector("[data-testid=demo-room] .scene canvas", { timeout: 60000 });
  const cdp = await ctx.newCDPSession(page);
  return { ctx, page, errors, cdp, name };
}

/** Touch input as a phone sends it: one or more fingers, moved over time. */
const touch = (cdp, type, points, timestamp) =>
  cdp.send("Input.dispatchTouchEvent", { type, touchPoints: points.map((p, i) => ({ x: p.x, y: p.y, id: i })), ...(timestamp ? { timestamp } : {}) });
async function drag(g, from, to, ms, holdMs = 0) {
  const steps = Math.max(2, Math.round(ms / 16));
  await touch(g.cdp, "touchStart", [from]);
  for (let i = 1; i <= steps; i++) {
    const k = i / steps;
    await touch(g.cdp, "touchMove", [{ x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k }]);
    await g.page.waitForTimeout(ms / steps);
  }
  for (let t = 0; t < holdMs; t += 100) {
    await touch(g.cdp, "touchMove", [to]);
    await g.page.waitForTimeout(100);
  }
  await touch(g.cdp, "touchEnd", []);
}
const hero = async (g) => (await g.page.locator(".scene").first().getAttribute("data-hero"))?.split(",").map(Number) ?? null;
const hud = (g) => g.page.locator("[data-testid=game-hud]");
const ds = async (g) => hud(g).evaluate((e) => ({ ...e.dataset }));

(async () => {
  const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });

  const g = await openGame(browser, "iPhone 13", "phone");
  const { page } = g;
  await step("phone gets the touch layout with auto-cast on", async () => {
    const d = await ds(g);
    must(d.touch === "1" && d.auto === "1", JSON.stringify({ touch: d.touch, auto: d.auto }));
    must(await page.locator("[data-testid=game-menu]").isVisible(), "no ☰ button");
    must(!(await page.locator("[data-testid=game-cast]").count()), "the cast button is still there");
  });
  await step("an island to play on, then the play-full-screen card", async () => {
    await page.locator("[data-env=env_sakura_hills]").click();
    await page.locator("[data-testid=play-cover]").waitFor({ timeout: 10000 });
    await page.locator("[data-testid=play-full]").click();
    await page.waitForTimeout(800);
    const box = await page.locator(".scene").first().boundingBox();
    const vp = page.viewportSize();
    must((await page.locator(".scene.full").count()) === 1, "scene not full");
    must(Math.abs(box.width - vp.width) < 2 && Math.abs(box.height - vp.height) < 2, `scene ${box.width}x${box.height} vs ${vp.width}x${vp.height}`);
    return `${box.width}x${box.height}`;
  });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${OUT}/mobile_portrait.png` });
  const vp = page.viewportSize();
  const mid = { x: vp.width * 0.45, y: vp.height * 0.6 };

  await step("thumb stick walks the way it is pushed, and stops on release", async () => {
    const a = await hero(g);
    await drag(g, mid, { x: mid.x + 70, y: mid.y }, 200, 1200);
    const b = await hero(g);
    await page.waitForTimeout(600);
    const c = await hero(g);
    must(a && b && c, "no hero position");
    // Camera right is roughly +x in the island view; the character must have moved that way.
    must(b[0] - a[0] > 0.6, `moved ${(b[0] - a[0]).toFixed(2)} m right`);
    must(Math.hypot(c[0] - b[0], c[1] - b[1]) < 0.4, "kept walking after release");
    return `moved ${(b[0] - a[0]).toFixed(2)} m`;
  });
  await step("the stick shows under the thumb while held", async () => {
    await touch(g.cdp, "touchStart", [mid]);
    await touch(g.cdp, "touchMove", [{ x: mid.x, y: mid.y - 40 }]);
    await page.waitForTimeout(150);
    const on = await page.locator("[data-testid=touch-stick]").getAttribute("data-on");
    await page.screenshot({ path: `${OUT}/mobile_stick.png` });
    await touch(g.cdp, "touchEnd", []);
    must(on === "1", `data-on=${on}`);
  });
  await step("a flick dashes", async () => {
    await page.waitForTimeout(900);
    const a = await hero(g);
    // As fast as a thumb flicks: the events carry the times a phone would give them (16 ms apart), however
    // long this slow software-rendered browser takes to deliver them.
    const t0 = Date.now() / 1000;
    const xs = [0, 30, 70, 120];
    await touch(g.cdp, "touchStart", [mid], t0);
    for (let i = 1; i < xs.length; i++) await touch(g.cdp, "touchMove", [{ x: mid.x - xs[i], y: mid.y }], t0 + i * 0.016);
    await touch(g.cdp, "touchEnd", [], t0 + xs.length * 0.016);
    const took = xs.length * 16;
    await page.waitForTimeout(500);
    const b = await hero(g);
    const gesture = await page.locator(".scene").first().getAttribute("data-gesture");
    must(gesture === "dash:flick", `gesture ${gesture} (flick took ${took} ms)`);
    return `${took} ms flick, hopped ${Math.hypot(b[0] - a[0], b[1] - a[1]).toFixed(2)} m`;
  });
  await step("standing still casts by itself and cheers Grumbles up", async () => {
    const before = Number((await ds(g)).score);
    let after = before;
    for (let i = 0; i < 60 && after <= before; i++) {
      await page.waitForTimeout(500);
      after = Number((await ds(g)).score);
    }
    must(after > before, `score stayed ${before}`);
    return `score ${before} -> ${after}`;
  });
  await page.screenshot({ path: `${OUT}/mobile_fight.png` });
  await step("a tap still walks to a spot", async () => {
    const a = await hero(g);
    await page.touchscreen.tap(vp.width * 0.3, vp.height * 0.72);
    await page.waitForTimeout(1500);
    const b = await hero(g);
    must(Math.hypot(b[0] - a[0], b[1] - a[1]) > 0.3, "did not move");
  });
  await step("the ☰ menu holds the panels and settings; the wheel moves to the left hand", async () => {
    await page.locator("[data-testid=game-menu]").tap();
    await page.locator("[data-testid=game-menu-panel]").waitFor();
    await page.screenshot({ path: `${OUT}/mobile_menu.png` });
    await page.locator("[data-testid=hand]").tap();
    await page.locator("[data-testid=game-menu-panel] .chip.on").tap();
    const cls = await hud(g).getAttribute("class");
    must(cls.includes("hand-left"), cls);
    const wheel = await page.locator("[data-testid=spell-bar]").boundingBox();
    must(wheel.x < vp.width / 2, `wheel at x=${wheel.x}`);
    await page.screenshot({ path: `${OUT}/mobile_lefthand.png` });
  });
  await step("auto-cast can be turned off: the cast button comes back", async () => {
    await page.locator("[data-testid=game-menu]").tap();
    await page.locator("[data-testid=auto-cast]").tap();
    await page.locator("[data-testid=game-menu-panel] .chip.on").tap();
    must((await ds(g)).auto === "0", "still on");
    must(await page.locator("[data-testid=game-cast]").isVisible(), "no cast button");
  });
  await step("no page errors on the phone", async () => must(!g.errors.length, g.errors.join("; ")));
  await g.ctx.close();

  const l = await openGame(browser, "iPhone 13 landscape", "phone sideways");
  await step("phone held sideways: the scene fills it and every button is on screen", async () => {
    await l.page.locator("[data-env=env_sakura_hills]").click();
    await l.page.locator("[data-testid=play-full]").click();
    await l.page.waitForTimeout(2000);
    const lv = l.page.viewportSize();
    const box = await l.page.locator(".scene").first().boundingBox();
    must(Math.abs(box.width - lv.width) < 2 && Math.abs(box.height - lv.height) < 2, `scene ${box.width}x${box.height}`);
    const rects = await l.page.locator("[data-testid=game-hud] button:visible").evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).map((r) => [r.left, r.top, r.right, r.bottom]));
    for (const [x0, y0, x1, y1] of rects) must(x0 >= 0 && y0 >= 0 && x1 <= lv.width && y1 <= lv.height, `button off screen ${[x0, y0, x1, y1]}`);
    await l.page.screenshot({ path: `${OUT}/mobile_landscape.png` });
    must(!l.errors.length, l.errors.join("; "));
    return `${rects.length} buttons`;
  });
  await l.ctx.close();

  const t = await openGame(browser, "iPad (gen 7)", "tablet");
  await step("tablet: touch layout and full-screen play", async () => {
    must((await ds(t)).touch === "1", "no touch layout");
    await t.page.locator("[data-env=env_sakura_hills]").click();
    await t.page.locator("[data-testid=play-full]").click();
    await t.page.waitForTimeout(2500);
    await t.page.screenshot({ path: `${OUT}/tablet.png` });
    must(!t.errors.length, t.errors.join("; "));
  });
  await t.ctx.close();

  // Computers keep the keyboard-and-mouse layout.
  const dctx = await browser.newContext({ viewport: { width: 1100, height: 900 } });
  const dp = await dctx.newPage();
  await dp.goto(URL_);
  await dp.waitForSelector("[data-testid=demo-room] .scene canvas", { timeout: 60000 });
  await step("desktop keeps the spell bar, the cast button and no cover", async () => {
    const d = await dp.locator("[data-testid=game-hud]").evaluate((e) => ({ ...e.dataset }));
    must(d.touch === "0" && d.auto === "0", JSON.stringify(d));
    must(!(await dp.locator("[data-testid=play-cover]").count()), "cover on desktop");
  });
  await dctx.close();
  await browser.close();
  console.log(failed ? `${failed} FAILED` : "all mobile checks passed");
  process.exit(failed ? 1 : 0);
})();
