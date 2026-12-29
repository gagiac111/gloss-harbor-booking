from datetime import datetime
from typing import Any, Dict, List

import db


def _ics_escape(text: str) -> str:
    return (
        (text or "")
        .replace("\\", "\\\\")
        .replace(";", "\\;")
        .replace(",", "\\,")
        .replace("\r\n", "\\n")
        .replace("\n", "\\n")
    )


def _slot_datetimes(booking: Dict[str, Any], slot_map: Dict[str, Dict[str, Any]]) -> tuple[str, str]:
    slot = slot_map.get(booking["slot_id"], {"start_hour": 8, "start_min": 0, "end_hour": 11, "end_min": 0})
    ymd = booking["job_date"].replace("-", "")
    dt_start = f"{ymd}T{slot['start_hour']:02d}{slot['start_min']:02d}00"
    dt_end = f"{ymd}T{slot['end_hour']:02d}{slot['end_min']:02d}00"
    return dt_start, dt_end


def build_ics_for_bookings(bookings: List[Dict[str, Any]], cal_name: str = "Gloss Harbor Detail Schedule") -> str:
    settings = db.get_all_settings()
    slot_map = {s["id"]: s for s in settings["time_slots_parsed"]}
    stamp = datetime.utcnow().strftime("%Y%m%dT%H%M%SZ")

    lines = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//Gloss Harbor Detail Co//Weekend Booking System//EN",
        "CALSCALE:GREGORIAN",
        f"X-WR-CALNAME:{_ics_escape(cal_name)}",
        "X-WR-TIMEZONE:America/Detroit",
    ]

    for b in bookings:
        if b.get("status") == "cancelled":
            continue
        dt_start, dt_end = _slot_datetimes(b, slot_map)
        location = f"{b['address_street']}, {b['address_city']}, MI {b['address_zip']}"
        second_v = b.get("second_vehicle_info") or ""
        summary = (
            f"2-Car Detail: {b['vehicle_info']} + {second_v} ({b['customer_name']})"
            if second_v
            else f"Detail: {b['vehicle_info']} — {b['package_label']} ({b['customer_name']})"
        )
        addons = ", ".join(b.get("addon_labels") or []) or "None"
        second_line = (
            f"2nd Vehicle: {second_v} — {b.get('second_package_label', '')} (-${b.get('bundle_discount', 25)} Bundle)\n"
            if second_v
            else ""
        )
        desc = (
            f"Ref: {b['reference']}\n"
            f"Phone: {b['customer_phone']}\n"
            f"Email: {b['customer_email']}\n"
            f"Vehicle: {b['vehicle_info']} ({b['vehicle_size_label']})\n"
            f"Package: {b['package_label']} | Add-ons: {addons}\n"
            f"{second_line}"
            f"Est Total: ${b['estimated_total']}\n"
            f"Deposit: ${b['deposit_amount']} ({b['deposit_status']})\n"
            f"Condition Notes: {b.get('condition_notes', '')}\n"
            f"Driveway Access: {b.get('access_notes', '')}\n"
            f"Source: {b.get('lead_source', 'direct')}"
        )
        lines.extend(
            [
                "BEGIN:VEVENT",
                f"UID:{b['reference']}@glossharborco.com",
                f"DTSTAMP:{stamp}",
                f"DTSTART;TZID=America/Detroit:{dt_start}",
                f"DTEND;TZID=America/Detroit:{dt_end}",
                f"SUMMARY:{_ics_escape(summary)}",
                f"LOCATION:{_ics_escape(location)}",
                f"DESCRIPTION:{_ics_escape(desc)}",
                "END:VEVENT",
            ]
        )

    lines.append("END:VCALENDAR")
    return "\r\n".join(lines) + "\r\n"
