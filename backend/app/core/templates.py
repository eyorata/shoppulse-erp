from datetime import date, timedelta
from typing import Dict, List, Any
from urllib.parse import quote


def _future_date(days: int) -> str:
    return (date.today() + timedelta(days=days)).isoformat()


_CAT_THEMES = {
    "oil": ("#FEF3C7", "#D97706", "🫗"),
    "grain": ("#FEF9C3", "#CA8A04", "🌾"),
    "flour": ("#FEF9C3", "#CA8A04", "🌾"),
    "sugar": ("#F1F5F9", "#475569", "🧂"),
    "spice": ("#FFEDD5", "#EA580C", "🌶️"),
    "beverage": ("#DBEAFE", "#2563EB", "🥤"),
    "dairy": ("#E0F2FE", "#0284C7", "🥛"),
    "antibiotic": ("#DCFCE7", "#16A34A", "💊"),
    "pain": ("#FEE2E2", "#DC2626", "💊"),
    "vitamin": ("#FEF3C7", "#D97706", "🍊"),
    "medical": ("#E0E7FF", "#4F46E5", "🩹"),
    "cement": ("#E2E8F0", "#334155", "🧱"),
    "paint": ("#FCE7F3", "#DB2777", "🎨"),
    "tool": ("#FFEDD5", "#EA580C", "🔧"),
    "plumbing": ("#DBEAFE", "#2563EB", "🚿"),
    "apparel": ("#EDE9FE", "#7C3AED", "👕"),
    "shirt": ("#EDE9FE", "#7C3AED", "👕"),
    "shoe": ("#F3E8FF", "#9333EA", "👟"),
    "stationery": ("#E0E7FF", "#4F46E5", "📓"),
}


def _make_item_svg(name: str, category: str) -> str:
    key = f"{category} {name}".lower()
    bg, fg, icon = "#EEF2FF", "#4F46E5", "📦"
    for kw, theme in _CAT_THEMES.items():
        if kw in key:
            bg, fg, icon = theme
            break
    label = "".join(w[0] for w in name.split()[:2]).upper() or "SP"
    svg = (
        f'<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160" viewBox="0 0 160 160">'
        f'<rect width="160" height="160" rx="24" fill="{bg}"/>'
        f'<text x="80" y="84" font-size="56" text-anchor="middle" dominant-baseline="central">{icon}</text>'
        f'<text x="80" y="136" font-family="system-ui,sans-serif" font-size="16" font-weight="700" '
        f'fill="{fg}" text-anchor="middle">{label}</text>'
        f'</svg>'
    )
    return f"data:image/svg+xml;utf8,{quote(svg)}"


