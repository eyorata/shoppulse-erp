"use client";

import React, { useState } from "react";
import { formatMoney } from "@/lib/api";

export function GroupedRevenueProfitBars({
  series,
  currency,
}: {
  series: { label: string; current_revenue: number; current_profit: number }[];
  currency: string;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  if (!series || series.length === 0) {
    return <div className="h-52 flex items-center justify-center text-xs text-slate-400">No data yet.</div>;
  }

  const sliced = series.slice(-14); // Show up to 14 bars cleanly
  const maxVal = Math.max(10, ...sliced.map((s) => s.current_revenue)) * 1.1;

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-4 text-xs">
        <span className="flex items-center gap-1.5 font-medium text-slate-700">
          <span className="w-3 h-3 rounded-sm bg-indigo-600 inline-block" /> Revenue
        </span>
        <span className="flex items-center gap-1.5 font-medium text-slate-700">
          <span className="w-3 h-3 rounded-sm bg-emerald-500 inline-block" /> Gross Profit
        </span>
      </div>

      <div className="h-48 flex items-end gap-1.5 pt-4 border-b border-slate-200">
        {sliced.map((s, idx) => {
          const revH = Math.max(2, (s.current_revenue / maxVal) * 100);
          const profH = Math.max(2, (s.current_profit / maxVal) * 100);
          return (
            <div
              key={idx}
              onMouseEnter={() => setHoverIdx(idx)}
              onMouseLeave={() => setHoverIdx(null)}
              className="flex-1 h-full flex flex-col justify-end items-center group relative cursor-pointer"
            >
              <div className="w-full flex items-end justify-center gap-0.5 h-full">
                <div
                  style={{ height: `${revH}%` }}
                  className="w-1/2 max-w-[14px] bg-indigo-600 group-hover:bg-indigo-500 rounded-t transition-all"
                />
                <div
                  style={{ height: `${profH}%` }}
                  className="w-1/2 max-w-[14px] bg-emerald-500 group-hover:bg-emerald-400 rounded-t transition-all"
                />
              </div>
              <span className="text-[9px] text-slate-400 mt-1 truncate max-w-full">{s.label}</span>
            </div>
          );
        })}
      </div>

      {hoverIdx !== null && sliced[hoverIdx] && (
        <div className="flex items-center justify-between rounded-lg bg-slate-900 text-white px-3 py-1.5 text-xs">
          <span className="font-semibold">{sliced[hoverIdx].label}</span>
          <span className="tabular-nums">
            Rev: <strong className="text-indigo-300">{formatMoney(sliced[hoverIdx].current_revenue, currency)}</strong> • Profit:{" "}
            <strong className="text-emerald-300">{formatMoney(sliced[hoverIdx].current_profit, currency)}</strong>
          </span>
        </div>
      )}
    </div>
  );
}

