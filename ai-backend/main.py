"""
Wasla AI Backend — Full analytics engine.

Endpoints:
  POST /predict-orders    → Forecast daily/monthly orders using ML
  POST /predict-salary    → Forecast monthly salary based on current performance
  POST /best-driver       → Identify top-performing driver
  POST /best-employee     → Rank employees by composite performance score
  POST /top-platform      → Rank platforms by order volume & growth
  POST /smart-alerts      → Generate operational alerts from data patterns
  POST /detect-anomalies  → Detect salary, order, and deduction anomalies
  GET  /health            → Liveness check (no auth required)

Security:
  - API key auth via X-Internal-Key header. REQUIRED: the service refuses to
    start without AI_INTERNAL_KEY unless AI_ALLOW_INSECURE=true is set
    explicitly (local development only).
  - Per-IP rate limiting via Redis when REDIS_URL is set, otherwise in-memory:
    MAX_REQUESTS_PER_WINDOW per RATE_LIMIT_WINDOW_SECS. Note that requests
    arriving through a single gateway share one apparent IP, so the effective
    per-user limit is the one enforced upstream in the Node layer.
  - Payload size: /predict-orders caps content-length and total input size. The
    other endpoints rely on their Pydantic list/field limits.
    (There is no 2 MB Uvicorn cap — --limit-max-requests bounds the number of
    requests before a worker restart, not the request size.)
  - CORS restricted to configured origins
  - /docs and /redoc are exposed only in the explicit insecure local mode
"""

import hmac
import logging
import os
import time
import hashlib
import threading

from typing import Annotated

_logger = logging.getLogger("wasla.ai_backend")

from fastapi import FastAPI, Depends, Request, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from starlette.responses import JSONResponse
from datetime import date as _date

from pydantic import BaseModel, Field, field_validator

from model import (
    predict_orders,
    predict_salary_forecast,
    find_best_driver,
    rank_employees,
    rank_platforms,
    generate_smart_alerts,
    detect_anomalies,
    analyze_salary,
)

# ─── Configuration ────────────────────────────────────────────────────────────


# Every protected endpoint MUST include this value in X-Internal-Key.
AI_INTERNAL_KEY: str | None = os.getenv("AI_INTERNAL_KEY")

# Running without a key is only possible by asking for it explicitly.
# Previously the service silently disabled authentication whenever the key was
# absent, and the only guard was a SEPARATE variable (ENV=production). Forgetting
# ENV — a common deployment slip, and 'development' was the default — produced a
# service with no authentication at all AND an interactive /docs page mapping
# every endpoint. Insecure operation now requires a deliberate act, not an
# omission.
AI_ALLOW_INSECURE: bool = os.getenv("AI_ALLOW_INSECURE", "").strip().lower() in (
    "1",
    "true",
    "yes",
)

# AI_ALLOW_INSECURE must never be active in a deployed/production environment.
# Detect common production signals and refuse to boot rather than run open.
_PRODUCTION_SIGNALS = (
    bool(os.getenv("RENDER")),
    bool(os.getenv("VERCEL")),
    os.getenv("ENV", "").strip().lower() == "production",
    os.getenv("ENVIRONMENT", "").strip().lower() == "production",
    os.getenv("NODE_ENV", "").strip().lower() == "production",
)
if AI_ALLOW_INSECURE and any(_PRODUCTION_SIGNALS):
    raise SystemExit(
        "[security] FATAL: AI_ALLOW_INSECURE=true is set in what looks like a\n"
        "production environment (RENDER/VERCEL/ENV=production detected).\n"
        "This flag disables all endpoint authentication and is permitted for\n"
        "LOCAL DEVELOPMENT ONLY. Remove AI_ALLOW_INSECURE and set\n"
        "AI_INTERNAL_KEY instead (generate with: openssl rand -hex 32)."
    )

# Rate limiting: max N requests per IP per window (seconds)
MAX_REQUESTS_PER_WINDOW: int = int(os.getenv("RATE_LIMIT_MAX", "60"))
RATE_LIMIT_WINDOW_SECS: int = int(os.getenv("RATE_LIMIT_WINDOW", "60"))
RATE_LIMIT_CLEANUP_EVERY_SECS: int = int(os.getenv("RATE_LIMIT_CLEANUP_EVERY", "300"))

