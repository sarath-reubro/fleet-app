# What changed from the 3 Dec build

This is Athulya's prototype (`FDMS_Admin_Panel_Prototype`) with the review of 3 Dec 2026 applied. Her original folder is untouched, so the two can be compared. The rules below are the specification for the Laravel backend.

## 1. Rules that close the loops

### One rule for generated runs
A staff run that has not started always follows its timetable, employee groups, driver assignments (regular or cover), vehicle replacements and employee absences. It refreshes automatically (`DailyTransportEngine.syncFutureRuns`, called before every screen; in Laravel this is a scheduled job plus a hook on every relevant save).

A change made by hand for one day is stored as an override (`overrides.driver / vehicle / times / passengers`), shown as "Changed for this day", never overwritten, and can be undone with "Back to plan". Runs that are On Trip, Completed or Cancelled are never changed.

### Driver unavailable, from leave to cover
1. **Add leave:** the form lists every affected run, trip and on-call slot, including timetable days not generated yet. It also shows the best cover or "No eligible cover (needs Heavy licence)".
2. **Cover planner** (`#/leave/cover/:id`): the planner ranks a cover for each duty:
   - It checks licence, leave, weekly off, expired documents and clashes.
   - Permanent drivers come first and part-time drivers last.
   - On-call status and usual vehicles are taken into account.

   On save, staff runs get a dated **cover assignment** (`assignment_type = 'Cover'`, `leave_id`), which takes priority over the regular one. Trips and on-call slots are reassigned and keep `original_driver_id` / `cover_leave_id`.
3. **Change dates or cancel the leave:** cover assignments are trimmed or cancelled, runs go back to the regular driver automatically, and trips and on-call slots can be given back.
4. **Runs already on the road** are locked. Use "Record hand-over" on the run.

### Vehicle unavailable, from breakdown to replacement
A not-motorable issue, the "Under Maintenance" status or an expired blocking document opens the **replacement planner** (`#/vehicles/replace/:id`). It suggests vehicles with enough seats or load at the busiest point of the route, of the right class, free at that time, and drivable by the assigned driver. Staff runs get a dated **vehicle replacement** (`vehicleReplacements`). Closing the issue or setting the vehicle back to Active ends the replacements.

### Time-aware status (one demo clock)
Every screen uses the same date and time (`meta.reference_date`, `meta.demo_time`, set in Prototype tools). Driver statuses:
- **Driving** until a time.
- **Free** until a time.
- **In production:** part-time drivers inside their duty hours.
- **Off duty** until a time.
- **On call.**
- **On leave.**
- **Weekly off.**
- **Not started:** late by more than the late-start alert.

Vehicle statuses: **On trip**, **Free until**, **In workshop**, **Not motorable** and **Blocked**.

### Production hours
Each driver has duty hours, a weekly off pattern, a base site and usual vehicles. The hours are calculated as follows:
- Driving time comes from the Start and Job Done taps.
- Production hours for part-time drivers are duty hours minus driving.
- Driving outside duty hours counts as overtime.

When a part-time driver is picked while he is in production, a release is recorded (`driverReleases`) and the production manager is notified. These figures appear on the Fleet Board, in the driver's Hours tab and in the Driver hours report.

### Who gets staff transport and vehicle requests (added 4 Dec)
The user form no longer hard-codes roles. Section 02 ("Transportation & access") follows **Settings → Roles & permissions**:
- `own_transport` on → the role gets "Transportation required", accommodation, worksite and shift. Default on for Employee, Production Manager, Management and Driver.
- `request_vehicle` on → the role gets the "Can request vehicle" switch. A user can request only when both the role permission and their own switch are on. Default on for Employee, Production Manager and Management, off for Driver.
- New users start with transport = Yes for employees and No for the other roles.
- The same check decides who the timetable passenger picker, employee groups, "Employees on no run" and bulk import accept, and who appears in the Requester filter on Trip Requests.
- **A driver is never a passenger on the run they are driving.** `buildPlan` drops the run's own driver from its passenger list for that day. This covers drivers who also work in production and ride the bus on days they are not driving. In Laravel, also skip them on any run that overlaps one they are driving.
- Fixed with it: editing a production manager or a manager used to save `can_request_vehicle = false`, which silently cut Anil's and Jayesh's request access.

