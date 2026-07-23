import React, { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { api, ApiError } from "../api/client";
import type { BoardRow, OrderStatus, SearchRow } from "../api/types";
import DataTable, { type Column } from "../components/DataTable";
import StatusPill from "../components/StatusPill";
import { ErrorBox, PublicHeader, Skeleton } from "../components/ui";
import { formatBaht, formatThaiDate } from "../lib/format";

type Row = (BoardRow | SearchRow) & { _searched?: boolean };

const FILTERS: { value: "all" | OrderStatus; label: string }[] = [
  { value: "all", label: "ทั้งหมด" },
  { value: "awaiting_payment", label: "รอจ่าย" },
  { value: "queued", label: "รอทำ" },
  { value: "done", label: "เสร็จ" },
];

export default function StatusBoard() {
  const [filter, setFilter] = useState<"all" | OrderStatus>("all");
  const [nameInput, setNameInput] = useState("");
  const [searchName, setSearchName] = useState<string | null>(null);

  const board = useQuery({
    queryKey: ["board"],
    queryFn: api.board,
    enabled: searchName === null,
  });

  const search = useQuery({
    queryKey: ["search", searchName],
    queryFn: () => api.searchByName(searchName!),
    enabled: searchName !== null && searchName.length >= 2,
    retry: false,
  });

  const searched = searchName !== null;
  const rawRows: Row[] = searched
    ? (search.data?.rows ?? []).map((r) => ({ ...r, _searched: true }))
    : (board.data?.rows ?? []);

  const rows = useMemo(
    () => (filter === "all" ? rawRows : rawRows.filter((r) => r.status === filter)),
    [rawRows, filter],
  );

  const onSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const v = nameInput.trim();
    setSearchName(v.length >= 2 ? v : "");
  };

  const clearSearch = () => {
    setNameInput("");
    setSearchName(null);
  };

  const columns: Column<Row>[] = [
    {
      key: "code",
      header: "รหัส",
      mono: true,
      render: (r) => <Link to={`/o/${r.code}`} className="text-brand">{r.code}</Link>,
    },
    {
      key: "name",
      header: "ชื่อ",
      render: (r) => ("customer_name" in r ? r.customer_name : (r as BoardRow).customer_name_masked),
    },
    { key: "job", header: "งาน", render: (r) => r.job_title },
    { key: "status", header: "สถานะ", render: (r) => <StatusPill status={r.status} /> },
    { key: "date", header: "วันที่", mono: true, render: (r) => formatThaiDate(r.created_at) },
    ...(searched
      ? [{
          key: "amount",
          header: "ยอด",
          mono: true,
          render: (r: Row) => ("amount_satang" in r ? formatBaht((r as SearchRow).amount_satang) : "-"),
        } as Column<Row>]
      : []),
  ];

  const loading = searched ? search.isLoading : board.isLoading;
  const searchErr = search.error instanceof ApiError ? search.error.message : null;

  return (
    <div className="min-h-screen">
      <PublicHeader siteName="รับทำงาน" />
      <main className="mx-auto max-w-page px-4 py-8">
        <h1 className="font-display text-2xl font-bold">เช็คสถานะงาน</h1>

        <form onSubmit={onSearch} className="mt-4 flex gap-2">
          <input
            className="input"
            placeholder="ค้นหาด้วยชื่อของคุณ..."
            value={nameInput}
            onChange={(e) => setNameInput(e.target.value)}
            aria-label="ค้นหาด้วยชื่อ"
          />
          <button type="submit" className="btn btn-primary shrink-0">ค้นหา</button>
          {searched && (
            <button type="button" onClick={clearSearch} className="btn btn-ghost shrink-0">
              ล้าง
            </button>
          )}
        </form>

        {searchErr && <div className="mt-3"><ErrorBox>{searchErr}</ErrorBox></div>}

        <div className="mt-4 flex flex-wrap gap-2">
          {FILTERS.map((f) => (
            <button
              key={f.value}
              onClick={() => setFilter(f.value)}
              className="pill"
              style={{
                background: filter === f.value ? "var(--brand)" : "transparent",
                color: filter === f.value ? "#fff" : "var(--ink-soft)",
                border: "1px solid var(--line)",
              }}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="card mt-4 p-2 sm:p-4">
          {loading ? (
            <div className="flex flex-col gap-2 p-2">
              {[0, 1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-10" />
              ))}
            </div>
          ) : (
            <DataTable
              columns={columns}
              rows={rows}
              keyOf={(r) => r.code}
              empty={
                searched
                  ? "ไม่พบงานของชื่อนี้ ลองตรวจการสะกดอีกครั้ง"
                  : "ยังไม่มีงานในระบบ"
              }
            />
          )}
        </div>

        <p className="mt-3 text-xs text-ink-soft">
          {searched
            ? "แสดงเฉพาะงานที่ตรงกับชื่อที่ค้นหา"
            : "ชื่อถูกย่อเพื่อความเป็นส่วนตัว ค้นด้วยชื่อเต็มของคุณเพื่อดูรายการและยอดเงิน"}
        </p>
        <p className="mt-1 text-xs text-ink-soft">
          หมายเหตุ: ลูกค้าธนาคารกรุงเทพและไทยพาณิชย์อาจต้องรอสักครู่ก่อนตรวจสลิปได้ (ข้อจำกัดของธนาคาร)
        </p>
      </main>
    </div>
  );
}