if not AI_INTERNAL_KEY and not AI_ALLOW_INSECURE:
    raise SystemExit(
        "[security] FATAL: AI_INTERNAL_KEY is required.\n"
        "Generate one with:  openssl rand -hex 32\n"
        "Then add it to your environment secrets.\n"
        "\n"
        "For LOCAL DEVELOPMENT ONLY you may run without authentication by setting\n"
        "AI_ALLOW_INSECURE=true. Never set that in a deployed environment: it\n"
        "leaves all endpoints open and exposes /docs."
    )

if AI_INTERNAL_KEY:
    _masked = AI_INTERNAL_KEY[:4] + "****"
    print(f"[security] API key auth ENABLED (key={_masked})")
else:
    print(
        "[security] WARNING: running with AI_ALLOW_INSECURE=true — "
        "endpoint authentication is DISABLED and /docs is exposed. "
        "Local development only."
    )

# ─── Rate Limiter ─────────────────────────────────────────────────────────────

_rate_lock = threading.Lock()
# { ip_hash: (window_start_ts, request_count) }
# FIX #14: Use plain dict with .get() instead of defaultdict.
# defaultdict auto-creates an entry on any key read, causing unbounded memory growth
# (every unique IP hash creates a permanent entry even if it never exceeds the limit).
_rate_store: dict[str, tuple[float, int]] = {}
_last_rate_cleanup = 0.0


_TRUSTED_PROXIES = {p.strip() for p in os.getenv("TRUSTED_PROXIES", "").split(",") if p.strip()}


def _get_client_ip(request: Request) -> str:
    """Extract real client IP, honouring X-Forwarded-For only from trusted proxies."""
    peer = request.client.host if request.client else "unknown"
    if peer in _TRUSTED_PROXIES:
        forwarded_for = request.headers.get("X-Forwarded-For")
        if forwarded_for:
            parts = [p.strip() for p in forwarded_for.split(",") if p.strip()]
            # Each proxy appends the address it saw to the RIGHT, so the leftmost
            # entries are whatever the client chose to send. Walk from the right and
            # stop at the first address that is not one of our own proxies.
            for hop in reversed(parts):
                if hop not in _TRUSTED_PROXIES:
                    return hop
    return peer


def _cleanup_rate_store(now: float) -> None:
    """Drop expired buckets so the in-memory rate-limit store does not grow forever."""
    # The timestamp is intentionally shared by every request handled by this worker.
    global _last_rate_cleanup  # skipcq: PYL-W0603

    if now - _last_rate_cleanup < RATE_LIMIT_CLEANUP_EVERY_SECS:
        return

    expiry_cutoff = now - RATE_LIMIT_WINDOW_SECS
    stale_keys = [
        ip_key for ip_key, (window_start, _count) in _rate_store.items()
        if window_start < expiry_cutoff
    ]
    for ip_key in stale_keys:
        _rate_store.pop(ip_key, None)

    _last_rate_cleanup = now


import redis

REDIS_URL = os.getenv("REDIS_URL")
if REDIS_URL:
    # Explicit timeouts so an unreachable (rather than actively-refusing) Redis
    # host can't hang every request indefinitely — without these, a network
    # blip alone becomes a full-service outage since the socket layer blocks
    # well past the point where redis.RedisError would otherwise be raised.
    rate_store = redis.Redis.from_url(
        REDIS_URL, socket_timeout=2, socket_connect_timeout=2,
    )
else:
    rate_store = None

def check_rate_limit(request: Request) -> None:
    """Raise 429 if the caller exceeds the configured rate limit."""
    ip = _get_client_ip(request)
    
    if rate_store:
        try:
            key = f"rate_limit:{ip}"
            count = rate_store.incr(key)
            if count == 1:
                rate_store.expire(key, RATE_LIMIT_WINDOW_SECS)
            if count > MAX_REQUESTS_PER_WINDOW:
                raise HTTPException(
                    status_code=429,
                    detail=f"Too many requests. Limit: {MAX_REQUESTS_PER_WINDOW} per {RATE_LIMIT_WINDOW_SECS}s.",
                    headers={"Retry-After": str(RATE_LIMIT_WINDOW_SECS)},
                )
            return
        except redis.RedisError as exc:
            # Fallback to in-memory on Redis error - but never silently.
            _logger.warning("Redis rate-limit backend failed (%s); falling back to in-memory store", exc)

    # In-memory fallback
    ip_key = hashlib.sha256(ip.encode()).hexdigest()[:16]
    now = time.monotonic()
    with _rate_lock:
        _cleanup_rate_store(now)
        window_start, count = _rate_store.get(ip_key, (0.0, 0))
        if now - window_start >= RATE_LIMIT_WINDOW_SECS:
            _rate_store[ip_key] = (now, 1)
        else:
            count += 1
            if count > MAX_REQUESTS_PER_WINDOW:
                raise HTTPException(
                    status_code=429,
                    detail=f"Too many requests. Limit: {MAX_REQUESTS_PER_WINDOW} per {RATE_LIMIT_WINDOW_SECS}s.",
                    headers={"Retry-After": str(RATE_LIMIT_WINDOW_SECS)},
                )
            _rate_store[ip_key] = (window_start, count)


