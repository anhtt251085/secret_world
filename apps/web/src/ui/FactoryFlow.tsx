import { useEffect, useRef, useState } from "react";
import type { ApiClient, FactoryJob } from "../api/client";
import type { MessageKey } from "../i18n";

const POLL_MS = 2000;
const BUSY: Record<string, MessageKey> = {
  queued: "factory.drawing",
  concepts: "factory.drawing",
  meshing: "factory.building",
  faces: "factory.faces",
};

/** Reads a File as bare base64 (no data: prefix), as the API expects. */
export function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onerror = () => reject(r.error);
    r.onload = () => resolve(String(r.result).split(",", 2)[1] ?? "");
    r.readAsDataURL(file);
  });
}

/**
 * Follows one Factory job: concepts -> the user picks one -> 3D build -> ready.
 * Calls onReady with the finished job, or onFallback if the user gives up.
 */
export function FactoryFlow({
  api,
  jobId,
  t,
  onReady,
  onFallback,
}: {
  api: ApiClient;
  jobId: string;
  t: (k: MessageKey) => string;
  onReady: (job: FactoryJob) => void;
  onFallback: () => void;
}) {
  const [job, setJob] = useState<FactoryJob | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [choosing, setChoosing] = useState(false);
  const done = useRef(false);

  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = async () => {
      try {
        const j = await api.factoryJob(jobId);
        if (!alive) return;
        setJob(j);
        if (j.status === "ready" || j.status === "failed" || j.status === "awaiting_choice") return;
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : t("error.generic"));
      }
      if (alive) timer = setTimeout(tick, POLL_MS);
    };
    if (!choosing) void tick();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [api, jobId, choosing, t]);

  const choose = async (index: number) => {
    setChoosing(true);
    try {
      setJob(await api.factoryChoose(jobId, index));
    } catch (e) {
      setError(e instanceof Error ? e.message : t("error.generic"));
    } finally {
      setChoosing(false);
    }
  };

  if (!job) return <p className="busy">{t("factory.drawing")}</p>;

  if (job.status === "failed") {
    return (
      <div className="factory">
        <p className="error">{t("factory.failed")}</p>
        <button onClick={onFallback}>{t("factory.useAnimal")}</button>
      </div>
    );
  }

  if (job.status === "awaiting_choice") {
    return (
      <div className="factory">
        <p>{t("factory.pick")}</p>
        <div className="concepts">
          {job.concepts.map((c) => (
            <button key={c.index} className="concept" disabled={choosing} onClick={() => choose(c.index)}>
              <img src={c.url} alt={c.brief} />
            </button>
          ))}
        </div>
        {error && <p className="error">{error}</p>}
      </div>
    );
  }

  const chosen = job.concepts.find((c) => c.index === job.chosen);
  if (job.status === "ready") {
    return (
      <div className="factory">
        {chosen && <img className="chosen" src={chosen.url} alt={chosen.brief} />}
        <p>{t("factory.ready")}</p>
        <button
          onClick={() => {
            if (done.current) return;
            done.current = true;
            onReady(job);
          }}
        >
          {t("factory.meet")}
        </button>
      </div>
    );
  }

  return (
    <div className="factory">
      {chosen && <img className="chosen" src={chosen.url} alt={chosen.brief} />}
      <p className="busy">{t(BUSY[job.status] ?? "factory.drawing")}</p>
      {error && <p className="error">{error}</p>}
    </div>
  );
}
