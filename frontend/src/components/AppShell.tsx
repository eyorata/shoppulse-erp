"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  ShoppingCart,
  Package,
  Users,
  ClipboardCheck,
  CreditCard,
  ShieldCheck,
  LogOut,
  AlertTriangle,
  Store,
  WifiOff,
  RefreshCw,
  Menu,
  X,
  KeyRound,
  Plus,
} from "lucide-react";
import { getSession, clearSession, AuthSession, apiFetch, setSession, getActiveBranchId, setActiveBranchId, getDefaultRouteForRole } from "@/lib/api";
import { useI18n, LanguageSwitcher } from "@/lib/i18n";
import { ThemeToggle } from "@/lib/theme";

const NAV_ITEMS = [
  { href: "/dashboard", key: "nav_dashboard", icon: LayoutDashboard, roles: ["owner", "manager"] },
  { href: "/pos", key: "nav_pos", icon: ShoppingCart, roles: ["owner", "manager", "cashier"] },
  { href: "/inventory", key: "nav_inventory", icon: Package, roles: ["owner", "manager", "store_keeper"] },
  { href: "/credit-vendors", key: "nav_credit", icon: Users, roles: ["owner", "manager", "store_keeper", "cashier"] },
  { href: "/operations", key: "nav_operations", icon: ClipboardCheck, roles: ["owner", "manager", "cashier"] },
  { href: "/team", key: "nav_team", icon: ShieldCheck, roles: ["owner", "manager"] },
  { href: "/security", key: "nav_security", icon: KeyRound, roles: ["owner", "manager", "store_keeper", "cashier"] },
  { href: "/billing", key: "nav_billing", icon: CreditCard, roles: ["owner"] },
];

