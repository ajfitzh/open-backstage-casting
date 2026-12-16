export interface CastMeasurementItem {
  personId: number;
  name: string;
  role: string;
  height: number | null;
  chest: number | null;
  waist: number | null;
  hips: number | null;
  inseam: number | null;
  shoeSize: number | null;
  measuredAt?: string | null;
}

export interface GarmentWithQr {
  id: number;
  sku: string;
  qrCodeValue: string;
  qrDataUrl: string;
  photoUrl: string | null;
  category: string;
  binLocation: string;
  status?: string;
  assignedProductionId?: number | null;
  assignedProductionTitle?: string | null;
  assignedPersonId?: number | null;
  assignedPersonName?: string | null;
  checkedOutAt?: string | null;
  chest: number | null;
  waist: number | null;
  hips: number | null;
  inseam: number | null;
  shoeSize: number | null;
  notes: string;
}

export interface CostumePullSheetProps {
  tenant?: string;
  productionId?: number;
  castWithMeasurements: CastMeasurementItem[];
  showTitle: string;
  initialGarments?: GarmentWithQr[];
}

export const GARMENT_CATEGORIES = [
  "Costume",
  "Dress",
  "Jacket / Coat",
  "Pants / Trousers",
  "Shirt / Blouse",
  "Hat / Headpiece",
  "Footwear",
  "Prop",
  "Accessory",
];

export function parseOptionalNum(val: string): number | null {
  const trimmed = val.trim();
  if (!trimmed) return null;
  const num = Number(trimmed);
  return Number.isFinite(num) ? num : null;
}
