"use client";
import { useEffect, useRef, useState } from "react";
import type { ScheduledBlock } from "@/lib/types";
import { clockLabel } from "@/lib/time";
import { GRID } from "@/lib/scheduler";

export interface Column {
  key: string;
  title: string;
  aside?: React.ReactNode;
  blocks: ScheduledBlock[];
  conflictIds?: Set<string>;
  changedIds?: Set<string>;
  draggable?: boolean;
}

const PX = 1.3; // px per minute
const SLEEP_BAND = 64;

function lanes(blocks: ScheduledBlock[]) {
  // Greedy lane assignment so overlapping blocks (conflicts) stay visible side by side.
  const out = new Map<string, { lane: number; of: number }>();
  const sorted = [...blocks].sort((a, b) => a.start - b.start);
  const groups: ScheduledBlock[][] = [];
  let cur: ScheduledBlock[] = [];
  let end = -Infinity;
  for (const b of sorted) {
    if (b.start >= end && cur.length) { groups.push(cur); cur = []; }
    cur.push(b);
    end = Math.max(end, b.end);
  }
  if (cur.length) groups.push(cur);
  for (const g of groups) {
    const laneEnds: number[] = [];
    const assign: [string, number][] = [];
    for (const b of g) {
      let l = laneEnds.findIndex((e) => e <= b.start);
      if (l < 0) { l = laneEnds.length; laneEnds.push(0); }
      laneEnds[l] = b.end;
      assign.push([b.id, l]);
    }
    for (const [id, l] of assign) out.set(id, { lane: l, of: laneEnds.length });
  }
  return out;
}

