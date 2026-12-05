"use client";
import { useEffect, useRef, useState } from "react";
import { Icon } from "./Icon";
import { gsap, prefersReducedMotion } from "./motion";
import { imageSrc } from "@/lib/activities";

export type ProvKind = "measured" | "self" | "compare" | "model" | "plan" | "synthetic";
const PROV_TEXT: Record<ProvKind, string> = {
  measured: "Measured",
  self: "You reported",
  compare: "Your history",
  model: "Model",
  plan: "Planning suggestion",
  synthetic: "Synthetic demo",
};
export function Prov({ kind, children }: { kind: ProvKind; children?: React.ReactNode }) {
  return <span className={`prov prov-${kind}`}>{children ?? PROV_TEXT[kind]}</span>;
}

/** Activity photo with loading state, error fallback, responsive sizes. Illustrative stock imagery only. */
export function ActivityImage({ name, alt, ratio = "3 / 2", sizes = "(max-width: 860px) 100vw, 480px", className = "", hover = false, priority = false }: { name: string; alt: string; ratio?: string; sizes?: string; className?: string; hover?: boolean; priority?: boolean }) {
  const [state, setState] = useState<"loading" | "ok" | "error">("loading");
  const ref = useRef<HTMLImageElement>(null);
  useEffect(() => {
    if (ref.current?.complete && ref.current.naturalWidth > 0) setState("ok");
  }, []);
  return (
    <div className={`media ${hover ? "media-hover" : ""} ${className}`} style={{ aspectRatio: ratio }} data-loaded={state === "ok"}>
      {state === "loading" && <div className="skeleton" style={{ position: "absolute", inset: 0 }} aria-hidden />}
      {state !== "error" ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          ref={ref}
          src={imageSrc(name, "lg")}
          srcSet={`${imageSrc(name, "sm")} 640w, ${imageSrc(name, "lg")} 1600w`}
          sizes={sizes}
          alt={alt}
          loading={priority ? "eager" : "lazy"}
          decoding="async"
          onLoad={() => setState("ok")}
          onError={() => setState("error")}
        />
      ) : (
        <div className="media-fallback" role="img" aria-label={alt}>
          <Icon name="image" />
          <span>Image unavailable</span>
        </div>
      )}
    </div>
  );
}

/** Accessible side drawer: Esc closes, focus moves in and is restored, GSAP slide unless reduced motion. */
export function Drawer({ open, onClose, title, children, labelledBy }: { open: boolean; onClose: () => void; title: React.ReactNode; children: React.ReactNode; labelledBy?: string }) {
  const panel = useRef<HTMLDivElement>(null);
  const scrim = useRef<HTMLDivElement>(null);
  const restore = useRef<HTMLElement | null>(null);
  const id = labelledBy ?? "drawer-title";
  useEffect(() => {
    if (!open) return;
    restore.current = document.activeElement as HTMLElement;
    const p = panel.current!;
    if (!prefersReducedMotion()) {
      gsap.fromTo(p, { xPercent: 100 }, { xPercent: 0, duration: 0.42, ease: "expo.out" });
      gsap.fromTo(scrim.current, { opacity: 0 }, { opacity: 1, duration: 0.25 });
    }
    p.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "Tab") {
        const f = p.querySelectorAll<HTMLElement>('a[href],button:not([disabled]),input,select,textarea,[tabindex]:not([tabindex="-1"])');
        if (!f.length) return;
        const first = f[0], last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
      gsap.killTweensOf([p, scrim.current]);
      restore.current?.focus?.();
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <>
      <div ref={scrim} className="scrim" onClick={onClose} aria-hidden />
      <div ref={panel} className="drawer" role="dialog" aria-modal="true" aria-labelledby={id} tabIndex={-1}>
        <div className="drawer-head">
          <div id={id}>{title}</div>
          <button className="btn btn-ghost icon-btn" onClick={onClose} aria-label="Close">
            <Icon name="close" />
          </button>
        </div>
        {children}
      </div>
    </>
  );
}

export function Notice({ tone = "default", icon = "info", children }: { tone?: "default" | "warn" | "bad"; icon?: string; children: React.ReactNode }) {
  return (
    <div className={`notice ${tone !== "default" ? `notice-${tone}` : ""}`} role={tone === "bad" ? "alert" : undefined}>
      <Icon name={icon} size={18} />
      <div>{children}</div>
    </div>
  );
}

export function Slider({ id, label, value, onChange, low, high }: { id: string; label: string; value: number; onChange: (v: number) => void; low: string; high: string }) {
  return (
    <div className="field">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
        <label htmlFor={id} className="label">{label}</label>
        <span className="num" style={{ fontFamily: "var(--f-display)", fontSize: "1.6rem", fontWeight: 800, lineHeight: 1 }} aria-hidden>
          {value}<span className="muted" style={{ fontSize: "0.9rem" }}>/10</span>
        </span>
      </div>
      <input id={id} type="range" min={0} max={10} step={1} value={value} onChange={(e) => onChange(Number(e.target.value))} className="range" aria-valuetext={`${value} out of 10`} />
      <div className="hint" style={{ display: "flex", justifyContent: "space-between" }}><span>0 · {low}</span><span>10 · {high}</span></div>
    </div>
  );
}

export function TimeInput({ id, label, minutes, onChange, hint }: { id: string; label: string; minutes: number; onChange: (m: number) => void; hint?: string }) {
  const m = ((minutes % 1440) + 1440) % 1440;
  const v = `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input id={id} type="time" className="input num" value={v} step={300} onChange={(e) => {
        const [h, mm] = e.target.value.split(":").map(Number);
        if (Number.isFinite(h) && Number.isFinite(mm)) onChange(h * 60 + mm);
      }} />
      {hint && <span className="hint">{hint}</span>}
    </div>
  );
}
