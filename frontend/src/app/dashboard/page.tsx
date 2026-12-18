"use client";

import React, { useEffect, useState } from "react";
import AppShell from "@/components/AppShell";
import ComparisonChart from "@/components/ComparisonChart";
import {
  VerticalBarChart,
  HorizontalBarList,
  CashVarianceBarChart,
  PieDonutChart,
} from "@/components/DashboardCharts";
import { apiFetch, API_BASE, formatMoney, getSession, getActiveBranchId } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import {
  TrendingUp,
  TrendingDown,
  AlertTriangle,
  PackageX,
  Clock,
  DollarSign,
  Award,
  Calendar,
  Boxes,
  CreditCard,
  BarChart2,
  Download,
  SlidersHorizontal,
  Plus,
  Minus,
  X,
} from "lucide-react";

type PeriodMode = "daily" | "weekly" | "monthly" | "yearly" | "custom";

const WIDGET_CATALOG = [
  { id: "kpis", label: "KPI Summary Cards" },
  { id: "comparison", label: "Revenue & Profit Chart" },
  { id: "branch_perf", label: "Branch Performance" },
  { id: "pie_cat", label: "Sales by Category (Pie)" },
  { id: "pie_pm", label: "Payment Methods (Pie)" },
  { id: "weekday_sales", label: "Busiest Days of Week" },
  { id: "peak_hours", label: "Peak Shop Hours" },
  { id: "top_performers", label: "Top Profit Performers" },
  { id: "cash_variance", label: "Cash Variance Trend" },
  { id: "stock_health", label: "Stock Health & Alerts" },
  { id: "dead_stock", label: "Dead Stock & Margin Traps" },
] as const;

const DEFAULT_WIDGETS = WIDGET_CATALOG.map((w) => w.id);

const PM_COLORS: Record<string, string> = {
  cash: "bg-emerald-500",
  telebirr: "bg-sky-500",
  mobile_money: "bg-cyan-500",
  bank: "bg-indigo-500",
  credit: "bg-amber-500",
};

