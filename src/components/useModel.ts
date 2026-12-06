"use client";
import { useEffect, useState } from "react";
import type { ReadinessPrediction, TodayCondition } from "@/lib/types";

export type ModelReply = ReadinessPrediction & { condition: TodayCondition | null };

export function useReadinessModel(key: string) {
  const [p, setP] = useState<ModelReply | null>(null);
  const [err, setErr] = useState(false);
  useEffect(() => {
    let live = true;
    fetch("/api/model/readiness", { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => live && setP(j))
      .catch(() => live && setErr(true));
    return () => { live = false; };
  }, [key]);
  return { prediction: p, error: err, loading: !p && !err };
}
