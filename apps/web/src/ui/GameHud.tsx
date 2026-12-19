import { useEffect, useState, type CSSProperties } from "react";
import type { MessageKey } from "../i18n";
import { levelFor, maxHearts, maxMana, PETS, petLevel, petSkills, SPELL_ORDER, SPELLS, spellsAt, STARS_TO_WIN, upgradeCost, type Upgrades, xpFor } from "../game/rules";
import { useGame, type Controls, type Toast } from "../game/store";
import { playSfx } from "../game/sfx";
import { activeGame } from "../game/layer";
import { HEART } from "../game/story";
import { PostcardView, resolveParams, storyParams, StoryDialog, WishBook } from "./StoryDialog";

type T = (key: MessageKey, params?: Record<string, string>) => string;


const UPGRADES: (keyof Upgrades)[] = ["heart", "mana", "power", "treat"];

function toastText(t: T, toast: Toast): string {
  const p = resolveParams(t, toast.params);
  if (p.name) p.name = t(`story.guardian.${p.name}` as MessageKey);
  if (p.spell) p.spell = t(`game.spell.${p.spell}` as MessageKey);
  return t(toast.key as MessageKey, p);
}

/** Full-screen play: the scene fills the screen (CSS), and the browser goes full screen where it lets a page. */
let askedFullscreen = false;
export function setFullscreen(on: boolean): void {
  useGame.setState({ full: on });
  if (typeof document === "undefined") return;
  try {
    if (on && !document.fullscreenElement && document.documentElement.requestFullscreen) {
      askedFullscreen = true;
      document.documentElement.requestFullscreen({ navigationUI: "hide" }).catch(() => (askedFullscreen = false));
    } else if (!on && document.fullscreenElement) {
      void document.exitFullscreen?.().catch(() => undefined);
    }
  } catch {
    /* the page stays in its frame; the scene still fills it */
  }
}

/** Where each spell sits on the thumb wheel: an arc around the big middle button, mirrored for the left hand. */
export function wheelSpot(i: number, n: number, hand: Controls["hand"], radius = 120): CSSProperties {
  const deg = n <= 1 ? 135 : 180 - (90 * i) / (n - 1); // from beside the thumb up to above it
  const a = (deg * Math.PI) / 180;
  // x < 0 is toward the middle of the screen (for the right hand); the wheel hangs from its corner.
  const x = Math.round(Math.cos(a) * radius);
  const y = Math.round(Math.sin(a) * radius);
  return hand === "left" ? { transform: `translate(${-x}px, ${-y}px)` } : { transform: `translate(${x}px, ${-y}px)` };
}

/**
 * Sparkle Quest's HUD (the buttons act on the game running in the scene, see activeGame) over the scene: hearts, mana, level, score and rewards, the spell bar, the boss bar,
 * messages, the shop (upgrades and pets) and the help card. State comes from the game store.
 */
