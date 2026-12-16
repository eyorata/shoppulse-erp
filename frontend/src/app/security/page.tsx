"use client";

import React, { useEffect, useState } from "react";
import AppShell from "@/components/AppShell";
import { apiFetch, getSession } from "@/lib/api";
import {
  Laptop,
  ShieldCheck,
  Smartphone,
  Activity,
  LogOut,
  Download,
  KeyRound,
  Trash2,
} from "lucide-react";

export default function SecurityPage() {
  const [tab, setTab] = useState<"sessions" | "2fa" | "devices" | "events">("sessions");
  const [role, setRole] = useState("cashier");

  // Sessions
  const [sessions, setSessions] = useState<any[]>([]);
  // 2FA
  const [tfaSetup, setTfaSetup] = useState<any>(null);
  const [tfaCode, setTfaCode] = useState("");
  const [tfaEnabled, setTfaEnabled] = useState(false);
  // POS Devices
  const [devices, setDevices] = useState<any[]>([]);
  const [shops, setShops] = useState<any[]>([]);
  const [devName, setDevName] = useState("");
  const [devShop, setDevShop] = useState("");
  const [newDevCreds, setNewDevCreds] = useState<any>(null);
  // Security Events
  const [events, setEvents] = useState<any[]>([]);
  const [sevFilter, setSevFilter] = useState("");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  const load = () => {
    apiFetch("/security/sessions").then(setSessions).catch(() => {});
    if (role === "owner" || role === "manager") {
      apiFetch("/security/pos-devices").then(setDevices).catch(() => {});
      apiFetch("/team/shops").then((s) => {
        setShops(s);
        if (s.length > 0 && !devShop) setDevShop(s[0].id);
      }).catch(() => {});
      const q = sevFilter ? `?severity=${sevFilter}` : "";
      apiFetch(`/security/events${q}`).then(setEvents).catch(() => {});
    }
  };

  useEffect(() => {
    const s = getSession();
    if (s?.user?.role) setRole(s.user.role);
  }, []);

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [role, sevFilter]);

  const exportCsv = async () => {
    const s = getSession();
    const base = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api";
    const res = await fetch(`${base}/security/events/export`, {
      credentials: "include",
      headers: s?.access_token ? { Authorization: `Bearer ${s.access_token}` } : {},
    });
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "shoppulse_security_events.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <AppShell>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Security, Sessions &amp; Devices</h1>
          <p className="text-sm text-slate-500">
            Manage active devices, two-factor authentication (2FA), registered POS terminals, and security activity.
          </p>
        </div>

        <div className="inline-flex flex-wrap rounded-xl bg-white border border-slate-200 p-1 text-xs font-semibold gap-1">
          <button onClick={() => setTab("sessions")} className={`px-3.5 py-1.5 rounded-lg flex items-center gap-1.5 ${tab === "sessions" ? "bg-indigo-600 text-white" : "text-slate-600"}`}>
            <Laptop className="w-3.5 h-3.5" /> Sessions &amp; Devices ({sessions.length})
          </button>
          <button onClick={() => setTab("2fa")} className={`px-3.5 py-1.5 rounded-lg flex items-center gap-1.5 ${tab === "2fa" ? "bg-indigo-600 text-white" : "text-slate-600"}`}>
            <KeyRound className="w-3.5 h-3.5" /> 2FA Security
          </button>
          {(role === "owner" || role === "manager") && (
            <>
              <button onClick={() => setTab("devices")} className={`px-3.5 py-1.5 rounded-lg flex items-center gap-1.5 ${tab === "devices" ? "bg-indigo-600 text-white" : "text-slate-600"}`}>
                <Smartphone className="w-3.5 h-3.5" /> POS PIN Devices
              </button>
              <button onClick={() => setTab("events")} className={`px-3.5 py-1.5 rounded-lg flex items-center gap-1.5 ${tab === "events" ? "bg-indigo-600 text-white" : "text-slate-600"}`}>
                <Activity className="w-3.5 h-3.5" /> Security Activity
              </button>
            </>
          )}
        </div>

        {msg && <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs">{msg}</div>}
        {err && <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs">{err}</div>}

        {tab === "sessions" && (
          <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-bold text-slate-900 text-sm">Active Devices</h2>
              <button
                onClick={async () => {
                  const res = await apiFetch("/security/sessions/revoke-others", { method: "POST" });
                  setMsg(`Logged out ${res.revoked_count} other device(s).`);
                  load();
                }}
                className="px-3 py-1.5 rounded-lg bg-red-50 hover:bg-red-100 text-red-700 text-xs font-semibold flex items-center gap-1.5"
              >
                <LogOut className="w-3.5 h-3.5" /> Log out all other devices
              </button>
            </div>
            <div className="divide-y divide-slate-100 text-xs">
              {sessions.map((s) => (
                <div key={s.id} className="py-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-semibold text-slate-900">{s.device_name}</div>
                    <div className="text-slate-400">
                      IP: {s.ip_address || "—"} • Last used: {new Date(s.last_used_at).toLocaleString()}
                    </div>
                  </div>
                  <button
                    onClick={async () => {
                      await apiFetch(`/security/sessions/${s.id}`, { method: "DELETE" });
                      load();
                    }}
                    className="px-2.5 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold"
                  >
                    Log out device
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === "2fa" && (
          <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm space-y-4 max-w-lg text-xs">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-indigo-600" />
              <h2 className="font-bold text-sm text-slate-900">Two-Step Verification (TOTP Authenticator)</h2>
            </div>
            <p className="text-slate-500">
              Protect your Owner or Manager account with Google Authenticator / Authy and save single-use backup codes.
            </p>
            {!tfaSetup && !tfaEnabled && (
              <button
                onClick={async () => {
                  const res = await apiFetch("/security/2fa/setup", { method: "POST" });
                  setTfaSetup(res);
                }}
                className="px-4 py-2.5 rounded-xl bg-indigo-600 text-white font-semibold"
              >
                Set Up Authenticator App
              </button>
            )}
            {tfaSetup && (
              <div className="space-y-3 p-4 rounded-xl bg-slate-50 border">
                <div>
                  <strong>Secret Key:</strong> <code className="font-mono bg-white px-2 py-0.5 rounded border">{tfaSetup.secret}</code>
                </div>
                <div>
                  <strong>Backup Codes (save safely):</strong>
                  <div className="grid grid-cols-2 gap-1 mt-1 font-mono text-[11px]">
                    {tfaSetup.backup_codes.map((c: string) => (
                      <span key={c} className="bg-white px-2 py-1 rounded border">{c}</span>
                    ))}
                  </div>
                </div>
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setErr("");
                    try {
                      await apiFetch("/security/2fa/enable", {
                        method: "POST",
                        body: JSON.stringify({ code: tfaCode }),
                      });
                      setTfaEnabled(true);
                      setTfaSetup(null);
                      setMsg("2FA enabled successfully!");
                    } catch (e: any) {
                      setErr(e.message);
                    }
                  }}
                  className="flex gap-2 pt-2"
                >
                  <input required value={tfaCode} onChange={(e) => setTfaCode(e.target.value)} placeholder="6-digit code" className="border rounded-lg px-3 py-2 flex-1 font-mono" />
                  <button type="submit" className="px-4 py-2 rounded-lg bg-emerald-600 text-white font-semibold">Verify &amp; Enable</button>
                </form>
              </div>
            )}
            {tfaEnabled && (
              <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 font-semibold">
                Two-Factor Authentication is ACTIVE on your account.
              </div>
            )}
          </div>
        )}

        {tab === "devices" && (
          <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4 text-xs">
            <h2 className="font-bold text-sm text-slate-900">Registered POS Devices (Fast Cashier PIN Switch)</h2>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const res = await apiFetch("/security/pos-devices", {
                  method: "POST",
                  body: JSON.stringify({ device_name: devName, shop_id: devShop }),
                });
                setNewDevCreds(res);
                setDevName("");
                load();
              }}
              className="flex flex-wrap gap-2"
            >
              <input required value={devName} onChange={(e) => setDevName(e.target.value)} placeholder="Device Name (e.g., Counter Tablet 1)" className="border rounded-lg px-3 py-2 flex-1" />
              <select value={devShop} onChange={(e) => setDevShop(e.target.value)} className="border rounded-lg px-3 py-2">
                {shops.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
              <button type="submit" className="px-4 py-2 rounded-lg bg-indigo-600 text-white font-semibold">Register Device</button>
            </form>

            {newDevCreds && (
              <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 space-y-1">
                <div className="font-bold">Save this Device Secret now (shown once):</div>
                <div className="font-mono text-[11px]">Device ID: {newDevCreds.device_id}</div>
                <div className="font-mono text-[11px]">Secret: {newDevCreds.device_secret}</div>
              </div>
            )}

            <div className="divide-y divide-slate-100">
              {devices.map((d) => (
                <div key={d.id} className="py-2.5 flex items-center justify-between">
                  <div>
                    <div className="font-semibold text-slate-900">{d.device_name}</div>
                    <div className="text-slate-400 font-mono text-[11px]">{d.id}</div>
                  </div>
                  <button
                    onClick={async () => {
                      await apiFetch(`/security/pos-devices/${d.id}`, { method: "DELETE" });
                      load();
                    }}
                    className="p-1.5 rounded bg-red-50 text-red-600 hover:bg-red-100"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === "events" && (
          <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <h2 className="font-bold text-sm text-slate-900">Immutable Security Activity</h2>
                <select value={sevFilter} onChange={(e) => setSevFilter(e.target.value)} className="border rounded-lg px-2.5 py-1.5 bg-white">
                  <option value="">All Severities</option>
                  <option value="info">Info</option>
                  <option value="warning">Warning</option>
                  <option value="critical">Critical</option>
                </select>
              </div>
              <button onClick={exportCsv} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 font-semibold hover:bg-slate-50">
                <Download className="w-3.5 h-3.5 text-indigo-600" /> Export CSV
              </button>
            </div>

            <div className="divide-y divide-slate-100 max-h-96 overflow-y-auto">
              {events.map((e) => (
                <div key={e.id} className="py-2.5 flex flex-wrap justify-between gap-2">
                  <div>
                    <span className={`px-2 py-0.5 rounded font-semibold uppercase text-[10px] mr-2 ${
                      e.severity === "critical" ? "bg-red-100 text-red-700" :
                      e.severity === "warning" ? "bg-amber-100 text-amber-800" : "bg-slate-100 text-slate-700"
                    }`}>
                      {e.severity}
                    </span>
                    <span className="font-semibold text-slate-900">{e.description}</span>
                    <div className="text-slate-400 mt-0.5 font-mono text-[11px]">
                      {e.event_type} • IP: {e.ip_address || "—"}
                    </div>
                  </div>
                  <div className="text-slate-400">{new Date(e.created_at).toLocaleString()}</div>
                </div>
              ))}
              {events.length === 0 && (
                <p className="py-8 text-center text-slate-400">No security events recorded yet.</p>
              )}
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
