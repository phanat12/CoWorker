import React, { useState } from "react";
import type { FieldSpec } from "../api/types";

export interface FormValues {
  customer_name: string;
  contact: string;
  customer_note: string;
  answers: Record<string, string | boolean>;
  consent: boolean;
}

interface Props {
  fields: FieldSpec[];
  values: FormValues;
  onChange: (v: FormValues) => void;
  fieldError?: { field?: string; message: string } | null;
}

/** Renders the fixed name/contact fields plus dynamic fields from the schema. */
export default function DynamicForm({ fields, values, onChange, fieldError }: Props) {
  const setAnswer = (key: string, value: string | boolean) =>
    onChange({ ...values, answers: { ...values.answers, [key]: value } });

  const hasSecret = fields.some((f) => f.secret);

  return (
    <div className="flex flex-col gap-5">
      {/* fixed fields */}
      <Field label="ชื่อ" htmlFor="customer_name" required error={errFor(fieldError, "customer_name")}>
        <input
          id="customer_name"
          className="input"
          value={values.customer_name}
          onChange={(e) => onChange({ ...values, customer_name: e.target.value })}
          autoComplete="name"
        />
      </Field>

      <Field label="ช่องทางติดต่อ" htmlFor="contact" help="เช่น LINE ID (ไม่บังคับ)">
        <input
          id="contact"
          className="input"
          value={values.contact}
          onChange={(e) => onChange({ ...values, contact: e.target.value })}
        />
      </Field>

      {/* dynamic fields */}
      {fields.map((f) => (
        <DynamicField
          key={f.key}
          field={f}
          value={values.answers[f.key]}
          onChange={(v) => setAnswer(f.key, v)}
          error={errFor(fieldError, f.key)}
        />
      ))}

      <Field label="หมายเหตุถึงผู้ดูแล" htmlFor="customer_note" help="ไม่บังคับ">
        <textarea
          id="customer_note"
          className="input"
          rows={2}
          value={values.customer_note}
          onChange={(e) => onChange({ ...values, customer_note: e.target.value })}
        />
      </Field>

      {hasSecret && (
        <ConsentBox
          checked={values.consent}
          onChange={(consent) => onChange({ ...values, consent })}
        />
      )}
    </div>
  );
}

function errFor(
  err: Props["fieldError"],
  key: string,
): string | undefined {
  return err?.field === key ? err.message : undefined;
}

function Field({
  label,
  htmlFor,
  required,
  help,
  error,
  children,
}: {
  label: string;
  htmlFor: string;
  required?: boolean;
  help?: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label className="label" htmlFor={htmlFor}>
        {label}
        {required && <span style={{ color: "var(--danger)" }}> *</span>}
      </label>
      {help && <p className="mb-1 text-xs text-ink-soft">{help}</p>}
      {children}
      {error && (
        <p className="mt-1 text-xs" style={{ color: "var(--danger)" }}>
          {error}
        </p>
      )}
    </div>
  );
}

function DynamicField({
  field,
  value,
  onChange,
  error,
}: {
  field: FieldSpec;
  value: string | boolean | undefined;
  onChange: (v: string | boolean) => void;
  error?: string;
}) {
  const id = `field_${field.key}`;
  const strValue = typeof value === "string" ? value : "";

  if (field.type === "checkbox") {
    return (
      <div>
        <label className="flex items-start gap-2 text-sm font-medium" htmlFor={id}>
          <input
            id={id}
            type="checkbox"
            checked={value === true}
            onChange={(e) => onChange(e.target.checked)}
            style={{ width: 20, height: 20, marginTop: 2 }}
          />
          <span>
            {field.label}
            {field.required && <span style={{ color: "var(--danger)" }}> *</span>}
          </span>
        </label>
        {field.help && <p className="mt-1 text-xs text-ink-soft">{field.help}</p>}
        {error && <p className="mt-1 text-xs" style={{ color: "var(--danger)" }}>{error}</p>}
      </div>
    );
  }

  return (
    <Field label={field.label} htmlFor={id} required={field.required} help={field.help} error={error}>
      {field.type === "textarea" ? (
        <textarea
          id={id}
          className="input"
          rows={4}
          maxLength={field.max_length ?? 4000}
          placeholder={field.placeholder}
          value={strValue}
          onChange={(e) => onChange(e.target.value)}
        />
      ) : field.type === "select" ? (
        <select id={id} className="input" value={strValue} onChange={(e) => onChange(e.target.value)}>
          <option value="">— เลือก —</option>
          {(field.options ?? []).map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </select>
      ) : field.type === "password" ? (
        <PasswordInput id={id} value={strValue} onChange={onChange} placeholder={field.placeholder} maxLength={field.max_length} />
      ) : (
        <input
          id={id}
          className="input"
          type={inputType(field.type)}
          maxLength={field.max_length ?? 500}
          placeholder={field.placeholder}
          value={strValue}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
    </Field>
  );
}

function inputType(t: FieldSpec["type"]): string {
  switch (t) {
    case "email":
      return "email";
    case "number":
      return "number";
    case "tel":
      return "tel";
    case "url":
      return "url";
    case "date":
      return "date";
    default:
      return "text";
  }
}

function PasswordInput({
  id,
  value,
  onChange,
  placeholder,
  maxLength,
}: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  maxLength?: number;
}) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <input
        id={id}
        className="input pr-12"
        type={show ? "text" : "password"}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        maxLength={maxLength ?? 128}
        autoComplete="off"
        spellCheck={false}
      />
      <button
        type="button"
        onClick={() => setShow((s) => !s)}
        className="absolute right-2 top-1/2 -translate-y-1/2 px-2 text-sm text-ink-soft"
        aria-label={show ? "ซ่อนรหัส" : "แสดงรหัส"}
      >
        {show ? "ซ่อน" : "แสดง"}
      </button>
    </div>
  );
}

/** Consent box required above submit when the job has any secret field (SPEC 4.4). */
function ConsentBox({
  checked,
  onChange,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <div
      className="rounded-card border p-4"
      style={{ borderColor: "var(--brand)", background: "var(--brand-soft)" }}
    >
      <h4 className="font-display font-semibold">ข้อมูลรหัสผ่านของคุณ</h4>
      <p className="mt-1 text-sm text-ink">
        รหัสผ่านที่กรอกจะถูกเข้ารหัสก่อนบันทึก ผู้ดูแลเปิดดูได้เฉพาะตอนทำงานให้คุณ
        และระบบจะลบทิ้งอัตโนมัติภายใน 7 วันหลังงานเสร็จ
      </p>
      <p className="mt-1 text-sm text-ink">แนะนำให้เปลี่ยนรหัสผ่านหลังรับงานเสร็จทุกครั้ง</p>
      <label className="mt-3 flex items-start gap-2 text-sm font-medium">
        <input
          type="checkbox"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
          style={{ width: 20, height: 20, marginTop: 2 }}
        />
        <span>ฉันเข้าใจและยินยอมให้เก็บข้อมูลนี้</span>
      </label>
    </div>
  );
}
