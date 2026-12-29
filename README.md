# Gloss Harbor Detail Co. — Automated Weekend Booking & Owner Dashboard

Brand-matched to **glossharborco.com** (`#0c2338` deep navy, `#3a8fb7` harbor blue, `#b8ddeb` ice blue) and **@glossharborco**.

## Features
- **Weekends-Only Live Time Slots:** 3 Saturday & Sunday detailing windows (`8:00 AM–11:00 AM`, `11:30 AM–2:30 PM`, `3:00 PM–6:00 PM`) with automatic double-booking lock.
- **Instant Vehicle & Package Calculator:**
  - Sizes: *Coupe/Sedan*, *Midsize SUV (+$25)*, *Full-Size Truck / 3-Row SUV (+$50)*
  - Packages: *Exterior Detail ($129)*, *Interior Refresh ($149)*, *Full Harbor Detail ($249)*, *The Harbor Signature ($349 — Clay Bar & Heavy Stain automatically included free!)*
  - Add-Ons: *Clay Bar*, *Pet Hair*, *Heavy Stain / Winter Salt*
- **Vehicle Photo Uploads** (up to 5 photos auto-resized on mobile).
- **Booking Deposit (No-Show Protection):** Live Stripe Checkout support + built-in Test Deposit Mode locally + toggleable `$0` deposit in `/admin`.
- **Automated Confirmations & Reminders:** Instant Customer Email/SMS, Instant Owner New-Booking Alert, automatic 24-hour reminder sweep, and one-click **"On My Way"** text button.
- **Owner Weekend Dashboard (`/admin`, PIN set via `ADMIN_PIN`):** View who booked, day/time, vehicle, package, photos, Google Maps directions, block/unblock slots, track revenue & lead sources (`ig_bio`, `ig_ad`, `wix_site`), and sync to iPhone/Google Calendar via `.ics`.

## Run Locally on Windows
Set `ADMIN_PIN` to a private value in your environment before starting.
Double-click `start.bat` or run:
```powershell
& "C:\Users\gagia\AppData\Local\Programs\Python\Python312\python.exe" app.py
```
- **Booking Page:** `http://127.0.0.1:8080/`
- **Owner Schedule Dashboard:** `http://127.0.0.1:8080/admin` (PIN set via `ADMIN_PIN`)

## Connect to `glossharborco.com` (Wix) & `@glossharborco`
1. Deploy this folder to **Railway.app** (~$5/mo with a persistent volume at `/app/data`) or **Render.com** (`render.yaml`).
2. Optionally map a custom subdomain like `book.glossharborco.com` (free CNAME record in your Wix DNS settings!).
3. In Wix Editor: point every **`Book Your Detail`** / **`Book Now`** button to `https://book.glossharborco.com/?src=wix_site` (and fix the header phone button to `tel:+12485208838`!).
4. In Instagram (`@glossharborco`): set your bio link or DM quick reply to `https://book.glossharborco.com/?src=ig_bio`.