### Needs attention
`OpsService.getAttentionItems()` covers the planning window, each item with a one-click action:
- Runs without a driver, and those with no eligible driver at all.
- Runs on a vehicle that cannot be used.
- Runs and trips that have not started on time.
- Trips waiting for assignment.
- On-call gaps.
- Employees on no run.
- Expiring or expired documents.
- Service due.
- Requests to review.
- Missing odometer readings.
- Major open issues.

It drives the dashboard list and the sidebar badges.

## 2. Bugs fixed
| Review ref | Fix |
|---|---|
| B1 | Driver detail rebuilt (tabs: next 7 days, hours, documents, assignments, on-call, leave) |
| B2 | Dates no longer use `toISOString()`; `ValidationService.toLocalDateStr` / `eachDate`. Tested in Asia/Dubai and UTC |
| B3 | Leave never touches a run on the road; it is locked in the cover planner |
| B4 | Re-publishing an assignment keeps day-only changes (override rule) |
| B5 | Trip conflicts include timetable runs not generated yet (`OpsService.findConflicts`) |
| B6 | "Change vehicle" only offers vehicles that are free, of the right class, with enough seats and drivable by the driver |
| B7 | "Change times" moves every stop by the same minutes, computes the end and checks clashes |
| L11 | An emergency trip that takes a staff-run driver sets that run to "Needs driver" with the reason; it cannot take a staff run's vehicle |

## 3. Added (proposal items that had no screen)
- **Daily Transport Chart:** one printable page per day, grouped by vehicle, with stops, times and employees getting on and off. Print, PDF, WhatsApp share and Excel.
- **Driver's daily trip sheet:** printable, with odometer readings, hours and signature lines (`#/drivers/trip-sheet/:id`).
- **Dispatch calendar:** a day timeline for every vehicle and driver, showing runs, trips, emergencies, on-call, duty hours, production time, leave and the workshop, with a now line. Click an empty slot to create a trip there.
- **Settings:**
  - Company and rules: name, logo, working window, on-call shift times, planning days, late-start alert, punctuality tolerance, expiry reminder, service warnings.
  - Trip categories, with the details each one asks for.
  - Lists and types: materials, units, vehicle types, location types, leave types, driver types, document types (required, blocks when expired, reminder days).
  - Roles and permissions.
  - Notification templates.
  - Scheduled reports.
- **Documents:** document types come from the master list (Emirates ID, residence visa, medical fitness added). Any expired document that blocks takes the driver or vehicle off duty.
- **Service schedule:** next service by km or date, service log, "Record a service".
- **Odometer:** add or correct a reading, marked "corrected by admin".
- **On-call:** a 14-day roster grid with gaps in red, a call-out log (emergency trips log themselves) and a call-out report.
- **Reports:**
  - Utilisation by vehicle, class, site, category or driver.
  - Punctuality with summary figures.
  - Trips by category.
  - Driver hours with production hours and overtime.
  - Trip register.
  - On-call call-outs.
- **Requests:** goods requests (materials, weight), cancellation by the requester (the linked trip is cancelled too), and notification of the requester with the driver and vehicle.
- **Trips:**
  - Proof of delivery (photo of the delivery note).
  - Progress updated by the admin on the driver's behalf, with a reason.
  - Ranked driver picker with tags (Overtime, In production, On call, Usual vehicle).
  - Prefill from the calendar and fleet board.
  - Time-aware on-call suggestion.
- **Employees:**
  - "Not travelling from–to" (leave, home visit): they drop off the chart and the driver's list.
  - Dated group membership, and moving employees between groups from a date (shift rotation).
  - "Employees on no run" filter.
- **Plain-language labels:** "Needs driver", "Driver unavailable", "Cover driver" and "Changed for this day". Developer notes are removed from the screens.
- **Menu:** grouped as Today / Plan / Fleet / People / Setup / Records, with badges.

