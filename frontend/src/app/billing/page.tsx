"use client";

import React, { useEffect, useState } from "react";
import AppShell from "@/components/AppShell";
import { apiFetch } from "@/lib/api";
import { Check, AlertTriangle, CreditCard } from "lucide-react";

export default function BillingPage() {
  const [plans, setPlans] = useState<any[]>([]);
  const [status, setStatus] = useState<any>(null);
  const [msg, setMsg] = useState("");

  const load = () => {
    apiFetch("/subscription/plans").then(setPlans).catch(() => {});
    apiFetch("/subscription/status").then(setStatus).catch(() => {});
  };

  useEffect(() => {
    load();
  }, []);

  const changePlan = async (tier: string) => {
    await apiFetch("/subscription/change-plan", { method: "POST", body: JSON.stringify({ plan_tier: tier }) });
    setMsg(`Switched to ${tier.toUpperCase()} plan.`);
    load();
  };

  const toggleGrace = async () => {
    const res = await apiFetch("/subscription/simulate-grace-period", { method: "POST" });
    setMsg(`Subscription status is now: ${res.subscription_status}`);
    load();
    window.location.reload();
  };

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">SaaS Subscription & Usage</h1>
            <p className="text-sm text-slate-500">
              Monthly plans sized for small shops, with automatic read-only grace periods on failed payments.
            </p>
          </div>
          <button
            onClick={toggleGrace}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-amber-300 bg-amber-50 text-amber-900 text-xs font-semibold hover:bg-amber-100"
          >
            <AlertTriangle className="w-4 h-4 text-amber-600" />
            {status?.subscription_status === "grace_period" ? "Restore Active Subscription" : "Simulate 7-Day Grace Period"}
          </button>
        </div>

        {msg && <div className="p-3 rounded-lg bg-indigo-50 border border-indigo-200 text-indigo-800 text-xs">{msg}</div>}

        {/* Usage Meters */}
        {status && (
          <div className="grid sm:grid-cols-4 gap-4">
            {[
              { label: "Staff Users", used: status.usage.users, max: status.plan.max_users },
              { label: "Branches", used: status.usage.branches, max: status.plan.max_branches },
              { label: "Vendors", used: status.usage.vendors, max: status.plan.max_vendors ?? "Unlimited" },
              { label: "Products (SKUs)", used: status.usage.products, max: status.plan.max_products ?? "Unlimited" },
            ].map((m) => (
              <div key={m.label} className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
                <div className="text-xs text-slate-500">{m.label}</div>
                <div className="text-xl font-bold text-slate-900 mt-1 tabular-nums">
                  {m.used} <span className="text-xs font-normal text-slate-400">/ {m.max}</span>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Plan Cards */}
        <div className="grid md:grid-cols-3 gap-6">
          {plans.map((p) => {
            const isCurrent = status?.plan_tier === p.id;
            return (
              <div
                key={p.id}
                className={`rounded-2xl p-6 bg-white border flex flex-col justify-between shadow-sm ${
                  isCurrent ? "border-indigo-600 ring-2 ring-indigo-600/20" : "border-slate-200"
                }`}
              >
                <div>
                  <div className="flex items-center justify-between">
                    <h3 className="text-lg font-bold text-slate-900">{p.name}</h3>
                    {isCurrent && (
                      <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-indigo-100 text-indigo-700">
                        Current Plan
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">{p.subtitle}</p>
                  <div className="mt-4 flex items-baseline gap-2">
                    <span className="text-3xl font-bold text-slate-900 tabular-nums">ETB {p.price_etb}</span>
                    <span className="text-xs text-slate-400">/ month (${p.price_usd})</span>
                  </div>

                  <ul className="mt-5 space-y-2.5 text-xs text-slate-600">
                    {p.features.map((f: string) => (
                      <li key={f} className="flex items-start gap-2">
                        <Check className="w-4 h-4 text-emerald-500 shrink-0" />
                        <span>{f}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <button
                  onClick={() => changePlan(p.id)}
                  disabled={isCurrent}
                  className={`mt-6 w-full py-2.5 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition ${
                    isCurrent
                      ? "bg-slate-100 text-slate-400 cursor-default"
                      : "bg-indigo-600 hover:bg-indigo-700 text-white"
                  }`}
                >
                  <CreditCard className="w-3.5 h-3.5" />
                  {isCurrent ? "Active Plan" : `Switch to ${p.name}`}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </AppShell>
  );
}
