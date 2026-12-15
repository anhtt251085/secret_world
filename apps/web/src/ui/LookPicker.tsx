import { useEffect, useState } from "react";
import type { ApiClient, CharacterDNA } from "../api/client";
import type { MessageKey } from "../i18n";

/** Style words the assembler understands (the part library's vocabulary, a friendly subset). */
export const STYLE_WORDS = ["cute", "sleepy", "sporty", "elegant", "cheeky", "fluffy"] as const;

/**
 * Three looks assembled from approved parts for the chosen species. A style word steers the choice and
 * "shuffle" asks for three more. Assembly is free and deterministic, so nothing is generated or paid for.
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
            {(["fur", "belly", "accent"] as const).map((c) => (
              <span key={c} className="dot" style={{ background: dna.palette[c] ?? "#ccc" }} />
            ))}
          </button>
        ))}
        <button type="button" className="chip" onClick={() => setSeed(Math.floor(Math.random() * 2 ** 31))}>
          {t("look.shuffle")}
        </button>
      </div>
    </div>
  );
}
