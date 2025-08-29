# NYC Violations Backend – FastAPI (with Metrics)
# Endpoints: /healthz, /api/violations, /api/properties/{id}, /api/metrics

import os, time, typing as t
from functools import lru_cache
from datetime import datetime, timezone
import httpx
from fastapi import FastAPI, Query, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

SOC_BASE = os.getenv("SOC_BASE", "https://data.cityofnewyork.us")
SOC_APP_TOKEN = os.getenv("SOC_APP_TOKEN", "")

DATASETS = {
    "hpd_violations": os.getenv("DATASET_HPD_VIOLATIONS", "wvxf-dwi5"),
    "dob_violations": os.getenv("DATASET_DOB_VIOLATIONS", "3h2n-5cm9"),
    "dob_safety_violations": os.getenv("DATASET_DOB_SAFETY_VIOLATIONS", "855j-jady"),
}

REQUEST_TIMEOUT = float(os.getenv("REQUEST_TIMEOUT", "25"))
CACHE_TTL_SEC = int(os.getenv("CACHE_TTL_SEC", "120"))
PAGE_SIZE_DEFAULT = int(os.getenv("PAGE_SIZE_DEFAULT", "50"))
PAGE_SIZE_MAX = int(os.getenv("PAGE_SIZE_MAX", "200"))

class Violation(BaseModel):
    source: str
    violation_id: t.Optional[str] = None
    bbl: t.Optional[str] = None
    bin: t.Optional[str] = None
    house_number: t.Optional[str] = None
    house_street: t.Optional[str] = None
    borough: t.Optional[str] = None
    zipcode: t.Optional[str] = None
    violation_type: t.Optional[str] = None
    description: t.Optional[str] = None
    status: t.Optional[str] = None
    issue_date: t.Optional[str] = None
    resolved_date: t.Optional[str] = None
    severity: t.Optional[str] = None
    fine_amount: t.Optional[float] = None

class ViolationsResponse(BaseModel):
    count: int
    results: list["Violation"]
    next_offset: t.Optional[int] = None

class MetricsBucket(BaseModel):
    total: int
    new_today: int

class MetricsResponse(BaseModel):
    by_source: dict[str, MetricsBucket]
    overall: MetricsBucket

class _TTLCache:
    def __init__(self):
        self._store: dict[str, tuple[float, t.Any]] = {}
    def get(self, key: str):
        now = time.time()
        entry = self._store.get(key)
        if not entry:
            return None
        exp, value = entry
        if exp < now:
            self._store.pop(key, None)
            return None
        return value
    def set(self, key: str, value: t.Any, ttl: int):
        self._store[key] = (time.time() + ttl, value)

CACHE = _TTLCache()

@lru_cache(maxsize=1)
def _client() -> httpx.AsyncClient:
    headers = {"Accept": "application/json"}
    if SOC_APP_TOKEN:
        headers["X-App-Token"] = SOC_APP_TOKEN
    return httpx.AsyncClient(base_url=SOC_BASE, headers=headers, timeout=REQUEST_TIMEOUT)

def _soc_endpoint(dataset_id: str) -> str:
    return f"/resource/{dataset_id}.json"

async def _soc_query(dataset_id: str, params: dict) -> list[dict]:
    key = f"{dataset_id}|{tuple(sorted(params.items()))}"
    cached = CACHE.get(key)
    if cached is not None:
        return cached
    async with _client() as c:
        r = await c.get(_soc_endpoint(dataset_id), params=params)
        if r.status_code != 200:
            raise HTTPException(status_code=502, detail=f"Socrata error {r.status_code}: {r.text[:200]}")
        data = r.json()
        CACHE.set(key, data, CACHE_TTL_SEC)
        return data

FIELD_MAP = {
    "violation_id": ["violationid", "violation_number", "violation_id"],
    "bbl": ["bbl"],
    "bin": ["bin"],
    "house_number": ["house_number", "house#"],
    "house_street": ["street_name", "street", "housestreet"],
    "borough": ["borough", "boro"],
    "zipcode": ["zip", "zipcode"],
    "violation_type": ["violation_category", "violation_type", "description", "device_type"],
    "description": ["violation_description", "description", "disposition_comments", "respondent"],
    "status": ["status", "violation_status", "current_status"],
    "issue_date": ["issue_date", "inspection_date", "violation_date", "issuedate"],
    "resolved_date": ["resolved_date", "resolution_date", "disposition_date"],
    "severity": ["severity", "class"],
    "fine_amount": ["penalty", "amount", "civil_penalty", "fine_amount"],
}

def _pick(d: dict, keys: list[str]) -> t.Optional[str]:
    for k in keys:
        if k in d and d[k] not in (None, ""):
            return d[k]
    return None

def _today_parts_et():
    try:
        import zoneinfo
        now = datetime.now(zoneinfo.ZoneInfo("America/New_York"))
    except Exception:
        now = datetime.now(timezone.utc)
    return now.year, now.month, now.day

DATE_FIELDS = ["issue_date", "violation_date", "inspection_date", "issuedate"]

async def _count(dataset_id: str, where: t.Optional[str] = None) -> int:
    params = {"$select": "count(1) as c"}
    if where:
        params["$where"] = where
    rows = await _soc_query(dataset_id, params)
    try:
        return int(rows[0].get("c", 0)) if rows else 0
    except Exception:
        return 0

app = FastAPI(title="NYC Violations API", version="0.3.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"], allow_credentials=True, allow_methods=["*"], allow_headers=["*"],
)

