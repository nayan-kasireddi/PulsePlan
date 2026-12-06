"use client";
import { useRouter } from "next/navigation";
import { EveningForm } from "@/components/CheckIns";
import { formatDate } from "@/lib/time";
import { useApp } from "@/components/AppState";

/** Direct link to the evening check-in (also available as a sheet on Today). */
export default function EveningPage() {
  const { data, toast } = useApp();
  const router = useRouter();
  return (
    <div style={{ maxWidth: 640 }}>
      <h1 className="h1">Evening check-in</h1>
      <p className="muted" style={{ margin: "10px 0 28px" }}>{formatDate(data!.date, { weekday: "long", month: "long", day: "numeric" })} · 30 seconds</p>
      <EveningForm onDone={() => { toast({ title: "Evening check-in saved", body: "Sleep well." }); router.push("/today"); }} />
    </div>
  );
}
