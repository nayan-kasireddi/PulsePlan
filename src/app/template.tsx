"use client";
import { useRef } from "react";
import { gsap, useGSAP } from "@/components/motion";

/** Page transition: re-mounts per navigation; a short rise + fade, skipped for reduced motion. */
export default function Template({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useGSAP(() => {
    const mm = gsap.matchMedia();
    mm.add("(prefers-reduced-motion: no-preference)", () => {
      gsap.from(ref.current, { opacity: 0, y: 10, duration: 0.4, ease: "expo.out", clearProps: "all" });
    });
    return () => mm.revert();
  }, { scope: ref });
  return <div ref={ref}>{children}</div>;
}
