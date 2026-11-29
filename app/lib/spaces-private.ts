import { S3Client, GetObjectCommand } from "@aws-sdk/client-s3";

const CACHE_TTL_MS = 60_000;

interface CacheEntry {
  value: string | null;
  expiresAt: number;
}

const objectTextCache = new Map<string, CacheEntry>();
let cachedClient: S3Client | null = null;

function isSpacesConfigured(): boolean {
  return Boolean(
    process.env.DO_SPACES_BUCKET &&
      process.env.DO_SPACES_KEY &&
      process.env.DO_SPACES_SECRET
  );
}

function getSpacesClient(): S3Client {
  if (!cachedClient) {
    const rawEndpoint = process.env.DO_SPACES_ENDPOINT || "nyc3.digitaloceanspaces.com";
    const cleanEndpoint = rawEndpoint.replace(/^https?:\/\//, "");
    cachedClient = new S3Client({
      region: process.env.DO_SPACES_REGION || "us-east-1",
      endpoint: `https://${cleanEndpoint}`,
      credentials: {
        accessKeyId: process.env.DO_SPACES_KEY || "",
        secretAccessKey: process.env.DO_SPACES_SECRET || "",
      },
    });
  }
  return cachedClient;
}

export function clearPrivateSpacesCache(): void {
  objectTextCache.clear();
}

/**
 * Reads a UTF-8 text object from the private DigitalOcean Spaces bucket using
 * server-side authenticated S3 `GetObjectCommand`, with a short 60s in-memory TTL cache.
 * Returns `null` if Spaces is unconfigured, the object does not exist, or an error occurs.
 */
export async function readPrivateSpacesText(objectKey: string): Promise<string | null> {
  if (!isSpacesConfigured()) return null;

  const cleanKey = objectKey.replace(/^\/+/, "");
  const now = Date.now();
  const cached = objectTextCache.get(cleanKey);
  if (cached && cached.expiresAt > now) {
    return cached.value;
  }

  try {
    const client = getSpacesClient();
    const response = await client.send(
      new GetObjectCommand({
        Bucket: process.env.DO_SPACES_BUCKET,
        Key: cleanKey,
      })
    );

    const bodyText = response.Body ? await response.Body.transformToString("utf-8") : null;
    objectTextCache.set(cleanKey, {
      value: bodyText,
      expiresAt: now + CACHE_TTL_MS,
    });
    return bodyText;
  } catch (err: unknown) {
    const code = (err as { name?: string; Code?: string; $metadata?: { httpStatusCode?: number } })?.name;
    const statusCode = (err as { $metadata?: { httpStatusCode?: number } })?.$metadata?.httpStatusCode;
    if (code !== "NoSuchKey" && statusCode !== 404) {
      console.warn(`[SpacesPrivate] Failed to read "${cleanKey}":`, code || statusCode || err);
    }
    objectTextCache.set(cleanKey, {
      value: null,
      expiresAt: now + CACHE_TTL_MS,
    });
    return null;
  }
}