def verify_internal_key(x_internal_key: str | None = Header(default=None)) -> None:
    """Validate the shared internal API key (only when configured)."""
    if not AI_INTERNAL_KEY:
        return  # Auth disabled — dev/test mode
    if not x_internal_key:
        raise HTTPException(status_code=401, detail="Missing X-Internal-Key header.")
    # Constant-time comparison to prevent timing attacks. Compared as UTF-8
    # bytes: compare_digest raises TypeError for non-ASCII str, which turned a
    # bad key into a 500 instead of a 403.
    if not hmac.compare_digest(AI_INTERNAL_KEY.encode("utf-8"), x_internal_key.encode("utf-8")):
        raise HTTPException(status_code=403, detail="Invalid X-Internal-Key.")


# Combined dependency: rate limit first, then key check
def _security(request: Request, x_internal_key: str | None = Header(default=None)) -> None:
    check_rate_limit(request)
    verify_internal_key(x_internal_key)


# ─── App ──────────────────────────────────────────────────────────────────────

# Schema docs are exposed only in the deliberately-insecure local mode. Keying
# this off `not AI_INTERNAL_KEY` alone meant a forgotten key published a full
# interactive map of every endpoint.
_EXPOSE_DOCS = AI_ALLOW_INSECURE and not AI_INTERNAL_KEY

app = FastAPI(
    title="Wasla AI Engine",
    version="2.0.0",
    docs_url="/docs" if _EXPOSE_DOCS else None,
    redoc_url="/redoc" if _EXPOSE_DOCS else None,
)

# Get allowed origins from environment or use safe defaults
def parse_allowed_origins(value: str) -> list[str]:
    return [origin for item in value.split(",") if (origin := item.strip())]


ALLOWED_ORIGINS = parse_allowed_origins(os.getenv(
    "CORS_ALLOWED_ORIGINS",
    "http://localhost:3000,http://localhost:5173,http://localhost:5000" # NOSONAR
))

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,  # NOSONAR
    allow_credentials=True,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "X-Requested-With", "X-Internal-Key"],
    max_age=600,
)


@app.middleware("http")
async def limit_predict_orders_body(request: Request, call_next):
    if request.url.path == "/predict-orders" and request.method == "POST":
        content_length = request.headers.get("content-length")
        if content_length is not None:
            try:
                declared_length = int(content_length)
            except ValueError:
                return JSONResponse(status_code=400, content={"detail": "Invalid Content-Length"})
            if declared_length < 0:
                return JSONResponse(status_code=400, content={"detail": "Invalid Content-Length"})
            if declared_length > 100_000:
                return JSONResponse(status_code=413, content={"detail": "Payload too large"})
        chunks = []
        received = 0
        async for chunk in request.stream():
            received += len(chunk)
            if received > 100_000:
                return JSONResponse(status_code=413, content={"detail": "Payload too large"})
            chunks.append(chunk)
        # Starlette replays the cached body to FastAPI's JSON parser.
        request._body = b"".join(chunks)  # skipcq: PYL-W0212
    return await call_next(request)


# ─── Request / Response schemas ───────────────────────────────────────────────


class DayRecord(BaseModel):
    date: str = Field(..., max_length=32)
    orders: float = Field(..., allow_inf_nan=False)
    app_name: str | None = Field(default=None, max_length=200)
    employee_id: str | None = Field(default=None, max_length=200)
    employee_name: str | None = Field(default=None, max_length=200)

    @field_validator("date")
    @classmethod
    def _validate_date(cls, value: str) -> str:
        try:
            _date.fromisoformat(value)
        except ValueError as exc:
            raise ValueError(f"date must be an ISO 8601 date (YYYY-MM-DD): {value!r}") from exc
        return value


