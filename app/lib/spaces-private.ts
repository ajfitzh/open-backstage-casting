import {
  S3Client,
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
} from "@aws-sdk/client-s3";

const CACHE_TTL_MS = 60_000;

interface CacheEntry {
  value: string | null;
  expiresAt: number;
}

const objectTextCache = new Map<string, CacheEntry>();
const listCache = new Map<string, { value: PrivateSpacesObjectSummary[]; expiresAt: number }>();
let cachedClient: S3Client | null = null;

export interface PrivateSpacesObjectSummary {
  key: string;
  size: number;
  lastModified: string | null;
}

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
  listCache.clear();
}

/**
 * Lists object metadata under a prefix in the private DigitalOcean Spaces bucket
 * using server-side authenticated S3 `ListObjectsV2Command` (60s in-memory TTL cache).
 * Returns `[]` if Spaces is unconfigured or listing fails.
 */
export async function listPrivateSpacesObjects(
  prefix: string,
  options?: { maxPages?: number }
): Promise<PrivateSpacesObjectSummary[]> {
  if (!isSpacesConfigured()) return [];

  const cleanPrefix = prefix.replace(/^\/+/, "");
  const now = Date.now();
  const cached = listCache.get(cleanPrefix);
  if (cached && cached.expiresAt > now) {
    return cached.value;
  }

  const maxPages = Math.max(1, Math.min(options?.maxPages ?? 5, 20));
  const results: PrivateSpacesObjectSummary[] = [];
  let continuationToken: string | undefined;

  try {
    const client = getSpacesClient();
    for (let page = 0; page < maxPages; page++) {
      const response = await client.send(
        new ListObjectsV2Command({
          Bucket: process.env.DO_SPACES_BUCKET,
          Prefix: cleanPrefix,
          MaxKeys: 1000,
          ...(continuationToken ? { ContinuationToken: continuationToken } : {}),
        })
      );
      for (const obj of response.Contents || []) {
        if (!obj.Key) continue;
        results.push({
          key: obj.Key,
          size: typeof obj.Size === "number" ? obj.Size : 0,
          lastModified: obj.LastModified ? obj.LastModified.toISOString() : null,
        });
      }
      if (!response.IsTruncated || !response.NextContinuationToken) break;
      continuationToken = response.NextContinuationToken;
    }
    listCache.set(cleanPrefix, {
      value: results,
      expiresAt: now + CACHE_TTL_MS,
    });
    return results;
  } catch (err: unknown) {
    const code = (err as { name?: string })?.name;
    console.warn(`[SpacesPrivate] Failed to list "${cleanPrefix}":`, code || err);
    return [];
  }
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

export function isPrivateSpacesConfigured(): boolean {
  return isSpacesConfigured();
}

/**
 * Uploads a private binary object to DigitalOcean Spaces (`ACL: "private"`).
 */
export async function writePrivateSpacesBinary(
  objectKey: string,
  bytes: Uint8Array,
  contentType: string
): Promise<boolean> {
  if (!isSpacesConfigured()) return false;
  const cleanKey = objectKey.replace(/^\/+/, "");
  if (!cleanKey) return false;

  const client = getSpacesClient();
  await client.send(
    new PutObjectCommand({
      Bucket: process.env.DO_SPACES_BUCKET,
      Key: cleanKey,
      Body: bytes,
      ContentType: contentType || "application/octet-stream",
      ACL: "private",
    })
  );
  return true;
}

export interface PrivateSpacesBinaryResult {
  bytes: Uint8Array;
  contentType: string;
}

/**
 * Reads a binary object (e.g., headshot or poster image) from the private DigitalOcean
 * Spaces bucket using server-side authenticated S3 `GetObjectCommand`.
 * Enforces an abort timeout and maximum byte cap; returns `null` on missing object or error.
 */
export async function readPrivateSpacesBinary(
  objectKey: string,
  options?: { timeoutMs?: number; maxBytes?: number }
): Promise<PrivateSpacesBinaryResult | null> {
  if (!isSpacesConfigured()) return null;

  const cleanKey = objectKey.replace(/^\/+/, "");
  if (!cleanKey) return null;

  const timeoutMs = options?.timeoutMs ?? 3500;
  const maxBytes = options?.maxBytes ?? 5 * 1024 * 1024;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const client = getSpacesClient();
    const response = await client.send(
      new GetObjectCommand({
        Bucket: process.env.DO_SPACES_BUCKET,
        Key: cleanKey,
      }),
      { abortSignal: controller.signal }
    );

    if (!response.Body) return null;
    if (
      typeof response.ContentLength === "number" &&
      response.ContentLength > maxBytes
    ) {
      return null;
    }

    const bytes = await response.Body.transformToByteArray();
    if (bytes.byteLength === 0 || bytes.byteLength > maxBytes) {
      return null;
    }

    return {
      bytes,
      contentType: (response.ContentType || "").toLowerCase(),
    };
  } catch (err: unknown) {
    const code = (err as { name?: string })?.name;
    const statusCode = (err as { $metadata?: { httpStatusCode?: number } })?.$metadata
      ?.httpStatusCode;
    if (code !== "NoSuchKey" && code !== "AbortError" && statusCode !== 404) {
      console.warn(
        `[SpacesPrivate] Failed to read binary "${cleanKey}":`,
        code || statusCode || err
      );
    }
    return null;
  } finally {
    clearTimeout(timer);
  }
}

