import type { ReactNode } from "react";
import { Link } from "react-router-dom";

export function Spinner({ label }: { label?: string }) {
  return (
    <span className="inline-flex items-center gap-2" role="status">
      <span
        aria-hidden
        className="inline-block h-4 w-4 rounded-full border-2 border-current border-t-transparent animate-spin"
      />
      {label && <span>{label}</span>}
    </span>
  );
}

export function ErrorBox({ children }: { children: ReactNode }) {
  return (
    <div
      role="alert"
      className="rounded-control border px-4 py-3 text-sm"
      style={{
        borderColor: "var(--danger)",
        background: "#fdecec",
        color: "var(--danger)",
      }}
    >
      {children}
    </div>
  );
}

export function PublicHeader({ siteName }: { siteName: string }) {
  return (
    <header className="border-b" style={{ borderColor: "var(--line)" }}>
      <div className="mx-auto flex max-w-page items-center justify-between px-4 py-4">
        <Link to="/" className="font-display text-lg font-bold">
          {siteName}
        </Link>
        <Link to="/status" className="text-sm font-semibold text-brand">
          เช็คสถานะงาน →
        </Link>
      </div>
    </header>
  );
}

export function Skeleton({ className = "" }: { className?: string }) {
  return (
    <div
      className={`animate-pulse rounded-control ${className}`}
      style={{ background: "var(--line)" }}
    />
  );
}
