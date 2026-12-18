"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  Store,
  Sparkles,
  CheckCircle2,
  ArrowRight,
  ShieldCheck,
  BarChart3,
  ShoppingCart,
  Package,
  Users,
  GitBranch,
  Eye,
  EyeOff,
  Check,
  Printer,
  Lock,
} from "lucide-react";
import { apiFetch, getSession, setSession, getDefaultRouteForRole } from "@/lib/api";
import { useI18n, LanguageSwitcher } from "@/lib/i18n";
import { ThemeToggle } from "@/lib/theme";

interface TemplateInfo {
  id: string;
  name: string;
  description: string;
  units: string[];
  sample_items: string[];
  item_count: number;
}

const FEATURES = [
  {
    icon: ShoppingCart,
    color: "text-emerald-600 bg-emerald-50",
    title: "Fast Offline POS",
    desc: "Barcode scan, Cash/Telebirr/Credit, and 80mm receipts—even offline.",
  },
  {
    icon: Package,
    color: "text-indigo-600 bg-indigo-50",
    title: "Smart Stock Alerts",
    desc: "Stock ledger, CSV import, item photos, and low-stock warnings.",
  },
  {
    icon: BarChart3,
    color: "text-sky-600 bg-sky-50",
    title: "Profit & Sales Graphs",
    desc: "Weekly, monthly & yearly comparisons, top items, and dead stock.",
  },
  {
    icon: Users,
    color: "text-amber-600 bg-amber-50",
    title: "Customer Credit & Vendors",
    desc: "Track customer tabs and supplier balances in one place.",
  },
  {
    icon: GitBranch,
    color: "text-violet-600 bg-violet-50",
    title: "Multi-Branch Sync",
    desc: "Control each branch separately or together with stock transfers.",
  },
  {
    icon: Lock,
    color: "text-rose-600 bg-rose-50",
    title: "4-Role Access & PINs",
    desc: "Owner, Manager, Store Keeper, and Cashier permissions.",
  },
];

const PRICING = [
  {
    id: "starter",
    name: "Starter",
    subtitle: "Single Small Shop",
    priceEtb: "499",
    priceUsd: "$9",
    popular: false,
    items: ["2 staff users (Owner + Cashier)", "1 shop branch", "Up to 500 SKUs & 25 vendors", "Fast POS + Receipts + Low-stock alerts"],
  },
  {
    id: "growth",
    name: "Growth",
    subtitle: "Busy Shop / Mini-Market",
    priceEtb: "1,299",
    priceUsd: "$24",
    popular: true,
    items: ["5 staff users & 2 branches", "Unlimited products & vendors", "Weekly / Monthly / Yearly comparisons", "Credit Ledger, Shift Close & Dead-stock alerts"],
  },
  {
    id: "business",
    name: "Business",
    subtitle: "Multi-Branch & Wholesale",
    priceEtb: "2,999",
    priceUsd: "$59",
    popular: false,
    items: ["15+ staff users & up to 5 branches", "Inter-branch stock transfers", "Store Keeper role & Audit Logs", "CSV exports & Branch-by-branch graphs"],
  },
];

