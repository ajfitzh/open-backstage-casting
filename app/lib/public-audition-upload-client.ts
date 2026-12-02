export interface PublicAuditionUploadContext {
  tenant: string;
  productionId: number;
  intentToken: string;
}

interface PublicAuditionPresignResponse {
  method?: string;
  uploadUrl?: string;
  fields?: Record<string, string>;
  publicUrl?: string;
  contentType?: string;
  error?: string;
}

/**
 * Browser helper for the scoped public-audition upload endpoint.
 *
 * The storage request uses multipart form POST so the signed storage policy can
 * enforce its content-type and content-length conditions.
 */
export async function uploadPublicAuditionFile(
  file: File | Blob,
  filename: string,
  contentType: string,
  context: PublicAuditionUploadContext
): Promise<string> {
  const presignResponse = await fetch(
    "/api/auditions/upload",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        intentToken: context.intentToken,
        tenant: context.tenant,
        productionId: context.productionId,
        filename,
        fileType: contentType,
        sizeBytes: file.size,
      }),
    }
  );

  const presign =
    (await presignResponse.json()) as
      PublicAuditionPresignResponse;

  if (
    !presignResponse.ok ||
    presign.method !== "POST" ||
    !presign.uploadUrl ||
    !presign.fields ||
    !presign.publicUrl
  ) {
    throw new Error(
      presign.error ||
        "Could not prepare audition upload."
    );
  }

  const form = new FormData();

  for (const [key, value] of Object.entries(
    presign.fields
  )) {
    form.append(key, value);
  }

  form.append("file", file, filename);

  const uploadResponse = await fetch(
    presign.uploadUrl,
    {
      method: "POST",
      body: form,
    }
  );

  if (!uploadResponse.ok) {
    throw new Error(
      `Audition upload failed (HTTP ${uploadResponse.status}).`
    );
  }

  return presign.publicUrl;
}