export function VerticalBarChart({
  data,
  labelKey,
  valueKey,
  subKey,
  color = "bg-indigo-600",
  currency,
}: {
  data: any[];
  labelKey: string;
  valueKey: string;
  subKey?: string;
  color?: string;
  currency: string;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  if (!data || data.length === 0) {
    return <div className="h-44 flex items-center justify-center text-xs text-slate-400">No data yet.</div>;
  }
  const maxVal = Math.max(1, ...data.map((d) => Number(d[valueKey] || 0))) * 1.1;

  return (
    <div className="space-y-2">
      <div className="h-40 flex items-end gap-1.5 pt-3 border-b border-slate-200">
        {data.map((d, idx) => {
          const val = Number(d[valueKey] || 0);
          const pct = val > 0 ? Math.max(4, (val / maxVal) * 100) : 1;
          return (
            <div
              key={idx}
              onMouseEnter={() => setHoverIdx(idx)}
              onMouseLeave={() => setHoverIdx(null)}
              className="flex-1 h-full flex flex-col justify-end items-center cursor-pointer group"
            >
              <div
                style={{ height: `${pct}%` }}
                className={`w-full max-w-[26px] ${color} opacity-85 group-hover:opacity-100 rounded-t transition-all`}
              />
              <span className="text-[9px] text-slate-500 mt-1 truncate max-w-full">{d[labelKey]}</span>
            </div>
          );
        })}
      </div>
      {hoverIdx !== null && data[hoverIdx] && (
        <div className="flex items-center justify-between rounded-lg bg-slate-900 text-white px-3 py-1.5 text-xs tabular-nums">
          <span className="font-semibold">{data[hoverIdx][labelKey]}</span>
          <span>
            {formatMoney(data[hoverIdx][valueKey], currency)}
            {subKey ? ` (${data[hoverIdx][subKey]} orders)` : ""}
          </span>
        </div>
      )}
    </div>
  );
}

export function HorizontalBarList({
  items,
  labelKey,
  valueKey,
  secondaryKey,
  barColor = "bg-indigo-600",
  currency,
}: {
  items: any[];
  labelKey: string;
  valueKey: string;
  secondaryKey?: string;
  barColor?: string;
  currency: string;
}) {
  if (!items || items.length === 0) {
    return <div className="py-6 text-center text-xs text-slate-400">No data available yet.</div>;
  }
  const maxVal = Math.max(1, ...items.map((i) => Number(i[valueKey] || 0)));

  return (
    <div className="space-y-3">
      {items.map((item, idx) => {
        const val = Number(item[valueKey] || 0);
        const widthPct = Math.max(3, (val / maxVal) * 100);
        return (
          <div key={idx} className="space-y-1 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-800 truncate max-w-[55%]">{item[labelKey]}</span>
              <span className="tabular-nums text-slate-700 font-semibold">
                {formatMoney(val, currency)}
                {secondaryKey && (
                  <span className="text-slate-400 font-normal ml-1.5">
                    ({item[secondaryKey]} units)
                  </span>
                )}
              </span>
            </div>
            <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
              <div style={{ width: `${widthPct}%` }} className={`h-full ${barColor} rounded-full`} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function CashVarianceBarChart({
  data,
  currency,
}: {
  data: { date: string; expected: number; actual: number; variance: number }[];
  currency: string;
}) {
  if (!data || data.length === 0) {
    return <div className="py-8 text-center text-xs text-slate-400">No shift closes recorded yet.</div>;
  }
  const maxAbs = Math.max(10, ...data.map((d) => Math.abs(d.variance)));

  return (
    <div className="space-y-2">
      <div className="h-36 flex items-center gap-2 border-y border-slate-100 relative">
        <div className="absolute left-0 right-0 top-1/2 border-t border-dashed border-slate-300" />
        {data.map((d, idx) => {
          const pct = Math.min(48, (Math.abs(d.variance) / maxAbs) * 48);
          const isNeg = d.variance < 0;
          const isZero = d.variance === 0;
          return (
            <div key={idx} className="flex-1 h-full flex flex-col items-center justify-center relative group">
              {isZero ? (
                <div className="w-3 h-1.5 rounded bg-emerald-500" title={`${d.date}: Exact (0)`} />
              ) : isNeg ? (
                <div
                  style={{ height: `${Math.max(6, pct)}%`, top: "50%" }}
                  className="w-4 bg-red-500 rounded-b absolute"
                  title={`${d.date}: ${formatMoney(d.variance, currency)}`}
                />
              ) : (
                <div
                  style={{ height: `${Math.max(6, pct)}%`, bottom: "50%" }}
                  className="w-4 bg-emerald-500 rounded-t absolute"
                  title={`${d.date}: +${formatMoney(d.variance, currency)}`}
                />
              )}
            </div>
          );
        })}
      </div>
      <div className="flex justify-between text-[10px] text-slate-400">
        {data.map((d, i) => (
          <span key={i} className="flex-1 text-center truncate">{d.date}</span>
        ))}
      </div>
    </div>
  );
}

const PIE_COLORS = [
  "#4f46e5", // Indigo
  "#10b981", // Emerald
  "#0ea5e9", // Sky
  "#f59e0b", // Amber
  "#ec4899", // Pink
  "#8b5cf6", // Violet
  "#14b8a6", // Teal
];

export function PieDonutChart({
  slices,
  centerLabel,
  currency,
  isMoney = true,
}: {
  slices: { label: string; value: number; color?: string }[];
  centerLabel: string;
  currency?: string;
  isMoney?: boolean;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const valid = slices.filter((s) => s.value > 0);
  const total = valid.reduce((acc, s) => acc + s.value, 0);

  if (valid.length === 0 || total <= 0) {
    return <div className="py-10 text-center text-xs text-slate-400">No data available yet.</div>;
  }

  const radius = 54;
  const circumference = 2 * Math.PI * radius;
  let cumulative = 0;

  const activeSlice = hoverIdx !== null ? valid[hoverIdx] : null;
  const activePct = activeSlice ? ((activeSlice.value / total) * 100).toFixed(1) : null;

  return (
    <div className="flex flex-col sm:flex-row items-center gap-6">
      <div className="relative w-40 h-40 shrink-0">
        <svg viewBox="0 0 140 140" className="w-full h-full -rotate-90">
          {valid.map((s, idx) => {
            const pct = s.value / total;
            const dash = pct * circumference;
            const offset = -cumulative * circumference;
            cumulative += pct;
            const color = s.color || PIE_COLORS[idx % PIE_COLORS.length];
            const isHover = hoverIdx === idx;
            return (
              <circle
                key={s.label}
                cx="70"
                cy="70"
                r={radius}
                fill="transparent"
                stroke={color}
                strokeWidth={isHover ? 24 : 20}
                strokeDasharray={`${dash} ${circumference}`}
                strokeDashoffset={offset}
                className="transition-all duration-200 cursor-pointer"
                onMouseEnter={() => setHoverIdx(idx)}
                onMouseLeave={() => setHoverIdx(null)}
              />
            );
          })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none px-3">
          <span className="text-[10px] text-slate-400 font-medium truncate max-w-[90px]">
            {activeSlice ? activeSlice.label : centerLabel}
          </span>
          <span className="text-xs font-bold text-slate-900 tabular-nums mt-0.5">
            {activeSlice
              ? `${activePct}%`
              : isMoney && currency
              ? formatMoney(total, currency)
              : total}
          </span>
        </div>
      </div>

      <div className="flex-1 w-full space-y-2 text-xs">
        {valid.map((s, idx) => {
          const pct = ((s.value / total) * 100).toFixed(1);
          const color = s.color || PIE_COLORS[idx % PIE_COLORS.length];
          return (
            <div
              key={s.label}
              onMouseEnter={() => setHoverIdx(idx)}
              onMouseLeave={() => setHoverIdx(null)}
              className={`flex items-center justify-between p-1.5 rounded-lg transition cursor-pointer ${
                hoverIdx === idx ? "bg-slate-100" : "hover:bg-slate-50"
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-3 h-3 rounded-sm shrink-0" style={{ backgroundColor: color }} />
                <span className="font-medium text-slate-800 truncate">{s.label}</span>
              </div>
              <div className="tabular-nums font-semibold text-slate-900 shrink-0 ml-2">
                {isMoney && currency ? formatMoney(s.value, currency) : s.value}{" "}
                <span className="text-slate-400 font-normal">({pct}%)</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