@app.get("/healthz")
async def healthz():
    return {"ok": True}

@app.get("/api/violations", response_model=ViolationsResponse)
async def list_violations(
    source: str = Query("hpd_violations", description="hpd_violations | dob_violations | dob_safety_violations"),
    borough: t.Optional[str] = Query(None),
    violation_type: t.Optional[str] = Query(None),
    status: t.Optional[str] = Query(None),
    bbl: t.Optional[str] = Query(None),
    bin: t.Optional[str] = Query(None),
    address_q: t.Optional[str] = Query(None),
    limit: int = Query(PAGE_SIZE_DEFAULT, ge=1, le=PAGE_SIZE_MAX),
    offset: int = Query(0, ge=0),
):
    if source not in DATASETS:
        raise HTTPException(status_code=400, detail="Invalid source")

    where_clauses = []
    params: dict[str, t.Any] = {"$limit": str(limit), "$offset": str(offset), "$order": "issue_date DESC"}

    def like(field: str, val: str) -> str:
        return f"upper({field}) like upper('%{val.replace("'", "''")}%')"

    if borough:
        where_clauses.append(like("borough", borough))
    if violation_type:
        where_clauses.append(like("violation_type", violation_type))
    if status:
        where_clauses.append(like("status", status))
    if bbl:
        where_clauses.append(f"bbl = '{bbl}'")
    if bin:
        where_clauses.append(f"bin = '{bin}'")
    if address_q:
        where_clauses.append(f"({like('street_name', address_q)} OR {like('housestreet', address_q)} OR {like('house_number', address_q)})")

    if where_clauses:
        params["$where"] = " AND ".join(where_clauses)

    raw = await _soc_query(DATASETS[source], params)

    def normalize_row(source: str, row: dict) -> Violation:
        return Violation(
            source=source,
            violation_id=_pick(row, FIELD_MAP["violation_id"]),
            bbl=_pick(row, FIELD_MAP["bbl"]),
            bin=_pick(row, FIELD_MAP["bin"]),
            house_number=_pick(row, FIELD_MAP["house_number"]),
            house_street=_pick(row, FIELD_MAP["house_street"]),
            borough=_pick(row, FIELD_MAP["borough"]),
            zipcode=_pick(row, FIELD_MAP["zipcode"]),
            violation_type=_pick(row, FIELD_MAP["violation_type"]),
            description=_pick(row, FIELD_MAP["description"]),
            status=_pick(row, FIELD_MAP["status"]),
            issue_date=_pick(row, FIELD_MAP["issue_date"]),
            resolved_date=_pick(row, FIELD_MAP["resolved_date"]),
            severity=_pick(row, FIELD_MAP["severity"]),
            fine_amount=(float(_pick(row, FIELD_MAP["fine_amount"])) if _pick(row, FIELD_MAP["fine_amount"]) is not None else None),
        )
    results = [normalize_row(source, r) for r in raw]
    next_offset = offset + limit if len(raw) == limit else None
    return ViolationsResponse(count=len(results), results=results, next_offset=next_offset)

@app.get("/api/properties/{prop_id}")
async def property_summary(prop_id: str, id_type: str = Query("bbl", pattern="^(bbl|bin)$")):
    key_field = id_type
    out: dict[str, t.Any] = {"id": prop_id, "id_type": id_type, "violations": {}}
    for source, ds in DATASETS.items():
        params = {"$limit": "100", "$order": "issue_date DESC"}
        params["$where"] = f"{key_field} = '{prop_id}'"
        rows = await _soc_query(ds, params)
        def normalize_row(source: str, row: dict) -> Violation:
            return Violation(
                source=source,
                violation_id=_pick(row, FIELD_MAP["violation_id"]),
                bbl=_pick(row, FIELD_MAP["bbl"]),
                bin=_pick(row, FIELD_MAP["bin"]),
                house_number=_pick(row, FIELD_MAP["house_number"]),
                house_street=_pick(row, FIELD_MAP["house_street"]),
                borough=_pick(row, FIELD_MAP["borough"]),
                zipcode=_pick(row, FIELD_MAP["zipcode"]),
                violation_type=_pick(row, FIELD_MAP["violation_type"]),
                description=_pick(row, FIELD_MAP["description"]),
                status=_pick(row, FIELD_MAP["status"]),
                issue_date=_pick(row, FIELD_MAP["issue_date"]),
                resolved_date=_pick(row, FIELD_MAP["resolved_date"]),
                severity=_pick(row, FIELD_MAP["severity"]),
                fine_amount=(float(_pick(row, FIELD_MAP["fine_amount"])) if _pick(row, FIELD_MAP["fine_amount"]) is not None else None),
            )
        out["violations"][source] = [normalize_row(source, r).dict() for r in rows]
    return out

@app.get("/api/metrics", response_model=MetricsResponse)
async def metrics():
    y, m, d = _today_parts_et()
    parts = []
    for f in DATE_FIELDS:
        parts.append(f"(date_extract_y({f}) = {y} and date_extract_m({f}) = {m} and date_extract_d({f}) = {d})")
    today_where = " OR ".join(parts)

    by_source: dict[str, MetricsBucket] = {}
    total_all = 0
    new_today_all = 0

    for source, ds in DATASETS.items():
        total = await _count(ds)
        new_today = await _count(ds, where=today_where)
        by_source[source] = MetricsBucket(total=total, new_today=new_today)
        total_all += total
        new_today_all += new_today

    return MetricsResponse(by_source=by_source, overall=MetricsBucket(total=total_all, new_today=new_today_all))
