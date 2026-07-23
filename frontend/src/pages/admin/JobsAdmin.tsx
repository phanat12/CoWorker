import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, ApiError } from "../../api/client";
import type { FieldSpec, JobAdmin } from "../../api/types";
import FieldBuilder from "../../components/FieldBuilder";
import { ErrorBox, Skeleton, Spinner } from "../../components/ui";
import { formatBaht } from "../../lib/format";

interface EditState {
  id: string | null;
  title: string;
  description: string;
  price_baht: string;
  slot_limit: string;
  is_open: boolean;
  fields: FieldSpec[];
  orderCount: number;
}

const blank: EditState = {
  id: null,
  title: "",
  description: "",
  price_baht: "0.00",
  slot_limit: "",
  is_open: true,
  fields: [],
  orderCount: 0,
};

export default function JobsAdmin() {
  const qc = useQueryClient();
  const jobs = useQuery({ queryKey: ["admin-jobs"], queryFn: api.adminListJobs });
  const [editing, setEditing] = useState<EditState | null>(null);
  const [error, setError] = useState<string | null>(null);

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["admin-jobs"] });
    qc.invalidateQueries({ queryKey: ["admin-stats"] });
  };

  const saveMut = useMutation({
    mutationFn: (payload: { id: string | null; body: unknown }) =>
      payload.id ? api.adminUpdateJob(payload.id, payload.body) : api.adminCreateJob(payload.body),
    onSuccess: () => {
      invalidate();
      setEditing(null);
    },
    onError: (e) => setError(e instanceof ApiError ? e.message : "บันทึกไม่สำเร็จ"),
  });

  const toggleMut = useMutation({
    mutationFn: (j: JobAdmin) => api.adminUpdateJob(j.id, { is_open: !j.is_open }),
    onSuccess: invalidate,
  });

  const reorderMut = useMutation({
    mutationFn: ({ id, sort_order }: { id: string; sort_order: number }) =>
      api.adminUpdateJob(id, { sort_order }),
    onSuccess: invalidate,
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => api.adminDeleteJob(id),
    onSuccess: invalidate,
    onError: (e) => setError(e instanceof ApiError ? e.message : "ลบไม่สำเร็จ"),
  });

  const openEditor = (j?: JobAdmin) => {
    setError(null);
    if (!j) return setEditing({ ...blank });
    setEditing({
      id: j.id,
      title: j.title,
      description: j.description,
      price_baht: (j.price_satang / 100).toFixed(2),
      slot_limit: j.slot_limit === null ? "" : String(j.slot_limit),
      is_open: j.is_open,
      fields: j.fields,
      orderCount: j.slots_used,
    });
  };

  const save = () => {
    if (!editing) return;
    setError(null);
    const price_satang = Math.round(parseFloat(editing.price_baht || "0") * 100);
    if (!editing.title.trim()) return setError("กรุณากรอกชื่องาน");
    if (Number.isNaN(price_satang) || price_satang < 0) return setError("ราคาไม่ถูกต้อง");
    const slot = editing.slot_limit.trim() === "" ? null : parseInt(editing.slot_limit, 10);
    saveMut.mutate({
      id: editing.id,
      body: {
        title: editing.title.trim(),
        description: editing.description,
        price_satang,
        slot_limit: slot,
        is_open: editing.is_open,
        fields: editing.fields,
      },
    });
  };

  const move = (list: JobAdmin[], i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= list.length) return;
    reorderMut.mutate({ id: list[i].id, sort_order: list[j].sort_order });
    reorderMut.mutate({ id: list[j].id, sort_order: list[i].sort_order });
  };

  if (jobs.isLoading) return <Skeleton className="h-64" />;
  if (jobs.isError || !jobs.data) return <ErrorBox>โหลดงานไม่สำเร็จ</ErrorBox>;

  if (editing) {
    return (
      <div className="flex flex-col gap-5">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-xl font-bold">{editing.id ? "แก้ไขงาน" : "เพิ่มงานใหม่"}</h2>
          <button className="btn btn-ghost" onClick={() => setEditing(null)}>ยกเลิก</button>
        </div>

        {error && <ErrorBox>{error}</ErrorBox>}

        {editing.id && editing.orderCount > 0 && (
          <div className="rounded-control border px-4 py-2 text-sm" style={{ borderColor: "var(--wait-pay)", background: "#fff7ed", color: "var(--wait-pay)" }}>
            งานนี้มีออร์เดอร์แล้ว {editing.orderCount} รายการ — การแก้ช่องกรอกจะไม่กระทบข้อมูลเดิม (เก็บตามโครงสร้างเดิมไว้)
          </div>
        )}

        <div className="card grid gap-4 p-5 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="label">ชื่องาน</label>
            <input className="input" value={editing.title} onChange={(e) => setEditing({ ...editing, title: e.target.value })} />
          </div>
          <div className="sm:col-span-2">
            <label className="label">คำอธิบาย</label>
            <textarea className="input" rows={3} value={editing.description} onChange={(e) => setEditing({ ...editing, description: e.target.value })} />
          </div>
          <div>
            <label className="label">ราคา (บาท)</label>
            <input className="input mono" inputMode="decimal" value={editing.price_baht} onChange={(e) => setEditing({ ...editing, price_baht: e.target.value })} />
          </div>
          <div>
            <label className="label">จำนวนที่รับ (เว้นว่าง = ไม่จำกัด)</label>
            <input className="input mono" inputMode="numeric" value={editing.slot_limit} onChange={(e) => setEditing({ ...editing, slot_limit: e.target.value })} />
          </div>
          <label className="flex items-center gap-2 text-sm font-medium">
            <input type="checkbox" checked={editing.is_open} onChange={(e) => setEditing({ ...editing, is_open: e.target.checked })} style={{ width: 18, height: 18 }} />
            เปิดรับงาน
          </label>
        </div>

        <FieldBuilder fields={editing.fields} onChange={(f) => setEditing({ ...editing, fields: f })} />

        <div className="flex gap-2">
          <button className="btn btn-primary" onClick={save} disabled={saveMut.isPending}>
            {saveMut.isPending ? <Spinner label="กำลังบันทึก..." /> : "บันทึกงาน"}
          </button>
        </div>
      </div>
    );
  }

  const list = jobs.data.jobs;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="font-display text-xl font-bold">จัดการงาน</h2>
        <button className="btn btn-primary" onClick={() => openEditor()}>+ เพิ่มงาน</button>
      </div>

      {error && <ErrorBox>{error}</ErrorBox>}

      <div className="card divide-y" style={{ borderColor: "var(--line)" }}>
        {list.map((j, i) => (
          <div key={j.id} className="flex flex-wrap items-center justify-between gap-3 p-4" style={{ borderColor: "var(--line)" }}>
            <div className="min-w-0">
              <div className="font-semibold">{j.title}</div>
              <div className="mono text-sm text-ink-soft">
                {formatBaht(j.price_satang)} · {j.slots_used}
                {j.slot_limit !== null ? `/${j.slot_limit}` : ""} สั่งแล้ว
              </div>
            </div>
            <div className="flex items-center gap-1">
              <button className="btn-ghost px-2" style={{ minHeight: 36 }} onClick={() => move(list, i, -1)} aria-label="เลื่อนขึ้น">↑</button>
              <button className="btn-ghost px-2" style={{ minHeight: 36 }} onClick={() => move(list, i, 1)} aria-label="เลื่อนลง">↓</button>
              <button
                className="pill"
                onClick={() => toggleMut.mutate(j)}
                style={{ background: j.is_open ? "#15803d14" : "#6b728014", color: j.is_open ? "var(--done)" : "var(--cancelled)" }}
              >
                {j.is_open ? "เปิดรับ" : "ปิดรับ"}
              </button>
              <button className="btn-ghost px-3" style={{ minHeight: 36 }} onClick={() => openEditor(j)}>แก้ไข</button>
              {j.slots_used === 0 && (
                <button
                  className="btn-ghost px-3"
                  style={{ minHeight: 36, color: "var(--danger)" }}
                  onClick={() => { if (confirm(`ลบงาน "${j.title}"?`)) deleteMut.mutate(j.id); }}
                >
                  ลบ
                </button>
              )}
            </div>
          </div>
        ))}
        {list.length === 0 && <div className="p-8 text-center text-ink-soft">ยังไม่มีงาน กด “เพิ่มงาน” เพื่อเริ่ม</div>}
      </div>
    </div>
  );
}