class PredictOrdersRequest(BaseModel):
    history: list[DayRecord] = Field(..., min_length=1, max_length=1000)
    forecast_days: int = Field(7, ge=1, le=90)


class PredictOrdersResponse(BaseModel):
    daily_forecast: list[dict]
    monthly_total_predicted: float
    trend: str  # "up" | "down" | "stable"
    trend_percent: float
    confidence: str  # "high" | "medium" | "low"


class BestDriverRequest(BaseModel):
    history: list[DayRecord] = Field(..., min_length=1, max_length=1000)
    top_n: int = Field(5, ge=1, le=50)


class DriverRank(BaseModel):
    employee_id: str
    employee_name: str
    total_orders: int
    daily_avg: float
    trend: str
    trend_percent: float
    consistency_score: float


class BestDriverResponse(BaseModel):
    drivers: list[DriverRank]


class TopPlatformRequest(BaseModel):
    history: list[DayRecord] = Field(..., min_length=1, max_length=1000)


class PlatformRank(BaseModel):
    app_name: str
    total_orders: int
    share_percent: float
    growth_percent: float
    avg_daily: float


class TopPlatformResponse(BaseModel):
    platforms: list[PlatformRank]


class SmartAlertsRequest(BaseModel):
    history: list[DayRecord] = Field(..., min_length=7, max_length=1000)
    thresholds: dict[str, float] = Field(default_factory=lambda: {
        "low_demand_drop_percent": -20,
        "high_demand_spike_percent": 30,
        "driver_drop_percent": -25,
    })


class Alert(BaseModel):
    type: str  # "low_demand" | "high_demand" | "driver_drop" | "driver_spike"
    severity: str  # "warning" | "critical" | "info"
    message: str
    value: float
    entity: str | None = None


class SmartAlertsResponse(BaseModel):
    alerts: list[Alert]


class SalaryAnalysisRequest(BaseModel):
    base_salary: float = Field(..., ge=0, le=1_000_000)
    orders: int = Field(..., ge=0, le=100_000)
    bonus: float = Field(0, ge=0, le=1_000_000)


class SalaryAnalysisResponse(BaseModel):
    expected_salary: float
    risk: str  # "underpaid" | "normal" | "overpaid"
    diff_percent: float


# ─── New AI Systems Schemas ─────────────────────────────────────────────────


class SalaryForecastRequest(BaseModel):
    current_orders: int = Field(..., ge=0, le=100_000, description="Orders completed so far this month")
    days_passed: int = Field(..., ge=1, le=31, description="Days passed in current month")
    avg_order_value: float = Field(5.0, ge=0, le=10_000, description="Average earnings per order")
    base_salary: float = Field(0, ge=0, le=1_000_000, description="Fixed base salary component")
    working_days_per_month: int = Field(30, ge=1, le=31)


class SalaryForecastResponse(BaseModel):
    predicted_monthly_salary: float
    current_daily_avg: float
    projected_monthly_orders: int
    confidence: str  # "high" | "medium" | "low"
    trend: str  # "on_track" | "above_target" | "below_target"
    days_remaining: int


class EmployeeRecord(BaseModel):
    employee_id: str = Field(..., max_length=200)
    employee_name: str = Field(..., max_length=200)
    total_orders: int = Field(0, ge=0, le=100_000)
    attendance_days: int = Field(0, ge=0, le=366)
    error_count: int = Field(0, ge=0, le=10_000)
    late_days: int = Field(0, ge=0, le=366)
    salary: float = Field(0, ge=0, le=1_000_000)
    avg_orders_per_day: float = Field(0, ge=0, le=10_000)


class BestEmployeeRequest(BaseModel):
    employees: list[EmployeeRecord] = Field(..., min_length=1, max_length=500)
    top_n: int = Field(5, ge=1, le=50)


class EmployeeRank(BaseModel):
    employee_id: str
    employee_name: str
    composite_score: float
    rank: int
    total_orders: int
    attendance_rate: float
    error_rate: float
    performance_tier: str  # "excellent" | "good" | "average" | "needs_improvement"


class BestEmployeeResponse(BaseModel):
    employees: list[EmployeeRank]
    best_employee: EmployeeRank | None


