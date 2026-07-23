import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../api/client";
import type { AdminOrderRow, JobAdmin, OrderStatus } from "../../api/types";
import StatusPill from "../../components/StatusPill";
import { ErrorBox, Skeleton } from "../../components/ui";
import { formatBaht, formatThaiDate, STATUS_LABELS } from "../../lib/format";
import OrderDetailAdmin from "./OrderDetailAdmin";

const STATUS_FILTERS: { value: string; label: string }[] = [
  { value: "", label: "ทั้งหมด" },
  { value: "awaiting_payment", label: "รอจ่าย" },
  { value: "queued", label: "รอทำ" },
  { value: "done", label: "เสร็จ" },
  { value: "cancelled", label: "ยกเลิก" },
];

export default function OrdersAdmin() {
  const qc = useQueryClient();
  const [status, setStatus] = useState("");
  const [jobId, setJobId] = useState("");
  const [q, setQ] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [openId, setOpenId] = useState<string | null>(null);

  const jobs = useQuery({ queryKey: ["admin-jobs"], queryFn: api.adminListJobs });

  const params: Record<string, string> = { page: "1", per_page: "200" };
  if (status) params.status = status;
  if (jobId) params.job_id = jobId;
  if (q.trim()) params.q = q.trim();

  const orders = useQuery({
    queryKey: ["admin-orders", params],
    queryFn: () => api.adminListOrders(params),
  });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["admin-orders"] });
    qc.invalidateQueries({ queryKey: ["admin-stats"] });
  };

  const statusMut = useMutation({
    mutationFn: ({ id, next }: { id: string; next: OrderStatus }) =>
      api.adminUpdateOrder(id, { status: next }),
    // optimistic update
    onMutate: async ({ id, next }) => {
      await qc.cancelQueries({ queryKey: ["admin-orders", params] });
      const prev = qc.getQueryData(["admin-orders", params]);
      qc.setQueryData(["admin-orders", params], (old: any) =>
        old ? { ...old, rows: old.rows.map((r: AdminOrderRow) => (r.id === id ? { ...r, status: next } : r)) } : old,
      );
      return { prev };
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(["admin-orders", params], ctx.prev);
    },
    onSettled: invalidate,
  });

  const markPaidMut = useMutation({
    mutationFn: (id: string) => api.adminMarkPaid(id),
    onSuccess: invalidate,
  });

  const bulkDone = useMutation({
    mutationFn: async (ids: string[]) => {
      for (const id of ids) await api.adminUpdateOrder(id, { status: "done" });
    },
    onSuccess: () => {
      setSelected(new Set());
      invalidate();
    },
  });

  if (openId) {
    return (
      <OrderDetailAdmin
        id={openId}
        onBack={() => setOpenId(null)}
        onChanged={invalidate}
      />
    );
  }

  const rows = orders.data?.rows ?? [];

  const toggleSelect = (id: string) => {
    const next = new Set(selected);
    next.has(id) ? next.delete(id) : next.add(id);
    setSelected(next);
  };

  const nextStatuses = (s: OrderStatus): OrderStatus[] => {
    const map: Record<OrderStatus, OrderStatus[]> = {
      awaiting_payment: ["queued", "cancelled"],
      queued: ["done", "awaiting_payment", "cancelled"],
      done: ["queued"],
      cancelled: [],
    };
    return map[s];
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="font-display text-xl font-bold">ออร์เดอร์</h2>
        <a href="/api/admin/export.csv" className="btn btn-ghost">ดาวน์โหลด CSV</a>
      </div>

      {/* filters */}
      <div className="flex flex-wrap items-center gap-2">
        {STATUS_FILTERS.map((f) => (
          <button
            key={f.value}
            onClick={() => setStatus(f.value)}
            className="pill"
            style={{
              background: status === f.value ? "var(--brand)" : "transparent",
              color: status === f.value ? "#fff" : "var(--ink-soft)",
              border: "1px solid var(--line)",
            }}
          >
            {f.label}
          </button>
        ))}
        <select className="input max-w-[200px]" value={jobId} onChange={(e) => setJobId(e.target.value)}>
          <option value="">ทุกงาน</option>
          {(jobs.data?.jobs ?? []).map((j: JobAdmin) => (
            <option key={j.id} value={j.id}>{j.title}</option>
          ))}
        </select>
        <input
          className="input max-w-[220px]"
          placeholder="ค้นชื่อ / รหัส"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </div>

      {selected.size > 0 && (
        <div className="flex items-center gap-3 rounded-control border px-4 py-2" style={{ borderColor: "var(--line)" }}>
          <span className="text-sm">เลือก {selected.size} รายการ</span>
          <button className="btn btn-primary" style={{ minHeight: 36 }} onClick={() => bulkDone.mutate([...selected])} disabled={bulkDone.isPending}>
            ทำเสร็จแล้ว
          </button>
        </div>
      )}

      {orders.isLoading ? (
        <Skeleton className="h-64" />
      ) : orders.isError ? (
        <ErrorBox>โหลดออร์เดอร์ไม่สำเร็จ</ErrorBox>
      ) : (
        <div className="card overflow-x-auto p-0">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead>
              <tr className="border-b text-ink-soft" style={{ borderColor: "var(--line)" }}>
                <th className="px-3 py-2"></th>
                <th className="px-3 py-2 font-medium">รหัส</th>
                <th className="px-3 py-2 font-medium">ชื่อ</th>
                <th className="px-3 py-2 font-medium">งาน</th>
                <th className="px-3 py-2 font-medium">ยอด</th>
                <th className="px-3 py-2 font-medium">สถานะ</th>
                <th className="px-3 py-2 font-medium">วันที่</th>
                <th className="px-3 py-2 font-medium">จัดการ</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((o) => (
                <tr
                  key={o.id}
                  className="border-b"
                  style={{
                    borderColor: "var(--line)",
                    background: o.needs_review ? "#fff7ed" : undefined,
                  }}
                >
                  <td className="px-3 py-2">
                    <input type="checkbox" checked={selected.has(o.id)} onChange={() => toggleSelect(o.id)} style={{ width: 18, height: 18 }} />
                  </td>
                  <td className="mono px-3 py-2">
                    <button className="text-brand" onClick={() => setOpenId(o.id)}>{o.code}</button>
                  </td>
                  <td className="px-3 py-2">{o.customer_name}</td>
                  <td className="px-3 py-2">{o.job_title}</td>
                  <td className="mono px-3 py-2">{formatBaht(o.amount_satang)}</td>
                  <td className="px-3 py-2"><StatusPill status={o.status} /></td>
                  <td className="mono px-3 py-2 text-ink-soft">{formatThaiDate(o.created_at)}</td>
                  <td className="px-3 py-2">
                    <div className="flex flex-wrap items-center gap-1">
                      {o.needs_review && o.status === "awaiting_payment" && (
                        <button
                          className="pill"
                          style={{ background: "var(--brand)", color: "#fff" }}
                          onClick={() => markPaidMut.mutate(o.id)}
                        >
                          ยืนยันเงินเข้า
                        </button>
                      )}
                      {nextStatuses(o.status).map((ns) => (
                        <button
                          key={ns}
                          className="pill"
                          style={{ border: "1px solid var(--line)", color: "var(--ink-soft)" }}
                          onClick={() => statusMut.mutate({ id: o.id, next: ns })}
                        >
                          → {STATUS_LABELS[ns]}
                        </button>
                      ))}
                    </div>
                  </td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr><td colSpan={8} className="px-3 py-8 text-center text-ink-soft">ไม่พบออร์เดอร์ตามเงื่อนไข</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
