import { useEffect, useRef, useState } from "react";
import type { ApiClient, CatalogItem, CharacterDNA } from "../api/client";
import type { MessageKey } from "../i18n";
import { WEARABLE_SKUS } from "../render/animal";
import { createLayeredStage } from "../render/layered2d";
import { createChibiStage, SKIN_TONES, WEARABLES_CHIBI } from "../render/chibi2d";
import { savedLookView } from "../state/lookView";
import { createTurntable, type Turntable } from "../render/turntable";

/** Every preview draws a saved look the same way: v2 chibi by default, v1 renderers for comparison (?look=). */
type Stage = Pick<Turntable, "show" | "wear" | "snapshot" | "dispose"> & { setSkin?(skin: string | null): void };


/** Style words the assembler understands (the part library's vocabulary, a friendly subset). */
export const STYLE_WORDS = ["cute", "sleepy", "sporty", "elegant", "cheeky", "fluffy"] as const;

/** Try-on keeps one item per slot: choosing a second top swaps it for the first. */
export function toggleTryOn(current: readonly string[], item: CatalogItem, all: readonly CatalogItem[]): string[] {
  if (current.includes(item.sku)) return current.filter((s) => s !== item.sku);
  const sameSlot = new Set(all.filter((i) => i.slot === item.slot).map((i) => i.sku));
  return [...current.filter((s) => !sameSlot.has(s)), item.sku];
}

/** The order sets are shown in; a set not listed here comes after these. */
export const SET_ORDER = ["basics", "cozy", "summer", "magic", "halloween", "little_devil", "fairy", "angel", "matsuri", "vn_festival", "seaside", "winter", "royal"];

/** Clothes grouped by collection (items keep their order within a set); items without one are "basics". */
export function groupByCollection(items: readonly CatalogItem[]): [string, CatalogItem[]][] {
  const groups = new Map<string, CatalogItem[]>();
  for (const i of items) {
    const key = i.collection ?? "basics";
    groups.set(key, [...(groups.get(key) ?? []), i]);
  }
  const rank = (c: string) => (SET_ORDER.includes(c) ? SET_ORDER.indexOf(c) : SET_ORDER.length);
  return [...groups].sort(([a], [b]) => rank(a) - rank(b));
}

/** A whole set, one item per slot (the first of each slot wins). */
export function wearSet(items: readonly CatalogItem[]): string[] {
  const seen = new Set<string>();
  return items.filter((i) => !seen.has(i.slot) && seen.add(i.slot)).map((i) => i.sku);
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
  onTryOn,
}: {
  /** Only these two calls are used, so a static demo can stand in for the API. */
  api: Pick<ApiClient, "catalog" | "assembleLooks">;
  species: string;
  t: (k: MessageKey, p?: Record<string, string>) => string;
  value: CharacterDNA | null;
  onChange: (dna: CharacterDNA | null) => void;
  /** Called with the clothes being tried on (catalog SKUs), e.g. to dress the character elsewhere too. */
  onTryOn?: (skus: string[]) => void;
}) {
  const [style, setStyle] = useState<string>("cute");
  const [seed, setSeed] = useState<number | undefined>(undefined);
  const [looks, setLooks] = useState<CharacterDNA[]>([]);
  const [thumbs, setThumbs] = useState<(string | null)[]>([]);
  const [clothes, setClothes] = useState<CatalogItem[]>([]);
  const [tryOn, setTryOn] = useState<string[]>([]);
  const [view] = useState(savedLookView);
  const [skin, setSkin] = useState<string>(SKIN_TONES[0]);
  const stage = useRef<HTMLDivElement>(null);
  const table = useRef<Stage | null>(null);
  const current = useRef({ value, tryOn, skin });
  current.current = { value, tryOn, skin };

  // One preview for the live look and the thumbnails: 2D layers, or a 3D turntable (one WebGL context).
  useEffect(() => {
    if (!stage.current) return;
    const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    try {
      table.current =
        view === "chibi"
          ? createChibiStage(stage.current, { reducedMotion })
          : view === "2d"
            ? createLayeredStage(stage.current, { reducedMotion })
            : createTurntable(stage.current, { reducedMotion });
      table.current.wear(current.current.tryOn);
      table.current.show(current.current.value);
    } catch (e) {
      console.warn("preview unavailable; showing colour swatches", e);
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

  /** Skin tone is the user's choice from a curated set; it is saved with the look (palette.skin). */
  const pickSkin = (tone: string) => {
    setSkin(tone);
    setLooks((ls) => ls.map((dna) => ({ ...dna, palette: { ...dna.palette, skin: tone } })));
    if (value) onChange({ ...value, palette: { ...value.palette, skin: tone } });
  };

  useEffect(() => {
    table.current?.wear(tryOn);
    onTryOn?.(tryOn);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tryOn]);

  useEffect(() => {
    let live = true;
    api
      .catalog()
      .then((c) => {
        // The v2 chibi draws more clothes (the "magic" set) than the v1 renderers.
        const drawn: readonly string[] = view === "chibi" ? WEARABLES_CHIBI : WEARABLE_SKUS;
        if (live) setClothes(c.items.filter((i) => drawn.includes(i.sku)));
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [api, view]);

  useEffect(() => {
    let live = true;
    api
      .assembleLooks({ family_id: "chibi_biped_v1", hints: { species, tags: [style], seed }, count: 3 })
      .then((r) => {
        if (!live) return;
        const withSkin = r.looks.map((dna) => ({ ...dna, palette: { ...dna.palette, skin: current.current.skin } }));
        setLooks(withSkin);
        onChange(withSkin[0] ?? null);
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
      {view === "chibi" && (
        <div className="row skin-tones" role="radiogroup" aria-label={t("look.skin")} data-testid="skin-tones">
          {SKIN_TONES.map((tone, i) => (
            <button
              key={tone}
              type="button"
              role="radio"
              aria-checked={skin === tone}
              aria-label={t("look.skinTone", { n: String(i + 1) })}
              data-skin={tone}
              className={skin === tone ? "swatch on" : "swatch"}
              style={{ background: tone }}
              onClick={() => pickSkin(tone)}
            />
          ))}
        </div>
      )}
      <div
        key={view}
        className={view === "3d" ? "turntable" : "turntable layered"}
        ref={stage}
        data-testid="look-preview"
        data-view={view}
        title={t(view === "3d" ? "look.drag" : "look.tap")}
      />
      {clothes.length > 0 && (
        <div className="try-on" data-testid="try-on">
          <span className="hint">{t("look.tryOn")}</span>
          {groupByCollection(clothes).map(([collection, items]) => (
            <div key={collection} className="row try-set" data-collection={collection}>
              <span className="set-name">{t(`collection.${collection}` as MessageKey)}</span>
              {items.map((i) => (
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
              {collection !== "basics" && items.length > 1 && (
                <button
                  type="button"
                  className="chip set"
                  data-set={collection}
                  onClick={() => setTryOn(wearSet(items))}
                >
                  ✨ {t("look.wholeSet")}
                </button>
              )}
            </div>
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
