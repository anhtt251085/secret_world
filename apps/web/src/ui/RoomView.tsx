import { useCallback, useEffect, useState } from "react";
import { Credits } from "./Credits";
import type { ApiClient, FactoryJob, InteractionOut, ReplyTone, SceneDNA } from "../api/client";
import { connectEvents } from "../api/events";
import { translate } from "../i18n";
import { RoomScene } from "../render/RoomScene";
import { savedLookView } from "../state/lookView";
import { useApp } from "../state/store";
import { activeGame } from "../game/layer";
import { ChatInput } from "./ChatInput";
import { GameHud } from "./GameHud";
import { worldRules } from "../game/rules";
import { EnvironmentPicker } from "./EnvironmentPicker";
import { duckMusic, MusicToggle } from "./MusicToggle";
import { canPlayVoice, canSpeak, sayReply, stopVoice, unlockAudio } from "./voice";

export function RoomView({ api }: { api: ApiClient }) {
  const { character, snapshot, room, chat, locale, set, addChat } = useApp();
  const t = (k: Parameters<typeof translate>[1], p?: Record<string, string>) => translate(locale, k, p);
  const [journal, setJournal] = useState<string[]>([]);
  const [resources, setResources] = useState<InteractionOut["safety"]>(null);
  const [emotion, setEmotion] = useState<{ value: string; at: number } | null>(null);
  const [gesture, setGesture] = useState<{ value: string; at: number } | null>(null);
  const [speech, setSpeech] = useState<{ value: string; at: number } | null>(null);
  const [outfit, setOutfit] = useState<string[]>([]);
  const [tone, setTone] = useState<ReplyTone | null>(null);
  // Spoken replies: on by the toggle, and for every turn the user says out loud.
  const [voiceReplies, setVoiceReplies] = useState(false);
  // The reply being said out loud: how long (the clip's real length) and by which voice.
  const [talk, setTalk] = useState<{ seconds: number; via: string; at: number } | null>(null);
  const lang = character!.dialogue_locale ?? locale;
  const [generated, setGenerated] = useState<FactoryJob | null>(null);
  const [view] = useState(savedLookView);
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

  const apply = (res: InteractionOut, spoken = false) => {
    if (res.disclosure) addChat({ role: "system", text: res.disclosure });
    if (res.reply) {
      if (res.reply.tone) setTone(res.reply.tone);
      if (spoken || voiceReplies) {
        const reply = res.reply;
        sayReply(() => api.replyVoice(id, res.turn_id), reply).then(({ via, seconds }) => {
          if (via !== "none") {
            setTalk({ seconds, via, at: Date.now() });
            duckMusic(seconds); // the music steps back while the character talks
          }
        });
      }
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

  const onSend = (text: string, modality: "text" | "voice" = "text") => {
    activeGame()?.chatted(); // talking to the character fills Heartlight (docs/v2_story.md)
    if (modality === "voice" || voiceReplies) unlockAudio(); // browsers only start audio from a user action
    addChat({ role: "user", text });
    api.interact(id, { turn_id: crypto.randomUUID(), kind: "chat", text, modality }).then((res) => apply(res, modality === "voice"));
  };

  return (
    <div className="room">
      <header>
        <strong>{character!.name}</strong> <span className="badge">{t("safety.aiLabel")}</span>
        <MusicToggle sku={room?.environment} label={t("music.label")} />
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
        talk={talk}
        tone={tone}
        onTap={onTap}
        scene={scene}
        view={view}
        game={view === "chibi"}
        overlay={view === "chibi" ? <GameHud t={t} world={!!worldRules(room?.environment)} /> : undefined}
      />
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
      {(canPlayVoice() || canSpeak()) && (
        <label className="voice-replies">
          <input
            type="checkbox"
            checked={voiceReplies}
            onChange={(e) => {
              if (e.target.checked) unlockAudio();
              else stopVoice();
              setVoiceReplies(e.target.checked);
            }}
          /> 🔊{" "}
          {t("chat.voiceReplies")}
        </label>
      )}
      <ChatInput
        placeholder={t("chat.placeholder")}
        sendLabel={t("chat.send")}
        onSend={(text) => onSend(text)}
        talk={{ lang, talkLabel: t("chat.talk"), listeningLabel: t("chat.listening"), onSpoken: (text) => onSend(text, "voice") }}
      />
    </div>
  );
}
