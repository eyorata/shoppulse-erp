from typing import Dict, Any

PLAN_TIERS: Dict[str, Dict[str, Any]] = {
    "starter": {
        "id": "starter",
        "name": "Starter",
        "subtitle": "Single Small Shop",
        "price_etb": 499,
        "price_usd": 9,
        "max_users": 2,
        "max_branches": 1,
        "max_vendors": 25,
        "max_products": 500,
        "features": [
            "Fast POS checkout & barcode scan",
            "Business-type starter templates",
            "Up to 2 staff users (1 Owner + 1 Cashier)",
            "Up to 25 vendors & 500 SKUs",
            "Daily & Weekly sales summaries",
            "Low-stock alerts",
        ],
        "allows_yearly_compare": False,
        "allows_credit_ledger": False,
        "allows_audit_logs": False,
    },
    "growth": {
        "id": "growth",
        "name": "Growth",
        "subtitle": "Busy Shop / Mini-Market",
        "price_etb": 1299,
        "price_usd": 24,
        "max_users": 5,
        "max_branches": 2,
        "max_vendors": None,  # Unlimited
        "max_products": None,
        "features": [
            "Up to 5 staff users & 2 branches",
            "Unlimited vendors & products",
            "Weekly, Monthly, Yearly & Custom comparisons",
            "Customer Credit (Udhar/Tab) Ledger",
            "Daily Shift Close (Z-Report) & Cash Variance",
            "Dead stock & profit margin trap alerts",
        ],
        "allows_yearly_compare": True,
        "allows_credit_ledger": True,
        "allows_audit_logs": True,
    },
    "business": {
        "id": "business",
        "name": "Business",
        "subtitle": "Multi-Branch & Wholesale",
        "price_etb": 2999,
        "price_usd": 59,
        "max_users": 15,
        "max_branches": 5,
        "max_vendors": None,
        "max_products": None,
        "features": [
            "15+ staff users & up to 5 branches",
            "Unlimited vendors & products",
            "Cross-branch stock transfers & comparisons",
            "Immutable Audit Logs & Manager PIN approvals",
            "CSV/Report exports & API access",
            "Priority support & automated daily summaries",
        ],
        "allows_yearly_compare": True,
        "allows_credit_ledger": True,
        "allows_audit_logs": True,
    },
}


def get_plan(tier: str) -> Dict[str, Any]:
    return PLAN_TIERS.get(tier, PLAN_TIERS["starter"])
