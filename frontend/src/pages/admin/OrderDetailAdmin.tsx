import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, ApiError } from "../../api/client";
import type { OrderStatus } from "../../api/types";
import StatusPill from "../../components/StatusPill";
import { ErrorBox, Skeleton, Spinner } from "../../components/ui";
import { formatBaht, formatThaiDateTime, STATUS_LABELS } from "../../lib/format";

export default function OrderDetailAdmin({
  id,
  onBack,
  onChanged,
}: {
  id: string;
  onBack: () => void;
  onChanged: () => void;
}) {
  const qc = useQueryClient();
  const detail = useQuery({ queryKey: ["admin-order", id], queryFn: () => api.adminGetOrder(id) });
  const [adminNote, setAdminNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const [confirmCode, setConfirmCode] = useState("");

  useEffect(() => {
    if (detail.data) setAdminNote(detail.data.admin_note ?? "");
  }, [detail.data]);

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["admin-order", id] });
    onChanged();
  };

  const statusMut = useMutation({
    mutationFn: (next: OrderStatus) => api.adminUpdateOrder(id, { status: next }),
    onSuccess: (res) => {
      setWarning(res.warning);
      refresh();
    },
    onError: (e) => setError(e instanceof ApiError ? e.message : "เปลี่ยนสถานะไม่สำเร็จ"),
  });

  const noteMut = useMutation({
    mutationFn: () => api.adminUpdateOrder(id, { admin_note: adminNote }),
    onSuccess: refresh,
  });

  const markPaidMut = useMutation({ mutationFn: () => api.adminMarkPaid(id), onSuccess: refresh });
  const purgeMut = useMutation({ mutationFn: () => api.adminPurgeSecrets(id), onSuccess: refresh });
  const deleteMut = useMutation({
    mutationFn: () => api.adminDeleteOrder(id),
    onSuccess: () => { onChanged(); onBack(); },
  });

  if (detail.isLoading) return <Skeleton className="h-96" />;
  if (detail.isError || !detail.data) return <ErrorBox>โหลดรายละเอียดไม่สำเร็จ</ErrorBox>;

  const o = detail.data;
  const nextStatuses: OrderStatus[] = {
    awaiting_payment: ["queued", "cancelled"],
    queued: ["done", "awaiting_payment", "cancelled"],
    done: ["queued"],
    cancelled: [],
  }[o.status] as OrderStatus[];

  const secretKeys = Object.keys(o.secrets);
  const hasSecrets = secretKeys.length > 0;

  return (
    <div className="flex flex-col gap-5">
      <button className="text-sm text-ink-soft" onClick={onBack}>← กลับไปรายการ</button>

      <div className="flex flex-wrap items-center gap-3">
        <span className="mono text-2xl font-medium">{o.code}</span>
        <StatusPill status={o.status} />
        <span className="mono text-lg">{formatBaht(o.amount_satang)}</span>
      </div>

      {error && <ErrorBox>{error}</ErrorBox>}
      {warning && (
        <div className="rounded-control border px-4 py-2 text-sm" style={{ borderColor: "var(--wait-pay)", background: "#fff7ed", color: "var(--wait-pay)" }}>
          {warning}
        </div>
      )}

      {/* status actions */}
      <div className="card p-5">
        <h3 className="mb-3 font-display font-semibold">เปลี่ยนสถานะ</h3>
        <div className="flex flex-wrap gap-2">
          {nextStatuses.map((ns) => (
            <button key={ns} className="btn btn-ghost" style={{ minHeight: 40 }} onClick={() => statusMut.mutate(ns)} disabled={statusMut.isPending}>
              → {STATUS_LABELS[ns]}
            </button>
          ))}
          {o.status === "awaiting_payment" && (
            <button className="btn btn-primary" style={{ minHeight: 40 }} onClick={() => markPaidMut.mutate()} disabled={markPaidMut.isPending}>
              ยืนยันเงินเข้าเอง
            </button>
          )}
          {nextStatuses.length === 0 && <span className="text-sm text-ink-soft">รายการนี้ยกเลิกแล้ว</span>}
        </div>
      </div>

      {/* customer info */}
      <div className="card p-5">
        <h3 className="mb-3 font-display font-semibold">ข้อมูลลูกค้า</h3>
        <dl className="grid gap-2 text-sm sm:grid-cols-2">
          <Info label="ชื่อ" value={o.customer_name} />
          <Info label="ช่องทางติดต่อ" value={o.contact || "-"} />
          <Info label="งาน" value={o.job_title} />
          <Info label="สั่งเมื่อ" value={formatThaiDateTime(o.created_at)} />
          {o.customer_note && <Info label="หมายเหตุจากลูกค้า" value={o.customer_note} />}
        </dl>
      </div>

      {/* answers */}
      <div className="card p-5">
        <h3 className="mb-3 font-display font-semibold">คำตอบที่กรอก</h3>
        {Object.keys(o.answers).length === 0 && !hasSecrets && (
          <p className="text-sm text-ink-soft">ไม่มีช่องกรอกเพิ่มเติม</p>
        )}
        <dl className="grid gap-3 text-sm">
          {Object.entries(o.answers).map(([k, v]) => (
            <Info key={k} label={k} value={String(v) || "-"} mono />
          ))}
          {secretKeys.map((k) => (
            <SecretRow key={k} label={k} value={o.secrets[k]} purgedAt={o.secrets_purged_at} />
          ))}
          {o.secrets_purged_at && !hasSecrets && (
            <p className="text-xs text-ink-soft">
              ข้อมูลลับถูกลบอัตโนมัติเมื่อ {formatThaiDateTime(o.secrets_purged_at)}
            </p>
          )}
        </dl>
      </div>

      {/* payment history */}
      <div className="card p-5">
        <h3 className="mb-3 font-display font-semibold">ประวัติการตรวจสลิป</h3>
        {o.payments.length === 0 ? (
          <p className="text-sm text-ink-soft">ยังไม่มีการอัปสลิป</p>
        ) : (
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="text-ink-soft">
                <th className="py-1 font-medium">ครั้ง</th>
                <th className="py-1 font-medium">ผล</th>
                <th className="py-1 font-medium">โค้ด</th>
                <th className="py-1 font-medium">เหตุผล</th>
                <th className="py-1 font-medium">เวลา</th>
              </tr>
            </thead>
            <tbody>
              {o.payments.map((p, i) => (
                <tr key={i} className="border-t" style={{ borderColor: "var(--line)" }}>
                  <td className="mono py-1">{p.attempt_no}</td>
                  <td className="py-1">{p.result}</td>
                  <td className="mono py-1">{p.slipok_code ?? "-"}</td>
                  <td className="py-1 text-ink-soft">{p.reject_reason ?? "-"}</td>
                  <td className="mono py-1 text-ink-soft">{formatThaiDateTime(p.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* admin note */}
      <div className="card p-5">
        <h3 className="mb-2 font-display font-semibold">โน้ตถึงลูกค้า (แสดงเมื่องานเสร็จ)</h3>
        <textarea className="input" rows={3} value={adminNote} onChange={(e) => setAdminNote(e.target.value)} />
        <button className="btn btn-ghost mt-2" style={{ minHeight: 40 }} onClick={() => noteMut.mutate()} disabled={noteMut.isPending}>
          {noteMut.isPending ? <Spinner label="บันทึก..." /> : "บันทึกโน้ต"}
        </button>
      </div>

      {/* danger zone */}
      <div className="card p-5" style={{ borderColor: "var(--danger)" }}>
        <h3 className="mb-3 font-display font-semibold" style={{ color: "var(--danger)" }}>การจัดการข้อมูล</h3>
        <div className="flex flex-col gap-4">
          {hasSecrets && (
            <button className="btn btn-ghost self-start" style={{ minHeight: 40, color: "var(--danger)" }} onClick={() => purgeMut.mutate()} disabled={purgeMut.isPending}>
              ลบข้อมูลลับตอนนี้
            </button>
          )}
          <div>
            <p className="mb-2 text-sm text-ink-soft">พิมพ์รหัสงาน <span className="mono">{o.code}</span> เพื่อลบออร์เดอร์นี้ถาวร</p>
            <div className="flex gap-2">
              <input className="input mono max-w-[160px]" value={confirmCode} onChange={(e) => setConfirmCode(e.target.value.toUpperCase())} />
              <button
                className="btn"
                style={{ background: "var(--danger)", color: "#fff", minHeight: 44 }}
                disabled={confirmCode !== o.code || deleteMut.isPending}
                onClick={() => deleteMut.mutate()}
              >
                ลบออร์เดอร์
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function Info({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div>
      <dt className="text-xs text-ink-soft">{label}</dt>
      <dd className={mono ? "mono" : ""}>{value}</dd>
    </div>
  );
}

/** Secret value: hidden as •••• until revealed; auto-hides after 30s; logs access server-side. */
function SecretRow({
  label,
  value,
  purgedAt,
}: {
  label: string;
  value: string;
  purgedAt: string | null;
}) {
  const [shown, setShown] = useState(false);
  const [copied, setCopied] = useState(false);
  const timer = useRef<number | null>(null);

  useEffect(() => {
    if (shown) {
      timer.current = window.setTimeout(() => setShown(false), 30_000);
      return () => {
        if (timer.current) window.clearTimeout(timer.current);
      };
    }
  }, [shown]);

  const copy = async () => {
    await navigator.clipboard.writeText(value);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  if (purgedAt && !value) {
    return (
      <div>
        <dt className="text-xs text-ink-soft">{label}</dt>
        <dd className="text-ink-soft">ข้อมูลถูกลบอัตโนมัติเมื่อ {formatThaiDateTime(purgedAt)}</dd>
      </div>
    );
  }

  return (
    <div>
      <dt className="text-xs text-ink-soft">
        {label} <span style={{ color: "var(--brand)" }}>· ข้อมูลลับ</span>
      </dt>
      <dd className="flex flex-wrap items-center gap-2">
        <span className="mono">{shown ? value : "••••••••"}</span>
        <button className="btn-ghost rounded-control px-2 text-xs" style={{ minHeight: 30 }} onClick={() => setShown((s) => !s)}>
          {shown ? "ซ่อน" : "แสดง"}
        </button>
        {shown && (
          <button className="btn-ghost rounded-control px-2 text-xs" style={{ minHeight: 30 }} onClick={copy}>
            {copied ? "คัดลอกแล้ว" : "คัดลอก"}
          </button>
        )}
      </dd>
      <p className="text-xs text-ink-soft">การเปิดดูถูกบันทึกไว้</p>
    </div>
  );
}
