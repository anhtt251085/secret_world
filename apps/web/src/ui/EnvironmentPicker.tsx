import { useCallback, useEffect, useState } from "react";
import type { ApiClient, CatalogItem, Locale, RoomOut } from "../api/client";
import type { MessageKey } from "../i18n";
import { DEFAULT_ENVIRONMENT } from "../render/environment";

export function formatPrice(p: NonNullable<CatalogItem["price"]>, locale: Locale): string {
  const zeroDecimal = p.currency === "JPY" || p.currency === "VND";
  return new Intl.NumberFormat(locale, { style: "currency", currency: p.currency }).format(
    zeroDecimal ? p.amount_minor : p.amount_minor / 100,
  );
}

/** Room environments: switch between owned ones, buy the others (sold in the catalog). */
export function EnvironmentPicker({
  api,
  room,
  locale,
  t,
  onChanged,
}: {
  api: ApiClient;
  room: RoomOut;
  locale: Locale;
  t: (k: MessageKey, p?: Record<string, string>) => string;
  onChanged: (room: RoomOut) => void;
}) {
  const [items, setItems] = useState<CatalogItem[]>([]);
  const [owned, setOwned] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [cat, inv] = await Promise.all([api.catalog(), api.inventory()]);
    setItems(cat.items.filter((i) => i.slot === "environment"));
    setOwned(new Set(inv.items.map((i) => i.sku)));
  }, [api]);
  useEffect(() => {
    load().catch(() => {});
  }, [load]);

  const use = async (sku: string) => {
    setError(null);
    setBusy(sku);
    try {
      if (!owned.has(sku)) {
        const co = await api.checkout(sku);
        if (import.meta.env.DEV && co.checkout_url.includes("/dev/checkout/")) {
          await api.devPay(co.order.id); // the fake store "pays" at once in development
        } else {
          window.location.assign(co.checkout_url); // the store's payment page; it returns to the app
          return;
        }
        await load();
      }
      onChanged(await api.setEnvironment(room.id, sku));
    } catch (e) {
      setError(e instanceof Error ? e.message : t("error.generic"));
    } finally {
      setBusy(null);
    }
  };

  if (items.length < 2) return null;
  const current = room.environment ?? DEFAULT_ENVIRONMENT;
  return (
    <section className="card environments">
      <h3>{t("room.environments")}</h3>
      <div className="env-list">
        {items.map((i) => {
          const active = i.sku === current;
          const mine = owned.has(i.sku) || i.starter;
          return (
            <button
              key={i.sku}
              className={`env ${active ? "active" : ""}`}
              data-sku={i.sku}
              disabled={active || busy !== null}
              title={i.description ?? undefined}
              onClick={() => use(i.sku)}
            >
              <span className={`swatch ${i.sku}`} />
              <span className="env-name">{i.name}</span>
              <small>
                {active
                  ? t("room.inUse")
                  : mine
                    ? t("room.use")
                    : i.price
                      ? t("room.buy", { price: formatPrice(i.price, locale) })
                      : ""}
              </small>
            </button>
          );
        })}
      </div>
      {error && <p className="error">{error}</p>}
    </section>
  );
}
