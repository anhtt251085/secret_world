/**
 * Wishlight's dialogue box, postcards and Wish Book (docs/v2_story.md). The director (game/director.ts) decides
 * which beat plays; this only shows it and sends the answers back through activeGame().story.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import type { MessageKey } from "../i18n";
import { cardSvg, type CardArt } from "../render/cozyRoom25d";
import { lullArt, monsterArt, petArt, pipArt } from "../game/art";
import { activeGame } from "../game/layer";
import { loadPostcards, savePostcard } from "../game/postcards";
import { PETS, WORLDS, worldRules } from "../game/rules";
import { useGame } from "../game/store";
import { beatById, LULL_COLORS, MYSTERY, type StoryState } from "../game/story";

type T = (key: MessageKey, params?: Record<string, string>) => string;

const svgUrl = (art: CardArt) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(cardSvg(art))}`;

/** The names and places a line may mention. */
export function storyParams(t: T, story: StoryState, sku?: string | null): Record<string, string> {
  const w = worldRules(sku);
  const p = useGame.getState().progress;
  return {
    hero: story.hero || t("story.defaultHero"),
    you: story.you || t("story.defaultYou"),
    guardian: w ? t(`story.guardian.${w.monster.id}` as MessageKey) : "",
    island: sku ? t(`story.island.${sku}` as MessageKey) : "",
    n: String(p.stars.length),
  };
}

/** Params whose value starts with "@" are i18n keys (the game layer has no translations). */
export function resolveParams(t: T, params: Record<string, string> = {}, extra: Record<string, string> = {}): Record<string, string> {
  const out: Record<string, string> = { ...extra };
  for (const [k, v] of Object.entries(params)) out[k] = v.startsWith("@") ? t(v.slice(1) as MessageKey) : v;
  return out;
}

function useTypewriter(text: string, key: string): [string, boolean, () => void] {
  const [n, setN] = useState(0);
  useEffect(() => {
    setN(0);
    const step = Math.max(1, Math.round(text.length / 60));
    const id = setInterval(() => setN((x) => (x >= text.length ? x : x + step)), 22);
    return () => clearInterval(id);
  }, [text, key]);
  return [text.slice(0, n), n >= text.length, () => setN(text.length)];
}