class AnomalyDetectionRequest(BaseModel):
    employee_id: str = Field(..., max_length=200)
    employee_name: str = Field(..., max_length=200)
    current_salary: float = Field(..., ge=0, le=1_000_000)
    # FIX #16: JSON has no tuple type — Pydantic v2 may silently drop/truncate values.
    # Using two explicit fields is safer, self-documenting, and enables proper validation.
    expected_salary_min: float = Field(..., ge=0, description="Minimum expected salary")
    expected_salary_max: float = Field(..., ge=0, description="Maximum expected salary")
    monthly_orders: int = Field(..., ge=0, le=100_000)
    previous_month_orders: int = Field(..., ge=0, le=100_000)
    deductions: float = Field(0, ge=0, le=1_000_000)
    deduction_reasons: list[str] = Field(default_factory=list, max_length=50)

    def model_post_init(self, __context: object) -> None:
        # FIX #16: Validate that min <= max to catch inverted ranges early.
        if self.expected_salary_min > self.expected_salary_max:
            raise ValueError(
                f"expected_salary_min ({self.expected_salary_min}) must be "
                f"<= expected_salary_max ({self.expected_salary_max})"
            )



class Anomaly(BaseModel):
    type: str  # "low_salary" | "order_drop" | "high_deductions" | "attendance_issue"
    severity: str  # "critical" | "warning" | "info"
    message: str
    value: float
    threshold: float
    recommendation: str


class AnomalyDetectionResponse(BaseModel):
    anomalies: list[Anomaly]
    overall_risk_score: float  # 0-100
    risk_level: str  # "low" | "medium" | "high" | "critical"


# ─── Endpoints ────────────────────────────────────────────────────────────────


@app.get("/health")
def health():
    """Liveness check — no auth required."""
    return {"status": "ok", "version": "2.0.0"}


@app.post(
    "/predict-orders",
    response_model=PredictOrdersResponse,
    dependencies=[Depends(_security)],
    responses={413: {"description": "Payload or input history exceeds the allowed size limit."}},
)
def api_predict_orders(request: Request, req: PredictOrdersRequest):
    total_chars = sum(len(str(r.model_dump())) for r in req.history)
    if total_chars > 50_000:
        raise HTTPException(status_code=413, detail="Input history too large")

    rows = [d.model_dump() for d in req.history]
    return predict_orders(rows, req.forecast_days)


@app.post("/best-driver", response_model=BestDriverResponse, dependencies=[Depends(_security)])
def api_best_driver(req: BestDriverRequest):
    rows = [d.model_dump() for d in req.history]
    return find_best_driver(rows, req.top_n)


@app.post("/top-platform", response_model=TopPlatformResponse, dependencies=[Depends(_security)])
def api_top_platform(req: TopPlatformRequest):
    rows = [d.model_dump() for d in req.history]
    return rank_platforms(rows)


@app.post("/smart-alerts", response_model=SmartAlertsResponse, dependencies=[Depends(_security)])
def api_smart_alerts(req: SmartAlertsRequest):
    rows = [d.model_dump() for d in req.history]
    return generate_smart_alerts(rows, req.thresholds)


@app.post("/analyze", response_model=SalaryAnalysisResponse, dependencies=[Depends(_security)])
def api_analyze_salary(req: SalaryAnalysisRequest):
    return analyze_salary(req.base_salary, req.orders, req.bonus)


@app.post("/predict-salary", response_model=SalaryForecastResponse, dependencies=[Depends(_security)])
def api_predict_salary(req: SalaryForecastRequest):
    """Predict monthly salary based on current performance."""
    return predict_salary_forecast(
        current_orders=req.current_orders,
        days_passed=req.days_passed,
        avg_order_value=req.avg_order_value,
        base_salary=req.base_salary,
        working_days_per_month=req.working_days_per_month,
    )


@app.post("/best-employee", response_model=BestEmployeeResponse, dependencies=[Depends(_security)])
def api_best_employee(req: BestEmployeeRequest):
    """Rank employees by composite performance score."""
    return rank_employees([e.model_dump() for e in req.employees], req.top_n)


@app.post("/detect-anomalies", response_model=AnomalyDetectionResponse, dependencies=[Depends(_security)])
def api_detect_anomalies(req: AnomalyDetectionRequest):
    """Detect anomalies in salary, orders, and deductions."""
    return detect_anomalies(req.model_dump())



