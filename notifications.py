import base64
import html as html_lib
import json
import os
import re
import smtplib
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime
from email.message import EmailMessage
from typing import Any, Dict, List, Optional, Tuple

import db


def render_branded_email_html(
    title: str,
    intro: str,
    rows: List[Tuple[str, str]],
    footer_note: str,
    cta_label: Optional[str] = None,
    cta_url: Optional[str] = None,
) -> str:
    esc = html_lib.escape
    rows_html = "".join(
        f"""
        <tr>
          <td style="padding:10px 0;border-bottom:1px solid #1a3854;color:#8cb0c9;font-size:13px;">{esc(k)}</td>
          <td style="padding:10px 0;border-bottom:1px solid #1a3854;color:#f8fbfd;font-size:13.5px;font-weight:700;text-align:right;">{esc(v)}</td>
        </tr>
        """
        for k, v in rows
    )
    cta_html = ""
    if cta_label and cta_url:
        cta_html = f"""
        <div style="text-align:center;margin:24px 0 8px;">
          <a href="{esc(cta_url)}" style="display:inline-block;background:#3a8fb7;color:#ffffff;text-decoration:none;font-weight:700;font-size:14px;padding:12px 26px;border-radius:999px;">
            {esc(cta_label)}
          </a>
        </div>
        """
    return f"""<!DOCTYPE html>
<html>
<body style="margin:0;padding:24px;background:#06111c;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#f8fbfd;">
  <div style="max-width:560px;margin:0 auto;background:#0b1f33;border:1px solid #1c3d5a;border-radius:18px;overflow:hidden;">
    <div style="background:linear-gradient(135deg,#0c2338,#133654);padding:24px 28px;border-bottom:1px solid #1c3d5a;">
      <div style="font-size:11px;font-weight:800;letter-spacing:0.14em;text-transform:uppercase;color:#4fa7d1;">GLOSS HARBOR DETAIL CO. &bull; MILFORD, MI</div>
      <h1 style="margin:6px 0 0;font-size:22px;color:#ffffff;line-height:1.25;">{esc(title)}</h1>
    </div>
    <div style="padding:24px 28px;">
      <p style="margin:0 0 18px;font-size:14.5px;line-height:1.6;color:#cfe1ec;">{esc(intro)}</p>
      <table style="width:100%;border-collapse:collapse;background:#071726;border:1px solid #1a3854;border-radius:12px;padding:0 16px;">
        <tbody>{rows_html}</tbody>
      </table>
      {cta_html}
      <p style="margin:20px 0 0;font-size:13px;line-height:1.6;color:#8cb0c9;">{esc(footer_note)}</p>
    </div>
    <div style="background:#050f19;padding:14px 28px;text-align:center;font-size:11.5px;color:#6e90a8;border-top:1px solid #16314a;">
      Gloss Harbor Detail Co. &bull; Cleaner Rides &middot; Better Views &bull; @glossharborco
    </div>
  </div>
</body>
</html>"""


def normalize_us_phone(phone: str) -> str:
    digits = re.sub(r"\D+", "", phone or "")
    if len(digits) == 10:
        return f"+1{digits}"
    if len(digits) == 11 and digits.startswith("1"):
        return f"+{digits}"
    return phone.strip()


def send_email(recipient: str, subject: str, body: str, html_body: str = "") -> Tuple[str, str, str]:
    resend_key = os.environ.get("RESEND_API_KEY", "").strip()
    from_email = os.environ.get("EMAIL_FROM", "").strip() or os.environ.get("SMTP_USER", "").strip()

    if resend_key and from_email:
        data_dict: Dict[str, Any] = {"from": from_email, "to": [recipient], "subject": subject, "text": body}
        if html_body:
            data_dict["html"] = html_body
        payload = json.dumps(data_dict).encode("utf-8")
        req = urllib.request.Request(
            "https://api.resend.com/emails",
            data=payload,
            headers={"Authorization": f"Bearer {resend_key}", "Content-Type": "application/json"},
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=12) as resp:
                if 200 <= resp.status < 300:
                    return "resend", "sent", ""
                return "resend", "failed", f"HTTP {resp.status}"
        except Exception as exc:
            return "resend", "failed", str(exc)

    smtp_host = os.environ.get("SMTP_HOST", "").strip()
    smtp_port = int(os.environ.get("SMTP_PORT", "587") or "587")
    smtp_user = os.environ.get("SMTP_USER", "").strip()
    smtp_pass = os.environ.get("SMTP_PASS", "").strip()

    if smtp_host and smtp_user and smtp_pass:
        try:
            msg = EmailMessage()
            msg["From"] = from_email or smtp_user
            msg["To"] = recipient
            msg["Subject"] = subject
            msg.set_content(body)
            if html_body:
                msg.add_alternative(html_body, subtype="html")
            with smtplib.SMTP(smtp_host, smtp_port, timeout=12) as server:
                server.starttls()
                server.login(smtp_user, smtp_pass)
                server.send_message(msg)
            return "smtp", "sent", ""
        except Exception as exc:
            return "smtp", "failed", str(exc)

    return "simulated", "simulated", "Connect Gmail SMTP or Resend in .env to send live emails"


