/**
 * Thin fetch wrapper. Every response goes through here so the Thai error
 * envelope ({ error: { code, message, field } }) becomes a typed ApiError.
 */
import type {
  AdminOrderDetail,
  AdminOrderRow,
  BoardRow,
  Job,
  JobAdmin,
  OrderTicket,
  PublicSettings,
  SearchRow,
  SlipResult,
  Stats,
} from "./types";

export class ApiError extends Error {
  code: string;
  field?: string;
  status: number;
  constructor(status: number, code: string, message: string, field?: string) {
    super(message);
    this.status = status;
    this.code = code;
    this.field = field;
  }
}

async function request<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const res = await fetch(`/api${path}`, {
    credentials: "same-origin",
    ...options,
    headers: {
      ...(options.body && !(options.body instanceof FormData)
        ? { "Content-Type": "application/json" }
        : {}),
      ...options.headers,
    },
  });

  const text = await res.text();
  const body = text ? JSON.parse(text) : null;

  if (!res.ok) {
    const err = body?.error ?? {};
    throw new ApiError(
      res.status,
      err.code ?? "ERROR",
      err.message ?? "เกิดข้อผิดพลาด กรุณาลองใหม่",
      err.field,
    );
  }
  return body as T;
}

export const api = {
  // ── public ──
  publicSettings: () => request<PublicSettings>("/settings/public"),
  listJobs: () => request<{ jobs: Job[] }>("/jobs"),
  getJob: (id: string) => request<Job>(`/jobs/${id}`),
  createOrder: (payload: unknown) =>
    request<OrderTicket>("/orders", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  getOrder: (code: string) => request<OrderTicket>(`/orders/${code}`),
  uploadSlip: (code: string, file: File) => {
    const fd = new FormData();
    fd.append("file", file);
    return request<SlipResult>(`/orders/${code}/slip`, {
      method: "POST",
      body: fd,
    });
  },
  board: () => request<{ rows: BoardRow[] }>("/board"),
  searchByName: (name: string) =>
    request<{ rows: SearchRow[] }>(`/orders?name=${encodeURIComponent(name)}`),

  // ── admin auth ──
  adminLogin: (password: string) =>
    request<{ ok: boolean }>("/admin/login", {
      method: "POST",
      body: JSON.stringify({ password }),
    }),
  adminLogout: () => request<{ ok: boolean }>("/admin/logout", { method: "POST" }),
  adminMe: () => request<{ ok: boolean }>("/admin/me"),
  adminStats: () => request<Stats>("/admin/stats"),

  // ── admin jobs ──
  adminListJobs: () => request<{ jobs: JobAdmin[] }>("/admin/jobs"),
  adminCreateJob: (payload: unknown) =>
    request<JobAdmin>("/admin/jobs", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  adminUpdateJob: (id: string, payload: unknown) =>
    request<JobAdmin>(`/admin/jobs/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  adminDeleteJob: (id: string) =>
    request<{ ok: boolean }>(`/admin/jobs/${id}`, { method: "DELETE" }),

  // ── admin orders ──
  adminListOrders: (params: Record<string, string>) => {
    const qs = new URLSearchParams(params).toString();
    return request<{
      rows: AdminOrderRow[];
      total: number;
      page: number;
      per_page: number;
    }>(`/admin/orders?${qs}`);
  },
  adminGetOrder: (id: string) =>
    request<AdminOrderDetail>(`/admin/orders/${id}`),
  adminUpdateOrder: (id: string, payload: unknown) =>
    request<{ ok: boolean; warning: string | null }>(`/admin/orders/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  adminMarkPaid: (id: string) =>
    request<{ ok: boolean }>(`/admin/orders/${id}/mark-paid`, { method: "POST" }),
  adminPurgeSecrets: (id: string) =>
    request<{ ok: boolean }>(`/admin/orders/${id}/purge-secrets`, {
      method: "POST",
    }),
  adminDeleteOrder: (id: string) =>
    request<{ ok: boolean }>(`/admin/orders/${id}`, { method: "DELETE" }),

  // ── admin settings ──
  adminGetSettings: () =>
    request<Record<string, string>>("/admin/settings"),
  adminPutSettings: (payload: unknown) =>
    request<Record<string, string>>("/admin/settings", {
      method: "PUT",
      body: JSON.stringify(payload),
    }),
};
