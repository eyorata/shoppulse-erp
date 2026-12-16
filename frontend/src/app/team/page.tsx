"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import AppShell from "@/components/AppShell";
import { apiFetch, getSession } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import {
  UserPlus,
  Shield,
  Sliders,
  Ban,
  CheckCircle2,
  KeyRound,
  Trash2,
  Store,
  Copy,
} from "lucide-react";

const ROLE_OPTIONS = [
  { id: "cashier", label: "Cashier", desc: "Can sell and close shift." },
  { id: "store_keeper", label: "Store Keeper", desc: "Can manage stock, products, purchases, and branch transfers." },
  { id: "manager", label: "Manager", desc: "Can manage stock, purchases, and staff." },
  { id: "owner", label: "Owner", desc: "Full access including reports and billing." },
];

const PERM_LABELS: { key: string; label: string }[] = [
  { key: "can_give_discounts", label: "Can give discounts" },
  { key: "can_void_sales", label: "Can void sales" },
  { key: "can_edit_prices", label: "Can edit prices" },
  { key: "can_see_profit", label: "Can see profit" },
  { key: "can_view_reports", label: "Can view reports" },
  { key: "can_adjust_stock", label: "Can adjust stock" },
];

export default function TeamPage() {
  const { t } = useI18n();
  const [members, setMembers] = useState<any[]>([]);
  const [shops, setShops] = useState<any[]>([]);
  const [seatUsage, setSeatUsage] = useState<any>(null);
  const [allowMgrPromote, setAllowMgrPromote] = useState(false);
  const [filterShop, setFilterShop] = useState("");
  const [filterRole, setFilterRole] = useState("all");
  const [currentUserRole, setCurrentUserRole] = useState("owner");

  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");

  // Invite modal
  const [showInvite, setShowInvite] = useState(false);
  const [invName, setInvName] = useState("");
  const [invContact, setInvContact] = useState("");
  const [invShops, setInvShops] = useState<string[]>([]);
  const [invRole, setInvRole] = useState("cashier");
  const [useInviteLink, setUseInviteLink] = useState(true);
  const [invPass, setInvPass] = useState("ShopPulse2026!");
  const [inviteResult, setInviteResult] = useState<any>(null);

  // Add Shop modal
  const [showAddShop, setShowAddShop] = useState(false);
  const [newShopName, setNewShopName] = useState("");
  const [newShopLoc, setNewShopLoc] = useState("");

  // Sensitive Action Confirmation modal (Role change, Shop change, Remove)
  const [confirmAction, setConfirmAction] = useState<{
    title: string;
    effect: string;
    type: "role" | "shop" | "remove";
    member: any;
    newVal?: string;
  } | null>(null);
  const [authSecret, setAuthSecret] = useState("");

  // Permissions modal
  const [permTarget, setPermTarget] = useState<any>(null);
  const [permState, setPermState] = useState<Record<string, boolean>>({});

  // Reset creds modal
  const [resetTarget, setResetTarget] = useState<any>(null);
  const [resetPass, setResetPass] = useState("");
  const [resetPin, setResetPin] = useState("");

  const load = () => {
    const q = new URLSearchParams();
    if (filterShop) q.set("shop_id", filterShop);
    if (filterRole !== "all") q.set("role", filterRole);

    apiFetch(`/team/members?${q.toString()}`)
      .then((res) => {
        setMembers(res.members || []);
        setSeatUsage(res.seat_usage);
        setAllowMgrPromote(Boolean(res.allow_managers_promote_to_manager));
      })
      .catch((e) => setErr(e.message));

    apiFetch("/team/shops").then((s) => {
      setShops(s);
      if (s.length > 0 && invShops.length === 0) setInvShops([s[0].id]);
    }).catch(() => {});
  };

  useEffect(() => {
    const s = getSession();
    if (s?.user?.role) setCurrentUserRole(s.user.role);
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterShop, filterRole]);

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    try {
      const res = await apiFetch("/team/invite", {
        method: "POST",
        body: JSON.stringify({
          full_name: invName,
          email_or_phone: invContact,
          shop_ids: invShops,
          role: invRole,
          use_invite_link: useInviteLink,
          temp_password: useInviteLink ? undefined : invPass,
        }),
      });
      const origin = typeof window !== "undefined" ? window.location.origin : "";
      const link = res.invite_token
        ? `${origin}/?invite_token=${encodeURIComponent(res.invite_token)}`
        : `${origin}/?invite=${res.user_id}&email=${encodeURIComponent(res.email)}`;
      setInviteResult({ ...res, invite_link: link });
      setInvName("");
      setInvContact("");
      load();
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const handleConfirmSensitive = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!confirmAction) return;
    setErr("");
    try {
      const m = confirmAction.member;
      if (confirmAction.type === "role") {
        await apiFetch(`/team/members/${m.id}/role`, {
          method: "PATCH",
          body: JSON.stringify({ role: confirmAction.newVal, auth_secret: authSecret }),
        });
      } else if (confirmAction.type === "shop") {
        await apiFetch(`/team/members/${m.id}/shop`, {
          method: "PATCH",
          body: JSON.stringify({ shop_id: confirmAction.newVal, auth_secret: authSecret }),
        });
      } else if (confirmAction.type === "remove") {
        await apiFetch(`/team/members/${m.id}/remove`, {
          method: "POST",
          body: JSON.stringify({ auth_secret: authSecret }),
        });
      }
      setConfirmAction(null);
      setAuthSecret("");
      setMsg("Team access updated and logged.");
      load();
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const seatsFull = seatUsage && seatUsage.max !== null && seatUsage.used >= seatUsage.max;

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">{t("team_title")}</h1>
            <p className="text-sm text-slate-500">
              {t("team_sub")}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {currentUserRole === "owner" && (
              <button
                onClick={() => setShowAddShop(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700"
              >
                <Store className="w-3.5 h-3.5 text-indigo-600" /> {t("team_add_shop")}
              </button>
            )}
            <button
              onClick={() => {
                setInviteResult(null);
                setShowInvite(true);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold"
            >
              <UserPlus className="w-4 h-4" /> {t("team_invite")}
            </button>
          </div>
        </div>

        {/* Seat Usage Banner */}
        {seatUsage && (
          <div className={`p-4 rounded-xl border flex flex-wrap items-center justify-between gap-3 text-xs ${
            seatsFull ? "bg-amber-50 border-amber-200 text-amber-900" : "bg-white border-slate-200 text-slate-700"
          }`}>
            <div>
              <strong>
                You have used {seatUsage.used} of {seatUsage.max ?? "Unlimited"} seats
              </strong>{" "}
              ({seatUsage.plan_name} plan).
              {seatsFull && " Upgrade to add more staff."}
            </div>
            <div className="flex items-center gap-4">
              {currentUserRole === "owner" && (
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={allowMgrPromote}
                    onChange={async (e) => {
                      const val = e.target.checked;
                      await apiFetch("/team/settings", {
                        method: "PATCH",
                        body: JSON.stringify({ allow_managers_promote_to_manager: val }),
                      });
                      setAllowMgrPromote(val);
                    }}
                  />
                  <span>Allow managers to promote cashiers to manager</span>
                </label>
              )}
              {seatsFull && (
                <Link href="/billing" className="px-3 py-1.5 rounded-lg bg-amber-600 text-white font-semibold hover:bg-amber-700">
                  Upgrade Plan
                </Link>
              )}
            </div>
          </div>
        )}

        {msg && <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs">{msg}</div>}
        {err && <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs">{err}</div>}

        {/* Filters */}
        <div className="flex flex-wrap gap-3 text-xs">
          <select value={filterShop} onChange={(e) => setFilterShop(e.target.value)} className="border border-slate-200 rounded-lg px-3 py-2 bg-white">
            <option value="">All Accessible Shops</option>
            {shops.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
          <select value={filterRole} onChange={(e) => setFilterRole(e.target.value)} className="border border-slate-200 rounded-lg px-3 py-2 bg-white">
            <option value="all">All Roles</option>
            <option value="owner">Owner</option>
            <option value="manager">Manager</option>
            <option value="store_keeper">Store Keeper</option>
            <option value="cashier">Cashier</option>
          </select>
        </div>

        {/* Mobile Team Cards (< md) */}
        <div className="md:hidden space-y-3">
          {members.map((m) => (
            <div key={`mob-${m.id}`} className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm space-y-3 text-xs">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-bold text-slate-900 text-sm">{m.full_name}</div>
                  <div className="text-slate-400">{m.email}</div>
                  <div className="text-slate-600 mt-0.5">{m.shop_name}</div>
                </div>
                <div className="text-right space-y-1">
                  <span className="inline-block px-2 py-0.5 rounded-full font-semibold capitalize bg-indigo-50 text-indigo-700">
                    {m.role.replace("_", " ")}
                  </span>
                  <div>
                    <span className={`px-2 py-0.5 rounded-full font-semibold capitalize ${
                      m.status === "active" ? "bg-emerald-100 text-emerald-700" : "bg-red-100 text-red-700"
                    }`}>
                      {m.status}
                    </span>
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5 pt-2 border-t border-slate-100">
                <button
                  onClick={() => {
                    setPermTarget(m);
                    setPermState(m.custom_permissions || {});
                  }}
                  className="px-2.5 py-1 rounded bg-slate-100 text-slate-700 font-semibold"
                >
                  Permissions
                </button>
                <button
                  onClick={() => {
                    setResetTarget(m);
                    setResetPass("");
                    setResetPin("");
                  }}
                  className="px-2.5 py-1 rounded bg-slate-100 text-slate-700 font-semibold"
                >
                  Reset PIN/Pass
                </button>
                {m.status === "active" ? (
                  <button
                    onClick={async () => {
                      setErr("");
                      try {
                        await apiFetch(`/team/members/${m.id}/suspend`, { method: "POST" });
                        load();
                      } catch (e: any) {
                        setErr(e.message);
                      }
                    }}
                    className="px-2.5 py-1 rounded bg-amber-50 text-amber-800 font-semibold"
                  >
                    Suspend
                  </button>
                ) : (
                  <button
                    onClick={async () => {
                      await apiFetch(`/team/members/${m.id}/activate`, { method: "POST" });
                      load();
                    }}
                    className="px-2.5 py-1 rounded bg-emerald-50 text-emerald-700 font-semibold"
                  >
                    Activate
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>

        {/* Desktop Team Table (>= md) */}
        <div className="hidden md:block bg-white rounded-xl border border-slate-200 shadow-sm overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase">
              <tr>
                <th className="px-4 py-3">User</th>
                <th className="px-4 py-3">Shop</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Last Active</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {members.map((m) => (
                <tr key={m.id} className="hover:bg-slate-50/50">
                  <td className="px-4 py-3">
                    <div className="font-semibold text-slate-900">{m.full_name}</div>
                    <div className="text-slate-400">{m.email}</div>
                  </td>
                  <td className="px-4 py-3 text-slate-700">{m.shop_name}</td>
                  <td className="px-4 py-3">
                    <span className={`px-2 py-0.5 rounded-full font-semibold capitalize ${
                      m.role === "owner" ? "bg-indigo-100 text-indigo-800" :
                      m.role === "manager" ? "bg-sky-100 text-sky-800" : "bg-slate-100 text-slate-700"
                    }`}>
                      {m.role}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <span className={`px-2 py-0.5 rounded-full font-semibold capitalize ${
                      m.status === "active" ? "bg-emerald-100 text-emerald-700" : "bg-red-100 text-red-700"
                    }`}>
                      {m.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-slate-400">
                    {m.last_active_at ? new Date(m.last_active_at).toLocaleString() : "Never"}
                  </td>
                  <td className="px-4 py-3 text-right space-x-1">
                    <select
                      value={m.role}
                      onChange={(e) =>
                        setConfirmAction({
                          title: `Change Role for ${m.full_name}`,
                          effect: `${m.full_name} will change from ${m.role} to ${e.target.value} in ${m.shop_name}, and their active session will refresh.`,
                          type: "role",
                          member: m,
                          newVal: e.target.value,
                        })
                      }
                      className="border rounded px-1.5 py-1 text-[11px] bg-white"
                    >
                      <option value="cashier">Cashier</option>
                      <option value="store_keeper">Store Keeper</option>
                      <option value="manager">Manager</option>
                      <option value="owner">Owner</option>
                    </select>

                    {shops.length > 1 && (
                      <select
                        value={m.shop_id}
                        onChange={(e) => {
                          const targetShop = shops.find((s) => s.id === e.target.value);
                          setConfirmAction({
                            title: `Move ${m.full_name} to ${targetShop?.name}`,
                            effect: `${m.full_name} will lose access to ${m.shop_name} and gain access to ${targetShop?.name}.`,
                            type: "shop",
                            member: m,
                            newVal: e.target.value,
                          });
                        }}
                        className="border rounded px-1.5 py-1 text-[11px] bg-white"
                      >
                        {shops.map((s) => (
                          <option key={s.id} value={s.id}>{s.name}</option>
                        ))}
                      </select>
                    )}

                    <button
                      onClick={() => {
                        setPermTarget(m);
                        setPermState(m.custom_permissions || {});
                      }}
                      className="px-2 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-700"
                      title="Advanced Permissions"
                    >
                      <Sliders className="w-3 h-3 inline" />
                    </button>

                    <button
                      onClick={() => {
                        setResetTarget(m);
                        setResetPass("");
                        setResetPin("");
                      }}
                      className="px-2 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-700"
                      title="Reset Password / PIN"
                    >
                      <KeyRound className="w-3 h-3 inline" />
                    </button>

                    {m.status === "active" ? (
                      <button
                        onClick={async () => {
                          setErr("");
                          try {
                            await apiFetch(`/team/members/${m.id}/suspend`, { method: "POST" });
                            load();
                          } catch (e: any) {
                            setErr(e.message);
                          }
                        }}
                        className="px-2 py-1 rounded bg-amber-50 hover:bg-amber-100 text-amber-800 font-semibold"
                        title="Suspend (blocks login immediately)"
                      >
                        <Ban className="w-3 h-3 inline" />
                      </button>
                    ) : (
                      <button
                        onClick={async () => {
                          await apiFetch(`/team/members/${m.id}/activate`, { method: "POST" });
                          load();
                        }}
                        className="px-2 py-1 rounded bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-semibold"
                        title="Activate"
                      >
                        <CheckCircle2 className="w-3 h-3 inline" />
                      </button>
                    )}

                    <button
                      onClick={() =>
                        setConfirmAction({
                          title: `Remove ${m.full_name} from ${m.shop_name}?`,
                          effect: `${m.full_name} will no longer be able to log in to ${m.shop_name}. Past sales and audit history will be preserved.`,
                          type: "remove",
                          member: m,
                        })
                      }
                      className="px-2 py-1 rounded bg-red-50 hover:bg-red-100 text-red-700"
                      title="Remove from shop"
                    >
                      <Trash2 className="w-3 h-3 inline" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Invite User Modal */}
      {showInvite && (
        <div className="fixed inset-0 bg-slate-900/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl p-6 max-w-md w-full space-y-4 text-xs max-h-[90vh] overflow-y-auto">
            <h3 className="font-bold text-base text-slate-900">Invite Team Member</h3>
            {inviteResult ? (
              <div className="space-y-3">
                <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800">
                  User invited! They will be asked to change their temporary password on first login.
                </div>
                <div className="p-3 rounded-lg bg-slate-50 border space-y-1.5">
                  <div><strong>Login:</strong> {inviteResult.email}</div>
                  <div><strong>Temp Password:</strong> <code className="font-mono">{inviteResult.temp_password}</code></div>
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <span className="truncate text-indigo-600">{inviteResult.invite_link}</span>
                    <button
                      onClick={() => navigator.clipboard.writeText(inviteResult.invite_link)}
                      className="px-2 py-1 rounded bg-indigo-600 text-white font-semibold shrink-0 flex items-center gap-1"
                    >
                      <Copy className="w-3 h-3" /> Copy
                    </button>
                  </div>
                </div>
                <button onClick={() => setShowInvite(false)} className="w-full py-2.5 rounded-lg bg-slate-900 text-white font-semibold">
                  Done
                </button>
              </div>
            ) : (
              <form onSubmit={handleInvite} className="space-y-3">
                <input required value={invName} onChange={(e) => setInvName(e.target.value)} placeholder="Full Name (e.g., Abebe Kebede)" className="w-full border rounded-lg px-3 py-2" />
                <input required value={invContact} onChange={(e) => setInvContact(e.target.value)} placeholder="Email or Phone (+251...)" className="w-full border rounded-lg px-3 py-2" />
                <label className="flex items-center gap-2 text-slate-700 cursor-pointer">
                  <input type="checkbox" checked={useInviteLink} onChange={(e) => setUseInviteLink(e.target.checked)} />
                  <span>Send single-use 48h invite link (user sets their own password)</span>
                </label>
                {!useInviteLink && (
                  <input required minLength={8} value={invPass} onChange={(e) => setInvPass(e.target.value)} placeholder="Temporary Password (min 8 chars)" className="w-full border rounded-lg px-3 py-2" />
                )}

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Assign Shop(s)</label>
                  <div className="space-y-1 border rounded-lg p-2">
                    {shops.map((s) => (
                      <label key={s.id} className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={invShops.includes(s.id)}
                          onChange={(e) =>
                            setInvShops((prev) =>
                              e.target.checked ? [...prev, s.id] : prev.filter((id) => id !== s.id)
                            )
                          }
                        />
                        <span>{s.name}</span>
                      </label>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Role</label>
                  <div className="space-y-1.5">
                    {ROLE_OPTIONS.map((r) => (
                      <label
                        key={r.id}
                        className={`block p-2.5 rounded-lg border cursor-pointer ${
                          invRole === r.id ? "border-indigo-600 bg-indigo-50" : "border-slate-200"
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <input type="radio" name="role" checked={invRole === r.id} onChange={() => setInvRole(r.id)} />
                          <span className="font-bold text-slate-900">{r.label}</span>
                        </div>
                        <div className="text-slate-500 ml-5">{r.desc}</div>
                      </label>
                    ))}
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button type="button" onClick={() => setShowInvite(false)} className="px-4 py-2 text-slate-600 font-semibold">Cancel</button>
                  <button type="submit" className="px-4 py-2 rounded-lg bg-indigo-600 text-white font-semibold">Send Invite</button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Confirmation Dialog for Sensitive Actions */}
      {confirmAction && (
        <div className="fixed inset-0 bg-slate-900/50 flex items-center justify-center p-4 z-50">
          <form onSubmit={handleConfirmSensitive} className="bg-white rounded-xl p-6 max-w-sm w-full space-y-4 text-xs">
            <div className="flex items-center gap-2 text-amber-700">
              <Shield className="w-5 h-5" />
              <h3 className="font-bold text-sm">{confirmAction.title}</h3>
            </div>
            <p className="text-slate-600 bg-amber-50 border border-amber-200 p-3 rounded-lg">
              {confirmAction.effect}
            </p>
            <input
              type="password"
              required
              value={authSecret}
              onChange={(e) => setAuthSecret(e.target.value)}
              placeholder="Re-enter your PIN or Password to confirm"
              className="w-full border rounded-lg px-3 py-2 text-sm"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setConfirmAction(null)} className="px-4 py-2 text-slate-600 font-semibold">Cancel</button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-indigo-600 text-white font-semibold">Confirm</button>
            </div>
          </form>
        </div>
      )}

      {/* Advanced Permissions Modal */}
      {permTarget && (
        <div className="fixed inset-0 bg-slate-900/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl p-6 max-w-sm w-full space-y-4 text-xs">
            <h3 className="font-bold text-sm text-slate-900">Permissions: {permTarget.full_name}</h3>
            <div className="space-y-2">
              {PERM_LABELS.map((p) => (
                <label key={p.key} className="flex items-center justify-between p-2 rounded-lg bg-slate-50 cursor-pointer">
                  <span>{p.label}</span>
                  <input
                    type="checkbox"
                    checked={Boolean(permState[p.key])}
                    onChange={(e) => setPermState({ ...permState, [p.key]: e.target.checked })}
                  />
                </label>
              ))}
            </div>
            <div className="flex justify-end gap-2">
              <button onClick={() => setPermTarget(null)} className="px-4 py-2 text-slate-600 font-semibold">Cancel</button>
              <button
                onClick={async () => {
                  await apiFetch(`/team/members/${permTarget.id}/permissions`, {
                    method: "PATCH",
                    body: JSON.stringify({ custom_permissions: permState }),
                  });
                  setPermTarget(null);
                  load();
                }}
                className="px-4 py-2 rounded-lg bg-indigo-600 text-white font-semibold"
              >
                Save Permissions
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reset Password / PIN Modal */}
      {resetTarget && (
        <div className="fixed inset-0 bg-slate-900/50 flex items-center justify-center p-4 z-50">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await apiFetch(`/team/members/${resetTarget.id}/reset-credentials`, {
                method: "POST",
                body: JSON.stringify({
                  new_password: resetPass || undefined,
                  new_pin: resetPin || undefined,
                }),
              });
              setResetTarget(null);
              setMsg("Credentials reset.");
            }}
            className="bg-white rounded-xl p-6 max-w-sm w-full space-y-3 text-xs"
          >
            <h3 className="font-bold text-sm">Reset Password / PIN for {resetTarget.full_name}</h3>
            <input value={resetPass} onChange={(e) => setResetPass(e.target.value)} placeholder="New Temporary Password (optional)" className="w-full border rounded-lg px-3 py-2" />
            <input value={resetPin} onChange={(e) => setResetPin(e.target.value)} placeholder="New 4-digit PIN (optional)" className="w-full border rounded-lg px-3 py-2 font-mono" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setResetTarget(null)} className="px-4 py-2 text-slate-600 font-semibold">Cancel</button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-indigo-600 text-white font-semibold">Reset</button>
            </div>
          </form>
        </div>
      )}

      {/* Add Shop Modal */}
      {showAddShop && (
        <div className="fixed inset-0 bg-slate-900/50 flex items-center justify-center p-4 z-50">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setErr("");
              try {
                await apiFetch("/team/shops", {
                  method: "POST",
                  body: JSON.stringify({ name: newShopName, location: newShopLoc }),
                });
                setShowAddShop(false);
                setNewShopName("");
                setNewShopLoc("");
                load();
              } catch (e: any) {
                setErr(e.message);
              }
            }}
            className="bg-white rounded-xl p-6 max-w-sm w-full space-y-3 text-xs"
          >
            <h3 className="font-bold text-sm">Add New Shop / Branch</h3>
            <input required value={newShopName} onChange={(e) => setNewShopName(e.target.value)} placeholder="Shop Name (e.g., Piassa Branch)" className="w-full border rounded-lg px-3 py-2" />
            <input value={newShopLoc} onChange={(e) => setNewShopLoc(e.target.value)} placeholder="Location" className="w-full border rounded-lg px-3 py-2" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowAddShop(false)} className="px-4 py-2 text-slate-600 font-semibold">Cancel</button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-indigo-600 text-white font-semibold">Create Shop</button>
            </div>
          </form>
        </div>
      )}
    </AppShell>
  );
}
