import { Link } from "react-router-dom";
import type { Job } from "../api/types";
import { formatBaht } from "../lib/format";

export default function JobCard({ job }: { job: Job }) {
  const isFull = job.slots_left !== null && job.slots_left <= 0;
  const disabled = !job.is_open || isFull;

  const slotText = () => {
    if (!job.is_open) return "ปิดรับ";
    if (job.slot_limit === null) return "รับไม่จำกัด";
    if (isFull) return "เต็มแล้ว";
    return `เหลือ ${job.slots_left}`;
  };

  return (
    <div
      className="card flex flex-col p-5"
      style={{ opacity: disabled ? 0.55 : 1 }}
    >
      <div className="flex items-start justify-between gap-2">
        <h3 className="font-display text-lg font-semibold">{job.title}</h3>
        {!job.is_open && (
          <span className="pill" style={{ color: "var(--cancelled)", background: "#6b728014" }}>
            ปิด
          </span>
        )}
      </div>

      {job.description && (
        <p className="mt-2 flex-1 text-sm text-ink-soft line-clamp-3">
          {job.description}
        </p>
      )}

      <div className="mt-4 flex items-end justify-between">
        <div>
          <div className="mono text-xl font-medium">{formatBaht(job.price_satang)}</div>
          <div className="text-sm text-ink-soft">{slotText()}</div>
        </div>
        {disabled ? (
          <button className="btn btn-primary" disabled>
            {isFull ? "เต็มแล้ว" : "ปิดรับ"}
          </button>
        ) : (
          <Link to={`/job/${job.id}`} className="btn btn-primary">
            สั่งงาน
          </Link>
        )}
      </div>
    </div>
  );
}
