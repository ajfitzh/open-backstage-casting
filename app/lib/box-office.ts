// app/lib/box-office.ts
// Pure privacy-safe helpers for Batch 7 Box Office & Ticket Wallet APIs (TASK-102, TASK-106).

export interface BoxOfficeShow {
  id: number;
  title: string;
}

export interface SeatAvailabilityItem {
  id: number;
  label: string;
  section: string | null;
  status: "available" | "held" | "sold";
}

export interface WalletTicketItem {
  id: number;
  orderId: number | null;
  seatLabel: string | null;
  status: string;
  qrCode: string | null;
}

export function parsePerformanceId(raw: string): number | null {
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const parsed = Number.parseInt(trimmed, 10);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

export function projectShow(row: { id: number; title: string }): BoxOfficeShow {
  return { id: row.id, title: row.title };
}

export function projectWalletTicket(row: {
  id: number;
  orderId: number | null;
  seatLabel: string | null;
  status: string | null;
  qrToken: string | null;
}): WalletTicketItem {
  const normalizedStatus = (row.status ?? "valid").trim().toLowerCase();
  const isActive = normalizedStatus !== "revoked" && normalizedStatus !== "refunded";
  return {
    id: row.id,
    orderId: row.orderId,
    seatLabel: row.seatLabel,
    status: normalizedStatus,
    qrCode: isActive ? row.qrToken : null,
  };
}
