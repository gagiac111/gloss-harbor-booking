import base64
import json
import os
import urllib.error
import urllib.parse
import urllib.request
from typing import Any, Dict, Optional, Tuple


def is_stripe_configured() -> bool:
    return bool(os.environ.get("STRIPE_SECRET_KEY", "").strip())


def create_stripe_checkout_session(
    booking: Dict[str, Any],
    business_name: str,
    base_url: str,
) -> Tuple[Optional[Dict[str, Any]], Optional[str]]:
    api_key = os.environ.get("STRIPE_SECRET_KEY", "").strip()
    if not api_key:
        return None, "Stripe is not configured"

    amount_cents = int(booking["deposit_amount"]) * 100
    if amount_cents <= 0:
        return None, "Deposit amount is 0"

    success_url = f"{base_url}/?booking={urllib.parse.quote(booking['reference'])}&session_id={{CHECKOUT_SESSION_ID}}"
    cancel_url = f"{base_url}/?cancelled_booking={urllib.parse.quote(booking['reference'])}"

    form_data = {
        "mode": "payment",
        "success_url": success_url,
        "cancel_url": cancel_url,
        "customer_email": booking["customer_email"],
        "client_reference_id": booking["reference"],
        "metadata[booking_reference]": booking["reference"],
        "metadata[job_date]": booking["job_date"],
        "metadata[slot_label]": booking["slot_label"],
        "metadata[package]": booking["package_label"],
        "line_items[0][quantity]": "1",
        "line_items[0][price_data][currency]": "usd",
        "line_items[0][price_data][unit_amount]": str(amount_cents),
        "line_items[0][price_data][product_data][name]": f"{business_name} - Mobile Detail Deposit",
        "line_items[0][price_data][product_data][description]": (
            f"{booking['package_label']} ({booking['vehicle_info']}) on "
            f"{booking['day_name']}, {booking['job_date']} ({booking['slot_label']}). "
            "100% credited toward your detail total."
        ),
    }

    encoded = urllib.parse.urlencode(form_data).encode("utf-8")
    auth_header = base64.b64encode(f"{api_key}:".encode("utf-8")).decode("ascii")
    req = urllib.request.Request(
        "https://api.stripe.com/v1/checkout/sessions",
        data=encoded,
        headers={
            "Authorization": f"Basic {auth_header}",
            "Content-Type": "application/x-www-form-urlencoded",
        },
        method="POST",
    )

    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            payload = json.loads(resp.read().decode("utf-8"))
            return {"id": payload.get("id"), "url": payload.get("url")}, None
    except urllib.error.HTTPError as err:
        detail = err.read().decode("utf-8", errors="replace")
        return None, f"Stripe API error ({err.code}): {detail}"
    except Exception as exc:
        return None, f"Stripe connection error: {exc}"


def verify_stripe_checkout_session(session_id: str) -> Tuple[bool, Optional[Dict[str, Any]], Optional[str]]:
    api_key = os.environ.get("STRIPE_SECRET_KEY", "").strip()
    if not api_key:
        return False, None, "Stripe is not configured"

    auth_header = base64.b64encode(f"{api_key}:".encode("utf-8")).decode("ascii")
    url = f"https://api.stripe.com/v1/checkout/sessions/{urllib.parse.quote(session_id)}"
    req = urllib.request.Request(url, headers={"Authorization": f"Basic {auth_header}"}, method="GET")
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            payload = json.loads(resp.read().decode("utf-8"))
            return payload.get("payment_status") == "paid", payload, None
    except urllib.error.HTTPError as err:
        detail = err.read().decode("utf-8", errors="replace")
        return False, None, f"Stripe verify error ({err.code}): {detail}"
    except Exception as exc:
        return False, None, str(exc)
