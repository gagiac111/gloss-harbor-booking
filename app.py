import base64
import csv
import hashlib
import hmac
import html as html_lib
import io
import json
import mimetypes
import os
import re
import secrets
import threading
from http.cookies import SimpleCookie
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any, Dict, Optional
from urllib.parse import parse_qs, urlparse

import calendar_export
import db
import delivery
import notifications
import payments

BASE_DIR = Path(__file__).resolve().parent
mimetypes.add_type("image/webp", ".webp")  # unknown to Python on Windows
mimetypes.add_type("image/avif", ".avif")
mimetypes.add_type("font/woff2", ".woff2")
STATIC_DIR = BASE_DIR / "static"
POINTS_DIR = STATIC_DIR / "points"
ADS_ASSET_DIR = (BASE_DIR.parent / "gloss-harbor-ads").resolve()
ENV_PATH = BASE_DIR / ".env"

MAX_BODY_BYTES = 18 * 1024 * 1024
ALLOWED_IMAGE_EXT = {
    "image/jpeg": ".jpg",
    "image/jpg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
}


def load_dotenv_file() -> None:
    if not ENV_PATH.is_file():
        return
    for raw_line in ENV_PATH.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, val = line.split("=", 1)
        key = key.strip()
        val = val.strip().strip('"').strip("'")
        if key and key not in os.environ:
            os.environ[key] = val


def live_messages() -> Dict[str, bool]:
    """Whether texts and emails really go out, so the page never promises one that will not. Same conditions as notifications.py."""
    env = lambda name: os.environ.get(name, "").strip()
    return {
        "sms_live": bool(env("TWILIO_ACCOUNT_SID") and env("TWILIO_AUTH_TOKEN") and env("TWILIO_FROM_NUMBER")),
        "email_live": bool(
            (env("RESEND_API_KEY") and (env("EMAIL_FROM") or env("SMTP_USER")))
            or (env("SMTP_HOST") and env("SMTP_USER") and env("SMTP_PASS"))
        ),
    }


def make_admin_token(secret: str) -> str:
    sig = hmac.new(secret.encode("utf-8"), b"gh-admin-v1", hashlib.sha256).hexdigest()
    return f"v1.{sig}"


def _csv_cell(v: Any) -> Any:
    if isinstance(v, str) and v.lstrip()[:1] in ("=", "+", "-", "@", "\t", "\r"):
        return "'" + v
    return v


def verify_admin_token(token: str, secret: str) -> bool:
    return hmac.compare_digest(token or "", make_admin_token(secret))