def send_sms(recipient: str, body: str) -> Tuple[str, str, str]:
    sid = os.environ.get("TWILIO_ACCOUNT_SID", "").strip()
    token = os.environ.get("TWILIO_AUTH_TOKEN", "").strip()
    from_num = os.environ.get("TWILIO_FROM_NUMBER", "").strip()
    to_num = normalize_us_phone(recipient)

    if sid and token and from_num:
        url = f"https://api.twilio.com/2010-04-01/Accounts/{sid}/Messages.json"
        data = urllib.parse.urlencode({"To": to_num, "From": from_num, "Body": body}).encode("utf-8")
        auth = base64.b64encode(f"{sid}:{token}".encode("utf-8")).decode("ascii")
        req = urllib.request.Request(
            url,
            data=data,
            headers={"Authorization": f"Basic {auth}", "Content-Type": "application/x-www-form-urlencoded"},
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=12) as resp:
                if 200 <= resp.status < 300:
                    return "twilio", "sent", ""
                return "twilio", "failed", f"HTTP {resp.status}"
        except urllib.error.HTTPError as err:
            return "twilio", "failed", err.read().decode("utf-8", errors="replace")[:300]
        except Exception as exc:
            return "twilio", "failed", str(exc)

    return "simulated", "simulated", "Connect Twilio in .env to send live SMS texts"


