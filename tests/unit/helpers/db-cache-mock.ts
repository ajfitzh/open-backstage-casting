import { getTableName } from "drizzle-orm";

type DbCache = {
  url: string;
  pool: { end: () => Promise<void> };
  db: unknown;
};

const globalForDb = globalThis as typeof globalThis & {
  __openBackstageDbCache?: DbCache;
};

export const FAKE_DB_URL = "postgresql://local:local@127.0.0.1:5432/coverage_batch3";

export type TableRows = Record<string, unknown[] | (() => unknown[])>;

function rowsFor(table: unknown, handlers: TableRows): unknown[] {
  const name = table ? getTableName(table as never) : "";
  const handler = handlers[name];
  if (typeof handler === "function") return handler();
  return handler ?? [];
}

export function installDbCache(handlers: TableRows, extras?: Record<string, unknown>) {
  process.env.DATABASE_URL = FAKE_DB_URL;
  delete process.env.DATA_BACKEND;

  const chain = (table?: unknown) => {
    const api: Record<string, unknown> = {};
    const resolve = () => Promise.resolve(rowsFor(table, handlers));
    api.from = (next: unknown) => chain(next);
    api.leftJoin = () => api;
    api.innerJoin = () => api;
    api.where = () => api;
    api.orderBy = () => api;
    api.groupBy = () => api;
    api.limit = () => resolve();
    api.then = (resolveThen: (value: unknown) => unknown, reject: (reason: unknown) => unknown) =>
      resolve().then(resolveThen, reject);
    return api;
  };

  const db: Record<string, unknown> = {
    select: () => chain(),
    insert: (table: unknown) => ({
      values: () => {
        const inserted = rowsFor(table, handlers);
        const result = inserted.length > 0 ? inserted : [{ id: 1 }];
        const api: Record<string, unknown> = {
          returning: async () => result,
          onConflictDoNothing: () => ({
            returning: async () => result,
          }),
          onConflictDoUpdate: async () => undefined,
          then: (resolveThen: (value: unknown) => unknown, reject: (reason: unknown) => unknown) =>
            Promise.resolve(undefined).then(resolveThen, reject),
        };
        return api;
      },
    }),
    update: (table: unknown) => ({
      set: () => ({
        where: () => {
          const updated = rowsFor(table, handlers).map((row) =>
            row && typeof row === "object"
              ? {
                  ...(row as Record<string, unknown>),
                  revokedAt:
                    (row as { revokedAt?: Date | null }).revokedAt ?? new Date(),
                  revokedByEmail:
                    (row as { revokedByEmail?: string | null }).revokedByEmail ??
                    "admin@example.com",
                  lastHeartbeatAt:
                    (row as { lastHeartbeatAt?: Date | null }).lastHeartbeatAt ?? new Date(),
                  heartbeatStatus:
                    (row as { heartbeatStatus?: string | null }).heartbeatStatus ?? "online",
                }
              : row
          );
          const api: Record<string, unknown> = {
            returning: async () => updated,
            then: (resolveThen: (value: unknown) => unknown, reject: (reason: unknown) => unknown) =>
              Promise.resolve(updated).then(resolveThen, reject),
          };
          return api;
        },
      }),
    }),
    delete: () => ({
      where: async () => undefined,
    }),
    transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn(db),
    ...extras,
  };

  const previous = globalForDb.__openBackstageDbCache;
  globalForDb.__openBackstageDbCache = {
    url: FAKE_DB_URL,
    pool: { end: async () => {} },
    db,
  };
  return () => {
    globalForDb.__openBackstageDbCache = previous;
  };
}
