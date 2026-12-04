# MSPV Transport: mobile app prototype

A clickable HTML prototype of the MSPV Transport mobile app, for the client demo and as the UI reference for the native Android and iOS builds. One app serves four roles: **Driver, Employee, Production Manager and Management**. There is no admin role in the app: administrators use the web panel.

It has no backend. It reads and writes the **same browser data as the admin panel** (`localStorage['fdms_prototype_db_v2']`), so a tap on the phone shows in the admin panel within about a second, and the reverse.

Built session by session from `Internal/Mobile_App_Prototype_Bible.md`. **Status: S02: the Employee app is complete** (login, alerts and push, Me, My transport, not travelling, Request a vehicle). Driver, production-manager and management screens are placeholders that say which session builds them.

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
- **Offline** (arrives in S04) and **Foldable** (arrives in S06) are shown disabled.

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

## Tabs per role
Permissions from admin **Settings → Roles & permissions** decide the optional tabs, live.

| Role | Tabs | Home |
|---|---|---|
| Employee | Home · Requests (`request_vehicle`) · Me | `#/home` |
| Driver | Today · Trips · Vehicle (`driver_functions`) · Me | `#/driver/today` |
| Production manager | Home · Trips · Requests (`approve_requests` or `request_vehicle`) · Fleet (`view_fleet_board`) · Me | `#/pm/home` |
| Management | Home · Fleet (`view_fleet_board`) · Reports (`view_reports`) · Me | `#/mgmt/home` |

## Routes (S02)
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
| `#/driver/today`, `#/driver/trips` | D01, D02 | placeholders until S03 |
| `#/driver/vehicle` | D09 | placeholder until S04 |
| `#/pm/home`, `#/pm/trips`, `#/pm/requests` | P01, P02, P05 | placeholders until S05 |
| `#/fleet/vehicles` | P07 / M02 | placeholder until S05 / S06 |
| `#/mgmt/home`, `#/reports` | M01, M03 | placeholders until S06 |
| `#/catalog` | X02 Component catalog | done (presenter only) |

## Demo: try these (S02)
1. Log in as **Sudheesh** with the form → Requests → Request a vehicle → Airport Drop → send. In the admin panel → Trip requests, approve it: a banner drops on the phone; tap it to see the driver and vehicle, then "Share with guest".
2. Log in as **Vinod** → "I'm not travelling" → Tomorrow → Sick. The admin's Daily Transport Chart for tomorrow lists him; "I will travel" on My transport undoes it.
3. Admin → Settings → Roles: untick Employee → Request a vehicle and save: the Requests tab leaves the phone at once.

## Code
- `index.html`: the phone frame, presenter panel and script order (bible Part 2.2). It loads `../data/seed-data.js` and the shared `../services/*.js`, never the admin's `authentication-service.js`, `assets/js/app.js`, `components/` or `pages/`.
- `css/app.css`: design tokens and every component (bible Part 3).
- `js/core/auth-shim.js`: the app session (`sessionStorage['fdms_app_session:<slot>']`, slot from `?slot=`, default `main`) and an `AuthService` stand-in so logs name the app user.
- `js/core/session.js`: `AppSession.user()`, `loginAs()` (presenter), `loginWithPassword()` (form), `logout()`.
- `js/core/push.js`: simulated push. A new delivery for the logged-in user shows a banner (emergency: full-screen alert); a tap opens the related screen.
- `js/core/router.js`: `App.route(pattern, {title, tab, roles, perm, header, screen, render, mount})`, the role guard, tabs per role, back stack, scroll restore, re-render on data change, and the "Updated, tap to refresh" pill.
- `js/core/ui.js`: the component kit (`UI.*`).
- `js/core/presenter.js`, `js/core/boot.js`.
- `js/screens/`: `shared.js` (login, forgot/change password, alerts, Me), `employee.js` (home), `transport.js` (My transport, not travelling), `requests.js` (request a vehicle, my requests, detail), `driver.js`, `pm.js`, `management.js`, `catalog.js`.
- `../services/field-service.js`: every app action that writes data goes through `FieldService` (see `DATA_CONTRACT.md`).
- `assets/fonts/`: Inter 400–800 (SIL OFL, `OFL.txt`). `assets/img/login-truck.png`: the designer's illustration.

## Checks
From the project folder:
```
node Deliverables/.app-verify/verify.mjs app --session S01      # every route of every persona, catalog, frame
node Deliverables/.app-verify/verify.mjs admin --session S01    # the admin routes still load
node Deliverables/.app-verify/flows/s01-joshy-tabs.mjs
node Deliverables/.app-verify/flows/s01-live-sync.mjs
node Deliverables/.app-verify/flows/s02-request-approve.mjs   # request → admin approve → push banner → cancel
node Deliverables/.app-verify/flows/s02-not-travelling.mjs    # not travelling → admin chart
node Deliverables/.app-verify/flows/s02-permissions.mjs       # Settings → Roles hides Request a vehicle live
node Deliverables/.app-verify/flows/s02-auth.mjs              # lockout + admin unlock, inactive, forgot, forced change
node Deliverables/.app-verify/flows/s02-push-reset.mjs        # banners, emergency, mark all read, reset
```
(Use `--session S02` on the two `verify.mjs` lines for this session's shots.)
Screenshots go to `Internal/mobile-shots/Sxx/`.