def notify_booking_confirmed(booking: Dict[str, Any], base_url: str = "") -> None:
    s = db.get_all_settings()
    biz = s["business_name"]
    owner_phone = s["owner_phone"]
    owner_email = s["owner_email"]

    addons_txt = ", ".join(booking.get("addon_labels") or []) or "None"
    deposit_note = (
        f"Deposit received: ${booking['deposit_amount']} (100% credited toward your final detail total)."
        if booking["deposit_amount"] > 0 and booking["deposit_status"] in ("paid", "demo_paid")
        else "No deposit charged — pay upon completion."
    )

    promo_line = (
        f"Promo Applied: {booking['promo_code']} (-${booking['discount_amount']})\n"
        if booking.get("promo_code") and booking.get("discount_amount", 0) > 0
        else ""
    )
    cust_subject = f"Confirmed: {biz} — {booking['day_name']}, {booking['job_date']} ({booking['slot_label']})"
    cust_email_body = (
        f"Hi {booking['customer_name']},\n\n"
        f"Your mobile auto detail is confirmed!\n\n"
        f"Booking Ref: {booking['reference']}\n"
        f"Date: {booking['day_name']}, {booking['job_date']}\n"
        f"Arrival Window: {booking['slot_label']}\n"
        f"Vehicle: {booking['vehicle_info']} ({booking['vehicle_size_label']})\n"
        f"Package: {booking['package_label']}\n"
        f"Add-Ons: {addons_txt}\n"
        f"{promo_line}"
        f"Estimated Total: ${booking['estimated_total']}\n"
        f"Driveway Address: {booking['address_street']}, {booking['address_city']}, MI {booking['address_zip']}\n"
        f"{deposit_note}\n\n"
        f"We'll text you when we're on our way. Need to reschedule? Visit {base_url or s['website_url']} or call/text {owner_phone}.\n"
        f"See our latest work on Instagram: {s['instagram_handle']}\n\n"
        f"- {biz} (Cleaner Rides · Better Views)"
    )
    cust_rows = [
        ("Reference", booking["reference"]),
        ("Weekend Date", f"{booking['day_name']}, {booking['job_date']}"),
        ("Arrival Window", booking["slot_label"]),
        ("Vehicle", f"{booking['vehicle_info']} ({booking['vehicle_size_label']})"),
        ("Package", booking["package_label"]),
        ("Add-Ons", addons_txt),
        ("Driveway Address", f"{booking['address_street']}, {booking['address_city']}, MI {booking['address_zip']}"),
        ("Estimated Total", f"${booking['estimated_total']}"),
    ]
    if booking.get("promo_code") and booking.get("discount_amount", 0) > 0:
        cust_rows.insert(-1, ("Promo Credit", f"{booking['promo_code']} (-${booking['discount_amount']})"))
    ics_url = f"{base_url}/api/bookings/{booking['reference']}/ics" if base_url else None
    cust_html = render_branded_email_html(
        title="Your Weekend Detail Is Confirmed",
        intro=f"Hi {booking['customer_name']}, thank you for booking with {biz}. Your driveway arrival window is officially locked in.",
        rows=cust_rows,
        footer_note=f"{deposit_note} Need to reschedule or add notes? Call or text {owner_phone}.",
        cta_label="Add to Calendar (.ics)" if ics_url else None,
        cta_url=ics_url,
    )
    prov, st, err = send_email(booking["customer_email"], cust_subject, cust_email_body, html_body=cust_html)
    db.log_notification(
        booking["id"], "email", booking["customer_email"], "customer",
        "booking_confirmed", cust_subject, cust_email_body, prov, st, err
    )

    if booking.get("sms_opt_in", True):
        cust_sms = (
            f"{biz}: Confirmed for {booking['day_name']} {booking['job_date']} ({booking['slot_label']}) — "
            f"{booking['package_label']} on your {booking['vehicle_info']}. Est: ${booking['estimated_total']}. "
            f"Ref: {booking['reference']}. Questions? Call/text {owner_phone}."
        )
        prov, st, err = send_sms(booking["customer_phone"], cust_sms)
        db.log_notification(
            booking["id"], "sms", booking["customer_phone"], "customer",
            "booking_confirmed", "", cust_sms, prov, st, err
        )

    photo_count = len(booking.get("photos", []))
    owner_subject = (
        f"NEW DETAIL BOOKED: {booking['day_name']} {booking['job_date']} @ {booking['slot_label']} - "
        f"{booking['vehicle_info']} ({booking['address_city']})"
    )
    admin_link = f"{base_url}/admin" if base_url else "/admin"
    owner_body = (
        f"New weekend detail booked!\n\n"
        f"When: {booking['day_name']}, {booking['job_date']} | {booking['slot_label']}\n"
        f"Customer: {booking['customer_name']} ({booking['customer_phone']})\n"
        f"Address: {booking['address_street']}, {booking['address_city']}, MI {booking['address_zip']}\n"
        f"Vehicle: {booking['vehicle_info']} ({booking['vehicle_size_label']})\n"
        f"Package: {booking['package_label']} | Add-ons: {addons_txt}\n"
        f"Est Total: ${booking['estimated_total']} | Deposit: ${booking['deposit_amount']} ({booking['deposit_status']})\n"
        f"Photos: {photo_count} | Source: {booking['lead_source']}\n"
        f"Notes: {booking.get('condition_notes') or 'None'}\n\n"
        f"Open schedule dashboard: {admin_link}"
    )
    prov, st, err = send_email(owner_email, owner_subject, owner_body)
    db.log_notification(
        booking["id"], "email", owner_email, "owner",
        "owner_alert", owner_subject, owner_body, prov, st, err
    )

    owner_sms = (
        f"NEW DETAIL ({booking['day_name']} {booking['job_date']} {booking['slot_label']}): "
        f"{booking['customer_name']} in {booking['address_city']} — {booking['vehicle_info']} "
        f"({booking['package_label']}, ${booking['estimated_total']} est). Source: {booking['lead_source']}."
    )
    prov, st, err = send_sms(owner_phone, owner_sms)
    db.log_notification(
        booking["id"], "sms", owner_phone, "owner",
        "owner_alert", "", owner_sms, prov, st, err
    )


def notify_en_route(booking: Dict[str, Any]) -> None:
    s = db.get_all_settings()
    biz = s["business_name"]
    owner_phone = s["owner_phone"]
    msg = (
        f"{biz}: We're on our way to {booking['address_street']} for your {booking['slot_label']} "
        f"{booking['package_label']} on your {booking['vehicle_info']}! Call/text {owner_phone} if you need anything."
    )
    if booking.get("sms_opt_in", True):
        prov, st, err = send_sms(booking["customer_phone"], msg)
        db.log_notification(booking["id"], "sms", booking["customer_phone"], "customer", "en_route", "", msg, prov, st, err)
    prov, st, err = send_email(booking["customer_email"], f"On Our Way! - {biz}", msg)
    db.log_notification(booking["id"], "email", booking["customer_email"], "customer", "en_route", f"On Our Way! - {biz}", msg, prov, st, err)