export function StoryDialog({ t }: { t: T }) {
  const dialog = useGame((s) => s.dialog);
  const story = useGame((s) => s.progress.story);
  const pet = useGame((s) => s.progress.pet);
  const beat = dialog ? beatById(dialog.beat) : null;
  const step = beat && dialog ? beat.steps[dialog.step] : undefined;
  const sku = dialog?.beat.split(":")[1] ?? null;
  const params = storyParams(t, story, sku);
  const text = step && "say" in step ? t(step.key as MessageKey, params) : step ? t(step.key as MessageKey, params) : "";
  const [shown, done, finish] = useTypewriter(text, `${dialog?.beat}:${dialog?.step}`);
  const [value, setValue] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const askKind = step && "ask" in step ? step.ask : null;

  useEffect(() => {
    if (!askKind) return;
    setValue(story[askKind] || (askKind === "hero" ? t("story.defaultHero") : ""));
    setTimeout(() => input.current?.focus(), 30);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [askKind, dialog?.step]);

  const portrait = useMemo(() => {
    if (!step || !("say" in step)) return null;
    if (step.say === "pip") return svgUrl(pipArt(true));
    if (step.say === "lull") return svgUrl(lullArt(story.lullColor, story.lullColor ? "happy" : "shy"));
    if (step.say === "guardian") {
      const w = worldRules(sku);
      return w ? svgUrl(monsterArt(w.monster, step.key.endsWith("thanks") ? "happy" : "grumpy", { boss: true })) : null;
    }
    return null;
  }, [step, sku, story.lullColor]);

  if (!dialog || !beat || !step) return null;
  const game = () => activeGame()?.story;
  const who = "say" in step ? step.say : "hero";
  const name =
    who === "hero" ? params.hero : who === "pip" ? t("story.speaker.pip") : who === "lull" ? t("story.speaker.lull") : who === "guardian" ? params.guardian : t("story.speaker.note");
  const next = () => (done ? game()?.advance() : finish());

  return (
    <div className={`story-dialog who-${who}`} data-testid="story-dialog" data-beat={dialog.beat} data-step={dialog.step} role="dialog" aria-label={name}>
      <button type="button" className="story-skip" onClick={() => game()?.skip()} data-testid="story-skip">
        {t("story.skip")} ⏭
      </button>
      {"say" in step ? (
        <div className="story-line" onClick={next}>
          <div className="story-portrait" aria-hidden>
            {portrait ? <img src={portrait} alt="" /> : <span>{who === "note" ? "📜" : "💗"}</span>}
          </div>
          <div className="story-text">
            <b>{name}</b>
            <p>{shown}</p>
          </div>
          <button type="button" className="story-next" onClick={(e) => (e.stopPropagation(), next())} data-testid="story-next" aria-label={t("story.next")}>
            <span className="arrow">▶</span>
          </button>
        </div>
      ) : (
        <div className="story-ask">
          <p className="story-prompt">{text}</p>
          {"ask" in step && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                game()?.advance(value);
              }}
            >
              <input ref={input} value={value} maxLength={24} onChange={(e) => setValue(e.target.value)} placeholder={t("story.namePlaceholder")} data-testid="story-input" />
              <button type="submit" className="primary">{t("story.ok")}</button>
              <small>{t("story.privateName")}</small>
            </form>
          )}
          {"choose" in step && (
            <div className="story-choices">
              {step.choose.map((k) => (
                <button key={k} type="button" onClick={() => game()?.advance(k)} data-testid="story-choice">
                  💬 {t(k as MessageKey, params)}
                </button>
              ))}
            </div>
          )}
          {"pet" in step && (
            <div className="story-pets">
              {PETS.map((id) => (
                <button key={id} type="button" className={id === pet ? "on" : ""} onClick={() => game()?.advance(id)} data-testid={`story-pet-${id}`}>
                  <img src={svgUrl(petArt(id, true))} alt="" />
                  {t(`game.pet.${id}` as MessageKey)}
                </button>
              ))}
            </div>
          )}
          {"color" in step && (
            <div className="story-colors">
              {LULL_COLORS.map((c) => (
                <button key={c} type="button" style={{ background: c }} onClick={() => game()?.advance(c)} data-testid="story-color" aria-label={c} />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** Turn the scene picture into a postcard: a white border, the island's name, the date and both names. */
function composePostcard(image: string, title: string, line: string, by: string): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const W = 800;
      const H = 600;
      const c = document.createElement("canvas");
      c.width = W;
      c.height = H;
      const g = c.getContext("2d");
      if (!g) return resolve(image);
      g.fillStyle = "#fffaf3";
      g.fillRect(0, 0, W, H);
      const px = 28;
      const pw = W - px * 2;
      const ph = 430;
      // Cover-crop the scene into the photo area.
      const s = Math.max(pw / img.width, ph / img.height);
      const sw = pw / s;
      const sh = ph / s;
      g.save();
      g.beginPath();
      g.roundRect(px, px, pw, ph, 18);
      g.clip();
      g.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, px, px, pw, ph);
      g.restore();
      g.strokeStyle = "#f3d9e4";
      g.lineWidth = 4;
      g.beginPath();
      g.roundRect(px, px, pw, ph, 18);
      g.stroke();
      g.fillStyle = "#5a3550";
      g.font = "700 36px 'Baloo 2', 'Nunito', system-ui, sans-serif";
      g.fillText(title, px + 6, px + ph + 56);
      g.font = "500 22px 'Nunito', system-ui, sans-serif";
      g.fillStyle = "#8a5d7a";
      g.fillText(`${line} · ${new Date().toLocaleDateString()}`, px + 6, px + ph + 92);
      g.textAlign = "right";
      g.fillStyle = "#c05a8a";
      g.fillText(`♥ ${by}`, W - px - 6, px + ph + 92);
      // A little stamp.
      g.font = "48px system-ui, sans-serif";
      g.fillText("⭐", W - px - 6, px + ph + 52);
      resolve(c.toDataURL("image/jpeg", 0.82));
    };
    img.onerror = () => resolve(image);
    img.src = image;
  });
}

export function PostcardView({ t }: { t: T }) {
  const pending = useGame((s) => s.postcard);
  const story = useGame((s) => s.progress.story);
  const [card, setCard] = useState<string | null>(null);
  useEffect(() => {
    if (!pending) {
      setCard(null);
      return;
    }
    const p = storyParams(t, story, pending.sku);
    composePostcard(pending.image, p.island, t("story.postcard.line"), t("story.postcard.by", p)).then((image) => {
      savePostcard({ sku: pending.sku, image, at: Date.now() });
      setCard(image);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pending]);
  if (!pending || !card) return null;
  return (
    <div className="story-postcard" data-testid="postcard" role="dialog">
      <img src={card} alt={t("story.postcard.line")} />
      <div className="row">
        <a className="chip on" href={card} download={`wishlight-${pending.sku.replace(/^env_/, "")}.jpg`}>
          📮 {t("story.postcard.save")}
        </a>
        <button type="button" className="chip" onClick={() => useGame.setState({ postcard: null })} data-testid="postcard-close">
          {t("story.postcard.close")}
        </button>
      </div>
    </div>
  );
}

/** The story so far: the prologue, one chapter per island with its postcard, Lull's pages and the finale. */
export function WishBook({ t, onClose }: { t: T; onClose: () => void }) {
  const progress = useGame((s) => s.progress);
  const story = progress.story;
  const cards = useMemo(() => Object.fromEntries(loadPostcards().map((c) => [c.sku, c.image])), []);
  const seen = new Set(story.seen);
  const params = storyParams(t, story);
  const pages = Object.entries(MYSTERY).filter(([, id]) => id !== "allStars" || progress.stars.length >= WORLDS.length);
  return (
    <div className="hud-panel wish-book" role="dialog" aria-label={t("story.book")} data-testid="wish-book">
      <h3>📖 {t("story.book")}</h3>
      <ul className="chapters">
        <li className={seen.has("prologue") ? "done" : ""}>
          {seen.has("prologue") ? "✨" : "🌫️"} {t("story.book.prologue")}
        </li>
        {WORLDS.map((w, i) => {
          const done = progress.stars.includes(w.sku);
          return (
            <li key={w.sku} className={done ? "done" : ""} data-chapter={w.sku}>
              <span>
                {done ? "⭐" : "🌫️"} <b>{t("story.book.chapter", { n: String(i + 1) })}</b> {t(`story.island.${w.sku}` as MessageKey)} ·{" "}
                {t(`story.guardian.${w.monster.id}` as MessageKey)} <small>{t(done ? "story.book.restored" : "story.book.hushed")}</small>
              </span>
              {cards[w.sku] && <img src={cards[w.sku]} alt="" />}
            </li>
          );
        })}
        <li className={seen.has("finale") ? "done" : ""}>
          {seen.has("finale") ? "💜" : "🌫️"} {t("story.book.finale")}
        </li>
      </ul>
      <h4>🦋 {t("story.book.mystery")}</h4>
      <ul className="pages">
        {pages.map(([n, id]) => (
          <li key={id}>{progress.stars.length >= Number(n) ? t(`story.book.m.${id}` as MessageKey) : t("story.book.locked")}</li>
        ))}
      </ul>
      {!Object.keys(cards).length && <p className="muted">{t("story.book.noPostcards")}</p>}
      <p className="muted">💗 {t("story.heartHint", params)}</p>
      <div className="row end">
        <button type="button" className="chip on" onClick={onClose}>
          {t("game.close")}
        </button>
      </div>
    </div>
  );
}
