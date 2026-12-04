# MSPV Transport: mobile app prototype

A clickable HTML prototype of the MSPV Transport mobile app, for the client demo and as the UI reference for the native Android and iOS builds. One app serves four roles: **Driver, Employee, Production Manager and Management**. There is no admin role in the app: administrators use the web panel.

It has no backend. It reads and writes the **same browser data as the admin panel** (`localStorage['fdms_prototype_db_v2']`), so a tap on the phone shows in the admin panel within about a second, and the reverse.

Built session by session from `Internal/Mobile_App_Prototype_Bible.md`. **Status S06.** Employees can see their transport and request a vehicle. Drivers can run staff runs and trips, capture proof of delivery, report delays and issues, enter odometer readings, use the trip sheet and work offline. Production managers can create and manage trips, review requests, check the fleet and chart, and release a driver from production. Management can review live operations, use the view-only Fleet and Daily chart, and open four reports.

## Open it
- From the file manager: open `app/index.html` in Chrome (the admin panel is `index.html` one folder up).
- Or serve the prototype folder: `cd FDMS_Admin_Panel_Prototype_Final && python3 -m http.server 8080`, then
  - the phone: `http://localhost:8080/app/`
  - the admin panel: `http://localhost:8080/` (login `admin@fdms-demo.example` / `Demo@123`)

Open both side by side to see live sync.

**On a desktop** (wider than 700 px) the app runs inside a phone frame (393 × 852) with the **presenter panel** on the right. **On a real phone** it runs full screen with no panel. Add `?presenter=1` to show a button that opens the panel as a drawer.

## Presenter panel
- **Log in as:** the demo personas, grouped by role (one click, no password), then "All users…" with search. The note under each name is computed from the live data.
- **Demo clock:** read-only here. Change it in the admin panel → Prototype tools.
- **Open admin panel**, **Component catalog** (`#/catalog`).
- **Reset to the sample data** (tap twice): restores the seed, logs every phone out and clears the offline outbox.
- **Offline** (S04): this phone goes offline (airplane in the status bar, a grey bar). Driver taps are saved on the phone with their time and marked "Waiting to send"; the admin sees nothing until the switch goes off, then everything arrives with the original times. Tap the grey bar to see what is waiting.
- **Foldable** switches between the 393 × 852 phone and a 720 × 860 unfolded frame. The switch survives reloads in the same app slot, like Offline. At 600 px of app width, Home uses two columns and Trips, PM Requests, Fleet, Daily chart and Alerts keep the list next to the selected detail.

