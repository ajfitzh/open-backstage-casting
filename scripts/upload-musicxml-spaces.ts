import dotenv from "dotenv";
dotenv.config({ path: ".env.local" });
dotenv.config();

import fs from "node:fs";
import path from "node:path";
import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";
import { sanitizeMusicAssetId } from "../app/lib/script-helpers.ts";

async function main() {
  const inputPath =
    process.argv[2] ||
    path.join(process.cwd(), "src", "data", "scripts", "music", "three-jolly-pigeons.musicxml");

  const resolvedPath = path.resolve(inputPath);
  if (!fs.existsSync(resolvedPath)) {
    throw new Error(`MusicXML file not found: ${resolvedPath}`);
  }

  const baseName = path
    .basename(resolvedPath)
    .replace(/\.template\.musicxml$/i, "")
    .replace(/\.musicxml$/i, "")
    .replace(/\.xml$/i, "");

  const assetId = sanitizeMusicAssetId(baseName);
  if (!assetId) {
    throw new Error(`Invalid MusicXML asset ID derived from "${baseName}"`);
  }

  const bucket = (process.env.DO_SPACES_BUCKET || "").trim();
  const rawEndpoint = (process.env.DO_SPACES_ENDPOINT || "nyc3.digitaloceanspaces.com").trim();
  const cleanEndpoint = rawEndpoint.replace(/^https?:\/\//, "").replace(/\/$/, "");
  const accessKeyId = (process.env.DO_SPACES_KEY || "").trim();
  const secretAccessKey = (process.env.DO_SPACES_SECRET || "").trim();

  if (!bucket || !accessKeyId || !secretAccessKey) {
    throw new Error(
      "Missing DO_SPACES_BUCKET / DO_SPACES_KEY / DO_SPACES_SECRET in environment or .env.local"
    );
  }

  const body = fs.readFileSync(resolvedPath, "utf8");
  const key = `scripts/music/${assetId}.musicxml`;

  const s3 = new S3Client({
    region: process.env.DO_SPACES_REGION || "us-east-1",
    endpoint: `https://${cleanEndpoint}`,
    credentials: { accessKeyId, secretAccessKey },
  });

  await s3.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: body,
      ContentType: "application/vnd.recordare.musicxml+xml; charset=utf-8",
      ACL: "private",
    })
  );

  console.log(`✅ Uploaded private MusicXML asset to s3://${bucket}/${key} (${body.length} bytes)`);
}

main().catch((err) => {
  console.error("❌ Failed to upload MusicXML asset:", err);
  process.exit(1);
});
