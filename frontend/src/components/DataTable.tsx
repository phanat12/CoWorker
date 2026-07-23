import type { ReactNode } from "react";

export interface Column<T> {
  key: string;
  header: string;
  render: (row: T) => ReactNode;
  mono?: boolean;
}

/**
 * Responsive table: real table on wide screens, stacked cards below 640px
 * (no horizontal scroll — SPEC 7.4 / 9.5).
 */
export default function DataTable<T>({
  columns,
  rows,
  keyOf,
  onRowClick,
  empty,
}: {
  columns: Column<T>[];
  rows: T[];
  keyOf: (row: T) => string;
  onRowClick?: (row: T) => void;
  empty?: ReactNode;
}) {
  if (rows.length === 0) {
    return <div className="p-8 text-center text-ink-soft">{empty ?? "ไม่มีข้อมูล"}</div>;
  }

  return (
    <>
      {/* desktop table */}
      <table className="hidden w-full text-left text-sm sm:table">
        <thead>
          <tr className="border-b text-ink-soft" style={{ borderColor: "var(--line)" }}>
            {columns.map((c) => (
              <th key={c.key} className="px-3 py-2 font-medium">
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={keyOf(row)}
              onClick={onRowClick ? () => onRowClick(row) : undefined}
              className="border-b"
              style={{ borderColor: "var(--line)", cursor: onRowClick ? "pointer" : "default" }}
            >
              {columns.map((c) => (
                <td key={c.key} className={`px-3 py-3 ${c.mono ? "mono" : ""}`}>
                  {c.render(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>

      {/* mobile cards */}
      <div className="flex flex-col gap-3 sm:hidden">
        {rows.map((row) => (
          <div
            key={keyOf(row)}
            onClick={onRowClick ? () => onRowClick(row) : undefined}
            className="card p-4"
            style={{ cursor: onRowClick ? "pointer" : "default" }}
          >
            {columns.map((c) => (
              <div key={c.key} className="flex justify-between gap-3 py-1">
                <span className="text-xs text-ink-soft">{c.header}</span>
                <span className={`text-sm text-right ${c.mono ? "mono" : ""}`}>{c.render(row)}</span>
              </div>
            ))}
          </div>
        ))}
      </div>
    </>
  );
}
