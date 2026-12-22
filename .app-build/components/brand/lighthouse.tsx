"use client";

import { useState } from "react";
import { Pause, Play } from "lucide-react";

/**
 * Supporting illustration (HELM-DESIGN.md §5): lighthouse, horizon, waves. Not a logo.
 * The beam sweeps slowly (10s, eased). It is static under prefers-reduced-motion and can be paused.
 */
export function Lighthouse({ className = "", animated = true, fill = false }: { className?: string; animated?: boolean; fill?: boolean }) {
  const [paused, setPaused] = useState(false);
  return (
    <div className={`relative bg-[#EAF2FC] ${className}`}>
      <svg viewBox="0 0 400 300" preserveAspectRatio={fill ? "xMidYMax meet" : "xMidYMid meet"} className="h-full w-full" role="img" aria-label="Lighthouse at sunrise">
        <defs>
          <clipPath id="lh-sky"><rect width="400" height="300" /></clipPath>
        </defs>
        <g clipPath="url(#lh-sky)">
          <rect x="-400" y="-300" width="1200" height="900" fill="#EAF2FC" />
          <circle cx="300" cy="196" r="34" fill="#F2C744" />
          {/* Beam */}
          <g className={animated ? "helm-beam" : undefined} style={{ transformOrigin: "214px 98px", animationPlayState: paused ? "paused" : "running" }}>
            <path d="M214 98 L400 52 L400 150 Z" fill="#F2C744" opacity="0.35" />
          </g>
          {/* Rock */}
          <path d="M150 214 C165 186 196 176 222 180 C246 184 262 198 272 214 Z" fill="#0B2436" />
          {/* Tower */}
          <path d="M202 108 L226 108 L232 190 L196 190 Z" fill="#FFFFFF" stroke="#0B2436" strokeWidth="3" strokeLinejoin="round" />
          <path d="M199 140 L229 140 L230.4 156 L197.6 156 Z" fill="#0B2436" />
          <rect x="198" y="102" width="32" height="7" rx="2" fill="#0B2436" />
          <rect x="204" y="86" width="20" height="16" rx="2" fill="#F2C744" stroke="#0B2436" strokeWidth="3" />
          <path d="M200 87 L214 74 L228 87 Z" fill="#0B2436" />
          {/* Waves */}
          <path d="M0 206 C50 196 90 214 140 206 C190 198 230 214 280 206 C330 198 370 212 400 204 L400 300 L0 300 Z" fill="#5AA7E8" />
          <path d="M0 232 C60 218 110 242 170 230 C230 218 280 244 340 230 C365 224 385 226 400 230 L400 300 L0 300 Z" fill="#2474C6" />
          <path d="M0 262 C70 250 130 272 200 262 C270 252 330 272 400 260 L400 300 L0 300 Z" fill="#0B2436" opacity="0.9" />
        </g>
      </svg>
      {animated && (
        <button type="button" onClick={() => setPaused((p) => !p)} aria-label={paused ? "Play animation" : "Pause animation"}
          className="absolute bottom-3 right-3 grid size-9 place-items-center rounded-full bg-white/80 text-navy shadow-sm backdrop-blur hover:bg-white motion-reduce:hidden">
          {paused ? <Play className="size-4" aria-hidden="true" /> : <Pause className="size-4" aria-hidden="true" />}
        </button>
      )}
    </div>
  );
}
