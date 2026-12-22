# MSPV Transport: mobile app prototype

A clickable HTML prototype of the MSPV Transport mobile app, for the client demo and as the UI reference for the native Android and iOS builds. One app serves four roles: **Driver, Department Head, Production Manager and Management** (v1.1; employees are records without a login). There is no admin role in the app: administrators use the web panel.

It has no backend. It reads and writes the **same browser data as the admin panel** (`localStorage['fdms11_prototype_db']`), so a tap on the phone shows in the admin panel within about a second, and the reverse.

**Status v1.1 (R8, checked in R9).** The app follows the final spec v1.1 (spec 13, mobile table) on the data and rules of `../DEMO_DATA_v3.2.md` and `DATA_CONTRACT.md`. In short:
- **Department heads** ask for a vehicle for their department, follow it, change or cancel it, answer a driver's change request, arrange an outside vehicle, and see the fleet (view only).
- **Drivers** run staff runs (with or without names) and trips, say how each stop ended, ask for a change at the site, take breaks, say where the vehicle is, report delays and issues, enter odometer readings, and work offline.
- **Production managers** plan requests (new trip, add to a trip, combine, outside vehicle), create trips, set the stop order, ask for a vehicle back and follow the live map.
- **Management** follows live operations, the fleet, the live map and four reports by department.

What changed from v1.0 is in `../CHANGES.md`, "R8".

## Open it
- From the file manager: open `app/index.html` in Chrome (the admin panel is `index.html` one folder up).
- Or serve the prototype folder: `cd FDMS_Prototype_v1.1 && python3 -m http.server 8080`, then
  - the phone: `http://localhost:8080/app/`
  - the admin panel: `http://localhost:8080/` (login `admin@fdms-demo.example` / `Demo@123`)

Open **`app/demo.html`** for the admin panel and two phones in one Chrome window, with a third phone (Jayesh) one click away. The online version is `http://localhost:8080/app/demo.html`. The unpacked `file://` version can be opened directly in desktop Chrome. HTTP is the recommended route for consistent browser storage and home-screen metadata. Use a single origin throughout the demo, including the same hostname and port.

The demo page has a **story script** for stories 2, 3 and 6: choose a story, and it resets the sample, logs in the right people and shows one step at a time. Two buttons play what cannot be tapped: **Move Joshy near the next stop** (the arrival question) and **Pass 10 minutes** (a change nobody answered goes to the planners). Every phone has a quick switch for Shaji, Jayesh and Joshy.

Phone A uses `?slot=a`, Phone B `?slot=b` and the third phone `?slot=c`. An individual app tab defaults to `main`. Each slot has its own session, offline switch and outbox. The clock follows **admin → Prototype tools**. Reset restores the sample clock and records and signs the phones out. The Offline buttons above the phones are presenter controls.

**On a desktop** (wider than 700 px) the app runs inside a phone frame (393 × 852) with the **presenter panel** on the right. **On a real phone** it runs full screen, and the round black button opens the panel as a drawer. The button is always there, also in the installed app; no special link is needed (`?presenter=1` in an old link does nothing). On `demo.html` the phones have no button: the bar at the top does that work.

## Presenter panel
- **Demo stories:** a quick switch between Shaji, Jayesh and Joshy; **Move Joshy near the next stop** shows "You are at Al Noor Tools, Al Quoz. Mark reached?" on his phone; **Pass 10 minutes** moves the demo clock, and a driver's change without an answer goes to the production managers.
- **Log in as:** the demo personas, grouped by role (one click, no password), then "All users…" with search. The note under each name is computed from the live data.
- **Demo clock:** set another time in the admin panel → Prototype tools.
- **Open admin panel**, **Component catalog** (`#/catalog`).
- **Reset to the sample data** (tap twice): restores the seed, logs every phone out and clears the offline outbox.
- **Offline** (S04): this phone goes offline (airplane in the status bar, a grey bar). Driver taps are saved on the phone with their time and marked "Waiting to send"; the admin sees nothing until the switch goes off, then everything arrives with the original times. Tap the grey bar to see what is waiting.
- **Foldable** switches between the 393 × 852 phone and a 720 × 860 unfolded frame. The switch survives reloads in the same app slot, like Offline. At 600 px of app width, Home uses two columns and Trips, PM Requests, Fleet, Daily chart and Alerts keep the list next to the selected detail.