BUSINESS_TEMPLATES: Dict[str, Dict[str, Any]] = {
    "grocery": {
        "id": "grocery",
        "name": "Grocery & Mini-Market",
        "description": "Pre-loaded with cooking oil, wheat/teff flour, sugar, rice, beverages, and expiry tracking.",
        "units": ["kg", "liter", "pack", "piece", "sack_50kg"],
        "vendors": [
            {"name": "Addis Edible Oil Distributors", "phone": "+251-911-234567", "balance_owed": 4500.00},
            {"name": "Adaama Flour & Grain Mill", "phone": "+251-912-345678", "balance_owed": 0.00},
            {"name": "East Africa Beverage Co.", "phone": "+251-913-456789", "balance_owed": 2200.00},
        ],
        "products": [
            {
                "sku": "GRC-OIL-1L", "barcode": "629100100101", "name": "Sunflower Cooking Oil 1L",
                "category": "Cooking Oils", "base_unit": "liter", "purchase_unit": "carton_12",
                "conversion_factor": 12, "cost_price": 240.00, "sell_price": 285.00,
                "reorder_level": 15, "current_stock": 42,
                "custom_attributes": {"brand": "SunGold", "expiry_date": _future_date(180)}
            },
            {
                "sku": "GRC-OIL-5L", "barcode": "629100100102", "name": "Vegetable Oil 5L Jerrycan",
                "category": "Cooking Oils", "base_unit": "piece", "purchase_unit": "piece",
                "conversion_factor": 1, "cost_price": 1150.00, "sell_price": 1320.00,
                "reorder_level": 8, "current_stock": 6,  # Low stock alert!
                "custom_attributes": {"brand": "Omaar", "expiry_date": _future_date(210)}
            },
            {
                "sku": "GRC-WHT-1K", "barcode": "629100100103", "name": "Wheat Flour (1kg)",
                "category": "Grains & Flour", "base_unit": "kg", "purchase_unit": "sack_50kg",
                "conversion_factor": 50, "cost_price": 82.00, "sell_price": 98.00,
                "reorder_level": 30, "current_stock": 120,
                "custom_attributes": {"origin": "Bale", "expiry_date": _future_date(120)}
            },
            {
                "sku": "GRC-TEF-1K", "barcode": "629100100104", "name": "Magna White Teff (1kg)",
                "category": "Grains & Flour", "base_unit": "kg", "purchase_unit": "sack_50kg",
                "conversion_factor": 50, "cost_price": 135.00, "sell_price": 155.00,
                "reorder_level": 25, "current_stock": 85,
                "custom_attributes": {"origin": "Debre Zeit"}
            },
            {
                "sku": "GRC-SUG-1K", "barcode": "629100100105", "name": "White Sugar (1kg)",
                "category": "Spices & Sugar", "base_unit": "kg", "purchase_unit": "sack_50kg",
                "conversion_factor": 50, "cost_price": 105.00, "sell_price": 112.00,  # Low margin trap!
                "reorder_level": 20, "current_stock": 60,
                "custom_attributes": {"brand": "Wonji"}
            },
            {
                "sku": "GRC-RIC-1K", "barcode": "629100100106", "name": "Basmati Rice (1kg)",
                "category": "Grains & Flour", "base_unit": "kg", "purchase_unit": "sack_25kg",
                "conversion_factor": 25, "cost_price": 140.00, "sell_price": 175.00,
                "reorder_level": 15, "current_stock": 38,
                "custom_attributes": {"expiry_date": _future_date(300)}
            },
            {
                "sku": "GRC-PST-500", "barcode": "629100100107", "name": "Macaroni / Pasta 500g",
                "category": "Dry Goods", "base_unit": "pack", "purchase_unit": "carton_20",
                "conversion_factor": 20, "cost_price": 48.00, "sell_price": 65.00,
                "reorder_level": 20, "current_stock": 55,
                "custom_attributes": {"brand": "Kaliti", "expiry_date": _future_date(240)}
            },
            {
                "sku": "GRC-MLK-1L", "barcode": "629100100108", "name": "Fresh Pasteurized Milk 1L",
                "category": "Dairy & Beverages", "base_unit": "liter", "purchase_unit": "crate_12",
                "conversion_factor": 12, "cost_price": 75.00, "sell_price": 95.00,
                "reorder_level": 10, "current_stock": 14,
                "custom_attributes": {"brand": "Shola", "expiry_date": _future_date(5)}  # Expiring soon!
            },
            {
                "sku": "GRC-WTR-1L", "barcode": "629100100109", "name": "Bottled Spring Water 1L",
                "category": "Dairy & Beverages", "base_unit": "piece", "purchase_unit": "pack_12",
                "conversion_factor": 12, "cost_price": 18.00, "sell_price": 30.00,
                "reorder_level": 24, "current_stock": 96,
                "custom_attributes": {"brand": "AquaSafe"}
            },
            {
                "sku": "GRC-SOP-1", "barcode": "629100100110", "name": "Laundry Bar Soap 250g",
                "category": "Household", "base_unit": "piece", "purchase_unit": "carton_36",
                "conversion_factor": 36, "cost_price": 32.00, "sell_price": 45.00,
                "reorder_level": 12, "current_stock": 40,
                "custom_attributes": {"brand": "TopWash"}
            },
            {
                "sku": "GRC-TEA-100", "barcode": "629100100111", "name": "Black Tea Leaves 100g",
                "category": "Spices & Sugar", "base_unit": "pack", "purchase_unit": "pack",
                "conversion_factor": 1, "cost_price": 55.00, "sell_price": 78.00,
                "reorder_level": 10, "current_stock": 22,  # Will leave as dead stock in demo seed
                "custom_attributes": {"brand": "WushWush", "expiry_date": _future_date(365)}
            },
            {
                "sku": "GRC-TMT-400", "barcode": "629100100112", "name": "Tomato Paste 400g Tin",
                "category": "Dry Goods", "base_unit": "piece", "purchase_unit": "carton_24",
                "conversion_factor": 24, "cost_price": 90.00, "sell_price": 120.00,
                "reorder_level": 12, "current_stock": 4,  # Low stock!
                "custom_attributes": {"expiry_date": _future_date(20)}  # Expiring soon!
            },
        ],
    },
    "pharmacy": {
        "id": "pharmacy",
        "name": "Pharmacy & Drug Store",
        "description": "Pre-configured with batch numbers, expiry dates, strip/box unit conversions, and prescription flags.",
        "units": ["strip", "box", "bottle", "piece"],
        "vendors": [
            {"name": "EPSS Pharma Supply", "phone": "+251-911-555101", "balance_owed": 8500.00},
            {"name": "MedTech Imports", "phone": "+251-911-555102", "balance_owed": 0.00},
        ],
        "products": [
            {
                "sku": "PHM-PAR-500", "barcode": "629200100101", "name": "Paracetamol 500mg (10-tab strip)",
                "category": "Pain Relief", "base_unit": "strip", "purchase_unit": "box_10",
                "conversion_factor": 10, "cost_price": 22.00, "sell_price": 35.00,
                "reorder_level": 20, "current_stock": 75,
                "custom_attributes": {"batch_number": "B2026-09", "expiry_date": _future_date(300), "requires_prescription": False}
            },
            {
                "sku": "PHM-AMX-500", "barcode": "629200100102", "name": "Amoxicillin 500mg Capsule",
                "category": "Antibiotics", "base_unit": "strip", "purchase_unit": "box_10",
                "conversion_factor": 10, "cost_price": 65.00, "sell_price": 95.00,
                "reorder_level": 15, "current_stock": 10,
                "custom_attributes": {"batch_number": "AMX-441", "expiry_date": _future_date(18), "requires_prescription": True}
            },
            {
                "sku": "PHM-VIT-C", "barcode": "629200100103", "name": "Vitamin C 1000mg Effervescent",
                "category": "Vitamins", "base_unit": "bottle", "purchase_unit": "bottle",
                "conversion_factor": 1, "cost_price": 180.00, "sell_price": 260.00,
                "reorder_level": 8, "current_stock": 25,
                "custom_attributes": {"batch_number": "VC-902", "expiry_date": _future_date(240), "requires_prescription": False}
            },
            {
                "sku": "PHM-ORS-1", "barcode": "629200100104", "name": "Oral Rehydration Salts (ORS)",
                "category": "First Aid", "base_unit": "piece", "purchase_unit": "box_50",
                "conversion_factor": 50, "cost_price": 14.00, "sell_price": 25.00,
                "reorder_level": 25, "current_stock": 60,
                "custom_attributes": {"batch_number": "ORS-11", "expiry_date": _future_date(400), "requires_prescription": False}
            },
        ],
    },
    "hardware": {
        "id": "hardware",
        "name": "Hardware & Building Materials",
        "description": "Tailored for cement, pipes, tools, paint, and electrical supplies with warranty and dimension attributes.",
        "units": ["piece", "bag", "meter", "liter", "kg"],
        "vendors": [
            {"name": "Mugher Cement Agency", "phone": "+251-911-777201", "balance_owed": 15000.00},
            {"name": "Bole Steel & Tools", "phone": "+251-911-777202", "balance_owed": 0.00},
        ],
        "products": [
            {
                "sku": "HRD-CEM-50", "barcode": "629300100101", "name": "OPC Cement 50kg Bag",
                "category": "Cement & Masonry", "base_unit": "bag", "purchase_unit": "bag",
                "conversion_factor": 1, "cost_price": 1050.00, "sell_price": 1180.00,
                "reorder_level": 20, "current_stock": 45,
                "custom_attributes": {"brand": "Dangote", "weight_kg": 50}
            },
            {
                "sku": "HRD-PNT-4L", "barcode": "629300100102", "name": "Plastic Wall Paint 4L White",
                "category": "Paint", "base_unit": "piece", "purchase_unit": "piece",
                "conversion_factor": 1, "cost_price": 820.00, "sell_price": 1050.00,
                "reorder_level": 6, "current_stock": 4,
                "custom_attributes": {"brand": "BrightCoat", "color": "Pure White"}
            },
            {
                "sku": "HRD-PVC-4M", "barcode": "629300100103", "name": "PVC Water Pipe 1/2 inch (Meter)",
                "category": "Plumbing", "base_unit": "meter", "purchase_unit": "pipe_4m",
                "conversion_factor": 4, "cost_price": 75.00, "sell_price": 110.00,
                "reorder_level": 20, "current_stock": 64,
                "custom_attributes": {"diameter": "1/2 inch"}
            },
            {
                "sku": "HRD-HMR-1", "barcode": "629300100104", "name": "Claw Hammer Steel Handle",
                "category": "Tools", "base_unit": "piece", "purchase_unit": "piece",
                "conversion_factor": 1, "cost_price": 290.00, "sell_price": 420.00,
                "reorder_level": 5, "current_stock": 12,
                "custom_attributes": {"warranty_months": 12}
            },
        ],
    },
    "clothing": {
        "id": "clothing",
        "name": "Clothing & Boutique",
        "description": "Designed for apparel and footwear with size, color, and seasonal collection attributes.",
        "units": ["piece", "pair", "pack"],
        "vendors": [
            {"name": "Merkato Textile Wholesale", "phone": "+251-911-888301", "balance_owed": 0.00},
        ],
        "products": [
            {
                "sku": "CLT-TSH-M", "barcode": "629400100101", "name": "Cotton Crew T-Shirt (Medium)",
                "category": "Men's Wear", "base_unit": "piece", "purchase_unit": "pack_6",
                "conversion_factor": 6, "cost_price": 320.00, "sell_price": 550.00,
                "reorder_level": 10, "current_stock": 24,
                "custom_attributes": {"size": "M", "color": "Navy Blue", "season": "All-Season"}
            },
            {
                "sku": "CLT-JNS-32", "barcode": "629400100102", "name": "Slim Fit Denim Jeans (32)",
                "category": "Men's Wear", "base_unit": "piece", "purchase_unit": "piece",
                "conversion_factor": 1, "cost_price": 950.00, "sell_price": 1450.00,
                "reorder_level": 5, "current_stock": 14,
                "custom_attributes": {"size": "32", "color": "Dark Indigo"}
            },
            {
                "sku": "CLT-SHU-42", "barcode": "629400100103", "name": "Casual Sneakers (Size 42)",
                "category": "Footwear", "base_unit": "pair", "purchase_unit": "pair",
                "conversion_factor": 1, "cost_price": 1400.00, "sell_price": 2100.00,
                "reorder_level": 4, "current_stock": 3,
                "custom_attributes": {"size": "42", "color": "White/Black"}
            },
        ],
    },
    "general": {
        "id": "general",
        "name": "General Retail & Kiosk",
        "description": "Flexible starter setup for any small retail shop or kiosk.",
        "units": ["piece", "pack", "kg", "liter"],
        "vendors": [
            {"name": "General Wholesale Depot", "phone": "+251-911-000100", "balance_owed": 0.00},
        ],
        "products": [
            {
                "sku": "GEN-001", "barcode": "629500100101", "name": "Bottled Water 500ml",
                "category": "Beverages", "base_unit": "piece", "purchase_unit": "pack_12",
                "conversion_factor": 12, "cost_price": 12.00, "sell_price": 20.00,
                "reorder_level": 24, "current_stock": 72,
                "custom_attributes": {}
            },
            {
                "sku": "GEN-002", "barcode": "629500100102", "name": "Notebook A4 100 Pages",
                "category": "Stationery", "base_unit": "piece", "purchase_unit": "pack_10",
                "conversion_factor": 10, "cost_price": 65.00, "sell_price": 95.00,
                "reorder_level": 10, "current_stock": 30,
                "custom_attributes": {}
            },
        ],
    },
}

for _tmpl in BUSINESS_TEMPLATES.values():
    for _prod in _tmpl.get("products", []):
        if not _prod.get("image_url"):
            _prod["image_url"] = _make_item_svg(_prod["name"], _prod.get("category", ""))
