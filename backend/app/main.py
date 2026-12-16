from fastapi import FastAPI, Request, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text
from app.core.config import settings
from app.db.session import Base, engine, SessionLocal
from app.db.migrations import run_safe_migrations
from app.api import auth, products, vendors, sales, customers, shifts, analytics, subscription, audit, team, admin, rbac, security_center

# Ensure tables exist and run non-destructive column/membership migrations
Base.metadata.create_all(bind=engine)
run_safe_migrations()

app = FastAPI(
    title=settings.APP_NAME,
    version="1.0.0",
    description="Multi-tenant SaaS ERP & POS for Small Businesses",
)

allowed_origins = [o.strip() for o in settings.CORS_ORIGINS.split(",") if o.strip()]
app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins if settings.ENVIRONMENT == "production" else [],
    allow_origin_regex=None if settings.ENVIRONMENT == "production" else r"^https?://.*$",
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "X-CSRF-Token"],
)


@app.middleware("http")
async def add_security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["Permissions-Policy"] = "camera=(), microphone=()"
    response.headers["Content-Security-Policy"] = "default-src 'self'; frame-ancestors 'none';"
    if settings.ENVIRONMENT == "production":
        response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
    return response

app.include_router(auth.router, prefix="/api")
app.include_router(products.router, prefix="/api")
app.include_router(vendors.router, prefix="/api")
app.include_router(sales.router, prefix="/api")
app.include_router(customers.router, prefix="/api")
app.include_router(shifts.router, prefix="/api")
app.include_router(analytics.router, prefix="/api")
app.include_router(subscription.router, prefix="/api")
app.include_router(audit.router, prefix="/api")
app.include_router(team.router, prefix="/api")
app.include_router(admin.router, prefix="/api")
app.include_router(rbac.router, prefix="/api")
app.include_router(security_center.router, prefix="/api")


@app.get("/api/health")
def health():
    try:
        db = SessionLocal()
        db.execute(text("SELECT 1"))
        db.close()
        return {"status": "ok", "db": "connected", "service": settings.APP_NAME}
    except Exception:
        raise HTTPException(status_code=503, detail="Database unavailable")
