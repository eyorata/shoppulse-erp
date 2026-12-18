"use client";

import React, { useEffect, useState } from "react";
import AppShell from "@/components/AppShell";
import { apiFetch, API_BASE, formatMoney, getSession, getActiveBranchId } from "@/lib/api";
import { ClipboardCheck, Users, Shield, History, Upload, Download } from "lucide-react";

export default function OperationsPage() {
  const [currentShift, setCurrentShift] = useState<any>(null);
  const [shifts, setShifts] = useState<any[]>([]);
  const [staff, setStaff] = useState<any[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [actualCash, setActualCash] = useState("");
  const [shiftNotes, setShiftNotes] = useState("");
  const [currency, setCurrency] = useState("ETB");
  const [staffName, setStaffName] = useState("");
  const [staffEmail, setStaffEmail] = useState("");
  const [staffRole, setStaffRole] = useState("cashier");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  // Past sales (pre-adoption) state
  const [products, setProducts] = useState<any[]>([]);
  const [histMode, setHistMode] = useState<"manual" | "csv">("manual");
  const [pastDate, setPastDate] = useState("");
  const [pastProductId, setPastProductId] = useState("");
  const [pastQty, setPastQty] = useState("1");
  const [pastRev, setPastRev] = useState("");
  const [pastCost, setPastCost] = useState("");
  const [pastOrders, setPastOrders] = useState("1");
  const [pastPm, setPastPm] = useState("cash");
  const [csvHeaders, setCsvHeaders] = useState<string[]>([]);
  const [csvRows, setCsvRows] = useState<string[][]>([]);
  const [colDate, setColDate] = useState("");
  const [colItem, setColItem] = useState("");
  const [colQty, setColQty] = useState("");
  const [colRev, setColRev] = useState("");
  const [colCost, setColCost] = useState("");
  const [colOrders, setColOrders] = useState("");
  const [colPm, setColPm] = useState("");
  const [importingHist, setImportingHist] = useState(false);

  const load = () => {
    apiFetch("/shifts/current").then(setCurrentShift).catch(() => {});
    apiFetch("/shifts").then(setShifts).catch(() => {});
    apiFetch("/staff").then(setStaff).catch(() => {});
    apiFetch("/audit").then(setAuditLogs).catch(() => {});
    apiFetch("/products").then(setProducts).catch(() => {});
  };

  useEffect(() => {
    const s = getSession();
    if (s?.tenant?.currency) setCurrency(s.tenant.currency);
    load();
  }, []);

  const handleImportPastManual = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    setMsg("");
    setImportingHist(true);
    try {
      const bid = getActiveBranchId();
      const res = await apiFetch("/sales/import-history", {
        method: "POST",
        body: JSON.stringify({
          branch_id: bid !== "all" ? bid : undefined,
          entries: [
            {
              sale_date: pastDate,
              product_id: pastProductId || undefined,
              quantity: pastProductId ? Number(pastQty || 1) : 1,
              revenue: Number(pastRev),
              cost: pastCost ? Number(pastCost) : undefined,
              orders: Number(pastOrders || 1),
              payment_method: pastPm,
            },
          ],
        }),
      });
      setPastRev("");
      setPastCost("");
      setMsg(`Recorded past sale (${formatMoney(res.total_revenue, currency)}) for ${pastDate}.`);
      load();
    } catch (e: any) {
      setErr(e.message || "Could not import past sale.");
    } finally {
      setImportingHist(false);
    }
  };

  const handlePastCsvFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (lines.length < 2) {
      setErr("CSV file needs a header row and at least 1 data row.");
      return;
    }
    const splitCsv = (line: string) => {
      const out: string[] = [];
      let cur = "";
      let inQ = false;
      for (const ch of line) {
        if (ch === '"') inQ = !inQ;
        else if (ch === "," && !inQ) { out.push(cur.trim()); cur = ""; }
        else cur += ch;
      }
      out.push(cur.trim());
      return out;
    };
    const headers = splitCsv(lines[0]);
    const rows = lines.slice(1).map(splitCsv);
    setCsvHeaders(headers);
    setCsvRows(rows);
    const pick = (kws: string[]) => headers.find((h) => kws.some((k) => h.toLowerCase().includes(k))) || "";
    setColDate(pick(["date", "day", "sold", "time"]) || headers[0] || "");
    setColItem(pick(["item", "product", "name", "sku"]));
    setColQty(pick(["qty", "quantity", "units"]));
    setColRev(pick(["rev", "total", "amount", "sales", "price"]) || headers[1] || "");
    setColCost(pick(["cost", "expense", "buy"]));
    setColOrders(pick(["order", "count", "qty", "tx"]));
    setColPm(pick(["pay", "method"]));
  };

  const handleImportPastCsv = async () => {
    if (!colDate || !colRev) {
      setErr("Please choose which columns represent Date and Revenue.");
      return;
    }
    setErr("");
    setMsg("");
    setImportingHist(true);
    try {
      const idx = (name: string) => csvHeaders.indexOf(name);
      const iD = idx(colDate);
      const iI = colItem ? idx(colItem) : -1;
      const iQ = colQty ? idx(colQty) : -1;
      const iR = idx(colRev);
      const iC = colCost ? idx(colCost) : -1;
      const iO = colOrders ? idx(colOrders) : -1;
      const iP = colPm ? idx(colPm) : -1;

      const entries = csvRows
        .map((r) => {
          const rawDate = (r[iD] || "").slice(0, 10);
          const rev = Number(String(r[iR] || "").replace(/[^0-9.-]/g, ""));
          if (!/^\d{4}-\d{2}-\d{2}$/.test(rawDate) || isNaN(rev) || rev < 0) return null;
          return {
            sale_date: rawDate,
            product_name: iI >= 0 && r[iI] ? r[iI] : undefined,
            quantity: iQ >= 0 && r[iQ] ? Math.max(0.01, Number(r[iQ]) || 1) : 1,
            revenue: rev,
            cost: iC >= 0 && r[iC] ? Number(String(r[iC]).replace(/[^0-9.-]/g, "")) : undefined,
            orders: iO >= 0 && r[iO] ? Math.max(1, parseInt(r[iO], 10) || 1) : 1,
            payment_method: iP >= 0 && r[iP] ? r[iP].toLowerCase() : "cash",
          };
        })
        .filter(Boolean);

      if (entries.length === 0) {
        setErr("No valid rows found (dates should be YYYY-MM-DD and revenue numeric).");
        setImportingHist(false);
        return;
      }
      const bid = getActiveBranchId();
      const res = await apiFetch("/sales/import-history", {
        method: "POST",
        body: JSON.stringify({ branch_id: bid !== "all" ? bid : undefined, entries }),
      });
      setCsvHeaders([]);
      setCsvRows([]);
      setMsg(`Imported ${res.imported_count} past sales (${formatMoney(res.total_revenue, currency)}).`);
      load();
    } catch (e: any) {
      setErr(e.message || "CSV import failed.");
    } finally {
      setImportingHist(false);
    }
  };

  const handleCloseShift = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    setMsg("");
    try {
      const res = await apiFetch("/shifts/close", {
        method: "POST",
        body: JSON.stringify({ actual_cash: Number(actualCash), notes: shiftNotes }),
      });
      setActualCash("");
      setShiftNotes("");
      setMsg(`Shift closed! Variance: ${formatMoney(res.variance, currency)}`);
      load();
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const handleAddStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    try {
      await apiFetch("/staff", {
        method: "POST",
        body: JSON.stringify({
          full_name: staffName,
          email: staffEmail,
          password: "password123",
          role: staffRole,
        }),
      });
      setStaffName("");
      setStaffEmail("");
      load();
    } catch (e: any) {
      setErr(e.message);
    }
  };

  return (
    <AppShell>
      <div className="space-y-6">
        <h1 className="text-2xl font-bold text-slate-900">Shift Close (Z-Report), Staff & Audit Logs</h1>

        {msg && <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs">{msg}</div>}
        {err && <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs">{err}</div>}

        <div className="grid lg:grid-cols-2 gap-6">
          {/* Daily Shift Close */}
          <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4">
            <div className="flex items-center gap-2">
              <ClipboardCheck className="w-5 h-5 text-indigo-600" />
              <h2 className="font-bold text-slate-900">Daily Shift Close (Z-Report)</h2>
            </div>

            <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 flex justify-between text-xs">
              <div>
                <div className="text-slate-500">Expected Cash in Drawer</div>
                <div className="text-lg font-bold text-slate-900 tabular-nums">
                  {formatMoney(currentShift?.expected_cash ?? 0, currency)}
                </div>
              </div>
              <div className="text-right">
                <div className="text-slate-500">Total Sales (All Methods)</div>
                <div className="text-lg font-bold text-indigo-700 tabular-nums">
                  {formatMoney(currentShift?.total_sales ?? 0, currency)}
                </div>
              </div>
            </div>

            <form onSubmit={handleCloseShift} className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-600 font-semibold mb-1">Actual Physical Cash Counted ({currency})</label>
                <input
                  type="number"
                  step="0.01"
                  required
                  value={actualCash}
                  onChange={(e) => setActualCash(e.target.value)}
                  className="w-full border rounded-lg px-3 py-2 text-sm tabular-nums"
                />
              </div>
              <input
                value={shiftNotes}
                onChange={(e) => setShiftNotes(e.target.value)}
                placeholder="Notes (optional)"
                className="w-full border rounded-lg px-3 py-2"
              />
              <button type="submit" className="w-full py-2.5 rounded-lg bg-indigo-600 text-white font-semibold hover:bg-indigo-700">
                Close Shift & Record Z-Report
              </button>
            </form>

            <div className="divide-y divide-slate-100 max-h-48 overflow-y-auto text-xs">
              {shifts.map((s) => (
                <div key={s.id} className="py-2 flex justify-between">
                  <span className="text-slate-500">{new Date(s.closed_at).toLocaleDateString()}</span>
                  <span className="tabular-nums">
                    Exp {formatMoney(s.expected_cash, currency)} / Act {formatMoney(s.actual_cash, currency)}
                  </span>
                  <span className={`font-bold tabular-nums ${s.variance < 0 ? "text-red-600" : "text-emerald-600"}`}>
                    {s.variance > 0 ? "+" : ""}
                    {formatMoney(s.variance, currency)}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Staff & RBAC */}
          <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4">
            <div className="flex items-center gap-2">
              <Users className="w-5 h-5 text-slate-700" />
              <h2 className="font-bold text-slate-900">Staff & Role-Based Access (RBAC)</h2>
            </div>

            <form onSubmit={handleAddStaff} className="grid grid-cols-3 gap-2 text-xs">
              <input required value={staffName} onChange={(e) => setStaffName(e.target.value)} placeholder="Full Name" className="border rounded-lg px-2.5 py-2" />
              <input required type="email" value={staffEmail} onChange={(e) => setStaffEmail(e.target.value)} placeholder="Email" className="border rounded-lg px-2.5 py-2" />
              <div className="flex gap-1">
                <select value={staffRole} onChange={(e) => setStaffRole(e.target.value)} className="border rounded-lg px-2 py-2 flex-1">
                  <option value="cashier">Cashier</option>
                  <option value="manager">Manager</option>
                </select>
                <button type="submit" className="px-3 py-2 rounded-lg bg-slate-900 text-white font-semibold">+</button>
              </div>
            </form>

            <div className="divide-y divide-slate-100 text-xs">
              {staff.map((st) => (
                <div key={st.id} className="py-2.5 flex items-center justify-between">
                  <div>
                    <div className="font-semibold text-slate-900">{st.full_name}</div>
                    <div className="text-slate-400">{st.email}</div>
                  </div>
                  <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 font-semibold capitalize">
                    {st.role}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Record Past Sales (Before Adopting ShopPulse) */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <History className="w-5 h-5 text-indigo-600" />
              <div>
                <h2 className="font-bold text-slate-900 text-sm">Record Past Sales (Before ShopPulse)</h2>
                <p className="text-xs text-slate-500">Upload any CSV or type daily totals from a paper notebook without changing current stock.</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setHistMode("manual")}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${histMode === "manual" ? "bg-indigo-600 text-white" : "bg-slate-100 text-slate-600"}`}
              >
                Notebook Entry
              </button>
              <button
                type="button"
                onClick={() => setHistMode("csv")}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${histMode === "csv" ? "bg-indigo-600 text-white" : "bg-slate-100 text-slate-600"}`}
              >
                Any CSV File
              </button>
            </div>
          </div>

          {histMode === "manual" ? (
            <form onSubmit={handleImportPastManual} className="grid sm:grid-cols-3 lg:grid-cols-6 gap-3 items-end text-xs">
              <div>
                <label className="block text-slate-500 mb-1">Sale Date *</label>
                <input type="date" required value={pastDate} onChange={(e) => setPastDate(e.target.value)} className="w-full border border-slate-300 rounded-lg px-2.5 py-2" />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Item (Optional)</label>
                <select value={pastProductId} onChange={(e) => setPastProductId(e.target.value)} className="w-full border border-slate-300 rounded-lg px-2.5 py-2">
                  <option value="">-- Daily Total Only --</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Qty / Total ({currency}) *</label>
                <div className="flex gap-1.5">
                  {pastProductId && (
                    <input type="number" step="0.01" min={0.01} value={pastQty} onChange={(e) => setPastQty(e.target.value)} placeholder="Qty" className="w-16 border border-slate-300 rounded-lg px-2 py-2 tabular-nums" />
                  )}
                  <input type="number" step="0.01" required value={pastRev} onChange={(e) => setPastRev(e.target.value)} placeholder="4500" className="flex-1 min-w-0 border border-slate-300 rounded-lg px-2.5 py-2 tabular-nums" />
                </div>
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Cost (Optional)</label>
                <input type="number" step="0.01" value={pastCost} onChange={(e) => setPastCost(e.target.value)} placeholder="Auto 80%" className="w-full border border-slate-300 rounded-lg px-2.5 py-2 tabular-nums" />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Orders / Method</label>
                <div className="flex gap-1.5">
                  <input type="number" min={1} value={pastOrders} onChange={(e) => setPastOrders(e.target.value)} className="w-14 border border-slate-300 rounded-lg px-2 py-2 tabular-nums" />
                  <select value={pastPm} onChange={(e) => setPastPm(e.target.value)} className="flex-1 border border-slate-300 rounded-lg px-2 py-2">
                    <option value="cash">Cash</option>
                    <option value="telebirr">Telebirr</option>
                    <option value="bank">Bank</option>
                    <option value="credit">Credit</option>
                  </select>
                </div>
              </div>
              <button type="submit" disabled={importingHist} className="py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold disabled:opacity-50">
                {importingHist ? "Saving..." : "Add Past Sale"}
              </button>
            </form>
          ) : (
            <div className="space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 cursor-pointer font-semibold text-slate-700">
                  <Upload className="w-3.5 h-3.5 text-indigo-600" />
                  Choose Any CSV File
                  <input type="file" accept=".csv,text/csv" onChange={handlePastCsvFile} className="hidden" />
                </label>
                <a
                  href={`${API_BASE}/sales/history-csv-template`}
                  className="inline-flex items-center gap-1 text-indigo-600 font-semibold hover:underline"
                >
                  <Download className="w-3.5 h-3.5" /> Download Example CSV
                </a>
              </div>

              {csvHeaders.length > 0 && (
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                  <div className="font-semibold text-slate-700">Match your CSV columns ({csvRows.length} rows detected):</div>
                  <div className="grid sm:grid-cols-3 lg:grid-cols-7 gap-2">
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">Date Column *</label>
                      <select value={colDate} onChange={(e) => setColDate(e.target.value)} className="w-full border rounded-lg px-2 py-1.5 bg-white">
                        {csvHeaders.map((h) => <option key={`d-${h}`} value={h}>{h}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">Item (Optional)</label>
                      <select value={colItem} onChange={(e) => setColItem(e.target.value)} className="w-full border rounded-lg px-2 py-1.5 bg-white">
                        <option value="">-- Daily Total --</option>
                        {csvHeaders.map((h) => <option key={`i-${h}`} value={h}>{h}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">Qty (Optional)</label>
                      <select value={colQty} onChange={(e) => setColQty(e.target.value)} className="w-full border rounded-lg px-2 py-1.5 bg-white">
                        <option value="">-- Default 1 --</option>
                        {csvHeaders.map((h) => <option key={`q-${h}`} value={h}>{h}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">Revenue / Total *</label>
                      <select value={colRev} onChange={(e) => setColRev(e.target.value)} className="w-full border rounded-lg px-2 py-1.5 bg-white">
                        {csvHeaders.map((h) => <option key={`r-${h}`} value={h}>{h}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">Cost (Optional)</label>
                      <select value={colCost} onChange={(e) => setColCost(e.target.value)} className="w-full border rounded-lg px-2 py-1.5 bg-white">
                        <option value="">-- Auto (80%) --</option>
                        {csvHeaders.map((h) => <option key={`c-${h}`} value={h}>{h}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">Orders (Optional)</label>
                      <select value={colOrders} onChange={(e) => setColOrders(e.target.value)} className="w-full border rounded-lg px-2 py-1.5 bg-white">
                        <option value="">-- Default 1 --</option>
                        {csvHeaders.map((h) => <option key={`o-${h}`} value={h}>{h}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">Payment (Optional)</label>
                      <select value={colPm} onChange={(e) => setColPm(e.target.value)} className="w-full border rounded-lg px-2 py-1.5 bg-white">
                        <option value="">-- Cash --</option>
                        {csvHeaders.map((h) => <option key={`p-${h}`} value={h}>{h}</option>)}
                      </select>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={importingHist}
                    onClick={handleImportPastCsv}
                    className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold disabled:opacity-50"
                  >
                    {importingHist ? "Importing..." : `Import ${csvRows.length} Past Rows`}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Immutable Audit Log */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
          <div className="flex items-center gap-2 mb-3">
            <Shield className="w-4 h-4 text-slate-700" />
            <h2 className="font-bold text-slate-900 text-sm">Immutable Audit Log</h2>
          </div>
          <div className="divide-y divide-slate-100 max-h-56 overflow-y-auto text-xs">
            {auditLogs.map((l) => (
              <div key={l.id} className="py-2 flex flex-wrap justify-between gap-2">
                <div>
                  <span className="font-mono font-semibold text-indigo-700">{l.action}</span>{" "}
                  <span className="text-slate-500">({l.entity_type})</span>
                </div>
                <div className="text-slate-500 font-mono text-[11px]">{JSON.stringify(l.details)}</div>
                <div className="text-slate-400">{new Date(l.created_at).toLocaleString()}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </AppShell>
  );
}
