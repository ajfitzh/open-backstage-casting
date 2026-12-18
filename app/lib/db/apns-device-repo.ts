import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";

export type ApnsEnvironment = "sandbox" | "production";

export async function upsertApnsDeviceToken(input: {
  organizationId: number;
  personId: number;
  token: string;
  environment: ApnsEnvironment;
}): Promise<void> {
  const db = getDb();
  const now = new Date();
  await db
    .insert(schema.apnsDeviceTokens)
    .values({
      organizationId: input.organizationId,
      personId: input.personId,
      token: input.token,
      environment: input.environment,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: [schema.apnsDeviceTokens.organizationId, schema.apnsDeviceTokens.token],
      set: {
        personId: input.personId,
        environment: input.environment,
        updatedAt: now,
      },
    });
}

export type DeleteApnsDeviceTokenResult = "deleted" | "missing" | "forbidden";

export async function deleteApnsDeviceToken(input: {
  organizationId: number;
  personId: number;
  token: string;
}): Promise<DeleteApnsDeviceTokenResult> {
  const db = getDb();
  const [row] = await db
    .select({
      id: schema.apnsDeviceTokens.id,
      personId: schema.apnsDeviceTokens.personId,
    })
    .from(schema.apnsDeviceTokens)
    .where(
      and(
        eq(schema.apnsDeviceTokens.organizationId, input.organizationId),
        eq(schema.apnsDeviceTokens.token, input.token)
      )
    )
    .limit(1);

  if (!row) return "missing";
  if (row.personId !== input.personId) return "forbidden";

  await db
    .delete(schema.apnsDeviceTokens)
    .where(
      and(
        eq(schema.apnsDeviceTokens.id, row.id),
        eq(schema.apnsDeviceTokens.organizationId, input.organizationId),
        eq(schema.apnsDeviceTokens.personId, input.personId)
      )
    );

  return "deleted";
}
