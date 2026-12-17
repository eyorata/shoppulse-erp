from datetime import datetime, date
from typing import Optional, List, Dict, Any
from pydantic import BaseModel, EmailStr, Field


class RegisterRequest(BaseModel):
    shop_name: str = Field(..., min_length=2)
    business_type: str = "grocery"
    currency: str = "ETB"
    plan_tier: str = "growth"
    owner_name: str = Field(..., min_length=2)
    email: EmailStr
    password: str = Field(..., min_length=8)
    pin_code: str = "1234"
    seed_demo: bool = True


class LoginRequest(BaseModel):
    email: str
    password: str
    remember_device: bool = True
    device_name: Optional[str] = None


class StaffCreate(BaseModel):
    full_name: str
    email: EmailStr
    password: str = Field(..., min_length=6)
    role: str = Field(..., pattern="^(manager|store_keeper|cashier)$")
    pin_code: Optional[str] = None
    branch_id: Optional[str] = None


class ProductCreate(BaseModel):
    sku: str = ""
    barcode: str = ""
    name: str
    category: str
    base_unit: str = "piece"
    purchase_unit: str = ""
    conversion_factor: float = 1.0
    cost_price: float = Field(..., ge=0)
    sell_price: float = Field(..., ge=0)
    reorder_level: float = 5.0
    current_stock: float = 0.0
    image_url: str = ""
    custom_attributes: Dict[str, Any] = Field(default_factory=dict)


class ProductUpdate(BaseModel):
    sku: Optional[str] = None
    barcode: Optional[str] = None
    name: Optional[str] = None
    category: Optional[str] = None
    base_unit: Optional[str] = None
    purchase_unit: Optional[str] = None
    conversion_factor: Optional[float] = None
    cost_price: Optional[float] = None
    sell_price: Optional[float] = None
    reorder_level: Optional[float] = None
    image_url: Optional[str] = None
    custom_attributes: Optional[Dict[str, Any]] = None


class StockAdjustmentRequest(BaseModel):
    product_id: str
    change_qty: float
    reason: str = Field(..., pattern="^(purchase|damage|spoilage|return|adjustment|transfer_in|transfer_out)$")
    unit_cost: Optional[float] = None
    vendor_id: Optional[str] = None
    branch_id: Optional[str] = None
    notes: str = ""


class VendorCreate(BaseModel):
    name: str
    phone: str = ""
    email: str = ""
    notes: str = ""


class VendorPaymentRequest(BaseModel):
    amount: float = Field(..., gt=0)
    notes: str = ""


class CustomerCreate(BaseModel):
    name: str
    phone: str = ""
    credit_limit: float = 5000.0


class CreditPaymentRequest(BaseModel):
    amount: float = Field(..., gt=0)
    payment_method: str = "cash"
    notes: str = ""


class SaleItemInput(BaseModel):
    product_id: str
    quantity: float = Field(..., gt=0)
    unit_price: Optional[float] = None


class SaleCreate(BaseModel):
    items: List[SaleItemInput]
    payment_method: str = "cash"  # cash, telebirr, mobile_money, bank, credit, split
    payment_breakdown: Dict[str, float] = Field(default_factory=dict)
    discount_amount: float = 0.0
    customer_id: Optional[str] = None
    branch_id: Optional[str] = None
    client_tx_id: Optional[str] = None


class VoidSaleRequest(BaseModel):
    reason: str = Field(..., min_length=3)
    manager_pin: str = ""


class ShiftCloseCreate(BaseModel):
    actual_cash: float = Field(..., ge=0)
    notes: str = ""


class PlanChangeRequest(BaseModel):
    plan_tier: str = Field(..., pattern="^(starter|growth|business)$")
