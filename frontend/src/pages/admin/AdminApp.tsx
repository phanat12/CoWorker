import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../api/client";
import { Spinner } from "../../components/ui";
import Login from "./Login";
import Dashboard from "./Dashboard";
import JobsAdmin from "./JobsAdmin";
import OrdersAdmin from "./OrdersAdmin";
import SettingsAdmin from "./SettingsAdmin";

type Tab = "dashboard" | "jobs" | "orders" | "settings";

const TABS: { value: Tab; label: string }[] = [
  { value: "dashboard", label: "ภาพรวม" },
  { value: "jobs", label: "จัดการงาน" },
  { value: "orders", label: "ออร์เดอร์" },
  { value: "settings", label: "ตั้งค่า" },
];

/**
 * Admin shell served at the secret path. Uses internal tab state (not URL
 * routes), so the admin path is never referenced in the public bundle. Shows
 * only a bare password box until authenticated (SPEC 8.1).
 */
export default function AdminApp() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<Tab>("dashboard");

  const me = useQuery({
    queryKey: ["admin-me"],
    queryFn: api.adminMe,
    retry: false,
    staleTime: 60_000,
  });

  if (me.isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center text-ink-soft">
        <Spinner label="กำลังโหลด..." />
      </div>
    );
  }

  if (me.isError) {
    return <Login onSuccess={() => qc.invalidateQueries({ queryKey: ["admin-me"] })} />;
  }

  const logout = async () => {
    await api.adminLogout();
    qc.clear();
    qc.invalidateQueries({ queryKey: ["admin-me"] });
  };

  return (
    <div className="min-h-screen">
      <header className="border-b bg-surface" style={{ borderColor: "var(--line)" }}>
        <div className="mx-auto flex max-w-page flex-wrap items-center justify-between gap-3 px-4 py-3">
          <nav className="flex flex-wrap gap-1">
            {TABS.map((t) => (
              <button
                key={t.value}
                onClick={() => setTab(t.value)}
                className="rounded-control px-3 py-2 text-sm font-semibold"
                style={{
                  background: tab === t.value ? "var(--brand-soft)" : "transparent",
                  color: tab === t.value ? "var(--brand)" : "var(--ink-soft)",
                }}
              >
                {t.label}
              </button>
            ))}
          </nav>
          <button onClick={logout} className="text-sm text-ink-soft">
            ออกจากระบบ
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-page px-4 py-6">
        {tab === "dashboard" && <Dashboard onGoToOrders={() => setTab("orders")} />}
        {tab === "jobs" && <JobsAdmin />}
        {tab === "orders" && <OrdersAdmin />}
        {tab === "settings" && <SettingsAdmin />}
      </main>
    </div>
  );
}