export default function OnboardingPage() {
  const { t } = useI18n();
  const router = useRouter();
  const [mode, setMode] = useState<"register" | "login" | "forgot" | "accept_invite">("register");
  const [templates, setTemplates] = useState<TemplateInfo[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [infoMsg, setInfoMsg] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [rememberDevice, setRememberDevice] = useState(true);
  const [otpSent, setOtpSent] = useState(false);
  const [otpCode, setOtpCode] = useState("");
  const googleBtnRef = React.useRef<HTMLDivElement | null>(null);
  const [inviteToken, setInviteToken] = useState("");
  const [inviteInfo, setInviteInfo] = useState<any>(null);

  // Form state
  const [shopName, setShopName] = useState("Merkato Mini-Market");
  const [businessType, setBusinessType] = useState("grocery");
  const [currency, setCurrency] = useState("ETB");
  const [planTier, setPlanTier] = useState("growth");
  const [ownerName, setOwnerName] = useState("Dawit Mekonnen");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("ShopPulse2026!");
  const [pinCode, setPinCode] = useState("1234");
  const [seedDemo, setSeedDemo] = useState(false);

  useEffect(() => {
    const s = getSession();
    if (s) {
      router.push(getDefaultRouteForRole(s.user?.role));
      return;
    }
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const invTok = params.get("invite_token");
      if (invTok) {
        setInviteToken(invTok);
        setMode("accept_invite");
        apiFetch(`/auth/invite/${encodeURIComponent(invTok)}`)
          .then(setInviteInfo)
          .catch((e) => setError(e.message));
      }
      if (localStorage.getItem("shoppulse_sync_needs_login")) {
        setMode("login");
        setInfoMsg("Please sign in to sync your saved offline POS sales.");
      }
    }
    apiFetch("/health").catch(() => {});
    apiFetch<TemplateInfo[]>("/templates")
      .then(setTemplates)
      .catch(() => {});
  }, [router]);

  useEffect(() => {
    const clientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
    if (!clientId || (mode !== "login" && mode !== "register")) return;

    const initGoogle = () => {
      const g = (window as any).google;
      if (!g?.accounts?.id || !googleBtnRef.current) return;
      g.accounts.id.initialize({
        client_id: clientId,
        callback: async (resp: { credential?: string }) => {
          if (!resp?.credential) return;
          setError("");
          setInfoMsg("");
          setLoading(true);
          try {
            const res = await apiFetch("/auth/google", {
              method: "POST",
              body: JSON.stringify({ id_token: resp.credential, remember_device: rememberDevice }),
            });
            if (res.needs_onboarding) {
              setMode("register");
              if (res.full_name) setOwnerName(res.full_name);
              if (res.email) setEmail(res.email);
              setInfoMsg("Signed in with Google! Pick your shop name & type below to finish.");
            } else {
              setSession(res);
              localStorage.removeItem("shoppulse_sync_needs_login");
              router.push(getDefaultRouteForRole(res.user?.role));
            }
          } catch (err: any) {
            setError(err.message || "Google sign-in failed.");
          } finally {
            setLoading(false);
          }
        },
      });
      googleBtnRef.current.innerHTML = "";
      g.accounts.id.renderButton(googleBtnRef.current, {
        theme: "outline",
        size: "large",
        width: 340,
        text: "continue_with",
      });
    };

    if ((window as any).google?.accounts?.id) {
      initGoogle();
      return;
    }
    const scriptId = "google-gsi-script";
    if (!document.getElementById(scriptId)) {
      const s = document.createElement("script");
      s.id = scriptId;
      s.src = "https://accounts.google.com/gsi/client";
      s.async = true;
      s.defer = true;
      s.onload = initGoogle;
      document.body.appendChild(s);
    }
  }, [mode, rememberDevice, router]);

  const getPasswordStrength = (pw: string) => {
    let score = 0;
    if (pw.length >= 8) score++;
    if (pw.length >= 12) score++;
    if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score++;
    if (/[0-9]/.test(pw) || /[^A-Za-z0-9]/.test(pw)) score++;
    return score;
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await apiFetch("/auth/register", {
        method: "POST",
        body: JSON.stringify({
          shop_name: shopName,
          business_type: businessType,
          currency,
          plan_tier: planTier,
          owner_name: ownerName,
          email: email || `owner.${Date.now()}@shoppulse.et`,
          password,
          pin_code: pinCode,
          seed_demo: seedDemo,
        }),
      });
      setSession(res);
      router.push(getDefaultRouteForRole(res.user?.role));
    } catch (err: any) {
      setError(err.message || "Registration failed. Please check your connection.");
    } finally {
      setLoading(false);
    }
  };

  const handleInstantDemo = async () => {
    setError("");
    setLoading(true);
    try {
      const res = await apiFetch("/auth/register", {
        method: "POST",
        body: JSON.stringify({
          shop_name: "Abay Grocery & Mini-Market",
          business_type: "grocery",
          currency: "ETB",
          plan_tier: "business",
          owner_name: "Dawit Mekonnen",
          email: `demo.${Date.now()}@shoppulse.et`,
          password: "ShopPulse2026!",
          pin_code: "1234",
          seed_demo: true,
        }),
      });
      setSession(res);
      router.push("/dashboard");
    } catch (err: any) {
      setError(err.message || "Could not launch demo. Make sure the backend API is running.");
    } finally {
      setLoading(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await apiFetch("/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password, remember_device: rememberDevice }),
      });
      setSession(res);
      localStorage.removeItem("shoppulse_sync_needs_login");
      router.push(getDefaultRouteForRole(res.user?.role));
    } catch (err: any) {
      setError(err.message || "Invalid email/phone or password.");
    } finally {
      setLoading(false);
    }
  };

  const selectPlanAndScroll = (tier: string) => {
    setPlanTier(tier);
    setMode("register");
    document.getElementById("auth-card")?.scrollIntoView({ behavior: "smooth" });
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Sticky Top Navbar */}
      <header className="sticky top-0 z-40 bg-slate-950/95 backdrop-blur border-b border-slate-800 text-white">
        <div className="max-w-6xl mx-auto px-4 h-16 flex items-center justify-between gap-4">
          <a href="#" className="flex items-center gap-2.5 font-bold text-base">
            <div className="w-8 h-8 rounded-lg bg-indigo-600 flex items-center justify-center">
              <Store className="w-4 h-4 text-white" />
            </div>
            <span>ShopPulse ERP</span>
          </a>

          <nav className="hidden md:flex items-center gap-6 text-xs font-medium text-slate-300">
            <a href="#features" className="hover:text-white transition">Features</a>
            <a href="#pricing" className="hover:text-white transition">Pricing</a>
            <Link href="/admin" className="hover:text-white transition">Super-Admin</Link>
          </nav>

          <div className="flex items-center gap-2.5">
            <ThemeToggle dark />
            <LanguageSwitcher dark />
            <button
              onClick={() => {
                setMode("login");
                document.getElementById("auth-card")?.scrollIntoView({ behavior: "smooth" });
              }}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-200 hover:bg-slate-800 transition"
            >
              {t("sign_in")}
            </button>
            <button
              onClick={() => {
                setMode("register");
                document.getElementById("auth-card")?.scrollIntoView({ behavior: "smooth" });
              }}
              className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition"
            >
              {t("create_shop")}
            </button>
          </div>
        </div>
      </header>

      {/* Hero + Auth Section */}
      <section className="bg-gradient-to-br from-slate-950 via-indigo-950 to-slate-900 text-white">
        <div className="max-w-6xl mx-auto px-4 py-12 md:py-16 grid lg:grid-cols-12 gap-10 items-start">
          {/* Left Hero */}
          <div className="lg:col-span-5 space-y-6 pt-2">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-500/20 border border-indigo-400/30 text-indigo-200 text-xs font-medium">
              <Sparkles className="w-3.5 h-3.5" />
              EN • አማርኛ • Afaan Oromoo
            </div>
            <h1 className="text-3xl md:text-4xl font-bold tracking-tight leading-tight">
              {t("hero_title")}
            </h1>
            <p className="text-slate-300 text-sm leading-relaxed">
              {t("hero_sub")}
            </p>

            <div className="flex flex-wrap gap-2 text-[11px] font-semibold">
              <span className="px-2.5 py-1 rounded-full bg-white/10 text-indigo-200">Owner: Full Business</span>
              <span className="px-2.5 py-1 rounded-full bg-white/10 text-sky-200">Manager: Branch Ops</span>
              <span className="px-2.5 py-1 rounded-full bg-white/10 text-amber-200">Store Keeper: Stock</span>
              <span className="px-2.5 py-1 rounded-full bg-white/10 text-emerald-200">Cashier: Fast POS</span>
            </div>

            <div className="pt-2 space-y-3">
              <button
                onClick={handleInstantDemo}
                disabled={loading}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-sm shadow-lg shadow-emerald-500/25 transition disabled:opacity-50"
              >
                <Sparkles className="w-4 h-4" />
                {loading ? "Waking server & setting up demo..." : t("launch_demo")}
                <ArrowRight className="w-4 h-4" />
              </button>
              <div className="flex items-center gap-4 text-xs text-slate-400">
                <span className="flex items-center gap-1"><Printer className="w-3.5 h-3.5" /> Thermal Receipts</span>
                <span className="flex items-center gap-1"><ShieldCheck className="w-3.5 h-3.5" /> Multi-Tenant RLS</span>
              </div>
            </div>
          </div>

          {/* Right Onboarding & Auth Card */}
          <div id="auth-card" className="lg:col-span-7 bg-white text-slate-900 rounded-2xl shadow-2xl p-4 sm:p-6 md:p-8">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-4 mb-6">
              <div className="flex items-center gap-2">
                <button
                  onClick={() => { setError(""); setMode("register"); }}
                  className={`px-4 py-2 rounded-lg text-sm font-semibold transition ${
                    mode === "register" ? "bg-indigo-600 text-white" : "text-slate-600 hover:bg-slate-100"
                  }`}
                >
                  {t("create_shop")}
                </button>
                <button
                  onClick={() => { setError(""); setMode("login"); }}
                  className={`px-4 py-2 rounded-lg text-sm font-semibold transition ${
                    mode === "login" ? "bg-indigo-600 text-white" : "text-slate-600 hover:bg-slate-100"
                  }`}
                >
                  {t("sign_in")}
                </button>
              </div>
            </div>

            {infoMsg && (
              <div className="mb-4 p-3 rounded-lg bg-indigo-50 border border-indigo-200 text-indigo-800 text-sm">
                {infoMsg}
              </div>
            )}
            {error && (
              <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm">
                {error}
              </div>
            )}

            {process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID && (mode === "login" || mode === "register") && (
              <div className="mb-5 space-y-3">
                <div ref={googleBtnRef} className="flex justify-center min-h-[44px]" />
                <div className="relative flex items-center justify-center">
                  <div className="border-t border-slate-200 w-full" />
                  <span className="bg-white px-3 text-[11px] uppercase tracking-wider text-slate-400">or</span>
                  <div className="border-t border-slate-200 w-full" />
                </div>
              </div>
            )}

            {mode === "accept_invite" ? (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setError("");
                  setLoading(true);
                  try {
                    const res = await apiFetch("/auth/accept-invite", {
                      method: "POST",
                      body: JSON.stringify({ token: inviteToken, password, pin_code: pinCode }),
                    });
                    setSession(res);
                    router.push(getDefaultRouteForRole(res.user?.role));
                  } catch (err: any) {
                    setError(err.message);
                  } finally {
                    setLoading(false);
                  }
                }}
                className="space-y-4"
              >
                <div className="p-3 rounded-xl bg-indigo-50 border border-indigo-200 text-xs text-indigo-900">
                  {inviteInfo ? (
                    <>
                      You were invited to join <strong>{inviteInfo.shop_name}</strong> as{" "}
                      <strong className="capitalize">{inviteInfo.role}</strong> ({inviteInfo.full_name}).
                    </>
                  ) : (
                    "Complete your staff account setup."
                  )}
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Choose Password (min 8 chars) *</label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">POS PIN (4-6 digits, optional)</label>
                  <input
                    value={pinCode}
                    onChange={(e) => setPinCode(e.target.value)}
                    maxLength={6}
                    className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm font-mono"
                  />
                </div>
                <button type="submit" disabled={loading} className="w-full py-3 rounded-xl bg-indigo-600 text-white font-semibold text-sm">
                  {loading ? "Activating..." : "Set Password & Join Shop"}
                </button>
              </form>
            ) : mode === "forgot" ? (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setError("");
                  setInfoMsg("");
                  setLoading(true);
                  try {
                    if (!otpSent) {
                      const res = await apiFetch("/auth/forgot-password", {
                        method: "POST",
                        body: JSON.stringify({ identifier: email }),
                      });
                      setOtpSent(true);
                      setInfoMsg(res.message);
                    } else {
                      await apiFetch("/auth/reset-password-otp", {
                        method: "POST",
                        body: JSON.stringify({ identifier: email, otp_code: otpCode, new_password: password }),
                      });
                      setMode("login");
                      setOtpSent(false);
                      setInfoMsg("Password reset successful! Please sign in with your new password.");
                    }
                  } catch (err: any) {
                    setError(err.message);
                  } finally {
                    setLoading(false);
                  }
                }}
                className="space-y-4"
              >
                <div className="flex items-center justify-between">
                  <h3 className="font-bold text-slate-900">Reset Password via OTP</h3>
                  <button type="button" onClick={() => { setMode("login"); setOtpSent(false); }} className="text-xs text-indigo-600 font-semibold">
                    ← Back to Sign In
                  </button>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Phone or Email</label>
                  <input required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="owner@myshop.et or +251..." className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm" />
                </div>
                {otpSent && (
                  <>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">6-Digit OTP Code</label>
                      <input required maxLength={6} value={otpCode} onChange={(e) => setOtpCode(e.target.value)} placeholder="123456" className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm font-mono tracking-widest" />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">New Password (min 8 chars)</label>
                      <input type="password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm" />
                    </div>
                  </>
                )}
                <button type="submit" disabled={loading} className="w-full py-3 rounded-xl bg-indigo-600 text-white font-semibold text-sm">
                  {loading ? "Please wait..." : otpSent ? "Verify OTP & Reset Password" : "Send 6-Digit Code"}
                </button>
              </form>
            ) : mode === "register" ? (
              <form onSubmit={handleRegister} className="space-y-4">
                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">{t("shop_name")}</label>
                    <input
                      required
                      value={shopName}
                      onChange={(e) => setShopName(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
                      placeholder="e.g., Selam Mini-Market"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">{t("currency")}</label>
                    <select
                      value={currency}
                      onChange={(e) => setCurrency(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
                    >
                      <option value="ETB">ETB (Ethiopian Birr)</option>
                      <option value="KES">KES (Kenyan Shilling)</option>
                      <option value="USD">USD ($ US Dollar)</option>
                      <option value="EUR">EUR (€ Euro)</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-2">
                    {t("choose_template")}
                  </label>
                  <div className="grid sm:grid-cols-2 gap-2.5">
                    {(templates.length > 0
                      ? templates
                      : [
                          { id: "grocery", name: "Grocery & Mini-Market", description: "Oil, wheat, teff, sugar, milk", item_count: 12, sample_items: [] },
                          { id: "pharmacy", name: "Pharmacy & Drug Store", description: "Batch, expiry, strips/boxes", item_count: 4, sample_items: [] },
                          { id: "hardware", name: "Hardware & Building", description: "Cement, paint, pipes, tools", item_count: 4, sample_items: [] },
                          { id: "clothing", name: "Clothing & Boutique", description: "Sizes, colors, footwear", item_count: 3, sample_items: [] },
                        ]
                    ).map((tpl) => (
                      <button
                        type="button"
                        key={tpl.id}
                        onClick={() => setBusinessType(tpl.id)}
                        className={`text-left p-3 rounded-xl border transition ${
                          businessType === tpl.id
                            ? "border-indigo-600 bg-indigo-50/70 ring-1 ring-indigo-600"
                            : "border-slate-200 hover:border-slate-300"
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-sm text-slate-900">{tpl.name}</span>
                          {businessType === tpl.id && <CheckCircle2 className="w-4 h-4 text-indigo-600" />}
                        </div>
                        <p className="text-xs text-slate-500 mt-1 line-clamp-2">{tpl.description}</p>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">{t("owner_name")}</label>
                    <input
                      required
                      value={ownerName}
                      onChange={(e) => setOwnerName(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">{t("email")}</label>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="owner@myshop.et"
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">{t("manager_pin")}</label>
                    <input
                      value={pinCode}
                      onChange={(e) => setPinCode(e.target.value)}
                      maxLength={6}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono"
                    />
                  </div>
                </div>

                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">{t("password")}</label>
                    <div className="relative">
                      <input
                        type={showPass ? "text" : "password"}
                        required
                        minLength={8}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className="w-full px-3 py-2 pr-9 rounded-lg border border-slate-300 text-sm"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPass(!showPass)}
                        className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600"
                      >
                        {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                    <div className="mt-1.5 flex items-center gap-1">
                      {[1, 2, 3, 4].map((lvl) => (
                        <div
                          key={lvl}
                          className={`h-1 flex-1 rounded ${
                            getPasswordStrength(password) >= lvl
                              ? lvl <= 1
                                ? "bg-red-500"
                                : lvl <= 2
                                ? "bg-amber-500"
                                : "bg-emerald-500"
                              : "bg-slate-200"
                          }`}
                        />
                      ))}
                      <span className="text-[10px] text-slate-400 ml-1">Min 8 chars</span>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">{t("sub_plan")}</label>
                    <select
                      value={planTier}
                      onChange={(e) => setPlanTier(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                    >
                      <option value="starter">Starter (ETB 499/mo • 2 users, 1 shop)</option>
                      <option value="growth">Growth (ETB 1,299/mo • 5 users, 2 shops)</option>
                      <option value="business">Business (ETB 2,999/mo • 15+ users, 5 shops)</option>
                    </select>
                  </div>
                </div>

                <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={seedDemo}
                    onChange={(e) => setSeedDemo(e.target.checked)}
                    className="rounded border-slate-300 text-indigo-600"
                  />
                  Populate 45 days of sample sales &amp; shift history so comparison graphs are ready immediately
                </label>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-sm transition disabled:opacity-50"
                >
                  {loading ? "Setting up your shop (first load may take ~30s)..." : t("create_btn")}
                </button>
              </form>
            ) : (
              <form onSubmit={handleLogin} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">{t("email")}</label>
                  <input
                    type="text"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="owner@myshop.et or +251..."
                    className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">{t("password")}</label>
                  <div className="relative">
                    <input
                      type={showPass ? "text" : "password"}
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full px-3 py-2.5 pr-9 rounded-lg border border-slate-300 text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPass(!showPass)}
                      className="absolute right-2.5 top-3 text-slate-400 hover:text-slate-600"
                    >
                      {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <label className="flex items-center gap-2 text-slate-600 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={rememberDevice}
                      onChange={(e) => setRememberDevice(e.target.checked)}
                      className="rounded border-slate-300 text-indigo-600"
                    />
                    Remember this device (30 days)
                  </label>
                  <button
                    type="button"
                    onClick={() => { setError(""); setInfoMsg(""); setMode("forgot"); }}
                    className="text-indigo-600 font-semibold hover:underline"
                  >
                    Forgot password?
                  </button>
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-sm transition disabled:opacity-50"
                >
                  {loading ? "Signing in..." : t("sign_in")}
                </button>
                <p className="text-xs text-slate-500 text-center">
                  Staff member? Your Shop Owner or Manager can reset your temporary password or PIN under{" "}
                  <strong>Settings › Team</strong>.
                </p>
              </form>
            )}
          </div>
        </div>
      </section>

      {/* Features Section */}
      <section id="features" className="max-w-6xl mx-auto px-4 py-16 space-y-10">
        <div className="text-center max-w-2xl mx-auto space-y-2">
          <h2 className="text-2xl md:text-3xl font-bold text-slate-900">
            Built for Busy Shop Owners
          </h2>
          <p className="text-sm text-slate-500">
            Fast daily workflows on phone, tablet, or desktop.
          </p>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {FEATURES.map((f) => {
            const Icon = f.icon;
            return (
              <div key={f.title} className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-3">
                <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${f.color}`}>
                  <Icon className="w-5 h-5" />
                </div>
                <h3 className="font-bold text-slate-900 text-base">{f.title}</h3>
                <p className="text-xs text-slate-600 leading-relaxed">{f.desc}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Pricing Section */}
      <section id="pricing" className="bg-white border-t border-slate-200 py-16">
        <div className="max-w-6xl mx-auto px-4 space-y-10">
          <div className="text-center max-w-2xl mx-auto space-y-2">
            <h2 className="text-2xl md:text-3xl font-bold text-slate-900">Simple Monthly Subscriptions</h2>
            <p className="text-sm text-slate-500">
              Start small and upgrade anytime. Includes a 7-day grace period.
            </p>
          </div>

          <div className="grid md:grid-cols-3 gap-6">
            {PRICING.map((p) => (
              <div
                key={p.id}
                className={`rounded-2xl p-6 border flex flex-col justify-between ${
                  p.popular
                    ? "border-indigo-600 ring-2 ring-indigo-600/20 bg-indigo-50/20"
                    : "border-slate-200 bg-white"
                }`}
              >
                <div>
                  <div className="flex items-center justify-between">
                    <h3 className="text-lg font-bold text-slate-900">{p.name}</h3>
                    {p.popular && (
                      <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-indigo-600 text-white">
                        Most Popular
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">{p.subtitle}</p>
                  <div className="mt-4 flex items-baseline gap-2">
                    <span className="text-3xl font-bold text-slate-900 tabular-nums">ETB {p.priceEtb}</span>
                    <span className="text-xs text-slate-400">/ month ({p.priceUsd})</span>
                  </div>
                  <ul className="mt-5 space-y-2.5 text-xs text-slate-600">
                    {p.items.map((item) => (
                      <li key={item} className="flex items-start gap-2">
                        <Check className="w-4 h-4 text-emerald-500 shrink-0" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <button
                  onClick={() => selectPlanAndScroll(p.id)}
                  className={`mt-6 w-full py-2.5 rounded-xl text-xs font-semibold transition ${
                    p.popular
                      ? "bg-indigo-600 hover:bg-indigo-700 text-white"
                      : "bg-slate-900 hover:bg-slate-800 text-white"
                  }`}
                >
                  Start with {p.name}
                </button>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="bg-slate-950 text-slate-400 py-8 text-xs">
        <div className="max-w-6xl mx-auto px-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2 text-slate-200 font-semibold">
            <Store className="w-4 h-4 text-indigo-400" />
            ShopPulse ERP
          </div>
          <div className="flex items-center gap-5">
            <a href="#features" className="hover:text-white">Features</a>
            <a href="#pricing" className="hover:text-white">Pricing</a>
            <Link href="/admin" className="hover:text-white">Platform Super-Admin →</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