## Logging in
- **Email + password** on the login screen. Every app user's password is `Demo@123` until they change it in the app (Me → Change password, or Forgot password). Examples (v1.1): `shaji@mspv.example`, `priya@mspv.example`. Employees are records and cannot log in ("This account has no app access").
- **Forgot password:** the code is shown in a yellow "Demo code" note (no email is sent).
- **5 wrong passwords lock the account** for the rest of the day, as in the admin panel. Unlock it in the admin panel → Users → Actions → Unlock account, or Reset.
- A user with `must_change_password` (e.g. created in the admin's Users page) must choose a password first.
- The presenter panel's persona buttons skip the form.

## Personas (v1.1, seed 3.2.1)
| Persona | User | Role |
|---|---|---|
| Sreejith P.C. | USR-125 / DRV-004 | Driver, permanent, 06:30–15:30 |
| Joshy | USR-126 / DRV-005 | Driver, permanent, 10:30–19:30 |
| Anandu V.S. | USR-123 / DRV-002 | Driver, part-time, 12:30–21:30 |
| Sreejith K.V., Mansoor | USR-122, USR-124 | Drivers, part-time, 05:00–14:00 |
| Shaji Thomas, Liju Joseph | USR-128, USR-129 | Department heads, Store (stories 1–4) |
| Priya Menon | USR-130 | Department head, Accounts (stories 1, 5) |
| Arun Kumar, Nikhil Raj | USR-131, USR-132 | Department heads, Design and IT |
| Fathima Rahman, Ramesh Pillai | USR-133, USR-134 | Department heads, Procurement and Logistics |
| Deepak Mohan | USR-135 | Department head, Electrical Engineering |
| Suresh Babu | USR-136 | Department head, Production (story 8) |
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
Codes are those of the screen list (v1.0 bible and spec 13). A10 (Not travelling) and E01 (Employee home) are not screens of their own in v1.1: E01 is gone with the employee login; A10 is a sheet on A09.

| Route | Screen |
|---|---|
| `#/login`, `#/forgot`, `#/forgot/code`, `#/forgot/new` | A01–A04 Login and forgot password |
| `#/change-password` (`?forced=1`) | A08 Change password / A05 forced change |
| `#/alerts` | A06 Alerts (bell), with the simulated push banner and the emergency alert |
| `#/me` | A07 Me |
| `#/my-transport` | A09 My transport and the A10 Not travelling sheet (only for a person with staff transport) |
| `#/requests` (`?scope=mine`, `?seg=pending\|approved\|past`, `?flt=`, `?pri=`) | A12 Requests: my department or mine, by status and priority |
| `#/requests/new` (`?type=TYP-…`), `#/requests/:id/edit` | A11 Request a vehicle: category, priority, place search, stops, goods or passengers, "My department arranges it"; the same form changes a request |
| `#/requests/:id` | A13 Request: status, trip, live map, stops with their result, the driver's change, history, change, cancel, Request again |
| `#/home` | H01 Department home (department head) |
| `#/changes/:id` | H02 Approve a change: the head of the department; after the answer time also the planners |
| `#/driver/today` | D01 Today: duty, on break, the vehicle you keep, "Please bring it back", the open duty, up next; the D16 Take a break and D17 End break sheets |
| `#/driver/trips` (`?seg=today\|tomorrow\|later\|done`) | D02 Trips and staff runs by time |
| `#/driver/run/:id` | D03 Staff run: stops with names, or with "12 expected" when the run has no names |
| `#/driver/trip/:id` | D04 Trip: arrival question, stops with Open in Google Maps, Job Done with a result, the sharing notice; the D15 Request a change sheet |
| (sheets) | D05 Delay, D06 Proof of delivery, D07 Flag a problem; D08 the emergency alert (`js/core/push.js`) |
| `#/driver/vehicle` (`?v=VEH-…`) | D09 Vehicle, with the repair note of a closed issue |
| `#/issue/new` (`?vehicle=VEH-…`) | D10 Report an issue (driver and production manager) |
| (sheet) | D11 Odometer: start of the day, and end of the day with "Where is the vehicle tonight?" |
| (card on Today and sheet) | D12 On call: I am not available / available again |
| `#/driver/sheet` (`?date=`) | D13 Daily trip sheet with results and breaks: Print / PDF, Copy for Teams |
| `#/driver/hours` | D14 My hours: driving, production, breaks, overtime |
| `#/pm/home` | P01 Live counts, open requests by priority, driver changes, outside vehicles to arrange, Needs attention |
| `#/pm/trips` (`?date=&status=`), `#/pm/trip/:id` | P02–P03 Trips by department and status; results, change requests, the outside block, Stop order |
| `#/pm/trips/new` (`?step=`) | P04 New trip: department, places and stops, schedule and priority, company vehicle and driver (with the driver's day) or outside vehicle, review |
| `#/pm/requests` (`?seg=mine\|decided`, `?dep=`, `?pri=`), `#/pm/request/:id` | P05–P06 Requests to plan; Can go with, Keep the plan, Plan again; the P06b sheet with four ways to approve |
| `#/fleet/vehicles`, `#/fleet/drivers` | P07–P08 Fleet: who holds a vehicle and where, on break, Ask to bring it back. Department heads and management see it, view only |
| `#/fleet/chart` (`?date=&part=`) | P09 Daily chart, also without names: Print / PDF and Copy for Teams |
| (sheet) | P10 Release from production |
| `#/fleet/map` | P11 Live map: vehicles on a trip, with the last seen time |
| `#/outside`, `#/outside/:id` | P12 Outside vehicles: record the booking, mark done, cancel (planners, and a head who arranges) |
| `#/mgmt/home` | M01 Live dashboard, with the way into the live map |
| `#/reports`, `#/reports/utilisation`, `#/reports/punctuality`, `#/reports/driver-activity`, `#/reports/trip-types` (`?from=&to=&dep=`) | M03–M07 Reports, by dates and department |
| `#/catalog` | X02 Component catalog (presenter only) |

## Foldable, offline and home screen

- Turn on **Foldable** in the presenter panel. A 720 × 860 frame keeps lists beside details in Driver Trips, PM Trips and Requests, Fleet, Daily chart and Alerts. The side-by-side demo uses two fixed phone viewports. For the unfolded layout, open the standalone app.
- **Offline** simulates losing the connection. Driver actions appear on the phone, wait in the outbox and go to admin in order when the switch goes off. The demo clock and office changes still reach the phone during simulation. Reset discards queued updates.
- On a phone, open the hosted **`/app/`** URL. Use Safari's Share menu or Chrome's menu and choose **Add to Home Screen** (wording varies by device). The app supplies a standalone manifest on HTTP(S), 192 and 512 px PNGs and a 180 px Apple touch icon. Keep the site reachable. There is no service worker. A real phone install is **not verified**.
- Native date and time pickers follow the device and browser locale. Use **English (United Kingdom)** in the demo laptop and Chrome language settings for UK dates and 24-hour time. Rehearse once on that laptop. The app's displayed dates and times use Part 2.10 formatting.

## Known limits

- Data, passwords and simulated notifications stay in the browser. Each browser, profile and origin has its own demo. Tablets and phones on another browser can run their own copy of the sample.
- The admin's Users → Reset password simulates a notification. Use the app's Forgot password flow to change an app password. Admin rejection updates the request status. A PM rejecting from the phone also sends a requester alert.
- An on-call availability change alerts the office and PMs. The office still needs to arrange coverage in the admin.
- Photo capture, the native share sheet and installation depend on the device. On a desktop use file selection, print to PDF and Copy for Teams. "Open in Google Maps" needs a saved map position.
- The Google results in the place search are a fixed demo list; Google is never called. The map pictures come from OpenStreetMap and need the internet; the points and all buttons work without them.
- Vehicle positions are simulated. The app does not read the position of a real phone.

## Code
- `index.html`: the phone frame, presenter panel and script order (bible Part 2.2). It loads `../data/seed-data.js` and the shared `../services/*.js`, never the admin's `authentication-service.js`, `assets/js/app.js`, `components/` or `pages/`.
- `css/app.css`: design tokens and the components (bible Part 3).
- `js/core/auth-shim.js`: the app session (`sessionStorage['fdms11_app_session:<slot>']`, slot from `?slot=`, default `main`) and an `AuthService` stand-in so logs name the app user.
- `js/core/session.js`: `AppSession.user()`, `loginAs()` (presenter), `loginWithPassword()` (form), `logout()`.
- `js/core/offline.js` (S04): the Offline switch, the outbox (`localStorage['fdms11_app_outbox:<slot>']`), "Waiting to send", sending in order when back online.
- `js/core/push.js`: simulated push. A new delivery for the logged-in user shows a banner (emergency: full-screen alert); a tap opens the related screen.
- `js/core/router.js`: `App.route(pattern, {title, tab, roles, perm, header, screen, render, mount})`, the role guard, tabs per role, back stack, scroll restore, re-render on data change, and the "Updated, tap to refresh" pill.
- `js/core/ui.js`: the component kit (`UI.*`).
- `js/core/presenter.js`, `js/core/boot.js`.
- `js/core/places.js`: the place search sheet (saved places, Google demo results, a pin on the map), used by every form.
- `js/core/demo-tools.js`: the presenter's story actions, shared by the panel and `demo.html`.
- `js/screens/`: `shared.js` (login, forgot/change password, alerts, Me), `department.js` (H01, H02), `requests.js` (A11–A13), `outside.js` (P12), `live-map.js` (P11), `transport.js` (A09, A10), `driver.js` (D01–D07), `breaks.js` (D15–D17, bring back), `vehicle.js` (D09–D11), `driver-day.js` (D12–D14), `pm.js` (P01–P03), `pm-requests.js` (P05, P06, P06b), `pm-trip-form.js` (P04), `fleet.js` (P07–P10), `management.js` and `report-data.js` (M01–M07), `catalog.js`.
- `css/v11.css` (requests and department head), `css/v11-driver.css`, `css/v11-office.css` (planner, fleet, management): the v1.1 components on top of `app.css`.
- `../services/field-service.js`: every app action that writes data goes through `FieldService` (see `DATA_CONTRACT.md`). The rules are in `../services/request-service.js`, shared with the admin panel.
- `assets/fonts/`: Inter 400–800 (SIL OFL, `OFL.txt`). `assets/img/login-truck.png`: the designer's illustration.

## Checks

From the workspace root. Each flow starts with a fresh Chrome profile.

```bash
node Deliverables/.app-verify-v1.1/verify.mjs app --session R9
node Deliverables/.app-verify-v1.1/verify.mjs app --session R9 --foldable
node Deliverables/.app-verify-v1.1/verify.mjs admin --session R9
node Deliverables/.app-verify-v1.1/rules/run-all.mjs
node Deliverables/.app-verify-v1.1/run-flows.mjs story            # the nine demo stories
node Deliverables/.app-verify-v1.1/run-flows.mjs r9-demo-script   # DEMO_SCRIPT.md, played as one day
node Deliverables/.app-verify-v1.1/run-flows.mjs                  # every flow, one at a time
```

`--part personas|states|shell` and `--persona USR-126,USR-128` check a part only. `tools/design-pairs.mjs` puts every v1.1 screen next to its Stitch design.

Use `--root <unpacked-folder>` to sweep an extracted prototype, and `--no-shots` for reports only. The demo flow starts a Python static server on a free local port, then checks desktop Chrome over HTTP and from disk. Screenshots and reports are under `Internal/mobile-shots/R9/`. The test tools and the evidence are outside the distribution.
