/**
 * Browser end-to-end check of the room with real 3D models.
 *
 * Needs: `make models`, the API (`make dev`) and the web dev server (`make web`) running, and
 * Playwright with Chromium available (`npx playwright install chromium` if it is not).
 *   node apps/web/e2e/room-models.e2e.cjs            # WEB_URL / API_URL override the defaults
 *
 * Flow: onboard -> VRM avatar loads -> starter chair is a real model -> buy + place the sofa
 * (fake payments) -> tap = hop + hearts -> greeting = wave + speech bubble -> credits ->
 * no page errors.
 * Screenshots go to $OUT_DIR (default: the system temp dir).
 */
const assert = require("node:assert/strict");
const os = require("node:os");
const path = require("node:path");
const { chromium } = require("playwright");

const WEB = process.env.WEB_URL ?? "http://localhost:5173";
const API = process.env.API_URL ?? "http://localhost:8000";
const OUT = process.env.OUT_DIR ?? os.tmpdir();

(async () => {
  const user = `e2e_${Date.now()}`;
  const H = { "x-dev-user": user, "content-type": "application/json" };
  const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  const page = await browser.newPage({ locale: "ja-JP", viewport: { width: 1100, height: 900 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  const scene = page.locator(".scene");
  const step = (msg) => console.log(`✓ ${msg}`);

  await page.goto(WEB);
  await page.locator("input").first().fill(user);
  await page.getByRole("button").click();
  await page.locator(".card input").first().fill("ハナ");
  await page.locator("input[type=checkbox]").check();
  // Assembled looks: three options from approved parts; pick the second, sleepy style.
  await page.locator(".looks .chip").nth(1).click();
  await page.waitForFunction(() => document.querySelectorAll("[data-testid=look-option]").length === 3);
  await page.locator("[data-testid=look-option]").nth(1).click();
  // 2D layered preview (the default) of the chosen look, with drawn thumbnails on the three options.
  await page.waitForFunction(() => document.querySelectorAll("[data-testid=look-option] img").length === 3);
  await page.waitForSelector("[data-testid=look-preview][data-view='2d'] svg [data-layer=eyes]");
  const layerCount = await page.locator("[data-testid=look-preview] svg [data-layer]").count();
  assert.ok(layerCount >= 10, `2D look drawn as layers (${layerCount})`);
  await page.locator("[data-testid=look-preview] svg").click();
  await page.waitForTimeout(400);
  await page.locator(".looks").screenshot({ path: path.join(OUT, "e2e-looks-2d.png") });
  step(`look picker: 2D preview with ${layerCount} layers, waves on tap`);
  // Switch to the 3D turntable.
  await page.locator(".view-switch [data-view='3d']").click();
  await page.waitForSelector("[data-testid=look-preview][data-view='3d'] canvas");
  await page.waitForFunction(() => document.querySelectorAll("[data-testid=look-option] img").length === 3);
  const tt = await page.locator("[data-testid=look-preview]").boundingBox();
  await page.mouse.move(tt.x + tt.width * 0.3, tt.y + tt.height / 2);
  await page.mouse.down();
  await page.mouse.move(tt.x + tt.width * 0.7, tt.y + tt.height / 2, { steps: 5 });
  await page.mouse.up();
  // Try on clothes in the preview: a second top swaps out the first, and nothing is bought.
  await page.waitForSelector("[data-testid=try-on] [data-sku=hoodie_mint]");
  await page.locator("[data-testid=try-on] [data-sku=tee_white]").click();
  await page.locator("[data-testid=try-on] [data-sku=hat_straw]").click();
  await page.locator("[data-testid=try-on] [data-sku=hoodie_mint]").click();
  const pressed = await page.locator("[data-testid=try-on] [aria-pressed=true]").evaluateAll((els) => els.map((e) => e.dataset.sku).sort());
  assert.deepEqual(pressed, ["hat_straw", "hoodie_mint"]);
  await page.waitForTimeout(600);
  await page.locator(".looks").screenshot({ path: path.join(OUT, "e2e-looks.png") });
  step("look picker: 3D turntable preview, 3 rendered thumbnails, clothes try-on");
  // Try-on carries over to the 2D preview, drawn as its own layers.
  await page.locator(".view-switch [data-view='2d']").click();
  await page.waitForSelector("[data-testid=look-preview] svg [data-layer=hat]");
  assert.equal(await page.locator("[data-testid=look-preview] svg").getAttribute("data-wearing"), "hat_straw,hoodie_mint");
  await page.waitForTimeout(2000);
  await page.locator(".looks").screenshot({ path: path.join(OUT, "e2e-looks-2d-tryon.png") });
  step("2D preview wears the tried-on hat and hoodie");
  await page.locator(".card > button").click();

  const t0 = Date.now();
  await page.waitForSelector('.scene[data-avatar="animal2d"]', { timeout: 60_000 });
  const chars = await (await fetch(`${API}/v1/characters`, { headers: H })).json();
  assert.equal(chars[0].family_id, "chibi_biped_v1");
  assert.ok(chars[0].appearance.dna.parts.ears, "assembled look saved with its parts");
  const inv = await (await fetch(`${API}/v1/inventory`, { headers: H })).json();
  assert.ok(!inv.items.some((i) => i.sku === "hoodie_mint"), "try-on does not buy anything");
  step(`assembled look saved (${chars[0].appearance.dna.species}, ${Object.keys(chars[0].appearance.dna.parts).length} parts)`);

  step(`character loaded (${Date.now() - t0} ms)`);
  await page.waitForSelector('.scene[data-environment="env_cozy_home"][data-items-models="4"]', { timeout: 30_000 });
  assert.equal(await scene.getAttribute("data-items-placeholders"), "0");
  step("character placed in the cozy starter room; starter items drawn as cozy props");
  await page.screenshot({ path: path.join(OUT, "e2e_room.png") });

  const req = page.request;
  const checkout = await (await req.post(`${API}/v1/checkout`, { headers: H, data: { sku: "sofa_cloud", idempotency_key: `k-${Date.now()}` } })).json();
  const orderId = checkout.order?.id ?? checkout.id;
  assert.equal((await req.post(`${API}/v1/dev/payments/fake/${orderId}/pay`, { headers: H })).status(), 200);
  const [character] = await (await req.get(`${API}/v1/characters`, { headers: H })).json();
  const room = await (await req.get(`${API}/v1/characters/${character.id}/room`, { headers: H })).json();
  const inventory = await (await req.get(`${API}/v1/inventory`, { headers: H })).json();
  const sofa = (inventory.entitlements ?? inventory.items ?? inventory).find((e) => e.sku === "sofa_cloud");
  assert.ok(sofa, "sofa granted after payment");
  const items = room.items.map(({ entitlement_id, x, z, rotation_deg }) => ({ entitlement_id, x, z, rotation_deg }));
  items.push({ entitlement_id: sofa.id, x: 1.5, z: 1.5, rotation_deg: 0 });
  const put = await req.put(`${API}/v1/rooms/${room.id}/layout`, { headers: H, data: { layout_version: room.layout_version, items } });
  assert.equal(put.status(), 200, await put.text());
  await page.waitForSelector('.scene[data-items-models="5"]', { timeout: 30_000 });
  step("purchased cloud sofa placed in the room (live event)");

  // Tapping the floor walks the character there, around the furniture.
  const sbox = await scene.boundingBox();
  await page.locator(".scene canvas").click({ position: { x: sbox.width * 0.3, y: sbox.height * 0.85 } });
  await page.waitForSelector('.scene[data-gesture="walk:tap"]', { timeout: 5_000 });
  step("tapping the floor walks the character there");
  await page.locator('.env[data-sku="env_neon_rain"]').click();
  await page.waitForSelector('.scene[data-environment="env_neon_rain"]', { timeout: 30_000 });
  await page.screenshot({ path: path.join(OUT, "e2e_room_night.png") });
  step("bought the Neon Rain district in the picker (fake store) and switched to it");

  const box = await scene.boundingBox();
  await page.waitForTimeout(800);
  // The speech bubble is pinned above the character's head: tap just below it.
  const head = await page.locator(".speech-bubble").evaluate((b) => ({ x: parseFloat(b.style.left), y: parseFloat(b.style.top) }));
  await page.locator(".scene canvas").click({ position: { x: head.x, y: Math.min(box.height - 2, head.y + box.height * 0.06) } });
  await page.waitForSelector('.scene[data-gesture="hop:procedural"][data-effect="hearts"]', { timeout: 5_000 });
  step("tapping the character makes her hop with a burst of hearts");
  await page.waitForTimeout(2_000);

  await page.locator("textarea").fill("こんにちは");
  await page.keyboard.press("Enter");
  await page.waitForSelector('.scene[data-gesture^="wave:"]', { timeout: 15_000 });
  step(`greeting reply played gesture ${await scene.getAttribute("data-gesture")}`);
  await page.waitForSelector('.speech-bubble[data-visible="true"]', { timeout: 5_000 });
  assert.match(await page.locator(".speech-bubble").innerText(), /こんにちは/);
  step("reply shown in a speech bubble above her head");
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(OUT, "e2e_wave.png") });

  // The room draws the character as 2D layered art by default; the switch brings back the 3D placeholder.
  await page.locator(".room .view-switch [data-view='3d']").click();
  await page.waitForSelector('.scene[data-avatar="animal"]', { timeout: 15_000 });
  await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(OUT, "e2e_room_3d.png") });
  await page.locator(".room .view-switch [data-view='2d']").click();
  await page.waitForSelector('.scene[data-avatar="animal2d"]', { timeout: 15_000 });
  step("room switches between the 2D character and the 3D placeholder");

  await page.locator("details.credits summary").click();
  const credits = await page.locator("details.credits li").allInnerTexts();
  assert.ok(credits.some((c) => c.includes("Kenney")), "the room kit is credited");
  assert.ok(!credits.some((c) => c.includes("fixture")), "test fixtures are not credited in the app");
  step(`${credits.length} model credits shown`);

  assert.deepEqual(errors, [], "no page errors");
  step(`no page errors; screenshots in ${OUT}`);
  await browser.close();
})().catch((e) => {
  console.error("✗", e.message);
  process.exit(1);
});
