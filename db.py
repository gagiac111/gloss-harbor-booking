import json
import os
import secrets
import sqlite3
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = Path(os.environ.get("DATA_DIR", str(BASE_DIR / "data")))
UPLOADS_DIR = DATA_DIR / "uploads"
DB_PATH = Path(os.environ.get("DB_PATH", str(DATA_DIR / "bookings.db")))

DEFAULT_TIME_SLOTS = [
    {"id": "0800", "label": "8:00 AM - 11:00 AM", "start_hour": 8, "start_min": 0, "end_hour": 11, "end_min": 0},
    {"id": "1130", "label": "11:30 AM - 2:30 PM", "start_hour": 11, "start_min": 30, "end_hour": 14, "end_min": 30},
    {"id": "1500", "label": "3:00 PM - 6:00 PM", "start_hour": 15, "start_min": 0, "end_hour": 18, "end_min": 0},
]

VEHICLE_SIZES = {
    "sedan": {"label": "Coupe / Sedan", "surcharge": 0, "desc": "2-door or 4-door car"},
    "suv": {"label": "Midsize SUV / Crossover", "surcharge": 25, "desc": "Escape, Crosstrek, RAV4, CR-V, Explorer"},
    "truck": {"label": "Full-Size Truck / 3-Row SUV", "surcharge": 50, "desc": "Sierra 1500, F-150/Raptor, Tahoe, Suburban"},
}

PACKAGES = {
    "exterior": {
        "label": "Exterior Detail",
        "base_price": 129,
        "desc": "Thick snow-foam wash, wheel & tire deep clean, decontamination, and lasting harbor gloss wax.",
        "includes_addons": [],
    },
    "interior": {
        "label": "Interior Refresh",
        "base_price": 149,
        "desc": "Deep vacuum, steam sanitation, crevice detailing, mat restoration, and matte UV conditioning.",
        "includes_addons": [],
    },
    "full_harbor": {
        "label": "Full Harbor Detail",
        "base_price": 249,
        "desc": "Complete interior & exterior mobile transformation right in your driveway.",
        "includes_addons": [],
    },
    "harbor_signature": {
        "label": "The Harbor Signature",
        "base_price": 349,
        "desc": "Our flagship full detail with Clay Bar, Heavy Stain Removal & long-lasting mirror sealant included.",
        "includes_addons": ["clay_bar", "heavy_stain"],
    },
}

ADDONS = {
    "clay_bar": {"label": "Clay Bar Treatment", "price": 45, "desc": "Removes embedded grit for glass-smooth paint"},
    "pet_hair": {"label": "Pet Hair Removal", "price": 40, "desc": "Deep extraction of stubborn pet hair from carpets & seats"},
    "heavy_stain": {"label": "Heavy Stain / Winter Salt Removal", "price": 50, "desc": "Hot-water extraction for salt rings & deep stains"},
}

MILFORD_AREA_TOWNS = {
    "48381": "Milford",
    "48380": "Milford / Commerce",
    "48356": "Highland",
    "48357": "Highland",
    "48382": "Commerce Twp",
    "48393": "Wixom",
    "48114": "Brighton",
    "48116": "Brighton",
    "48383": "White Lake",
    "48386": "White Lake",
    "48178": "South Lyon",
    "48165": "New Hudson",
    "48374": "Novi",
    "48375": "Novi",
    "48377": "Novi",
    "48353": "Hartland",
    "48390": "Walled Lake",
}

DEFAULT_SETTINGS = {
    "business_name": os.environ.get("BUSINESS_NAME", "Gloss Harbor Detail Co."),
    "tagline": "Cleaner Rides · Better Views — Weekend Mobile Auto Detailing",
    "owner_name": os.environ.get("OWNER_NAME", "Hudson Shettler"),
    "owner_phone": os.environ.get("OWNER_PHONE", "(248) 520-8838"),
    "owner_email": os.environ.get("OWNER_EMAIL", "bookings@glossharborco.com"),
    "website_url": "https://www.glossharborco.com",
    "instagram_handle": "@glossharborco",
    "instagram_url": "https://www.instagram.com/glossharborco/",
    "base_zip": "48381",
    "base_city": "Milford, MI",
    "service_zips": ",".join(MILFORD_AREA_TOWNS.keys()),
    "deposit_amount": os.environ.get("DEPOSIT_AMOUNT", "25"),
    "deposit_enabled": os.environ.get("DEPOSIT_ENABLED", "true"),
    "time_slots": json.dumps(DEFAULT_TIME_SLOTS),
    "admin_pin": os.environ["ADMIN_PIN"],
    "weeks_ahead": "6",
    "google_review_url": os.environ.get("GOOGLE_REVIEW_URL", "https://www.instagram.com/glossharborco/"),
}

DEFAULT_PROMOS = [
    ("WELCOME15", "flat", 15, 100, "New Milford client welcome credit ($15 off)"),
    ("IG15", "flat", 15, 100, "Instagram @glossharborco follower exclusive ($15 off)"),
    ("NEIGHBOR20", "flat", 20, 140, "Neighborhood referral credit ($20 off)"),
]


def ensure_dirs() -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    UPLOADS_DIR.mkdir(parents=True, exist_ok=True)
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)


def get_conn() -> sqlite3.Connection:
    ensure_dirs()
    conn = sqlite3.connect(str(DB_PATH), timeout=15.0)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL;")
    conn.execute("PRAGMA foreign_keys=ON;")
    return conn