## 4. Data model additions (for the Laravel migration)
| Table / field | Purpose |
|---|---|
| `driver_profiles.duty_start, duty_end, weekly_off_days, base_site_id, assigned_vehicle_ids` | Work pattern, production hours, ranking |
| `driver_assignments.assignment_type (Regular/Cover), leave_id, covers_driver_id` | Cover on top of the rota |
| `daily_runs.overrides (json), driver_source, driver_reason, replacement_id, absent_count` | Override rule, explanations |
| `vehicle_replacements (timetable_id, original_vehicle_id, replacement_vehicle_id, from_date, to_date, issue_id, status)` | Dated replacement |
| `employee_group_members.from_date, to_date` | Dated membership |
| `employee_absences (user_id, from_date, to_date, reason, status)` | Not travelling |
| `driver_releases (driver_id, date, from_time, to_time, reason, job_id)` | Release from production |
| `on_call_callouts (roster_id, driver_id, vehicle_id, date, time, job_id, reason)` | Call-out log |
| `vehicle_services (vehicle_id, date, odometer_km, type, workshop, description, status)` and `vehicles.service_interval_km, next_service_km, next_service_date, base_site_id, maintenance_until` | Service schedule |
| `document_types (name, applies_to, required, blocks_when_expired, reminder_days)` | Configurable documents |
| `notification_templates (event, channels, text, active)`, `notification_deliveries` | Templates and delivery log |
| `role_permissions (role, permissions json)` | Permissions per app role |
| `jobs.pod (json), original_driver_id, cover_leave_id, original_vehicle_id` | Proof of delivery, cover tracking |
| `settings` (company, working_window, oncall_shifts, rules, lists, scheduled_reports) | Company & rules, masters |

## 5. Files
- **New:**
  - `services/ops-service.js`
  - `pages/cover/cover.js`
  - `pages/settings/settings-admin.js`
  - `CHANGES.md`
  - `DEMO_SCRIPT.md`
- **Rewritten:**
  - `services/storage-service.js` (in-memory cache, batch saves, demo clock, settings, eligibility)
  - `services/trip-sheet-service.js` (run engine)
  - `services/validation-service.js`
  - Pages: dashboard, daily-transport, fleet-board, drivers, leave, rosters, reports, notifications
  - The sidebar
- **Patched:**
  - Pages: jobs, driver-assignments, users, employee-groups, vehicles, vehicle-issues, vehicle-requests, documents, locations, employee-route-mapping, auth
  - The header
- **Demo data:** `Deliverables/.build-prototype-seed.js` builds the client's real operation from Jayesh's schedule of 16 Nov 2026 into `data/seed-data.js`:
  - The bus morning and evening chains, the HiAce office and night-shift runs, and a Ramadan alternate.
  - The 5 drivers, 6 vehicles with photos from the client wireframe, about 115 employees in 12 groups, and the on-call rota.
  - Trips, requests, issues, documents and service history.

## Mobile app (Dec 2026)
The mobile app prototype lives in `app/` and shares this panel's browser data (`fdms_prototype_db_v2`) and services. Changes to shared code are additive only: the admin panel behaves as before. The app's own data contract is `app/DATA_CONTRACT.md`.

### S01 (04 Dec 2026)
- **`services/ops-service.js` → `notifyEvent(eventKey, recipient, title, message, related)`:**
  - every delivery now also stores `to_user_id`: a `driver_id` recipient resolves to the driver's `user_id`, a `user_id` recipient is kept, a `label` recipient gets `null`;
  - a new optional 5th argument `related = {type, id}` is stored as `related_type` and `related_id`;
  - existing calls are unchanged. The app uses `to_user_id` for each user's inbox and `related_*` to open the right screen from a push.
- **`assets/js/app.js` → live refresh** (the one allowed admin edit): a `storage` listener for `fdms_prototype_db_v2`, debounced 400 ms, re-renders the open screen when another tab or frame (the phone) changes the data. The scroll position is kept. It does nothing while a Bootstrap modal or offcanvas is open. After the user types or changes a field on the screen since it was rendered, only the top-bar badges refresh.
- **New `services/field-service.js`** (loaded by the app only, not by this panel): the app's data layer. S01 has the read helpers `me`, `myDriver`, `can`, `inbox`, `unreadCount`, `markRead`, `markAllRead`, `now` and `onDataChange`. `markRead` / `markAllRead` add a new field, `read_at`, to `notificationDeliveries`.
- **Activity log actor:** the app loads its own `AuthService` stand-in (`app/js/core/auth-shim.js`), so log lines written from the phone name the user as "<name> (app)", for example "Joshy (app)".
- Seed version unchanged (3.1.0). No new collection yet.