export default function DashboardPage() {
  const { t } = useI18n();
  const [period, setPeriod] = useState<PeriodMode>("daily");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [compareStart, setCompareStart] = useState("");
  const [compareEnd, setCompareEnd] = useState("");
  const [cmpData, setCmpData] = useState<any>(null);
  const [problems, setProblems] = useState<any>(null);
  const [overview, setOverview] = useState<any>(null);
  const [piePeriod, setPiePeriod] = useState<PeriodMode>("monthly");
  const [pieStart, setPieStart] = useState("");
  const [pieEnd, setPieEnd] = useState("");
  const [currency, setCurrency] = useState("ETB");
  const [customizing, setCustomizing] = useState(false);
  const [visibleWidgets, setVisibleWidgets] = useState<string[]>(DEFAULT_WIDGETS);

  useEffect(() => {
    const savedW = localStorage.getItem("shoppulse_dashboard_widgets");
    if (savedW) {
      try {
        const parsed = JSON.parse(savedW);
        if (Array.isArray(parsed) && parsed.length > 0) setVisibleWidgets(parsed);
      } catch {}
    }
    const s = getSession();
    if (s?.tenant?.currency) setCurrency(s.tenant.currency);
    const bid = getActiveBranchId();
    apiFetch(`/analytics/problems?branch_id=${encodeURIComponent(bid)}`).then(setProblems).catch(() => {});
  }, []);

  useEffect(() => {
    const bid = getActiveBranchId();
    let url = `/analytics/overview?period=${piePeriod}&branch_id=${encodeURIComponent(bid)}`;
    if (piePeriod === "custom" && pieStart && pieEnd) {
      url += `&start_date=${pieStart}&end_date=${pieEnd}`;
    }
    apiFetch(url).then(setOverview).catch(() => {});
  }, [piePeriod, pieStart, pieEnd]);

  useEffect(() => {
    const bid = getActiveBranchId();
    let url = `/analytics/compare?period=${period}&branch_id=${encodeURIComponent(bid)}`;
    if (period === "custom" && startDate && endDate) {
      url += `&start_date=${startDate}&end_date=${endDate}`;
      if (compareStart && compareEnd) {
        url += `&compare_start=${compareStart}&compare_end=${compareEnd}`;
      }
    }
    apiFetch(url).then(setCmpData).catch(() => {});
  }, [period, startDate, endDate, compareStart, compareEnd]);

  const kpis = cmpData?.kpis;
  const inv = overview?.inventory_summary;
  const hasWidget = (id: string) => visibleWidgets.includes(id);
  const toggleWidget = (id: string) => {
    const next = visibleWidgets.includes(id)
      ? visibleWidgets.filter((w) => w !== id)
      : [...visibleWidgets, id];
    setVisibleWidgets(next);
    localStorage.setItem("shoppulse_dashboard_widgets", JSON.stringify(next));
  };

  const renderDelta = (pct: number | undefined) => {
    if (pct === undefined) return null;
    const positive = pct >= 0;
    return (
      <span
        className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full ${
          positive ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"
        }`}
      >
        {positive ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
        {positive ? "+" : ""}
        {pct}%
      </span>
    );
  };

  const downloadSalesCsv = async () => {
    const s = getSession();
    const res = await fetch(`${API_BASE}/analytics/export/sales`, {
      headers: s?.access_token ? { Authorization: `Bearer ${s.access_token}` } : {},
    });
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "shoppulse_sales_export.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <AppShell>
      <div className="space-y-6">
        {/* Header & Period Comparison Switcher */}
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">{t("dash_title")}</h1>
            <p className="text-sm text-slate-500">
              {t("dash_sub")}
            </p>
          </div>

            <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
              <button
                onClick={() => setCustomizing(!customizing)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold shadow-sm transition ${
                  customizing
                    ? "bg-indigo-600 border-indigo-600 text-white"
                    : "border-slate-200 bg-white hover:bg-slate-50 text-slate-700"
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" /> Customize
              </button>
              <button
                onClick={downloadSalesCsv}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 shadow-sm"
              >
                <Download className="w-3.5 h-3.5 text-indigo-600" /> Export Sales CSV
              </button>
              <div className="inline-flex flex-wrap rounded-xl bg-white border border-slate-200 p-1 shadow-sm">
              {(["daily", "weekly", "monthly", "yearly", "custom"] as PeriodMode[]).map((m) => (
                <button
                  key={m}
                  onClick={() => setPeriod(m)}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold capitalize transition ${
                    period === m ? "bg-indigo-600 text-white" : "text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  {t(m)}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Customize Dashboard Widgets Drawer */}
        {customizing && (
          <div className="bg-white rounded-xl border border-indigo-200 p-4 shadow-sm space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-900">Add or Remove Dashboard Widgets</span>
              <button
                onClick={() => {
                  setVisibleWidgets(DEFAULT_WIDGETS);
                  localStorage.setItem("shoppulse_dashboard_widgets", JSON.stringify(DEFAULT_WIDGETS));
                }}
                className="text-xs font-semibold text-indigo-600 hover:underline"
              >
                Reset All
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              {WIDGET_CATALOG.map((w) => {
                const active = hasWidget(w.id);
                return (
                  <button
                    key={w.id}
                    onClick={() => toggleWidget(w.id)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition ${
                      active
                        ? "bg-indigo-50 border-indigo-300 text-indigo-700"
                        : "bg-slate-50 border-slate-200 text-slate-500 hover:bg-slate-100"
                    }`}
                  >
                    {active ? <Minus className="w-3 h-3" /> : <Plus className="w-3 h-3" />}
                    {w.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Custom Date Range Picker */}
        {period === "custom" && (
          <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-end gap-4 text-xs">
            <div className="flex items-center gap-2 text-slate-600 font-semibold">
              <Calendar className="w-4 h-4 text-indigo-600" />
              Custom Comparison:
            </div>
            <div>
              <label className="block text-slate-500 mb-1">Period A Start</label>
              <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="border rounded-lg px-2.5 py-1.5" />
            </div>
            <div>
              <label className="block text-slate-500 mb-1">Period A End</label>
              <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="border rounded-lg px-2.5 py-1.5" />
            </div>
            <div>
              <label className="block text-slate-500 mb-1">Compare Start (Optional)</label>
              <input type="date" value={compareStart} onChange={(e) => setCompareStart(e.target.value)} className="border rounded-lg px-2.5 py-1.5" />
            </div>
            <div>
              <label className="block text-slate-500 mb-1">Compare End (Optional)</label>
              <input type="date" value={compareEnd} onChange={(e) => setCompareEnd(e.target.value)} className="border rounded-lg px-2.5 py-1.5" />
            </div>
          </div>
        )}

        {/* 6 KPI Metric Cards */}
        {hasWidget("kpis") && (
        <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3 sm:gap-4">
          <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[11px] font-medium text-slate-500">{t("kpi_revenue")}</span>
              {renderDelta(kpis?.revenue_change_pct)}
            </div>
            <div className="text-lg font-bold text-slate-900 tabular-nums">
              {formatMoney(kpis?.current_revenue ?? 0, currency)}
            </div>
            <div className="text-[11px] text-slate-400 mt-1 tabular-nums">
              Prev: {formatMoney(kpis?.previous_revenue ?? 0, currency)}
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[11px] font-medium text-slate-500">{t("kpi_profit")}</span>
              {renderDelta(kpis?.profit_change_pct)}
            </div>
            <div className="text-lg font-bold text-emerald-700 tabular-nums">
              {formatMoney(kpis?.current_profit ?? 0, currency)}
            </div>
            <div className="text-[11px] text-slate-400 mt-1 tabular-nums">
              Prev: {formatMoney(kpis?.previous_profit ?? 0, currency)}
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[11px] font-medium text-slate-500">{t("kpi_margin")}</span>
              <span className="text-[11px] font-semibold text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded-full">
                {kpis?.current_orders ?? 0} orders
              </span>
            </div>
            <div className="text-lg font-bold text-slate-900 tabular-nums">
              {kpis?.current_margin_pct ?? 0}%
            </div>
            <div className="text-[11px] text-slate-400 mt-1 tabular-nums">
              Avg Basket: {formatMoney(overview?.avg_order_value ?? 0, currency)}
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[11px] font-medium text-slate-500">{t("kpi_inv_val")}</span>
              <Boxes className="w-3.5 h-3.5 text-indigo-500" />
            </div>
            <div className="text-lg font-bold text-slate-900 tabular-nums">
              {formatMoney(inv?.retail_value ?? 0, currency)}
            </div>
            <div className="text-[11px] text-slate-400 mt-1 tabular-nums">
              Cost: {formatMoney(inv?.cost_value ?? 0, currency)} ({inv?.total_skus ?? 0} SKUs)
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[11px] font-medium text-slate-500">{t("kpi_credit")}</span>
              <DollarSign className="w-3.5 h-3.5 text-amber-500" />
            </div>
            <div className="text-lg font-bold text-amber-700 tabular-nums">
              {formatMoney(problems?.total_credit_owed ?? 0, currency)}
            </div>
            <div className="text-[11px] text-slate-400 mt-1">Receivable from regulars</div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[11px] font-medium text-slate-500">{t("kpi_vendor")}</span>
              <CreditCard className="w-3.5 h-3.5 text-rose-500" />
            </div>
            <div className="text-lg font-bold text-rose-700 tabular-nums">
              {formatMoney(problems?.total_vendor_owed ?? 0, currency)}
            </div>
            <div className="text-[11px] text-slate-400 mt-1">Owed to distributors</div>
          </div>
        </div>
        )}

        {/* Row 1: Merged Performance Combo Chart (Revenue Bars + Profit Bars + Previous Period Trend Line) */}
        {hasWidget("comparison") && (
        <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div>
              <h2 className="text-base font-bold text-slate-900 capitalize">
                {period} {t("chart_rev_prof")} &amp; {t("chart_cmp")}
              </h2>
              {cmpData && (
                <p className="text-xs text-slate-500">
                  {cmpData.current_range.start} to {cmpData.current_range.end} vs {cmpData.previous_range.start} to {cmpData.previous_range.end}
                </p>
              )}
            </div>
            <div className="flex items-center gap-2">
              <BarChart2 className="w-4 h-4 text-indigo-600" />
              {customizing && (
                <button onClick={() => toggleWidget("comparison")} title="Remove widget" className="p-1 rounded-md hover:bg-red-50 text-slate-400 hover:text-red-600">
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
          <ComparisonChart series={cmpData?.series || []} currency={currency} />
        </div>
        )}

        {/* Row 1b: Branch-by-Branch Comparison (when Owner has multiple branches & viewing All Branches) */}
        {hasWidget("branch_perf") && overview?.by_branch?.length > 1 && getActiveBranchId() === "all" && (
          <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4">
            <div>
              <h3 className="font-bold text-slate-900 text-sm">Branch Performance (30d)</h3>
            </div>
            <HorizontalBarList
              items={overview.by_branch}
              labelKey="branch_name"
              valueKey="revenue"
              secondaryKey="orders"
              barColor="bg-indigo-600"
              currency={currency}
            />
          </div>
        )}

        {/* Row 2: Pie / Donut Charts — Sales by Category + Payment Methods Mix */}
        {(hasWidget("pie_cat") || hasWidget("pie_pm")) && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-500">Breakdown Range (default 30 days)</span>
            <div className="flex flex-wrap items-center gap-2">
              {piePeriod === "custom" && (
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  <input type="date" value={pieStart} onChange={(e) => setPieStart(e.target.value)} className="border border-slate-200 rounded-lg px-2 py-1 bg-white" />
                  <span className="text-slate-400">–</span>
                  <input type="date" value={pieEnd} onChange={(e) => setPieEnd(e.target.value)} className="border border-slate-200 rounded-lg px-2 py-1 bg-white" />
                </div>
              )}
              <div className="inline-flex flex-wrap rounded-xl bg-white border border-slate-200 p-1 shadow-sm">
                {(["daily", "weekly", "monthly", "yearly", "custom"] as PeriodMode[]).map((m) => (
                  <button
                    key={`pie-${m}`}
                    onClick={() => setPiePeriod(m)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold capitalize transition ${
                      piePeriod === m ? "bg-indigo-600 text-white" : "text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    {t(m)}
                  </button>
                ))}
              </div>
            </div>
          </div>
          <div className="grid lg:grid-cols-2 gap-6">
          {hasWidget("pie_cat") && (
          <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-slate-900 text-sm">{t("chart_cat")}</h3>
              {customizing && (
                <button onClick={() => toggleWidget("pie_cat")} title="Remove widget" className="p-1 rounded-md hover:bg-red-50 text-slate-400 hover:text-red-600">
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <PieDonutChart
              slices={(overview?.categories || []).map((c: any) => ({
                label: c.category,
                value: c.revenue,
              }))}
              centerLabel="Total Sales"
              currency={currency}
            />
          </div>
          )}

          {hasWidget("pie_pm") && (
          <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-slate-900 text-sm">{t("chart_pm")}</h3>
              {customizing && (
                <button onClick={() => toggleWidget("pie_pm")} title="Remove widget" className="p-1 rounded-md hover:bg-red-50 text-slate-400 hover:text-red-600">
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <PieDonutChart
              slices={(overview?.payment_methods || []).map((pm: any) => ({
                label: pm.method.toUpperCase(),
                value: pm.revenue,
                color:
                  pm.method === "cash"
                    ? "#10b981"
                    : pm.method === "telebirr"
                    ? "#0ea5e9"
                    : pm.method === "bank"
                    ? "#4f46e5"
                    : "#f59e0b",
              }))}
              centerLabel="Payments"
              currency={currency}
            />
          </div>
          )}
          </div>
        </div>
        )}

        {/* Row 3: Busiest Days of the Week + Peak Shop Hours */}
        {(hasWidget("weekday_sales") || hasWidget("peak_hours")) && (
        <div className="grid lg:grid-cols-2 gap-6">
          {hasWidget("weekday_sales") && (
          <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-slate-900 text-sm">{t("chart_weekday")}</h3>
              {customizing && (
                <button onClick={() => toggleWidget("weekday_sales")} title="Remove widget" className="p-1 rounded-md hover:bg-red-50 text-slate-400 hover:text-red-600">
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <VerticalBarChart
              data={overview?.by_weekday || []}
              labelKey="day"
              valueKey="revenue"
              subKey="orders"
              color="bg-emerald-500"
              currency={currency}
            />
          </div>
          )}

          {hasWidget("peak_hours") && (
          <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-slate-900 text-sm">{t("chart_hours")}</h3>
              {customizing && (
                <button onClick={() => toggleWidget("peak_hours")} title="Remove widget" className="p-1 rounded-md hover:bg-red-50 text-slate-400 hover:text-red-600">
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <VerticalBarChart
              data={overview?.by_hour || []}
              labelKey="hour"
              valueKey="revenue"
              subKey="orders"
              color="bg-sky-500"
              currency={currency}
            />
          </div>
          )}
        </div>
        )}

        {/* Row 4: Top Profit Performers Bar Chart + Cash Variance Diverging Bar Chart */}
        {(hasWidget("top_performers") || hasWidget("cash_variance")) && (
        <div className="grid lg:grid-cols-2 gap-6">
          {hasWidget("top_performers") && (
          <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Award className="w-5 h-5 text-indigo-600" />
                <h3 className="font-bold text-slate-900 text-sm">{t("chart_top_prod")}</h3>
              </div>
              {customizing && (
                <button onClick={() => toggleWidget("top_performers")} title="Remove widget" className="p-1 rounded-md hover:bg-red-50 text-slate-400 hover:text-red-600">
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <HorizontalBarList
              items={problems?.top_performers || []}
              labelKey="name"
              valueKey="total_profit"
              secondaryKey="qty_sold"
              barColor="bg-emerald-500"
              currency={currency}
            />
          </div>
          )}

          {hasWidget("cash_variance") && (
          <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-3">
            <div className="flex items-center gap-2">
              <Clock className="w-5 h-5 text-slate-700" />
              <div>
                <h3 className="font-bold text-slate-900 text-sm">{t("chart_cash_var")}</h3>
                <p className="text-xs text-slate-500">Green = exact/overage • Red = drawer shortage</p>
              </div>
            </div>
            <CashVarianceBarChart data={problems?.cash_variance || []} currency={currency} />
          </div>
          )}
        </div>
        )}

        {/* Row 5: Stock Health & Problem Detection Alerts */}
        {(hasWidget("stock_health") || hasWidget("dead_stock")) && (
        <div className="grid lg:grid-cols-2 gap-6">
          {hasWidget("stock_health") && (
          <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-5 h-5 text-amber-500" />
                <h3 className="font-bold text-slate-900 text-sm">{t("alert_stock")}</h3>
              </div>
            </div>
            {inv && (
              <PieDonutChart
                slices={[
                  { label: "Healthy Stock", value: inv.healthy_count, color: "#10b981" },
                  { label: "Low Stock", value: inv.low_stock_count, color: "#f59e0b" },
                  { label: "Out of Stock", value: inv.out_of_stock_count, color: "#ef4444" },
                ]}
                centerLabel="SKUs"
                isMoney={false}
              />
            )}
            <div className="space-y-2 max-h-56 overflow-y-auto">
              {problems?.running_out_soon?.map((item: any) => (
                <div key={`vel-${item.id}`} className="flex items-center justify-between p-2.5 rounded-lg bg-indigo-50/70 border border-indigo-100 text-xs">
                  <div>
                    <div className="font-semibold text-slate-900">{item.name}</div>
                    <div className="text-indigo-800">
                      Selling ~{item.daily_velocity} {item.base_unit}/day • {item.current_stock} left
                    </div>
                  </div>
                  <span className="px-2 py-0.5 rounded bg-indigo-600 text-white font-semibold tabular-nums">
                    ~{item.days_left}d left
                  </span>
                </div>
              ))}
              {problems?.low_stock?.map((item: any) => (
                <div key={item.id} className="flex items-center justify-between p-2.5 rounded-lg bg-red-50/70 border border-red-100 text-xs">
                  <div>
                    <div className="font-semibold text-slate-900">{item.name}</div>
                    <div className="text-red-700">Low Stock: {item.current_stock} {item.base_unit} left (Reorder at {item.reorder_level})</div>
                  </div>
                  <span className="px-2 py-0.5 rounded bg-red-600 text-white font-semibold">Reorder</span>
                </div>
              ))}
              {problems?.expiring_soon?.map((item: any) => (
                <div key={`exp-${item.id}`} className="flex items-center justify-between p-2.5 rounded-lg bg-amber-50/70 border border-amber-100 text-xs">
                  <div>
                    <div className="font-semibold text-slate-900">{item.name}</div>
                    <div className="text-amber-800">Expires {item.expiry_date} ({item.days_left} days left)</div>
                  </div>
                  <span className="px-2 py-0.5 rounded bg-amber-600 text-white font-semibold">Expiring</span>
                </div>
              ))}
            </div>
          </div>
          )}

          {hasWidget("dead_stock") && (
          <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <PackageX className="w-5 h-5 text-rose-500" />
                <h3 className="font-bold text-slate-900 text-sm">{t("alert_dead")}</h3>
              </div>
              <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 tabular-nums">
                {formatMoney(problems?.dead_stock_value ?? 0, currency)} tied up
              </span>
            </div>
            <div className="space-y-2 max-h-56 overflow-y-auto">
              {problems?.profit_traps?.map((t: any) => (
                <div key={`trap-${t.id}`} className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-xs flex items-center justify-between">
                  <div>
                    <span className="font-semibold text-amber-900">Margin Trap: {t.name}</span>
                    <div className="text-amber-700">Cost {t.cost_price} → Sell {t.sell_price}</div>
                  </div>
                  <span className="font-bold text-amber-800">{t.margin_pct}% margin</span>
                </div>
              ))}
              {problems?.dead_stock?.map((item: any) => (
                <div key={item.id} className="flex items-center justify-between p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs">
                  <div>
                    <div className="font-semibold text-slate-900">{item.name}</div>
                    <div className="text-slate-500">{item.current_stock} {item.base_unit} with 0 sales in 30d</div>
                  </div>
                  <span className="font-semibold text-rose-700 tabular-nums">
                    {formatMoney(item.tied_up_capital, currency)}
                  </span>
                </div>
              ))}
            </div>
          </div>
          )}
        </div>
        )}
      </div>
    </AppShell>
  );
}