def init_db() -> None:
    conn = get_conn()
    try:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS settings (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS bookings (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                reference TEXT UNIQUE NOT NULL,
                job_date TEXT NOT NULL,
                day_name TEXT NOT NULL,
                slot_id TEXT NOT NULL,
                slot_label TEXT NOT NULL,
                customer_name TEXT NOT NULL,
                customer_phone TEXT NOT NULL,
                customer_email TEXT NOT NULL,
                sms_opt_in INTEGER NOT NULL DEFAULT 1,
                address_street TEXT NOT NULL,
                address_city TEXT NOT NULL,
                address_zip TEXT NOT NULL,
                in_primary_area INTEGER NOT NULL DEFAULT 1,
                vehicle_size TEXT NOT NULL,
                vehicle_info TEXT NOT NULL,
                package_id TEXT NOT NULL,
                package_label TEXT NOT NULL,
                addons TEXT NOT NULL DEFAULT '[]',
                estimated_total INTEGER NOT NULL DEFAULT 149,
                condition_notes TEXT NOT NULL DEFAULT '',
                access_notes TEXT NOT NULL DEFAULT '',
                photos TEXT NOT NULL DEFAULT '[]',
                deposit_amount INTEGER NOT NULL DEFAULT 25,
                deposit_status TEXT NOT NULL DEFAULT 'pending',
                stripe_session_id TEXT NOT NULL DEFAULT '',
                status TEXT NOT NULL DEFAULT 'confirmed',
                final_price INTEGER DEFAULT NULL,
                lead_source TEXT NOT NULL DEFAULT 'direct',
                reminder_sent_at TEXT DEFAULT NULL,
                owner_notes TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE INDEX IF NOT EXISTS idx_bookings_date_slot
                ON bookings (job_date, slot_id, status);

            CREATE TABLE IF NOT EXISTS blocked_slots (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                job_date TEXT NOT NULL,
                slot_id TEXT NOT NULL,
                reason TEXT NOT NULL DEFAULT 'Blocked by owner',
                created_at TEXT NOT NULL,
                UNIQUE(job_date, slot_id)
            );

            CREATE TABLE IF NOT EXISTS notifications_log (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                booking_id INTEGER,
                channel TEXT NOT NULL,
                recipient TEXT NOT NULL,
                recipient_role TEXT NOT NULL,
                event_type TEXT NOT NULL,
                subject TEXT NOT NULL DEFAULT '',
                body TEXT NOT NULL,
                provider TEXT NOT NULL,
                delivery_status TEXT NOT NULL,
                error_detail TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS promo_codes (
                code TEXT PRIMARY KEY,
                discount_type TEXT NOT NULL DEFAULT 'flat',
                value INTEGER NOT NULL DEFAULT 15,
                min_total INTEGER NOT NULL DEFAULT 100,
                active INTEGER NOT NULL DEFAULT 1,
                uses_count INTEGER NOT NULL DEFAULT 0,
                description TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS gift_cards (
                code TEXT PRIMARY KEY,
                initial_amount INTEGER NOT NULL,
                remaining_amount INTEGER NOT NULL,
                buyer_name TEXT NOT NULL,
                buyer_email TEXT NOT NULL,
                recipient_name TEXT NOT NULL,
                recipient_email TEXT NOT NULL DEFAULT '',
                message TEXT NOT NULL DEFAULT '',
                status TEXT NOT NULL DEFAULT 'active',
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS waitlist (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                customer_name TEXT NOT NULL,
                customer_phone TEXT NOT NULL,
                customer_email TEXT NOT NULL DEFAULT '',
                preferred_weekend TEXT NOT NULL DEFAULT 'Next Available Weekend',
                vehicle_info TEXT NOT NULL DEFAULT '',
                package_id TEXT NOT NULL DEFAULT 'full_harbor',
                notes TEXT NOT NULL DEFAULT '',
                status TEXT NOT NULL DEFAULT 'waiting',
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS club_inquiries (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                plan_type TEXT NOT NULL DEFAULT 'monthly_club',
                customer_name TEXT NOT NULL,
                customer_phone TEXT NOT NULL,
                customer_email TEXT NOT NULL DEFAULT '',
                business_name TEXT NOT NULL DEFAULT '',
                vehicle_count INTEGER NOT NULL DEFAULT 1,
                city TEXT NOT NULL DEFAULT 'Milford',
                notes TEXT NOT NULL DEFAULT '',
                status TEXT NOT NULL DEFAULT 'new',
                created_at TEXT NOT NULL
            );
            """
        )

        # Safe additive migrations for existing bookings tables
        existing_cols = {r["name"] for r in conn.execute("PRAGMA table_info(bookings)").fetchall()}
        migrations = [
            ("promo_code", "TEXT NOT NULL DEFAULT ''"),
            ("discount_amount", "INTEGER NOT NULL DEFAULT 0"),
            ("payment_method", "TEXT NOT NULL DEFAULT ''"),
            ("tip_amount", "INTEGER NOT NULL DEFAULT 0"),
            ("review_sent_at", "TEXT DEFAULT NULL"),
            ("second_vehicle_info", "TEXT NOT NULL DEFAULT ''"),
            ("second_vehicle_size", "TEXT NOT NULL DEFAULT ''"),
            ("second_package_id", "TEXT NOT NULL DEFAULT ''"),
            ("second_package_label", "TEXT NOT NULL DEFAULT ''"),
            ("bundle_discount", "INTEGER NOT NULL DEFAULT 0"),
            ("gift_card_code", "TEXT NOT NULL DEFAULT ''"),
            ("gift_card_applied", "INTEGER NOT NULL DEFAULT 0"),
        ]
        for col_name, col_def in migrations:
            if col_name not in existing_cols:
                conn.execute(f"ALTER TABLE bookings ADD COLUMN {col_name} {col_def}")

        now_iso = datetime.now().isoformat(timespec="seconds")
        for code, dtype, val, min_tot, desc in DEFAULT_PROMOS:
            conn.execute(
                """
                INSERT OR IGNORE INTO promo_codes (code, discount_type, value, min_total, active, uses_count, description, created_at)
                VALUES (?, ?, ?, ?, 1, 0, ?, ?)
                """,
                (code, dtype, val, min_tot, desc, now_iso),
            )

        for key, value in DEFAULT_SETTINGS.items():
            conn.execute(
                "INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)",
                (key, str(value)),
            )

        for secret_key in ("session_secret", "calendar_token"):
            row = conn.execute("SELECT value FROM settings WHERE key = ?", (secret_key,)).fetchone()
            if not row:
                conn.execute(
                    "INSERT INTO settings (key, value) VALUES (?, ?)",
                    (secret_key, secrets.token_hex(24)),
                )

        conn.commit()
    finally:
        conn.close()


def get_all_settings() -> Dict[str, Any]:
    conn = get_conn()
    try:
        rows = conn.execute("SELECT key, value FROM settings").fetchall()
        data = {r["key"]: r["value"] for r in rows}
    finally:
        conn.close()

    data["time_slots_parsed"] = json.loads(data.get("time_slots", json.dumps(DEFAULT_TIME_SLOTS)))
    data["deposit_amount_int"] = max(0, int(data.get("deposit_amount", "25") or "0"))
    data["deposit_enabled_bool"] = str(data.get("deposit_enabled", "true")).lower() == "true"
    data["service_zips_list"] = [
        z.strip() for z in data.get("service_zips", "").split(",") if z.strip()
    ]
    data["weeks_ahead_int"] = max(2, min(12, int(data.get("weeks_ahead", "6") or "6")))
    return data


def get_public_config() -> Dict[str, Any]:
    s = get_all_settings()
    stripe_live = bool(os.environ.get("STRIPE_SECRET_KEY", "").strip())
    return {
        "business_name": s["business_name"],
        "tagline": s["tagline"],
        "owner_phone": s["owner_phone"],
        "website_url": s["website_url"],
        "instagram_handle": s["instagram_handle"],
        "instagram_url": s["instagram_url"],
        "base_zip": s["base_zip"],
        "base_city": s["base_city"],
        "service_zips": s["service_zips_list"],
        "town_map": MILFORD_AREA_TOWNS,
        "deposit_amount": s["deposit_amount_int"],
        "deposit_enabled": s["deposit_enabled_bool"],
        "stripe_live": stripe_live,
        "time_slots": s["time_slots_parsed"],
        "vehicle_sizes": VEHICLE_SIZES,
        "packages": PACKAGES,
        "addons": ADDONS,
    }


def update_settings(updates: Dict[str, Any]) -> Dict[str, Any]:
    allowed = {
        "business_name",
        "tagline",
        "owner_name",
        "owner_phone",
        "owner_email",
        "service_zips",
        "deposit_amount",
        "deposit_enabled",
        "admin_pin",
        "weeks_ahead",
        "google_review_url",
    }
    conn = get_conn()
    try:
        for k, v in updates.items():
            if k in allowed:
                val = str(v).strip()
                if k == "deposit_amount":
                    val = str(max(0, min(500, int(val or "0"))))
                elif k == "deposit_enabled":
                    val = "true" if str(v).lower() in ("true", "1", "yes", "on") else "false"
                elif k == "weeks_ahead":
                    val = str(max(2, min(12, int(val or "6"))))
                elif k == "admin_pin" and len(val) < 4:
                    continue
                conn.execute(
                    "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                    (k, val),
                )
        conn.commit()
    finally:
        conn.close()
    return get_all_settings()


def calculate_estimate(package_id: str, vehicle_size: str, addon_ids: List[str]) -> Tuple[int, List[str]]:
    pkg = PACKAGES.get(package_id, PACKAGES["full_harbor"])
    veh = VEHICLE_SIZES.get(vehicle_size, VEHICLE_SIZES["suv"])
    included = set(pkg.get("includes_addons", []))

    total = pkg["base_price"] + veh["surcharge"]
    clean_addons: List[str] = []
    for aid in addon_ids:
        if aid in ADDONS and aid not in clean_addons:
            clean_addons.append(aid)
            if aid not in included:
                total += ADDONS[aid]["price"]
    return total, clean_addons


def list_promo_codes() -> List[Dict[str, Any]]:
    conn = get_conn()
    try:
        rows = conn.execute("SELECT * FROM promo_codes ORDER BY active DESC, created_at DESC").fetchall()
        res = []
        for r in rows:
            d = dict(r)
            d["active"] = bool(d["active"])
            res.append(d)
        return res
    finally:
        conn.close()


def validate_promo_code(code: str, subtotal: int) -> Tuple[Optional[Dict[str, Any]], int, Optional[str]]:
    clean = str(code or "").strip().upper()
    if not clean:
        return None, 0, "Enter a promo, referral, or gift card code."
    conn = get_conn()
    try:
        gc = conn.execute("SELECT * FROM gift_cards WHERE code = ?", (clean,)).fetchone()
        if gc:
            if gc["status"] != "active" or int(gc["remaining_amount"]) <= 0:
                return None, 0, f"Gift card '{clean}' has already been fully redeemed."
            applied = min(subtotal, int(gc["remaining_amount"]))
            return (
                {
                    "code": gc["code"],
                    "kind": "gift_card",
                    "remaining_amount": int(gc["remaining_amount"]),
                    "description": f"Gloss Harbor Gift Card (${gc['remaining_amount']} balance)",
                },
                applied,
                None,
            )
        row = conn.execute("SELECT * FROM promo_codes WHERE code = ?", (clean,)).fetchone()
    finally:
        conn.close()
    if not row or not row["active"]:
        return None, 0, f"Code '{clean}' is not active or does not exist."
    if subtotal < int(row["min_total"]):
        return None, 0, f"Code '{clean}' requires a minimum detail total of ${row['min_total']}."
    if row["discount_type"] == "percent":
        discount = max(1, min(subtotal, round(subtotal * int(row["value"]) / 100)))
    else:
        discount = max(0, min(subtotal, int(row["value"])))
    d = dict(row)
    d["active"] = bool(d["active"])
    d["kind"] = "promo"
    return d, discount, None


def create_gift_card(payload: Dict[str, Any]) -> Tuple[Optional[Dict[str, Any]], Optional[str]]:
    try:
        amount = int(payload.get("amount", 0) or 0)
    except (ValueError, TypeError):
        amount = 0
    if amount < 50 or amount > 1000:
        return None, "Gift certificate amount must be between $50 and $1,000."
    buyer_name = str(payload.get("buyer_name", "")).strip()[:80]
    buyer_email = str(payload.get("buyer_email", "")).strip()[:120]
    recipient_name = str(payload.get("recipient_name", "")).strip()[:80]
    recipient_email = str(payload.get("recipient_email", "")).strip()[:120]
    message = str(payload.get("message", "")).strip()[:300]
    if not buyer_name or not buyer_email or not recipient_name:
        return None, "Please enter your name, email, and the recipient's name."

    code = f"GH-GIFT-{secrets.token_hex(2).upper()}{secrets.token_hex(1).upper()}"
    now_iso = datetime.now().isoformat(timespec="seconds")
    conn = get_conn()
    try:
        conn.execute(
            """
            INSERT INTO gift_cards (
                code, initial_amount, remaining_amount, buyer_name, buyer_email,
                recipient_name, recipient_email, message, status, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)
            """,
            (code, amount, amount, buyer_name, buyer_email, recipient_name, recipient_email, message, now_iso, now_iso),
        )
        conn.commit()
        row = conn.execute("SELECT * FROM gift_cards WHERE code = ?", (code,)).fetchone()
        return dict(row), None
    finally:
        conn.close()


def list_gift_cards() -> List[Dict[str, Any]]:
    conn = get_conn()
    try:
        rows = conn.execute("SELECT * FROM gift_cards ORDER BY created_at DESC LIMIT 100").fetchall()
        return [dict(r) for r in rows]
    finally:
        conn.close()


def add_waitlist_entry(payload: Dict[str, Any]) -> Tuple[Optional[Dict[str, Any]], Optional[str]]:
    name = str(payload.get("customer_name", "")).strip()[:80]
    phone = str(payload.get("customer_phone", "")).strip()[:30]
    email = str(payload.get("customer_email", "")).strip()[:120]
    pref = str(payload.get("preferred_weekend", "")).strip()[:80] or "Next Available Weekend"
    vehicle = str(payload.get("vehicle_info", "")).strip()[:120]
    pkg_id = str(payload.get("package_id", "full_harbor")).strip()
    if pkg_id not in PACKAGES:
        pkg_id = "full_harbor"
    notes = str(payload.get("notes", "")).strip()[:300]
    if not name or not phone:
        return None, "Please enter your name and mobile phone number to join the waitlist."
    now_iso = datetime.now().isoformat(timespec="seconds")
    conn = get_conn()
    try:
        cur = conn.execute(
            """
            INSERT INTO waitlist (customer_name, customer_phone, customer_email, preferred_weekend, vehicle_info, package_id, notes, status, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, 'waiting', ?)
            """,
            (name, phone, email, pref, vehicle, pkg_id, notes, now_iso),
        )
        conn.commit()
        row = conn.execute("SELECT * FROM waitlist WHERE id = ?", (cur.lastrowid,)).fetchone()
        return dict(row), None
    finally:
        conn.close()


def list_waitlist() -> List[Dict[str, Any]]:
    conn = get_conn()
    try:
        rows = conn.execute("SELECT * FROM waitlist ORDER BY CASE status WHEN 'waiting' THEN 0 ELSE 1 END, id DESC LIMIT 60").fetchall()
        res = []
        for r in rows:
            d = dict(r)
            d["package_label"] = PACKAGES.get(d["package_id"], {}).get("label", d["package_id"])
            res.append(d)
        return res
    finally:
        conn.close()


def update_waitlist_status(entry_id: int, status: str) -> bool:
    if status not in ("waiting", "contacted", "booked", "archived"):
        return False
    conn = get_conn()
    try:
        cur = conn.execute("UPDATE waitlist SET status = ? WHERE id = ?", (status, entry_id))
        conn.commit()
        return cur.rowcount > 0
    finally:
        conn.close()


CLUB_PLAN_LABELS = {
    "monthly_club": "Monthly Harbor Club ($99/mo Maintenance)",
    "quarterly_club": "Quarterly Seasonal Club ($199/qtr)",
    "commercial_fleet": "Commercial / Work Truck Fleet (3+ Vehicles)",
}


def add_club_inquiry(payload: Dict[str, Any]) -> Tuple[Optional[Dict[str, Any]], Optional[str]]:
    plan_type = str(payload.get("plan_type", "monthly_club")).strip()
    if plan_type not in CLUB_PLAN_LABELS:
        plan_type = "monthly_club"
    name = str(payload.get("customer_name", "")).strip()[:80]
    phone = str(payload.get("customer_phone", "")).strip()[:30]
    email = str(payload.get("customer_email", "")).strip()[:120]
    biz = str(payload.get("business_name", "")).strip()[:100]
    city = str(payload.get("city", "Milford")).strip()[:60] or "Milford"
    notes = str(payload.get("notes", "")).strip()[:400]
    try:
        vcount = max(1, min(100, int(payload.get("vehicle_count", 1) or 1)))
    except (ValueError, TypeError):
        vcount = 1
    if not name or not phone:
        return None, "Please enter your name and mobile phone number."
    now_iso = datetime.now().isoformat(timespec="seconds")
    conn = get_conn()
    try:
        cur = conn.execute(
            """
            INSERT INTO club_inquiries (plan_type, customer_name, customer_phone, customer_email, business_name, vehicle_count, city, notes, status, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'new', ?)
            """,
            (plan_type, name, phone, email, biz, vcount, city, notes, now_iso),
        )
        conn.commit()
        row = conn.execute("SELECT * FROM club_inquiries WHERE id = ?", (cur.lastrowid,)).fetchone()
        d = dict(row)
        d["plan_label"] = CLUB_PLAN_LABELS.get(d["plan_type"], d["plan_type"])
        return d, None
    finally:
        conn.close()


def list_club_inquiries() -> List[Dict[str, Any]]:
    conn = get_conn()
    try:
        rows = conn.execute("SELECT * FROM club_inquiries ORDER BY CASE status WHEN 'new' THEN 0 WHEN 'contacted' THEN 1 ELSE 2 END, id DESC LIMIT 60").fetchall()
        res = []
        for r in rows:
            d = dict(r)
            d["plan_label"] = CLUB_PLAN_LABELS.get(d["plan_type"], d["plan_type"])
            res.append(d)
        return res
    finally:
        conn.close()


def update_club_inquiry_status(inquiry_id: int, status: str) -> bool:
    if status not in ("new", "contacted", "active_member", "archived"):
        return False
    conn = get_conn()
    try:
        cur = conn.execute("UPDATE club_inquiries SET status = ? WHERE id = ?", (status, inquiry_id))
        conn.commit()
        return cur.rowcount > 0
    finally:
        conn.close()


def upsert_promo_code(code: str, discount_type: str, value: int, min_total: int, description: str) -> Tuple[Optional[Dict[str, Any]], Optional[str]]:
    clean = "".join(ch for ch in str(code or "").upper() if ch.isalnum() or ch in ("-", "_"))[:24]
    if len(clean) < 3:
        return None, "Promo code must be at least 3 alphanumeric characters."
    dtype = "percent" if discount_type == "percent" else "flat"
    val = max(1, min(50 if dtype == "percent" else 150, int(value or 0)))
    mt = max(0, min(1000, int(min_total or 0)))
    desc = str(description or "").strip()[:140] or (f"{val}% off detail" if dtype == "percent" else f"${val} off detail")
    now_iso = datetime.now().isoformat(timespec="seconds")
    conn = get_conn()
    try:
        conn.execute(
            """
            INSERT INTO promo_codes (code, discount_type, value, min_total, active, uses_count, description, created_at)
            VALUES (?, ?, ?, ?, 1, 0, ?, ?)
            ON CONFLICT(code) DO UPDATE SET
                discount_type = excluded.discount_type,
                value = excluded.value,
                min_total = excluded.min_total,
                description = excluded.description,
                active = 1
            """,
            (clean, dtype, val, mt, desc, now_iso),
        )
        conn.commit()
        row = conn.execute("SELECT * FROM promo_codes WHERE code = ?", (clean,)).fetchone()
        d = dict(row)
        d["active"] = bool(d["active"])
        return d, None
    finally:
        conn.close()


def toggle_promo_code(code: str, active: bool) -> bool:
    clean = str(code or "").strip().upper()
    if not clean:
        return False
    conn = get_conn()
    try:
        cur = conn.execute("UPDATE promo_codes SET active = ? WHERE code = ?", (1 if active else 0, clean))
        conn.commit()
        return cur.rowcount > 0
    finally:
        conn.close()


def is_weekend_date(date_str: str) -> Tuple[bool, str]:
    try:
        dt = date.fromisoformat(date_str)
    except ValueError:
        return False, ""
    wd = dt.weekday()
    if wd == 5:
        return True, "Saturday"
    if wd == 6:
        return True, "Sunday"
    return False, dt.strftime("%A")


def upcoming_weekend_dates(weeks_ahead: int = 6) -> List[date]:
    today = date.today()
    days: List[date] = []
    for offset in range(0, weeks_ahead * 7 + 7):
        d = today + timedelta(days=offset)
        if d.weekday() in (5, 6):
            days.append(d)
        if len(days) >= weeks_ahead * 2:
            break
    return days


def get_weekend_availability(include_past_days: int = 0) -> List[Dict[str, Any]]:
    settings = get_all_settings()
    slots = settings["time_slots_parsed"]
    dates = upcoming_weekend_dates(settings["weeks_ahead_int"])

    if include_past_days > 0:
        today = date.today()
        past = []
        for offset in range(include_past_days, 0, -1):
            d = today - timedelta(days=offset)
            if d.weekday() in (5, 6):
                past.append(d)
        dates = past + dates

    date_strs = [d.isoformat() for d in dates]
    if not date_strs:
        return []

    placeholders = ",".join("?" for _ in date_strs)
    conn = get_conn()
    try:
        booked_rows = conn.execute(
            f"""
            SELECT job_date, slot_id, id, reference, customer_name, vehicle_info, package_label, status
            FROM bookings
            WHERE job_date IN ({placeholders}) AND status != 'cancelled'
            """,
            date_strs,
        ).fetchall()

        blocked_rows = conn.execute(
            f"SELECT job_date, slot_id, reason FROM blocked_slots WHERE job_date IN ({placeholders})",
            date_strs,
        ).fetchall()
    finally:
        conn.close()

    booked_map: Dict[Tuple[str, str], Dict[str, Any]] = {}
    for r in booked_rows:
        booked_map[(r["job_date"], r["slot_id"])] = dict(r)

    blocked_map: Dict[Tuple[str, str], str] = {}
    for r in blocked_rows:
        blocked_map[(r["job_date"], r["slot_id"])] = r["reason"]

    now = datetime.now()
    today_iso = date.today().isoformat()
    result = []

    for d in dates:
        iso = d.isoformat()
        day_blocked = (iso, "ALL") in blocked_map
        slot_items = []
        open_count = 0

        for s in slots:
            sid = s["id"]
            is_booked = (iso, sid) in booked_map
            is_blocked = day_blocked or ((iso, sid) in blocked_map)

            is_past_slot = False
            if iso == today_iso:
                if now.hour > s["start_hour"] or (now.hour == s["start_hour"] and now.minute >= s["start_min"]):
                    is_past_slot = True
            elif iso < today_iso:
                is_past_slot = True

            available = (not is_booked) and (not is_blocked) and (not is_past_slot)
            if available:
                open_count += 1

            status_label = "available"
            if is_booked:
                status_label = "booked"
            elif is_blocked:
                status_label = "blocked"
            elif is_past_slot:
                status_label = "past"

            slot_items.append(
                {
                    "id": sid,
                    "label": s["label"],
                    "available": available,
                    "state": status_label,
                    "booking_ref": booked_map[(iso, sid)]["reference"] if is_booked else None,
                    "customer_name": booked_map[(iso, sid)]["customer_name"] if is_booked else None,
                    "vehicle_info": booked_map[(iso, sid)]["vehicle_info"] if is_booked else None,
                    "block_reason": blocked_map.get((iso, sid)) or (blocked_map.get((iso, "ALL")) if day_blocked else None),
                }
            )

        result.append(
            {
                "date": iso,
                "day_name": "Saturday" if d.weekday() == 5 else "Sunday",
                "display_date": d.strftime("%b %d, %Y"),
                "short_date": d.strftime("%b %d"),
                "open_count": open_count,
                "total_slots": len(slots),
                "day_blocked": day_blocked,
                "slots": slot_items,
            }
        )

    return result


def row_to_booking(row: sqlite3.Row) -> Dict[str, Any]:
    d = dict(row)
    addon_ids = json.loads(d.get("addons") or "[]")
    d["addons"] = addon_ids
    d["addon_labels"] = [ADDONS[a]["label"] for a in addon_ids if a in ADDONS]
    d["photos"] = json.loads(d.get("photos") or "[]")
    d["sms_opt_in"] = bool(d.get("sms_opt_in", 1))
    d["in_primary_area"] = bool(d.get("in_primary_area", 1))
    d["vehicle_size_label"] = VEHICLE_SIZES.get(d["vehicle_size"], {}).get("label", d["vehicle_size"])
    return d


def create_booking(payload: Dict[str, Any]) -> Tuple[Optional[Dict[str, Any]], Optional[str]]:
    settings = get_all_settings()
    job_date = str(payload.get("job_date", "")).strip()
    slot_id = str(payload.get("slot_id", "")).strip()

    ok_weekend, day_name = is_weekend_date(job_date)
    if not ok_weekend:
        return None, "Gloss Harbor mobile detailing is available Saturdays and Sundays only."

    if job_date < date.today().isoformat():
        return None, "Cannot book a past date."

    slot_lookup = {s["id"]: s for s in settings["time_slots_parsed"]}
    if slot_id not in slot_lookup:
        return None, "Invalid weekend arrival window selected."
    slot_info = slot_lookup[slot_id]

    customer_name = str(payload.get("customer_name", "")).strip()
    customer_phone = str(payload.get("customer_phone", "")).strip()
    customer_email = str(payload.get("customer_email", "")).strip()
    address_street = str(payload.get("address_street", "")).strip()
    address_city = str(payload.get("address_city", "")).strip() or "Milford"
    address_zip = str(payload.get("address_zip", "")).strip()

    vehicle_size = str(payload.get("vehicle_size", "suv")).strip()
    if vehicle_size not in VEHICLE_SIZES:
        vehicle_size = "suv"
    vehicle_info = str(payload.get("vehicle_info", "")).strip()

    package_id = str(payload.get("package_id", "full_harbor")).strip()
    if package_id not in PACKAGES:
        package_id = "full_harbor"
    package_label = PACKAGES[package_id]["label"]

    raw_addons = payload.get("addons", [])
    if not isinstance(raw_addons, list):
        raw_addons = []
    subtotal_total, clean_addons = calculate_estimate(package_id, vehicle_size, [str(x) for x in raw_addons])

    # Optional 2nd vehicle in the same driveway -> automatic $25 household bundle discount
    second_vehicle_info = str(payload.get("second_vehicle_info", "")).strip()[:120]
    second_vehicle_size = ""
    second_package_id = ""
    second_package_label = ""
    bundle_discount = 0
    if second_vehicle_info:
        second_vehicle_size = str(payload.get("second_vehicle_size", "suv")).strip()
        if second_vehicle_size not in VEHICLE_SIZES:
            second_vehicle_size = "suv"
        second_package_id = str(payload.get("second_package_id", "full_harbor")).strip()
        if second_package_id not in PACKAGES:
            second_package_id = "full_harbor"
        second_package_label = PACKAGES[second_package_id]["label"]
        second_price, _ = calculate_estimate(second_package_id, second_vehicle_size, [])
        bundle_discount = 25
        subtotal_total = max(0, subtotal_total + second_price - bundle_discount)

    raw_promo = str(payload.get("promo_code", "")).strip().upper()
    applied_promo = ""
    discount_amount = 0
    applied_gc_code = ""
    applied_gc_amount = 0
    if raw_promo:
        code_obj, disc, promo_err = validate_promo_code(raw_promo, subtotal_total)
        if promo_err or not code_obj:
            return None, promo_err or "Invalid promo or gift card code."
        if code_obj.get("kind") == "gift_card":
            applied_gc_code = code_obj["code"]
            applied_gc_amount = disc
        else:
            applied_promo = code_obj["code"]
            discount_amount = disc
    estimated_total = max(0, subtotal_total - discount_amount - applied_gc_amount)

    condition_notes = str(payload.get("condition_notes", "")).strip()
    access_notes = str(payload.get("access_notes", "")).strip()
    lead_source = str(payload.get("lead_source", "direct")).strip()[:60] or "direct"
    sms_opt_in = 1 if payload.get("sms_opt_in", True) else 0

    if not customer_name or not customer_phone or not customer_email or not address_street or not address_zip or not vehicle_info:
        return None, "Please fill in your vehicle info, name, phone, email, street address, and ZIP code."

    photos = payload.get("photos", [])
    if not isinstance(photos, list):
        photos = []
    safe_photos = []
    for p in photos[:5]:
        name = Path(str(p)).name
        if name and (UPLOADS_DIR / name).is_file():
            safe_photos.append(name)

    in_primary_area = 1 if address_zip[:5] in settings["service_zips_list"] else 0

    deposit_enabled = settings["deposit_enabled_bool"]
    deposit_amount = settings["deposit_amount_int"] if deposit_enabled else 0
    deposit_status = "waived" if deposit_amount == 0 else str(payload.get("initial_deposit_status", "pending"))

    now_iso = datetime.now().isoformat(timespec="seconds")
    ref = f"GHD-{job_date.replace('-', '')[2:]}-{secrets.token_hex(2).upper()}"

    conn = get_conn()
    try:
        conn.execute("BEGIN IMMEDIATE")

        blk = conn.execute(
            "SELECT 1 FROM blocked_slots WHERE job_date = ? AND (slot_id = ? OR slot_id = 'ALL')",
            (job_date, slot_id),
        ).fetchone()
        if blk:
            conn.rollback()
            return None, "Sorry, that weekend time window is no longer available."

        existing = conn.execute(
            "SELECT 1 FROM bookings WHERE job_date = ? AND slot_id = ? AND status != 'cancelled'",
            (job_date, slot_id),
        ).fetchone()
        if existing:
            conn.rollback()
            return None, "Someone just booked that weekend slot! Please choose another open window."

        cur = conn.execute(
            """
            INSERT INTO bookings (
                reference, job_date, day_name, slot_id, slot_label,
                customer_name, customer_phone, customer_email, sms_opt_in,
                address_street, address_city, address_zip, in_primary_area,
                vehicle_size, vehicle_info, package_id, package_label,
                second_vehicle_info, second_vehicle_size, second_package_id, second_package_label, bundle_discount,
                addons, promo_code, discount_amount, gift_card_code, gift_card_applied, estimated_total,
                condition_notes, access_notes,
                photos, deposit_amount, deposit_status, stripe_session_id,
                status, lead_source, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'confirmed', ?, ?, ?)
            """,
            (
                ref,
                job_date,
                day_name,
                slot_id,
                slot_info["label"],
                customer_name,
                customer_phone,
                customer_email,
                sms_opt_in,
                address_street,
                address_city,
                address_zip[:10],
                in_primary_area,
                vehicle_size,
                vehicle_info[:120],
                package_id,
                package_label,
                second_vehicle_info,
                second_vehicle_size,
                second_package_id,
                second_package_label,
                bundle_discount,
                json.dumps(clean_addons),
                applied_promo,
                discount_amount,
                applied_gc_code,
                applied_gc_amount,
                estimated_total,
                condition_notes[:800],
                access_notes[:400],
                json.dumps(safe_photos),
                deposit_amount,
                deposit_status,
                str(payload.get("stripe_session_id", "")),
                lead_source,
                now_iso,
                now_iso,
            ),
        )
        booking_id = cur.lastrowid
        if applied_promo:
            conn.execute("UPDATE promo_codes SET uses_count = uses_count + 1 WHERE code = ?", (applied_promo,))
        if applied_gc_code and applied_gc_amount > 0:
            gc_row = conn.execute("SELECT remaining_amount FROM gift_cards WHERE code = ?", (applied_gc_code,)).fetchone()
            if gc_row:
                new_rem = max(0, int(gc_row["remaining_amount"]) - applied_gc_amount)
                new_st = "redeemed" if new_rem == 0 else "active"
                conn.execute(
                    "UPDATE gift_cards SET remaining_amount = ?, status = ?, updated_at = ? WHERE code = ?",
                    (new_rem, new_st, now_iso, applied_gc_code),
                )
        conn.commit()
        row = conn.execute("SELECT * FROM bookings WHERE id = ?", (booking_id,)).fetchone()
        return row_to_booking(row), None
    except Exception as exc:
        conn.rollback()
        return None, f"Could not save booking: {exc}"
    finally:
        conn.close()


def get_booking_by_id(booking_id: int) -> Optional[Dict[str, Any]]:
    conn = get_conn()
    try:
        row = conn.execute("SELECT * FROM bookings WHERE id = ?", (booking_id,)).fetchone()
        return row_to_booking(row) if row else None
    finally:
        conn.close()


def get_booking_by_reference(reference: str) -> Optional[Dict[str, Any]]:
    conn = get_conn()
    try:
        row = conn.execute("SELECT * FROM bookings WHERE reference = ?", (reference.strip().upper(),)).fetchone()
        return row_to_booking(row) if row else None
    finally:
        conn.close()


def list_bookings(status_filter: Optional[str] = None, upcoming_only: bool = False) -> List[Dict[str, Any]]:
    conn = get_conn()
    try:
        clauses = []
        params: List[Any] = []
        if status_filter and status_filter != "all":
            clauses.append("status = ?")
            params.append(status_filter)
        if upcoming_only:
            clauses.append("job_date >= ?")
            params.append(date.today().isoformat())

        where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
        rows = conn.execute(
            f"SELECT * FROM bookings {where_sql} ORDER BY job_date ASC, slot_id ASC, created_at DESC",
            params,
        ).fetchall()
        return [row_to_booking(r) for r in rows]
    finally:
        conn.close()


def update_booking(booking_id: int, updates: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    allowed = {
        "status",
        "deposit_status",
        "stripe_session_id",
        "final_price",
        "payment_method",
        "tip_amount",
        "owner_notes",
        "reminder_sent_at",
        "review_sent_at",
    }
    fields = []
    params: List[Any] = []
    for k, v in updates.items():
        if k in allowed:
            fields.append(f"{k} = ?")
            params.append(v)
    if not fields:
        return get_booking_by_id(booking_id)

    fields.append("updated_at = ?")
    params.append(datetime.now().isoformat(timespec="seconds"))
    params.append(booking_id)

    conn = get_conn()
    try:
        conn.execute(f"UPDATE bookings SET {', '.join(fields)} WHERE id = ?", params)
        conn.commit()
        row = conn.execute("SELECT * FROM bookings WHERE id = ?", (booking_id,)).fetchone()
        return row_to_booking(row) if row else None
    finally:
        conn.close()


def toggle_block_slot(job_date: str, slot_id: str, block: bool, reason: str = "Blocked by owner") -> bool:
    ok_weekend, _ = is_weekend_date(job_date)
    if not ok_weekend:
        return False
    conn = get_conn()
    try:
        if block:
            conn.execute(
                """
                INSERT INTO blocked_slots (job_date, slot_id, reason, created_at)
                VALUES (?, ?, ?, ?)
                ON CONFLICT(job_date, slot_id) DO UPDATE SET reason = excluded.reason
                """,
                (job_date, slot_id, reason or "Blocked by owner", datetime.now().isoformat(timespec="seconds")),
            )
        else:
            conn.execute(
                "DELETE FROM blocked_slots WHERE job_date = ? AND slot_id = ?",
                (job_date, slot_id),
            )
        conn.commit()
        return True
    finally:
        conn.close()


def log_notification(
    booking_id: Optional[int],
    channel: str,
    recipient: str,
    recipient_role: str,
    event_type: str,
    subject: str,
    body: str,
    provider: str,
    delivery_status: str,
    error_detail: str = "",
) -> None:
    conn = get_conn()
    try:
        conn.execute(
            """
            INSERT INTO notifications_log (
                booking_id, channel, recipient, recipient_role, event_type,
                subject, body, provider, delivery_status, error_detail, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                booking_id,
                channel,
                recipient,
                recipient_role,
                event_type,
                subject,
                body,
                provider,
                delivery_status,
                error_detail,
                datetime.now().isoformat(timespec="seconds"),
            ),
        )
        conn.commit()
    finally:
        conn.close()


def list_notifications(limit: int = 60) -> List[Dict[str, Any]]:
    conn = get_conn()
    try:
        rows = conn.execute("SELECT * FROM notifications_log ORDER BY id DESC LIMIT ?", (limit,)).fetchall()
        return [dict(r) for r in rows]
    finally:
        conn.close()


def lookup_booking_for_customer(reference: str, contact: str) -> Tuple[Optional[Dict[str, Any]], Optional[str]]:
    ref = str(reference or "").strip().upper()
    raw_contact = str(contact or "").strip()
    if not ref or not raw_contact:
        return None, "Please enter both your booking reference (e.g., GHD-...) and your email or phone number."
    booking = get_booking_by_reference(ref)
    if not booking:
        return None, "No appointment found with that reference code. Double-check your confirmation email or text."
    contact_lower = raw_contact.lower()
    email_match = contact_lower == str(booking.get("customer_email", "")).strip().lower()
    input_digits = "".join(ch for ch in raw_contact if ch.isdigit())
    stored_digits = "".join(ch for ch in str(booking.get("customer_phone", "")) if ch.isdigit())
    phone_match = bool(len(input_digits) >= 4 and stored_digits and stored_digits.endswith(input_digits[-min(10, len(input_digits)):]))
    if not (email_match or phone_match):
        return None, "Email or phone number does not match that booking reference."
    return booking, None


def reschedule_booking(booking_id: int, new_job_date: str, new_slot_id: str) -> Tuple[Optional[Dict[str, Any]], Optional[str]]:
    settings = get_all_settings()
    job_date = str(new_job_date or "").strip()
    slot_id = str(new_slot_id or "").strip()
    ok_weekend, day_name = is_weekend_date(job_date)
    if not ok_weekend:
        return None, "Reschedules must be on a Saturday or Sunday."
    if job_date < date.today().isoformat():
        return None, "Cannot reschedule to a past date."
    slot_lookup = {s["id"]: s for s in settings["time_slots_parsed"]}
    if slot_id not in slot_lookup:
        return None, "Invalid weekend arrival window selected."
    slot_label = slot_lookup[slot_id]["label"]

    conn = get_conn()
    try:
        conn.execute("BEGIN IMMEDIATE")
        cur_row = conn.execute("SELECT * FROM bookings WHERE id = ?", (booking_id,)).fetchone()
        if not cur_row:
            conn.rollback()
            return None, "Booking not found."
        if cur_row["status"] in ("completed", "cancelled"):
            conn.rollback()
            return None, "Completed or cancelled bookings cannot be rescheduled."
        blk = conn.execute(
            "SELECT 1 FROM blocked_slots WHERE job_date = ? AND (slot_id = ? OR slot_id = 'ALL')",
            (job_date, slot_id),
        ).fetchone()
        if blk:
            conn.rollback()
            return None, "That weekend time window is blocked."
        existing = conn.execute(
            "SELECT 1 FROM bookings WHERE job_date = ? AND slot_id = ? AND status != 'cancelled' AND id != ?",
            (job_date, slot_id, booking_id),
        ).fetchone()
        if existing:
            conn.rollback()
            return None, "That weekend window was just booked! Please pick another open slot."
        now_iso = datetime.now().isoformat(timespec="seconds")
        conn.execute(
            """
            UPDATE bookings
            SET job_date = ?, day_name = ?, slot_id = ?, slot_label = ?,
                status = 'confirmed', reminder_sent_at = NULL, updated_at = ?
            WHERE id = ?
            """,
            (job_date, day_name, slot_id, slot_label, now_iso, booking_id),
        )
        conn.commit()
        updated = conn.execute("SELECT * FROM bookings WHERE id = ?", (booking_id,)).fetchone()
        return row_to_booking(updated), None
    except Exception as exc:
        conn.rollback()
        return None, f"Could not reschedule booking: {exc}"
    finally:
        conn.close()


def get_customer_directory() -> List[Dict[str, Any]]:
    conn = get_conn()
    try:
        rows = conn.execute(
            "SELECT * FROM bookings WHERE status != 'cancelled' ORDER BY job_date DESC, created_at DESC"
        ).fetchall()
    finally:
        conn.close()

    by_key: Dict[str, Dict[str, Any]] = {}
    for r in rows:
        digits = "".join(ch for ch in (r["customer_phone"] or "") if ch.isdigit())[-10:]
        key = digits or (r["customer_email"] or "").strip().lower() or r["customer_name"].strip().lower()
        entry = by_key.get(key)
        spend = (r["final_price"] if r["final_price"] is not None else r["estimated_total"]) + (r["tip_amount"] or 0)
        if not entry:
            entry = {
                "name": r["customer_name"],
                "phone": r["customer_phone"],
                "email": r["customer_email"],
                "city": r["address_city"],
                "zip": r["address_zip"],
                "vehicles": [],
                "total_bookings": 0,
                "completed_count": 0,
                "lifetime_spend": 0,
                "last_visit_date": r["job_date"],
                "lead_source": r["lead_source"],
            }
            by_key[key] = entry
        entry["total_bookings"] += 1
        if r["status"] == "completed":
            entry["completed_count"] += 1
            entry["lifetime_spend"] += spend
        if r["vehicle_info"] and r["vehicle_info"] not in entry["vehicles"]:
            entry["vehicles"].append(r["vehicle_info"])
        if r["job_date"] > entry["last_visit_date"]:
            entry["last_visit_date"] = r["job_date"]
    customers = list(by_key.values())
    customers.sort(key=lambda c: (c["lifetime_spend"], c["total_bookings"], c["last_visit_date"]), reverse=True)
    return customers


def get_dashboard_stats() -> Dict[str, Any]:
    today = date.today().isoformat()
    conn = get_conn()
    try:
        upcoming_count = conn.execute(
            "SELECT COUNT(*) FROM bookings WHERE job_date >= ? AND status IN ('confirmed', 'en_route')",
            (today,),
        ).fetchone()[0]
        completed_count = conn.execute(
            "SELECT COUNT(*) FROM bookings WHERE status = 'completed'"
        ).fetchone()[0]
        deposits_collected = conn.execute(
            "SELECT COALESCE(SUM(deposit_amount), 0) FROM bookings WHERE deposit_status IN ('paid', 'demo_paid') AND status != 'cancelled'"
        ).fetchone()[0]
        completed_revenue = conn.execute(
            "SELECT COALESCE(SUM(final_price), 0) FROM bookings WHERE status = 'completed' AND final_price IS NOT NULL"
        ).fetchone()[0]
        total_tips = conn.execute(
            "SELECT COALESCE(SUM(tip_amount), 0) FROM bookings WHERE status = 'completed'"
        ).fetchone()[0]
        upcoming_pipeline = conn.execute(
            "SELECT COALESCE(SUM(COALESCE(final_price, estimated_total)), 0) FROM bookings WHERE job_date >= ? AND status IN ('confirmed', 'en_route')",
            (today,),
        ).fetchone()[0]
        avg_row = conn.execute(
            "SELECT COALESCE(AVG(COALESCE(final_price, estimated_total)), 0) FROM bookings WHERE status != 'cancelled'"
        ).fetchone()[0]
        promo_redemptions = conn.execute(
            "SELECT COUNT(*) FROM bookings WHERE promo_code != '' AND status != 'cancelled'"
        ).fetchone()[0]
        sources_rows = conn.execute(
            "SELECT lead_source, COUNT(*) AS cnt FROM bookings WHERE status != 'cancelled' GROUP BY lead_source ORDER BY cnt DESC"
        ).fetchall()
        pkg_rows = conn.execute(
            "SELECT package_label, COUNT(*) AS cnt FROM bookings WHERE status != 'cancelled' GROUP BY package_label ORDER BY cnt DESC"
        ).fetchall()
    finally:
        conn.close()

    return {
        "upcoming_jobs": upcoming_count,
        "completed_jobs": completed_count,
        "deposits_collected": deposits_collected,
        "completed_revenue": completed_revenue,
        "total_tips": total_tips,
        "upcoming_pipeline": upcoming_pipeline,
        "avg_ticket": round(float(avg_row or 0)),
        "promo_redemptions": promo_redemptions,
        "lead_sources": [{"source": r["lead_source"], "count": r["cnt"]} for r in sources_rows],
        "package_breakdown": [{"package": r["package_label"], "count": r["cnt"]} for r in pkg_rows],
    }


def get_bookings_needing_reminder() -> List[Dict[str, Any]]:
    tomorrow = (date.today() + timedelta(days=1)).isoformat()
    today = date.today().isoformat()
    conn = get_conn()
    try:
        rows = conn.execute(
            """
            SELECT * FROM bookings
            WHERE status = 'confirmed'
              AND reminder_sent_at IS NULL
              AND job_date IN (?, ?)
            """,
            (today, tomorrow),
        ).fetchall()
        return [row_to_booking(r) for r in rows]
    finally:
        conn.close()
