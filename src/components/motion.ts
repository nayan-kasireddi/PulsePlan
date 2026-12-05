"use client";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { useEffect, useState } from "react";

gsap.registerPlugin(useGSAP);
gsap.defaults({ ease: "expo.out", duration: 0.45 });

export { gsap, useGSAP };

export const REDUCED = "(prefers-reduced-motion: reduce)";

export function prefersReducedMotion() {
  return typeof window !== "undefined" && window.matchMedia(REDUCED).matches;
}

export function useReducedMotion() {
  const [r, setR] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia(REDUCED);
    setR(mq.matches);
    const on = () => setR(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return r;
}

/** Staggered reveal for [data-reveal] children of a scope. Content is visible by default; motion only enhances. */
export function useReveal(scope: React.RefObject<HTMLElement | null>, deps: unknown[] = []) {
  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add("(prefers-reduced-motion: no-preference)", () => {
        gsap.from("[data-reveal]", { opacity: 0, y: 14, duration: 0.55, stagger: 0.05, clearProps: "opacity,transform" });
      });
      return () => mm.revert();
    },
    { scope, dependencies: deps },
  );
}
