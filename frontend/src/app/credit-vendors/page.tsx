"use client";

import React, { useEffect, useState } from "react";
import AppShell from "@/components/AppShell";
import { apiFetch, formatMoney, getSession } from "@/lib/api";
import {
  UserPlus,
  Truck,
  Wallet,
  PlusCircle,
  MinusCircle,
  History,
  Search,
  X,
  CheckCircle2,
} from "lucide-react";

type MoneyModalState = {
  kind: "customer_charge" | "customer_pay" | "vendor_charge" | "vendor_pay";
  entity: any;
} | null;

export default function CreditVendorsPage() {
  const [customers, setCustomers] = useState<any[]>([]);
  const [vendors, setVendors] = useState<any[]>([]);
  const [currency, setCurrency] = useState("ETB");
  const [search, setSearch] = useState("");
  const [toast, setToast] = useState("");
  const [error, setError] = useState("");

  // Add forms
  const [custName, setCustName] = useState("");
  const [custPhone, setCustPhone] = useState("");
  const [custLimit, setCustLimit] = useState("5000");
  const [vendName, setVendName] = useState("");
  const [vendPhone, setVendPhone] = useState("");

  // Money modal (Add money / Record payment)
  const [moneyModal, setMoneyModal] = useState<MoneyModalState>(null);
  const [amount, setAmount] = useState("");
  const [payMethod, setPayMethod] = useState("cash");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Customer history modal
  const [historyCustomer, setHistoryCustomer] = useState<any>(null);
  const [historyRows, setHistoryRows] = useState<any[]>([]);

  const load = () => {
    apiFetch("/customers").then(setCustomers).catch(() => {});
    apiFetch("/vendors").then(setVendors).catch(() => {});
  };

  useEffect(() => {
    const s = getSession();
    if (s?.tenant?.currency) setCurrency(s.tenant.currency);
    load();
  }, []);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(""), 3500);
  };

  const addCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    try {
      await apiFetch("/customers", {
        method: "POST",
        body: JSON.stringify({
          name: custName,
          phone: custPhone,
          credit_limit: Number(custLimit || 5000),
        }),
      });
      setCustName("");
      setCustPhone("");
      showToast("Customer added to credit ledger.");
      load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const addVendor = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    try {
      await apiFetch("/vendors", {
        method: "POST",
        body: JSON.stringify({ name: vendName, phone: vendPhone }),
      });
      setVendName("");
      setVendPhone("");
      showToast("Vendor added.");
      load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const openMoneyModal = (kind: NonNullable<MoneyModalState>["kind"], entity: any) => {
    setError("");
    setAmount("");
    setNotes("");
    setPayMethod("cash");
    setMoneyModal({ kind, entity });
  };

  const handleMoneySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!moneyModal) return;
    const val = Number(amount);
    if (!val || val <= 0) {
      setError("Please enter a valid amount greater than 0.");
      return;
    }
    setSubmitting(true);
    setError("");
    try {
      const { kind, entity } = moneyModal;
      if (kind === "customer_charge") {
        await apiFetch(`/customers/${entity.id}/charge`, {
          method: "POST",
          body: JSON.stringify({ amount: val, notes }),
        });
        showToast(`Added ${formatMoney(val, currency)} credit to ${entity.name}.`);
      } else if (kind === "customer_pay") {
        await apiFetch(`/customers/${entity.id}/pay`, {
          method: "POST",
          body: JSON.stringify({ amount: val, payment_method: payMethod, notes }),
        });
        showToast(`Recorded ${formatMoney(val, currency)} payment from ${entity.name}.`);
      } else if (kind === "vendor_charge") {
        await apiFetch(`/vendors/${entity.id}/charge`, {
          method: "POST",
          body: JSON.stringify({ amount: val, notes }),
        });
        showToast(`Added ${formatMoney(val, currency)} bill owed to ${entity.name}.`);
      } else if (kind === "vendor_pay") {
        await apiFetch(`/vendors/${entity.id}/pay`, {
          method: "POST",
          body: JSON.stringify({ amount: val, notes }),
        });
        showToast(`Paid ${formatMoney(val, currency)} to ${entity.name}.`);
      }
      setMoneyModal(null);
      load();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const openHistory = async (c: any) => {
    setHistoryCustomer(c);
    const rows = await apiFetch(`/customers/${c.id}/transactions`).catch(() => []);
    setHistoryRows(rows);
  };

  const totalReceivable = customers.reduce((acc, c) => acc + Number(c.balance_owed || 0), 0);
  const totalPayable = vendors.reduce((acc, v) => acc + Number(v.balance_owed || 0), 0);
  const netBalance = totalReceivable - totalPayable;

  const q = search.toLowerCase();
  const filteredCustomers = customers.filter(
    (c) => !q || c.name.toLowerCase().includes(q) || (c.phone || "").toLowerCase().includes(q)
  );
  const filteredVendors = vendors.filter(
    (v) => !q || v.name.toLowerCase().includes(q) || (v.phone || "").toLowerCase().includes(q)
  );

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Credit (Udhar) & Vendor Balances</h1>
            <p className="text-sm text-slate-500">
              Add credit or bills, record payments, and track every customer and distributor balance.
            </p>
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search customer or vendor..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-white text-xs"
            />
          </div>
        </div>

        {/* Summary Strip */}
        <div className="grid sm:grid-cols-3 gap-4">
          <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
            <div className="text-xs text-slate-500">Total Customer Credit (Owed to You)</div>
            <div className="text-2xl font-bold text-amber-700 mt-1 tabular-nums">
              {formatMoney(totalReceivable, currency)}
            </div>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
            <div className="text-xs text-slate-500">Total Vendor Payables (You Owe)</div>
            <div className="text-2xl font-bold text-rose-700 mt-1 tabular-nums">
              {formatMoney(totalPayable, currency)}
            </div>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
            <div className="text-xs text-slate-500">Net Credit Position</div>
            <div className={`text-2xl font-bold mt-1 tabular-nums ${netBalance >= 0 ? "text-emerald-700" : "text-rose-700"}`}>
              {netBalance >= 0 ? "+" : ""}
              {formatMoney(netBalance, currency)}
            </div>
          </div>
        </div>

        {toast && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            {toast}
          </div>
        )}
        {error && (
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs">{error}</div>
        )}

        <div className="grid lg:grid-cols-2 gap-6">
          {/* Customer Credit Ledger */}
          <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4">
            <div className="flex items-center gap-2">
              <Wallet className="w-5 h-5 text-indigo-600" />
              <div>
                <h2 className="font-bold text-slate-900">Customer Credit (Udhar / Tab)</h2>
                <p className="text-xs text-slate-500">Add credit money or record customer repayments.</p>
              </div>
            </div>

            <form onSubmit={addCustomer} className="grid grid-cols-12 gap-2 text-xs">
              <input
                required
                value={custName}
                onChange={(e) => setCustName(e.target.value)}
                placeholder="Customer Name"
                className="col-span-5 border rounded-lg px-3 py-2"
              />
              <input
                value={custPhone}
                onChange={(e) => setCustPhone(e.target.value)}
                placeholder="Phone"
                className="col-span-3 border rounded-lg px-2.5 py-2"
              />
              <input
                type="number"
                value={custLimit}
                onChange={(e) => setCustLimit(e.target.value)}
                placeholder="Limit"
                className="col-span-2 border rounded-lg px-2 py-2"
                title="Credit Limit"
              />
              <button
                type="submit"
                className="col-span-2 px-2 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold flex items-center justify-center gap-1"
              >
                <UserPlus className="w-3.5 h-3.5" /> Add
              </button>
            </form>

            <div className="divide-y divide-slate-100">
              {filteredCustomers.map((c) => {
                const limitPct = c.credit_limit > 0 ? Math.min(100, (c.balance_owed / c.credit_limit) * 100) : 0;
                return (
                  <div key={c.id} className="py-3.5 space-y-2 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="font-semibold text-slate-900 text-sm">{c.name}</div>
                        <div className="text-slate-400">
                          {c.phone || "No phone"} • Limit: {formatMoney(c.credit_limit, currency)}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className={`text-sm font-bold tabular-nums ${c.balance_owed > 0 ? "text-amber-700" : "text-emerald-600"}`}>
                          {formatMoney(c.balance_owed, currency)}
                        </div>
                      </div>
                    </div>

                    {c.credit_limit > 0 && (
                      <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          style={{ width: `${limitPct}%` }}
                          className={`h-full rounded-full ${limitPct >= 90 ? "bg-red-500" : "bg-amber-500"}`}
                        />
                      </div>
                    )}

                    <div className="flex flex-wrap gap-1.5 pt-1">
                      <button
                        onClick={() => openMoneyModal("customer_charge", c)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 font-semibold"
                      >
                        <PlusCircle className="w-3.5 h-3.5" /> Add Credit
                      </button>
                      {c.balance_owed > 0 && (
                        <button
                          onClick={() => openMoneyModal("customer_pay", c)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-semibold"
                        >
                          <MinusCircle className="w-3.5 h-3.5" /> Record Payment
                        </button>
                      )}
                      <button
                        onClick={() => openHistory(c)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold ml-auto"
                      >
                        <History className="w-3.5 h-3.5" /> History
                      </button>
                    </div>
                  </div>
                );
              })}
              {filteredCustomers.length === 0 && (
                <p className="py-6 text-center text-xs text-slate-400">No customers found.</p>
              )}
            </div>
          </div>

          {/* Vendors / Distributors */}
          <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4">
            <div className="flex items-center gap-2">
              <Truck className="w-5 h-5 text-slate-700" />
              <div>
                <h2 className="font-bold text-slate-900">Vendors & Distributors</h2>
                <p className="text-xs text-slate-500">Add unpaid supplier bills or record vendor payments.</p>
              </div>
            </div>

            <form onSubmit={addVendor} className="flex gap-2 text-xs">
              <input
                required
                value={vendName}
                onChange={(e) => setVendName(e.target.value)}
                placeholder="Vendor / Distributor Name"
                className="flex-1 border rounded-lg px-3 py-2"
              />
              <input
                value={vendPhone}
                onChange={(e) => setVendPhone(e.target.value)}
                placeholder="Phone"
                className="w-32 border rounded-lg px-3 py-2"
              />
              <button type="submit" className="px-3 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-semibold">
                + Add
              </button>
            </form>

            <div className="divide-y divide-slate-100">
              {filteredVendors.map((v) => (
                <div key={v.id} className="py-3.5 space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="font-semibold text-slate-900 text-sm">{v.name}</div>
                      <div className="text-slate-400">{v.phone || "No phone"}</div>
                    </div>
                    <span className={`text-sm font-bold tabular-nums ${v.balance_owed > 0 ? "text-rose-700" : "text-slate-500"}`}>
                      Owed: {formatMoney(v.balance_owed, currency)}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    <button
                      onClick={() => openMoneyModal("vendor_charge", v)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-800 font-semibold"
                    >
                      <PlusCircle className="w-3.5 h-3.5" /> Add Bill / Owed
                    </button>
                    {v.balance_owed > 0 && (
                      <button
                        onClick={() => openMoneyModal("vendor_pay", v)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold"
                      >
                        <MinusCircle className="w-3.5 h-3.5" /> Pay Vendor
                      </button>
                    )}
                  </div>
                </div>
              ))}
              {filteredVendors.length === 0 && (
                <p className="py-6 text-center text-xs text-slate-400">No vendors found.</p>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Add Money / Record Payment Modal */}
      {moneyModal && (
        <div className="fixed inset-0 bg-slate-900/50 flex items-center justify-center p-4 z-50">
          <form onSubmit={handleMoneySubmit} className="bg-white rounded-2xl p-6 max-w-sm w-full space-y-4 text-xs shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base text-slate-900">
                {moneyModal.kind === "customer_charge" && `Add Credit: ${moneyModal.entity.name}`}
                {moneyModal.kind === "customer_pay" && `Receive Payment: ${moneyModal.entity.name}`}
                {moneyModal.kind === "vendor_charge" && `Add Bill Owed: ${moneyModal.entity.name}`}
                {moneyModal.kind === "vendor_pay" && `Pay Vendor: ${moneyModal.entity.name}`}
              </h3>
              <button type="button" onClick={() => setMoneyModal(null)} className="p-1 rounded hover:bg-slate-100 text-slate-500">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex justify-between">
              <span className="text-slate-500">Current Balance:</span>
              <strong className="tabular-nums text-slate-900">
                {formatMoney(moneyModal.entity.balance_owed, currency)}
              </strong>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="font-semibold text-slate-700">Amount ({currency}) *</label>
                {(moneyModal.kind === "customer_pay" || moneyModal.kind === "vendor_pay") && moneyModal.entity.balance_owed > 0 && (
                  <button
                    type="button"
                    onClick={() => setAmount(String(moneyModal.entity.balance_owed))}
                    className="text-indigo-600 font-semibold hover:underline"
                  >
                    Fill Full Balance
                  </button>
                )}
              </div>
              <input
                type="number"
                step="0.01"
                autoFocus
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="e.g., 500"
                className="w-full border border-slate-300 rounded-lg px-3 py-2.5 text-sm tabular-nums"
              />
            </div>

            {moneyModal.kind === "customer_pay" && (
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Payment Method</label>
                <select
                  value={payMethod}
                  onChange={(e) => setPayMethod(e.target.value)}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2"
                >
                  <option value="cash">Cash</option>
                  <option value="telebirr">Telebirr / Mobile Money</option>
                  <option value="bank">Bank Transfer</option>
                </select>
              </div>
            )}

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Notes (Optional)</label>
              <input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="e.g., Opening balance / Invoice #12"
                className="w-full border border-slate-300 rounded-lg px-3 py-2"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setMoneyModal(null)} className="px-4 py-2 text-slate-600 font-semibold">
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold disabled:opacity-50"
              >
                {submitting ? "Saving..." : "Save"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Customer Transaction History Modal */}
      {historyCustomer && (
        <div className="fixed inset-0 bg-slate-900/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl p-6 max-w-md w-full space-y-4 text-xs shadow-2xl max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b pb-3">
              <div>
                <h3 className="font-bold text-base text-slate-900">{historyCustomer.name} — Credit History</h3>
                <p className="text-slate-500">
                  Balance Owed: <strong>{formatMoney(historyCustomer.balance_owed, currency)}</strong>
                </p>
              </div>
              <button onClick={() => setHistoryCustomer(null)} className="p-1 rounded hover:bg-slate-100">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="divide-y divide-slate-100">
              {historyRows.map((t) => (
                <div key={t.id} className="py-2.5 flex items-center justify-between">
                  <div>
                    <div className="font-semibold text-slate-800 capitalize">
                      {t.tx_type === "charge" ? "Credit Added" : `Payment (${t.payment_method})`}
                    </div>
                    <div className="text-slate-400">{t.notes || new Date(t.created_at).toLocaleString()}</div>
                  </div>
                  <span className={`font-bold tabular-nums ${t.tx_type === "charge" ? "text-amber-700" : "text-emerald-600"}`}>
                    {t.tx_type === "charge" ? "+" : "-"}
                    {formatMoney(t.amount, currency)}
                  </span>
                </div>
              ))}
              {historyRows.length === 0 && (
                <p className="py-6 text-center text-slate-400">No credit transactions yet.</p>
              )}
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
