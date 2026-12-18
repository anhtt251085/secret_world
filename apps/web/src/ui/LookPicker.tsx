import { useEffect, useRef, useState } from "react";
import type { ApiClient, CatalogItem, CharacterDNA } from "../api/client";
import type { MessageKey } from "../i18n";
import { WEARABLE_SKUS } from "../render/animal";
import { createTurntable, type Turntable } from "../render/turntable";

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
  const stage = useRef<HTMLDivElement>(null);
  const table = useRef<Turntable | null>(null);

  // One turntable (one WebGL context) for the live preview and the thumbnails.
  useEffect(() => {
    if (!stage.current) return;
    try {
      const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
      table.current = createTurntable(stage.current, { reducedMotion });
    } catch (e) {
      console.warn("3D preview unavailable; showing colour swatches", e);
    }
    return () => {
      table.current?.dispose();
      table.current = null;
    };
  }, []);

  useEffect(() => {
    const tt = table.current;
    setThumbs(tt ? looks.map((dna) => tt.snapshot(dna)) : []);
  }, [looks]);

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
      <div className="turntable" ref={stage} data-testid="look-preview" title={t("look.drag")} />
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
