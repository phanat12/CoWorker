export type OrderStatus =
  | "awaiting_payment"
  | "queued"
  | "done"
  | "cancelled";

export interface FieldSpec {
  key: string;
  label: string;
  type:
    | "text"
    | "textarea"
    | "email"
    | "password"
    | "number"
    | "tel"
    | "url"
    | "date"
    | "select"
    | "checkbox";
  required: boolean;
  secret: boolean;
  placeholder?: string;
  help?: string;
  options?: string[];
  max_length?: number;
}

export interface Job {
  id: string;
  title: string;
  description: string;
  price_satang: number;
  slot_limit: number | null;
  slots_used: number;
  slots_left: number | null;
  is_open: boolean;
  fields: FieldSpec[];
}

export interface JobAdmin extends Job {
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface PromptPay {
  payload: string;
  qr_png_base64: string;
  payee_name: string;
}

export interface OrderTicket {
  code: string;
  job_title: string;
  customer_name: string;
  amount_satang: number;
  status: OrderStatus;
  needs_review: boolean;
  payment_attempts: number;
  slip_retry_after: string | null;
  admin_note: string | null;
  promptpay: PromptPay | null;
  created_at: string;
}

export interface SlipResult {
  verified: boolean;
  message: string;
  reject_reason: string | null;
  order: OrderTicket;
}

export interface BoardRow {
  code: string;
  customer_name_masked: string;
  job_title: string;
  status: OrderStatus;
  created_at: string;
  done_at: string | null;
}

export interface SearchRow {
  code: string;
  customer_name: string;
  job_title: string;
  status: OrderStatus;
  amount_satang: number;
  created_at: string;
  done_at: string | null;
}

export interface PublicSettings {
  site_name: string;
  announcement: string;
  contact_line: string;
  payee_name: string;
}

export interface AdminOrderRow {
  id: string;
  code: string;
  customer_name: string;
  job_title: string;
  amount_satang: number;
  status: OrderStatus;
  needs_review: boolean;
  created_at: string;
  done_at: string | null;
}

export interface PaymentAttempt {
  attempt_no: number;
  result: string;
  slipok_code: number | null;
  reject_reason: string | null;
  amount_satang: number | null;
  sender_name: string | null;
  trans_ref: string | null;
  trans_timestamp: string | null;
  created_at: string;
}

export interface AdminOrderDetail {
  id: string;
  code: string;
  job_title: string;
  customer_name: string;
  contact: string | null;
  customer_note: string | null;
  admin_note: string | null;
  amount_satang: number;
  status: OrderStatus;
  needs_review: boolean;
  answers: Record<string, string>;
  secrets: Record<string, string>;
  secrets_purged_at: string | null;
  paid_at: string | null;
  done_at: string | null;
  created_at: string;
  payments: PaymentAttempt[];
}

export interface Stats {
  counts: Record<string, number>;
  revenue_satang: { received: number; pending: number };
  per_job: {
    job_id: string;
    title: string;
    orders: number;
    done: number;
    slots_left: number | null;
  }[];
  recent: {
    code: string;
    customer_name: string;
    job_title: string;
    status: OrderStatus;
    amount_satang: number;
    needs_review: boolean;
    created_at: string;
  }[];
  slipok_alert: { code: number; at: string } | null;
  quota: {
    quota: number;
    overQuota: number;
    specialQuota: number;
    endDate: string;
    specialEndDate: string | null;
  } | null;
}
