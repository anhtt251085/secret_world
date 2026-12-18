import { useCallback, useEffect, useState } from "react";
import { Credits } from "./Credits";
import type { ApiClient, FactoryJob, InteractionOut, SceneDNA } from "../api/client";
import { connectEvents } from "../api/events";
import { translate } from "../i18n";
import { RoomScene } from "../render/RoomScene";
import { type LookView, saveLookView, savedLookView } from "../state/lookView";
import { useApp } from "../state/store";
import { ChatInput } from "./ChatInput";
import { EnvironmentPicker } from "./EnvironmentPicker";

export function RoomView({ api }: { api: ApiClient }) {
  const { character, snapshot, room, chat, locale, set, addChat } = useApp();
  const t = (k: Parameters<typeof translate>[1], p?: Record<string, string>) => translate(locale, k, p);
  const [journal, setJournal] = useState<string[]>([]);
  const [resources, setResources] = useState<InteractionOut["safety"]>(null);
  const [emotion, setEmotion] = useState<{ value: string; at: number } | null>(null);
  const [gesture, setGesture] = useState<{ value: string; at: number } | null>(null);
  const [speech, setSpeech] = useState<{ value: string; at: number } | null>(null);
  const [outfit, setOutfit] = useState<string[]>([]);
  const [generated, setGenerated] = useState<FactoryJob | null>(null);
  const [view, setView] = useState<LookView>(savedLookView);
  const pickView = (v: LookView) => {
    saveLookView(v);
    setView(v);
  };
  const id = character!.id;
  const factoryJobId = character!.appearance?.factory_job_id;

  useEffect(() => {
    if (!factoryJobId) return setGenerated(null);
    // Signed asset URLs are short-lived: fetch the job right before loading the look.
    api.factoryJob(factoryJobId).then(setGenerated).catch(() => setGenerated(null));
  }, [api, factoryJobId]);

  const [scene, setScene] = useState<SceneDNA | null>(null);
  const refresh = useCallback(async () => {
    const [s, r] = await Promise.all([api.state(id), api.room(id)]);
    set({ snapshot: s, room: r });
    // The walking rules need the room's EnvironmentDNA (placements and colliders).
    api.roomScene(r.id).then(setScene).catch(() => setScene(null));
  }, [api, id, set]);

  const refreshOutfit = useCallback(async () => {
    const eq = await api.equipment(id);
    setOutfit(Object.values(eq.slots).map((s) => s.sku));
  }, [api, id]);

  useEffect(() => {
    refresh();
    refreshOutfit();
    api.recap(id).then((r) => setJournal(r.entries.slice(-5).map((e) => e.text)));
    return connectEvents((after) => api.wsUrl(id, after), id, (ev) => {
      if (ev.type.startsWith("action.") || ev.type === "room.layout_changed" || ev.type === "room.environment_changed")
        refresh();
      if (ev.type === "equipment.changed") refreshOutfit();
    });
  }, [api, id, refresh, refreshOutfit]);

  const apply = (res: InteractionOut) => {
    if (res.disclosure) addChat({ role: "system", text: res.disclosure });
    if (res.reply) {
      addChat({ role: "character", text: res.reply.speech });
      setEmotion({ value: res.reply.emotion, at: Date.now() });
      setGesture({ value: res.reply.gesture, at: Date.now() });
      setSpeech({ value: res.reply.speech, at: Date.now() });
    }
    setResources(res.safety);
    set({ snapshot: res.state });
  };

  const onTap = useCallback(() => {
    api.interact(id, { turn_id: crypto.randomUUID(), kind: "tap" }).then(apply);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, id]);

  const onSend = (text: string) => {
    addChat({ role: "user", text });
    api.interact(id, { turn_id: crypto.randomUUID(), kind: "chat", text }).then(apply);
  };

  return (
    <div className="room">
      <header>
        <strong>{character!.name}</strong> <span className="badge">{t("safety.aiLabel")}</span>
        {snapshot && (
          <span className="status">
            {t("room.mood")}: {snapshot.mood} · {t("room.doing")}: {snapshot.current_action?.action ?? "—"}
          </span>
        )}
      </header>
      <RoomScene
        room={room}
        snapshot={snapshot}
        familyId={character!.family_id}
        appearance={character!.appearance}
        outfit={outfit}
        generated={generated}
        emotion={emotion}
        gesture={gesture}
        speech={speech}
        onTap={onTap}
        scene={scene}
        view={view}
      />
      <div className="row view-switch" role="group" aria-label={t("look.view")}>
        {(["2d", "3d"] as const).map((v) => (
          <button key={v} type="button" data-view={v} aria-pressed={view === v} className={view === v ? "chip on" : "chip"} onClick={() => pickView(v)}>
            {t(v === "2d" ? "look.view2d" : "look.view3d")}
          </button>
        ))}
      </div>
      <p className="hint">{t("room.tap")}</p>
      {room && <EnvironmentPicker api={api} room={room} locale={locale} t={t} onChanged={(r) => {
            set({ room: r });
            api.roomScene(r.id).then(setScene).catch(() => setScene(null));
          }} />}
      {journal.length > 0 && (
        <section className="card">
          <h3>{t("journal.title")}</h3>
          <ul>{journal.map((j, i) => <li key={i}>{j}</li>)}</ul>
        </section>
      )}
      {resources && (
        <section className="card safety">
          <h3>{t("safety.resources")}</h3>
          <ul>
            {resources.resources.items.map((r) => (
              <li key={r.url}>
                <a href={r.url} target="_blank" rel="noreferrer">{r.name}</a> {r.contact}
              </li>
            ))}
          </ul>
        </section>
      )}
      <div className="chat">
        {chat.map((c, i) => (
          <div key={i} className={`line ${c.role}`}>{c.text}</div>
        ))}
      </div>
      <Credits label={t("credits.title")} />
      <ChatInput placeholder={t("chat.placeholder")} sendLabel={t("chat.send")} onSend={onSend} />
    </div>
  );
}
