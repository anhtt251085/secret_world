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
  // Talking: a stand-in for the microphone (headless Chromium has none) and a recorder for spoken replies.
  await page.addInitScript(() => {
    window.__heard = "";
    window.__spoken = [];
    window.SpeechRecognition = class {
      start() {
        setTimeout(() => {
          this.onresult?.({ results: [[{ transcript: window.__heard }]] });
          this.onend?.();
        }, 300);
      }
      stop() {}
      abort() {}
    };
    if (window.speechSynthesis) {
      window.speechSynthesis.speak = (u) => window.__spoken.push({ text: u.text, lang: u.lang, rate: u.rate, pitch: u.pitch });
      window.speechSynthesis.cancel = () => {};
    }
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  const scene = page.locator(".scene");
  const step = (msg) => console.log(`✓ ${msg}`);
  // Wishlight story scenes hold the game (taps move the conversation on): skip one if it shows up.
  const skipStory = async (timeout = 10_000) => {
    const dialog = page.locator("[data-testid=story-dialog]");
    try {
      await dialog.waitFor({ timeout });
    } catch {
      return null;
    }
    const beat = await dialog.getAttribute("data-beat");
    await page.locator("[data-testid=story-skip]").click();
    await dialog.waitFor({ state: "detached", timeout: 5_000 });
    return beat;
  };

  await page.goto(WEB);
  await page.locator("input").first().fill(user);
  await page.getByRole("button").click();
  await page.locator(".card input").first().fill("ハナ");
  await page.locator("input[type=checkbox]").check();
  // The character's voice: pick one and hear a sample greeting in it.
  await page.locator("select").filter({ has: page.locator("option[value=sweet]") }).selectOption("sweet");
  const [sample] = await Promise.all([
    page.waitForResponse((r) => r.url().includes("/v1/voices/sweet/sample")),
    page.locator(".voice-preview").click(),
  ]);
  assert.equal(sample.status(), 200);
  assert.equal(sample.headers()["content-type"], "audio/wav");
  step(`voice sample "sweet" (${sample.headers()["x-voice-engine"]}, ${sample.headers()["x-voice-seconds"]} s)`);
  // Assembled looks: three options from approved parts; pick the second, sleepy style.
  await page.locator(".looks .chip").nth(1).click();
  await page.waitForFunction(() => document.querySelectorAll("[data-testid=look-option]").length === 3);
  await page.locator("[data-testid=look-option]").nth(1).click();
  // v2 chibi preview (the default) of the chosen look, with drawn thumbnails on the three options.
  await page.waitForFunction(() => document.querySelectorAll("[data-testid=look-option] img").length === 3);
  await page.waitForSelector("[data-testid=look-preview][data-view='chibi'] svg [data-layer=face]");
  const layerCount = await page.locator("[data-testid=look-preview] svg [data-layer]").count();
  assert.ok(layerCount >= 12, `chibi drawn as layers (${layerCount})`);
  // Skin tone is the user's pick from curated swatches.
  const tone = await page.locator("[data-testid=skin-tones] [data-skin]").nth(3).getAttribute("data-skin");
  await page.locator("[data-testid=skin-tones] [data-skin]").nth(3).click();
  await page.waitForFunction((c) => document.querySelector("[data-testid=look-preview] svg").innerHTML.includes(c), tone);
  // A tap plays a reaction: expression and a manga emote.
  await page.locator("[data-testid=look-preview] svg").click();
  await page.waitForFunction(() => document.querySelector("[data-testid=look-preview] svg").dataset.emote);
  await page.waitForTimeout(300);
  await page.locator(".looks").screenshot({ path: path.join(OUT, "e2e-looks-chibi.png") });
  step(`look picker: chibi preview with ${layerCount} layers, skin tone picked, reacts on tap`);
  // Try on clothes in the preview: a second top swaps out the first, and nothing is bought.
  await page.waitForSelector("[data-testid=try-on] [data-sku=hoodie_mint]");
  await page.locator("[data-testid=try-on] [data-sku=tee_white]").click();
  await page.locator("[data-testid=try-on] [data-sku=hat_straw]").click();
  await page.locator("[data-testid=try-on] [data-sku=hoodie_mint]").click();
  const pressed = await page.locator("[data-testid=try-on] [aria-pressed=true]").evaluateAll((els) => els.map((e) => e.dataset.sku).sort());
  assert.deepEqual(pressed, ["hat_straw", "hoodie_mint"]);
  await page.waitForSelector("[data-testid=look-preview] svg [data-layer=hat]");
  assert.equal(await page.locator("[data-testid=look-preview] svg").getAttribute("data-wearing"), "hat_straw,hoodie_mint");
  await page.waitForTimeout(1500);
  await page.locator(".looks").screenshot({ path: path.join(OUT, "e2e-looks-chibi-tryon.png") });
  step("chibi preview wears the tried-on hat and hoodie");
  // The magic set: one item per slot, so the witch dress and hat replace the hoodie and the straw hat.
  for (const sku of ["dress_witch", "hat_witch", "cape_hooded"]) await page.locator(`[data-testid=try-on] [data-sku=${sku}]`).click();
  const magic = await page.locator("[data-testid=try-on] [aria-pressed=true]").evaluateAll((els) => els.map((e) => e.dataset.sku).sort());
  assert.deepEqual(magic, ["cape_hooded", "dress_witch", "hat_witch"]);
  await page.waitForSelector("[data-testid=look-preview] svg [data-layer=cape]");
  const worn = (await page.locator("[data-testid=look-preview] svg").getAttribute("data-wearing")).split(",").sort();
  assert.deepEqual(worn, ["cape_hooded", "dress_witch", "hat_witch"]);
  await page.waitForTimeout(800);
  await page.locator(".looks").screenshot({ path: path.join(OUT, "e2e-looks-magic.png") });
  step("chibi preview wears the magic set: witch dress, witch hat, hooded cape");
  // The Halloween set swaps the hat and the accessory: pumpkin hat for the witch hat, bat wings for the cape.
  for (const sku of ["hat_pumpkin", "wings_bat"]) await page.locator(`[data-testid=try-on] [data-sku=${sku}]`).click();
  const spooky = await page.locator("[data-testid=try-on] [aria-pressed=true]").evaluateAll((els) => els.map((e) => e.dataset.sku).sort());
  assert.deepEqual(spooky, ["dress_witch", "hat_pumpkin", "wings_bat"]);
  await page.waitForSelector("[data-testid=look-preview] svg [data-layer=wingL]");
  await page.waitForTimeout(800);
  await page.locator(".looks").screenshot({ path: path.join(OUT, "e2e-looks-halloween.png") });
  step("chibi preview wears the Halloween set: pumpkin hat and bat wings");
  // Whole sets in one tap, one item per slot: the fairy garden, then Tết & Mid-Autumn.
  const onNow = async () => (await page.locator("[data-testid=try-on] [aria-pressed=true]").evaluateAll((els) => els.map((e) => e.dataset.sku))).sort();
  await page.locator("[data-testid=try-on] [data-set=fairy]").click();
  assert.deepEqual(await onNow(), ["crown_flower", "dress_fairy", "mask_fairy", "shoes_petal", "wand_star", "wings_fairy"]);
  await page.waitForFunction(() => (document.querySelector("[data-testid=look-preview] svg")?.getAttribute("data-wearing") ?? "").includes("wings_fairy"));
  await page.waitForTimeout(800);
  await page.locator(".looks").screenshot({ path: path.join(OUT, "e2e-looks-fairy.png") });
  step("chibi preview wears the whole fairy set from one tap");
  await page.locator("[data-testid=try-on] [data-set=vn_festival]").click();
  assert.deepEqual(await onNow(), ["ao_dai", "envelope_lixi", "hat_nonla"]);
  await page.waitForTimeout(800);
  await page.locator(".looks").screenshot({ path: path.join(OUT, "e2e-looks-vn.png") });
  step("chibi preview wears the Tết set: áo dài, nón lá and a lucky envelope");
  await page.locator(".card > button").click();

  const t0 = Date.now();
  await page.waitForSelector('.scene[data-avatar="chibi2d"]', { timeout: 60_000 });
  const chars = await (await fetch(`${API}/v1/characters`, { headers: H })).json();
  assert.equal(chars[0].family_id, "chibi_biped_v1");
  assert.ok(chars[0].appearance.dna.parts.ears, "assembled look saved with its parts");
  assert.ok(chars[0].appearance.dna.parts.hair, "v2 look has hair");
  assert.equal(chars[0].appearance.dna.palette.skin, tone, "the chosen skin tone is saved with the look");
  const inv = await (await fetch(`${API}/v1/inventory`, { headers: H })).json();
  assert.ok(!inv.items.some((i) => i.sku === "hoodie_mint"), "try-on does not buy anything");
  step(`assembled look saved (${chars[0].appearance.dna.species}, ${Object.keys(chars[0].appearance.dna.parts).length} parts)`);

  step(`character loaded (${Date.now() - t0} ms)`);
  await page.waitForSelector('.scene[data-environment="env_cozy_home"][data-items-models="4"]', { timeout: 30_000 });
  assert.equal(await scene.getAttribute("data-items-placeholders"), "0");
  step("character placed in the cozy starter room; starter items drawn as cozy props");
  await page.screenshot({ path: path.join(OUT, "e2e_room.png") });
  {
    // Wishlight: the prologue starts at home. The character wakes and asks for a name.
    const hud = page.locator("[data-testid=game-hud]");
    const dialog = page.locator("[data-testid=story-dialog]");
    await dialog.waitFor({ timeout: 15_000 });
    assert.equal(await dialog.getAttribute("data-beat"), "prologue");
    for (let i = 0; i < 6 && !(await page.locator("[data-testid=story-input]").count()); i++) await page.locator("[data-testid=story-next]").click();
    await page.locator("[data-testid=story-input]").fill("Mochi");
    await page.keyboard.press("Enter");
    await page.waitForSelector('[data-testid=story-dialog][data-step="2"]', { timeout: 5_000 });
    await page.screenshot({ path: path.join(OUT, "e2e_story.png") });
    await page.locator("[data-testid=story-skip]").click();
    await dialog.waitFor({ state: "detached", timeout: 5_000 });
    assert.match(await hud.getAttribute("data-story"), /prologue/);
    assert.equal(await hud.getAttribute("data-objective"), "story.obj.travel");
    assert.equal(await hud.getAttribute("data-heart"), "100");
    step("Wishlight prologue: the character wakes, is named, and the story points to Sakura Hills (Heartlight full)");
  }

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
  await page.locator(".scene canvas").click({ position: { x: sbox.width * 0.3, y: sbox.height * 0.72 } });
  await page.waitForSelector('.scene[data-gesture="walk:tap"]', { timeout: 5_000 });
  step("tapping the floor walks the character there");
  // The painted rooms: buy two in the picker and walk into each.
  for (const [sku, shot] of [["env_sakura_tearoom", "e2e_room_sakura.png"], ["env_under_sea", "e2e_room_sea.png"]]) {
    await page.locator(`.env[data-sku="${sku}"]`).click();
    await page.waitForSelector(`.scene[data-environment="${sku}"]`, { timeout: 30_000 });
    await page.waitForTimeout(1500);
    await page.screenshot({ path: path.join(OUT, shot) });
  }
  step("bought the Sakura Tea Room and Under the Sea rooms and moved into each");
  // The painted open worlds: buy two, walk around the plaza in one.
  for (const [sku, shot] of [["env_sakura_hills", "e2e_world_sakura.png"], ["env_lantern_town", "e2e_world_lantern.png"]]) {
    await page.locator(`.env[data-sku="${sku}"]`).click();
    await page.waitForSelector(`.scene[data-environment="${sku}"]`, { timeout: 30_000 });
    await scene.scrollIntoViewIfNeeded();
    assert.equal(await skipStory(), `arrive:${sku}`); // Pip's first words on a hushed island
    await page.waitForTimeout(800);
    assert.ok(Number(await scene.getAttribute("data-hush")) > 0.5, "a hushed island starts grey");
    await scene.screenshot({ path: path.join(OUT, shot) });
  }
  {
    const wb = await scene.boundingBox();
    await page.locator(".scene canvas").click({ position: { x: wb.width * 0.7, y: wb.height * 0.8 } });
    await page.waitForSelector('.scene[data-gesture="walk:tap"]', { timeout: 5_000 });
    await page.waitForTimeout(1500);
    await scene.screenshot({ path: path.join(OUT, "e2e_world_walk.png") });
  }
  step("bought the Sakura Hills and Lantern Old Town worlds, moved into each and walked the plaza");
  {
    // Sparkle Quest: Grumbles roam the open world; the space bar casts at the nearest one and calming
    // one scores. (Lantern Old Town is the world we are in.)
    const hud = page.locator("[data-testid=game-hud]");
    await page.waitForFunction(() => Number(document.querySelector("[data-testid=game-hud]")?.getAttribute("data-monsters")) > 0, null, { timeout: 15_000 });
    const before = Number(await hud.getAttribute("data-score"));
    for (let i = 0; i < 60 && Number(await hud.getAttribute("data-score")) <= before; i++) {
      await page.keyboard.press("Space");
      await page.waitForTimeout(400);
    }
    const after = Number(await hud.getAttribute("data-score"));
    assert.ok(after > before, `casting spells calmed a Grumble and scored (${before} -> ${after})`);
    await page.locator("[data-testid=wish-burst]").click(); // full Heartlight from the prologue
    await page.waitForSelector('[data-testid=game-hud][data-heart="0"]', { timeout: 5_000 });
    await scene.screenshot({ path: path.join(OUT, "e2e_game.png") });
    step(`Sparkle Quest: Grumbles in the world, spells cast with the space bar, score ${before} -> ${after}; Wish Burst spent Heartlight`);
  }
  await page.locator('.env[data-sku="env_neon_rain"]').click();
  await page.waitForSelector('.scene[data-environment="env_neon_rain"]', { timeout: 30_000 });
  await page.screenshot({ path: path.join(OUT, "e2e_room_night.png") });
  step("bought the Neon Rain district in the picker (fake store) and switched to it");
  await skipStory();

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
  assert.ok(Number(await page.locator("[data-testid=game-hud]").getAttribute("data-heart")) >= 15, "talking fills Heartlight");
  await page.waitForSelector('.speech-bubble[data-visible="true"]', { timeout: 5_000 });
  assert.match(await page.locator(".speech-bubble").innerText(), /こんにちは/);
  step("reply shown in a speech bubble above her head");
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(OUT, "e2e_wave.png") });

  // A compliment makes her shy, and a cheer word makes her jump with both arms up (motion clips).
  for (const [text, gesture] of [
    ["かわいいね", "shy"],
    ["すごい！", "cheer"],
  ]) {
    await page.waitForTimeout(2_200);
    await page.locator("textarea").fill(text);
    await page.keyboard.press("Enter");
    await page.waitForSelector(`.scene[data-gesture="${gesture}:procedural"]`, { timeout: 15_000 });
    await page.waitForTimeout(700);
    await page.screenshot({ path: path.join(OUT, `e2e_${gesture}.png`) });
  }
  step("compliment and cheer replies played the shy and cheer motion clips");

  // The tone follows the user: a tired message gets a calm, comforting reply and a gentle nod...
  await page.waitForTimeout(2_200);
  await page.locator("textarea").fill("今日はつかれた…");
  await page.keyboard.press("Enter");
  await page.waitForSelector('.scene[data-tone="low:neon:down"]', { timeout: 15_000 });
  await page.waitForSelector('.scene[data-gesture="nod:procedural"]', { timeout: 5_000 });
  assert.match(await page.locator(".speech-bubble").innerText(), /ここにいるよ/);
  assert.ok(await page.locator(".speech-bubble.tone-low").count(), "calm bubble");
  step("a tired message got a calm, comforting reply with a nod");
  // ...and a lively greeting said out loud gets a bouncy reply, read aloud quicker and brighter.
  await page.waitForTimeout(2_200);
  await page.evaluate(() => (window.__heard = "やっほー！こんにちは！！"));
  const voiceReply = page.waitForResponse((r) => /\/messages\/[^/]+\/voice$/.test(r.url()), { timeout: 20_000 });
  await page.locator(".chat-input .talk").click();
  await page.waitForSelector('.scene[data-tone^="high:neon"]', { timeout: 15_000 });
  // The reply is said in the character's own cute voice (a clip from the API), not the device's voice.
  const clip = await voiceReply;
  assert.equal(clip.status(), 200);
  assert.equal(clip.headers()["content-type"], "audio/wav");
  await page.waitForSelector('.scene[data-talk^="character:"]', { timeout: 10_000 });
  const talked = await scene.getAttribute("data-talk");
  assert.ok(Number(talked.split(":")[1]) > 0.3, `clip length ${talked}`);
  assert.equal(await page.evaluate(() => window.__spoken.length), 0, "device voice not used");
  await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(OUT, "e2e_talk.png") });
  step(`talking: "${await page.locator(".chat .line.user").last().innerText()}" -> reply said in the character's voice (${clip.headers()["x-voice-engine"]}, ${talked.split(":")[1]} s)`);
  // Without the character's voice (e.g. today's voice budget used up) the device voice takes over.
  await page.route(/\/messages\/[^/]+\/voice$/, (route) => route.fulfill({ status: 429, contentType: "application/json", body: '{"error":{"code":"voice_daily_limit","message":"limit"}}' }));
  await page.waitForTimeout(2_200);
  await page.evaluate(() => (window.__heard = "やっほー！またあそぼ！！"));
  await page.locator(".chat-input .talk").click();
  const spoken = await page.waitForFunction(() => window.__spoken.at(-1), null, { timeout: 15_000 }).then((h) => h.jsonValue());
  assert.equal(spoken.lang, "ja-JP");
  assert.ok(spoken.rate > 1 && spoken.pitch > 1.2, `lively voice ${JSON.stringify(spoken)}`);
  assert.ok(!/[\u{1F300}-\u{1FAFF}]/u.test(spoken.text), "no emoji read aloud");
  await page.waitForSelector('.scene[data-talk^="device:"]', { timeout: 5_000 });
  await page.unroute(/\/messages\/[^/]+\/voice$/);
  // The browser logs the 429 the fallback was tested with; that one is expected.
  errors.splice(0, errors.length, ...errors.filter((e) => !e.includes("status of 429")));
  step(`fallback: device voice said "${spoken.text}" (rate ${spoken.rate})`);

  await page.locator("details.credits summary").click();
  const credits = await page.locator("details.credits li").allInnerTexts();
  assert.ok(credits.some((c) => c.includes("Kenney")), "the room kit is credited");
  assert.ok(credits.some((c) => c.includes("VAIS-1000") && c.includes("CC BY 4.0")), "the Vietnamese voice is credited");
  assert.ok(!credits.some((c) => c.includes("fixture")), "test fixtures are not credited in the app");
  step(`${credits.length} credits shown (models and voices)`);

  assert.deepEqual(errors, [], "no page errors");
  step(`no page errors; screenshots in ${OUT}`);
  await browser.close();
})().catch((e) => {
  console.error("✗", e.message);
  process.exit(1);
});