### S02 (04 Dec 2026)
- **`services/field-service.js` (app only, additive):** account (`login`, `logout`, `changePassword`, `requestCode`, `getChallenge`, `verifyCode`, `resetPassword`, `passwordProblem`, `findUserByEmail`, `helpContact`), not travelling (`myAbsences`, `markNotTravelling`, `cancelNotTravelling`), the read model `myTransport` / `nextRide` / `runStops`, and vehicle requests (`myRequests`, `validateRequest`, `submitRequest`, `cancelRequest`, `nextRequestNumber`, `approversFor`). Every write goes through `StorageService.batch` and the existing services (`DailyTransportEngine.syncFutureRuns`, `ActivityLogService`, `NotificationService`, `OpsService.notifyEvent`), with the admin's own field names and log wording.
- **Data written by the app that this panel already reads:** `employeeAbsences` rows (Users → absences, Daily Transport Chart "Not travelling today"), `vehicleRequests` (Trip Requests, Pending, approvable as usual), `users.failed_login_attempts` / `locked_until` (Users → Unlock account works on them).
- **New fields** (ignored by this panel): `users.last_login`; `vehicleRequests.created_at`, `source`, `return_needed`, `flight_number`, `flight_time`, `hospital_mode` (flight, hospital and return details are also written into `instructions`, which this panel shows).
- **New collection:** `appCredentials` (app passwords changed from the phone; empty in the seed).
- **New event keys** (no template; default channel Push): `request_submitted`, `request_cancelled`.
- No admin page, component, `app.js` or other service changed. Seed version unchanged (3.1.0).


