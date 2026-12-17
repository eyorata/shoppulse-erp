"use client";

import React, { useEffect, useState } from "react";
import AppShell from "@/components/AppShell";
import QuickAddItemModal from "@/components/QuickAddItemModal";
import { apiFetch, API_BASE, formatMoney, getSession, getActiveBranchId } from "@/lib/api";
import { compressProductImage } from "@/lib/image";
import { useI18n } from "@/lib/i18n";
import {
  Plus,
  ArrowUpDown,
  Package,
  History,
  Archive,
  RotateCcw,
  Trash2,
  Upload,
  Sparkles,
  Download,
  Undo2,
  CheckSquare,
  X,
} from "lucide-react";

export default function InventoryPage() {
  const { t } = useI18n();
  const [products, setProducts] = useState<any[]>([]);
  const [archivedProducts, setArchivedProducts] = useState<any[]>([]);
  const [vendors, setVendors] = useState<any[]>([]);
  const [movements, setMovements] = useState<any[]>([]);
  const [tab, setTab] = useState<"products" | "archived" | "ledger">("products");
  const [currency, setCurrency] = useState("ETB");

  // Modals
  const [showQuickAdd, setShowQuickAdd] = useState(false);
  const [showStarter, setShowStarter] = useState(false);
  const [showBulkCsv, setShowBulkCsv] = useState(false);
  const [adjustProd, setAdjustProd] = useState<any>(null);
  const [deleteTarget, setDeleteTarget] = useState<any>(null);
  const [authSecret, setAuthSecret] = useState("");
  const [error, setError] = useState("");
  const [itemHistory, setItemHistory] = useState<any>(null);

  const openItemHistory = async (productId: string) => {
    const res = await apiFetch(`/products/${productId}/history`);
    setItemHistory(res);
  };

  // Inline editing
  const [editingPriceId, setEditingPriceId] = useState<string | null>(null);
  const [editingPriceVal, setEditingPriceVal] = useState("");

  // Multi-select
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkCategory, setBulkCategory] = useState("");
  const [bulkPrice, setBulkPrice] = useState("");

  // Starter items
  const [starterItems, setStarterItems] = useState<any[]>([]);
  const [starterChecked, setStarterChecked] = useState<string[]>([]);

  // Bulk CSV
  const [csvRows, setCsvRows] = useState<any[]>([]);
  const [csvPreview, setCsvPreview] = useState<any>(null);
  const [importMsg, setImportMsg] = useState("");
  const [shops, setShops] = useState<any[]>([]);
  const [transferProd, setTransferProd] = useState<any>(null);
  const [tfFrom, setTfFrom] = useState("");
  const [tfTo, setTfTo] = useState("");
  const [tfQty, setTfQty] = useState(1);
  const [tfNotes, setTfNotes] = useState("");

  // Stock adjust form
  const [adjQty, setAdjQty] = useState(10);
  const [adjReason, setAdjReason] = useState("purchase");
  const [adjVendorId, setAdjVendorId] = useState("");
  const [adjNotes, setAdjNotes] = useState("");

  // 10-second Undo toast
  const [undoToast, setUndoToast] = useState<{
    message: string;
    onUndo: () => Promise<void>;
  } | null>(null);

  const load = () => {
    const bid = getActiveBranchId();
    apiFetch(`/products?branch_id=${encodeURIComponent(bid)}`).then(setProducts).catch(() => {});
    apiFetch("/products?archived_only=true").then(setArchivedProducts).catch(() => {});
    apiFetch("/vendors").then(setVendors).catch(() => {});
    apiFetch("/products/movements").then(setMovements).catch(() => {});
    apiFetch("/team/shops").then((s) => {
      setShops(s);
      if (s.length >= 2) {
        setTfFrom(s[0].id);
        setTfTo(s[1].id);
      }
    }).catch(() => {});
  };

  useEffect(() => {
    const s = getSession();
    if (s?.tenant?.currency) setCurrency(s.tenant.currency);
    load();
  }, []);

  const showUndo = (message: string, onUndo: () => Promise<void>) => {
    setUndoToast({ message, onUndo });
    setTimeout(() => {
      setUndoToast((prev) => (prev?.message === message ? null : prev));
    }, 10000);
  };

  const handleInlinePriceSave = async (p: any) => {
    const val = Number(editingPriceVal);
    setEditingPriceId(null);
    if (isNaN(val) || val < 0 || val === p.sell_price) return;
    await apiFetch(`/products/${p.id}`, {
      method: "PATCH",
      body: JSON.stringify({ sell_price: val }),
    });
    load();
  };

  const handleAdjust = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustProd) return;
    setError("");
    try {
      const bid = getActiveBranchId();
      await apiFetch("/products/stock-adjust", {
        method: "POST",
        body: JSON.stringify({
          product_id: adjustProd.id,
          change_qty: adjQty,
          reason: adjReason,
          vendor_id: adjReason === "purchase" && adjVendorId ? adjVendorId : null,
          branch_id: bid !== "all" ? bid : null,
          notes: adjNotes,
        }),
      });
      setAdjustProd(null);
      setAdjNotes("");
      load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleRemoveClick = async (p: any) => {
    if (p.has_history) {
      await apiFetch(`/products/${p.id}/archive`, { method: "POST" });
      load();
      showUndo(
        `"${p.name}" has past sales, so it was archived instead of deleted. You can restore it anytime.`,
        async () => {
          await apiFetch(`/products/${p.id}/restore`, { method: "POST" });
          load();
        }
      );
    } else {
      setDeleteTarget(p);
    }
  };

  const handleArchiveOnly = async (p: any) => {
    await apiFetch(`/products/${p.id}/archive`, { method: "POST" });
    load();
    showUndo(`Archived "${p.name}".`, async () => {
      await apiFetch(`/products/${p.id}/restore`, { method: "POST" });
      load();
    });
  };

  const confirmPermanentDelete = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deleteTarget) return;
    const snapshot = { ...deleteTarget };
    try {
      await apiFetch(`/products/${deleteTarget.id}?auth_secret=${encodeURIComponent(authSecret)}`, {
        method: "DELETE",
      });
      setDeleteTarget(null);
      setAuthSecret("");
      load();
      showUndo(`Permanently deleted "${snapshot.name}".`, async () => {
        await apiFetch("/products", {
          method: "POST",
          body: JSON.stringify({
            name: snapshot.name,
            category: snapshot.category,
            base_unit: snapshot.base_unit,
            cost_price: snapshot.cost_price,
            sell_price: snapshot.sell_price,
            reorder_level: snapshot.reorder_level,
            current_stock: 0,
            barcode: snapshot.barcode || "",
          }),
        });
        load();
      });
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleBulkAction = async (action: string) => {
    if (selectedIds.length === 0) return;
    await apiFetch("/products/bulk-action", {
      method: "POST",
      body: JSON.stringify({
        product_ids: selectedIds,
        action,
        category: bulkCategory || undefined,
        sell_price: bulkPrice ? Number(bulkPrice) : undefined,
      }),
    });
    setSelectedIds([]);
    setBulkCategory("");
    setBulkPrice("");
    load();
  };

  const openStarterModal = async () => {
    const meta = await apiFetch("/products/meta");
    setStarterItems(meta.starter_items || []);
    setStarterChecked([]);
    setShowStarter(true);
  };

  const importStarter = async () => {
    if (starterChecked.length === 0) return;
    await apiFetch("/products/starter-import", {
      method: "POST",
      body: JSON.stringify({ names: starterChecked }),
    });
    setShowStarter(false);
    load();
  };

  const handleCsvFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (ev) => {
      const text = String(ev.target?.result || "");
      const lines = text.split(/\r?\n/).filter((l) => l.trim() !== "");
      if (lines.length < 2) return;
      const headers = lines[0].split(",").map((h) => h.trim());
      const parsed = lines.slice(1).map((line) => {
        const cols = line.split(",");
        const obj: Record<string, any> = {};
        headers.forEach((h, i) => {
          obj[h] = (cols[i] ?? "").trim();
        });
        return obj;
      });
      setCsvRows(parsed);
      const preview = await apiFetch("/products/bulk-csv", {
        method: "POST",
        body: JSON.stringify({ rows: parsed, dry_run: true }),
      });
      setCsvPreview(preview);
    };
    reader.readAsText(file);
  };

  const confirmCsvImport = async () => {
    const res = await apiFetch("/products/bulk-csv", {
      method: "POST",
      body: JSON.stringify({ rows: csvRows, dry_run: false }),
    });
    setShowBulkCsv(false);
    setCsvRows([]);
    setCsvPreview(null);
    load();
    setImportMsg(`Imported ${res.imported} items (${res.error_count} rows skipped due to errors).`);
    setTimeout(() => setImportMsg(""), 5000);
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  return (
    <AppShell>
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">{t("inv_title")}</h1>
            <p className="text-sm text-slate-500">
              {t("inv_sub")}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={async () => {
                const s = getSession();
                const res = await fetch(`${API_BASE}/analytics/export/inventory`, {
                  headers: s?.access_token ? { Authorization: `Bearer ${s.access_token}` } : {},
                });
                const blob = await res.blob();
                const url = URL.createObjectURL(blob);
                const a = document.createElement("a");
                a.href = url;
                a.download = "shoppulse_inventory_export.csv";
                a.click();
                URL.revokeObjectURL(url);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold"
            >
              <Download className="w-3.5 h-3.5 text-emerald-600" /> Export CSV
            </button>
            <button
              onClick={openStarterModal}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold"
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-500" /> {t("inv_starter")}
            </button>
            <button
              onClick={() => setShowBulkCsv(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold"
            >
              <Upload className="w-3.5 h-3.5 text-indigo-600" /> {t("inv_bulk")}
            </button>
            <button
              onClick={() => setShowQuickAdd(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shadow-sm"
            >
              <Plus className="w-4 h-4" /> {t("pos_add_item")}
            </button>
          </div>
        </div>

        {/* Tabs */}
        <div className="inline-flex rounded-xl bg-white border border-slate-200 p-1 text-xs font-semibold">
          <button
            onClick={() => setTab("products")}
            className={`px-3.5 py-1.5 rounded-lg flex items-center gap-1.5 ${
              tab === "products" ? "bg-indigo-600 text-white" : "text-slate-600"
            }`}
          >
            <Package className="w-3.5 h-3.5" /> {t("inv_tab_active")} ({products.length})
          </button>
          <button
            onClick={() => setTab("archived")}
            className={`px-3.5 py-1.5 rounded-lg flex items-center gap-1.5 ${
              tab === "archived" ? "bg-indigo-600 text-white" : "text-slate-600"
            }`}
          >
            <Archive className="w-3.5 h-3.5" /> {t("inv_tab_archived")} ({archivedProducts.length})
          </button>
          <button
            onClick={() => setTab("ledger")}
            className={`px-3.5 py-1.5 rounded-lg flex items-center gap-1.5 ${
              tab === "ledger" ? "bg-indigo-600 text-white" : "text-slate-600"
            }`}
          >
            <History className="w-3.5 h-3.5" /> {t("inv_tab_ledger")}
          </button>
        </div>

        {importMsg && <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs">{importMsg}</div>}
        {error && <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs">{error}</div>}

        {/* Multi-select Bulk Actions Bar */}
        {tab === "products" && selectedIds.length > 0 && (
          <div className="bg-indigo-50 border border-indigo-200 rounded-xl p-3 flex flex-wrap items-center gap-3 text-xs">
            <span className="font-bold text-indigo-900 flex items-center gap-1.5">
              <CheckSquare className="w-4 h-4" /> {selectedIds.length} selected
            </span>
            <div className="flex items-center gap-1">
              <input
                value={bulkCategory}
                onChange={(e) => setBulkCategory(e.target.value)}
                placeholder="New category"
                className="border rounded px-2 py-1 bg-white w-28"
              />
              <button onClick={() => handleBulkAction("change_category")} className="px-2.5 py-1 rounded bg-white border font-semibold">
                Set Category
              </button>
            </div>
            <div className="flex items-center gap-1">
              <input
                type="number"
                value={bulkPrice}
                onChange={(e) => setBulkPrice(e.target.value)}
                placeholder="New price"
                className="border rounded px-2 py-1 bg-white w-24"
              />
              <button onClick={() => handleBulkAction("change_price")} className="px-2.5 py-1 rounded bg-white border font-semibold">
                Set Price
              </button>
            </div>
            <button onClick={() => handleBulkAction("archive")} className="px-3 py-1 rounded bg-amber-600 text-white font-semibold">
              Archive Selected
            </button>
            <button onClick={() => handleBulkAction("delete")} className="px-3 py-1 rounded bg-red-600 text-white font-semibold">
              Delete Selected
            </button>
          </div>
        )}

        {tab === "products" && (
          <>
          {/* Mobile Card View (< md) */}
          <div className="md:hidden space-y-3">
            {products.map((p) => (
              <div key={`mob-${p.id}`} className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm space-y-3 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <input
                      type="checkbox"
                      checked={selectedIds.includes(p.id)}
                      onChange={() => toggleSelect(p.id)}
                      className="mt-1"
                    />
                    <label title="Tap to upload photo" className="relative cursor-pointer shrink-0 group">
                      {p.image_url ? (
                        <img src={p.image_url} alt={p.name} className="w-16 h-16 rounded-xl object-cover border border-slate-200" />
                      ) : (
                        <div className="w-16 h-16 rounded-xl bg-indigo-50 text-indigo-600 font-bold text-base flex items-center justify-center border border-dashed border-indigo-200">
                          {p.name.slice(0, 2).toUpperCase()}
                        </div>
                      )}
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          const compressed = await compressProductImage(file);
                          await apiFetch(`/products/${p.id}`, { method: "PATCH", body: JSON.stringify({ image_url: compressed }) });
                          load();
                        }}
                      />
                    </label>
                    <div className="min-w-0">
                      <div className="font-bold text-slate-900 text-sm truncate">{p.name}</div>
                      <div className="text-slate-400">{p.category} • {p.barcode || p.sku || "No SKU"}</div>
                    </div>
                  </div>
                  <button
                    onClick={() => setAdjustProd(p)}
                    className={`font-bold px-2 py-0.5 rounded-full shrink-0 ${
                      p.is_low_stock ? "bg-red-50 text-red-600" : "bg-emerald-50 text-emerald-700"
                    }`}
                  >
                    {p.current_stock} {p.base_unit}
                  </button>
                </div>

                <div className="flex items-center justify-between pt-1 border-t border-slate-100">
                  <div>
                    <span className="text-slate-400">Price: </span>
                    <button
                      onClick={() => {
                        setEditingPriceId(p.id);
                        setEditingPriceVal(String(p.sell_price));
                      }}
                      className="font-bold text-indigo-700 underline"
                    >
                      {formatMoney(p.sell_price, currency)}
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button onClick={() => openItemHistory(p.id)} className="px-2 py-1 rounded bg-indigo-50 text-indigo-700 font-semibold">
                      History
                    </button>
                    <button onClick={() => setAdjustProd(p)} className="px-2 py-1 rounded bg-slate-100 text-slate-700 font-semibold">
                      Stock
                    </button>
                    {shops.length > 1 && (
                      <button
                        onClick={() => {
                          setTransferProd(p);
                          setTfQty(1);
                          setTfNotes("");
                        }}
                        className="px-2 py-1 rounded bg-sky-50 text-sky-700 font-semibold"
                      >
                        Transfer
                      </button>
                    )}
                    <button onClick={() => handleRemoveClick(p)} className="px-2 py-1 rounded bg-red-50 text-red-700 font-semibold">
                      Remove
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Desktop Table View (>= md) */}
          <div className="hidden md:block bg-white rounded-xl border border-slate-200 shadow-sm overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase">
                <tr>
                  <th className="px-3 py-3">
                    <input
                      type="checkbox"
                      checked={selectedIds.length === products.length && products.length > 0}
                      onChange={(e) => setSelectedIds(e.target.checked ? products.map((p) => p.id) : [])}
                    />
                  </th>
                  <th className="px-4 py-3">Product</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Sell Price (Tap to Edit)</th>
                  <th className="px-4 py-3">Stock (Tap to Adjust)</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {products.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/60">
                    <td className="px-3 py-3">
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(p.id)}
                        onChange={() => toggleSelect(p.id)}
                      />
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2.5">
                        <label title="Click to upload or change photo" className="cursor-pointer shrink-0">
                          {p.image_url ? (
                            <img src={p.image_url} alt={p.name} className="w-14 h-14 rounded-xl object-cover border border-slate-200 hover:opacity-80" />
                          ) : (
                            <div className="w-14 h-14 rounded-xl bg-indigo-50 text-indigo-600 font-bold text-xs flex items-center justify-center border border-dashed border-indigo-200 hover:bg-indigo-100">
                              +Pic
                            </div>
                          )}
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={async (e) => {
                              const file = e.target.files?.[0];
                              if (!file) return;
                              const compressed = await compressProductImage(file);
                              await apiFetch(`/products/${p.id}`, { method: "PATCH", body: JSON.stringify({ image_url: compressed }) });
                              load();
                            }}
                          />
                        </label>
                        <div>
                          <div className="font-semibold text-slate-900">{p.name}</div>
                          <div className="text-slate-400 font-mono text-[11px]">{p.barcode || p.sku || "—"}</div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-600">{p.category}</td>
                    <td className="px-4 py-3 tabular-nums">
                      {editingPriceId === p.id ? (
                        <input
                          autoFocus
                          type="number"
                          value={editingPriceVal}
                          onChange={(e) => setEditingPriceVal(e.target.value)}
                          onBlur={() => handleInlinePriceSave(p)}
                          onKeyDown={(e) => e.key === "Enter" && handleInlinePriceSave(p)}
                          className="w-24 border border-indigo-500 rounded px-2 py-1"
                        />
                      ) : (
                        <button
                          onClick={() => {
                            setEditingPriceId(p.id);
                            setEditingPriceVal(String(p.sell_price));
                          }}
                          className="font-semibold text-indigo-700 hover:underline"
                          title="Tap to edit price"
                        >
                          {formatMoney(p.sell_price, currency)}
                        </button>
                      )}
                    </td>
                    <td className="px-4 py-3 tabular-nums">
                      <button
                        onClick={() => setAdjustProd(p)}
                        className={`font-bold hover:underline ${p.is_low_stock ? "text-red-600" : "text-slate-900"}`}
                        title="Tap to adjust stock with reason"
                      >
                        {p.current_stock} {p.base_unit}
                      </button>
                    </td>
                    <td className="px-4 py-3 text-right space-x-1.5 whitespace-nowrap">
                      <button
                        onClick={() => openItemHistory(p.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-semibold"
                        title="View Stock & Edit History"
                      >
                        <History className="w-3 h-3" /> History
                      </button>
                      <button
                        onClick={() => setAdjustProd(p)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold"
                      >
                        <ArrowUpDown className="w-3 h-3" /> Stock
                      </button>
                      {shops.length > 1 && (
                        <button
                          onClick={() => {
                            setTransferProd(p);
                            setTfQty(1);
                            setTfNotes("");
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-700 font-semibold"
                        >
                          Transfer
                        </button>
                      )}
                      <button
                        onClick={() => handleArchiveOnly(p)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 font-semibold"
                      >
                        <Archive className="w-3 h-3" /> Archive
                      </button>
                      <button
                        onClick={() => handleRemoveClick(p)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-50 hover:bg-red-100 text-red-700 font-semibold"
                      >
                        <Trash2 className="w-3 h-3" /> Remove
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </>
        )}

        {tab === "archived" && (
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-x-auto">
            <table className="w-full min-w-[600px] text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase">
                <tr>
                  <th className="px-4 py-3">Archived Item</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Price</th>
                  <th className="px-4 py-3 text-right">Restore</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {archivedProducts.map((p) => (
                  <tr key={p.id}>
                    <td className="px-4 py-3 font-semibold text-slate-800">{p.name}</td>
                    <td className="px-4 py-3 text-slate-500">{p.category}</td>
                    <td className="px-4 py-3 tabular-nums">{formatMoney(p.sell_price, currency)}</td>
                    <td className="px-4 py-3 text-right">
                      <button
                        onClick={async () => {
                          await apiFetch(`/products/${p.id}/restore`, { method: "POST" });
                          load();
                        }}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold hover:bg-emerald-700"
                      >
                        <RotateCcw className="w-3.5 h-3.5" /> Restore
                      </button>
                    </td>
                  </tr>
                ))}
                {archivedProducts.length === 0 && (
                  <tr>
                    <td colSpan={4} className="px-4 py-8 text-center text-slate-400">
                      No archived items.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        {tab === "ledger" && (
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-x-auto">
            <table className="w-full min-w-[600px] text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase">
                <tr>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Product</th>
                  <th className="px-4 py-3">Reason</th>
                  <th className="px-4 py-3">Change</th>
                  <th className="px-4 py-3">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {movements.map((m) => (
                  <tr key={m.id}>
                    <td className="px-4 py-3 text-slate-500">{new Date(m.created_at).toLocaleString()}</td>
                    <td className="px-4 py-3 font-semibold text-slate-900">{m.product_name}</td>
                    <td className="px-4 py-3 uppercase">
                      <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-semibold">{m.reason}</span>
                    </td>
                    <td className={`px-4 py-3 font-bold tabular-nums ${m.change_qty >= 0 ? "text-emerald-600" : "text-red-600"}`}>
                      {m.change_qty >= 0 ? `+${m.change_qty}` : m.change_qty}
                    </td>
                    <td className="px-4 py-3 text-slate-500">{m.notes}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* 10-second Undo Toast */}
      {undoToast && (
        <div className="fixed bottom-6 right-6 bg-slate-900 text-white px-4 py-3 rounded-xl shadow-2xl flex items-center gap-4 text-xs z-50 max-w-md">
          <span>{undoToast.message}</span>
          <button
            onClick={async () => {
              const fn = undoToast.onUndo;
              setUndoToast(null);
              await fn();
            }}
            className="px-3 py-1 rounded-lg bg-indigo-500 hover:bg-indigo-400 font-bold flex items-center gap-1 shrink-0"
          >
            <Undo2 className="w-3.5 h-3.5" /> Undo
          </button>
        </div>
      )}

      <QuickAddItemModal open={showQuickAdd} onClose={() => setShowQuickAdd(false)} onSaved={load} />

      {/* Per-Item History Drawer */}
      {itemHistory && (
        <div className="fixed inset-0 bg-slate-900/50 flex justify-end z-50">
          <div className="bg-white w-full max-w-xl h-full overflow-y-auto p-6 shadow-2xl space-y-6 text-xs">
            <div className="flex items-start justify-between border-b border-slate-200 pb-4">
              <div>
                <h3 className="text-lg font-bold text-slate-900">{itemHistory.product.name} — History</h3>
                <p className="text-slate-500">
                  Current Stock: <strong>{itemHistory.product.current_stock} {itemHistory.product.base_unit}</strong> • Price:{" "}
                  <strong>{formatMoney(itemHistory.product.sell_price, currency)}</strong>
                </p>
              </div>
              <button onClick={() => setItemHistory(null)} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2">
              <h4 className="font-bold text-slate-900 text-sm">Edit & Price Audit Log ({itemHistory.edits.length})</h4>
              <div className="divide-y divide-slate-100 border rounded-xl">
                {itemHistory.edits.map((e: any) => (
                  <div key={e.id} className="p-3 space-y-1">
                    <div className="flex justify-between">
                      <span className="font-mono font-semibold text-indigo-700">{e.action}</span>
                      <span className="text-slate-400">{new Date(e.created_at).toLocaleString()}</span>
                    </div>
                    <div className="text-slate-600">
                      By <strong>{e.user_name}</strong>
                      {e.details?.before !== undefined && (
                        <span className="ml-2">
                          ({String(e.details.before)} → <strong>{String(e.details.after)}</strong>)
                        </span>
                      )}
                      {e.details?.notes && <span className="ml-2 text-slate-400">• {e.details.notes}</span>}
                    </div>
                  </div>
                ))}
                {itemHistory.edits.length === 0 && (
                  <div className="p-4 text-center text-slate-400">No edit history recorded yet.</div>
                )}
              </div>
            </div>

            <div className="space-y-2">
              <h4 className="font-bold text-slate-900 text-sm">Stock Movement Ledger ({itemHistory.movements.length})</h4>
              <div className="divide-y divide-slate-100 border rounded-xl">
                {itemHistory.movements.map((m: any) => (
                  <div key={m.id} className="p-3 flex items-center justify-between">
                    <div>
                      <span className="uppercase px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-semibold">{m.reason}</span>
                      <div className="text-slate-400 mt-1">{m.notes || new Date(m.created_at).toLocaleString()}</div>
                    </div>
                    <div className="text-right">
                      <span className={`font-bold tabular-nums text-sm ${m.change_qty >= 0 ? "text-emerald-600" : "text-red-600"}`}>
                        {m.change_qty >= 0 ? `+${m.change_qty}` : m.change_qty}
                      </span>
                      <div className="text-[11px] text-slate-400">{new Date(m.created_at).toLocaleDateString()}</div>
                    </div>
                  </div>
                ))}
                {itemHistory.movements.length === 0 && (
                  <div className="p-4 text-center text-slate-400">No stock movements recorded yet.</div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Starter List Modal */}
      {showStarter && (
        <div className="fixed inset-0 bg-slate-900/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl p-6 max-w-md w-full space-y-4 text-xs">
            <h3 className="font-bold text-base text-slate-900">Starter Items List (1-Tap Add)</h3>
            <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
              {starterItems.map((item) => (
                <label key={item.name} className="py-2.5 flex items-center justify-between gap-2 cursor-pointer">
                  <div className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      disabled={item.already_added}
                      checked={starterChecked.includes(item.name)}
                      onChange={(e) =>
                        setStarterChecked((prev) =>
                          e.target.checked ? [...prev, item.name] : prev.filter((n) => n !== item.name)
                        )
                      }
                    />
                    <span className={item.already_added ? "text-slate-400 line-through" : "font-semibold text-slate-800"}>
                      {item.name}
                    </span>
                  </div>
                  <span className="text-slate-500 tabular-nums">{formatMoney(item.sell_price, currency)}</span>
                </label>
              ))}
            </div>
            <div className="flex justify-end gap-2">
              <button onClick={() => setShowStarter(false)} className="px-4 py-2 text-slate-600 font-semibold">Cancel</button>
              <button onClick={importStarter} className="px-4 py-2 rounded-lg bg-indigo-600 text-white font-semibold">
                Add Selected ({starterChecked.length})
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bulk CSV Import Modal */}
      {showBulkCsv && (
        <div className="fixed inset-0 bg-slate-900/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl p-6 max-w-2xl w-full space-y-4 text-xs max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base text-slate-900">Bulk Import Items (CSV / Excel)</h3>
              <a
                href={`${API_BASE}/products/csv-template`}
                className="inline-flex items-center gap-1 text-indigo-600 font-semibold hover:underline"
              >
                <Download className="w-3.5 h-3.5" /> Download CSV Template
              </a>
            </div>
            <input type="file" accept=".csv,text/csv" onChange={handleCsvFile} className="block w-full text-xs border rounded-lg p-2" />

            {csvPreview && (
              <div className="space-y-3">
                <div className="flex gap-3 font-semibold">
                  <span className="text-emerald-700">Valid rows: {csvPreview.valid_count}</span>
                  <span className="text-red-600">Errors: {csvPreview.error_count}</span>
                </div>
                {csvPreview.errors?.length > 0 && (
                  <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 max-h-32 overflow-y-auto space-y-1">
                    {csvPreview.errors.map((er: any, i: number) => (
                      <div key={i}>{er.message}</div>
                    ))}
                  </div>
                )}
                {csvPreview.preview?.length > 0 && (
                  <div className="border rounded-lg overflow-x-auto max-h-40">
                    <table className="w-full text-left text-[11px]">
                      <thead className="bg-slate-50">
                        <tr>
                          <th className="px-2 py-1.5">Name</th>
                          <th className="px-2 py-1.5">Unit</th>
                          <th className="px-2 py-1.5">Price</th>
                          <th className="px-2 py-1.5">Stock</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        {csvPreview.preview.map((r: any, i: number) => (
                          <tr key={i}>
                            <td className="px-2 py-1">{r.name}</td>
                            <td className="px-2 py-1">{r.base_unit}</td>
                            <td className="px-2 py-1">{r.sell_price}</td>
                            <td className="px-2 py-1">{r.current_stock}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button onClick={() => setShowBulkCsv(false)} className="px-4 py-2 text-slate-600 font-semibold">Cancel</button>
              <button
                disabled={!csvPreview || csvPreview.valid_count === 0}
                onClick={confirmCsvImport}
                className="px-4 py-2 rounded-lg bg-indigo-600 text-white font-semibold disabled:opacity-40"
              >
                Import {csvPreview?.valid_count || 0} Valid Items
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Permanent Delete Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 bg-slate-900/50 flex items-center justify-center p-4 z-50">
          <form onSubmit={confirmPermanentDelete} className="bg-white rounded-xl p-6 max-w-sm w-full space-y-4 text-xs">
            <h3 className="font-bold text-base text-red-700">Permanently Delete &quot;{deleteTarget.name}&quot;?</h3>
            <p className="text-slate-600">
              This item has zero sales and zero stock movements. Enter your PIN or password to confirm permanent deletion.
            </p>
            <input
              type="password"
              required
              value={authSecret}
              onChange={(e) => setAuthSecret(e.target.value)}
              placeholder="Manager PIN or Password"
              className="w-full border rounded-lg px-3 py-2 text-sm"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setDeleteTarget(null)} className="px-4 py-2 text-slate-600 font-semibold">Cancel</button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-red-600 text-white font-semibold">Permanent Delete</button>
            </div>
          </form>
        </div>
      )}

      {/* Stock Transfer Modal */}
      {transferProd && (
        <div className="fixed inset-0 bg-slate-900/50 flex items-center justify-center p-4 z-50">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setError("");
              try {
                await apiFetch("/products/transfer", {
                  method: "POST",
                  body: JSON.stringify({
                    product_id: transferProd.id,
                    from_branch_id: tfFrom,
                    to_branch_id: tfTo,
                    quantity: tfQty,
                    notes: tfNotes,
                  }),
                });
                setTransferProd(null);
                setImportMsg(`Transferred ${tfQty} ${transferProd.base_unit} of ${transferProd.name}.`);
                load();
              } catch (err: any) {
                setError(err.message);
              }
            }}
            className="bg-white rounded-xl p-6 max-w-md w-full space-y-3 text-xs"
          >
            <h3 className="font-bold text-base text-slate-900">Transfer Stock: {transferProd.name}</h3>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-slate-500">From Branch</label>
                <select value={tfFrom} onChange={(e) => setTfFrom(e.target.value)} className="w-full border rounded-lg px-3 py-2">
                  {shops.map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-slate-500">To Branch</label>
                <select value={tfTo} onChange={(e) => setTfTo(e.target.value)} className="w-full border rounded-lg px-3 py-2">
                  {shops.map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label className="text-slate-500">Quantity ({transferProd.base_unit})</label>
              <input type="number" step="0.01" min="0.01" required value={tfQty} onChange={(e) => setTfQty(Number(e.target.value))} className="w-full border rounded-lg px-3 py-2" />
            </div>
            <input value={tfNotes} onChange={(e) => setTfNotes(e.target.value)} placeholder="Transfer note (optional)" className="w-full border rounded-lg px-3 py-2" />
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setTransferProd(null)} className="px-4 py-2 text-slate-600 font-semibold">Cancel</button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-indigo-600 text-white font-semibold">Transfer Stock</button>
            </div>
          </form>
        </div>
      )}

      {/* Stock Adjust Modal */}
      {adjustProd && (
        <div className="fixed inset-0 bg-slate-900/50 flex items-center justify-center p-4 z-50">
          <form onSubmit={handleAdjust} className="bg-white rounded-xl p-6 max-w-md w-full space-y-3 text-xs">
            <h3 className="font-bold text-base text-slate-900">Stock Movement: {adjustProd.name}</h3>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-slate-500">Reason *</label>
                <select value={adjReason} onChange={(e) => setAdjReason(e.target.value)} className="w-full border rounded-lg px-3 py-2">
                  <option value="purchase">Add Stock (Purchase)</option>
                  <option value="damage">Damaged / Breakage</option>
                  <option value="spoilage">Spoilage / Expired</option>
                  <option value="adjustment">Correction / Count Adjustment</option>
                </select>
              </div>
              <div>
                <label className="text-slate-500">Quantity ({adjustProd.base_unit})</label>
                <input type="number" step="0.01" required value={adjQty} onChange={(e) => setAdjQty(Number(e.target.value))} className="w-full border rounded-lg px-3 py-2" />
              </div>
            </div>
            {adjReason === "purchase" && (
              <div>
                <label className="text-slate-500">Vendor / Distributor (Optional)</label>
                <select value={adjVendorId} onChange={(e) => setAdjVendorId(e.target.value)} className="w-full border rounded-lg px-3 py-2">
                  <option value="">-- Select Vendor --</option>
                  {vendors.map((v) => (
                    <option key={v.id} value={v.id}>{v.name}</option>
                  ))}
                </select>
              </div>
            )}
            <input value={adjNotes} onChange={(e) => setAdjNotes(e.target.value)} placeholder="Notes (e.g., Invoice #402)" className="w-full border rounded-lg px-3 py-2" />
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setAdjustProd(null)} className="px-4 py-2 text-slate-600 font-semibold">Cancel</button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-indigo-600 text-white font-semibold">Save to Ledger</button>
            </div>
          </form>
        </div>
      )}
    </AppShell>
  );
}
