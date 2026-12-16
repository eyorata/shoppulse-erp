"use client";

import React, { useEffect, useState } from "react";
import AppShell from "@/components/AppShell";
import { apiFetch, formatMoney, getSession } from "@/lib/api";
import { ClipboardCheck, Users, Shield } from "lucide-react";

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

  const load = () => {
    apiFetch("/shifts/current").then(setCurrentShift).catch(() => {});
    apiFetch("/shifts").then(setShifts).catch(() => {});
    apiFetch("/staff").then(setStaff).catch(() => {});
    apiFetch("/audit").then(setAuditLogs).catch(() => {});
  };

  useEffect(() => {
    const s = getSession();
    if (s?.tenant?.currency) setCurrency(s.tenant.currency);
    load();
  }, []);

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