### S03 (04 Dec 2026)
- **`services/field-service.js` (app only, additive):** the driver's read models (`driverToday`, `driverTrips`, `runView`, `tripView`, `categoryIcon`, `isDeliveryTask`, `isPlaceholderPod`) and actions (`startRun`, `reachStop`, `reportRunDelay`, `startTrip`, `reachPoint`, `completeTask`, `setDestinationPhase`, `addPod`, `finishTrip`, `reportTripDelay`, `flagProblem`). Each write is the same write this panel makes when an administrator updates a duty on the driver's behalf (Daily Transport progress modal and "Driver taps Start"; the trip detail's on-behalf buttons, POD, "Driver taps Start / Job Done"), **without** `updated_by_admin` / `admin_reason` / `added_by_admin`, so the panel does not show "(by admin)" on a phone tap. Trip log lines use the panel's own words ("Driver tapped Start", "Driver tapped Job Done; trip completed").
- **Data written by the app that this panel already reads:** run and stop status and times (Staff runs detail, Fleet Board "Driving", dashboard counts); `dailyTransportRunDelays` (the run's Delays tab); job status, `actual_start` / `actual_end`, `revised_end` (trip detail, Fleet Board, calendar); `jobPickupPoints` / `jobTasks` reached and done times; `jobDelays`; `jobStatusLogs`; `job.pod` (the trip detail's POD photo); `notifications` (admin inbox: delays, flags).
- **New fields** (ignored by this panel): `jobs.driver_phase` (`Waiting` | `Returning`) and `driver_phase_at`; `jobs.pods` (every POD of the trip; `job.pod` stays the latest, in this panel's shape) and `pod.task_id`; `driver_flag {reason, at, by}` on `jobs` and `dailyTransportRuns`; `notifications.severity` (`'critical'` on a driver's flag).
- **New event keys** (no template; default channel Push): `run_delay`, `trip_started`, `trip_delay`, `trip_completed`, `driver_flag`.
- No admin page, component, `app.js` or other service changed. No new collection. Seed version unchanged (3.1.0).
- **What this panel does not show yet** (for the real build): `driver_phase` (Waiting / Returning) and `driver_flag` have no badge on the Fleet Board or trip list (the flag is in the inbox and the trip log); `notifications.severity` is not highlighted; the trip detail shows `job.pod` only, so a trip with two deliveries shows the latest POD; staff runs have no status log like `jobStatusLogs`.

### S04 (04 Dec 2026)
- **`services/storage-service.js` (additive, two functions):** `setShadow({replay})` / `isShadow()` for the app's offline mode. While a shadow is set, `flush()` keeps writes in memory and never saves them, and each fresh load of the shared data calls `replay()` (the app re-applies its outbox on top). `setShadow(null)` returns to normal. The panel never calls them; with no shadow nothing changes. `loadDb()` is split into `loadDb()` + `loadDbFromStorage()` (same behaviour).
- **`services/field-service.js` (app only, additive):** `myVehicles`, `vehicleView`, `licenceInfo`, `odometerState`, `startReadingFor`, `lastReading`, `logOdometer`, `validateIssue`, `reportIssue`, `onCallSlots`, `setOnCallAvailability`, `driverSheet`, `driverHours` (+ `ISSUE_TYPES`, `SEVERITIES`, `MOTORABILITIES`, `ODO_WARN_KM`).
- **Data written by the app that this panel already reads:** `vehicleOdometerLogs` (vehicle detail → Odometer log; the same fields as the panel's own form) and `vehicles.current_odometer`; `vehicleIssues` (Issues & Service list and detail, the vehicle's Issues tab, motorability, "These runs and trips need another vehicle" → Plan replacement, dashboard Needs attention), in the panel's own field order; `notifications` (inbox: "Urgent: Vehicle Not Motorable", "Vehicle Issue Reported", "On-call driver not available", "On-call driver available again").
- **New fields / collection use** (ignored by this panel): `vehicleIssues.photo_urls` (the pictures; `photos` keeps file names as the panel lists them); `vehicleOdometerLogs.end_photo`; `driverAvailabilityLogs` rows (the collection already existed, empty); `notifications.severity: 'critical'` on Not motorable and on-call not available.
- **New event keys** (no template; default channel Push): `issue_reported`, `oncall_unavailable`, `oncall_available`.
- No admin page, component or `app.js` changed. No new collection. Seed version unchanged (3.1.0).
- **What this panel does not show yet** (for the real build): issue photos (`photo_urls`) and odometer photos; on-call availability outside the inbox (the On-call roster, the gap check and "Use on-call driver" on an emergency trip do not read `driverAvailabilityLogs`, so they could still pick a driver who said he is not available).

### S05 (04 Dec 2026)
- **`services/field-service.js`** adds the production manager actions for create, reassign, cancel, approve, reject and release, plus resource and chart reads. The mobile app loads this service. It mirrors the admin trip form's vehicle evaluation and calls the existing `OpsService.findConflicts`, `suggestDrivers`, `getOnCallAt`, `logCallout`, `createRelease` and `notifyEvent`. The admin's picker logic stays in its pages.
- Dispatch actions use the existing jobs, pickup points, tasks, trip status logs, requests, production releases, call-outs, and notifications. Emergency displacement uses the same job and run states as the admin. Release and call-out rows show the mobile PM as the actor. There are no schema or seed changes.
- The app sends `request_rejected` to the requester after a PM rejection and `trip_changed` to a replaced driver after PM reassignment. Both use existing event keys. App deliveries include related record IDs.

### S07 (04 Dec 2026)

- `services/field-service.js` resolves legacy request approval and rejection deliveries using the related vehicle request's requester ID when a delivery lacks a user ID. NDL-002 resolves to the requester of REQ-0029. The app calls FieldService for demo Reset and transport-run synchronisation.
- `services/storage-service.js` publishes a browser reset signal and discards the app outboxes when sample data is restored. Open phones close their sheets and return to Login even if the reset writes identical shared data. The seed and its version stay the same.
- `components/header/header.js` opens the Reset confirmation after the Prototype tools modal closes. The shared confirm button in `components/ui.js` waits for the modal to finish opening, so confirming during the transition cannot leave the dialog stuck.
- `components/header/header.js` also disables Prototype tools → Reset on its first click, so a double click opens one confirmation.
- The demo page, app home-screen assets, demo script and deployment guide ship with the combined admin and app prototype.
- Phone approvals leave optional remarks empty unless the PM entered one. This keeps the actual PM reviewer and any typed remark in the shared fields.

## Version 1.1 (change rollout, Dec 2026)

v1.1 is a separate prototype built beside the frozen v1.0 (`FDMS_Admin_Panel_Prototype_Final`, commit `6c21c62`). It follows `Internal/Change Specification v1.1 (Final).md`, session by session, as in `Internal/Change Rollout Bible.md`. Its browser data uses its own keys (`fdms11_…`), so v1.0 and v1.1 can run on the same origin without touching each other's data or logins. The admin login and the app's presenter panel carry a "v1.1" tag.

### R1 (17–18 Dec 2026): data model 3.2, seed 3.2.0, shared rules
The data and the rules change here. The screens stay the v1.0 screens, kept working; the new screens come in R7 (web panel) and R8 (app).
- **Seed 3.2.0** (`Deliverables/.build-prototype-seed-v1.1.js`, data model 3.2):
  - departments with the built-in General (company);
  - nine department heads (USR-128..136), who log in to the app;
  - employees as records without a login (`email` null, `app_access` false);
  - vehicle types, including outside-only ones;
  - one task entity for requests and trips (`jobTasks`), with priorities Emergency / Fixed / Flexible;
  - the request timeline, outside bookings, driver change requests, breaks, vehicle custody, bring-back requests and GPS pings;
  - expected passengers on a run without names;
  - the nine demo stories set at 10:30.

  The ids and how to play each story are in `DEMO_DATA_v3.2.md`.
- **Shared rules:** the new `services/request-service.js` (`RequestService`) is used by the panel and the app:
  - requests by department: create, edit (Change requested), cancel by state, Request again;
  - planning: new trip or combined, add to a trip, outside vehicle (planner-picked or the head's own), keep the plan or plan again, Can go with, Suggest order, the driver's day;
  - Job Done outcomes and request closing;
  - the driver's change at the site, with escalation after 10 minutes;
  - breaks, custody and "bring it back";
  - outside bookings;
  - location helpers.

  The actions, as endpoint ideas for the API, are in `app/DATA_CONTRACT.md`, "v1.1 shared rules", and every collection and field is in its "Collections and fields".
- **Changed services:** `ops-service.js` (On break status, breaks out of production hours, outside trips are not duties, the "employees on no run" switch, expected passengers), `field-service.js` (Department Head in, Employee out; Start, Job Done with an outcome and Finish close requests; cancel by the spec 5 table), `storage-service.js` (new collections and settings; new ids keep the collection's width), `trip-sheet-service.js` (expected passengers on runs).
- **Old screens kept working:**
  - Department Head tabs Home / Requests / Fleet (view only) / Me, on the v1.0 requester screens until R8;
  - the presenter panel and `app/demo.html` list heads instead of employees;
  - priorities Fixed / Flexible / Emergency in the trip forms and categories (v1.0 "Normal" reads as Fixed);
  - Settings → Roles shows the four app roles in the spec 3 rows;
  - the user form makes email optional for employees and writes `department_id` and `app_access`;
  - the admin's approve, cancel and on-behalf driver actions call the shared rules.
- **Checks:** `.app-verify-v1.1/rules/run-all.mjs` (data and rule scripts). The v1.0 flows are copied in `.app-verify-v1.1/flows`, adapted to seed 3.2.0. Four that log in as an employee passenger are kept for R8.

### R7 (21 Dec 2026): the web admin panel, spec 13
Every row of the spec 13 web table now works in the panel, on the R1 data and rules. The seed (3.2.0), the ids and the app's screens did not change; the app's own v1.1 screens come in R8.

- **Settings**
  - **Departments** (new): add, rename, deactivate, delete an unused one, and move people, all or some, to another department. General (company) is protected.
  - **Roles & permissions:** the Department Head column and the three new switches (request for any department, arrange outside vehicles, live map).
  - **Lists and types:** break types (one in use is switched off, not deleted) and vehicle types with "Outside only".
  - **Trip categories:** the Emergency switch and the three priorities.
  - **Company and rules:** nearby distance, driver-change answer time, arrival radius, location interval, and the "employees on no run" switch.
- **People:** App Users and Employees are two pages. A head and an employee need a department; employees need no email; an empty Employees page says that staff runs work without names.
- **Locations:** one search box (saved places, then "Google results (demo)", then "Drop a pin"), a map with a pin that can be dragged, the "To check" filter and "Merge into…", which moves every reference. The same place search is used in every form of the panel.
- **Trip requests:** department, priority and time window; Emergency first, then Fixed by time, then Flexible by its limit; filters, also from the address (`?status=open&priority=Fixed`). Requests on behalf of a department, edit, cancel, "What changed" with Keep the plan / Plan again. The approve dialog has one button that follows the chosen way: new trip, add to a trip, combine, outside vehicle, or the department arranges it.
- **Trip sheets:** department (General by default), three priorities, the driver's day with "Add to this trip", Suggest order on the stops on the screen, company or outside vehicle. The detail page shows outcomes and remarks, the driver's change requests on a small map, the requests on the trip, the outside booking, and a Route tab from the recorded positions.
- **Outside vehicles** (new, under Trip Sheets): To arrange, Booked, Completed, Cancelled; record or change the booking, mark done, cancel. No tracking and no driver app.
- **Fleet board:** On break, who holds a vehicle and where, "Ask to bring it back" with the driver's answer, Outside vehicles today, and a Map tab with the last seen time and the track.
- **Dispatch calendar:** breaks on the driver rows, outside vehicles, and the flexible requests waiting this week.
- **Timetables and the daily chart:** passengers are optional, with an expected number instead; PDF and "Copy as text" for Teams; the WhatsApp button is gone.
- **Dashboard:** open requests by priority, changes waiting, outside vehicles to arrange, vehicles with drivers.
- **Reports:** department filter and column (utilisation, trips, punctuality); trip stops in punctuality; breaks in driver hours; the Outside vehicles report.
- **Notifications** show the v1.1 events. Closing a **vehicle issue** needs a comment.

**Rules changed in R7** (all in `services/request-service.js`, so the app follows them too)
- **Cancelling a trip** that carries requests sends each request back to Pending with its tasks and tells the requesters (`cancelTrip`). In v1.0 the requests stayed behind on a cancelled trip.
- **Editing a trip** keeps the tasks of its requests: they can be reordered but not removed or changed there (`saveTripStops`). A combined trip also keeps the goods or passengers its requests brought.
- **A combined trip** counts the passengers of all its passenger requests, also next to goods.
- **Another driver or vehicle:** the driver who loses the trip and every requester on it are told, from the panel and from the app (`tellReassigned`).
- **Approving with a driver who is in production** asks for the release first.
- **One task on the driver's behalf** can be done, partly done or not done, with a remark.
- **Suggest order** says when it adds distance to keep a fixed time, and works on a trip that is not saved yet.
- "Add to this trip" is offered only for a company trip that has not started.
- A driver's change that nobody answers goes to the planners on time, on every page.
- **New ids keep the width of their list** (DEP-09 after DEP-08, VT-10 after VT-09).

**New shared parts:** `components/map.js` (Leaflet 1.9.4, in `assets/vendor/leaflet`, with OpenStreetMap tiles), `components/place-picker.js` and `services/place-service.js`. The map pictures need the internet; everything else works offline. The Google results are a fixed demo list; Google is never called.

**Checks:** the flows `.app-verify-v1.1/flows/r7-*.mjs`, one per area; `verify.mjs admin --session R7` opens every page at 1440 and 1100 px; `rules/run-all.mjs` has two new scripts, `places` and `office`.

### R8 (21 Dec 2026): the mobile app, spec 13
Every row of the spec 13 mobile table now works in the app, on the same data and rules as the panel. The seed (3.2.0) and the ids did not change.

- **The employee login is gone:** no Employee persona and no E01 home. My transport (A09) stays for a person with staff transport.
- **Department head** (new role in the app): Home with the changes waiting for an answer, the outside vehicles to book and the department's requests; Requests; Fleet, view only; Me.
- **Requests:** department, category, the priorities each category allows, a place search (saved places, Google demo results, a pin on the map), several stops, goods or passengers, "My department arranges it". Change, cancel by the spec 5 table, history, and Request again for what was left.
- **Approve a change** (H02): the old and the new place on a map, the reason, and the time to answer by. After 10 minutes the planners can answer too.
- **Driver**
  - Today: Take a break and End break, the vehicle the driver keeps, and "Please bring it back" with On my way or Can't now.
  - Trip: "You are at … Mark reached?", Open in Google Maps, Job Done as Done, Partly done or Not done with a remark, Request a change, and the notice that the location is shared.
  - End of the day: the reading and "Where is the vehicle tonight?".
  - The trip sheet and My hours show breaks; a run without names shows the expected number; the vehicle page shows how an issue was repaired.
- **Production manager**
  - Home: open requests by priority, driver changes, outside vehicles to arrange, vehicles held.
  - Trips: department and status filters; results, change requests, the outside block and Stop order on the trip.
  - New trip: department, places and stops, priority, the driver's day with "Add to this trip", a company or an outside vehicle.
  - Requests: Can go with, and four ways to approve: new trip, add to a trip, combine, outside vehicle. Keep the plan or plan again after a change.
  - Fleet: who holds a vehicle, where and since when, and "Ask to bring it back"; the Live map; Outside vehicles.
- **Management:** the live map, and a department filter on every report.
- **Presenter:** Move Joshy near the next stop, Pass 10 minutes, and a quick switch between Shaji, Jayesh and Joshy. `app/demo.html` shows the panel with two or three phones and has a story script for stories 2, 3 and 6.
- **"Copy for Teams"** replaces the WhatsApp text in the trip sheet and the daily chart.

**Rules changed in R8** (in `services/request-service.js` and `field-service.js`, so the panel follows them too)
- **A change to an approved request** is always compared with what was approved, also when it is changed twice. Putting everything back takes the change back. New stops wait until the planner decides: Plan again uses them; Keep the plan is refused when the stops, the load or the vehicle type changed, or when there are too few seats.
- **A stop on hold** is skipped by the driver. If the trip ends before the planner decides, the stop leaves the trip and is planned again.
- **Finish trip** asks for a reason for each stop that has no result.
- **Breaks and vehicles:** a break blocks Start; a vehicle that goes out on a trip or a run is no longer "kept", and an open "bring it back" closes by itself when the vehicle is back.
- **An Emergency trip** planned from a request reaches the driver as the full-screen alert.
- **Flight and hospital details** have their own fields, and stand once in the note for the driver.
- **Messages of the same second** keep their order.

**Changed in the web panel with it:** the request page shows the asked stops of a change, the flight, hospital and attachment; the fleet board uses the shared words for a held vehicle; a repeated trip keeps its vehicle type.

**Different from the Stitch designs, on purpose**
- P03 has no "Edit time" and P04 no "Repeat this trip": both are in the web panel.
- P05 has Review on each card; Reject is on the request page, with its reason.
- P04 asks for the start and the expected end, not for the first stop time and a duration.
- The reports keep the v1.0 bars, with From, To and Department; the ring, the daily trend and the "By driver" list of the designs are not built.

**Checks:** `verify.mjs app --session R8` (every app login, the states of every new screen, 393 and 360 px, and `--foldable`); `flows/r8-*.mjs`, with one flow for each of the nine stories; `tools/design-pairs.mjs` puts each screen next to its design.

### R9 (22 Dec 2026): QA, the demo script, the package
No new screens. The ids and the rules did not change; the seed is 3.2.1 after the names and phones change below.

- **`DEMO_SCRIPT.md`** is new: the nine stories played as one day on `app/demo.html`, with one reset, what to tap and what to say. A test plays it button by button (`flows/r9-demo-script.mjs`).
- **Fixed**
  - A push or an emergency alert stayed on the screen for a few seconds when another person logged in on the same phone. It now goes away with the person it was for.
  - Request a vehicle: the hint under "Add a photo or a file" ran into the title.
- **The black button is always there on a phone** (Sarath, 22 Dec). It opens the presenter panel: log in as another person, move Joshy, pass 10 minutes, reset. In v1.0 it needed the link `?presenter=1`, so the installed app never had it. It stands above the bottom buttons, and moves to the top while a sheet or the emergency alert is open, so it covers no button. Test: `flows/r9-black-button.mjs`.
- **Names and phone numbers** (Sarath, 22 Dec; seed 3.2.1, so browsers load the new sample data by themselves)
  - Employees (records without a login) have a first name only. The last name is gone from the sample data, the form, the export and the import; an old import sheet with a last name or phone still works, and those columns are ignored. Lists add the employee ID, because many first names are the same.
  - No employee or app user has a phone number: not in the data, lists, forms, export or import, not on Me, and not in messages or in the text shared with a guest. The buttons to call a driver, a requester or the production manager are gone; a requester whose trip has started gets "Call the office" (the number behind Help).
  - App users keep their last name. Phone numbers of stop contacts, visitors, outside drivers, a driver's emergency contact, the web administrators and the company stay.
- **Docs:** `README.md`, `SCREEN_COVERAGE.md` (every changed screen with its story and its test), `DEPLOYMENT_GUIDE.md` (the new folder `/FDMS-v1.1/` next to v1.0).
- **Package:** `FDMS_Prototype_v1.1_Admin_and_App.zip`, made with `.app-verify-v1.1/package.sh`.

**Checks:** `run-flows.mjs` runs every flow one at a time and prints one line per flow. The results are below.

| Check | Result |
|---|---|
| Flows, old and new | 90 of 90 pass, 1,880 checks (before the names and phones change) |
| Flows after the names and phones change | all 91 pass: a full run in four lanes, then the flows touched by the last fixes again |
| Rule scripts | 11 of 11 pass |
| App, every login and screen, 393 and 360 px | 370 screens, 0 problems |
| App on the foldable | 377 screens, 0 problems |
| Web panel, 1440 and 1100 px | 85 screens, 0 problems |