def render_receipt_html(b: Dict[str, Any], s: Dict[str, Any]) -> str:
    esc = html_lib.escape
    pkg = db.PACKAGES.get(b["package_id"], {"base_price": b["estimated_total"], "includes_addons": []})
    veh = db.VEHICLE_SIZES.get(b["vehicle_size"], {"label": b["vehicle_size_label"], "surcharge": 0})
    included_addons = set(pkg.get("includes_addons", []))

    line_items = [
        (f"{b['package_label']} — {b['vehicle_info']}", f"${pkg['base_price']}"),
    ]
    if veh.get("surcharge", 0) > 0:
        line_items.append((f"Vehicle Size Tier ({veh['label']})", f"+${veh['surcharge']}"))
    for aid in b.get("addons") or []:
        a = db.ADDONS.get(aid)
        if not a:
            continue
        line_items.append((a["label"], "Included" if aid in included_addons else f"+${a['price']}"))
    if b.get("second_vehicle_info"):
        spkg = db.PACKAGES.get(b.get("second_package_id", "full_harbor"), {"base_price": 249})
        sveh = db.VEHICLE_SIZES.get(b.get("second_vehicle_size", "suv"), {"surcharge": 25})
        line_items.append((f"2nd Driveway Vehicle: {b['second_vehicle_info']} ({b.get('second_package_label', '')})", f"+${spkg['base_price'] + sveh['surcharge']}"))
        if b.get("bundle_discount", 0) > 0:
            line_items.append(("2-Vehicle Driveway Bundle Savings", f"-${b['bundle_discount']}"))
    if b.get("promo_code") and b.get("discount_amount", 0) > 0:
        line_items.append((f"Promo Credit ({b['promo_code']})", f"-${b['discount_amount']}"))
    if b.get("gift_card_code") and b.get("gift_card_applied", 0) > 0:
        line_items.append((f"Gift Certificate Applied ({b['gift_card_code']})", f"-${b['gift_card_applied']}"))

    total_amt = b["final_price"] if b.get("final_price") is not None else b["estimated_total"]
    tip_amt = int(b.get("tip_amount") or 0)
    dep_paid = b["deposit_amount"] if b.get("deposit_status") in ("paid", "demo_paid") else 0
    is_paid_full = b["status"] == "completed"
    balance_due = 0 if is_paid_full else max(0, total_amt - dep_paid)
    status_label = "PAID IN FULL" if is_paid_full else ("CANCELLED" if b["status"] == "cancelled" else "CONFIRMED RECEIPT")
    status_color = "#10b981" if is_paid_full else ("#ef4444" if b["status"] == "cancelled" else "#3a8fb7")

    rows_html = "".join(
        f'<tr><td style="padding:11px 0;border-bottom:1px solid #e2e8f0;color:#1e293b;font-size:14px;">{esc(k)}</td>'
        f'<td style="padding:11px 0;border-bottom:1px solid #e2e8f0;color:#0c2338;font-size:14px;font-weight:700;text-align:right;">{esc(v)}</td></tr>'
        for k, v in line_items
    )

    return f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Receipt {esc(b['reference'])} — {esc(s['business_name'])}</title>
  <style>
    * {{ box-sizing: border-box; }}
    body {{ margin:0; padding:32px 16px; background:#06111c; font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif; color:#0f172a; }}
    .sheet {{ max-width:740px; margin:0 auto; background:#ffffff; border-radius:18px; overflow:hidden; box-shadow:0 28px 70px rgba(0,0,0,0.55); }}
    .top {{ background:linear-gradient(135deg,#0c2338,#143857); color:#fff; padding:28px 34px; display:flex; justify-content:space-between; align-items:center; gap:16px; flex-wrap:wrap; }}
    .brand {{ display:flex; align-items:center; gap:14px; }}
    .brand img {{ width:54px; height:54px; border-radius:999px; border:2px solid #b8ddeb; object-fit:cover; }}
    .pill {{ display:inline-block; padding:6px 14px; border-radius:999px; font-size:11.5px; font-weight:800; letter-spacing:0.08em; background:{status_color}; color:#fff; }}
    .body {{ padding:30px 34px; }}
    .meta-grid {{ display:grid; grid-template-columns:1fr 1fr; gap:18px; padding:18px 20px; background:#f8fafc; border:1px solid #e2e8f0; border-radius:12px; margin-bottom:24px; font-size:13.5px; }}
    .meta-grid strong {{ display:block; font-size:11px; text-transform:uppercase; letter-spacing:0.08em; color:#64748b; margin-bottom:4px; }}
    table {{ width:100%; border-collapse:collapse; margin-bottom:20px; }}
    .totals {{ margin-left:auto; max-width:320px; font-size:14px; }}
    .trow {{ display:flex; justify-content:space-between; padding:7px 0; border-bottom:1px solid #e2e8f0; }}
    .trow.grand {{ border-bottom:none; padding-top:12px; font-size:18px; font-weight:800; color:#0c2338; }}
    .actions {{ max-width:740px; margin:0 auto 16px; display:flex; justify-content:space-between; gap:10px; }}
    .btn {{ display:inline-flex; align-items:center; gap:8px; padding:10px 20px; border-radius:999px; border:none; font-weight:700; font-size:13.5px; cursor:pointer; text-decoration:none; }}
    .btn-primary {{ background:#3a8fb7; color:#fff; }}
    .btn-ghost {{ background:rgba(255,255,255,0.1); color:#e2f0f8; border:1px solid rgba(184,221,235,0.28); }}
    .foot {{ background:#f8fafc; padding:18px 34px; border-top:1px solid #e2e8f0; font-size:12.5px; color:#64748b; display:flex; justify-content:space-between; flex-wrap:wrap; gap:8px; }}
    @media print {{
      body {{ background:#fff; padding:0; }}
      .actions {{ display:none !important; }}
      .sheet {{ box-shadow:none; border-radius:0; }}
    }}
    @media (max-width:600px) {{ .meta-grid {{ grid-template-columns:1fr; }} }}
  </style>
</head>
<body>
  <div class="actions">
    <a href="/" class="btn btn-ghost">&larr; Back to Gloss Harbor</a>
    <button type="button" class="btn btn-primary" onclick="window.print()">Print / Save PDF Receipt</button>
  </div>
  <div class="sheet">
    <div class="top">
      <div class="brand">
        <img src="/static/ig/gh-real-logo.png" alt="Gloss Harbor Detail Co." />
        <div>
          <div style="font-size:19px;font-weight:800;letter-spacing:0.06em;text-transform:uppercase;">{esc(s['business_name'])}</div>
          <div style="font-size:12.5px;color:#b8ddeb;">Cleaner Rides &middot; Better Views &bull; Milford, MI</div>
        </div>
      </div>
      <div style="text-align:right;">
        <span class="pill">{esc(status_label)}</span>
        <div style="font-size:13px;color:#b8ddeb;margin-top:6px;">Ref: <strong style="color:#fff;">{esc(b['reference'])}</strong></div>
      </div>
    </div>
    <div class="body">
      <div class="meta-grid">
        <div>
          <strong>Billed To</strong>
          {esc(b['customer_name'])}<br/>
          {esc(b['address_street'])}<br/>
          {esc(b['address_city'])}, MI {esc(b['address_zip'])}<br/>
          {esc(b['customer_phone'])} &bull; {esc(b['customer_email'])}
        </div>
        <div>
          <strong>Weekend Service Window</strong>
          {esc(b['day_name'])}, {esc(b['job_date'])}<br/>
          {esc(b['slot_label'])}<br/>
          Vehicle: {esc(b['vehicle_info'])}{f"<br/>2nd Vehicle: {esc(b['second_vehicle_info'])}" if b.get('second_vehicle_info') else ""}<br/>
          {f"Payment Method: {esc(b['payment_method'])}" if b.get('payment_method') else "100% Mobile Driveway Service"}
        </div>
      </div>

      <table>
        <thead>
          <tr>
            <th style="text-align:left;padding-bottom:8px;border-bottom:2px solid #0c2338;font-size:11.5px;text-transform:uppercase;letter-spacing:0.08em;color:#64748b;">Service Description</th>
            <th style="text-align:right;padding-bottom:8px;border-bottom:2px solid #0c2338;font-size:11.5px;text-transform:uppercase;letter-spacing:0.08em;color:#64748b;">Amount</th>
          </tr>
        </thead>
        <tbody>{rows_html}</tbody>
      </table>

      <div class="totals">
        <div class="trow"><span>Detail Total</span><strong>${total_amt}</strong></div>
        {f'<div class="trow"><span>Tip (Thank You!)</span><strong>+${tip_amt}</strong></div>' if tip_amt > 0 else ''}
        {f'<div class="trow" style="color:#059669;"><span>Booking Deposit Credited</span><strong>-${dep_paid}</strong></div>' if dep_paid > 0 else ''}
        <div class="trow grand">
          <span>{'Total Paid' if is_paid_full else 'Est. Balance Due'}</span>
          <span>${(total_amt + tip_amt) if is_paid_full else balance_due}</span>
        </div>
      </div>
    </div>
    <div class="foot">
      <span>Questions? Call or text {esc(s['owner_phone'])} &bull; Instagram {esc(s['instagram_handle'])}</span>
      <span>Share code <strong>NEIGHBOR20</strong> for $20 off a neighbor&rsquo;s first detail!</span>
    </div>
  </div>
</body>
</html>"""


class GlossHarborHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, format: str, *args: Any) -> None:
        if os.environ.get("QUIET_LOGS", "").lower() != "true":
            super().log_message(format, *args)

    def _base_url(self) -> str:
        proto = self.headers.get("X-Forwarded-Proto", "http")
        host = self.headers.get("Host", f"127.0.0.1:{self.server.server_port}")
        return f"{proto}://{host}"

    def _send_json(self, status: int, data: Any, extra_headers: Optional[Dict[str, str]] = None) -> None:
        raw = json.dumps(data).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Referrer-Policy", "strict-origin-when-cross-origin")
        if extra_headers:
            for k, v in extra_headers.items():
                self.send_header(k, v)
        self.end_headers()
        self.wfile.write(raw)

    def _send_bytes(self, status: int, data: bytes, content_type: str, extra_headers: Optional[Dict[str, str]] = None) -> None:
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Referrer-Policy", "strict-origin-when-cross-origin")
        if extra_headers:
            for k, v in extra_headers.items():
                self.send_header(k, v)
        self.end_headers()
        self.wfile.write(data)

    def do_HEAD(self) -> None:
        parsed = urlparse(self.path)
        if parsed.path in ("/", "/api/health"):
            self.send_response(200)
            self.send_header("Content-Type", "text/plain")
            self.end_headers()
            return
        self.send_response(404)
        self.end_headers()

    def _read_json(self) -> Optional[Dict[str, Any]]:
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            return None
        if length <= 0 or length > MAX_BODY_BYTES:
            return None
        raw = self.rfile.read(length)
        try:
            return json.loads(raw.decode("utf-8"))
        except Exception:
            return None

    def _is_admin(self) -> bool:
        cookie_hdr = self.headers.get("Cookie", "")
        if not cookie_hdr:
            return False
        jar = SimpleCookie()
        jar.load(cookie_hdr)
        if "gh_admin" not in jar:
            return False
        secret = db.get_all_settings().get("session_secret", "")
        return verify_admin_token(jar["gh_admin"].value, secret)

    def _require_admin(self) -> bool:
        if not self._is_admin():
            self._send_json(401, {"error": "Owner login required"})
            return False
        return True

    def _accepts_gzip(self) -> bool:
        for part in self.headers.get("Accept-Encoding", "").lower().split(","):
            name, _, weight = part.partition(";")
            if name.strip() == "gzip":
                return not re.fullmatch(r"\s*q\s*=\s*0(\.0*)?\s*", weight)
        return False

    def _not_changed(self, tag: str, extra: Dict[str, str]) -> bool:
        """The browser still has this state of the file and only asks whether it is the newest: then three short lines are enough."""
        extra["ETag"] = tag
        if tag not in [t.strip().removeprefix("W/") for t in self.headers.get("If-None-Match", "").split(",")]:
            return False
        self.send_response(304)
        for k, v in extra.items():
            self.send_header(k, v)
        self.end_headers()
        return True

    def _send_page(self) -> None:
        """The public page, with what its first picture needs written into it (see delivery.py)."""
        try:
            plain, zipped, state = delivery.page({**db.get_public_config(), **live_messages()}, db.get_weekend_availability())
        except Exception as exc:  # then as it lies there: it fetches its first style sheet, its script and the days by itself, only a little slower
            print(f"[page] sent without its first data: {exc!r}")
            self._serve_file(STATIC_DIR / "index.html", zipped=True)
            return
        extra = {"Cache-Control": "no-cache", "Vary": "Accept-Encoding"}
        if self._not_changed(f'"{state}"', extra):
            return
        if self._accepts_gzip():
            self._send_bytes(200, zipped, "text/html; charset=utf-8", {**extra, "Content-Encoding": "gzip"})
        else:
            self._send_bytes(200, plain, "text/html; charset=utf-8", extra)

    def _serve_file(self, path: Path, ranges: bool = False, zipped: bool = False, version: str = "") -> None:
        if not path.is_file():
            self._send_json(404, {"error": "Not found"})
            return
        ctype, _ = mimetypes.guess_type(str(path))
        if not ctype:
            ctype = "application/octet-stream"
        if ctype.startswith("text/") or ctype == "application/javascript":
            ctype += "; charset=utf-8"
        # the 18 clips and the data of the moving scenes carry a version in their address, so a browser may keep them for a week too
        keep = ctype.startswith("image/") or path.parent == POINTS_DIR or path.suffix.lower() in (".gz", ".bin")
        extra = {"Cache-Control": "public, max-age=604800"} if keep else {"Cache-Control": "no-cache"}
        zipped = zipped and path.suffix.lower() in delivery.TEXT
        if zipped:
            extra["Vary"] = "Accept-Encoding"
            state = delivery.stamp(path)
            if version == state:  # the address names exactly this content, so it can never become wrong
                extra["Cache-Control"] = "public, max-age=31536000, immutable"
        else:
            st = path.stat()
            state = f"{st.st_mtime_ns:x}-{st.st_size:x}"
            if version and path.suffix.lower() == ".woff2" and version == delivery.stamp(path):
                extra["Cache-Control"] = "public, max-age=31536000, immutable"
        rng = self.headers.get("Range") if ranges and not zipped else None
        if rng is not None and self._send_range(path, rng, ctype, extra):
            return
        if self._not_changed(f'"{state}"', extra):
            return
        if zipped:
            packed = delivery.packed(path) if self._accepts_gzip() else None
            if packed is not None:
                self._send_bytes(200, packed, ctype, {**extra, "Content-Encoding": "gzip"})
            else:
                self._send_bytes(200, delivery.file_bytes(path), ctype, extra)
            return
        self._send_bytes(200, path.read_bytes(), ctype, extra)

    def _send_range(self, path: Path, header: str, ctype: str, extra: Dict[str, str]) -> bool:
        """Answer a single "bytes=a-b" request, which iPhones need before they will play a video.
        Returns False for anything else (several ranges, other units, bad syntax), so the caller sends the whole file."""
        m = re.fullmatch(r"bytes=([0-9]{0,18})-([0-9]{0,18})", header.strip())
        if not m or not (m.group(1) or m.group(2)):
            return False
        size = path.stat().st_size
        if m.group(1):
            start, end = int(m.group(1)), int(m.group(2)) if m.group(2) else size - 1
            if m.group(2) and end < start:
                return False
        else:  # the last n bytes
            last = int(m.group(2))
            start, end = (max(size - last, 0), size - 1) if last else (size, size)
        if start >= size:
            self._send_bytes(416, b"", ctype, {"Cache-Control": "no-store", "Content-Range": f"bytes */{size}"})
            return True
        end = min(end, size - 1)
        with path.open("rb") as fh:
            fh.seek(start)
            data = fh.read(end - start + 1)
        self._send_bytes(206, data, ctype, {**extra, "Accept-Ranges": "bytes", "Content-Range": f"bytes {start}-{end}/{size}"})
        return True

    def do_GET(self) -> None:
        parsed = urlparse(self.path)
        path = parsed.path
        qs = parse_qs(parsed.query)

        if path == "/api/health":
            self._send_json(200, {"status": "ok", "service": "gloss-harbor-booking"})
            return

        if path == "/api/config":
            self._send_json(200, {**db.get_public_config(), **live_messages()})
            return

        if path == "/api/availability":
            self._send_json(200, {"weekends": db.get_weekend_availability()})
            return

        if path.startswith("/api/bookings/") and path.endswith("/ics"):
            parts = path.split("/")
            if len(parts) == 5:
                booking = db.get_booking_by_reference(parts[3])
                if not booking:
                    self._send_json(404, {"error": "Booking not found"})
                    return
                ics = calendar_export.build_ics_for_bookings([booking], cal_name="Gloss Harbor Detail Appointment")
                self._send_bytes(
                    200,
                    ics.encode("utf-8"),
                    "text/calendar; charset=utf-8",
                    {"Content-Disposition": f'attachment; filename="{booking["reference"]}.ics"'},
                )
                return

        if path == "/api/calendar.ics":
            token = (qs.get("token") or [""])[0]
            expected = db.get_all_settings().get("calendar_token", "")
            if not (self._is_admin() or (token and hmac.compare_digest(token, expected))):
                self._send_json(401, {"error": "Invalid calendar token"})
                return
            bookings = db.list_bookings(upcoming_only=False)
            s = db.get_all_settings()
            ics = calendar_export.build_ics_for_bookings(bookings, cal_name=f"{s['business_name']} Schedule")
            self._send_bytes(
                200,
                ics.encode("utf-8"),
                "text/calendar; charset=utf-8",
                {"Content-Disposition": 'inline; filename="gloss-harbor-schedule.ics"'},
            )
            return

        if path.startswith("/uploads/"):
            fname = Path(path).name
            if not re.fullmatch(r"[a-f0-9]{16,32}\.(jpg|png|webp)", fname):
                self._send_json(400, {"error": "Invalid filename"})
                return
            self._serve_file(db.UPLOADS_DIR / fname)
            return

        if path == "/api/admin/me":
            if not self._is_admin():
                self._send_json(200, {"authenticated": False})
                return
            s = db.get_all_settings()
            self._send_json(200, {"authenticated": True, "business_name": s["business_name"]})
            return

        if path == "/api/admin/export.csv":
            if not self._require_admin():
                return
            bookings = db.list_bookings()
            buf = io.StringIO()
            writer = csv.writer(buf)
            writer.writerow([
                "Reference", "Job Date", "Day", "Window", "Status",
                "Customer Name", "Phone", "Email", "Address", "City", "ZIP",
                "Vehicle", "Size", "Package", "Add-Ons", "Promo Code", "Discount",
                "Estimated Total", "Final Paid", "Tip", "Payment Method",
                "Deposit Amount", "Deposit Status", "Lead Source", "Owner Notes", "Created At"
            ])
            for b in bookings:
                writer.writerow([_csv_cell(x) for x in [
                    b["reference"], b["job_date"], b["day_name"], b["slot_label"], b["status"],
                    b["customer_name"], b["customer_phone"], b["customer_email"],
                    b["address_street"], b["address_city"], b["address_zip"],
                    b["vehicle_info"], b["vehicle_size_label"], b["package_label"],
                    "; ".join(b.get("addon_labels") or []),
                    b.get("promo_code", ""), b.get("discount_amount", 0),
                    b["estimated_total"], b["final_price"] if b.get("final_price") is not None else "",
                    b.get("tip_amount", 0), b.get("payment_method", ""),
                    b["deposit_amount"], b["deposit_status"], b["lead_source"],
                    b.get("owner_notes", ""), b["created_at"],
                ]])
            self._send_bytes(
                200,
                buf.getvalue().encode("utf-8-sig"),
                "text/csv; charset=utf-8",
                {"Content-Disposition": 'attachment; filename="gloss-harbor-bookings.csv"'},
            )
            return

        if path == "/api/admin/dashboard":
            if not self._require_admin():
                return
            status_filter = (qs.get("status") or ["all"])[0]
            s = db.get_all_settings()
            self._send_json(
                200,
                {
                    "stats": db.get_dashboard_stats(),
                    "bookings": db.list_bookings(status_filter=status_filter),
                    "customers": db.get_customer_directory(),
                    "promos": db.list_promo_codes(),
                    "gift_cards": db.list_gift_cards(),
                    "waitlist": db.list_waitlist(),
                    "club_inquiries": db.list_club_inquiries(),
                    "weekends": db.get_weekend_availability(include_past_days=14),
                    "notifications": db.list_notifications(limit=60),
                    "settings": {
                        "business_name": s["business_name"],
                        "tagline": s["tagline"],
                        "owner_name": s["owner_name"],
                        "owner_phone": s["owner_phone"],
                        "owner_email": s["owner_email"],
                        "service_zips": s["service_zips"],
                        "deposit_amount": s["deposit_amount_int"],
                        "deposit_enabled": s["deposit_enabled_bool"],
                        "weeks_ahead": s["weeks_ahead_int"],
                        "google_review_url": s.get("google_review_url", s["instagram_url"]),
                    },
                    "integrations": {
                        "stripe_live": payments.is_stripe_configured(),
                        "sms_live": bool(os.environ.get("TWILIO_ACCOUNT_SID", "").strip()),
                        "email_live": bool(
                            os.environ.get("RESEND_API_KEY", "").strip()
                            or (os.environ.get("SMTP_HOST", "").strip() and os.environ.get("SMTP_USER", "").strip())
                        ),
                    },
                    "calendar_feed_url": f"{self._base_url()}/api/calendar.ics?token={s['calendar_token']}",
                },
            )
            return

        if path in ("/", "/index.html"):
            self._send_page()
            return
        if path in ("/admin", "/admin/", "/admin.html"):
            self._serve_file(STATIC_DIR / "admin.html")
            return
        if path in ("/ads", "/ads/", "/ads.html"):
            self._serve_file(STATIC_DIR / "ads.html")
            return
        if path in ("/ad-motion", "/ad-motion/", "/ad-motion.html"):
            self._serve_file(STATIC_DIR / "ad-motion.html")
            return
        if path.startswith("/ad-assets/"):
            rel_str = path[len("/ad-assets/"):].lstrip("/")
            target = (ADS_ASSET_DIR / rel_str).resolve()
            if not target.is_relative_to(ADS_ASSET_DIR):
                self._send_json(400, {"error": "Invalid ad asset path"})
                return
            self._serve_file(target)
            return
        if path.startswith("/receipt/"):
            ref = path[len("/receipt/"):].strip().strip("/")
            booking = db.get_booking_by_reference(ref)
            if not booking:
                self._send_json(404, {"error": "Receipt not found"})
                return
            html_doc = render_receipt_html(booking, db.get_all_settings())
            self._send_bytes(200, html_doc.encode("utf-8"), "text/html; charset=utf-8")
            return
        if path.startswith("/static/"):
            rel_str = path[len("/static/"):].lstrip("/")
            target = (STATIC_DIR / rel_str).resolve()
            if not target.is_relative_to(STATIC_DIR.resolve()):
                self._send_json(400, {"error": "Invalid static path"})
                return
            self._serve_file(target, ranges=True, zipped=True, version=(qs.get("v") or [""])[0])
            return

        self._send_json(404, {"error": "Not found"})

    def do_POST(self) -> None:
        parsed = urlparse(self.path)
        path = parsed.path
        body = self._read_json()

        if path == "/api/upload-photo":
            if not body or not body.get("data_url"):
                self._send_json(400, {"error": "Missing image data"})
                return
            m = re.match(r"^data:(image/(?:jpeg|jpg|png|webp));base64,(.+)$", str(body["data_url"]), re.DOTALL)
            if not m:
                self._send_json(400, {"error": "Only JPG, PNG, or WebP images are allowed"})
                return
            try:
                raw_bytes = base64.b64decode(m.group(2), validate=True)
            except Exception:
                self._send_json(400, {"error": "Invalid image data"})
                return
            if len(raw_bytes) > 6 * 1024 * 1024:
                self._send_json(400, {"error": "Image too large (max 6MB per photo)"})
                return
            db.ensure_dirs()
            filename = f"{secrets.token_hex(12)}{ALLOWED_IMAGE_EXT[m.group(1)]}"
            (db.UPLOADS_DIR / filename).write_bytes(raw_bytes)
            self._send_json(201, {"filename": filename, "url": f"/uploads/{filename}"})
            return

        if path == "/api/promo/validate":
            if not body:
                self._send_json(400, {"error": "Missing promo payload"})
                return
            try:
                subtotal = max(0, int(body.get("subtotal", 0) or 0))
            except (TypeError, ValueError):
                self._send_json(400, {"error": "Invalid subtotal"})
                return
            promo, disc, err = db.validate_promo_code(str(body.get("code", "")), subtotal)
            if err or not promo:
                self._send_json(400, {"error": err or "Invalid promo code"})
                return
            self._send_json(
                200,
                {
                    "valid": True,
                    "code": promo["code"],
                    "kind": promo.get("kind", "promo"),
                    "discount_amount": disc,
                    "description": promo["description"],
                    "new_total": max(0, subtotal - disc),
                },
            )
            return

        if path == "/api/gift-cards":
            if not body:
                self._send_json(400, {"error": "Missing gift card payload"})
                return
            gc, err = db.create_gift_card(body)
            if err or not gc:
                self._send_json(400, {"error": err or "Could not create gift card"})
                return
            notifications.notify_gift_card_issued(gc, base_url=self._base_url())
            self._send_json(201, {"gift_card": gc})
            return

        if path == "/api/waitlist":
            if not body:
                self._send_json(400, {"error": "Missing waitlist payload"})
                return
            entry, err = db.add_waitlist_entry(body)
            if err or not entry:
                self._send_json(400, {"error": err or "Could not save waitlist request"})
                return
            notifications.notify_waitlist_joined(entry)
            self._send_json(201, {"entry": entry})
            return

        if path == "/api/club-inquiry":
            if not body:
                self._send_json(400, {"error": "Missing membership inquiry payload"})
                return
            inq, err = db.add_club_inquiry(body)
            if err or not inq:
                self._send_json(400, {"error": err or "Could not save inquiry"})
                return
            notifications.notify_club_inquiry(inq)
            self._send_json(201, {"inquiry": inq})
            return

        if path == "/api/bookings/lookup":
            if not body:
                self._send_json(400, {"error": "Missing lookup fields"})
                return
            booking, err = db.lookup_booking_for_customer(str(body.get("reference", "")), str(body.get("contact", "")))
            if err or not booking:
                self._send_json(404, {"error": err or "Booking not found"})
                return
            safe_booking = {
                "reference": booking["reference"],
                "job_date": booking["job_date"],
                "day_name": booking["day_name"],
                "slot_id": booking["slot_id"],
                "slot_label": booking["slot_label"],
                "customer_name": booking["customer_name"],
                "vehicle_info": booking["vehicle_info"],
                "vehicle_size_label": booking["vehicle_size_label"],
                "package_label": booking["package_label"],
                "addon_labels": booking["addon_labels"],
                "promo_code": booking.get("promo_code", ""),
                "discount_amount": booking.get("discount_amount", 0),
                "estimated_total": booking["estimated_total"],
                "deposit_amount": booking["deposit_amount"],
                "deposit_status": booking["deposit_status"],
                "address_street": booking["address_street"],
                "address_city": booking["address_city"],
                "address_zip": booking["address_zip"],
                "status": booking["status"],
            }
            self._send_json(200, {"booking": safe_booking, "weekends": db.get_weekend_availability()})
            return

        if path == "/api/bookings/reschedule":
            if not body:
                self._send_json(400, {"error": "Missing reschedule payload"})
                return
            booking, err = db.lookup_booking_for_customer(str(body.get("reference", "")), str(body.get("contact", "")))
            if err or not booking:
                self._send_json(404, {"error": err or "Booking not found"})
                return
            old_date, old_slot = booking["job_date"], booking["slot_label"]
            updated, r_err = db.reschedule_booking(booking["id"], str(body.get("job_date", "")), str(body.get("slot_id", "")))
            if r_err or not updated:
                self._send_json(409, {"error": r_err or "Could not reschedule"})
                return
            notifications.notify_booking_rescheduled(updated, old_date, old_slot, base_url=self._base_url())
            self._send_json(200, {"booking": updated})
            return

        if path == "/api/bookings/cancel":
            if not body:
                self._send_json(400, {"error": "Missing cancel payload"})
                return
            booking, err = db.lookup_booking_for_customer(str(body.get("reference", "")), str(body.get("contact", "")))
            if err or not booking:
                self._send_json(404, {"error": err or "Booking not found"})
                return
            if booking["status"] in ("completed", "cancelled"):
                self._send_json(409, {"error": f"This booking is already {booking['status']}."})
                return
            updated = db.update_booking(booking["id"], {"status": "cancelled"})
            if updated:
                notifications.notify_booking_cancelled(updated, by_customer=True)
            self._send_json(200, {"booking": updated})
            return

        if path == "/api/bookings":
            if not body:
                self._send_json(400, {"error": "Invalid request payload"})
                return
            settings = db.get_all_settings()
            deposit_needed = settings["deposit_enabled_bool"] and settings["deposit_amount_int"] > 0
            stripe_live = payments.is_stripe_configured()

            if not deposit_needed:
                body["initial_deposit_status"] = "waived"
            elif stripe_live:
                body["initial_deposit_status"] = "pending"
            else:
                body["initial_deposit_status"] = "demo_paid" if body.get("demo_deposit_authorized") else "pending"

            booking, err = db.create_booking(body)
            if err or not booking:
                self._send_json(409, {"error": err or "Could not create booking"})
                return

            if deposit_needed and stripe_live:
                session, stripe_err = payments.create_stripe_checkout_session(
                    booking, settings["business_name"], self._base_url()
                )
                if stripe_err or not session:
                    db.update_booking(booking["id"], {"status": "cancelled"})
                    self._send_json(502, {"error": stripe_err or "Could not start Stripe checkout"})
                    return
                db.update_booking(booking["id"], {"stripe_session_id": session["id"]})
                self._send_json(201, {"booking": booking, "checkout_url": session["url"], "requires_redirect": True})
                return

            notifications.notify_booking_confirmed(booking, base_url=self._base_url())
            self._send_json(201, {"booking": booking, "requires_redirect": False})
            return

        if path == "/api/bookings/verify-payment":
            if not body:
                self._send_json(400, {"error": "Missing payload"})
                return
            booking = db.get_booking_by_reference(str(body.get("reference", "")))
            if not booking:
                self._send_json(404, {"error": "Booking not found"})
                return
            if booking["deposit_status"] == "paid":
                self._send_json(200, {"booking": booking, "verified": True})
                return
            paid, _, err = payments.verify_stripe_checkout_session(str(body.get("session_id", "")))
            if not paid:
                self._send_json(400, {"error": err or "Payment not completed"})
                return
            updated = db.update_booking(booking["id"], {"deposit_status": "paid", "status": "confirmed"})
            if updated:
                notifications.notify_booking_confirmed(updated, base_url=self._base_url())
            self._send_json(200, {"booking": updated, "verified": True})
            return

        if path == "/api/admin/login":
            if not body:
                self._send_json(400, {"error": "Missing PIN"})
                return
            pin = str(body.get("pin", "")).strip()
            settings = db.get_all_settings()
            expected = os.environ.get("ADMIN_PIN", "").strip() or settings["admin_pin"]
            if not hmac.compare_digest(pin, expected):
                self._send_json(401, {"error": "Incorrect PIN. Try again."})
                return
            token = make_admin_token(settings["session_secret"])
            self._send_json(
                200,
                {"authenticated": True},
                {"Set-Cookie": f"gh_admin={token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800"},
            )
            return

        if path == "/api/admin/logout":
            self._send_json(
                200,
                {"authenticated": False},
                {"Set-Cookie": "gh_admin=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0"},
            )
            return

        if path.startswith("/api/admin/"):
            if not self._require_admin():
                return

            if path == "/api/admin/block-slot":
                if not body:
                    self._send_json(400, {"error": "Invalid payload"})
                    return
                ok = db.toggle_block_slot(
                    str(body.get("job_date", "")),
                    str(body.get("slot_id", "")),
                    bool(body.get("block", True)),
                    str(body.get("reason", "Blocked by owner")),
                )
                if not ok:
                    self._send_json(400, {"error": "Invalid weekend date"})
                    return
                self._send_json(200, {"ok": True, "weekends": db.get_weekend_availability(include_past_days=14)})
                return

            if path == "/api/admin/settings":
                if not body:
                    self._send_json(400, {"error": "Invalid payload"})
                    return
                s = db.update_settings(body)
                self._send_json(200, {"ok": True, "business_name": s["business_name"]})
                return

            if path == "/api/admin/run-reminders":
                count = notifications.run_reminder_sweep()
                self._send_json(200, {"ok": True, "reminders_sent": count})
                return

            if path == "/api/admin/promos":
                if not body:
                    self._send_json(400, {"error": "Invalid promo payload"})
                    return
                promo, perr = db.upsert_promo_code(
                    str(body.get("code", "")),
                    str(body.get("discount_type", "flat")),
                    int(body.get("value", 15) or 15),
                    int(body.get("min_total", 100) or 100),
                    str(body.get("description", "")),
                )
                if perr or not promo:
                    self._send_json(400, {"error": perr or "Could not save promo"})
                    return
                self._send_json(200, {"promo": promo, "promos": db.list_promo_codes()})
                return

            if path == "/api/admin/promos/toggle":
                if not body:
                    self._send_json(400, {"error": "Invalid payload"})
                    return
                ok = db.toggle_promo_code(str(body.get("code", "")), bool(body.get("active", True)))
                if not ok:
                    self._send_json(404, {"error": "Promo code not found"})
                    return
                self._send_json(200, {"ok": True, "promos": db.list_promo_codes()})
                return

            if path == "/api/admin/waitlist/status":
                if not body:
                    self._send_json(400, {"error": "Invalid payload"})
                    return
                ok = db.update_waitlist_status(int(body.get("id", 0) or 0), str(body.get("status", "contacted")))
                if not ok:
                    self._send_json(404, {"error": "Waitlist entry not found"})
                    return
                self._send_json(200, {"ok": True, "waitlist": db.list_waitlist()})
                return

            if path == "/api/admin/club/status":
                if not body:
                    self._send_json(400, {"error": "Invalid payload"})
                    return
                ok = db.update_club_inquiry_status(int(body.get("id", 0) or 0), str(body.get("status", "contacted")))
                if not ok:
                    self._send_json(404, {"error": "Inquiry not found"})
                    return
                self._send_json(200, {"ok": True, "club_inquiries": db.list_club_inquiries()})
                return

            m = re.fullmatch(r"/api/admin/bookings/(\d+)", path)
            if m and body:
                booking_id = int(m.group(1))
                existing = db.get_booking_by_id(booking_id)
                if not existing:
                    self._send_json(404, {"error": "Booking not found"})
                    return
                updates: Dict[str, Any] = {}
                new_status = body.get("status")
                if new_status in ("confirmed", "en_route", "completed", "cancelled"):
                    updates["status"] = new_status
                if "deposit_status" in body and body["deposit_status"] in ("paid", "demo_paid", "pending", "waived", "refunded"):
                    updates["deposit_status"] = body["deposit_status"]
                if "final_price" in body:
                    val = body["final_price"]
                    updates["final_price"] = int(val) if val not in ("", None) else None
                if "tip_amount" in body:
                    tval = body["tip_amount"]
                    updates["tip_amount"] = max(0, int(tval or 0))
                if "payment_method" in body:
                    updates["payment_method"] = str(body["payment_method"] or "").strip()[:30]
                if "owner_notes" in body:
                    updates["owner_notes"] = str(body["owner_notes"])[:1000]

                updated = db.update_booking(booking_id, updates)
                if updated and new_status == "en_route" and existing["status"] != "en_route":
                    notifications.notify_en_route(updated)
                if updated and new_status == "completed" and body.get("send_review_request"):
                    notifications.notify_detail_completed(updated)
                if updated and new_status == "cancelled" and existing["status"] != "cancelled":
                    notifications.notify_booking_cancelled(updated, by_customer=False)
                self._send_json(200, {"booking": updated})
                return

            m_res = re.fullmatch(r"/api/admin/bookings/(\d+)/reschedule", path)
            if m_res and body:
                booking_id = int(m_res.group(1))
                existing = db.get_booking_by_id(booking_id)
                if not existing:
                    self._send_json(404, {"error": "Booking not found"})
                    return
                old_date, old_slot = existing["job_date"], existing["slot_label"]
                updated, r_err = db.reschedule_booking(booking_id, str(body.get("job_date", "")), str(body.get("slot_id", "")))
                if r_err or not updated:
                    self._send_json(409, {"error": r_err or "Could not reschedule"})
                    return
                notifications.notify_booking_rescheduled(updated, old_date, old_slot, base_url=self._base_url())
                self._send_json(200, {"booking": updated})
                return

            m2 = re.fullmatch(r"/api/admin/bookings/(\d+)/remind", path)
            if m2:
                booking = db.get_booking_by_id(int(m2.group(1)))
                if not booking:
                    self._send_json(404, {"error": "Booking not found"})
                    return
                notifications.send_24h_reminder(booking)
                self._send_json(200, {"ok": True})
                return

        self._send_json(404, {"error": "Not found"})


def run_server() -> None:
    load_dotenv_file()
    db.init_db()
    notifications.start_reminder_worker(interval_seconds=900)

    host = os.environ.get("HOST", "0.0.0.0")
    port = int(os.environ.get("PORT", "8080"))
    threading.Thread(target=delivery.warm_up, daemon=True).start()
    server = ThreadingHTTPServer((host, port), GlossHarborHandler)
    print("========================================================")
    print("  Gloss Harbor Detail Co. — Automated Weekend Booking")
    print(f"  Customer Booking Site : http://127.0.0.1:{port}/")
    print(f"  Owner Schedule Panel  : http://127.0.0.1:{port}/admin")
    print(" Initial owner PIN is configured via ADMIN_PIN")
    print("========================================================")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down server...")
        server.server_close()


if __name__ == "__main__":
    run_server()