export function GameHud({ t, world }: { t: T; world: boolean }) {
  const g = useGame();
  const [panel, setPanel] = useState<"" | "shop" | "help" | "book" | "menu">("");
  /** Phones: a "play full screen" card first (also the tap browsers need before sound and full screen). */
  const [cover, setCover] = useState(() => useGame.getState().controls.touch && !useGame.getState().full);
  const [confirmReset, setConfirmReset] = useState(false);
  const [, tick] = useState(0);
  const p = g.progress;
  const level = levelFor(p.xp);
  const known = spellsAt(level);
  const nowMs = performance.now();
  const cooling = SPELL_ORDER.some((s) => (g.readyAt[s] ?? 0) > nowMs);
  useEffect(() => {
    if (!cooling) return;
    const id = setInterval(() => tick((n) => n + 1), 100);
    return () => clearInterval(id);
  }, [cooling]);
  const hurt = nowMs - g.hurtAt < 350;
  const xpLo = xpFor(level);
  const xpHi = xpFor(level + 1);
  const petLv = petLevel(p.upgrades);
  const skills = petSkills(petLv);
  const c = g.controls;
  const covered = cover && c.touch && !g.full;
  useEffect(() => {
    useGame.setState({ paused: panel !== "" || covered });
    return () => useGame.setState({ paused: false });
  }, [panel, covered]);
  useEffect(() => {
    // Leaving the browser's full screen (a back swipe, Esc) leaves full-screen play too.
    const onChange = () => {
      if (!document.fullscreenElement && askedFullscreen) {
        askedFullscreen = false;
        useGame.setState({ full: false });
      }
    };
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);
  const ring = SPELL_ORDER.length + (c.auto ? 0 : 1);
  const helpKeys = c.touch
    ? (["game.touchHelp1", "game.touchHelp2", "game.touchHelp3", "game.helpText3", "game.helpText4", "game.touchHelp4", "game.helpText6"] as const)
    : (["1", "2", "3", "4", "5", "6", "7"] as const).map((n) => `game.helpText${n}` as const);
  const heartFull = p.story.heart >= HEART.max;
  const sp = storyParams(t, p.story);

  return (
    <div
      className={`game-hud${hurt ? " hurt" : ""}${c.touch ? " touch" : ""}${c.hand === "left" ? " hand-left" : ""}${c.auto ? " auto" : ""}`}
      data-testid="game-hud"
      data-touch={c.touch ? "1" : "0"}
      data-auto={c.auto ? "1" : "0"}
      data-full={g.full ? "1" : "0"}
      data-score={p.score}
      data-coins={p.coins}
      data-hearts={g.hearts}
      data-mana={g.mana}
      data-level={level}
      data-stars={p.stars.length}
      data-monsters={g.monsters}
      data-phase={g.phase}
      data-boss={g.boss ? g.boss.name : ""}
      data-danger={g.danger ? "1" : "0"}
      data-heart={p.story.heart}
      data-dialog={g.dialog ? g.dialog.beat : ""}
      data-objective={g.objective?.key ?? ""}
      data-story={p.story.seen.join(" ")}
    >
      <div className="hud-tl">
        <div className="hud-hearts" aria-label={t("game.hearts")}>
          {Array.from({ length: maxHearts(p.upgrades) }, (_, i) => (
            <span key={i} className={i < g.hearts ? "heart on" : "heart"}>
              {i < g.hearts ? "♥" : "♡"}
            </span>
          ))}
          {g.shieldReady && <span className="shield" title={t("game.shieldReady")}>🛡️</span>}
        </div>
        <div className="hud-mana" aria-label={t("game.mana")}>
          <div className="fill" style={{ width: `${(100 * g.mana) / maxMana(p.upgrades)}%` }} />
          <span>{Math.floor(g.mana)}/{maxMana(p.upgrades)}</span>
        </div>
        <div className={`hud-heartlight${heartFull ? " full" : ""}`} title={t("story.heartHint", sp)} aria-label={t("story.heart")}>
          <span>💗</span>
          <div className="bar">
            <div className="fill" style={{ width: `${(100 * p.story.heart) / HEART.max}%` }} />
          </div>
        </div>
        <div className="hud-level">
          <b>{t("game.level", { level: String(level) })}</b>
          <div className="xp">
            <div className="fill" style={{ width: `${Math.min(100, (100 * (p.xp - xpLo)) / (xpHi - xpLo))}%` }} />
          </div>
        </div>
      </div>

      <div className="hud-tr">
        <span title={t("game.stars")}>⭐ {p.stars.length}/{STARS_TO_WIN}</span>
        <span title={t("game.coins")}>🪙 {p.coins}</span>
        <span title={t("game.gems")}>💎 {p.gems}</span>
        <span className="score" title={t("game.best", { score: String(p.best) })}>
          {t("game.score")} <b>{p.score.toLocaleString()}</b>
        </span>
        {!c.touch && (
        <span className="hud-buttons">
          <button type="button" onClick={() => setPanel(panel === "book" ? "" : "book")} aria-label={t("story.book")} data-testid="wish-book-open">📖</button>
          <button type="button" onClick={() => setPanel(panel === "shop" ? "" : "shop")} aria-label={t("game.shop")} data-testid="game-shop">🛍️</button>
          <button type="button" onClick={() => setPanel(panel === "help" ? "" : "help")} aria-label={t("game.help")}>❓</button>
          <button type="button" onClick={() => g.setSfx(!g.sfx)} aria-pressed={g.sfx} aria-label={t("game.sound")}>{g.sfx ? "🔊" : "🔈"}</button>
          <button type="button" onClick={() => setFullscreen(!g.full)} aria-pressed={g.full} aria-label={t(g.full ? "game.exitFull" : "game.full")} data-testid="game-full">{g.full ? "🗗" : "⛶"}</button>
        </span>
        )}
      </div>

      {c.touch && (
        <button type="button" className="hud-menu-button" onClick={() => setPanel(panel === "menu" ? "" : "menu")} aria-label={t("game.menu")} aria-expanded={panel === "menu"} data-testid="game-menu">
          ☰
        </button>
      )}

      {g.boss ? (
        <div className="hud-boss">
          <span>👑 {t(`story.guardian.${g.boss.name}` as MessageKey)}</span>
          <div className="bar">
            <div className="fill" style={{ width: `${(100 * g.boss.hp) / g.boss.max}%` }} />
          </div>
        </div>
      ) : g.wave ? (
        <div className="hud-wave">
          {t("game.toBoss", { n: String(g.wave.calmed), need: String(g.wave.need) })}
          <div className="bar">
            <div className="fill" style={{ width: `${(100 * g.wave.calmed) / g.wave.need}%` }} />
          </div>
        </div>
      ) : (
        <div className="hud-wave home">{t(world ? "game.worldNoMonsters" : "game.home")}</div>
      )}

      {g.objective && !g.dialog && (
        <div className="hud-objective" data-testid="objective">
          🎯 {t(g.objective.key as MessageKey, resolveParams(t, g.objective.params, sp))}
        </div>
      )}

      {g.combo > 1 && <div className="hud-combo" key={g.combo}>{t("game.combo", { n: String(g.combo) })}</div>}

      {g.danger && <div className="hud-danger" role="alert">⚠️ {t("game.move")}</div>}

      <div className="hud-toasts" aria-live="polite">
        {g.toasts.map((x) => (
          <div key={x.id} className={`toast ${x.tone ?? ""}`}>
            {toastText(t, x)}
          </div>
        ))}
      </div>

      <div className={c.touch ? "hud-spells wheel" : "hud-spells"} role="toolbar" aria-label={t("game.spells")} data-testid="spell-bar">
        {SPELL_ORDER.map((id, i) => {
          const s = SPELLS[id];
          const locked = !known.includes(id);
          const left = Math.max(0, ((g.readyAt[id] ?? 0) - nowMs) / 1000);
          return (
            <button
              key={id}
              type="button"
              className={`spell${g.spell === id ? " on" : ""}${locked ? " locked" : ""}${g.mana < s.mana ? " dry" : ""}`}
              style={c.touch ? wheelSpot(i, ring, c.hand) : undefined}
              onClick={() => activeGame()?.choose(id)}
              title={`${t(`game.spell.${id}` as MessageKey)} — ${t(`game.spellHint.${id}` as MessageKey)}`}
              data-spell={id}
              aria-pressed={g.spell === id}
            >
              <span className="icon">{locked ? "🔒" : s.icon}</span>
              {!c.touch && <span className="key">{i + 1}</span>}
              {s.mana > 0 && <span className="cost">{s.mana}</span>}
              {locked && <span className="lv">{t("game.level", { level: String(s.unlock) })}</span>}
              {left > 0 && <span className="cool" style={{ height: `${Math.min(100, (100 * left) / s.cooldown)}%` }} />}
            </button>
          );
        })}
        {!c.auto && (
          <button
            type="button"
            className={`spell cast${c.touch ? " middle" : ""}`}
            onClick={() => activeGame()?.castSelected()}
            data-testid="game-cast"
            title={t("game.castHint")}
          >
            <span className="icon">🪄</span>
            <span className="label">{t("game.cast")}</span>
          </button>
        )}
        <button
          type="button"
          className={`spell burst${heartFull ? " ready" : " dry"}${c.touch && c.auto ? " middle" : ""}`}
          style={c.touch && !c.auto ? wheelSpot(ring - 1, ring, c.hand) : undefined}
          onClick={() => activeGame()?.wishBurst()}
          disabled={!heartFull}
          data-testid="wish-burst"
          title={heartFull ? t("story.burst") : t("story.heartHint", sp)}
        >
          <span className="icon">💖</span>
          {!c.touch && <span className="key">E</span>}
          <span className="label">{t("story.burst")}</span>
        </button>
      </div>

      <StoryDialog t={t} />
      <PostcardView t={t} />

      {g.phase === "fainted" && (
        <div className="hud-overlay">
          <h3>{t("game.fainted")}</h3>
          <p>{t("game.faintedHint")}</p>
        </div>
      )}
      {g.phase === "victory" && (
        <div className="hud-overlay win">
          <div className="confetti">🎉 ⭐ 🌈 ⭐ 🎉</div>
          <h3>{t("game.victory")}</h3>
          <p>{t("game.victoryHint", { score: p.score.toLocaleString() })}</p>
          <button type="button" className="primary" onClick={() => useGame.setState({ phase: "play" })}>
            {t("game.keepPlaying")}
          </button>
        </div>
      )}

      {panel === "shop" && (
        <div className="hud-panel" role="dialog" aria-label={t("game.shop")}>
          <h3>🛍️ {t("game.shop")} <small>🪙 {p.coins}</small></h3>
          <ul className="shop">
            {UPGRADES.map((u) => {
              const cost = upgradeCost(p.upgrades, u);
              return (
                <li key={u}>
                  <span>
                    {t(`game.up.${u}` as MessageKey)} <small>{"●".repeat(p.upgrades[u])}{"○".repeat(3 - p.upgrades[u])}</small>
                  </span>
                  <button
                    type="button"
                    disabled={cost === null || p.coins < cost}
                    onClick={() => {
                      if (g.buy(u)) {
                        playSfx("level");
                        g.toast("game.bought", undefined, "good");
                      }
                    }}
                    data-upgrade={u}
                  >
                    {cost === null ? t("game.maxed") : `${cost} 🪙`}
                  </button>
                </li>
              );
            })}
          </ul>
          <h4>
            {t("game.pet")} · {t("game.petLevel", { level: String(petLv) })}
          </h4>
          <p className="hint">
            {t("game.petSkills.collect")}
            {skills.attackEvery ? ` · ${t("game.petSkills.sparkle")}` : ""}
            {skills.magnet > 2 ? ` · ${t("game.petSkills.magnet")}` : ""}
            {skills.shieldEvery ? ` · ${t("game.petSkills.shield")}` : ""}
          </p>
          <div className="row" role="radiogroup" aria-label={t("game.pet")}>
            {PETS.map((id) => (
              <button key={id} type="button" role="radio" aria-checked={p.pet === id} className={p.pet === id ? "chip on" : "chip"} onClick={() => g.choosePet(id)} data-pet={id}>
                {t(`game.pet.${id}` as MessageKey)}
              </button>
            ))}
          </div>
          <div className="row end">
            <button
              type="button"
              className="chip"
              onClick={() => {
                if (!confirmReset) return setConfirmReset(true);
                g.reset();
                setConfirmReset(false);
              }}
            >
              {confirmReset ? t("game.resetConfirm") : t("game.reset")}
            </button>
            <button type="button" className="chip on" onClick={() => setPanel("")}>
              {t("game.close")}
            </button>
          </div>
        </div>
      )}
      {panel === "book" && <WishBook t={t} onClose={() => setPanel("")} />}
      {panel === "menu" && (
        <div className="hud-panel hud-menu" role="dialog" aria-label={t("game.menu")} data-testid="game-menu-panel">
          <div className="grid">
            <button type="button" onClick={() => setPanel("book")} data-testid="wish-book-open">📖<span>{t("story.book")}</span></button>
            <button type="button" onClick={() => setPanel("shop")} data-testid="game-shop">🛍️<span>{t("game.shop")}</span></button>
            <button type="button" onClick={() => setPanel("help")}>❓<span>{t("game.help")}</span></button>
            <button type="button" onClick={() => g.setSfx(!g.sfx)} aria-pressed={g.sfx}>{g.sfx ? "🔊" : "🔈"}<span>{t("game.sound")}</span></button>
            <button type="button" onClick={() => g.setControls({ auto: !c.auto })} aria-pressed={c.auto} data-testid="auto-cast">
              {c.auto ? "🎯" : "🪄"}<span>{t(c.auto ? "game.autoOn" : "game.autoOff")}</span>
            </button>
            <button type="button" onClick={() => g.setControls({ hand: c.hand === "right" ? "left" : "right" })} data-testid="hand">
              {c.hand === "right" ? "🫱" : "🫲"}<span>{t(c.hand === "right" ? "game.handRight" : "game.handLeft")}</span>
            </button>
            <button type="button" onClick={() => { setFullscreen(!g.full); setPanel(""); }} aria-pressed={g.full} data-testid="game-full">
              {g.full ? "🗗" : "⛶"}<span>{t(g.full ? "game.exitFull" : "game.full")}</span>
            </button>
          </div>
          <div className="row end">
            <button type="button" className="chip on" onClick={() => setPanel("")}>
              {t("game.close")}
            </button>
          </div>
        </div>
      )}
      {covered && (
        <div className="hud-cover" data-testid="play-cover">
          <button
            type="button"
            className="play"
            onClick={() => {
              setCover(false);
              setFullscreen(true);
            }}
            data-testid="play-full"
          >
            ▶ {t("game.playFull")}
          </button>
          <p>{t("game.playHint")}</p>
          <button type="button" className="chip" onClick={() => setCover(false)} data-testid="play-here">
            {t("game.playHere")}
          </button>
        </div>
      )}
      {panel === "help" && (
        <div className="hud-panel" role="dialog" aria-label={t("game.help")}>
          <h3>✨ {t("game.title")}</h3>
          <ol>
            {helpKeys.map((k) => (
              <li key={k}>{t(k as MessageKey)}</li>
            ))}
          </ol>
          {!c.touch && (
            <label className="row toggle">
              <input type="checkbox" checked={c.auto} onChange={(e) => g.setControls({ auto: e.target.checked })} data-testid="auto-cast" />
              {t("game.autoCast")} <small>{t("game.autoCastHint")}</small>
            </label>
          )}
          <div className="row end">
            <button type="button" className="chip on" onClick={() => setPanel("")}>
              {t("game.close")}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
