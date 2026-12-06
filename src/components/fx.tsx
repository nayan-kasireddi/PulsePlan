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

export const TAGLINE = "Planner backed by your biometrics";

/** The product line, word for word, with a slow orange shimmer. */
export function Tagline({ size = "md", className = "" }: { size?: "sm" | "md" | "lg"; className?: string }) {
  return (
    <p className={`tagline tagline-${size} ${className}`}>
      <span className="tagline-dot" aria-hidden />
      <span className="tagline-text">{TAGLINE}</span>
    </p>
  );
}

/** Endless band of large outlined type. Pauses on hover; static for reduced motion. */
export function Marquee({ text = TAGLINE, repeat = 4 }: { text?: string; repeat?: number }) {
  const track = useRef<HTMLDivElement>(null);
  useGSAP(() => {
    const el = track.current;
    if (!el) return;
    const mm = gsap.matchMedia();
    mm.add("(prefers-reduced-motion: no-preference)", () => {
      const t = gsap.to(el, { xPercent: -50, duration: 28, ease: "none", repeat: -1 });
      const slow = () => gsap.to(t, { timeScale: 0.2, duration: 0.6 });
      const fast = () => gsap.to(t, { timeScale: 1, duration: 0.6 });
      el.addEventListener("pointerenter", slow);
      el.addEventListener("pointerleave", fast);
      return () => { el.removeEventListener("pointerenter", slow); el.removeEventListener("pointerleave", fast); };
    });
    return () => mm.revert();
  }, { dependencies: [] });
  const items = Array.from({ length: repeat * 2 }, (_, i) => i);
  return (
    <div className="marquee" aria-label={text} role="img">
      <div className="marquee-track" ref={track} aria-hidden>
        {items.map((i) => (
          <span key={i} className={i % 2 ? "mq-outline" : "mq-solid"}>{text}<i className="mq-star">✦</i></span>
        ))}
      </div>
    </div>
  );
}

/**
 * App-wide pointer spotlight: cards and tiles get --mx/--my so CSS can paint an orange glow
 * under the cursor, and .magnetic buttons drift toward the pointer. Fine pointers only.
 */
