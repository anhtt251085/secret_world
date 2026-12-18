import { useState } from "react";
import type { ApiClient, CharacterDNA, FactoryJob, Locale, VoicePreset } from "../api/client";
import { LOCALES, translate } from "../i18n";
import { SPECIES, SPECIES_FAMILY, type Species } from "../render/animal";
import { useApp } from "../state/store";
import { FactoryFlow, fileToBase64 } from "./FactoryFlow";
import { LookPicker } from "./LookPicker";
import { canPlayVoice, playClip, unlockAudio } from "./voice";

const VOICES: VoicePreset[] = ["sweet", "bright", "soft"];
/** The voice each personality has when none is picked (the same defaults as the API's). */
const PERSONALITY_VOICE: Record<string, VoicePreset> = { cheerful: "bright", playful: "bright", curious: "sweet", calm: "soft" };

const MAX_PHOTO_BYTES = 8 * 1024 * 1024;

const VI_PAIRS: [string, string][] = [
  ["mình", "bạn"], ["tớ", "cậu"], ["em", "anh"], ["em", "chị"], ["anh", "em"], ["chị", "em"],
];

export function Onboarding({ api }: { api: ApiClient }) {
  const { locale, set } = useApp();
  const t = (k: Parameters<typeof translate>[1], p?: Record<string, string>) => translate(locale, k, p);
  const [name, setName] = useState("");
  const [country, setCountry] = useState(locale === "ja" ? "JP" : locale === "vi" ? "VN" : "US");
  const [dialogue, setDialogue] = useState<Locale>(locale);
  const [preset, setPreset] = useState("cheerful");
  const [voice, setVoice] = useState<VoicePreset | "">(""); // "" = the personality's own voice
  const [hearing, setHearing] = useState(false);
  const [age, setAge] = useState(false);
  const [jaFirst, setJaFirst] = useState("わたし");
  const [viPair, setViPair] = useState(0);
  const [species, setSpecies] = useState<Species>("cat");
  const [dna, setDna] = useState<CharacterDNA | null>(null);
  const [look, setLook] = useState<"animal" | "photo">("animal");
  const [photo, setPhoto] = useState<File | null>(null);
  const [subject, setSubject] = useState<"pet" | "self">("pet");
  const [consent, setConsent] = useState(false);
  const [jobId, setJobId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fail = (e: unknown) => setError(e instanceof Error ? e.message : t("error.generic"));

  const create = async (job: FactoryJob | null) => {
    setError(null);
    try {
      const [self, user] = VI_PAIRS[viPair];
      const character = await api.createCharacter({
        name,
        // An assembled look uses the chibi family; without one (or with a photo) keep the animal family.
        ...(job
          ? { family_id: SPECIES_FAMILY[species] as "pet_cat_v1", appearance: { factory_job_id: job.id } }
          : dna
            ? { family_id: "chibi_biped_v1" as const, appearance: { dna } }
            : { family_id: SPECIES_FAMILY[species] as "pet_cat_v1" }),
        dialogue_locale: dialogue,
        personality: { preset: preset as "cheerful", traits: {}, ...(voice ? { voice } : {}) },
        address_forms: {
          ja: { first_person: jaFirst as "わたし", user_suffix: "さん", politeness: "casual" },
          vi: { self_pronoun: self as "mình", user_pronoun: user as "bạn" },
          en: {},
        },
      });
      set({ character });
    } catch (e) {
      fail(e);
    }
  };

  const submit = async () => {
    setError(null);
    try {
      await api.putSettings({
        ui_locale: locale,
        country,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        age_confirmed: age,
      });
      if (look === "animal" || !photo) return create(null);
      if (photo.size > MAX_PHOTO_BYTES) return setError(t("factory.tooLarge"));
      const job = await api.factoryCreate({ photo: await fileToBase64(photo), subject, consent });
      setJobId(job.id);
    } catch (e) {
      fail(e);
    }
  };

  if (jobId) {
    return (
      <div className="card">
        <h2>{name}</h2>
        <FactoryFlow
          api={api}
          jobId={jobId}
          t={t}
          onReady={(job) => void create(job)}
          onFallback={() => {
            setJobId(null);
            setLook("animal");
          }}
        />
        {error && <p className="error">{error}</p>}
      </div>
    );
  }

  const photoOk = look === "animal" || (photo !== null && consent);

  return (
    <div className="card">
      <h2>{t("onboarding.welcome")}</h2>
      <label>
        {t("onboarding.characterName")}
        <input value={name} maxLength={24} onChange={(e) => setName(e.target.value)} />
      </label>
      <label>
        {t("onboarding.species")}
        <select value={species} onChange={(e) => setSpecies(e.target.value as Species)}>
          {SPECIES.map((s) => (
            <option key={s} value={s}>{t(`species.${s}`)}</option>
          ))}
        </select>
      </label>
      <fieldset className="look">
        <legend>{t("factory.look")}</legend>
        <label className="row">
          <input type="radio" checked={look === "animal"} onChange={() => setLook("animal")} />
          {t("factory.lookAnimal")}
        </label>
        {look === "animal" && <LookPicker api={api} species={species} t={t} value={dna} onChange={setDna} />}
        <label className="row">
          <input type="radio" checked={look === "photo"} onChange={() => setLook("photo")} />
          {t("factory.lookPhoto")}
        </label>
        {look === "photo" && (
          <>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => setPhoto(e.target.files?.[0] ?? null)}
            />
            <label>
              {t("factory.subject")}
              <select value={subject} onChange={(e) => setSubject(e.target.value as "pet" | "self")}>
                <option value="pet">{t("factory.subjectPet")}</option>
                <option value="self">{t("factory.subjectSelf")}</option>
              </select>
            </label>
            <label className="row">
              <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
              {t("factory.consent")}
            </label>
          </>
        )}
      </fieldset>
      <label>
        {t("onboarding.country")}
        <select value={country} onChange={(e) => setCountry(e.target.value)}>
          <option value="JP">日本</option>
          <option value="VN">Việt Nam</option>
          <option value="US">United States</option>
        </select>
      </label>
      <label>
        {t("onboarding.dialogueLanguage")}
        <select value={dialogue} onChange={(e) => setDialogue(e.target.value as Locale)}>
          {LOCALES.map((l) => (
            <option key={l.id} value={l.id}>{l.label}</option>
          ))}
        </select>
      </label>
      <label>
        {t("onboarding.personality")}
        <select value={preset} onChange={(e) => setPreset(e.target.value)}>
          {["cheerful", "calm", "curious", "playful"].map((p) => (
            <option key={p}>{p}</option>
          ))}
        </select>
      </label>
      <label>
        {t("onboarding.voice")}
        <select value={voice} onChange={(e) => setVoice(e.target.value as VoicePreset | "")}>
          <option value="">{t("onboarding.voiceAuto")}</option>
          {VOICES.map((v) => (
            <option key={v} value={v}>{t(`voice.${v}`)}</option>
          ))}
        </select>
        {canPlayVoice() && (
          <button
            type="button"
            className="voice-preview"
            disabled={hearing}
            onClick={() => {
              unlockAudio();
              setHearing(true);
              api
                .voiceSample(voice || PERSONALITY_VOICE[preset] || "sweet", dialogue)
                .then((clip) => playClip(clip))
                .catch(fail)
                .finally(() => setHearing(false));
            }}
          >
            ▶ {t("onboarding.voiceHear")}
          </button>
        )}
      </label>
      {dialogue === "ja" && (
        <label>
          {t("onboarding.addressJa")}
          <select value={jaFirst} onChange={(e) => setJaFirst(e.target.value)}>
            {["わたし", "僕", "あたし", "俺", "うち"].map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
        </label>
      )}
      {dialogue === "vi" && (
        <label>
          {t("onboarding.addressVi")}
          <select value={viPair} onChange={(e) => setViPair(Number(e.target.value))}>
            {VI_PAIRS.map(([s, u], i) => (
              <option key={i} value={i}>{`${s} – ${u}`}</option>
            ))}
          </select>
        </label>
      )}
      <label className="row">
        <input type="checkbox" checked={age} onChange={(e) => setAge(e.target.checked)} />
        {t("onboarding.age")}
      </label>
      <button disabled={!name || !age || !photoOk} onClick={submit}>
        {t("onboarding.create")}
      </button>
      {error && <p className="error">{error}</p>}
    </div>
  );
}
