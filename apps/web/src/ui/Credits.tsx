import { useEffect, useState } from "react";
import { loadManifest, type Credit } from "../render/models";

const CC_BY = "https://creativecommons.org/licenses/by/4.0/";

/** The voice models behind the character's voice (the Vietnamese one is trained on CC BY 4.0 data). */
export const VOICE_CREDITS: Credit[] = [
  { path: "voice:kokoro", title: "Kokoro-82M voice model (English, Japanese)", author: "hexgrad", license: "Apache-2.0", license_url: "https://www.apache.org/licenses/LICENSE-2.0" },
  { path: "voice:vais1000", title: "Piper vi_VN vais1000 voice, trained on the VAIS-1000 corpus", author: "Rhasspy / Piper; VAIS-1000 corpus authors", license: "CC BY 4.0", license_url: CC_BY },
  { path: "voice:hifitts", title: "Hi-Fi TTS reader 92 (base voice of the Vietnamese model)", author: "Hi-Fi TTS dataset authors", license: "CC BY 4.0", license_url: CC_BY },
];

/** Third-party credits: models from the model manifest (required for CC-BY assets) and the voice models. */
export function Credits({ label }: { label: string }) {
  const [credits, setCredits] = useState<Credit[]>(VOICE_CREDITS);
  useEffect(() => {
    loadManifest().then((m) => setCredits([...m.credits, ...VOICE_CREDITS]));
  }, []);
  if (!credits.length) return null;
  return (
    <details className="credits">
      <summary>{label}</summary>
      <ul>
        {credits.map((c) => (
          <li key={c.path}>
            {c.title} — {c.author} — <a href={c.license_url} target="_blank" rel="noreferrer">{c.license}</a>
          </li>
        ))}
      </ul>
    </details>
  );
}
