import { useQuery } from "@tanstack/react-query";
import { api } from "../api/client";
import JobCard from "../components/JobCard";
import { PublicHeader, Skeleton } from "../components/ui";

export default function Home() {
  const settings = useQuery({ queryKey: ["public-settings"], queryFn: api.publicSettings });
  const jobs = useQuery({ queryKey: ["jobs"], queryFn: api.listJobs });

  const siteName = settings.data?.site_name ?? "รับทำงาน";

  return (
    <div className="min-h-screen">
      <PublicHeader siteName={siteName} />

      <main className="mx-auto max-w-page px-4 py-8">
        <section className="mb-8">
          <h1 className="font-display text-2xl font-bold sm:text-3xl">รับทำงาน</h1>
          <p className="mt-1 text-ink-soft">เลือกงาน กรอกข้อมูล จ่ายเงิน แล้วรอรับ</p>
          {settings.data?.announcement && (
            <div
              className="mt-4 rounded-card border px-4 py-3 text-sm"
              style={{ borderColor: "var(--brand)", background: "var(--brand-soft)" }}
            >
              {settings.data.announcement}
            </div>
          )}
        </section>

        <section>
          {jobs.isLoading ? (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} className="h-48" />
              ))}
            </div>
          ) : jobs.isError ? (
            <p className="text-ink-soft">โหลดรายการงานไม่สำเร็จ กรุณารีเฟรชหน้าอีกครั้ง</p>
          ) : jobs.data && jobs.data.jobs.length > 0 ? (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {jobs.data.jobs.map((job) => (
                <JobCard key={job.id} job={job} />
              ))}
            </div>
          ) : (
            <div className="card p-8 text-center text-ink-soft">
              ยังไม่มีงานเปิดรับตอนนี้ กลับมาดูใหม่อีกครั้ง
            </div>
          )}
        </section>

        <section className="mt-12 border-t pt-6" style={{ borderColor: "var(--line)" }}>
          <h2 className="font-display text-lg font-semibold">วิธีสั่ง</h2>
          <ol className="mt-3 grid gap-3 text-sm sm:grid-cols-3">
            <li className="card p-4"><span className="mono text-brand">1</span> เลือกงาน</li>
            <li className="card p-4"><span className="mono text-brand">2</span> กรอกข้อมูล</li>
            <li className="card p-4"><span className="mono text-brand">3</span> สแกนจ่าย + อัปสลิป</li>
          </ol>
        </section>
      </main>
    </div>
  );
}
