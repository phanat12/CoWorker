import React, { useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useNavigate, useParams } from "react-router-dom";
import { api, ApiError } from "../api/client";
import DynamicForm, { type FormValues } from "../components/DynamicForm";
import { ErrorBox, PublicHeader, Skeleton, Spinner } from "../components/ui";
import { formatBaht } from "../lib/format";

export default function JobOrder() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const job = useQuery({
    queryKey: ["job", id],
    queryFn: () => api.getJob(id!),
    enabled: !!id,
  });

  const [values, setValues] = useState<FormValues>({
    customer_name: "",
    contact: "",
    customer_note: "",
    answers: {},
    consent: false,
  });
  const [fieldError, setFieldError] = useState<{ field?: string; message: string } | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const hasSecret = useMemo(
    () => (job.data?.fields ?? []).some((f) => f.secret),
    [job.data],
  );

  const submit = useMutation({
    mutationFn: () =>
      api.createOrder({
        job_id: id,
        customer_name: values.customer_name.trim(),
        contact: values.contact.trim() || null,
        customer_note: values.customer_note.trim() || null,
        answers: values.answers,
        consent: values.consent,
      }),
    onSuccess: (order) => navigate(`/o/${order.code}`),
    onError: (err) => {
      if (err instanceof ApiError) {
        if (err.field) setFieldError({ field: err.field, message: err.message });
        else setFormError(err.message);
      } else {
        setFormError("ส่งคำสั่งงานไม่สำเร็จ กรุณาลองใหม่");
      }
    },
  });

  const clientValidate = (): boolean => {
    setFieldError(null);
    setFormError(null);
    if (!values.customer_name.trim()) {
      setFieldError({ field: "customer_name", message: "กรุณากรอกชื่อ" });
      return false;
    }
    for (const f of job.data?.fields ?? []) {
      if (f.type === "checkbox") {
        if (f.required && values.answers[f.key] !== true) {
          setFieldError({ field: f.key, message: `กรุณาติ๊ก${f.label}` });
          return false;
        }
        continue;
      }
      const v = (values.answers[f.key] as string) ?? "";
      if (f.required && !v.trim()) {
        setFieldError({ field: f.key, message: `กรุณากรอก${f.label}` });
        return false;
      }
    }
    if (hasSecret && !values.consent) {
      setFormError("กรุณายินยอมการเก็บข้อมูลก่อนส่ง");
      return false;
    }
    return true;
  };

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (clientValidate()) submit.mutate();
  };

  const canSubmit = !submit.isPending && (!hasSecret || values.consent);

  return (
    <div className="min-h-screen pb-28">
      <PublicHeader siteName="รับทำงาน" />

      <main className="mx-auto max-w-form px-4 py-8">
        {job.isLoading ? (
          <div className="flex flex-col gap-4">
            <Skeleton className="h-8 w-1/2" />
            <Skeleton className="h-40" />
          </div>
        ) : job.isError || !job.data ? (
          <ErrorBox>ไม่พบงานนี้ หรือปิดรับแล้ว</ErrorBox>
        ) : (
          <form onSubmit={onSubmit} className="flex flex-col gap-6">
            <div>
              <h1 className="font-display text-2xl font-bold">{job.data.title}</h1>
              {job.data.description && (
                <p className="mt-2 whitespace-pre-line text-ink-soft">{job.data.description}</p>
              )}
              <div className="mono mt-3 text-xl font-medium">{formatBaht(job.data.price_satang)}</div>
            </div>

            <div className="card p-5">
              <DynamicForm
                fields={job.data.fields}
                values={values}
                onChange={setValues}
                fieldError={fieldError}
              />
            </div>

            {formError && <ErrorBox>{formError}</ErrorBox>}

            <button type="submit" className="btn btn-primary" disabled={!canSubmit}>
              {submit.isPending ? <Spinner label="กำลังส่ง..." /> : "ส่งคำสั่งงาน"}
            </button>
          </form>
        )}
      </main>

      {/* sticky price bar on mobile */}
      {job.data && (
        <div
          className="fixed inset-x-0 bottom-0 border-t bg-surface px-4 py-3 sm:hidden"
          style={{ borderColor: "var(--line)" }}
        >
          <div className="mx-auto flex max-w-form items-center justify-between">
            <span className="text-sm text-ink-soft">ยอดชำระ</span>
            <span className="mono text-lg font-medium">{formatBaht(job.data.price_satang)}</span>
          </div>
        </div>
      )}
    </div>
  );
}
