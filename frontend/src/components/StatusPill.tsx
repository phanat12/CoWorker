import type { OrderStatus } from "../api/types";
import { STATUS_COLORS, STATUS_LABELS } from "../lib/format";

/** Status is always colour + text together (SPEC 9.1 — never colour alone). */
export default function StatusPill({ status }: { status: OrderStatus }) {
  const color = STATUS_COLORS[status];
  return (
    <span
      className="pill"
      style={{ color, background: `${color}14` }}
    >
      <span
        aria-hidden
        style={{
          width: 8,
          height: 8,
          borderRadius: 999,
          background: color,
          display: "inline-block",
        }}
      />
      {STATUS_LABELS[status]}
    </span>
  );
}
