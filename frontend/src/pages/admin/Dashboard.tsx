import { useQuery } from "@tanstack/react-query";
import { api } from "../../api/client";
import StatusPill from "../../components/StatusPill";
import { ErrorBox, Skeleton } from "../../components/ui";
import { formatBaht, formatThaiDate } from "../../lib/format";

export default function Dashboard({ onGoToOrders }: { onGoToOrders: () => void }) {
  const stats = useQuery({ queryKey: ["admin-stats"], queryFn: api.adminStats, refetchInterval: 30_000 });

  if (stats.isLoading) return <Skeleton className="h-64" />;
  if (stats.isError || !stats.data) return <ErrorBox>โหลดข้อมูลไม่สำเร็จ</ErrorBox>;

  const s = stats.data;
  const c = s.counts;

  return (
    <div className="flex flex-col gap-6">
      {s.slipok_alert && (
        <div
          className="rounded-card border px-4 py-3 text-sm"
          style={{ borderColor: "var(--danger)", background: "#fdecec", color: "var(--danger)" }}
        >
          พบปัญหาการตรวจสลิป (รหัส {s.slipok_alert.code}) — กรุณาตรวจสอบ API key / แพ็กเกจ / โควตา
          ของ SlipOK แล้วแก้ไขในหน้า Settings ของ SlipOK
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="รอจ่าย" value={c.awaiting_payment ?? 0} color="var(--wait-pay)" />
        <StatCard label="รอทำ" value={c.queued ?? 0} color="var(--wait-work)" />
        <StatCard label="เสร็จ" value={c.done ?? 0} color="var(--done)" />
        <StatCard
          label="ต้องตรวจเอง"
          value={c.needs_review ?? 0}
          color="var(--danger)"
          highlight={(c.needs_review ?? 0) > 0}
          onClick={onGoToOrders}
        />
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <div className="card p-5">
          <div className="text-sm text-ink-soft">ยอดเงินที่ได้รับแล้ว</div>
          <div className="mono mt-1 text-2xl font-medium" style={{ color: "var(--done)" }}>
            {formatBaht(s.revenue_satang.received)}
          </div>
        </div>
        <div className="card p-5">
          <div className="text-sm text-ink-soft">ยอดที่ยังค้าง</div>
          <div className="mono mt-1 text-2xl font-medium" style={{ color: "var(--wait-pay)" }}>
            {formatBaht(s.revenue_satang.pending)}
          </div>
        </div>
        <QuotaCard quota={s.quota} />
      </div>

      {/* per-job */}
      <div className="card p-5">
        <h3 className="mb-3 font-display font-semibold">งานแต่ละรายการ</h3>
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="text-ink-soft">
              <th className="py-2 font-medium">งาน</th>
              <th className="py-2 font-medium">สั่งแล้ว</th>
              <th className="py-2 font-medium">เสร็จ</th>
              <th className="py-2 font-medium">เหลือที่</th>
            </tr>
          </thead>
          <tbody>
            {s.per_job.map((j) => (
              <tr key={j.job_id} className="border-t" style={{ borderColor: "var(--line)" }}>
                <td className="py-2">{j.title}</td>
                <td className="mono py-2">{j.orders}</td>
                <td className="mono py-2">{j.done}</td>
                <td className="mono py-2">{j.slots_left === null ? "ไม่จำกัด" : j.slots_left}</td>
              </tr>
            ))}
            {s.per_job.length === 0 && (
              <tr><td colSpan={4} className="py-4 text-center text-ink-soft">ยังไม่มีงาน</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {/* recent */}
      <div className="card p-5">
        <h3 className="mb-3 font-display font-semibold">10 ออร์เดอร์ล่าสุด</h3>
        <table className="w-full text-left text-sm">
          <tbody>
            {s.recent.map((o) => (
              <tr key={o.code} className="border-t" style={{ borderColor: "var(--line)" }}>
                <td className="mono py-2">{o.code}</td>
                <td className="py-2">{o.customer_name}</td>
                <td className="py-2">{o.job_title}</td>
                <td className="mono py-2">{formatBaht(o.amount_satang)}</td>
                <td className="py-2"><StatusPill status={o.status} /></td>
                <td className="mono py-2 text-ink-soft">{formatThaiDate(o.created_at)}</td>
              </tr>
            ))}
            {s.recent.length === 0 && (
              <tr><td className="py-4 text-center text-ink-soft">ยังไม่มีออร์เดอร์</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function StatCard({
  label,
  value,
  color,
  highlight,
  onClick,
}: {
  label: string;
  value: number;
  color: string;
  highlight?: boolean;
  onClick?: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className="card p-5 text-left"
      style={{
        borderColor: highlight ? color : "var(--line)",
        borderWidth: highlight ? 2 : 1,
        cursor: onClick ? "pointer" : "default",
      }}
    >
      <div className="text-sm text-ink-soft">{label}</div>
      <div className="mono mt-1 text-3xl font-medium" style={{ color }}>{value}</div>
    </button>
  );
}

function QuotaCard({ quota }: { quota: import("../../api/types").Stats["quota"] }) {
  if (!quota) {
    return (
      <div className="card p-5">
        <div className="text-sm text-ink-soft">โควตา SlipOK</div>
        <div className="mt-1 text-sm text-ink-soft">ไม่ได้เชื่อมต่อ (ตรวจสลิปแบบผู้ดูแลยืนยันเอง)</div>
      </div>
    );
  }
  const low = quota.quota < 20;
  const soon =
    quota.endDate &&
    (new Date(quota.endDate).getTime() - Date.now()) / 86400000 < 7;
  const warn = low || soon;
  return (
    <div className="card p-5" style={{ borderColor: warn ? "var(--danger)" : "var(--line)", borderWidth: warn ? 2 : 1 }}>
      <div className="text-sm text-ink-soft">โควตา SlipOK</div>
      <div className="mono mt-1 text-2xl font-medium" style={{ color: warn ? "var(--danger)" : "var(--ink)" }}>
        {quota.quota} สลิป
      </div>
      <div className="text-xs text-ink-soft">
        ใช้เกิน {quota.overQuota} · หมดอายุ {formatThaiDate(quota.endDate)}
      </div>
    </div>
  );
}
