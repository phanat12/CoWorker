import type { OrderStatus } from "../api/types";

/** 2000 satang -> "฿20.00" */
export function formatBaht(satang: number): string {
  return `฿${(satang / 100).toLocaleString("th-TH", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

/** 2000 satang -> "20.00" (no symbol, for inline layouts) */
export function formatBahtPlain(satang: number): string {
  return (satang / 100).toLocaleString("th-TH", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

/** ISO string -> "23 ก.ค. 2569" (Buddhist era, Bangkok time) */
export function formatThaiDate(iso: string | null): string {
  if (!iso) return "-";
  return new Date(iso).toLocaleDateString("th-TH", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Bangkok",
  });
}

/** ISO string -> "23 ก.ค. 2569 14:05" */
export function formatThaiDateTime(iso: string | null): string {
  if (!iso) return "-";
  return new Date(iso).toLocaleString("th-TH", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Bangkok",
  });
}

export const STATUS_LABELS: Record<OrderStatus, string> = {
  awaiting_payment: "รอจ่าย",
  queued: "รอทำ",
  done: "เสร็จ",
  cancelled: "ยกเลิก",
};

export const STATUS_COLORS: Record<OrderStatus, string> = {
  awaiting_payment: "var(--wait-pay)",
  queued: "var(--wait-work)",
  done: "var(--done)",
  cancelled: "var(--cancelled)",
};

/** seconds -> "07:32" */
export function formatCountdown(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const m = Math.floor(s / 60);
  const sec = s % 60;
  return `${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
}
