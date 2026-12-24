import { AsyncLocalStorage } from "node:async_hooks";
import { createRequire } from "node:module";
import { encode } from "next-auth/jwt";

const require = createRequire(import.meta.url);

type Store = {
  getStore: () => unknown;
  run: (store: unknown, fn: () => unknown) => unknown;
};

let patched = false;
const workAls = new AsyncLocalStorage<unknown>();
const unitAls = new AsyncLocalStorage<unknown>();

export function ensureNextRequestStores(): void {
  if (patched) return;
  const work = require("next/dist/server/app-render/work-async-storage.external.js")
    .workAsyncStorage as Store;
  const unit = require("next/dist/server/app-render/work-unit-async-storage.external.js")
    .workUnitAsyncStorage as Store;
  work.getStore = () => workAls.getStore();
  work.run = (store, fn) => workAls.run(store, fn);
  unit.getStore = () => unitAls.getStore();
  unit.run = (store, fn) => unitAls.run(store, fn);
  patched = true;
}

export async function withRequestContext<T>(
  init: { headers?: Record<string, string>; cookies?: Record<string, string> },
  fn: () => Promise<T>
): Promise<T> {
  ensureNextRequestStores();
  const headers = new Headers(init.headers);
  if (init.cookies) {
    headers.set(
      "cookie",
      Object.entries(init.cookies)
        .map(([key, value]) => `${key}=${value}`)
        .join("; ")
    );
  }
  const { RequestCookies } = require("next/dist/server/web/spec-extension/cookies.js") as {
    RequestCookies: new (headers: Headers) => { get: (name: string) => { value: string } | undefined };
  };
  const workStore = { route: "/unit-test", forceStatic: false };
  const unitStore = {
    type: "request",
    phase: "render",
    headers,
    cookies: new RequestCookies(headers),
  };
  return workAls.run(workStore, () => unitAls.run(unitStore, fn)) as Promise<T>;
}

export async function sessionCookie(input: {
  email: string;
  name?: string;
  role?: string;
  id?: string;
}): Promise<string> {
  const secret = process.env.NEXTAUTH_SECRET || process.env.AUTH_SECRET;
  if (!secret) throw new Error("NEXTAUTH_SECRET is required for session cookies.");
  return encode({
    secret,
    salt: "authjs.session-token",
    token: {
      email: input.email,
      name: input.name ?? "Test User",
      role: input.role ?? "Guest",
      sub: input.id ?? "1",
      id: input.id ?? "1",
    },
  });
}
