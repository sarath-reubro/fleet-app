# MSPV Transport: mobile app prototype

A clickable HTML prototype of the MSPV Transport mobile app, for the client demo and as the UI reference for the native Android and iOS builds. One app serves four roles: **Driver, Department Head, Production Manager and Management** (v1.1; employees are records without a login). There is no admin role in the app: administrators use the web panel.

It has no backend. It reads and writes the **same browser data as the admin panel** (`localStorage['fdms11_prototype_db']`), so a tap on the phone shows in the admin panel within about a second, and the reverse.

**v1.1 status R1:** the data and rules follow spec v1.1 (see `../DEMO_DATA_v3.2.md` and `DATA_CONTRACT.md`); department heads log in and use the v1.0 requester screens, a view-only Fleet and Me until R8 rebuilds the app screens. The text below describes v1.0 (S07) except where marked.

Built session by session from `Internal/Mobile_App_Prototype_Bible.md`. **Status S07 (v1.0).** Employees can see their transport and request a vehicle. Drivers can run staff runs and trips, capture proof of delivery, report delays and issues, enter odometer readings, use the trip sheet and work offline. Production managers can create and manage trips, review requests, check the fleet and chart, and release a driver from production. Management can review live operations, use the view-only Fleet and Daily chart, and open four reports.

## Open it
- From the file manager: open `app/index.html` in Chrome (the admin panel is `index.html` one folder up).
- Or serve the prototype folder: `cd FDMS_Prototype_v1.1 && python3 -m http.server 8080`, then
  - the phone: `http://localhost:8080/app/`
  - the admin panel: `http://localhost:8080/` (login `admin@fdms-demo.example` / `Demo@123`)

Open **`app/demo.html`** for the admin and two phones in one Chrome window. The online version is `http://localhost:8080/app/demo.html`. The unpacked `file://` version can be opened directly in desktop Chrome. HTTP is the recommended route for consistent browser storage and home-screen metadata. Use a single origin throughout the demo, including the same hostname and port.

