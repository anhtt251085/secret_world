import { useEffect, useRef, useState } from "react";
import type { ApiClient, CatalogItem, CharacterDNA } from "../api/client";
import type { MessageKey } from "../i18n";
import { WEARABLE_SKUS } from "../render/animal";
import { createLayeredStage } from "../render/layered2d";
import { createTurntable, type Turntable } from "../render/turntable";

/** Both previews draw a saved look the same way; the picker can switch between them. */
type Stage = Pick<Turntable, "show" | "wear" | "snapshot" | "dispose">;
export type LookView = "2d" | "3d";
const VIEW_KEY = "tla.lookView";
function savedView(): LookView {
  try {
    return localStorage.getItem(VIEW_KEY) === "3d" ? "3d" : "2d";
  } catch {
    return "2d";
  }
}

/** Style words the assembler understands (the part library's vocabulary, a friendly subset). */
export const STYLE_WORDS = ["cute", "sleepy", "sporty", "elegant", "cheeky", "fluffy"] as const;

/** Try-on keeps one item per slot: choosing a second top swaps it for the first. */
export function toggleTryOn(current: readonly string[], item: CatalogItem, all: readonly CatalogItem[]): string[] {
  if (current.includes(item.sku)) return current.filter((s) => s !== item.sku);
  const sameSlot = new Set(all.filter((i) => i.slot === item.slot).map((i) => i.sku));
  return [...current.filter((s) => !sameSlot.has(s)), item.sku];
}

/**
 * Three looks assembled from approved parts for the chosen species. A style word steers the choice and
 * "shuffle" asks for three more. Assembly is free and deterministic, so nothing is generated or paid for.
 * Clothes are catalog items, not part of a look: the try-on row only dresses the preview.
 */
export function LookPicker({
  api,
  species,
  t,
  value,
  onChange,
}: {
  api: ApiClient;
  species: string;
  t: (k: MessageKey, p?: Record<string, string>) => string;
  value: CharacterDNA | null;
  onChange: (dna: CharacterDNA | null) => void;
}) {
  const [style, setStyle] = useState<string>("cute");
  const [seed, setSeed] = useState<number | undefined>(undefined);
  const [looks, setLooks] = useState<CharacterDNA[]>([]);
  const [thumbs, setThumbs] = useState<(string | null)[]>([]);
  const [clothes, setClothes] = useState<CatalogItem[]>([]);
  const [tryOn, setTryOn] = useState<string[]>([]);
  const [view, setView] = useState<LookView>(savedView);
  const stage = useRef<HTMLDivElement>(null);
  const table = useRef<Stage | null>(null);
  const current = useRef({ value, tryOn });
  current.current = { value, tryOn };

  // One preview for the live look and the thumbnails: 2D layers, or a 3D turntable (one WebGL context).
  useEffect(() => {
    if (!stage.current) return;
    const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    try {
      table.current = view === "2d" ? createLayeredStage(stage.current, { reducedMotion }) : createTurntable(stage.current, { reducedMotion });
      table.current.wear(current.current.tryOn);
      table.current.show(current.current.value);
    } catch (e) {
      console.warn("preview unavailable; showing colour swatches", e);
    }
    try {
      localStorage.setItem(VIEW_KEY, view);
    } catch {
      /* the choice is just not remembered */
    }
    return () => {
      table.current?.dispose();
      table.current = null;
    };
  }, [view]);

  useEffect(() => {
    const tt = table.current;
    setThumbs(tt ? looks.map((dna) => tt.snapshot(dna)) : []);
  }, [looks, view]);

  useEffect(() => {
    table.current?.show(value);
  }, [value]);

  useEffect(() => {
    table.current?.wear(tryOn);
  }, [tryOn]);

  useEffect(() => {
    let live = true;
    api
      .catalog()
      .then((c) => live && setClothes(c.items.filter((i) => (WEARABLE_SKUS as readonly string[]).includes(i.sku))))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [api]);

  useEffect(() => {
    let live = true;
    api
      .assembleLooks({ family_id: "chibi_biped_v1", hints: { species, tags: [style], seed }, count: 3 })
      .then((r) => {
        if (!live) return;
        setLooks(r.looks);
        onChange(r.looks[0] ?? null);
      })
      .catch(() => live && (setLooks([]), onChange(null)));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, species, style, seed]);

  return (
    <div className="looks" data-testid="look-picker">
      <div className="row">
        {STYLE_WORDS.map((w) => (
          <button
            key={w}
            type="button"
            className={w === style ? "chip on" : "chip"}
            onClick={() => setStyle(w)}
          >
            {t(`style.${w}` as MessageKey)}
          </button>
        ))}
      </div>
      <div className="row view-switch" role="group" aria-label={t("look.view")}>
        {(["2d", "3d"] as const).map((v) => (
          <button
            key={v}
            type="button"
            data-view={v}
            aria-pressed={view === v}
            className={view === v ? "chip on" : "chip"}
            onClick={() => setView(v)}
          >
            {t(v === "2d" ? "look.view2d" : "look.view3d")}
          </button>
        ))}
      </div>
      <div
        key={view}
        className={view === "2d" ? "turntable layered" : "turntable"}
        ref={stage}
        data-testid="look-preview"
        data-view={view}
        title={t(view === "2d" ? "look.tap" : "look.drag")}
      />
      {clothes.length > 0 && (
        <div className="row try-on" data-testid="try-on">
          <span className="hint">{t("look.tryOn")}</span>
          {clothes.map((i) => (
            <button
              key={i.sku}
              type="button"
              data-sku={i.sku}
              aria-pressed={tryOn.includes(i.sku)}
              className={tryOn.includes(i.sku) ? "chip on" : "chip"}
              onClick={() => setTryOn((cur) => toggleTryOn(cur, i, clothes))}
            >
              {i.name}
            </button>
          ))}
        </div>
      )}
      <div className="row">
        {looks.map((dna, i) => (
          <button
            key={`${dna.seed}-${i}`}
            type="button"
            data-testid="look-option"
            className={value && JSON.stringify(value.parts) === JSON.stringify(dna.parts) ? "look on" : "look"}
            aria-label={t("look.option", { n: String(i + 1) })}
            onClick={() => onChange(dna)}
          >
            {thumbs[i] ? (
              <img src={thumbs[i]!} alt="" width={64} height={64} />
            ) : (
              (["fur", "belly", "accent"] as const).map((c) => (
                <span key={c} className="dot" style={{ background: dna.palette[c] ?? "#ccc" }} />
              ))
            )}
          </button>
        ))}
        <button type="button" className="chip" onClick={() => setSeed(Math.floor(Math.random() * 2 ** 31))}>
          {t("look.shuffle")}
        </button>
      </div>
    </div>
  );
}
