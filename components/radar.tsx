"use client";

import { smoothPath } from "@/lib/progress";

/**
 * A smooth radar (Overwell-style): the solid shape is now, the dashed one is before. Scores are 0-100.
 * Points further out mean moving toward; further in, moving away.
 */
export function Radar({ axes, now, before, size = 340, label }: {
  axes: string[];
  now: number[];
  before: number[];
  size?: number;
  label: string;
}) {
  // Room for the side labels, so the longest one ("Field & Function") never clips.
  const pad = Math.max(56, Math.max(...axes.map((a) => a.length)) * 9.5);
  const c = size / 2;
  const r = c - 6;
  const n = axes.length;
  const at = (i: number, v: number): [number, number] => {
    const a = (2 * Math.PI * i) / n;
    return [c + r * v * Math.sin(a), c - r * v * Math.cos(a)];
  };
  // A floor keeps a zero score from collapsing the curve into the center.
  const pts = (vals: number[]) => vals.map((v, i) => at(i, 0.12 + 0.88 * Math.max(0, Math.min(100, v)) / 100));
  const curve = (vals: number[]) => (n >= 3 ? smoothPath(pts(vals)) : "");
  return (
    <svg role="img" aria-label={label} viewBox={`${-pad} -28 ${size + 2 * pad} ${size + 56}`} className="mx-auto block h-auto w-full max-w-[36rem]">
      {[0.25, 0.5, 0.75, 1].map((k) => <circle key={k} cx={c} cy={c} r={r * k} fill="none" stroke="var(--line)" strokeOpacity={0.7} />)}
      {axes.map((name, i) => {
        const [x, y] = at(i, 1);
        const [lx, ly] = at(i, 1.1);
        const anchor = Math.abs(lx - c) < 2 ? "middle" : lx > c ? "start" : "end";
        return (
          <g key={name + i}>
            <line x1={c} y1={c} x2={x} y2={y} stroke="var(--line)" strokeOpacity={0.7} />
            <text x={lx} y={ly + (ly > c + 2 ? 14 : ly < c - 2 ? -4 : 5)} textAnchor={anchor} fontSize={17} fontWeight={650} fill="var(--navy)">{name}</text>
          </g>
        );
      })}
      {n >= 3 && <path d={curve(before)} fill="none" stroke="#9FB3C4" strokeWidth={2} strokeDasharray="5 4" />}
      {n >= 3 && <path d={curve(now)} fill="var(--primary)" fillOpacity={0.14} stroke="var(--navy)" strokeWidth={3} strokeLinejoin="round" />}
      {pts(now).map(([x, y], i) => <circle key={i} cx={x} cy={y} r={5} fill="var(--navy)" />)}
    </svg>
  );
}
