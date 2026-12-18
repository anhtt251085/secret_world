/**
 * Thin typed REST client. Request/response types come from `schema.d.ts`, which is generated
 * from the API's OpenAPI document (`npm run gen:api`). Auth is pluggable: the dev header now,
 * OIDC bearer tokens later (swap `AuthProvider`).
 */
import type { components, paths } from "./schema";

export type Locale = "en" | "ja" | "vi";

export interface AuthProvider {
  headers(): Record<string, string>;
  wsQuery(): Record<string, string>;
}

export const devAuth = (user: string): AuthProvider => ({
  headers: () => ({ "x-dev-user": user }),
  wsQuery: () => ({ dev_user: user }),
});

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

export const newKey = (): string => crypto.randomUUID().replace(/-/g, "");

type Json = Record<string, unknown>;

export class ApiClient {
  constructor(
    private auth: AuthProvider,
    private locale: Locale = "en",
    private base = "",
  ) {}

  setLocale(locale: Locale): void {
    this.locale = locale;
  }

  async request<T = Json>(method: string, path: string, body?: unknown): Promise<T> {
    const res = await fetch(this.base + path, {
      method,
      headers: {
        "content-type": "application/json",
        "accept-language": this.locale,
        ...this.auth.headers(),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (res.status === 204) return undefined as T;
    const data = await res.json();
    if (!res.ok) {
      const err = data?.error ?? {};
      throw new ApiError(res.status, err.code ?? "unknown", err.message ?? res.statusText);
    }
    return data as T;
  }

  /** GET raw bytes (audio clips) with the same auth and language headers as JSON requests. */
  async bytes(path: string): Promise<ArrayBuffer> {
    const res = await fetch(this.base + path, { headers: { "accept-language": this.locale, ...this.auth.headers() } });
    if (!res.ok) {
      const err = (await res.json().catch(() => ({})))?.error ?? {};
      throw new ApiError(res.status, err.code ?? "unknown", err.message ?? res.statusText);
    }
    return res.arrayBuffer();
  }

  /** The character's reply for a turn, spoken in the character's own voice (WAV). */
  replyVoice = (id: string, turnId: string) =>
    this.bytes(`/v1/characters/${id}/messages/${encodeURIComponent(turnId)}/voice`);
  /** A short greeting in one of the voices, for choosing how the character sounds. */
  voiceSample = (preset: VoicePreset, lang: Locale) => this.bytes(`/v1/voices/${preset}/sample?lang=${lang}`);

  // --- typed helpers for the most used endpoints -----------------------------------------
  account = () => this.request<Json>("GET", "/v1/account");
  putSettings = (body: Json) => this.request<Json>("PUT", "/v1/account/settings", body);
  listCharacters = () =>
    this.request<paths["/v1/characters"]["get"]["responses"]["200"]["content"]["application/json"]>(
      "GET",
      "/v1/characters",
    );
  createCharacter = (
    body: paths["/v1/characters"]["post"]["requestBody"]["content"]["application/json"],
  ) => this.request<CharacterOut>("POST", "/v1/characters", body);
  /** Proposes looks assembled from approved parts. Free and deterministic: nothing is saved. */
  assembleLooks = (body: { family_id?: "chibi_biped_v1"; hints?: StyleHints; count?: number }) =>
    this.request<{ looks: CharacterDNA[] }>("POST", "/v1/characters/assemble", body);
  state = (id: string) => this.request<StateSnapshot>("GET", `/v1/characters/${id}/state`);
  room = (id: string) => this.request<RoomOut>("GET", `/v1/characters/${id}/room`);
  recap = (id: string) => this.request<{ entries: { at: string; text: string }[]; disclaimer: string }>(
    "GET",
    `/v1/characters/${id}/recap`,
  );
  equipment = (id: string) =>
    this.request<{ slots: Record<string, { entitlement_id: string; sku: string }> }>(
      "GET",
      `/v1/characters/${id}/equipment`,
    );
  catalog = () =>
    this.request<{ currency: string; items: CatalogItem[] }>("GET", "/v1/catalog");
  inventory = () => this.request<{ items: { id: string; sku: string }[] }>("GET", "/v1/inventory");
  checkout = (sku: string) =>
    this.request<{ order: { id: string; status: string }; checkout_url: string }>("POST", "/v1/checkout", {
      sku,
      idempotency_key: newKey(),
    });
  /** Dev only: completes a fake-payments order (stands in for the store's payment page). */
  devPay = (orderId: string) => this.request<Json>("POST", `/v1/dev/payments/fake/${orderId}/pay`);
  /** The room as `tla.environment.v1` EnvironmentDNA (template, anchors, placements, walking data). */
  roomScene = (roomId: string) => this.request<SceneDNA>("GET", `/v1/rooms/${roomId}/scene`);
  setEnvironment = (roomId: string, sku: string) =>
    this.request<RoomOut>("PUT", `/v1/rooms/${roomId}/environment`, { sku });
  // Character Factory: photo -> three concepts -> chosen one in 3D with expression faces.
  factoryCreate = (body: FactoryJobCreate) => this.request<FactoryJob>("POST", "/v1/factory/jobs", body);
  factoryChoose = (jobId: string, index: number) =>
    this.request<FactoryJob>("POST", `/v1/factory/jobs/${jobId}/choose`, { index });
  factoryJob = (jobId: string) => this.request<FactoryJob>("GET", `/v1/factory/jobs/${jobId}`);
  interact = (id: string, body: Omit<InteractionIn, "idempotency_key">) =>
    this.request<InteractionOut>("POST", `/v1/characters/${id}/interactions`, {
      ...body,
      idempotency_key: newKey(),
    });

  wsUrl(characterId: string, after: number): string {
    const q = new URLSearchParams({ character_id: characterId, after: String(after), ...this.auth.wsQuery() });
    const proto = location.protocol === "https:" ? "wss" : "ws";
    return `${proto}://${location.host}${this.base}/v1/events/ws?${q}`;
  }
}

export type FactoryJob = components["schemas"]["FactoryJobOut"];
export type CharacterDNA = components["schemas"]["CharacterDNA"];
export type StyleHints = components["schemas"]["StyleHints"];
export type FactoryJobCreate = components["schemas"]["FactoryJobCreate"];

export type CharacterOut =
  paths["/v1/characters/{character_id}"]["get"]["responses"]["200"]["content"]["application/json"];

export interface StateSnapshot {
  character_id: string;
  version: number;
  mood: string;
  needs: Record<string, number>;
  current_action: { action: string; target_id: string | null; started_at: string; ends_at: string } | null;
}

export interface CatalogItem {
  sku: string;
  slot: string;
  name: string;
  description: string | null;
  starter: boolean;
  price: { currency: string; amount_minor: number } | null;
  /** The set an item belongs to ("magic", "fairy", ...), if any. */
  collection?: string | null;
}

export interface RoomOut {
  id: string;
  layout_version: number;
  size_m: [number, number];
  /** Catalog SKU of the room's environment (slot "environment"). */
  environment?: string;
  items: { id: string; entitlement_id: string; sku: string; x: number; z: number; rotation_deg: number }[];
}

export interface SceneBox {
  center: [number, number];
  size: [number, number];
}

export interface SceneAnchor {
  id: string;
  kind: "sit" | "sleep" | "read" | "play" | "item_slot";
  position: [number, number];
  yaw_deg: 0 | 90 | 180 | 270;
  accepts: string[];
}

/** `tla.environment.v1` (packages/contracts/schema/environment_dna.schema.json). */
export interface SceneDNA {
  schema: "tla.environment.v1";
  template: string;
  theme: string;
  mode: "static" | "hybrid" | "room3d" | "district";
  camera: string;
  lighting: string;
  weather: string | null;
  bounds_m: [number, number];
  grid_m: number;
  spawn: [number, number];
  door: [number, number] | null;
  agent_radius_m: number;
  colliders: SceneBox[];
  anchors: SceneAnchor[];
  placements: {
    instance_id: string;
    sku: string;
    entitlement_id: string | null;
    position_m: [number, number, number];
    yaw_deg: number;
    anchor: string | null;
    footprint_m: [number, number] | null;
  }[];
  revision: number;
}

export interface InteractionIn {
  turn_id: string;
  idempotency_key: string;
  kind: "chat" | "tap" | "command";
  text?: string;
  command?: { type: string; target_id?: string | null };
  /** Typed, or spoken (speech-to-text on the device); a spoken turn gets a short, speakable reply. */
  modality?: "text" | "voice";
}

/** How the character sounds this turn: mirrors the user's style, the scene's vibe, typing or talking. */
export interface ReplyTone {
  register: "neutral" | "casual" | "polite";
  energy: "low" | "mid" | "high";
  emoji: boolean;
  length: "short" | "normal";
  feeling: "neutral" | "down" | "excited";
  vibe: string;
  modality: "text" | "voice";
  voice: { rate: number; pitch: number };
}

export interface InteractionOut {
  turn_id: string;
  reply: { type: string; speech: string; lang: string; emotion: string; gesture: string; tone?: ReplyTone } | null;
  action: { action: string; target_id: string | null } | null;
  rejected: string | null;
  safety: { message: string; resources: { items: { name: string; url: string; contact?: string | null }[] } } | null;
  disclosure: string | null;
  state: StateSnapshot;
}

export type VoicePreset = NonNullable<components["schemas"]["Personality"]["voice"]>;
