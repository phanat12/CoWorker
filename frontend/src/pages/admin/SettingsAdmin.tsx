import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../api/client";
import { ErrorBox, Skeleton, Spinner } from "../../components/ui";

export default function SettingsAdmin() {
  const qc = useQueryClient();
  const settings = useQuery({ queryKey: ["admin-settings"], queryFn: api.adminGetSettings });
  const [form, setForm] = useState({
    site_name: "",
    announcement: "",
    payee_name: "",
    contact_line: "",
  });
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (settings.data) {
      setForm({
        site_name: settings.data.site_name ?? "",
        announcement: settings.data.announcement ?? "",
        payee_name: settings.data.payee_name ?? "",
        contact_line: settings.data.contact_line ?? "",
      });
    }
  }, [settings.data]);

  const save = useMutation({
    mutationFn: () => api.adminPutSettings(form),
    onSuccess: () => {
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
      qc.invalidateQueries({ queryKey: ["public-settings"] });
    },
  });

  if (settings.isLoading) return <Skeleton className="h-64" />;
  if (settings.isError) return <ErrorBox>โหลดการตั้งค่าไม่สำเร็จ</ErrorBox>;

  return (
    <div className="max-w-form">
      <h2 className="mb-4 font-display text-xl font-bold">ตั้งค่าเว็บ</h2>
      <div className="card flex flex-col gap-4 p-5">
        <div>
          <label className="label" htmlFor="s_site">ชื่อเว็บ</label>
          <input id="s_site" className="input" value={form.site_name} onChange={(e) => setForm({ ...form, site_name: e.target.value })} />
        </div>
        <div>
          <label className="label" htmlFor="s_ann">ประกาศ (แสดงบนหน้าหลัก)</label>
          <textarea id="s_ann" className="input" rows={3} value={form.announcement} onChange={(e) => setForm({ ...form, announcement: e.target.value })} />
        </div>
        <div>
          <label className="label" htmlFor="s_payee">ชื่อผู้รับเงิน (แสดงใต้ QR)</label>
          <input id="s_payee" className="input" value={form.payee_name} onChange={(e) => setForm({ ...form, payee_name: e.target.value })} />
        </div>
        <div>
          <label className="label" htmlFor="s_line">ช่องทางติดต่อ (LINE)</label>
          <input id="s_line" className="input" value={form.contact_line} onChange={(e) => setForm({ ...form, contact_line: e.target.value })} />
        </div>
        <div className="flex items-center gap-3">
          <button className="btn btn-primary self-start" onClick={() => save.mutate()} disabled={save.isPending}>
            {save.isPending ? <Spinner label="กำลังบันทึก..." /> : "บันทึกการตั้งค่า"}
          </button>
          {saved && <span className="text-sm" style={{ color: "var(--done)" }}>บันทึกแล้ว</span>}
        </div>
      </div>
    </div>
  );
}
