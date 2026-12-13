import type { PropInventoryItemDto } from "@/app/lib/prop-inventory-helpers";
import type { RentalCustomerDto } from "@/app/lib/rental-crm-helpers";
import type {
  RentalItemRateDto,
  RentalOrderDto,
  RentalOrderStatus,
  RentalRateBasis,
} from "@/app/lib/rental-order-helpers";

export interface RentalOrdersClientProps {
  tenant: string;
  orgName: string;
  initialOrders: RentalOrderDto[];
  customers: RentalCustomerDto[];
  propsInventory: PropInventoryItemDto[];
  initialRates: RentalItemRateDto[];
}

export interface DraftLine {
  propId: number;
  quantity: number;
  rateBasis?: RentalRateBasis;
  unitRateOverrideDollars: string;
}

export const STATUS_BADGE_CLASS: Record<RentalOrderStatus, string> = {
  draft: "bg-zinc-800 text-zinc-300 border-zinc-700",
  reserved: "bg-sky-500/15 text-sky-300 border-sky-500/30",
  checked_out: "bg-amber-500/15 text-amber-300 border-amber-500/30",
  returned: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
  closed: "bg-emerald-900/30 text-emerald-400 border-emerald-700/40",
  cancelled: "bg-rose-500/15 text-rose-300 border-rose-500/30",
};

export function todayIsoUtc(): string {
  return new Date().toISOString().slice(0, 10);
}

export function downloadCsvFile(csv: string, fileName: string) {
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
}
