import React, { useState } from "react";
import { api, ApiError } from "../../api/client";
import { ErrorBox, Spinner } from "../../components/ui";

/** Bare password box — reveals nothing about what this site is (SPEC 8.1). */
export default function Login({ onSuccess }: { onSuccess: () => void }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.adminLogin(password);
      onSuccess();
    } catch (err) {
      // Never reveal remaining attempts.
      setError(err instanceof ApiError ? err.message : "รหัสผ่านไม่ถูกต้อง");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center px-4">
      <form onSubmit={submit} className="card w-full max-w-sm p-6">
        <label className="label" htmlFor="admin_password">
          รหัสผ่าน
        </label>
        <input
          id="admin_password"
          type="password"
          className="input"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoFocus
          autoComplete="current-password"
        />
        {error && (
          <div className="mt-3">
            <ErrorBox>{error}</ErrorBox>
          </div>
        )}
        <button type="submit" className="btn btn-primary mt-4 w-full" disabled={busy || !password}>
          {busy ? <Spinner label="กำลังเข้าสู่ระบบ..." /> : "เข้าสู่ระบบ"}
        </button>
      </form>
    </div>
  );
}