def send_24h_reminder(booking: Dict[str, Any]) -> None:
    s = db.get_all_settings()
    biz = s["business_name"]
    owner_phone = s["owner_phone"]
    msg = (
        f"Reminder from {biz}: We're scheduled for {booking['day_name']} {booking['job_date']} "
        f"({booking['slot_label']}) at {booking['address_street']} for your {booking['vehicle_info']}. "
        f"Please remove personal valuables from the cabin before we arrive. Call/text {owner_phone} with any changes."
    )
    if booking.get("sms_opt_in", True):
        prov, st, err = send_sms(booking["customer_phone"], msg)
        db.log_notification(booking["id"], "sms", booking["customer_phone"], "customer", "reminder_24h", "", msg, prov, st, err)
    subj = f"Reminder: Mobile Detail on {booking['day_name']} ({booking['slot_label']})"
    rem_html = render_branded_email_html(
        title="Tomorrow's Driveway Detail Reminder",
        intro=f"Hi {booking['customer_name']}, just a quick heads-up that Gloss Harbor Detail Co. is coming to your driveway soon.",
        rows=[
            ("Reference", booking["reference"]),
            ("Date & Window", f"{booking['day_name']}, {booking['job_date']} ({booking['slot_label']})"),
            ("Vehicle", booking["vehicle_info"]),
            ("Address", f"{booking['address_street']}, {booking['address_city']}, MI {booking['address_zip']}"),
        ],
        footer_note=f"Please remove personal valuables from the cabin before arrival. Call/text {owner_phone} with any changes.",
    )
    prov, st, err = send_email(booking["customer_email"], subj, msg, html_body=rem_html)
    db.log_notification(booking["id"], "email", booking["customer_email"], "customer", "reminder_24h", subj, msg, prov, st, err)
    db.update_booking(booking["id"], {"reminder_sent_at": datetime.now().isoformat(timespec="seconds")})


def notify_booking_rescheduled(booking: Dict[str, Any], old_date: str, old_slot: str, base_url: str = "") -> None:
    s = db.get_all_settings()
    biz = s["business_name"]
    owner_phone = s["owner_phone"]
    owner_email = s["owner_email"]
    msg = (
        f"{biz}: Your appointment ({booking['reference']}) has been moved from {old_date} ({old_slot}) "
        f"to {booking['day_name']}, {booking['job_date']} ({booking['slot_label']}). "
        f"Questions? Call/text {owner_phone}."
    )
    subj = f"Rescheduled: {biz} — {booking['day_name']}, {booking['job_date']} ({booking['slot_label']})"
    html_body = render_branded_email_html(
        title="Appointment Rescheduled",
        intro=f"Hi {booking['customer_name']}, your weekend detail has been moved to your new arrival window.",
        rows=[
            ("Reference", booking["reference"]),
            ("Previous Slot", f"{old_date} ({old_slot})"),
            ("New Weekend Date", f"{booking['day_name']}, {booking['job_date']}"),
            ("New Window", booking["slot_label"]),
            ("Vehicle", booking["vehicle_info"]),
        ],
        footer_note=f"Your deposit remains 100% credited to your detail. Need anything else? Call/text {owner_phone}.",
        cta_label="Updated Calendar Invite (.ics)" if base_url else None,
        cta_url=f"{base_url}/api/bookings/{booking['reference']}/ics" if base_url else None,
    )
    prov, st, err = send_email(booking["customer_email"], subj, msg, html_body=html_body)
    db.log_notification(booking["id"], "email", booking["customer_email"], "customer", "rescheduled", subj, msg, prov, st, err)
    if booking.get("sms_opt_in", True):
        prov, st, err = send_sms(booking["customer_phone"], msg)
        db.log_notification(booking["id"], "sms", booking["customer_phone"], "customer", "rescheduled", "", msg, prov, st, err)
    owner_msg = (
        f"RESCHEDULED ({booking['reference']}): {booking['customer_name']} moved {booking['vehicle_info']} "
        f"from {old_date} ({old_slot}) -> {booking['day_name']} {booking['job_date']} ({booking['slot_label']})."
    )
    prov, st, err = send_sms(owner_phone, owner_msg)
    db.log_notification(booking["id"], "sms", owner_phone, "owner", "rescheduled", "", owner_msg, prov, st, err)
    prov, st, err = send_email(owner_email, f"Rescheduled: {booking['customer_name']} ({booking['reference']})", owner_msg)
    db.log_notification(booking["id"], "email", owner_email, "owner", "rescheduled", f"Rescheduled: {booking['customer_name']}", owner_msg, prov, st, err)