export function Timeline({
  columns,
  rangeStart,
  inBed,
  wake,
  nowPos,
  onOpen,
  onMove,
}: {
  columns: Column[];
  rangeStart: number;
  inBed: number;
  wake: number;
  nowPos: number | null;
  onOpen: (refId: string) => void;
  onMove?: (refId: string, newStart: number) => void;
}) {
  const visibleEnd = Math.max(inBed, ...columns.flatMap((c) => c.blocks.filter((b) => b.kind !== "sleep").map((b) => b.end)));
  const start = Math.floor(rangeStart / 60) * 60;
  const height = (visibleEnd - start) * PX + SLEEP_BAND + 40;
  const y = (m: number) => 40 + (m - start) * PX;
  const hours: number[] = [];
  for (let h = start; h <= visibleEnd; h += 60) hours.push(h);

  const [drag, setDrag] = useState<{ id: string; startY: number; orig: number; pos: number } | null>(null);
  const dragRef = useRef(drag);
  dragRef.current = drag;

  useEffect(() => {
    if (!drag) return;
    const move = (e: PointerEvent) => {
      const d = dragRef.current!;
      const delta = (e.clientY - d.startY) / PX;
      setDrag({ ...d, pos: Math.round((d.orig + delta) / GRID) * GRID });
    };
    const up = () => {
      const d = dragRef.current!;
      if (d.pos !== d.orig) onMove?.(d.id, d.pos);
      setDrag(null);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up, { once: true });
    return () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); };
  }, [drag?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="tl-scroll">
      <div className={`tl ${columns.length > 1 ? "compare" : ""}`} style={{ height }}>
        <div className="tl-hours" aria-hidden>
          {hours.map((h) => (
            <div key={h} className="tl-hour" style={{ top: y(h) }}>{clockLabel(h).replace(":00", "")}</div>
          ))}
        </div>
        {columns.map((col) => {
          const lay = lanes(col.blocks.filter((b) => b.kind === "flexible" || b.kind === "fixed"));
          return (
            <div key={col.key} className="tl-col" role="list" aria-label={col.title}>
              <div className="tl-col-head"><span>{col.title}</span>{col.aside}</div>
              {hours.map((h) => <div key={h} className="tl-grid" style={{ top: y(h) }} aria-hidden />)}
              {nowPos != null && nowPos >= start && nowPos <= visibleEnd && <div className="tl-now" style={{ top: y(nowPos) }} aria-hidden />}
              {col.blocks.map((b) => {
                if (b.kind === "sleep") {
                  return (
                    <div key={b.id} role="listitem" className="blk blk-sleep" data-flip-id={`${col.key}-${b.id}`} style={{ top: y(b.start), height: SLEEP_BAND - 8 }}>
                      <span className="blk-title">Sleep opportunity</span>
                      <span className="blk-time">{clockLabel(b.start)} – {clockLabel(wake)} · selected target</span>
                    </div>
                  );
                }
                const isDrag = drag?.id === b.refId && b.kind === "flexible" && col.draggable;
                const s = isDrag ? drag!.pos : b.start;
                const e = s + (b.end - b.start);
                const h = Math.max(18, (e - s) * PX - 2);
                const l = lay.get(b.id);
                const style: React.CSSProperties = { top: y(s), height: h };
                if (l && l.of > 1) { style.left = `calc(6px + ${(l.lane / l.of) * 100}% - ${(l.lane / l.of) * 12}px)`; style.right = "auto"; style.width = `calc(${100 / l.of}% - 8px)`; }
                const cls = [
                  "blk",
                  `blk-${b.kind}`,
                  b.kind === "flexible" && b.intensity === "vigorous" ? "vig" : "",
                  col.conflictIds?.has(b.refId ?? "") && b.kind === "flexible" ? "blk-conflict" : "",
                  col.changedIds?.has(b.refId ?? "") && b.kind === "flexible" ? "blk-changed" : "",
                ].join(" ");
                const label = `${b.title}, ${clockLabel(s)} to ${clockLabel(e)}`;
                if (b.kind === "flexible") {
                  return (
                    <button
                      key={b.id}
                      role="listitem"
                      className={cls}
                      style={style}
                      data-flip-id={`${col.key}-${b.refId}`}
                      data-draggable={col.draggable ? "true" : undefined}
                      data-dragging={isDrag ? "true" : undefined}
                      aria-label={`${label}. ${col.draggable ? "Press Enter for details; Alt+Up or Alt+Down moves 15 minutes." : "Press Enter for details."}`}
                      onClick={() => !isDrag && onOpen(b.refId!)}
                      onKeyDown={(ev) => {
                        if (!col.draggable || !ev.altKey) return;
                        if (ev.key === "ArrowUp" || ev.key === "ArrowDown") {
                          ev.preventDefault();
                          onMove?.(b.refId!, b.start + (ev.key === "ArrowUp" ? -GRID : GRID));
                        }
                      }}
                      onPointerDown={(ev) => {
                        if (!col.draggable || ev.button !== 0) return;
                        const startY = ev.clientY;
                        const orig = b.start;
                        const t = setTimeout(() => setDrag({ id: b.refId!, startY, orig, pos: orig }), 120);
                        const cancel = () => clearTimeout(t);
                        window.addEventListener("pointerup", cancel, { once: true });
                      }}
                    >
                      {h > 44 ? (
                        <>
                          <span className="blk-title">{b.title}</span>
                          <span className="blk-time">{clockLabel(s)} – {clockLabel(e)}</span>
                        </>
                      ) : (
                        <span className="blk-title">{b.title} <span className="blk-time">· {clockLabel(s)}</span></span>
                      )}
                    </button>
                  );
                }
                return (
                  <div key={b.id} role="listitem" className={cls} style={style} aria-label={label} data-flip-id={`${col.key}-${b.id}`}>
                    <span className="blk-title">{b.kind === "buffer" ? b.title.split(" · ")[0] : b.title}</span>
                    {h > 44 && b.kind !== "buffer" && b.kind !== "recovery" && <span className="blk-time">{clockLabel(s)} – {clockLabel(e)}</span>}
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
}
