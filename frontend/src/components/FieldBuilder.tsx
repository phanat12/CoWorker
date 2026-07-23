import type { FieldSpec } from "../api/types";
import DynamicForm, { type FormValues } from "./DynamicForm";

const TYPES: { value: FieldSpec["type"]; label: string }[] = [
  { value: "text", label: "ข้อความสั้น" },
  { value: "textarea", label: "ข้อความยาว" },
  { value: "email", label: "อีเมล" },
  { value: "password", label: "รหัสผ่าน (ลับ)" },
  { value: "number", label: "ตัวเลข" },
  { value: "tel", label: "เบอร์โทร" },
  { value: "url", label: "ลิงก์" },
  { value: "date", label: "วันที่" },
  { value: "select", label: "ตัวเลือก" },
  { value: "checkbox", label: "ติ๊กถูก" },
];

const KEY_RE = /^[a-z][a-z0-9_]{0,39}$/;

export function slugify(label: string, index: number): string {
  const base = label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  if (base && KEY_RE.test(base)) return base;
  return `field_${index + 1}`;
}

const MAX_FIELDS = 20;

export default function FieldBuilder({
  fields,
  onChange,
}: {
  fields: FieldSpec[];
  onChange: (f: FieldSpec[]) => void;
}) {
  const update = (i: number, patch: Partial<FieldSpec>) => {
    const next = fields.map((f, idx) => (idx === i ? { ...f, ...patch } : f));
    onChange(next);
  };

  const addField = () => {
    if (fields.length >= MAX_FIELDS) return;
    const idx = fields.length;
    onChange([
      ...fields,
      {
        key: `field_${idx + 1}`,
        label: "",
        type: "text",
        required: false,
        secret: false,
        placeholder: "",
        help: "",
        options: [],
        max_length: 500,
      },
    ]);
  };

  const removeField = (i: number) => onChange(fields.filter((_, idx) => idx !== i));

  const move = (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= fields.length) return;
    const next = [...fields];
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
  };

  const onLabelChange = (i: number, label: string) => {
    const f = fields[i];
    // Auto-slug the key while it still looks auto-generated.
    const looksAuto = !f.key || /^field_\d+$/.test(f.key) || f.key === slugify(f.label, i);
    update(i, { label, ...(looksAuto ? { key: slugify(label, i) } : {}) });
  };

  const onTypeChange = (i: number, type: FieldSpec["type"]) => {
    const patch: Partial<FieldSpec> = { type };
    if (type === "password") patch.secret = true; // locked on
    if (type === "textarea") patch.max_length = 4000;
    update(i, patch);
  };

  // Live preview values.
  const previewValues: FormValues = {
    customer_name: "",
    contact: "",
    customer_note: "",
    answers: {},
    consent: false,
  };

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      {/* editor */}
      <div className="flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <h3 className="font-display font-semibold">ช่องกรอกของงานนี้</h3>
          <button className="btn-ghost rounded-control px-3 py-1 text-sm" style={{ minHeight: 0 }} onClick={addField} disabled={fields.length >= MAX_FIELDS}>
            + เพิ่มช่องกรอก
          </button>
        </div>

        {fields.length === 0 && (
          <p className="text-sm text-ink-soft">ยังไม่มีช่องกรอก กด “เพิ่มช่องกรอก” เพื่อเริ่ม</p>
        )}

        {fields.map((f, i) => {
          const keyValid = KEY_RE.test(f.key);
          const dupKey = fields.filter((x) => x.key === f.key).length > 1;
          return (
            <div key={i} className="card p-4">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs text-ink-soft">ช่องที่ {i + 1}</span>
                <div className="flex gap-1">
                  <button className="btn-ghost px-2" style={{ minHeight: 32 }} onClick={() => move(i, -1)} aria-label="เลื่อนขึ้น">↑</button>
                  <button className="btn-ghost px-2" style={{ minHeight: 32 }} onClick={() => move(i, 1)} aria-label="เลื่อนลง">↓</button>
                  <button className="btn-ghost px-2" style={{ minHeight: 32, color: "var(--danger)" }} onClick={() => removeField(i)} aria-label="ลบช่อง">ลบ</button>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="label">ป้ายชื่อ (ภาษาไทย)</label>
                  <input className="input" value={f.label} onChange={(e) => onLabelChange(i, e.target.value)} />
                </div>
                <div>
                  <label className="label">key</label>
                  <input
                    className="input mono"
                    value={f.key}
                    onChange={(e) => update(i, { key: e.target.value })}
                  />
                  {(!keyValid || dupKey) && (
                    <p className="mt-1 text-xs" style={{ color: "var(--danger)" }}>
                      {dupKey ? "key ซ้ำกับช่องอื่น" : "key ต้องเป็น a-z ตัวแรก ตามด้วย a-z0-9_"}
                    </p>
                  )}
                </div>
                <div>
                  <label className="label">ชนิด</label>
                  <select className="input" value={f.type} onChange={(e) => onTypeChange(i, e.target.value as FieldSpec["type"])}>
                    {TYPES.map((t) => (
                      <option key={t.value} value={t.value}>{t.label}</option>
                    ))}
                  </select>
                </div>
                <div className="flex items-end gap-4">
                  <label className="flex items-center gap-2 text-sm font-medium">
                    <input type="checkbox" checked={f.required} onChange={(e) => update(i, { required: e.target.checked })} style={{ width: 18, height: 18 }} />
                    บังคับกรอก
                  </label>
                </div>
              </div>

              {f.type === "select" && (
                <div className="mt-3">
                  <label className="label">ตัวเลือก (คั่นด้วยเครื่องหมายจุลภาค)</label>
                  <input
                    className="input"
                    value={(f.options ?? []).join(", ")}
                    onChange={(e) => update(i, { options: e.target.value.split(",").map((s) => s.trim()).filter(Boolean) })}
                  />
                </div>
              )}

              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="label">คำใบ้ (placeholder)</label>
                  <input className="input" value={f.placeholder ?? ""} onChange={(e) => update(i, { placeholder: e.target.value })} />
                </div>
                <div>
                  <label className="label">คำอธิบายใต้ช่อง</label>
                  <input className="input" value={f.help ?? ""} onChange={(e) => update(i, { help: e.target.value })} />
                </div>
              </div>

              {f.secret && (
                <div className="mt-3 inline-flex items-center gap-2 rounded-pill px-3 py-1 text-xs font-semibold" style={{ background: "var(--brand-soft)", color: "var(--brand)" }}>
                  🔒 ข้อมูลลับ · เข้ารหัส · ลบอัตโนมัติ
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* live preview */}
      <div>
        <h3 className="mb-4 font-display font-semibold">ตัวอย่างที่ลูกค้าจะเห็น</h3>
        <div className="card p-5">
          <DynamicForm fields={fields.filter((f) => KEY_RE.test(f.key))} values={previewValues} onChange={() => {}} />
        </div>
      </div>
    </div>
  );
}