def notify_booking_cancelled(booking: Dict[str, Any], by_customer: bool = False) -> None:
    s = db.get_all_settings()
    biz = s["business_name"]
    owner_phone = s["owner_phone"]
    owner_email = s["owner_email"]
    actor = "customer self-service" if by_customer else "owner"
    cust_msg = (
        f"{biz}: Your appointment ({booking['reference']}) for {booking['day_name']}, {booking['job_date']} "
        f"({booking['slot_label']}) has been cancelled. Whenever you're ready to rebook, visit {s['website_url']} or call/text {owner_phone}."
    )
    prov, st, err = send_email(booking["customer_email"], f"Cancelled: {biz} ({booking['reference']})", cust_msg)
    db.log_notification(booking["id"], "email", booking["customer_email"], "customer", "cancelled", f"Cancelled: {biz}", cust_msg, prov, st, err)
    if booking.get("sms_opt_in", True):
        prov, st, err = send_sms(booking["customer_phone"], cust_msg)
        db.log_notification(booking["id"], "sms", booking["customer_phone"], "customer", "cancelled", "", cust_msg, prov, st, err)
    if by_customer:
        owner_msg = f"CANCELLED ({actor}): {booking['customer_name']} freed {booking['day_name']} {booking['job_date']} ({booking['slot_label']}) [{booking['reference']}]."
        prov, st, err = send_sms(owner_phone, owner_msg)
        db.log_notification(booking["id"], "sms", owner_phone, "owner", "cancelled", "", owner_msg, prov, st, err)
        prov, st, err = send_email(owner_email, f"Slot Freed: {booking['reference']}", owner_msg)
        db.log_notification(booking["id"], "email", owner_email, "owner", "cancelled", f"Slot Freed: {booking['reference']}", owner_msg, prov, st, err)


def notify_detail_completed(booking: Dict[str, Any]) -> None:
    s = db.get_all_settings()
    biz = s["business_name"]
    review_url = s.get("google_review_url") or s["instagram_url"]
    first_name = (booking.get("customer_name") or "there").split(" ")[0]
    sms_body = (
        f"Thanks for trusting {biz} with your {booking['vehicle_info']}, {first_name}! "
        f"Loved the gloss? Share a quick review or tag @glossharborco: {review_url} — "
        f"plus give neighbors code NEIGHBOR20 for $20 off their first detail!"
    )
    subj = f"Thank You From {biz} — Enjoy Your Freshly Detailed Ride!"
    email_html = render_branded_email_html(
        title="Enjoy The Gloss!",
        intro=f"Hi {first_name}, thank you for letting {biz} care for your {booking['vehicle_info']} today. We take pride in every finish we leave in Milford.",
        rows=[
            ("Vehicle Detailed", booking["vehicle_info"]),
            ("Package", booking["package_label"]),
            ("Final Total", f"${booking['final_price'] if booking.get('final_price') is not None else booking['estimated_total']}"),
            ("Share & Save $20", "Give neighbors code NEIGHBOR20 for $20 off"),
        ],
        footer_note="If anything at all needs a touch-up, reply or text (248) 520-8838 directly. See you next season!",
        cta_label="Leave a Quick Review / Tag @glossharborco",
        cta_url=review_url,
    )
    prov, st, err = send_email(booking["customer_email"], subj, sms_body, html_body=email_html)
    db.log_notification(booking["id"], "email", booking["customer_email"], "customer", "review_request", subj, sms_body, prov, st, err)
    if booking.get("sms_opt_in", True):
        prov, st, err = send_sms(booking["customer_phone"], sms_body)
        db.log_notification(booking["id"], "sms", booking["customer_phone"], "customer", "review_request", "", sms_body, prov, st, err)
    db.update_booking(booking["id"], {"review_sent_at": datetime.now().isoformat(timespec="seconds")})