Follow [Part B of the client demo script](../DEMO_SCRIPT.md#part-b-the-mobile-app-about-15-min). Each phone picker lists active seed users by app role. Phone A uses `?slot=a` and Phone B `?slot=b`. An individual app tab defaults to `main`. Each slot has its own session, offline switch and outbox. The shared read-only clock follows **admin → Prototype tools**. Reset restores the sample clock and records and signs the phones out. The two Offline buttons above the phones are presenter controls.

**On a desktop** (wider than 700 px) the app runs inside a phone frame (393 × 852) with the **presenter panel** on the right. **On a real phone** it runs full screen with no panel. Add `?presenter=1` to show a button that opens the panel as a drawer.

## Presenter panel
- **Log in as:** the demo personas, grouped by role (one click, no password), then "All users…" with search. The note under each name is computed from the live data.
- **Demo clock:** read-only here. Change it in the admin panel → Prototype tools.
- **Open admin panel**, **Component catalog** (`#/catalog`).
- **Reset to the sample data** (tap twice): restores the seed, logs every phone out and clears the offline outbox.
- **Offline** (S04): this phone goes offline (airplane in the status bar, a grey bar). Driver taps are saved on the phone with their time and marked "Waiting to send"; the admin sees nothing until the switch goes off, then everything arrives with the original times. Tap the grey bar to see what is waiting.
- **Foldable** switches between the 393 × 852 phone and a 720 × 860 unfolded frame. The switch survives reloads in the same app slot, like Offline. At 600 px of app width, Home uses two columns and Trips, PM Requests, Fleet, Daily chart and Alerts keep the list next to the selected detail.

## Logging in
- **Email + password** on the login screen. Every app user's password is `Demo@123` until they change it in the app (Me → Change password, or Forgot password). Examples (v1.1): `shaji@mspv.example`, `priya@mspv.example`. Employees cannot log in ("This account has no app access").
- **Forgot password:** the code is shown in a yellow "Demo code" note (no email is sent).
- **5 wrong passwords lock the account** for the rest of the day, as in the admin panel. Unlock it in the admin panel → Users → Actions → Unlock account, or Reset.
- A user with `must_change_password` (e.g. created in the admin's Users page) must choose a password first.
- The presenter panel's persona buttons skip the form.

## Personas (v1.1, seed 3.2.0)
| Persona | User | Role |
|---|---|---|
| Sreejith P.C. | USR-125 / DRV-004 | Driver, permanent, 06:30–15:30 |
| Joshy | USR-126 / DRV-005 | Driver, permanent, 10:30–19:30 |
| Anandu V.S. | USR-123 / DRV-002 | Driver, part-time, 12:30–21:30 |
| Sreejith K.V., Mansoor | USR-122, USR-124 | Drivers, part-time, 05:00–14:00 |
| Shaji Thomas, Liju Joseph | USR-128, USR-129 | Department heads, Store (stories 1–4) |
| Priya Menon | USR-130 | Department head, Accounts (stories 1, 5) |
| Suresh Babu | USR-136 | Department head, Production (story 8; REQ-0029, REQ-0031) |
| Arun Kumar, Nikhil Raj, Ramesh Pillai | USR-131, 132, 134 | Department heads, Design, IT, Logistics (REQ-0030) |
| Anil | USR-119 | Production manager |
| Jayesh M. | USR-118 | Production manager |
| Benzine Sylvester | USR-120 | Management |
| Srinivas | USR-121 | Management |

## Tabs per role
Permissions from admin **Settings → Roles & permissions** decide the optional tabs, live.

| Role | Tabs | Home |
|---|---|---|
| Department Head (v1.1) | Home · Requests (`request_vehicle`) · Fleet (`view_fleet_board`, view only) · Me | `#/home` |
| Driver | Today · Trips · Vehicle (`driver_functions`) · Me | `#/driver/today` |
| Production manager | Home · Trips · Requests (`approve_requests` or `request_vehicle`) · Fleet (`view_fleet_board`) · Me | `#/pm/home` |
| Management | Home · Fleet (`view_fleet_board`) · Reports (`view_reports`) · Me | `#/mgmt/home` |

## Routes
| Route | Screen | Status |
|---|---|---|
| `#/login` | A01 Login | done |
| `#/forgot`, `#/forgot/code`, `#/forgot/new` | A02–A04 Forgot password | done |
| `#/change-password` (`?forced=1`) | A08 Change password / A05 forced change | done |
| `#/alerts` | A06 Alerts (bell) + simulated push banner and emergency alert | done |
| `#/me` | A07 Me | done |
| `#/home` | E01 Employee home | done |
| `#/my-transport` | A09 My transport + A10 Not travelling sheet | done |
| `#/requests` (`?seg=pending\|approved\|past`) | A12 My requests | done |
| `#/requests/new` (`?type=TYP-…`) | A11 Request a vehicle | done |
| `#/requests/:id` | A13 Request detail (driver, vehicle, Share with guest, cancel) | done |
| `#/driver/today` | D01 Driver Today: duty card (on duty / off duty until / on call), the Now card and the fixed big action, Not started yet, Up next, Done today, tomorrow | done |
| `#/driver/trips` (`?seg=today\|tomorrow\|later\|done`) | D02 Trips: runs and trip sheets mixed, by time | done |
| `#/driver/run/:id` | D03 Run: stops with planned/actual times and the names at each stop, hand-over note, Start → Reached each stop in order, delay, flag | done |
| `#/driver/trip/:id` | D04 Trip: category, emergency banner, passengers or goods, contact and requester (call), flight, instructions, the route with pick-ups and jobs, Waiting / Returning, proof of delivery, Finish, delay, flag | done |
| (sheets) | D05 Delay, D06 Proof of delivery, D07 Flag a problem; D08 the emergency alert (`js/core/push.js`) | done |
| `#/driver/vehicle` (`?v=VEH-…`) | D09 Vehicle: today's vehicles (and the assigned ones), photo, plate, class, seats / load, motorable, today's duties on it, Report an issue, the odometer today, open issues, service due, documents and the driving licence with expiry | done |
| `#/issue/new` (`?vehicle=VEH-…`) | D10 Report an issue (driver and production manager): kind, what is wrong, can it be driven, how serious, details, up to 3 photos, odometer; Not motorable asks "Take DXB 10002 off the road?" | done |
| (sheet) | D11 Odometer: start of day (asked before the first Start of the day on a vehicle) and end of day (Vehicle tab), optional dashboard photo, 600 km check | done |
| (card on Today + sheet) | D12 On-call: "On call tonight 18:00–06:00 · Available", I am not available (reason) / I am available again | done |
| `#/driver/sheet` (`?date=`) | D13 Daily trip sheet: the admin's columns, a week back to tomorrow, Print / PDF (A4), Share | done |
| `#/driver/hours` | D14 My hours (under Me): today and this week, driving, production (part-time) or free in duty hours, overtime | done |
| `#/pm/home` | P01 Live counts, Needs attention and quick actions | done |
| `#/pm/trips` (`?date=&status=`), `#/pm/trip/:id` | P02–P03 Trips, progress and POD, reassign and cancel | done |
| `#/pm/trips/new` (`?step=`) | P04 Category, details, schedule, vehicle and driver, review | done |
| `#/pm/requests` (`?seg=mine`), `#/pm/request/:id` | P05–P06 To approve, My requests, approval and rejection sheets | done |
| `#/fleet/vehicles`, `#/fleet/drivers` | P07–P08 Live fleet status. PMs can open issue links and release part-time drivers. Management has view-only access. | done |
| `#/fleet/chart` (`?date=`) | P09 Daily chart, stop manifests and absences. Print / PDF and Share are available to PMs and permitted drivers. | done |
| (sheet) | P10 Release from production | done |
| `#/mgmt/home` | M01 Live dashboard, completed runs and punctuality, issue and document counts, weekly summary schedule | done |
| `#/reports` | M03 Reports | done |
| `#/reports/utilisation`, `#/reports/punctuality`, `#/reports/driver-activity`, `#/reports/trip-types` (`?from=&to=`) | M04–M07 Vehicle utilisation, punctuality, driver hours and trips by category | done |
| `#/catalog` | X02 Component catalog | done (presenter only) |

## Foldable, offline and home screen

- Turn on **Foldable** in the presenter panel. A 720 × 860 frame keeps lists beside details in Driver Trips, PM Trips and Requests, Fleet, Daily chart and Alerts. The side-by-side demo uses two fixed phone viewports. For the unfolded layout, open the standalone app.
- **Offline** simulates losing the connection. Driver actions appear on the phone, wait in the outbox and go to admin in order when the switch goes off. The demo clock and office changes still reach the phone during simulation. Reset discards queued updates.
- On a phone, open the hosted **`/app/`** URL. Use Safari's Share menu or Chrome's menu and choose **Add to Home Screen** (wording varies by device). The app supplies a standalone manifest on HTTP(S), 192 and 512 px PNGs and a 180 px Apple touch icon. Keep the site reachable. There is no service worker. A real phone install is **not verified**.
- Native date and time pickers follow the device and browser locale. Use **English (United Kingdom)** in the demo laptop and Chrome language settings for UK dates and 24-hour time. Rehearse once on that laptop. The app's displayed dates and times use Part 2.10 formatting.

## Known limits

- Data, passwords and simulated notifications stay in the browser. Each browser, profile and origin has its own demo. Tablets and phones on another browser can run their own copy of the sample.
- The admin's Users → Reset password simulates a notification. Use the app's Forgot password flow to change an app password. Admin rejection updates the request status. A PM rejecting from the phone also sends a requester alert.
- An on-call availability change alerts the office and PMs. The office still needs to arrange coverage in the admin.
- Photo capture, the native share sheet and installation depend on the device. Desktop can use file selection, print to PDF and the WhatsApp share text. Maps links require saved coordinates.

## Code
- `index.html`: the phone frame, presenter panel and script order (bible Part 2.2). It loads `../data/seed-data.js` and the shared `../services/*.js`, never the admin's `authentication-service.js`, `assets/js/app.js`, `components/` or `pages/`.
- `css/app.css`: design tokens and every component (bible Part 3).
- `js/core/auth-shim.js`: the app session (`sessionStorage['fdms11_app_session:<slot>']`, slot from `?slot=`, default `main`) and an `AuthService` stand-in so logs name the app user.
- `js/core/session.js`: `AppSession.user()`, `loginAs()` (presenter), `loginWithPassword()` (form), `logout()`.
- `js/core/offline.js` (S04): the Offline switch, the outbox (`localStorage['fdms11_app_outbox:<slot>']`), "Waiting to send", sending in order when back online.
- `js/core/push.js`: simulated push. A new delivery for the logged-in user shows a banner (emergency: full-screen alert); a tap opens the related screen.
- `js/core/router.js`: `App.route(pattern, {title, tab, roles, perm, header, screen, render, mount})`, the role guard, tabs per role, back stack, scroll restore, re-render on data change, and the "Updated, tap to refresh" pill.
- `js/core/ui.js`: the component kit (`UI.*`).
- `js/core/presenter.js`, `js/core/boot.js`.
- `js/screens/`: `shared.js` (login, forgot/change password, alerts, Me), `employee.js` (home), `transport.js` (My transport, not travelling), `requests.js` (request a vehicle, my requests, detail), `driver.js` (D01–D07), `vehicle.js` (D09–D11), `driver-day.js` (D12–D14), `pm.js` (P01–P03, P05–P06), `pm-trip-form.js` (P04), `fleet.js` (P07–P10), `management.js` and `report-data.js` (M01–M07), `catalog.js`.
- `../services/field-service.js`: every app action that writes data goes through `FieldService` (see `DATA_CONTRACT.md`).
- `assets/fonts/`: Inter 400–800 (SIL OFL, `OFL.txt`). `assets/img/login-truck.png`: the designer's illustration.

## Checks

From the workspace root, run the browser checks one at a time. Each flow starts with a fresh Chrome profile.

```bash
node Deliverables/.app-verify/verify.mjs app --session S07
node Deliverables/.app-verify/verify.mjs app --session S07 --foldable
node Deliverables/.app-verify/verify.mjs admin --session S07
for flow in Deliverables/.app-verify/flows/s07-*.mjs; do node "$flow" || exit; done
for flow in Deliverables/.app-verify/flows/s0[1-6]-*.mjs; do node "$flow" || exit; done
```

Use `--root <unpacked-folder>` to sweep an extracted prototype. Add `--no-shots` for reports only or `--persona USR-126` for one app persona. The demo flow starts a Python static server on a free local port, then checks desktop Chrome over HTTP and from disk. S07 screenshots and reports are under `Internal/mobile-shots/`. The workspace test tools and evidence are outside the distribution.
