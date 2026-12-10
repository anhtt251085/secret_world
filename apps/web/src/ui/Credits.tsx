import { useEffect, useState } from "react";
import { loadManifest, type Credit } from "../render/models";

/** Third-party model credits from the model manifest (required for CC-BY assets). */
export function Credits({ label }: { label: string }) {
  const [credits, setCredits] = useState<Credit[]>([]);
  useEffect(() => {
    loadManifest().then((m) => setCredits(m.credits));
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