export default function AppShell({ children }: { children: React.ReactNode }) {
  const { t } = useI18n();
  const pathname = usePathname();
  const router = useRouter();
  const [session, setLocalSession] = useState<AuthSession | null>(null);
  const [offlineCount, setOfflineCount] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [newPass, setNewPass] = useState("");
  const [passErr, setPassErr] = useState("");
  const [shops, setShops] = useState<any[]>([]);
  const [branchId, setBranchId] = useState("all");
  const [showAddBranch, setShowAddBranch] = useState(false);
  const [newBranchName, setNewBranchName] = useState("");
  const [newBranchLoc, setNewBranchLoc] = useState("");
  const [branchErr, setBranchErr] = useState("");

  useEffect(() => {
    const s = getSession();
    if (!s) {
      router.push("/");
      return;
    }
    setLocalSession(s);
    setBranchId(getActiveBranchId());

    // Role-based route guard: redirect if user visits a page not allowed for their role
    const matchedNav = NAV_ITEMS.find((item) => pathname.startsWith(item.href));
    if (matchedNav && !matchedNav.roles.includes(s.user.role)) {
      router.replace(getDefaultRouteForRole(s.user.role));
      return;
    }

    apiFetch("/team/shops").then(setShops).catch(() => {});

    // Refresh tenant status silently
    apiFetch("/auth/me")
      .then((me) => {
        const updated = { ...s, user: me.user, tenant: me.tenant };
        setSession(updated);
        setLocalSession(updated);
      })
      .catch(() => {});

    const q = JSON.parse(localStorage.getItem("shoppulse_offline_sales") || "[]");
    setOfflineCount(q.length);
  }, [pathname, router]);

  const handleSyncOffline = async () => {
    const queue = JSON.parse(localStorage.getItem("shoppulse_offline_sales") || "[]");
    if (queue.length === 0) return;
    setSyncing(true);
    const remaining = [];
    for (const tx of queue) {
      try {
        await apiFetch("/sales", { method: "POST", body: JSON.stringify(tx) });
      } catch {
        remaining.push(tx);
      }
    }
    localStorage.setItem("shoppulse_offline_sales", JSON.stringify(remaining));
    setOfflineCount(remaining.length);
    setSyncing(false);
    window.location.reload();
  };

  const handleLogout = () => {
    clearSession();
    router.push("/");
  };

  if (!session) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-slate-500">
        Loading workspace...
      </div>
    );
  }

  const isGrace = session.tenant.subscription_status === "grace_period";

  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-slate-50">
      {/* Mobile Sticky Top Header */}
      <header className="md:hidden sticky top-0 z-30 bg-slate-900 text-white px-4 py-3 flex items-center justify-between border-b border-slate-800">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            onClick={() => setMobileOpen(true)}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700"
            aria-label="Open menu"
          >
            <Menu className="w-5 h-5" />
          </button>
          <div className="font-semibold text-sm truncate">{session.tenant.name}</div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <ThemeToggle dark />
          <LanguageSwitcher dark />
          <Link
            href="/pos"
            className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-semibold flex items-center gap-1.5"
          >
            <ShoppingCart className="w-3.5 h-3.5" /> POS
          </Link>
        </div>
      </header>

      {/* Mobile Backdrop */}
      {mobileOpen && (
        <div
          onClick={() => setMobileOpen(false)}
          className="fixed inset-0 bg-slate-950/60 z-40 md:hidden"
        />
      )}

      {/* Sidebar (Drawer on mobile, fixed rail on desktop) */}
      <aside
        className={`fixed md:sticky top-0 left-0 z-50 h-screen w-64 bg-slate-900 text-slate-100 flex flex-col shrink-0 transition-transform duration-200 ${
          mobileOpen ? "translate-x-0" : "-translate-x-full md:translate-x-0"
        }`}
      >
        <div className="p-5 border-b border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-indigo-500 flex items-center justify-center font-bold text-white shrink-0">
              <Store className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="font-semibold text-sm truncate">{session.tenant.name}</div>
              <div className="text-xs text-slate-400 capitalize">
                {session.tenant.business_type} • {session.tenant.plan_tier}
              </div>
            </div>
          </div>
          <button onClick={() => setMobileOpen(false)} className="md:hidden p-1 text-slate-400 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {shops.length > 0 && (
            <div className="px-2 pb-3 mb-2 border-b border-slate-800 space-y-2">
              <div className="flex items-center justify-between">
                <label className="block text-[10px] uppercase tracking-wider text-slate-400">
                  Active Branch
                </label>
                {session.user.role === "owner" && (
                  <button
                    type="button"
                    onClick={() => { setBranchErr(""); setShowAddBranch(true); }}
                    className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-indigo-400 hover:text-indigo-300"
                  >
                    <Plus className="w-3 h-3" /> Branch ({shops.length}/
                    {session.tenant.plan_tier === "business" ? 5 : session.tenant.plan_tier === "growth" ? 2 : 1})
                  </button>
                )}
              </div>
              <select
                value={branchId}
                onChange={(e) => {
                  setActiveBranchId(e.target.value);
                  setBranchId(e.target.value);
                  window.location.reload();
                }}
                className="w-full rounded-lg bg-slate-800 border border-slate-700 px-2.5 py-1.5 text-xs text-white"
              >
                {session.user.role === "owner" && (
                  <option value="all">All Branches (Whole Business)</option>
                )}
                {shops.map((sh) => (
                  <option key={sh.id} value={sh.id}>
                    {sh.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          {NAV_ITEMS.filter((item) => item.roles.includes(session.user.role)).map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                  active
                    ? "bg-indigo-600 text-white"
                    : "text-slate-300 hover:bg-slate-800 hover:text-white"
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{t(item.key)}</span>
              </Link>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-800 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <ThemeToggle dark />
            <LanguageSwitcher dark />
          </div>
          <div className="flex items-center justify-between text-xs text-slate-400">
            <div>
              <div className="text-slate-200 font-medium">{session.user.full_name}</div>
              <div className="capitalize">{session.user.role}</div>
            </div>
            <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 font-mono">
              {session.tenant.currency}
            </span>
          </div>
          <button
            onClick={handleLogout}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 transition"
          >
            <LogOut className="w-3.5 h-3.5" />
            {t("sign_out")}
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        {isGrace && (
          <div className="bg-amber-50 border-b border-amber-200 px-6 py-3 flex flex-wrap items-center justify-between gap-3 text-amber-900 text-sm">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>
                <strong>Read-Only Grace Period:</strong> Your subscription payment is overdue. You can still view all reports and data, but new sales & edits are paused.
              </span>
            </div>
            <Link
              href="/billing"
              className="px-3 py-1 rounded-md bg-amber-600 text-white text-xs font-semibold hover:bg-amber-700"
            >
              Renew Subscription
            </Link>
          </div>
        )}

        {offlineCount > 0 && (
          <div className="bg-indigo-50 border-b border-indigo-200 px-6 py-2.5 flex items-center justify-between text-indigo-900 text-sm">
            <div className="flex items-center gap-2">
              <WifiOff className="w-4 h-4 text-indigo-600" />
              <span>
                <strong>{offlineCount} offline POS sale(s)</strong> queued locally waiting to sync.
              </span>
            </div>
            <button
              onClick={handleSyncOffline}
              disabled={syncing}
              className="flex items-center gap-1.5 px-3 py-1 rounded-md bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncing ? "animate-spin" : ""}`} />
              {syncing ? "Syncing..." : "Sync Now"}
            </button>
          </div>
        )}

        <main className="flex-1 p-3 sm:p-5 md:p-8 pb-24 md:pb-8 max-w-7xl w-full mx-auto overflow-x-auto">
          {children}
        </main>
      </div>

      {/* Bottom Mobile Navigation Bar (thumb-friendly on phones) */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-slate-200 flex items-center justify-around px-1 py-1.5 shadow-lg">
        {NAV_ITEMS.filter((item) => item.roles.includes(session.user.role))
          .slice(0, 4)
          .map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href;
            return (
              <Link
                key={`mob-${item.href}`}
                href={item.href}
                className={`flex flex-col items-center justify-center px-2 py-1 rounded-lg text-[10px] font-semibold min-w-0 ${
                  active ? "text-indigo-600" : "text-slate-500"
                }`}
              >
                <Icon className="w-4 h-4 mb-0.5" />
                <span className="truncate max-w-[68px]">{t(item.key).split(" ")[0]}</span>
              </Link>
            );
          })}
        <button
          onClick={() => setMobileOpen(true)}
          className="flex flex-col items-center justify-center px-2 py-1 rounded-lg text-[10px] font-semibold text-slate-500"
        >
          <Menu className="w-4 h-4 mb-0.5" />
          <span>Menu</span>
        </button>
      </nav>

      {/* Force Password Change on First Login */}
      {(session.user as any).must_change_password && (
        <div className="fixed inset-0 bg-slate-950/70 flex items-center justify-center p-4 z-50">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setPassErr("");
              try {
                await apiFetch("/auth/change-password", {
                  method: "POST",
                  body: JSON.stringify({ new_password: newPass }),
                });
                const updated = {
                  ...session,
                  user: { ...session.user, must_change_password: false },
                };
                setSession(updated);
                setLocalSession(updated);
              } catch (err: any) {
                setPassErr(err.message);
              }
            }}
            className="bg-white rounded-2xl p-6 max-w-sm w-full space-y-4 text-xs shadow-2xl"
          >
            <div className="flex items-center gap-2 text-indigo-600">
              <KeyRound className="w-5 h-5" />
              <h3 className="font-bold text-base text-slate-900">Set Your New Password</h3>
            </div>
            <p className="text-slate-600">
              You signed in with a temporary password. Please set a personal password (at least 6 characters) to continue.
            </p>
            {passErr && <div className="p-2 rounded bg-red-50 text-red-700">{passErr}</div>}
            <input
              type="password"
              required
              minLength={6}
              value={newPass}
              onChange={(e) => setNewPass(e.target.value)}
              placeholder="New password (min 6 chars)"
              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
            />
            <button type="submit" className="w-full py-2.5 rounded-xl bg-indigo-600 text-white font-semibold">
              Save Password & Continue
            </button>
          </form>
        </div>
      )}

      {showAddBranch && (
        <div className="fixed inset-0 bg-slate-950/60 flex items-center justify-center p-4 z-50">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setBranchErr("");
              try {
                const created = await apiFetch("/team/shops", {
                  method: "POST",
                  body: JSON.stringify({ name: newBranchName.trim(), location: newBranchLoc.trim() }),
                });
                setShops((prev) => [...prev, created]);
                setNewBranchName("");
                setNewBranchLoc("");
                setShowAddBranch(false);
              } catch (err: any) {
                setBranchErr(err.message || "Could not add branch.");
              }
            }}
            className="bg-white rounded-2xl p-6 max-w-sm w-full space-y-4 text-xs shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base text-slate-900">Add New Branch</h3>
              <button type="button" onClick={() => setShowAddBranch(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="text-slate-500">
              Plan: <span className="font-semibold capitalize">{session.tenant.plan_tier}</span> ({shops.length}/
              {session.tenant.plan_tier === "business" ? 5 : session.tenant.plan_tier === "growth" ? 2 : 1} branches used)
            </div>
            {branchErr && (
              <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-red-700 space-y-1">
                <div>{branchErr}</div>
                <Link href="/billing" onClick={() => setShowAddBranch(false)} className="inline-block font-bold underline text-indigo-700">
                  Upgrade Subscription Plan →
                </Link>
              </div>
            )}
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Branch Name *</label>
              <input
                required
                minLength={2}
                value={newBranchName}
                onChange={(e) => setNewBranchName(e.target.value)}
                placeholder="e.g., Bole Branch"
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Location (Optional)</label>
              <input
                value={newBranchLoc}
                onChange={(e) => setNewBranchLoc(e.target.value)}
                placeholder="e.g., Bole Medhanialem"
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
              />
            </div>
            <button type="submit" className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold">
              Create Branch
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
