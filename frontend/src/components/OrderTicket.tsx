import React, { useState } from "react";
import type { OrderTicket as Ticket } from "../api/types";
import { formatBaht } from "../lib/format";
import StatusPill from "./StatusPill";

/**
 * Signature element: a receipt-shaped card with a perforated divider between
 * the header and the QR section (SPEC 7.3 / 9).
 */
export default function OrderTicket({
  ticket,
  children,
}: {
  ticket: Ticket;
  children?: React.ReactNode;
}) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await navigator.clipboard.writeText(ticket.code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="card overflow-hidden">
      {/* header */}
      <div className="p-6">
        <div className="text-sm text-ink-soft">ใบสั่งงาน</div>
        <div className="mt-2 flex items-center gap-3">
          <span className="mono text-3xl font-medium tracking-wider">{ticket.code}</span>
          <button
            onClick={copy}
            className="btn-ghost rounded-control px-3 py-1 text-sm"
            style={{ minHeight: 0 }}
          >
            {copied ? "คัดลอกแล้ว" : "คัดลอก"}
          </button>
        </div>
        <div className="mt-2 text-ink-soft">
          {ticket.job_title} · {ticket.customer_name}
        </div>
        <div className="mt-3">
          <StatusPill status={ticket.status} />
        </div>
      </div>

      {/* perforation */}
      <div className="perforation" aria-hidden />

      {/* body (QR / uploader / status content) */}
      <div className="p-6">{children}</div>
    </div>
  );
}

export function TicketQR({ ticket }: { ticket: Ticket }) {
  if (!ticket.promptpay) return null;
  return (
    <div className="flex flex-col items-center text-center">
      <img
        src={ticket.promptpay.qr_png_base64}
        alt="QR พร้อมเพย์สำหรับชำระเงิน"
        className="h-56 w-56"
        width={224}
        height={224}
      />
      <div className="mono mt-3 text-2xl font-medium">{formatBaht(ticket.amount_satang)}</div>
      {ticket.promptpay.payee_name && (
        <div className="text-sm text-ink-soft">พร้อมเพย์ {ticket.promptpay.payee_name}</div>
      )}
    </div>
  );
}
