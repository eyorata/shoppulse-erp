"use client";

import React, { useEffect, useState } from "react";
import AppShell from "@/components/AppShell";
import QuickAddItemModal from "@/components/QuickAddItemModal";
import { apiFetch, formatMoney, getSession, getActiveBranchId } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { Search, Plus, Minus, Trash2, CheckCircle2, Ban, Printer } from "lucide-react";

interface CartItem {
  product: any;
  quantity: number;
}

export default function PosPage() {
  const { t } = useI18n();
  const [products, setProducts] = useState<any[]>([]);
  const [customers, setCustomers] = useState<any[]>([]);
  const [sales, setSales] = useState<any[]>([]);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("All");
  const [cart, setCart] = useState<CartItem[]>([]);
  const [paymentMethod, setPaymentMethod] = useState("cash");
  const [customerId, setCustomerId] = useState("");
  const [discount, setDiscount] = useState(0);
  const [currency, setCurrency] = useState("ETB");
  const [statusMsg, setStatusMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [voidTarget, setVoidTarget] = useState<any>(null);
  const [voidReason, setVoidReason] = useState("");
  const [managerPin, setManagerPin] = useState("");
  const [showQuickAdd, setShowQuickAdd] = useState(false);
  const [receiptSale, setReceiptSale] = useState<any>(null);
  const [shopName, setShopName] = useState("ShopPulse Store");

  const loadData = () => {
    const bid = getActiveBranchId();
    apiFetch(`/products?branch_id=${encodeURIComponent(bid)}`).then(setProducts).catch(() => {});
    apiFetch("/customers").then(setCustomers).catch(() => {});
    apiFetch(`/sales?limit=15&branch_id=${encodeURIComponent(bid)}`).then(setSales).catch(() => {});
  };

  useEffect(() => {
    const s = getSession();
    if (s?.tenant?.currency) setCurrency(s.tenant.currency);
    if (s?.tenant?.name) setShopName(s.tenant.name);
    loadData();
  }, []);

  const categories = ["All", ...Array.from(new Set(products.map((p) => p.category)))];
  const filtered = products.filter((p) => {
    const matchCat = category === "All" || p.category === category;
    const q = search.toLowerCase();
    const matchQ = !q || p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q) || p.barcode.includes(q);
    return matchCat && matchQ;
  });

  const addToCart = (product: any) => {
    setCart((prev) => {
      const existing = prev.find((c) => c.product.id === product.id);
      if (existing) {
        return prev.map((c) => (c.product.id === product.id ? { ...c, quantity: c.quantity + 1 } : c));
      }
      return [...prev, { product, quantity: 1 }];
    });
  };

  const updateQty = (id: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((c) => (c.product.id === id ? { ...c, quantity: Math.max(0, c.quantity + delta) } : c))
        .filter((c) => c.quantity > 0)
    );
  };

  const subtotal = cart.reduce((acc, c) => acc + c.product.sell_price * c.quantity, 0);
  const total = Math.max(0, subtotal - discount);

  const handleCheckout = async () => {
    if (cart.length === 0) return;
    setErrorMsg("");
    setStatusMsg("");
    const bid = getActiveBranchId();
    const payload = {
      items: cart.map((c) => ({ product_id: c.product.id, quantity: c.quantity })),
      payment_method: paymentMethod,
      discount_amount: discount,
      customer_id: paymentMethod === "credit" ? customerId || null : null,
      branch_id: bid !== "all" ? bid : null,
      client_tx_id: `pos-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    };

    try {
      const created = await apiFetch("/sales", { method: "POST", body: JSON.stringify(payload) });
      setReceiptSale({
        id: created.id,
        shop_name: shopName,
        sold_at: created.sold_at,
        payment_method: paymentMethod,
        discount_amount: discount,
        total_amount: total,
        items: cart.map((c) => ({
          product_name: c.product.name,
          quantity: c.quantity,
          unit_price: c.product.sell_price,
        })),
      });
      setCart([]);
      setDiscount(0);
      setStatusMsg(`Sale completed: ${formatMoney(total, currency)}`);
      loadData();
    } catch (err: any) {
      if (err.message?.includes("Failed to fetch")) {
        const q = JSON.parse(localStorage.getItem("shoppulse_offline_sales") || "[]");
        q.push(payload);
        localStorage.setItem("shoppulse_offline_sales", JSON.stringify(q));
        setCart([]);
        setStatusMsg("Offline mode: Sale queued locally and will sync when back online.");
      } else {
        setErrorMsg(err.message || "Checkout failed");
      }
    }
  };

  const handleVoidSale = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!voidTarget) return;
    setErrorMsg("");
    try {
      await apiFetch(`/sales/${voidTarget.id}/void`, {
        method: "POST",
        body: JSON.stringify({ reason: voidReason, manager_pin: managerPin }),
      });
      setVoidTarget(null);
      setVoidReason("");
      setManagerPin("");
      loadData();
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  };

  return (
    <AppShell>
      <div className="grid lg:grid-cols-12 gap-6">
        {/* Left: Product Grid */}
        <div className="lg:col-span-7 space-y-4">
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t("pos_search")}
                className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 bg-white text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
              />
            </div>
            <button
              onClick={() => setShowQuickAdd(true)}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shrink-0"
            >
              <Plus className="w-4 h-4" /> {t("pos_add_item")}
            </button>
          </div>

          <div className="flex gap-2 overflow-x-auto pb-1">
            {categories.map((cat) => (
              <button
                key={cat}
                onClick={() => setCategory(cat)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition ${
                  category === cat
                    ? "bg-indigo-600 text-white"
                    : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 md:grid-cols-3 gap-2.5 sm:gap-3">
            {filtered.map((p) => (
              <button
                key={p.id}
                onClick={() => addToCart(p)}
                disabled={p.current_stock <= 0}
                className="text-left p-2.5 sm:p-3 rounded-xl bg-white border border-slate-200 hover:border-indigo-400 hover:shadow-sm transition disabled:opacity-40 flex flex-col justify-between"
              >
                <div>
                  <div className="relative mb-2">
                    {p.image_url ? (
                      <img src={p.image_url} alt={p.name} className="w-full h-24 sm:h-28 rounded-lg object-cover border border-slate-100 bg-slate-50" />
                    ) : (
                      <div className="w-full h-24 sm:h-28 rounded-lg bg-indigo-50 text-indigo-600 font-bold text-xl flex items-center justify-center">
                        {p.name.slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <span className={`absolute top-1.5 right-1.5 text-[10px] font-bold px-2 py-0.5 rounded-full shadow-sm ${p.is_low_stock ? "bg-red-600 text-white" : "bg-white/90 text-slate-700"}`}>
                      {p.current_stock} {p.base_unit}
                    </span>
                  </div>
                  <div className="font-semibold text-sm text-slate-900 line-clamp-2">{p.name}</div>
                </div>
                <div className="flex items-center justify-between gap-1 mt-2 pt-1.5 border-t border-slate-100">
                  <span className="text-[10px] font-medium text-indigo-600 truncate">{p.category}</span>
                  <span className="text-sm font-bold text-slate-900 tabular-nums shrink-0">
                    {formatMoney(p.sell_price, currency)}
                  </span>
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Right: Cart & Recent Sales */}
        <div id="pos-checkout-panel" className="lg:col-span-5 space-y-6">
          <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4">
            <h2 className="font-bold text-slate-900 text-base">{t("pos_checkout")}</h2>

            {statusMsg && (
              <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                {statusMsg}
              </div>
            )}
            {errorMsg && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs">
                {errorMsg}
              </div>
            )}

            <div className="divide-y divide-slate-100 max-h-60 overflow-y-auto">
              {cart.map((c) => (
                <div key={c.product.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-slate-900 truncate">{c.product.name}</div>
                    <div className="text-slate-500 tabular-nums">
                      {formatMoney(c.product.sell_price, currency)} / {c.product.base_unit}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button onClick={() => updateQty(c.product.id, -1)} className="p-1 rounded bg-slate-100 hover:bg-slate-200">
                      <Minus className="w-3 h-3" />
                    </button>
                    <span className="w-6 text-center font-semibold tabular-nums">{c.quantity}</span>
                    <button onClick={() => updateQty(c.product.id, 1)} className="p-1 rounded bg-slate-100 hover:bg-slate-200">
                      <Plus className="w-3 h-3" />
                    </button>
                    <button onClick={() => updateQty(c.product.id, -c.quantity)} className="p-1 text-red-500 hover:bg-red-50 rounded ml-1">
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
              {cart.length === 0 && (
                <p className="text-xs text-slate-400 py-6 text-center">Tap products on the left to add to cart.</p>
              )}
            </div>

            <div className="border-t border-slate-200 pt-3 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-500 mb-1">{t("pos_payment")}</label>
                  <select
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value)}
                    className="w-full border border-slate-300 rounded-lg px-2.5 py-2 text-xs font-medium"
                  >
                    <option value="cash">{t("pm_cash")}</option>
                    <option value="telebirr">{t("pm_telebirr")}</option>
                    <option value="bank">{t("pm_bank")}</option>
                    <option value="credit">{t("pm_credit")}</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">{t("pos_discount")} ({currency})</label>
                  <input
                    type="number"
                    min={0}
                    value={discount}
                    onChange={(e) => setDiscount(Number(e.target.value) || 0)}
                    className="w-full border border-slate-300 rounded-lg px-2.5 py-2 text-xs tabular-nums"
                  />
                </div>
              </div>

              {paymentMethod === "credit" && (
                <div>
                  <label className="block text-slate-500 mb-1">Select Customer (Credit Ledger)</label>
                  <select
                    value={customerId}
                    onChange={(e) => setCustomerId(e.target.value)}
                    className="w-full border border-slate-300 rounded-lg px-2.5 py-2 text-xs"
                  >
                    <option value="">-- Choose Customer --</option>
                    {customers.map((cu) => (
                      <option key={cu.id} value={cu.id}>
                        {cu.name} (Owes {formatMoney(cu.balance_owed, currency)})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="flex items-center justify-between text-base font-bold text-slate-900 pt-1">
                <span>{t("pos_total")}</span>
                <span className="tabular-nums">{formatMoney(total, currency)}</span>
              </div>

              <button
                onClick={handleCheckout}
                disabled={cart.length === 0}
                className="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-sm transition disabled:opacity-40"
              >
                {t("pos_complete")}
              </button>
            </div>
          </div>

          {/* Recent Sales */}
          <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
            <h3 className="font-bold text-slate-900 text-sm mb-3">{t("pos_recent")}</h3>
            <div className="space-y-2 max-h-60 overflow-y-auto">
              {sales.map((s) => (
                <div key={s.id} className="flex items-center justify-between p-2.5 rounded-lg bg-slate-50 text-xs">
                  <div>
                    <div className="font-semibold text-slate-900 tabular-nums">
                      {formatMoney(s.total_amount, currency)}{" "}
                      <span className="uppercase text-[10px] px-1.5 py-0.5 rounded bg-slate-200 text-slate-700 ml-1">
                        {s.payment_method}
                      </span>
                    </div>
                    <div className="text-slate-500">
                      {s.items.map((i: any) => `${i.quantity}x ${i.product_name}`).join(", ")}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => setReceiptSale({ ...s, shop_name: shopName })}
                      className="text-indigo-600 hover:bg-indigo-50 px-2 py-1 rounded font-medium flex items-center gap-1"
                      title="Print Receipt"
                    >
                      <Printer className="w-3 h-3" />
                    </button>
                    {s.status === "completed" ? (
                      <button
                        onClick={() => setVoidTarget(s)}
                        className="text-red-600 hover:bg-red-50 px-2 py-1 rounded font-medium flex items-center gap-1"
                      >
                        <Ban className="w-3 h-3" /> Void
                      </button>
                    ) : (
                      <span className="text-slate-400 line-through">Voided</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Void Sale Modal */}
      {voidTarget && (
        <div className="fixed inset-0 bg-slate-900/50 flex items-center justify-center p-4 z-50">
          <form onSubmit={handleVoidSale} className="bg-white rounded-xl p-6 max-w-sm w-full space-y-4">
            <h3 className="font-bold text-slate-900">Void Sale ({formatMoney(voidTarget.total_amount, currency)})</h3>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Reason for Void</label>
              <input
                required
                value={voidReason}
                onChange={(e) => setVoidReason(e.target.value)}
                placeholder="e.g., Cashier entered wrong item"
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Manager PIN (if Cashier)</label>
              <input
                value={managerPin}
                onChange={(e) => setManagerPin(e.target.value)}
                placeholder="1234"
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm font-mono"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setVoidTarget(null)} className="px-4 py-2 text-xs font-semibold text-slate-600">
                Cancel
              </button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-red-600 text-white text-xs font-semibold">
                Confirm Void
              </button>
            </div>
          </form>
        </div>
      )}
      <QuickAddItemModal
        open={showQuickAdd}
        onClose={() => setShowQuickAdd(false)}
        onSaved={(created) => {
          loadData();
          if (created && created.current_stock > 0) addToCart(created);
        }}
      />

      {/* Sticky Mobile Cart Summary Bar */}
      {cart.length > 0 && (
        <div className="lg:hidden fixed bottom-14 inset-x-3 z-20 bg-slate-900 text-white rounded-xl px-4 py-2.5 shadow-xl flex items-center justify-between text-xs">
          <div>
            <span className="font-bold">{cart.reduce((a, c) => a + c.quantity, 0)} item(s)</span>
            <span className="mx-1.5 text-slate-400">•</span>
            <span className="font-bold text-emerald-300 tabular-nums">{formatMoney(total, currency)}</span>
          </div>
          <button
            onClick={() => document.getElementById("pos-checkout-panel")?.scrollIntoView({ behavior: "smooth" })}
            className="px-3 py-1.5 rounded-lg bg-indigo-600 font-semibold"
          >
            Checkout →
          </button>
        </div>
      )}

      {/* Printable POS Receipt Modal */}
      {receiptSale && (
        <div className="fixed inset-0 bg-slate-900/50 flex items-center justify-center p-4 z-50">
          <div id="printable-receipt" className="bg-white rounded-xl p-6 max-w-xs w-full space-y-3 font-mono text-xs shadow-2xl">
            <div className="text-center border-b border-dashed border-slate-300 pb-3">
              <div className="font-bold text-sm text-slate-900">{receiptSale.shop_name}</div>
              <div className="text-[11px] text-slate-500">
                Receipt #{String(receiptSale.id || "").slice(0, 8).toUpperCase()}
              </div>
              <div className="text-[10px] text-slate-400">
                {receiptSale.sold_at ? new Date(receiptSale.sold_at).toLocaleString() : new Date().toLocaleString()}
              </div>
            </div>

            <div className="space-y-1.5 border-b border-dashed border-slate-300 pb-3">
              {receiptSale.items?.map((it: any, idx: number) => (
                <div key={idx} className="flex justify-between gap-2">
                  <span className="truncate">{it.quantity}x {it.product_name}</span>
                  <span className="tabular-nums shrink-0">{formatMoney(it.quantity * it.unit_price, currency)}</span>
                </div>
              ))}
            </div>

            <div className="space-y-1 text-xs">
              {receiptSale.discount_amount > 0 && (
                <div className="flex justify-between text-slate-500">
                  <span>Discount</span>
                  <span>-{formatMoney(receiptSale.discount_amount, currency)}</span>
                </div>
              )}
              <div className="flex justify-between font-bold text-sm text-slate-900">
                <span>TOTAL</span>
                <span>{formatMoney(receiptSale.total_amount, currency)}</span>
              </div>
              <div className="flex justify-between text-[11px] text-slate-500 uppercase">
                <span>Paid via</span>
                <span>{receiptSale.payment_method}</span>
              </div>
            </div>

            <div className="text-center text-[10px] text-slate-400 pt-2 border-t border-dashed border-slate-300">
              Thank you for shopping with us!
            </div>

            <div className="flex gap-2 pt-2 no-print">
              <button
                onClick={() => setReceiptSale(null)}
                className="flex-1 py-2 rounded-lg border border-slate-300 text-slate-600 font-sans font-semibold"
              >
                Close
              </button>
              <button
                onClick={() => window.print()}
                className="flex-1 py-2 rounded-lg bg-indigo-600 text-white font-sans font-semibold flex items-center justify-center gap-1"
              >
                <Printer className="w-3.5 h-3.5" /> Print
              </button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
