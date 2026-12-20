// app/lib/gallery-projection.ts
// Minimal approved gallery projection for GET /api/v1/gallery (TASK-086).

export interface GalleryItemInput {
  id: number;
  productionId: number;
  caption: string | null;
  thumbnailUrl: string;
  approved: boolean;
  uploaderEmail?: string | null;
}

export interface GalleryItemProjection {
  id: number;
  productionId: number;
  caption: string | null;
  thumbnailUrl: string;
}

export function projectApprovedGallery(
  rows: GalleryItemInput[],
  productionId: number
): GalleryItemProjection[] {
  return rows
    .filter((row) => row.approved && row.productionId === productionId)
    .map((row) => ({
      id: row.id,
      productionId: row.productionId,
      caption: row.caption,
      thumbnailUrl: row.thumbnailUrl,
    }));
}
