"use client";

import React, { useState } from "react";
import { formatMoney } from "@/lib/api";

interface SeriesPoint {
  label: string;
  current_revenue: number;
  previous_revenue: number;
  current_profit: number;
  previous_profit: number;
}

export default function ComparisonChart({
  series,
  currency,
}: {
  series: SeriesPoint[];
  currency: string;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [viewMode, setViewMode] = useState<"combo" | "lines">("combo");

  if (!series || series.length === 0) {
    return (
      <div className="h-64 flex items-center justify-center text-slate-400 text-sm">
        No sales data for this period yet.
      </div>
    );
  }

  const width = 820;
  const height = 260;
  const padL = 56;
  const padR = 20;
  const padT = 22;
  const padB = 34;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const maxVal =
    Math.max(
      10,
      ...series.map((s) => Math.max(s.current_revenue, s.previous_revenue, s.current_profit))
    ) * 1.12;

  const slotW = plotW / Math.max(series.length, 1);
  const xCenter = (i: number) => padL + slotW * i + slotW / 2;
  const yFor = (v: number) => padT + plotH - (v / maxVal) * plotH;

  const prevRevPath = series
    .map((s, i) => `${i === 0 ? "M" : "L"}${xCenter(i).toFixed(1)},${yFor(s.previous_revenue).toFixed(1)}`)
    .join(" ");

  const curRevPath = series
    .map((s, i) => `${i === 0 ? "M" : "L"}${xCenter(i).toFixed(1)},${yFor(s.current_revenue).toFixed(1)}`)
    .join(" ");

  const curProfPath = series
    .map((s, i) => `${i === 0 ? "M" : "L"}${xCenter(i).toFixed(1)},${yFor(s.current_profit).toFixed(1)}`)
    .join(" ");

  const yTicks = [0, 0.25, 0.5, 0.75, 1];
  const labelStep = Math.max(1, Math.ceil(series.length / 10));
  const barW = Math.min(18, Math.max(4, slotW * 0.32));

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="flex flex-wrap items-center gap-4 text-xs">
          <span className="flex items-center gap-1.5 font-medium text-slate-700">
            <span className="w-3 h-3 rounded-sm bg-indigo-600 inline-block" />
            Current Revenue
          </span>
          <span className="flex items-center gap-1.5 font-medium text-slate-700">
            <span className="w-3 h-3 rounded-sm bg-emerald-500 inline-block" />
            Gross Profit
          </span>
          <span className="flex items-center gap-1.5 font-medium text-slate-500">
            <span className="w-4 h-0.5 border-b-2 border-dashed border-amber-500 inline-block" />
            Previous Period Revenue
          </span>
        </div>

        <div className="inline-flex rounded-lg bg-slate-100 p-0.5 text-xs font-medium">
          <button
            onClick={() => setViewMode("combo")}
            className={`px-3 py-1 rounded-md transition ${
              viewMode === "combo" ? "bg-white text-slate-900 shadow-sm" : "text-slate-600"
            }`}
          >
            Combo (Bars + Trend)
          </button>
          <button
            onClick={() => setViewMode("lines")}
            className={`px-3 py-1 rounded-md transition ${
              viewMode === "lines" ? "bg-white text-slate-900 shadow-sm" : "text-slate-600"
            }`}
          >
            Trend Lines
          </button>
        </div>
      </div>

      <div className="relative w-full overflow-x-auto">
        <svg viewBox={`0 0 ${width} ${height}`} className="w-full min-w-[480px] h-64 select-none">
          {yTicks.map((t) => {
            const y = padT + plotH * (1 - t);
            const val = Math.round(maxVal * t);
            return (
              <g key={t}>
                <line x1={padL} y1={y} x2={width - padR} y2={y} stroke="#e2e8f0" strokeDasharray="3 3" />
                <text x={padL - 8} y={y + 4} textAnchor="end" className="fill-slate-400 text-[10px]">
                  {val >= 1000 ? `${(val / 1000).toFixed(1)}k` : val}
                </text>
              </g>
            );
          })}

          {viewMode === "combo" ? (
            series.map((s, i) => {
              const cx = xCenter(i);
              const revY = yFor(s.current_revenue);
              const profY = yFor(s.current_profit);
              const baseY = padT + plotH;
              const isHover = hoverIdx === i;
              return (
                <g key={`bars-${i}`}>
                  <rect
                    x={cx - barW - 1}
                    y={revY}
                    width={barW}
                    height={Math.max(1, baseY - revY)}
                    rx="3"
                    fill={isHover ? "#4338ca" : "#4f46e5"}
                    opacity={isHover ? 1 : 0.9}
                  />
                  <rect
                    x={cx + 1}
                    y={profY}
                    width={barW}
                    height={Math.max(1, baseY - profY)}
                    rx="3"
                    fill={isHover ? "#059669" : "#10b981"}
                    opacity={isHover ? 1 : 0.9}
                  />
                </g>
              );
            })
          ) : (
            <>
              <path d={curRevPath} fill="none" stroke="#4f46e5" strokeWidth="2.5" strokeLinecap="round" />
              <path d={curProfPath} fill="none" stroke="#10b981" strokeWidth="2.5" strokeLinecap="round" />
            </>
          )}

          {/* Overlaid Previous Period Revenue Dashed Line */}
          <path d={prevRevPath} fill="none" stroke="#f59e0b" strokeWidth="2" strokeDasharray="5 4" />

          {series.map((s, i) => {
            const cx = xCenter(i);
            const showLabel = i % labelStep === 0 || i === series.length - 1;
            return (
              <g key={`interact-${i}`}>
                {showLabel && (
                  <text x={cx} y={height - 10} textAnchor="middle" className="fill-slate-400 text-[10px]">
                    {s.label}
                  </text>
                )}
                <rect
                  x={padL + slotW * i}
                  y={padT}
                  width={slotW}
                  height={plotH}
                  fill="transparent"
                  onMouseEnter={() => setHoverIdx(i)}
                  onMouseLeave={() => setHoverIdx(null)}
                />
                {hoverIdx === i && (
                  <>
                    <circle cx={cx} cy={yFor(s.previous_revenue)} r="4" fill="#f59e0b" stroke="#fff" strokeWidth="1.5" />
                    {viewMode === "lines" && (
                      <>
                        <circle cx={cx} cy={yFor(s.current_revenue)} r="4.5" fill="#4f46e5" stroke="#fff" strokeWidth="2" />
                        <circle cx={cx} cy={yFor(s.current_profit)} r="4.5" fill="#10b981" stroke="#fff" strokeWidth="2" />
                      </>
                    )}
                  </>
                )}
              </g>
            );
          })}
        </svg>

        {hoverIdx !== null && series[hoverIdx] && (
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-900 text-white px-4 py-2.5 text-xs">
            <span className="font-semibold">{series[hoverIdx].label}</span>
            <div className="flex flex-wrap items-center gap-4 tabular-nums">
              <span>
                Revenue: <strong className="text-indigo-300">{formatMoney(series[hoverIdx].current_revenue, currency)}</strong>
              </span>
              <span>
                Profit: <strong className="text-emerald-300">{formatMoney(series[hoverIdx].current_profit, currency)}</strong>
              </span>
              <span>
                Prev Period: <strong className="text-amber-300">{formatMoney(series[hoverIdx].previous_revenue, currency)}</strong>
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