## Logging in
- **Email + password** on the login screen. Every app user's password is `Demo@123` until they change it in the app (Me → Change password, or Forgot password). Examples: `vinod.thomas@mspv.example`, `sudheesh.das@mspv.example`.
- **Forgot password:** the code is shown in a yellow "Demo code" note (no email is sent).
- **5 wrong passwords lock the account** for the rest of the day, as in the admin panel. Unlock it in the admin panel → Users → Actions → Unlock account, or Reset.
- A user with `must_change_password` (e.g. created in the admin's Users page) must choose a password first.
- The presenter panel's persona buttons skip the form.

## Personas (bible Part 4, checked against seed 3.1.0)
| Persona | User | Role |
|---|---|---|
| Sreejith P.C. | USR-125 / DRV-004 | Driver, permanent, 06:30–15:30 |
| Joshy | USR-126 / DRV-005 | Driver, permanent, 10:30–19:30 |
| Anandu V.S. | USR-123 / DRV-002 | Driver, part-time, 12:30–21:30 |
| Sreejith K.V., Mansoor | USR-122, USR-124 | Drivers, part-time, 05:00–14:00 |
| Vinod Thomas | USR-001 | Employee (Grinder) |
| Sudheesh Das | USR-108 | Employee (Planning engineer), REQ-0030 pending |
| Anil | USR-119 | Production manager, own REQ-0031 pending |
| Jayesh M. | USR-118 | Production manager |
| Benzine Sylvester | USR-120 | Management |
| Srinivas | USR-121 | Management |

## Tabs per role
Permissions from admin **Settings → Roles & permissions** decide the optional tabs, live.

| Role | Tabs | Home |
|---|---|---|
| Employee | Home · Requests (`request_vehicle`) · Me | `#/home` |
| Driver | Today · Trips · Vehicle (`driver_functions`) · Me | `#/driver/today` |
| Production manager | Home · Trips · Requests (`approve_requests` or `request_vehicle`) · Fleet (`view_fleet_board`) · Me | `#/pm/home` |
| Management | Home · Fleet (`view_fleet_board`) · Reports (`view_reports`) · Me | `#/mgmt/home` |

## Routes (S06)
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

## Demo steps for Management (S06)

1. Log in as **Benzine** or **Srinivas**. Home matches the admin's all-sites dashboard. Run punctuality counts completed runs using the last recorded stop delay from Fleet Board → Trip progress and the configured tolerance. Open issues uses Issues & service. The document count covers the dashboard's current documents with expiry alerts, including expired documents.
2. Open **Fleet**, switch between Vehicles, Drivers and Chart, and expand a run to see its stops. **Me** shows personal transport and request options when both the role and user flags allow them.
3. Reports default to the **seven calendar days ending on the demo date**. At reset this is **27 Nov–3 Dec 2026**. Set the admin report's From and To to the same dates, leave Vehicle, Driver, Site and Category on All, and set utilisation's Show by to **Vehicle**. Use the full admin reports for comparison. Home's run punctuality uses completed runs, while the Punctuality report counts reached stops.
4. Turn on **Foldable** in the presenter. Tap a row in Trips, PM Requests, Fleet, Daily chart or Alerts to open it in the right pane. Toggle back to return to the phone frame.

## Demo steps for production managers (S05)

1. **Passenger request.** As Anil, open Requests → To approve → REQ-0030. At the seed clock the original 09:00–10:30 slot has no eligible passenger vehicle. In the approval sheet, agree an expected end of **10:00** to offer the Accent, then assign Joshy and approve. Before approving, open two phone tabs with `?slot=a` and `?slot=b` for Joshy and Sudheesh. The driver gets a trip banner and the requester gets the ride details.
2. **Goods request.** As Jayesh, approve Anil's REQ-0031. The 1,500 kg load fits the Canter. As Anil, the pending request in **My requests** says **Waiting for another approver**.
3. **New trip.** Pick **Local Purchase**, enter one item with a weight of 1,500 kg and set **13:00–15:00** on the demo day. The Hilux card displays its weight limit. Pick the Canter, choose an available driver and review the trip. On an emergency, check who is on call and review any affected duties before confirming the assignment.
4. **Fleet and chart.** At 10:30 Sreejith P.C. is driving until 11:55. Open Chart, expand a run to see who gets on and off at each stop, then try **Print / PDF**. Mansoor's **Release for a trip** opens a new trip with him preselected. Confirm the interval on review to save the release.

## Demo: try these (S04)
1. **Vehicle off the road.** **Joshy** → Vehicle → DXB 10002 → **Report an issue** → Breakdown, "No, it can't be driven", Major, a photo → **Take it off the road**. Admin → Issues & Service lists ISS-005; its detail lists the HiAce evening run under "These runs and trips need another vehicle" with **Plan replacement**; the dashboard's Needs attention shows it; the inbox has "Urgent: Vehicle Not Motorable".
2. **Odometer.** Set the time to **18:25**, **Joshy** → RUN-0040 → **Start run**: first the km on the dashboard (a lower number than 97,099 is refused), then the run starts. Later, Vehicle → **End of day** reading. Admin → Vehicles → DXB 10002 → Odometer log.
3. **On call.** **Mansoor** (night on-call) → Today: "On call tonight 18:00–06:00 · Available" → **I am not available** → I am not well. Admin inbox: "On-call driver not available"; a production manager's phone gets an alert.
4. **Offline.** At 18:25, **Joshy** on RUN-0040: presenter → **Offline** on. Start the run, then move the clock (admin) and tap **Reached** at two stops: each shows "Waiting to send"; the admin's Staff runs still say Assigned. Offline off: "3 updates sent" (4 with the odometer), and the admin shows the stops at the times they were tapped.
5. **Trip sheet and hours.** **Sreejith P.C.** → Today → **Daily trip sheet** → Print / PDF (an A4 page with the admin's columns) or Share. Me → **My hours**; for a part-time driver (Sreejith K.V.) the line "Production = duty hours − driving".

## Demo: try these (S03, the main loop)
Keep the admin panel open next to the phone: every tap shows there within about a second.
1. **Staff run.** Admin → Prototype tools: set the time to **18:25**. Log in as **Joshy** → Today shows the HiAce evening run (RUN-0040, 18:35) → **Start run** (since S04 it first asks for the odometer) → **Reached …** at each stop, in order. Watch admin → Daily Transport → Staff runs (the actual times), the Fleet Board (Joshy "Driving") and the dashboard.
2. **Trip with a delay.** At 10:30 (Reset), **Sreejith P.C.** is on the road with TRP-1021 (airport pick-up). Open it → Report a delay (Heavy traffic, 10 min) → **Job Done** (hotel drop) → **Returning to …** → **Finish trip**. The admin trip detail logs each "Driver tapped …" line.
3. **Goods with proof of delivery.** **Joshy**, TRP-1022 (Steel Collection, 11:00) → Start → Finish trip asks for a photo of the delivery note or "Received by".
4. **A passenger is told.** At 18:25, log in as Joshy and start RUN-0040, then Report a delay. In a second tab (`app/?slot=b`), log in as a passenger of that run (presenter → All users… → **Thomas Mendoza**, who boards at LV-2): a banner "HiAce evening running ~10 min late" and "Delayed" on My transport.
5. **Emergency.** Log in as **Sreejith P.C.** (on call, day shift). In the admin, create a trip with priority Emergency and "Use on-call driver and vehicle": the phone shows the full-screen red alert.

## Demo: try these (S02)
1. Log in as **Sudheesh** with the form → Requests → Request a vehicle → Airport Drop → send. In the admin panel → Trip requests, approve it: a banner drops on the phone; tap it to see the driver and vehicle, then "Share with guest".
2. Log in as **Vinod** → "I'm not travelling" → Tomorrow → Sick. The admin's Daily Transport Chart for tomorrow lists him; "I will travel" on My transport undoes it.
3. Admin → Settings → Roles: untick Employee → Request a vehicle and save: the Requests tab leaves the phone at once.

## Code
- `index.html`: the phone frame, presenter panel and script order (bible Part 2.2). It loads `../data/seed-data.js` and the shared `../services/*.js`, never the admin's `authentication-service.js`, `assets/js/app.js`, `components/` or `pages/`.
- `css/app.css`: design tokens and every component (bible Part 3).
- `js/core/auth-shim.js`: the app session (`sessionStorage['fdms_app_session:<slot>']`, slot from `?slot=`, default `main`) and an `AuthService` stand-in so logs name the app user.
- `js/core/session.js`: `AppSession.user()`, `loginAs()` (presenter), `loginWithPassword()` (form), `logout()`.
- `js/core/offline.js` (S04): the Offline switch, the outbox (`localStorage['fdms_app_outbox:<slot>']`), "Waiting to send", sending in order when back online.
- `js/core/push.js`: simulated push. A new delivery for the logged-in user shows a banner (emergency: full-screen alert); a tap opens the related screen.
- `js/core/router.js`: `App.route(pattern, {title, tab, roles, perm, header, screen, render, mount})`, the role guard, tabs per role, back stack, scroll restore, re-render on data change, and the "Updated, tap to refresh" pill.
- `js/core/ui.js`: the component kit (`UI.*`).
- `js/core/presenter.js`, `js/core/boot.js`.
- `js/screens/`: `shared.js` (login, forgot/change password, alerts, Me), `employee.js` (home), `transport.js` (My transport, not travelling), `requests.js` (request a vehicle, my requests, detail), `driver.js` (D01–D07), `vehicle.js` (D09–D11), `driver-day.js` (D12–D14), `pm.js` (P01–P03, P05–P06), `pm-trip-form.js` (P04), `fleet.js` (P07–P10), `management.js` and `report-data.js` (M01–M07), `catalog.js`.
- `../services/field-service.js`: every app action that writes data goes through `FieldService` (see `DATA_CONTRACT.md`).
- `assets/fonts/`: Inter 400–800 (SIL OFL, `OFL.txt`). `assets/img/login-truck.png`: the designer's illustration.

## Checks
From the project folder:
```
node Deliverables/.app-verify/verify.mjs app --session S06
node Deliverables/.app-verify/verify.mjs app --session S06 --foldable
node Deliverables/.app-verify/verify.mjs admin --session S06
node Deliverables/.app-verify/flows/s06-a-reports-match.mjs
node Deliverables/.app-verify/flows/s06-b-mgmt-readonly.mjs
node Deliverables/.app-verify/flows/s06-c-foldable.mjs
node Deliverables/.app-verify/flows/s05-a-approve-passenger.mjs
node Deliverables/.app-verify/flows/s05-b-approve-goods.mjs
node Deliverables/.app-verify/flows/s05-c-new-trip.mjs
node Deliverables/.app-verify/flows/s05-d-emergency.mjs
node Deliverables/.app-verify/flows/s05-e-release.mjs
node Deliverables/.app-verify/flows/s05-f-fleet-chart.mjs
node Deliverables/.app-verify/flows/s01-joshy-tabs.mjs
node Deliverables/.app-verify/flows/s01-live-sync.mjs
node Deliverables/.app-verify/flows/s02-request-approve.mjs   # request → admin approve → push banner → cancel
node Deliverables/.app-verify/flows/s02-not-travelling.mjs    # not travelling → admin chart
node Deliverables/.app-verify/flows/s02-permissions.mjs       # Settings → Roles hides Request a vehicle live
node Deliverables/.app-verify/flows/s02-auth.mjs              # lockout + admin unlock, inactive, forgot, forced change
node Deliverables/.app-verify/flows/s02-push-reset.mjs        # banners, emergency, mark all read, reset
node Deliverables/.app-verify/flows/s03-a-run.mjs             # Joshy runs RUN-0040 at 18:25 → admin staff runs, Fleet Board, dashboard
node Deliverables/.app-verify/flows/s03-b-trip.mjs            # TRP-1021: delay, Job Done, Returning, Finish → admin trip log
node Deliverables/.app-verify/flows/s03-c-pod.mjs             # TRP-1022 goods: photo POD → admin trip detail
node Deliverables/.app-verify/flows/s03-d-run-delay.mjs       # run delay → a passenger's banner and My transport
node Deliverables/.app-verify/flows/s03-e-flag.mjs            # flag a problem → admin inbox (critical), PMs
node Deliverables/.app-verify/flows/s03-f-emergency.mjs       # admin emergency trip → full-screen alert on the on-call driver
node Deliverables/.app-verify/flows/s03-g-requester.mjs       # a trip from a request tells the requester (started, delay, completed)
node Deliverables/.app-verify/flows/s03-h-pickup-shapes.mjs   # Reached at a pick-up; every record type vs the seed's fields
node Deliverables/.app-verify/flows/s03-trp1024.mjs           # TRP-1024 (three jobs, any order, two PODs) on 04 Dec
node Deliverables/.app-verify/flows/s04-a-issue.mjs           # HiAce Not motorable → admin Issues, detail, replacement planner, dashboard, PMs
node Deliverables/.app-verify/flows/s04-b-odometer.mjs        # odometer before Start, end of day, 600 km check → admin Odometer log
node Deliverables/.app-verify/flows/s04-c-oncall.mjs          # on-call not available / available again → admin inbox, PM phone
node Deliverables/.app-verify/flows/s04-d-offline.mjs         # offline: odometer + Start + 2 stops queued, admin unchanged, online → original times
node Deliverables/.app-verify/flows/s04-e-sheet-hours.mjs     # trip sheet = admin trip sheet, print media + PDF, My hours, driver's own transport
```
Run each flow in sequence. Each flow launches a fresh Chrome profile.
Screenshots go to `Internal/mobile-shots/Sxx/`. The unfolded sweep saves the inner-screen captures in the session’s `foldable/` folder.
