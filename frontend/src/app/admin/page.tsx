"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  ShieldAlert,
  Store,
  DollarSign,
  CheckCircle2,
  PauseCircle,
  Ban,
  RefreshCw,
  Search,
  LogOut,
  CreditCard,
  Clock,
  Eye,
  X,
  Users,
  MapPin,
} from "lucide-react";

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api";

async function adminFetch(path: string, token: string | null, options: RequestInit = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.headers as Record<string, string> || {}),
    },
  });
  if (!res.ok) {
    let detail = `Error (${res.status})`;
    try {
      const e = await res.json();
      detail = e.detail || detail;
    } catch {}
    throw new Error(detail);
  }
  return res.json();
}

export default function SuperAdminPage() {
  const [token, setToken] = useState<string | null>(null);
  const [email, setEmail] = useState("admin@shoppulse.et");
  const [password, setPassword] = useState("admin123456");
  const [authError, setAuthError] = useState("");

  const [overview, setOverview] = useState<any>(null);
  const [shops, setShops] = useState<any[]>([]);
  const [payments, setPayments] = useState<any[]>([]);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [msg, setMsg] = useState("");

  // Mark Paid modal
  const [payShop, setPayShop] = useState<any>(null);
  const [payAmount, setPayAmount] = useState("1299");
  const [payMethod, setPayMethod] = useState("telebirr");
  const [payRef, setPayRef] = useState("");
  const [payDays, setPayDays] = useState(30);

  // Shop Details drawer
  const [shopDetails, setShopDetails] = useState<any>(null);

  const openDetails = async (shopId: string) => {
    if (!token) return;
    const d = await adminFetch(`/admin/shops/${shopId}`, token);
    setShopDetails(d);
  };

  useEffect(() => {
    const saved = localStorage.getItem("shoppulse_admin_token");
    if (saved) setToken(saved);
  }, []);

  const loadData = async (tok: string) => {
    try {
      const [ov, sh, pm] = await Promise.all([
        adminFetch("/admin/overview", tok),
        adminFetch(`/admin/shops?status_filter=${statusFilter}&search=${encodeURIComponent(search)}`, tok),
        adminFetch("/admin/payments", tok),
      ]);
      setOverview(ov);
      setShops(sh);
      setPayments(pm);
    } catch (e: any) {
      if (e.message.includes("401")) {
        localStorage.removeItem("shoppulse_admin_token");
        setToken(null);
      }
    }
  };

  useEffect(() => {
    if (token) loadData(token);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, statusFilter, search]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError("");
    try {
      const res = await adminFetch("/admin/login", null, {
        method: "POST",
        body: JSON.stringify({ email, password }),
      });
      localStorage.setItem("shoppulse_admin_token", res.access_token);
      setToken(res.access_token);
    } catch (err: any) {
      setAuthError(err.message);
    }
  };

  const handleStatusChange = async (shopId: string, status: string) => {
    if (!token) return;
    await adminFetch(`/admin/shops/${shopId}/status`, token, {
      method: "POST",
      body: JSON.stringify({ status }),
    });
    setMsg(`Shop status updated to ${status.toUpperCase()}.`);
    loadData(token);
  };

  const handlePlanChange = async (shopId: string, plan_tier: string) => {
    if (!token) return;
    await adminFetch(`/admin/shops/${shopId}/plan`, token, {
      method: "PATCH",
      body: JSON.stringify({ plan_tier }),
    });
    setMsg(`Plan updated to ${plan_tier.toUpperCase()}.`);
    loadData(token);
  };

  const handleMarkPaid = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !payShop) return;
    await adminFetch(`/admin/shops/${payShop.id}/mark-paid`, token, {
      method: "POST",
      body: JSON.stringify({
        amount: Number(payAmount),
        payment_method: payMethod,
        reference: payRef,
        period_days: payDays,
      }),
    });
    setPayShop(null);
    setPayRef("");
    setMsg(`Recorded payment for ${payShop.name} (+${payDays} days active).`);
    loadData(token);
  };

  const handleRunExpiry = async () => {
    if (!token) return;
    const res = await adminFetch("/admin/run-expiry-check", token, { method: "POST" });
    setMsg(`Expiry check complete: ${res.moved_to_grace} moved to grace period, ${res.moved_to_suspended} suspended.`);
    loadData(token);
  };

  if (!token) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center p-4">
        <form onSubmit={handleLogin} className="bg-slate-900 border border-slate-800 rounded-2xl p-8 max-w-sm w-full space-y-4 shadow-2xl">
          <div className="flex items-center gap-2.5 text-indigo-400">
            <ShieldAlert className="w-6 h-6" />
            <h1 className="text-lg font-bold text-white">Platform Super-Admin</h1>
          </div>
          <p className="text-xs text-slate-400">
            Sign in to view all registered shops, record subscription payments, and activate or stop accounts.
          </p>
          {authError && <div className="p-2.5 rounded-lg bg-red-500/20 border border-red-500/40 text-red-200 text-xs">{authError}</div>}
          <div>
            <label className="block text-xs text-slate-400 mb-1">Admin Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-lg bg-slate-800 border border-slate-700 px-3 py-2 text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">Admin Password</label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-lg bg-slate-800 border border-slate-700 px-3 py-2 text-sm text-white"
            />
          </div>
          <button type="submit" className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 font-semibold text-sm">
            Sign In to Admin Console
          </button>
          <div className="text-center pt-1">
            <Link href="/" className="text-xs text-slate-400 hover:text-white">
              ← Back to Shop Login
            </Link>
          </div>
        </form>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Top Bar */}
      <header className="bg-slate-950 text-white px-6 py-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-indigo-600 flex items-center justify-center">
            <ShieldAlert className="w-5 h-5" />
          </div>
          <div>
            <div className="font-bold text-sm">ShopPulse Platform Super-Admin</div>
            <div className="text-xs text-slate-400">Multi-Tenant SaaS Billing & Shop Control</div>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={handleRunExpiry}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-xs font-semibold"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Run Expiry Check
          </button>
          <button
            onClick={() => {
              localStorage.removeItem("shoppulse_admin_token");
              setToken(null);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold"
          >
            <LogOut className="w-3.5 h-3.5" /> Sign Out
          </button>
        </div>
      </header>

      <main className="max-w-7xl mx-auto p-4 md:p-8 space-y-6">
        {msg && (
          <div className="p-3 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-900 text-xs font-medium">
            {msg}
          </div>
        )}

        {/* SaaS Metrics Strip */}
        <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-4">
          <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
            <div className="text-xs text-slate-500 flex items-center justify-between">
              <span>Active MRR</span>
              <DollarSign className="w-4 h-4 text-emerald-600" />
            </div>
            <div className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
              ETB {overview?.mrr_etb?.toLocaleString() ?? 0}
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5">
              Collected: ETB {overview?.total_subscription_collected?.toLocaleString() ?? 0}
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
            <div className="text-xs text-slate-500 flex items-center justify-between">
              <span>Total Shops</span>
              <Store className="w-4 h-4 text-indigo-600" />
            </div>
            <div className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">{overview?.total_shops ?? 0}</div>
            <div className="text-[11px] text-slate-400 mt-0.5">Registered tenants</div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
            <div className="text-xs text-slate-500">Active Shops</div>
            <div className="text-2xl font-bold text-emerald-600 mt-1 tabular-nums">{overview?.active_shops ?? 0}</div>
            <div className="text-[11px] text-slate-400 mt-0.5">Paid & operational</div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
            <div className="text-xs text-slate-500">Grace Period (7d)</div>
            <div className="text-2xl font-bold text-amber-600 mt-1 tabular-nums">{overview?.grace_shops ?? 0}</div>
            <div className="text-[11px] text-slate-400 mt-0.5">Read-only overdue</div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
            <div className="text-xs text-slate-500">Stopped / Suspended</div>
            <div className="text-2xl font-bold text-red-600 mt-1 tabular-nums">{overview?.suspended_shops ?? 0}</div>
            <div className="text-[11px] text-slate-400 mt-0.5">Blocked until paid</div>
          </div>
        </div>

        {/* Search & Filter */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[240px] max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search shop name..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-white text-xs"
            />
          </div>
          <div className="inline-flex rounded-xl bg-white border border-slate-200 p-1 text-xs font-semibold">
            {["all", "active", "grace_period", "suspended"].map((st) => (
              <button
                key={st}
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 rounded-lg capitalize ${
                  statusFilter === st ? "bg-indigo-600 text-white" : "text-slate-600"
                }`}
              >
                {st.replace("_", " ")}
              </button>
            ))}
          </div>
        </div>

        {/* Mobile Shops Cards (< md) */}
        <div className="md:hidden space-y-3">
          {shops.map((s) => (
            <div key={`mob-${s.id}`} className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm space-y-3 text-xs">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-bold text-slate-900 text-sm">{s.name}</div>
                  <div className="text-slate-500">{s.owner_name} • {s.owner_email}</div>
                  <div className="text-slate-400 mt-0.5 capitalize">{s.plan_tier} • {s.staff_count} staff • {s.product_count} SKUs</div>
                </div>
                <span className={`px-2 py-0.5 rounded-full font-semibold capitalize shrink-0 ${
                  s.subscription_status === "active"
                    ? "bg-emerald-100 text-emerald-700"
                    : s.subscription_status === "grace_period"
                    ? "bg-amber-100 text-amber-800"
                    : "bg-red-100 text-red-700"
                }`}>
                  {s.subscription_status.replace("_", " ")}
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5 pt-2 border-t border-slate-100">
                <button onClick={() => openDetails(s.id)} className="px-2.5 py-1.5 rounded-lg bg-slate-100 text-slate-800 font-semibold">
                  Details
                </button>
                <button
                  onClick={() => {
                    setPayShop(s);
                    setPayAmount(String(s.plan_price_etb));
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold"
                >
                  Mark Paid (+30d)
                </button>
                {s.subscription_status !== "suspended" ? (
                  <button onClick={() => handleStatusChange(s.id, "suspended")} className="px-2.5 py-1.5 rounded-lg bg-red-100 text-red-700 font-semibold">
                    Stop
                  </button>
                ) : (
                  <button onClick={() => handleStatusChange(s.id, "active")} className="px-2.5 py-1.5 rounded-lg bg-indigo-600 text-white font-semibold">
                    Activate
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>

        {/* Desktop All Shops Table (>= md) */}
        <div className="hidden md:block bg-white rounded-xl border border-slate-200 shadow-sm overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase">
              <tr>
                <th className="px-4 py-3">Shop & Owner</th>
                <th className="px-4 py-3">Plan</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Next Due Date</th>
                <th className="px-4 py-3">Usage & Sales</th>
                <th className="px-4 py-3 text-right">Subscription Controls</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {shops.map((s) => (
                <tr key={s.id} className="hover:bg-slate-50/50">
                  <td className="px-4 py-3">
                    <div className="font-bold text-slate-900">{s.name}</div>
                    <div className="text-slate-500">{s.owner_name} ({s.owner_email})</div>
                  </td>
                  <td className="px-4 py-3">
                    <select
                      value={s.plan_tier}
                      onChange={(e) => handlePlanChange(s.id, e.target.value)}
                      className="border rounded-lg px-2 py-1 bg-white font-semibold capitalize"
                    >
                      <option value="starter">Starter (499)</option>
                      <option value="growth">Growth (1,299)</option>
                      <option value="business">Business (2,999)</option>
                    </select>
                  </td>
                  <td className="px-4 py-3">
                    <span className={`px-2.5 py-0.5 rounded-full font-semibold capitalize ${
                      s.subscription_status === "active"
                        ? "bg-emerald-100 text-emerald-700"
                        : s.subscription_status === "grace_period"
                        ? "bg-amber-100 text-amber-800"
                        : "bg-red-100 text-red-700"
                    }`}>
                      {s.subscription_status.replace("_", " ")}
                    </span>
                  </td>
                  <td className="px-4 py-3 tabular-nums text-slate-600">
                    {s.next_billing_date ? new Date(s.next_billing_date).toLocaleDateString() : "—"}
                  </td>
                  <td className="px-4 py-3 tabular-nums">
                    <div>{s.staff_count} staff • {s.product_count} SKUs</div>
                    <div className="text-slate-400">Sales: {s.currency} {s.sales_volume.toLocaleString()}</div>
                  </td>
                  <td className="px-4 py-3 text-right space-x-1.5 whitespace-nowrap">
                    <button
                      onClick={() => openDetails(s.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold"
                    >
                      <Eye className="w-3 h-3" /> Details
                    </button>
                    <button
                      onClick={() => {
                        setPayShop(s);
                        setPayAmount(String(s.plan_price_etb));
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
                    >
                      <CreditCard className="w-3 h-3" /> Mark Paid (+30d)
                    </button>
                    {s.subscription_status !== "grace_period" && (
                      <button
                        onClick={() => handleStatusChange(s.id, "grace_period")}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-900 font-semibold"
                      >
                        <PauseCircle className="w-3 h-3" /> Grace (7d)
                      </button>
                    )}
                    {s.subscription_status !== "suspended" ? (
                      <button
                        onClick={() => handleStatusChange(s.id, "suspended")}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-red-100 hover:bg-red-200 text-red-700 font-semibold"
                      >
                        <Ban className="w-3 h-3" /> Stop
                      </button>
                    ) : (
                      <button
                        onClick={() => handleStatusChange(s.id, "active")}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold"
                      >
                        <CheckCircle2 className="w-3 h-3" /> Activate
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Recent Platform Payments */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
          <div className="flex items-center gap-2 mb-3">
            <Clock className="w-4 h-4 text-slate-600" />
            <h2 className="font-bold text-slate-900 text-sm">Recent Subscription Payments</h2>
          </div>
          <div className="divide-y divide-slate-100 text-xs">
            {payments.map((p) => (
              <div key={p.id} className="py-2.5 flex flex-wrap justify-between gap-2">
                <div>
                  <span className="font-semibold text-slate-900">{p.shop_name}</span>{" "}
                  <span className="text-slate-400">via {p.payment_method.toUpperCase()}</span>
                  {p.reference && <span className="ml-2 font-mono text-slate-500">Ref: {p.reference}</span>}
                </div>
                <div className="tabular-nums font-bold text-emerald-700">
                  +{p.currency} {p.amount.toLocaleString()} ({p.period_days}d)
                </div>
              </div>
            ))}
            {payments.length === 0 && (
              <p className="py-4 text-center text-slate-400">No subscription payments recorded yet.</p>
            )}
          </div>
        </div>
      </main>

      {/* Shop Details Drawer */}
      {shopDetails && (
        <div className="fixed inset-0 bg-slate-900/50 flex justify-end z-50">
          <div className="bg-white w-full max-w-xl h-full overflow-y-auto p-6 shadow-2xl space-y-6 text-xs">
            <div className="flex items-start justify-between border-b border-slate-200 pb-4">
              <div>
                <h3 className="text-lg font-bold text-slate-900">{shopDetails.shop.name}</h3>
                <p className="text-slate-500 capitalize">
                  {shopDetails.shop.business_type} • {shopDetails.shop.plan_tier} plan • {shopDetails.shop.currency}
                </p>
              </div>
              <button onClick={() => setShopDetails(null)} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500">
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Operational Usage Grid */}
            <div className="grid grid-cols-3 gap-3">
              {[
                { label: "Staff Seats", val: shopDetails.usage.staff_count },
                { label: "Branches", val: shopDetails.usage.branch_count },
                { label: "Active SKUs", val: shopDetails.usage.product_count },
                { label: "Total Orders", val: shopDetails.usage.order_count },
                { label: "Vendors", val: shopDetails.usage.vendor_count },
                { label: "Customers", val: shopDetails.usage.customer_count },
              ].map((m) => (
                <div key={m.label} className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="text-slate-500">{m.label}</div>
                  <div className="text-lg font-bold text-slate-900 tabular-nums mt-0.5">{m.val}</div>
                </div>
              ))}
            </div>

            <div className="p-3 rounded-xl bg-indigo-50/70 border border-indigo-100 flex flex-wrap justify-between gap-2">
              <div>
                <span className="text-slate-500">Created:</span>{" "}
                <strong>{new Date(shopDetails.shop.created_at).toLocaleDateString()}</strong>
              </div>
              <div>
                <span className="text-slate-500">Last Sale:</span>{" "}
                <strong>
                  {shopDetails.usage.last_sale_at
                    ? new Date(shopDetails.usage.last_sale_at).toLocaleString()
                    : "No sales yet"}
                </strong>
              </div>
              <div>
                <span className="text-slate-500">Next Due:</span>{" "}
                <strong>
                  {shopDetails.shop.next_billing_date
                    ? new Date(shopDetails.shop.next_billing_date).toLocaleDateString()
                    : "—"}
                </strong>
              </div>
            </div>

            {/* Branches */}
            <div className="space-y-2">
              <h4 className="font-bold text-slate-900 flex items-center gap-1.5">
                <MapPin className="w-4 h-4 text-indigo-600" /> Branches ({shopDetails.branches.length})
              </h4>
              <div className="divide-y divide-slate-100 border rounded-xl">
                {shopDetails.branches.map((b: any) => (
                  <div key={b.id} className="p-2.5 flex justify-between">
                    <span className="font-semibold text-slate-800">{b.name}</span>
                    <span className="text-slate-400">{b.location || (b.is_main ? "Main" : "Branch")}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Staff */}
            <div className="space-y-2">
              <h4 className="font-bold text-slate-900 flex items-center gap-1.5">
                <Users className="w-4 h-4 text-indigo-600" /> Staff Members ({shopDetails.staff.length})
              </h4>
              <div className="divide-y divide-slate-100 border rounded-xl">
                {shopDetails.staff.map((u: any) => (
                  <div key={u.id} className="p-2.5 flex items-center justify-between">
                    <div>
                      <div className="font-semibold text-slate-800">{u.full_name}</div>
                      <div className="text-slate-400">{u.email}</div>
                    </div>
                    <div className="text-right">
                      <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 font-semibold capitalize">
                        {u.role}
                      </span>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        {u.last_active_at ? `Active ${new Date(u.last_active_at).toLocaleDateString()}` : "Never logged in"}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Subscription Payment History */}
            <div className="space-y-2">
              <h4 className="font-bold text-slate-900 flex items-center gap-1.5">
                <CreditCard className="w-4 h-4 text-emerald-600" /> Subscription Payments ({shopDetails.payments.length})
              </h4>
              <div className="divide-y divide-slate-100 border rounded-xl">
                {shopDetails.payments.map((p: any) => (
                  <div key={p.id} className="p-2.5 flex justify-between">
                    <div>
                      <span className="font-semibold uppercase">{p.payment_method}</span>
                      {p.reference && <span className="ml-2 text-slate-400 font-mono">{p.reference}</span>}
                    </div>
                    <div className="font-bold text-emerald-700 tabular-nums">
                      +{p.currency} {p.amount.toLocaleString()} ({p.period_days}d)
                    </div>
                  </div>
                ))}
                {shopDetails.payments.length === 0 && (
                  <div className="p-3 text-center text-slate-400">No payments recorded yet.</div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Mark Paid Modal */}
      {payShop && (
        <div className="fixed inset-0 bg-slate-900/50 flex items-center justify-center p-4 z-50">
          <form onSubmit={handleMarkPaid} className="bg-white rounded-2xl p-6 max-w-sm w-full space-y-3 text-xs">
            <h3 className="font-bold text-base text-slate-900">Record Payment: {payShop.name}</h3>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-slate-600 mb-1">Amount ({payShop.currency})</label>
                <input type="number" required value={payAmount} onChange={(e) => setPayAmount(e.target.value)} className="w-full border rounded-lg px-3 py-2" />
              </div>
              <div>
                <label className="block text-slate-600 mb-1">Extend Days</label>
                <input type="number" required value={payDays} onChange={(e) => setPayDays(Number(e.target.value))} className="w-full border rounded-lg px-3 py-2" />
              </div>
            </div>
            <div>
              <label className="block text-slate-600 mb-1">Payment Method</label>
              <select value={payMethod} onChange={(e) => setPayMethod(e.target.value)} className="w-full border rounded-lg px-3 py-2">
                <option value="telebirr">Telebirr</option>
                <option value="cbe">CBE Birr / Bank Transfer</option>
                <option value="chapa">Chapa</option>
                <option value="cash">Cash</option>
                <option value="stripe">Stripe / Card</option>
              </select>
            </div>
            <input value={payRef} onChange={(e) => setPayRef(e.target.value)} placeholder="Receipt / Transaction Ref (optional)" className="w-full border rounded-lg px-3 py-2" />
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setPayShop(null)} className="px-4 py-2 text-slate-600 font-semibold">Cancel</button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-emerald-600 text-white font-semibold">Confirm Payment & Activate</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
