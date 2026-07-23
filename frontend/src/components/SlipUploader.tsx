import React, { useEffect, useRef, useState } from "react";
import { api, ApiError } from "../api/client";
import type { OrderTicket, SlipResult } from "../api/types";
import { formatCountdown } from "../lib/format";
import { ErrorBox, Spinner } from "./ui";

const MAX_ATTEMPTS = 5;

/**
 * Uploads a slip and reports the result. Handles the 1010/1009 retry-after
 * countdown by disabling the button until the timer runs out (SPEC 7.3),
 * which prevents wasting SlipOK quota on premature re-checks.
 */
export default function SlipUploader({
  ticket,
  onVerified,
  onUpdated,
}: {
  ticket: OrderTicket;
  onVerified: (t: OrderTicket) => void;
  onUpdated: (t: OrderTicket) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(0);

  const attemptsLeft = Math.max(0, MAX_ATTEMPTS - ticket.payment_attempts);

  // Countdown from slip_retry_after.
  useEffect(() => {
    if (!ticket.slip_retry_after) {
      setSecondsLeft(0);
      return;
    }
    const target = new Date(ticket.slip_retry_after).getTime();
    const tick = () => setSecondsLeft(Math.max(0, Math.round((target - Date.now()) / 1000)));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [ticket.slip_retry_after]);

  const blocked = secondsLeft > 0;

  const onPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setInfo(null);
    setBusy(true);
    try {
      const res: SlipResult = await api.uploadSlip(ticket.code, file);
      onUpdated(res.order);
      if (res.verified) {
        onVerified(res.order);
      } else {
        setInfo(res.message);
      }
    } catch (err) {
      if (err instanceof ApiError) {
        // Ticket state (retry_after / attempts) may have advanced.
        try {
          const fresh = await api.getOrder(ticket.code);
          onUpdated(fresh);
        } catch {
          /* ignore */
        }
        setError(err.message);
      } else {
        setError("อัปโหลดไม่สำเร็จ กรุณาลองใหม่");
      }
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <input
        ref={inputRef}
        type="file"
        accept=".jpg,.jpeg,.png,.jfif,.webp,image/*"
        className="hidden"
        onChange={onPick}
      />

      {busy ? (
        <button className="btn btn-primary" disabled>
          <Spinner label="กำลังตรวจสอบกับธนาคาร..." />
        </button>
      ) : blocked ? (
        <button className="btn btn-primary" disabled>
          ตรวจได้อีกครั้งใน {formatCountdown(secondsLeft)}
        </button>
      ) : attemptsLeft <= 0 ? (
        <button className="btn btn-primary" disabled>
          ส่งให้ผู้ดูแลตรวจแล้ว
        </button>
      ) : (
        <button className="btn btn-primary" onClick={() => inputRef.current?.click()}>
          อัปโหลดสลิป
        </button>
      )}

      {blocked && (
        <p className="text-xs text-ink-soft">
          ธนาคารกรุงเทพและไทยพาณิชย์ส่งข้อมูลช้ากว่าปกติ ไม่ใช่ความผิดของคุณ —
          กรุณารอจนครบเวลาแล้วกดตรวจอีกครั้ง
        </p>
      )}

      {!blocked && attemptsLeft > 0 && (
        <p className="text-xs text-ink-soft">ตรวจอัตโนมัติ เหลือ {attemptsLeft} ครั้ง</p>
      )}

      {info && (
        <div
          className="rounded-control border px-4 py-3 text-sm"
          style={{ borderColor: "var(--wait-pay)", background: "#fff7ed", color: "var(--wait-pay)" }}
        >
          {info}
        </div>
      )}
      {error && <ErrorBox>{error}</ErrorBox>}
    </div>
  );
}