export function usePointerFx() {
  useEffect(() => {
    if (prefersReducedMotion() || !window.matchMedia("(pointer: fine)").matches) return;
    let raf = 0;
    let last: PointerEvent | null = null;
    const apply = () => {
      raf = 0;
      const e = last;
      if (!e) return;
      const t = (e.target as Element | null)?.closest?.(".card, .tile, .vital, .sb-item, .sg-card, .ci-card") as HTMLElement | null;
      if (t) {
        const r = t.getBoundingClientRect();
        t.style.setProperty("--mx", `${e.clientX - r.left}px`);
        t.style.setProperty("--my", `${e.clientY - r.top}px`);
      }
    };
    const onMove = (e: PointerEvent) => { last = e; if (!raf) raf = requestAnimationFrame(apply); };
    window.addEventListener("pointermove", onMove, { passive: true });

    const mags = new WeakMap<HTMLElement, { x: (v: number) => void; y: (v: number) => void }>();
    const onMag = (e: PointerEvent) => {
      const b = (e.target as Element | null)?.closest?.(".magnetic") as HTMLElement | null;
      if (!b) return;
      let q = mags.get(b);
      if (!q) { q = { x: gsap.quickTo(b, "x", { duration: 0.5, ease: "power3.out" }), y: gsap.quickTo(b, "y", { duration: 0.5, ease: "power3.out" }) }; mags.set(b, q); }
      const r = b.getBoundingClientRect();
      q.x((e.clientX - (r.left + r.width / 2)) * 0.25);
      q.y((e.clientY - (r.top + r.height / 2)) * 0.35);
    };
    const onLeave = (e: PointerEvent) => {
      const b = (e.target as Element | null)?.closest?.(".magnetic") as HTMLElement | null;
      if (b && !b.contains(e.relatedTarget as Node | null)) gsap.to(b, { x: 0, y: 0, duration: 0.7, ease: "elastic.out(1, 0.4)" });
    };
    document.addEventListener("pointermove", onMag, { passive: true });
    document.addEventListener("pointerout", onLeave, { passive: true });
    return () => {
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointermove", onMag);
      document.removeEventListener("pointerout", onLeave);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);
}

/**
 * Premium product stage for the Sensor Bio band: levitates over a breathing floor shadow,
 * turns on a slow turntable (CSS 3D with stacked depth layers for thickness), catches a
 * light sweep masked to its silhouette, tilts toward the pointer, and sheds orange sparks.
 * Everything is static when reduced motion is preferred.
 */
export function BandShowcase({ size = 260, chip, className = "" }: { size?: number; chip?: React.ReactNode; className?: string }) {
  const root = useRef<HTMLDivElement>(null);
  useGSAP(() => {
    const r = root.current;
    if (!r) return;
    const q = gsap.utils.selector(r);
    const mm = gsap.matchMedia();
    mm.add("(prefers-reduced-motion: no-preference)", () => {
      const intro = gsap.timeline();
      intro.from(q(".sc-spin"), { rotationY: -110, scale: 0.55, opacity: 0, duration: 1.6, ease: "expo.out" })
        .from(q(".sc-ring"), { scale: 0.3, opacity: 0, stagger: 0.12, duration: 1.2, ease: "expo.out" }, 0.1)
        .from(q(".sc-shadow"), { scaleX: 0.2, opacity: 0, duration: 1.2 }, 0.2)
        .from(q(".sc-chip"), { y: 20, opacity: 0, duration: 0.8, ease: "back.out(1.8)" }, 0.8);
      // turntable: a slow, continuous back-and-forth turn
      gsap.fromTo(q(".sc-spin"), { rotationY: -34 }, { rotationY: 34, duration: 6.5, ease: "sine.inOut", repeat: -1, yoyo: true, delay: 1.2 });
      // levitation with a shadow that breathes in sync
      const lev = gsap.timeline({ repeat: -1, yoyo: true, defaults: { duration: 2.8, ease: "sine.inOut" } });
      lev.to(q(".sc-float"), { y: -22 }, 0).to(q(".sc-shadow"), { scaleX: 0.72, opacity: 0.35 }, 0);
      // light sweep across the band
      gsap.fromTo(q(".sc-sheen"), { backgroundPosition: "-160% 0" }, { backgroundPosition: "260% 0", duration: 3.4, ease: "power2.inOut", repeat: -1, repeatDelay: 1.6, delay: 1.4 });
      // orbit rings
      q(".sc-ring").forEach((el, i) => gsap.to(el, { rotationZ: i % 2 ? -360 : 360, duration: 16 + i * 7, ease: "none", repeat: -1 }));
      gsap.to(q(".sc-halo"), { scale: 1.12, opacity: 0.85, duration: 2.8, ease: "sine.inOut", repeat: -1, yoyo: true });
      // rising sparks
      q(".sc-spark").forEach((el, i) => {
        gsap.set(el, { xPercent: -50, x: gsap.utils.random(-size * 0.45, size * 0.45), y: 0, opacity: 0, scale: gsap.utils.random(0.5, 1.2) });
        gsap.timeline({ repeat: -1, delay: i * 0.55, repeatDelay: gsap.utils.random(0.2, 1.4) })
          .to(el, { opacity: 1, duration: 0.4 })
          .to(el, { y: -size * gsap.utils.random(0.8, 1.3), x: `+=${gsap.utils.random(-30, 30)}`, duration: gsap.utils.random(2.6, 4), ease: "sine.out" }, 0)
          .to(el, { opacity: 0, duration: 1 }, ">-1");
      });
    });
    mm.add("(prefers-reduced-motion: no-preference) and (pointer: fine)", () => {
      const tilt = q(".sc-tilt")[0];
      const rx = gsap.quickTo(tilt, "rotationX", { duration: 0.9, ease: "power3.out" });
      const ry = gsap.quickTo(tilt, "rotationY", { duration: 0.9, ease: "power3.out" });
      const onMove = (e: PointerEvent) => {
        const b = r.getBoundingClientRect();
        const nx = (e.clientX - (b.left + b.width / 2)) / window.innerWidth;
        const ny = (e.clientY - (b.top + b.height / 2)) / window.innerHeight;
        ry(gsap.utils.clamp(-22, 22, nx * 40));
        rx(gsap.utils.clamp(-14, 14, -ny * 26));
      };
      window.addEventListener("pointermove", onMove);
      return () => window.removeEventListener("pointermove", onMove);
    });
    return () => mm.revert();
  }, { scope: root, dependencies: [size] });
  return (
    <div ref={root} className={`showcase ${className}`} style={{ "--sc": `${size}px` } as React.CSSProperties} aria-hidden>
      <div className="sc-halo" />
      <div className="sc-rings">
        <i className="sc-ring" /><i className="sc-ring" /><i className="sc-ring" />
      </div>
      <div className="sc-sparks">{Array.from({ length: 9 }, (_, i) => <i key={i} className="sc-spark" />)}</div>
      <div className="sc-shadow" />
      <div className="sc-tilt">
        <div className="sc-float">
          <div className="sc-spin">
            <img className="sc-depth" style={{ transform: "translateZ(-9px)" }} src="/images/brand/band.webp" alt="" width={404} height={618} />
            <img className="sc-depth" style={{ transform: "translateZ(-6px)" }} src="/images/brand/band.webp" alt="" width={404} height={618} />
            <img className="sc-depth" style={{ transform: "translateZ(-3px)" }} src="/images/brand/band.webp" alt="" width={404} height={618} />
            <img className="sc-face" src="/images/brand/band.webp" alt="" width={404} height={618} fetchPriority="high" />
            <span className="sc-sheen" />
          </div>
        </div>
      </div>
      {chip && <span className="sc-chip">{chip}</span>}
    </div>
  );
}

/** Splits a heading into masked words that rise in sequence. */
export function SplitWords({ text, className = "" }: { text: string; className?: string }) {
  return (
    <span className={`split ${className}`} aria-label={text}>
      {text.split(" ").map((w, i) => (
        <span key={i} className="mask" aria-hidden><span className="w">{w}</span>{" "}</span>
      ))}
    </span>
  );
}
