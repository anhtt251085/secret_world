/**
 * The Character Factory as a static page: no server. The look picker is the app's own; its two API calls
 * are answered from data recorded from the real API (scripts/build_factory_demo.py): the assembled looks for
 * every species and style, and the clothes catalogue. Build: npm run build:factory.
 */
import { StrictMode, useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import type { ApiClient, CatalogItem, CharacterDNA, Locale, RoomOut, SceneDNA, StateSnapshot } from "./api/client";
import { detectLocale, LOCALES, translate } from "./i18n";
import { SPECIES, type Species } from "./render/animal";
import { RoomScene } from "./render/RoomScene";
import { savedLookView } from "./state/lookView";
import { LookPicker } from "./ui/LookPicker";
import { MusicToggle } from "./ui/MusicToggle";
import { GameHud } from "./ui/GameHud";
import { worldRules } from "./game/rules";
import "./styles.css";

type Api = Pick<ApiClient, "catalog" | "assembleLooks">;
type Bank = Record<string, CharacterDNA[][]>;
/** Every room and world as the API returned it with the character moved in (room + EnvironmentDNA). */
type Rooms = { state: StateSnapshot; rooms: Record<string, { room: RoomOut; scene: SceneDNA }> };
type Stamp = { value: string; at: number } | null;
const REACTIONS: [gesture: string, emotion: string][] = [
  ["wave", "happy"], ["cheer", "excited"], ["twirl", "happy"], ["shy", "shy"], ["dance", "excited"], ["clap", "happy"],
];

const json = <T,>(path: string): Promise<T> =>
  fetch(new URL(path, document.baseURI)).then((r) => {
    if (!r.ok) throw new Error(`${path}: ${r.status}`);
    return r.json() as Promise<T>;
  });

/** Answers the look picker from the recorded data. A new shuffle seed steps to the next recorded batch. */
export function demoApi(locale: Locale, bank: Promise<Bank>): Api {
  const step: Record<string, number> = {};
  const seen: Record<string, number | undefined> = {};
  return {
    catalog: () => json<{ currency: string; items: CatalogItem[] }>(`demo/catalog.${locale}.json`),
    assembleLooks: async ({ hints }) => {
      const key = `${hints?.species ?? "cat"}:${hints?.tags?.[0] ?? "cute"}`;
      const batches = (await bank)[key] ?? [];
      if (!batches.length) throw new Error(`no looks for ${key}`);
      if (hints?.seed == null) step[key] = 0;
      else if (seen[key] !== hints.seed) step[key] = ((step[key] ?? 0) % (batches.length - 1)) + 1;
      seen[key] = hints?.seed ?? undefined;
      return { looks: batches[step[key] ?? 0] };
    },
  };
}

function FactoryDemo() {
  const [locale, setLocale] = useState<Locale>(detectLocale());
  const [species, setSpecies] = useState<Species>("cat");
  const [dna, setDna] = useState<CharacterDNA | null>(null);
  const [outfit, setOutfit] = useState<string[]>([]);
  const [rooms, setRooms] = useState<Rooms | null>(null);
  const [names, setNames] = useState<Record<string, string>>({});
  const [envSku, setEnvSku] = useState("env_cozy_home");
  const [gesture, setGesture] = useState<Stamp>(null);
  const [emotion, setEmotion] = useState<Stamp>(null);
  const [taps, setTaps] = useState(0);
  const [view] = useState(savedLookView);
  const bank = useMemo(() => json<Bank>("demo/looks.json"), []);
  useEffect(() => {
    json<Rooms>("demo/rooms.json").then(setRooms).catch((e) => console.warn("rooms unavailable", e));
  }, []);
  const api = useMemo(() => demoApi(locale, bank), [locale, bank]);
  useEffect(() => {
    api.catalog().then((c) => setNames(Object.fromEntries(c.items.filter((i) => i.slot === "environment").map((i) => [i.sku, i.name]))));
  }, [api]);
  const here = rooms?.rooms[envSku];
  const react = () => {
    const [g, e] = REACTIONS[taps % REACTIONS.length];
    setTaps((n) => n + 1);
    setGesture({ value: g, at: Date.now() });
    setEmotion({ value: e, at: Date.now() });
  };
  const t = (k: Parameters<typeof translate>[1], p?: Record<string, string>) => translate(locale, k, p);
  useEffect(() => {
    document.documentElement.lang = locale;
    document.title = `${t("demo.title")} — ${t("app.title")}`;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [locale]);

  return (
    <main lang={locale} className="factory-demo">
      <nav>
        <h1>{t("demo.title")}</h1>
        <select aria-label="Language" value={locale} onChange={(e) => setLocale(e.target.value as Locale)}>
          {LOCALES.map((l) => (
            <option key={l.id} value={l.id}>{l.label}</option>
          ))}
        </select>
      </nav>
      <p className="hint">{t("demo.intro")}</p>
      <div className="card">
        <div className="row" role="radiogroup" aria-label={t("onboarding.species")}>
          {SPECIES.map((s) => (
            <button
              key={s}
              type="button"
              role="radio"
              aria-checked={s === species}
              className={s === species ? "chip on" : "chip"}
              onClick={() => setSpecies(s)}
            >
              {t(`species.${s}`)}
            </button>
          ))}
        </div>
        <LookPicker key={locale} api={api} species={species} t={t} value={dna} onChange={setDna} onTryOn={setOutfit} />
        {dna && (
          <p className="hint" data-testid="made">
            {t("demo.made")}: {t(`species.${species}`)} · {Object.keys(dna.parts).length} parts
          </p>
        )}
      </div>
      {rooms && here && dna && (
        <section className="card room demo-room" data-testid="demo-room">
          <h2>
            {t("demo.room")} <MusicToggle sku={envSku} label={t("music.label")} />
          </h2>
          <p className="hint">✨ {t("demo.game")}</p>
          <div className="row" role="radiogroup" aria-label={t("room.environments")}>
            {Object.keys(rooms.rooms).map((sku) => (
              <button
                key={sku}
                type="button"
                role="radio"
                aria-checked={sku === envSku}
                data-env={sku}
                className={sku === envSku ? "chip on" : "chip"}
                onClick={() => setEnvSku(sku)}
              >
                {names[sku] ?? sku}
              </button>
            ))}
          </div>
          <RoomScene
            room={here.room}
            scene={here.scene}
            snapshot={rooms.state}
            familyId="chibi_biped_v1"
            appearance={{ dna }}
            outfit={outfit}
            gesture={gesture}
            emotion={emotion}
            onTap={react}
            view={view}
            game
            overlay={<GameHud t={t} world={!!worldRules(envSku)} />}
          />
          <p className="hint">{t("demo.roomHint")}</p>
        </section>
      )}
      <p className="hint demo-note">{t("demo.note")}</p>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <FactoryDemo />
  </StrictMode>,
);
