import { useState } from "react";
import type { ApiClient, Locale } from "../api/client";
import { LOCALES, translate } from "../i18n";
import { useApp } from "../state/store";

const VI_PAIRS: [string, string][] = [
  ["mình", "bạn"], ["tớ", "cậu"], ["em", "anh"], ["em", "chị"], ["anh", "em"], ["chị", "em"],
];

export function Onboarding({ api }: { api: ApiClient }) {
  const { locale, set } = useApp();
  const t = (k: Parameters<typeof translate>[1]) => translate(locale, k);
  const [name, setName] = useState("");
  const [country, setCountry] = useState(locale === "ja" ? "JP" : locale === "vi" ? "VN" : "US");
  const [dialogue, setDialogue] = useState<Locale>(locale);
  const [preset, setPreset] = useState("cheerful");
  const [age, setAge] = useState(false);
  const [jaFirst, setJaFirst] = useState("わたし");
  const [viPair, setViPair] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setError(null);
    try {
      await api.putSettings({
        ui_locale: locale,
        country,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        age_confirmed: age,
      });
      const [self, user] = VI_PAIRS[viPair];
      const character = await api.createCharacter({
        name,
        family_id: "chibi_human_v1",
        dialogue_locale: dialogue,
        personality: { preset: preset as "cheerful", traits: {} },
        address_forms: {
          ja: { first_person: jaFirst as "わたし", user_suffix: "さん", politeness: "casual" },
          vi: { self_pronoun: self as "mình", user_pronoun: user as "bạn" },
          en: {},
        },
      });
      set({ character });
    } catch (e) {
      setError(e instanceof Error ? e.message : t("error.generic"));
    }
  };

  return (
    <div className="card">
      <h2>{t("onboarding.welcome")}</h2>
      <label>
        {t("onboarding.characterName")}
        <input value={name} maxLength={24} onChange={(e) => setName(e.target.value)} />
      </label>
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
      <button disabled={!name || !age} onClick={submit}>
        {t("onboarding.create")}
      </button>
      {error && <p className="error">{error}</p>}
    </div>
  );
}
