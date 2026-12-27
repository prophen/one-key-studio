import { isVisitorKey, OPENROUTER_ORIGIN } from "@/lib/config";

const pendingKey = "studio.oauth";
const lifetime = 10 * 60 * 1000;

function encode(bytes: Uint8Array) {
  return btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

export async function authorizationUrl(origin: string, storage: Storage) {
  const callback = new URL("/", origin);
  if (callback.protocol !== "https:" && !["localhost", "127.0.0.1", "[::1]"].includes(callback.hostname)) {
    throw new Error("HTTPS required");
  }
  const verifier = encode(crypto.getRandomValues(new Uint8Array(32)));
  const state = encode(crypto.getRandomValues(new Uint8Array(32)));
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  const url = new URL("/auth", OPENROUTER_ORIGIN);
  url.search = new URLSearchParams({
    callback_url: callback.href,
    code_challenge: encode(new Uint8Array(digest)),
    code_challenge_method: "S256",
    state,
    key_label: "One-Key Studio",
    limit: "1",
    expiration: "1-hour",
  }).toString();
  storage.setItem(pendingKey, JSON.stringify({ verifier, state, expires: Date.now() + lifetime }));
  return url.href;
}

export async function exchangeCode(params: URLSearchParams, storage: Storage) {
  const pending = storage.getItem(pendingKey);
  storage.removeItem(pendingKey);
  const code = params.get("code");
  if (!pending || !code || params.has("error")) throw new Error("Missing authorization");
  const { verifier, state, expires } = JSON.parse(pending);
  if (!verifier || !state || state !== params.get("state") || !(expires > Date.now())) {
    throw new Error("Invalid authorization");
  }
  const response = await fetch(OPENROUTER_ORIGIN + "/api/v1/auth/keys", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ code, code_verifier: verifier, code_challenge_method: "S256" }),
    cache: "no-store",
    credentials: "omit",
    redirect: "error",
    referrerPolicy: "no-referrer",
  });
  if (!response.ok) throw new Error("Exchange failed");
  const { key } = await response.json();
  if (typeof key !== "string" || !isVisitorKey(key)) throw new Error("Invalid key");
  return key;
}
