"use client";
import { useEffect, useRef } from "react";
import { gsap, prefersReducedMotion, useGSAP } from "./motion";

/** Number that counts up from 0 when it mounts or changes. Text is always the final value for AT. */
export function CountUp({ value, decimals = 0, format, className }: { value: number; decimals?: number; format?: (n: number) => string; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const fmt = format ?? ((n: number) => n.toFixed(decimals));
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (prefersReducedMotion()) { el.textContent = fmt(value); return; }
    const o = { v: 0 };
    const t = gsap.to(o, { v: value, duration: 1.1, ease: "power3.out", onUpdate: () => { el.textContent = fmt(o.v); } });
    return () => { t.kill(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return <span ref={ref} className={className} aria-label={fmt(value)}>{fmt(value)}</span>;
}

/** Slow-drifting warm light behind the whole app; static when reduced motion is preferred. */
export function Ambient() {
  const root = useRef<HTMLDivElement>(null);
  useGSAP(() => {
    const mm = gsap.matchMedia();
    mm.add("(prefers-reduced-motion: no-preference)", () => {
      gsap.utils.toArray<HTMLElement>(".orb").forEach((o, i) => {
        gsap.to(o, { xPercent: gsap.utils.random(-18, 18), yPercent: gsap.utils.random(-14, 14), scale: gsap.utils.random(0.9, 1.15), duration: 14 + i * 4, ease: "sine.inOut", repeat: -1, yoyo: true });
      });
    });
    return () => mm.revert();
  }, { scope: root });
  return (
    <div className="ambient" ref={root} aria-hidden>
      <div className="orb orb-1" />
      <div className="orb orb-2" />
      <div className="orb orb-3" />
      <div className="grain" />
    </div>
  );
}

/** Gentle float + tilt toward the pointer (desktop only). */
export function useFloat(ref: React.RefObject<HTMLElement | null>, amount = 10) {
  useGSAP(() => {
    const el = ref.current;
    if (!el) return;
    const mm = gsap.matchMedia();
    mm.add("(prefers-reduced-motion: no-preference)", () => {
      gsap.to(el, { y: -amount, duration: 3.2, ease: "sine.inOut", repeat: -1, yoyo: true });
    });
    mm.add("(prefers-reduced-motion: no-preference) and (pointer: fine)", () => {
      const rx = gsap.quickTo(el, "rotationY", { duration: 0.8, ease: "power3.out" });
      const ry = gsap.quickTo(el, "rotationX", { duration: 0.8, ease: "power3.out" });
      const onMove = (e: PointerEvent) => {
        rx(((e.clientX / window.innerWidth) - 0.5) * 16);
        ry(-((e.clientY / window.innerHeight) - 0.5) * 10);
      };
      window.addEventListener("pointermove", onMove);
      return () => window.removeEventListener("pointermove", onMove);
    });
    return () => mm.revert();
  }, { dependencies: [] });
}

/** Animated logo: tile pops, the pulse line draws, the moon rises. */
export function useLogoDraw(ref: React.RefObject<HTMLElement | null>, deps: unknown[] = []) {
  useGSAP(() => {
    const el = ref.current;
    if (!el) return;
    const mm = gsap.matchMedia();
    mm.add("(prefers-reduced-motion: no-preference)", () => {
      const path = el.querySelector<SVGPathElement>(".pulse-path");
      const len = path?.getTotalLength() ?? 80;
      const tl = gsap.timeline({ delay: 0.15 });
      tl.from(el.querySelector(".lg-tile"), { scale: 0.6, opacity: 0, transformOrigin: "50% 50%", duration: 0.7, ease: "back.out(1.7)" });
      if (path) tl.fromTo(path, { strokeDasharray: len, strokeDashoffset: len }, { strokeDashoffset: 0, duration: 0.9, ease: "power2.inOut" }, "-=0.3");
      tl.from(el.querySelector(".lg-moon"), { y: 10, opacity: 0, rotate: -40, transformOrigin: "50% 50%", duration: 0.8, ease: "expo.out" }, "-=0.4");
    });
    return () => mm.revert();
  }, { dependencies: deps });
}