def notify_gift_card_issued(gc: Dict[str, Any], base_url: str = "") -> None:
    s = db.get_all_settings()
    biz = s["business_name"]
    owner_email = s["owner_email"]
    redeem_url = f"{base_url}/?src=gift_card&promo={gc['code']}" if base_url else s["website_url"]
    subj = f"Your ${gc['initial_amount']} {biz} Digital Gift Certificate ({gc['code']})"
    note_line = f'Personal Note: "{gc["message"]}"\n' if gc.get("message") else ""
    body = (
        f"Hi {gc['buyer_name']},\n\n"
        f"Your {biz} Digital Gift Certificate for {gc['recipient_name']} is ready!\n\n"
        f"Gift Code: {gc['code']}\n"
        f"Amount: ${gc['initial_amount']}\n"
        f"{note_line}"
        f"Redeem anytime for weekend mobile detailing in Milford & Oakland County:\n{redeem_url}\n\n"
        f"- {biz} ({s['owner_phone']})"
    )
    rows = [
        ("Gift Certificate Code", gc["code"]),
        ("Value", f"${gc['initial_amount']}"),
        ("For", gc["recipient_name"]),
        ("From", gc["buyer_name"]),
    ]
    if gc.get("message"):
        rows.append(("Personal Note", gc["message"]))
    html_body = render_branded_email_html(
        title=f"${gc['initial_amount']} Digital Gift Certificate",
        intro=f"A weekend mobile auto detail delivered straight to the driveway — ready to redeem online anytime.",
        rows=rows,
        footer_note=f"Enter code {gc['code']} at checkout (Step 4) to apply the full gift balance automatically.",
        cta_label="Redeem Weekend Detail Online",
        cta_url=redeem_url,
    )
    prov, st, err = send_email(gc["buyer_email"], subj, body, html_body=html_body)
    db.log_notification(None, "email", gc["buyer_email"], "customer", "gift_card", subj, body, prov, st, err)
    if gc.get("recipient_email") and gc["recipient_email"].lower() != gc["buyer_email"].lower():
        prov, st, err = send_email(gc["recipient_email"], f"{gc['buyer_name']} sent you a ${gc['initial_amount']} {biz} Gift Card!", body, html_body=html_body)
        db.log_notification(None, "email", gc["recipient_email"], "customer", "gift_card", subj, body, prov, st, err)
    owner_msg = f"NEW GIFT CARD ISSUED: {gc['code']} (${gc['initial_amount']}) bought by {gc['buyer_name']} for {gc['recipient_name']}."
    prov, st, err = send_email(owner_email, f"New Gift Card: ${gc['initial_amount']} ({gc['code']})", owner_msg)
    db.log_notification(None, "email", owner_email, "owner", "gift_card", "New Gift Card Issued", owner_msg, prov, st, err)


def notify_waitlist_joined(entry: Dict[str, Any]) -> None:
    s = db.get_all_settings()
    msg = (
        f"WAITLIST REQUEST: {entry['customer_name']} ({entry['customer_phone']}) wants "
        f"{entry['preferred_weekend']} for {entry.get('vehicle_info') or 'vehicle'}."
    )
    prov, st, err = send_sms(s["owner_phone"], msg)
    db.log_notification(None, "sms", s["owner_phone"], "owner", "waitlist", "", msg, prov, st, err)


def notify_club_inquiry(inq: Dict[str, Any]) -> None:
    s = db.get_all_settings()
    biz_part = f" ({inq['business_name']})" if inq.get("business_name") else ""
    msg = (
        f"HARBOR CLUB / FLEET LEAD: {inq['customer_name']}{biz_part} ({inq['customer_phone']}) in {inq['city']} — "
        f"{inq['plan_label']} ({inq['vehicle_count']} vehicle(s)). Notes: {inq.get('notes') or 'None'}"
    )
    prov, st, err = send_sms(s["owner_phone"], msg)
    db.log_notification(None, "sms", s["owner_phone"], "owner", "club_inquiry", "", msg, prov, st, err)
    prov, st, err = send_email(s["owner_email"], f"New Recurring Lead: {inq['plan_label']}", msg)
    db.log_notification(None, "email", s["owner_email"], "owner", "club_inquiry", f"New Recurring Lead: {inq['plan_label']}", msg, prov, st, err)


def run_reminder_sweep() -> int:
    due = db.get_bookings_needing_reminder()
    sent = 0
    for b in due:
        send_24h_reminder(b)
        sent += 1
    return sent


def start_reminder_worker(interval_seconds: int = 900) -> threading.Thread:
    def _loop() -> None:
        while True:
            try:
                run_reminder_sweep()
            except Exception:
                pass
            time.sleep(interval_seconds)

    t = threading.Thread(target=_loop, daemon=True, name="gh-reminder-worker")
    t.start()
    return t
