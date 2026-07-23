import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useParams } from "react-router-dom";
import { api } from "../api/client";
import type { OrderTicket as Ticket } from "../api/types";
import OrderTicket, { TicketQR } from "../components/OrderTicket";
import SlipUploader from "../components/SlipUploader";
import { ErrorBox, PublicHeader, Skeleton } from "../components/ui";

export default function OrderDetail() {
  const { code } = useParams<{ code: string }>();
  const query = useQuery({
    queryKey: ["order", code],
    queryFn: () => api.getOrder(code!),
    enabled: !!code,
  });

  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [justVerified, setJustVerified] = useState(false);

  useEffect(() => {
    if (query.data) setTicket(query.data);
  }, [query.data]);

  return (
    <div className="min-h-screen">
      <PublicHeader siteName="รับทำงาน" />
      <main className="mx-auto max-w-form px-4 py-8">
        {query.isLoading ? (
          <Skeleton className="h-96" />
        ) : query.isError || !ticket ? (
          <ErrorBox>ไม่พบรหัสงานนี้ กรุณาตรวจสอบรหัสอีกครั้ง</ErrorBox>
        ) : (
          <>
            <div
              className="mb-4 rounded-control border px-4 py-2 text-xs text-ink-soft"
              style={{ borderColor: "var(--line)", background: "var(--surface)" }}
            >
              บันทึกหน้าจอหรือจดรหัส <span className="mono font-medium">{ticket.code}</span> ไว้
              เพราะไม่มีระบบเข้าสู่ระบบสำหรับลูกค้า ใช้รหัสนี้เช็คสถานะภายหลัง
            </div>

            <OrderTicket ticket={ticket}>
              <TicketBody
                ticket={ticket}
                justVerified={justVerified}
                onVerified={(t) => {
                  setTicket(t);
                  setJustVerified(true);
                }}
                onUpdated={setTicket}
              />
            </OrderTicket>
          </>
        )}
      </main>
    </div>
  );
}

function TicketBody({
  ticket,
  justVerified,
  onVerified,
  onUpdated,
}: {
  ticket: Ticket;
  justVerified: boolean;
  onVerified: (t: Ticket) => void;
  onUpdated: (t: Ticket) => void;
}) {
  if (ticket.status === "awaiting_payment") {
    return (
      <div className="flex flex-col gap-6">
        <TicketQR ticket={ticket} />
        <SlipUploader ticket={ticket} onVerified={onVerified} onUpdated={onUpdated} />
        {ticket.needs_review && (
          <p className="text-sm text-ink-soft">
            สลิปของคุณถูกส่งให้ผู้ดูแลตรวจสอบ จะอัปเดตสถานะให้ภายหลัง
          </p>
        )}
      </div>
    );
  }

  if (ticket.status === "queued") {
    return (
      <div className="flex flex-col items-center gap-2 text-center">
        <div
          className="rounded-pill px-4 py-2 text-sm font-semibold"
          style={{ background: "#15803d14", color: "var(--done)" }}
        >
          {justVerified ? "ยืนยันการชำระเงินแล้ว" : "ชำระเงินแล้ว รอผู้ดูแลทำงาน"}
        </div>
        <p className="text-sm text-ink-soft">กรอกข้อมูลครบแล้ว กำลังดำเนินการให้คุณ</p>
      </div>
    );
  }

  if (ticket.status === "done") {
    return (
      <div className="flex flex-col gap-2 text-center">
        <div className="font-display text-lg font-semibold" style={{ color: "var(--done)" }}>
          งานเสร็จแล้ว
        </div>
        {ticket.admin_note && (
          <div className="rounded-control border p-3 text-left text-sm" style={{ borderColor: "var(--line)" }}>
            {ticket.admin_note}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="text-center text-ink-soft">รายการนี้ถูกยกเลิกแล้ว</div>
  );
}
