import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  normalizeCaCertificate,
  resolvePgConnection,
} from "../../db/ssl.ts";

const PEM =
  "-----BEGIN CERTIFICATE-----\nMIIBfakefakefake\n-----END CERTIFICATE-----";
const URL_PLAIN = "postgresql://app:p%40ss@143.198.7.15:5432/openbackstage";

describe("resolvePgConnection (DATABASE_SSL_CA)", () => {
  it("is a no-op when DATABASE_SSL_CA is unset or blank", () => {
    assert.deepEqual(resolvePgConnection(URL_PLAIN, {}), {
      connectionString: URL_PLAIN,
    });
    assert.deepEqual(
      resolvePgConnection(`${URL_PLAIN}?sslmode=require`, {
        DATABASE_SSL_CA: "   ",
      }),
      { connectionString: `${URL_PLAIN}?sslmode=require` }
    );
  });

  it("leaves Neon-style URLs alone when no CA is configured", () => {
    const neon = "postgresql://u:p@ep-x-pooler.us-east-1.aws.neon.tech/neondb?sslmode=require";
    assert.equal(resolvePgConnection(neon, {}).connectionString, neon);
    assert.equal(resolvePgConnection(neon, {}).ssl, undefined);
  });

  it("adds a verifying ssl object and strips sslmode params that would override it", () => {
    const resolved = resolvePgConnection(
      `${URL_PLAIN}?sslmode=verify-full&application_name=obc&sslrootcert=/x.crt`,
      { DATABASE_SSL_CA: PEM }
    );
    assert.equal(
      resolved.connectionString,
      `${URL_PLAIN}?application_name=obc`
    );
    assert.equal(resolved.ssl?.rejectUnauthorized, true);
    assert.equal(resolved.ssl?.ca, `${PEM}\n`);
  });

  it("keeps the password and path byte-for-byte", () => {
    const resolved = resolvePgConnection(`${URL_PLAIN}?sslmode=require`, {
      DATABASE_SSL_CA: PEM,
    });
    assert.equal(resolved.connectionString, URL_PLAIN);
  });

  it("respects an explicit sslmode=disable (local dev)", () => {
    const local = "postgresql://postgres:postgres@localhost:5432/openbackstage?sslmode=disable";
    assert.deepEqual(resolvePgConnection(local, { DATABASE_SSL_CA: PEM }), {
      connectionString: local,
    });
  });
});

describe("normalizeCaCertificate", () => {
  it("accepts PEM with literal \\n sequences", () => {
    assert.equal(
      normalizeCaCertificate(PEM.replace(/\n/g, "\\n")),
      `${PEM}\n`
    );
  });

  it("accepts base64 of a PEM", () => {
    assert.equal(
      normalizeCaCertificate(Buffer.from(PEM).toString("base64")),
      `${PEM}\n`
    );
  });

  it("rejects values that are not certificates", () => {
    assert.throws(() => normalizeCaCertificate("not-a-cert"), /PEM certificate/);
    assert.throws(() => normalizeCaCertificate(""), /empty/);
  });
});
