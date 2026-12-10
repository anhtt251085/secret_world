import { useEffect, useMemo, useState } from "react";
import { ApiClient, devAuth, type Locale } from "./api/client";
import { LOCALES, translate } from "./i18n";
import { useApp } from "./state/store";
import { Onboarding } from "./ui/Onboarding";
import { RoomView } from "./ui/RoomView";

export function App() {
  const { user, locale, character, set } = useApp();
  const [draftUser, setDraftUser] = useState("");
  const api = useMemo(() => (user ? new ApiClient(devAuth(user), locale) : null), [user, locale]);

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  useEffect(() => {
    if (!api) return;
    api.listCharacters().then((list) => set({ character: list[0] ?? null }));
  }, [api, set]);

  return (
    <main lang={locale}>
      <nav>
        <h1>{translate(locale, "app.title")}</h1>
        <select value={locale} onChange={(e) => set({ locale: e.target.value as Locale })}>
          {LOCALES.map((l) => (
            <option key={l.id} value={l.id}>{l.label}</option>
          ))}
        </select>
      </nav>
      {!user && (
        <div className="card">
          <label>
            {translate(locale, "onboarding.user")}
            <input value={draftUser} onChange={(e) => setDraftUser(e.target.value)} />
          </label>
          <button disabled={!/^[A-Za-z0-9_.-]{1,64}$/.test(draftUser)} onClick={() => set({ user: draftUser })}>
            OK
          </button>
        </div>
      )}
      {api && !character && <Onboarding api={api} />}
      {api && character && <RoomView api={api} />}
    </main>
  );
}
