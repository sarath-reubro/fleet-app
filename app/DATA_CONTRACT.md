# MSPV Transport app: data contract (API brief)

For Athulya's Laravel API. Each app action in the prototype goes through `services/field-service.js` (`FieldService`). This file lists, for each action, what the real API must support. Sessions add entries as they build actions (bible Part 2.6).

**Status R1 (v1.1, data model 3.2, seed 3.2.2).** The v1.1 shared rules live in `services/request-service.js` (`RequestService`), used by the app and the web panel alike; the actions R2 turns into endpoints are in "v1.1 shared rules" below, and every collection and field (old and new, with meanings and allowed values) is in "Collections and fields" at the end. Where a v1.0 row below conflicts with those two parts, they win. The web panel (R7) and the app (R8) use these rules; what they added is marked *(R7)* and *(R8)*.

**Status S05 (v1.0).** Employee requests and transport (S02), driver execution, delays and POD (S03), vehicle, issues, odometer, on-call availability, trip sheet, hours and offline (S04), and production manager dispatch, approvals, fleet, chart and release (S05).

## Conventions
- **Auth.** The app user is a `users` record with `status = 'Active'`, `app_access` not false, and one of these roles: `Department Head` (v1.1), `Driver`, `Production Manager`, `Management`. **v1.1: employees have no login** (`email` null, `app_access: false`; spec 3); the login answers "This account has no app access. Ask your administrator." There is no admin role in the app. A driver's profile is the `driverProfiles` row with `user_id` = the user. The API reads the user from the token, never from the request body.
- **Permissions.** Every optional feature checks the role permission from Settings → Roles & permissions (`rolePermissions`) **and**, where one exists, the user flag:

  | Permission | User flag | Used for |
  |---|---|---|
  | `own_transport` | `users.transport_required` | My transport, "not travelling" |
  | `request_vehicle` | `users.can_request_vehicle` | Request a vehicle, My requests |
  | `create_trips` | — | New trip (PM) |
  | `approve_requests` | — | Approvals (PM). Never your own request |
  | `view_fleet_board` | — | Fleet |
  | `view_daily_chart` | — | Daily chart |
  | `view_reports` | — | Reports |
  | `driver_functions` | — | Driver screens |
  | `report_issues` | — | Report a vehicle issue |
  | `release_drivers` | — | Release from production |
  | `request_any_department` *(v1.1)* | — | Request for another department or General (PM, Management) |
  | `arrange_outside` *(v1.1)* | — | Be the arranger of an outside vehicle (PM, Department Head) |
  | `view_live_map` *(v1.1)* | — | Live map (PM, Management; heads always see their own trips) |

  v1.1 defaults are spec 3 (PM, Department Head, Driver, Management). Department scope: a head acts only on its own department's requests and tasks (`RequestService.can`, `actsForRequester`, `taskView`).

  The server enforces the same checks. The app only hides what is not allowed.
- **Time.** Every action carries the time it happened (`at`, ISO local time, Asia/Dubai, `YYYY-MM-DDTHH:mm:ss`). The offline outbox (S04) replays actions with their original `at`. The server stores `at` as given and its own receive time separately.
- **Actor.** Records written from the app name the user as "<first> <last> (app)" in `created_by` / activity-log `admin_name`, so the admin panel can tell phone actions from desk actions. In the API, store the `user_id` and render the name.
- **Activity log.** Each action writes one `activityLogs` entry with the module and wording the admin panel uses (`ActivityLogService.log(module, action, description, related_type, related_id)`).
- **Validation errors** return per field (`{ errors: { field: "message" } }`). The app shows them under the field.
- **Statuses** use the admin's words: Assigned, On Trip, Completed, Cancelled, Pending, Approved, Rejected, Delayed, Emergency.
- **Photos** are JPEG, at most 1024 px on the long side, quality 0.7 (about 150 KB). The prototype stores a data URL. The API takes a multipart upload and returns a URL.
- **Live updates.** The prototype shares browser storage with the admin panel. The real build uses push notifications plus a refresh on app resume. Lists must be cheap to re-fetch.

## Notifications
- **To an app user:** a `notificationDeliveries` row, created through `OpsService.notifyEvent(eventKey, recipient, title, message, related)`.
  - `recipient` is `{driver_id}`, `{user_id}` or `{label}`. The row stores `to` (display name), **`to_user_id`** (S01: a driver resolves to the driver's user) and, when given, **`related_type`** and **`related_id`** (S01). It also stores `channels` from the event's template (default `['Push']`), `time` and `status: 'Sent'`.
  - A user's inbox = rows with `to_user_id` = the user. Seed rows that have no `to_user_id` match on the full name, or on the first name when no other user has it.
  - **`read_at`** (S01, new field): set when the user opens or reads the message.
  - Tapping a push opens `related_type` / `related_id`. Without them, the app looks for a `TRP-`, `REQ-` or `RUN-` number in the text. Otherwise it opens Alerts.
- **To the administrators:** a `notifications` row through `NotificationService.notify(title, message, related_type, related_id)`. Used for things an admin must act on: requests, flags, issues, on-call unavailability, "not travelling".
  - **`severity`** (S03, new field): `'critical'` on a driver's flag, and (S04) on "Urgent: Vehicle Not Motorable" and "On-call driver not available". The web panel's Notifications page does not show it yet; the real build should sort critical first and colour it red.
- **v1.1 event keys** (each has a `notificationTemplates` row; `notifyEvent` sends nothing when the template is off): `request_submitted` (now to every planner, with department and priority), `emergency_request`, `request_changed`, `request_cancelled`, `task_cancelled_by_requester`, `trip_updated`, `driver_change_asked`, `driver_change_escalated`, `driver_change_decided`, `outside_to_arrange`, `outside_booked`, `bring_back`, `bring_back_answer`, `task_partly_done` (the remark; with "Use Request again" when it closes the request), `request_closed` (only when a request closes Partly done on another task), plus templates for v1.0's `trip_started` and `trip_completed` (to every requester on the trip; an outside trip's Mark done sends `trip_completed` too). Every v1.1 delivery carries `to_user_id` and `related_type` / `related_id`.
- **Event keys** the app adds in v1.0 (no template needed; the default channel is Push): `request_submitted`, `request_cancelled`, `run_delay`, `trip_started`, `trip_completed`, **`trip_delay`** (S03, not in the bible's list: a trip delay told to the requester), `driver_flag`, `oncall_unavailable`, **`oncall_available`** (S04, not in the bible's list: the driver is available again), `issue_reported`. Existing keys the app receives: `trip_assigned`, `trip_changed`, `trip_cancelled`, `emergency_trip`, `request_approved`, `request_rejected`, `cover_assigned`, `run_changed`, `production_release`.

## Read endpoints (S01 helpers)
| Prototype | Endpoint idea | Who | Returns |
|---|---|---|---|
| `FieldService.me()` | `GET /app/me` | any app user | the user record (no password fields), role, permissions resolved with the user flags |
| `FieldService.myDriver()` | part of `GET /app/me` | drivers | the `driverProfiles` row: type, duty hours, weekly off days, licence |
| `FieldService.can(perm)` | part of `GET /app/me` (`permissions: {perm: bool}`) | any | — |
| `FieldService.inbox(userId)` | `GET /app/notifications` | any | the user's deliveries, newest first: `id, event, title, message, time, read_at, related_type, related_id` |
| `FieldService.unreadCount()` | `GET /app/notifications/unread-count` (or a field of `/app/me`) | any | number |
| `FieldService.now()` | server time header | any | the demo clock in the prototype; the server time in production |
| `FieldService.myTransport(userId, from?, to?)` *(S02)* | `GET /app/my-transport?from=&to=` (default today + 7 days) | `own_transport` | one entry per ride: `id, run_number, date, name, run_type, status, planned_start/end, is_projected`, `pickup` / `drop` `{name, planned_time, actual_time, reached}`, `state {key: scheduled\|onway\|arrived\|cancelled\|absent, label, detail}`, `delay {minutes, reason, reported_at}` (latest delay of the run that day), `absent, absence_reason`, `vehicle {registration_number, make, model, photo}`, `driver {name, phone}`. Days without a run record come from the timetable plan (`is_projected: true`). Runs the user drives are left out. |
| `FieldService.nextRide(userId)` *(S02)* | first entry of the above that is not over | `own_transport` | one ride or `null` |
| `FieldService.myAbsences(userId)` *(S02)* | `GET /app/absences` | `own_transport` | the user's Active `employeeAbsences` from today on |
| `FieldService.myRequests(userId)` *(S02)* | `GET /app/requests` | `request_vehicle` | the user's `vehicleRequests`, newest first, each with its linked job (status, vehicle, driver) |
| `FieldService.helpContact()` *(S02)* | part of `GET /app/me` | any | `settings.company.phone`, else the first active administrator's name + phone |

## Write endpoints
| Prototype | Endpoint idea | Who | Request | Writes | Notifies | Rules |
|---|---|---|---|---|---|---|
| `FieldService.markRead(deliveryId)` | `POST /app/notifications/{id}/read` | the recipient | — | `notificationDeliveries.read_at = at` | — | only your own message; reading twice keeps the first `read_at` |
| `FieldService.markAllRead(userId)` | `POST /app/notifications/read-all` | the recipient | — | `read_at = at` on every unread delivery of the user | — | one batch write |

### Account (S02)
| Prototype | Endpoint idea | Who | Request | Writes | Rules and errors |
|---|---|---|---|---|---|
| `FieldService.login(email, password)` | `POST /app/login` → token | anyone | `email, password` | success: `users.failed_login_attempts = 0`, `locked_until = null`, `last_login = at` (**new field**). Wrong password: `failed_login_attempts + 1`; at **5**: `locked_until = <today>T23:59:00` | Same rule as the admin login (`authentication-service.js`). Errors: unknown email or wrong password → `password: "Wrong email or password."` (+ "N tries left"); `locked_until` set → "Your account is locked…"; `status != Active` → "Your account is not active. Contact your administrator."; Admin role → "use the web panel". Only `Employee, Driver, Production Manager, Management` may log in. An admin unlocks from Users → Unlock account. |
| `FieldService.logout()` | `POST /app/logout` | user | — | — (the server drops the token and the push registration) | — |
| `FieldService.changePassword(current, next, {forced})` | `POST /app/password` | user | `current` (not when forced), `next`, confirmation checked in the app | the user's password; `must_change_password = false` | `next` must pass `ValidationService.isStrongPassword` (8+ chars, upper, lower, digit, symbol) and differ from the current one. When `users.must_change_password` is true, every other endpoint answers 403 `password_change_required` and the app opens the forced screen (A05). |
| `FieldService.requestCode(email)` | `POST /app/password/forgot` | anyone | `email` | a 6-digit code, valid 5 minutes, 5 tries (prototype: `sessionStorage`, shown in a "Demo code" note) | Always answers OK, even for an unknown email (don't reveal accounts). Production emails the code. |
| `FieldService.verifyCode(code)` | `POST /app/password/verify` → reset token | anyone | `email, code` | tries counter | Wrong → "That code is not right." Expired or 5 tries → "Ask for a new code." |
| `FieldService.resetPassword(next)` | `POST /app/password/reset` | holder of the reset token | `token, next` | the password; `must_change_password = false`, `failed_login_attempts = 0`, `locked_until = null` | Same strength rule. |

**Passwords in the prototype:** a new collection, **`appCredentials`** `{id: 'APC-…', user_id, password, updated_at}`, one row per user who changed their app password. No row = the demo password `Demo@123`. The seed has none, so Reset clears them. In the real build this is the user's hashed password, shared with the web login; never store plain text.

### Not travelling (S02)
| Prototype | Endpoint idea | Who | Request | Writes | Notifies | Rules |
|---|---|---|---|---|---|---|
| `FieldService.markNotTravelling(userId, from, to, reason)` | `POST /app/absences` | the employee (`own_transport`) | `from_date, to_date, reason` | `employeeAbsences` `{user_id, from_date, to_date, reason, status: 'Active', created_by: '<name> (app)'}` (same shape as the admin's Users → absence); then the future runs are re-synced, so the user leaves the passenger lists of those days; activity log `Users / Update` "<name> not travelling <from> to <to>: <reason>" | admin inbox "Not travelling" (`related_type: 'user'`) | `from ≥ today`, `to ≥ from`, at most 60 days, reason required, no overlap with an Active absence ("You are already marked not travelling …"). The admin chart shows "Not travelling today: <name> (<reason>)". |
| `FieldService.cancelNotTravelling(absenceId)` | `DELETE /app/absences/{id}` | the same employee | — | `status: 'Cancelled'`; runs re-synced; log `Users / Update` "… travelling again …" | admin inbox "Travelling again" | own Active entries only |

### Vehicle requests (S02)
| Prototype | Endpoint idea | Who | Request | Writes | Notifies | Rules |
|---|---|---|---|---|---|---|
| `FieldService.createRequest(form)`, `editRequest(id, patch)` *(v1.1: = `RequestService`, see below; the v1.0 `submitRequest` is gone)* | `POST /app/requests`, `PATCH /app/requests/{id}` | `request_vehicle` (role + `users.can_request_vehicle`) | the v1.1 form | see "Requests" in the v1.1 shared rules | see there | see there |
| `FieldService.cancelRequest(id, reason)` *(v1.1: = `RequestService.cancelRequest`, see below)* | `POST /app/requests/{id}/cancel` | the requester, or a head of the request's department | `reason` | request `status: 'Cancelled'`, `cancel_reason`; if a trip is linked and not started: job `status: 'Cancelled'`, `cancel_reason: 'Request cancelled: <reason>'` + a `jobStatusLogs` line. Log `Vehicle Requests / Cancel` "Cancelled <REQ>: <reason>" (the admin's wording). | the driver: `trip_cancelled` (`related: job`); admin inbox; PMs: event **`request_cancelled`** | Own request only; status Pending or Approved; refused once the trip is On Trip or Completed ("The trip is already on the road. Call the driver or a production manager."). |

**Approval and rejection** from a PM use the S05 endpoints below. The admin sends `request_approved` without a related ID, so the app resolves the request from its number. PM rejection sends `request_rejected` with the reason. The admin's rejection currently updates the record and the admin inbox.

## Driver (S03)
All driver endpoints need the `driver_functions` permission and a `driverProfiles` row for the user. A driver acts only on the runs and trips assigned to them (`driver_id`): anything else is 403 "This run / trip is not assigned to you." Each write carries `at` (the moment of the tap); the server stores it as the actual time.

**Mirrors.** Each write below is the same write the web panel makes when an administrator updates a duty on the driver's behalf (`pages/daily-transport/daily-transport.js` progress modal and "Driver taps Start"; `pages/jobs/jobs.js` on-behalf buttons, POD, "Driver taps Start / Job Done"), **without** `updated_by_admin` / `admin_reason` / `added_by_admin`. The panel uses those flags to show "(by admin)": a tap from the phone has none.

### Read endpoints
| Prototype | Endpoint idea | Returns |
|---|---|---|
| `FieldService.driverToday(userId)` | `GET /app/driver/today` | `driver` (profile + user), `status` (`OpsService.getDriverStatusAt`: Driving / Due now / Not started / Free / In production / On call / Off duty, with `until` and `detail`), `onCall` (roster row if on call now), `partTime`, `inWindow`, `beforeWindow`, `window {start, end}` (duty hours), `weeklyOff`, `leave`; **`now`**: the duty on the road, else the one due now, else the next one; `overdue` (open duties whose time has passed: the web Fleet Board shows them as "Not started"); `upNext` (the rest, by time); `done` (completed today); `tomorrow {date, runs, trips, weeklyOff, leave}`. Each duty: `kind run\|trip, id, ref, date, start/end (minutes), status, emergency, title, short, icon, startText, endText, revised, sub (route · passengers), progress {done, total, unit}, next (the one next action, below), delay (latest, today), nextPlace, vehicle, flag, isGoods, phase` |
| `FieldService.driverTrips(seg)` | `GET /app/driver/trips?seg=today\|tomorrow\|later\|done` | days `[{date, items: [duty…]}]`: today; tomorrow; later = the 6 days after tomorrow (runs not generated yet come from the timetable, `projected: true`); done = completed in the last 7 days, newest first. Runs and trips mixed, by time. Cancelled duties are left out. |
| `FieldService.runView(runId)` | `GET /app/driver/runs/{id}` | `run`, `vehicle`, `stops[]` (seed stop fields + `name`, `maps` (Google Maps link when the location has `latitude`/`longitude`), `on[]` / `off[]` = `{id, name, phone}` of the passengers getting on / off there), `passengers` (count), `reached`, `next`, `delay` (latest) + `delays[]`, `handovers[]` (the run's `assignment_history` rows of type Hand-over, written by the web panel's hand-over), `flag` |
| `FieldService.tripView(jobId)` | `GET /app/driver/trips/{id}` | `job`, `cat` (`tripTypes` row), `isGoods`, `isAirport` (category has `flight_details`), `icon`, `points[]` (pick-up points and tasks by `sequence`: `kind pickup\|task, label, name, maps, done`), `start`, `dest`, `returnTo`, `delays[]`, `request` + `requester {name, phone}` (when the trip came from a request), `flag`, `vehicle`, `endTime` (revised end, else expected end) |

**`next`** (the driver's one big action) is computed by the server or the app from the record: run → `start` (any time on its date; the app asks "This is planned for 18:35. Start now?" when more than 30 min early) → `reach` the next stop in order → (last stop completes the run). Trip → `start` → `reach` the next pick-up / `task` (Job Done, the first open one; tasks may be done in any order from the list) → `phase` (Waiting / Returning to <place> when `destination_action` asks for it) → `finish`. A duty on another date → `wait` ("Starts Fri 04 Dec at 10:00"), disabled.

### Write endpoints
| Prototype | Endpoint idea | Request | Writes | Notifies | Rules and errors |
|---|---|---|---|---|---|
| `startRun(runId)` | `POST /app/driver/runs/{id}/start` | `at` | first stop `actual_time = HH:mm`, `status: 'Reached'`; run `status: 'On Trip'`, `actual_start = HH:mm` (a one-stop run is also `Completed`, `actual_end`). Log `Staff Runs / Progress` "<run name>: <stop> reached at HH:mm, run started by the driver". A projected run (not generated yet) is generated first (`materializeProjectedRun`). | — | run on today's date (`at` date = run date: "Start it on that day"); not On Trip / Completed / Cancelled; **one duty on the road at a time** ("Finish TRP-1021 first."); the run has stops. |
| `reachStop(runId, stopId)` | `POST /app/driver/runs/{id}/stops/{stopId}/reached` | `at` | stop `actual_time`, `status: 'Reached'`; on the last stop run `status: 'Completed'`, `actual_end` (and `actual_start` if missing). Log `Staff Runs / Progress` "<run>: <stop> reached at HH:mm[; run completed]". | — | run On Trip ("Start the run first."); **stops in order**: `stopId` must be the first stop not reached ("Reach LV-1 first. Stops go in order.", bible Q3). |
| `reportRunDelay(runId, {reason, minutes, note})` | `POST /app/driver/runs/{id}/delays` | `reason` (Heavy traffic \| Waiting for passengers \| Vehicle problem \| Other), `minutes` 1–240, `note` ≤ 200 (required, 3+ chars, for Other), `at` | `dailyTransportRunDelays` in the seed DRD shape: `run_id, stop_sequence` (the next stop not reached), `event_type: 'Delay'`, `reason` (the chip, or the note for Other), `description` ("Heavy traffic near <last reached stop>[. note]"), `estimated_minutes, reported_by` (driver name), `reported_at, revised_arrival` (next stop's planned time + minutes, not before now), `photo: null`. Log `Staff Runs / Delay`. | each passenger still waiting or on board (drop-off stop ≥ the next stop): **`run_delay`** "HiAce evening running ~10 min late" / "Heavy traffic. Pick-up at LV-2 about 19:30 (planned 19:20)." (their own stop and new time; `related: run`); admin inbox "Delay reported" | run today and not Completed; at least one stop left. The employee's My transport shows "Delayed ~N min" from the latest delay of the run that day. |
| `startTrip(jobId)` | `POST /app/driver/trips/{id}/start` | `at` | job `status: 'On Trip'`, `actual_start = <date>THH:mm`; `jobStatusLogs` "Driver tapped Start". Log `Trip Sheet / Start`. | requester (if the trip came from a request): **`trip_started`** "TRP-1023 has started" with driver, vehicle and route (`related: job`) | trip on today's date; Assigned; one duty on the road at a time. |
| `reachPoint(pointId)` | `POST /app/driver/trip-points/{id}/reached` | `at` | `jobPickupPoints` `reached_at = HH:mm`, `status: 'Reached'`; `jobStatusLogs` "Driver tapped Reached at <place>". Log `Trip Sheet / Progress`. | — | trip On Trip; repeating is a no-op (`already: true`). |
| `completeTask(taskId, {pod?})` | `POST /app/driver/trip-tasks/{id}/done` | `at`; `pod` as below when needed | `jobTasks` `reached_at = completed_at = HH:mm`, `status: 'Completed'`; `jobStatusLogs` "Driver tapped Job Done: <task> at <place>"; with `pod`: the POD write below. Log `Trip Sheet / Progress`. | — | trip On Trip; **any order**. A **delivery task** (text has "deliver") on a **Goods** trip needs a POD for that task (422 `pod`, bible Q6). |
| `setDestinationPhase(jobId, phase)` | `POST /app/driver/trips/{id}/phase` | `phase` Waiting \| Returning, `at` | **new job fields** `driver_phase`, `driver_phase_at`; `jobStatusLogs` "Driver tapped Waiting at destination (<place>)" / "Driver tapped Returning to <place>". Log `Trip Sheet / Progress`. | — | On Trip; every stop and job done; `Waiting` only when `destination_action = 'Wait at Destination'`, `Returning` only for `'Return to Base'` (to `return_location_id`, else the start). |
| `addPod(jobId, {photo, receivedBy, note, taskId})` | `POST /app/driver/trips/{id}/pod` (multipart photo) | `photo` (JPEG ≤ 1024 px) and/or `received_by` ≤ 80, `note` ≤ 200, `task_id` | `job.pod = {photo, received_by, note, time, task_id}`: the web panel's POD shape (no `added_by_admin`); no photo → the panel's "Delivery note" placeholder picture. **New:** `pod.task_id`, and **`job.pods[]`**, every POD of the trip (a trip with two deliveries has two; `job.pod` is the latest). `jobStatusLogs` "Driver added proof of delivery (photo), received by …". Log `Trip Sheet / Update`. | — | On Trip or Completed; at least a photo **or** a name ("Add a photo of the delivery note or the name of the person who received the goods."). |
| `finishTrip(jobId, {pod?})` | `POST /app/driver/trips/{id}/finish` | `at`; `pod` for a goods trip without one | job `status: 'Completed'`, `actual_end = <date>THH:mm`; `jobStatusLogs` "Driver tapped Job Done; trip completed" (the panel's own words). Points not tapped stay as they are (the confirm sheet tells the driver; the log says "(N stop(s) not tapped)"). Log `Trip Sheet / Complete`. | requester: **`trip_completed`** "TRP-1023 completed" | On Trip; a Goods trip needs a POD (`job.pod`, or `pod` in the request). |
| `reportTripDelay(jobId, {reason, minutes, note})` | `POST /app/driver/trips/{id}/delays` | as the run delay; reasons add **Flight late** on airport trips | `jobDelays` in the seed JDL shape: `job_id, reported_at, reason` ("Heavy traffic: <note>"), `estimated_minutes, reported_by, revised_end` (HH:mm), `photo: null`; job **`revised_end`** = (revised end, else expected end) + minutes. `jobStatusLogs` "Driver reported delay: …, about N min (new end HH:mm)". Log `Trip Sheet / Delay`. | admin inbox "Delay reported"; requester: **`trip_delay`** "TRP-1023 running ~15 min late" | trip today, not Completed. The web Fleet Board and calendar use `revised_end`. |
| `flagProblem(kind, id, reason)` | `POST /app/driver/{runs\|trips}/{id}/flag` | `reason` 3–200 (the app sends the chip + optional text: Vehicle problem, Cannot reach the place, Nobody there, I am not well, Other) | **new field `driver_flag = {reason, at, by}`** on the job or the run (the last flag wins); trips also get a `jobStatusLogs` line "Driver flagged a problem: …". Log `Trip Sheet` / `Staff Runs` `Flag`. **The duty stays assigned**: drivers can't decline (proposal "Declining trips"). | admin inbox "Driver flagged a problem" with **`severity: 'critical'`**; every active production manager: **`driver_flag`** "Sreejith P.C. flagged TRP-1023" | not Completed. The administrator or a production manager reassigns if needed. |

**Emergency alert (D08).** No endpoint: when a delivery with event `emergency_trip` arrives for the driver (the web panel sends it when an emergency trip uses the on-call driver), the app shows a full-screen red alert with a beep and vibration, and "Open trip" opens the trip. In production this is a high-priority push (Android: full-screen intent / alarm channel; iOS: time-sensitive notification).

**Not in the prototype, for the real API:** the web panel's runs have no status log like `jobStatusLogs`, so the staff-run taps are visible as the stop times, the run status and the activity log. A `driver_flag` shows in the panel only as the inbox message and the trip log line (no badge on the Fleet Board yet).

## Driver (S04): vehicle, issues, odometer, on-call, trip sheet, hours, offline
Same rules as S03: `driver_functions` and a `driverProfiles` row (reporting an issue needs `report_issues`, which production managers have too); every write carries `at`.

### Read endpoints
| Prototype | Endpoint idea | Returns |
|---|---|---|
| `FieldService.myVehicles(userId)` | `GET /app/driver/vehicles` | `today` (vehicle ids of today's runs and trips in time order, then the on-call vehicle), `others` (`driverProfiles.assigned_vehicle_ids` not used today), `current` (the vehicle on the road now, else the next open duty's, else the first): the Vehicle tab opens on `current`. |
| `FieldService.vehicleView(vehicleId, userId)` | `GET /app/driver/vehicles/{id}` | `vehicle`, `capacity` (seats or load), `motorable` + `blocking` (open Not-motorable issues, `StorageService.getVehicleMotorability`), `eligible` + `reasons` (`getVehicleEligibility`: status, documents, issues), `docs[]` (`vehicleDocuments` + `getDocumentExpiryInfo`: Valid / Expiring soon / Expired), `issues[]` (not Closed, newest first), `service` (next service km / date from `vehicles.next_service_km` / `next_service_date`, "due" when within 500 km or 14 days), `odometer` (below), `duties` (mine today on it), `oncall` (my on-call slots with it). `licenceInfo(userId)`: the driver's licence document and expiry. |
| `FieldService.odometerState(vehicleId, userId)` | (part of the above) | `log` (my `vehicleOdometerLogs` row for the vehicle today, or null), `lastKm` (`lastReading`: the highest of `vehicles.current_odometer` and every start/end km of the vehicle), `needsStart`, `needsEnd`. |
| `FieldService.startReadingFor(kind, id)` | (the app asks before Start) | `{vehicle, lastKm}` when the duty's vehicle has **no reading from this driver today**, else null. The app then shows the odometer sheet before Start run / Start trip. |
| `FieldService.onCallSlots(userId)` | `GET /app/driver/oncall` | my `emergencyOnCallRosters` rows (Active) of today and of yesterday's night still running: `roster, start, end, active` (running now), `label` (On call now / On call tonight / On call today), `window` "18:00–06:00", `available` + `log` (the latest `driverAvailabilityLogs` row for the roster), `vehicle`. |
| `FieldService.driverSheet(date, userId)` | `GET /app/driver/sheet?date=` | The admin's printable trip sheet (`pages/drivers/drivers.js` `#/drivers/trip-sheet/:id`): `driver, date, company`, `rows[]` (`kind, id, ref, title, time` "07:00–08:15", `vehicle` / `vehicleShort` (plate + model), `route` (stops with times, or route and tasks), `status`, `actual` "07:03–08:09", `remarks[]` (delays, late stops, flags, Emergency, POD received by, points not tapped)), `oncall[]` (+ `unavailable` log), `odometer[]` (readings of that day for my vehicles, `km`, `mine`), `summary` (`OpsService.getDriverDaySummary`), `partTime`, `leave`, `weeklyOff`. Dates from 7 days back to tomorrow. |
| `FieldService.driverHours(userId)` | `GET /app/driver/hours` | `today` (`getDriverDaySummary`) and `week` (`getDriverRangeSummary` Monday → today, with `days[]`), `window` (duty hours), `partTime`. Part-time: **Production = duty hours − driving**; permanent: free in duty hours; overtime = driving outside duty hours (the admin's own rules, Part 2.9). |

### Write endpoints
| Prototype | Endpoint idea | Request | Writes | Notifies | Rules and errors |
|---|---|---|---|---|---|
| `logOdometer(vehicleId, 'start', {km, photo})` | `POST /app/driver/vehicles/{id}/odometer/start` | `km` (integer), `photo` (optional JPEG ≤ 1024 px), `at` | `vehicleOdometerLogs` with **exactly the seed ODO-002 fields**: `vehicle_id, driver_id, date, start_km, start_time` (HH:mm), `end_km: null, end_time: null, photo` (data URL or null), `notes: ''`; `vehicles.current_odometer = km`. Log `Vehicles / Odometer` "DXB 10002: start reading 97105 km entered by the driver Joshy" (the admin form's words). | — | one start per driver, vehicle and day ("You already entered the start reading for DXB 10002 today: 97,105 km at 18:25."); `km ≥ lastReading` ("The last reading on DXB 10002 was 97,099 km. Enter that or more."); more than 600 km above the last reading: `{ok: false, warn: true}` until sent again with `confirmHigh`. The app asks before the **first Start of the day on a vehicle**; the sheet is the Start confirm ("Save and start run"). |
| `logOdometer(vehicleId, 'end', {km, photo, confirmHigh})` | `POST /app/driver/vehicles/{id}/odometer/end` | as above | the same row: `end_km, end_time`; **new field `end_photo`** when a photo is sent; `current_odometer` follows. Log "… end reading N km … (63 km today)". | — | a start reading today; `km ≥ start_km` ("The end reading can't be lower than the start (97,105 km)."); more than **600 km in the day** asks again ("That is 795 km in one day. Check the number."). From the Vehicle tab. |
| `reportIssue(vehicleId, form)` (`validateIssue` checks first) | `POST /app/vehicles/{id}/issues` (multipart photos) | `issue_type` (the admin's types: Service Required, Damage, Breakdown, Other), `other_type_desc` (Other), `title` 3–80, `severity` Minor \| Major, `motorability` Motorable \| Not Motorable, `description` ≤ 300, `photos` ≤ 3, `odometer_km`, `at` | `vehicleIssues` with **the seed ISS-002 fields, in the admin form's order** (`pages/vehicle-issues/vehicle-issues.js`): `issue_number` (`ISS-NNN`), `vehicle_id, issue_type, other_type_desc, title, description` (the title when empty), `severity, motorability, reported_by_id` (driver id, or user id for a PM), `reported_by_name, reported_at, odometer_km, photos` (file names `ISS-005-photo-1.jpg`, which is what the admin detail lists), `related_type` / `related_id` (my run or trip on the road with that vehicle, else null), `status: 'Open', corrective_notes: [], assessment_history: [], resolution: null`; **new field `photo_urls`** (the pictures, data URLs; the real API stores files and returns URLs). Log `Vehicle Issues / Create` "Reported ISS-005 on DXB 10002 · Toyota HiAce (Major, Not Motorable)". | admin inbox: Not motorable → **"Urgent: Vehicle Not Motorable"** with `severity: 'critical'` ("… Plan a replacement for its runs and trips."), else "Vehicle Issue Reported"; every active PM except the reporter: **`issue_reported`** "DXB 10002 cannot be driven" / "Issue on DXB 10002" (`related: vehicleIssue`) | Not Motorable makes the vehicle not eligible at once (`getVehicleMotorability`): the admin issue detail lists "These runs and trips need another vehicle" with **Plan replacement** (`#/vehicles/replace/VEH-002?issue=ISS-005`), and the dashboard's Needs attention shows "Runs on a vehicle that cannot be used". A Major + Motorable issue shows under Needs attention → Vehicle issues. The app asks "Take DXB 10002 off the road?" (red) before sending a Not Motorable report. |
| `setOnCallAvailability(rosterId, false, reason)` | `POST /app/driver/oncall/{id}/availability` | `available` false, `reason` 3–200 (the app sends the chip + optional text: I am not well, Family emergency, Vehicle problem, Other), `at` | **`driverAvailabilityLogs`** (a collection `StorageService` already keeps; empty in the seed) `{driver_id, roster_id, date, shift, available: false, reason, at, created_by: '<name> (app)'}`, id `DAV-NNN`. The roster row is **not** changed. Log `On-call / Update`. | admin inbox **"On-call driver not available"** (`severity: 'critical'`, `related_type: 'onCall'`, roster id): "Mansoor is not available for the night on-call Thu 03 Dec 18:00–06:00 with DXB 10004 Accent: I am not well … Find another on-call driver."; every active PM: **`oncall_unavailable`** | my Active roster, today or a night still running; the same state twice writes nothing (`already: true`). |
| `setOnCallAvailability(rosterId, true)` | same, `available` true | `at` | a new `driverAvailabilityLogs` row `available: true` (the latest row wins) | admin inbox "On-call driver available again"; PMs: **`oncall_available`** | — |

**What the web panel does with on-call availability today:** only the inbox message. The roster page, the on-call gap check and the emergency trip's "Use on-call driver" do not read `driverAvailabilityLogs` yet, so an emergency trip could still pick the driver who said no. For the real build: treat the latest `available: false` as a gap (Needs attention "No on-call driver") and skip that driver in "Use on-call driver" (PROGRESS S04 follow-ups).

### Offline (S04)
The app keeps working without a network; the prototype shows it with the presenter's **Offline** switch (an airplane in the status bar and a grey bar "Offline · your taps are saved on the phone · N waiting to send").
- **Queued while offline** (run on the phone at once, sent later): `startRun, reachStop, reportRunDelay, startTrip, reachPoint, reachTask, completeTask, startBreak, endBreak, answerBringBack, bringBackDone, setDestinationPhase, addPod, finishTrip, reportTripDelay, flagProblem, logOdometer, reportIssue, setOnCallAvailability, markRead, markAllRead`. Each is stored in an **outbox** `localStorage['fdms11_app_outbox:<slot>']` `[{id, fn, args, at, user_id, label, ref}]` with **`at` = the moment of the tap**, and shows "Waiting to send" on its run, stop, trip, point, vehicle or on-call card.
- **Refused while offline** ("You are offline. Try again when your phone is back online."): `login, changePassword, resetPassword, markNotTravelling, cancelNotTravelling`, a driver's `askChange`, and every write of a requester or a planner (requests, changes, bookings, places, trips, approvals): they need an answer from the office. Push banners pause.
- **Back online:** the outbox is sent **in tap order** in one batch, each with its own `at`, so the office sees the original times (stop 18:44, not the 19:06 of sending). The activity log line is written when the update arrives (its `time` is 19:06) and its text carries the tap time ("Dugasta reached at 18:44"). A send the office refuses (e.g. the admin cancelled the trip meanwhile) is listed in a sheet; the rest still go. Toast "4 updates sent".
- **Real build:** the same outbox on the device (SQLite / Room / Core Data), sent on connectivity with an idempotency key per item (`id`) so a retry never double-writes; the server accepts `at` in the past (up to 24 h) and answers per item. Photos (POD, issue, odometer) are uploaded first and the items reference them.
- **Prototype mechanics** (not for the real app): while offline, `StorageService.setShadow({replay})` keeps the app's writes in memory and never saves them; on every reload of the shared data (an office change, the clock) the outbox is applied again on top, so the phone still sees the office's changes. Reset (presenter) discards the outbox.

### Not in the prototype, for the real API
- **Daily trip sheet** Print / PDF: the app prints its own A4 layout (`@media print`) with the admin's columns; Share uses the phone's share sheet (`navigator.share`), else the text is copied for Teams. A server PDF (`GET /app/driver/sheet.pdf?date=`) would give one layout for the web and the app.
- The admin's issue detail lists photos by file name; it does not show `photo_urls` yet, nor the odometer `photo` / `end_photo`.

## Production manager (S05)

### Read endpoints

| Prototype | Endpoint idea | Who | Returns |
|---|---|---|---|
| PM Home, `OpsService.getAttentionItems` | `GET /app/dispatch/home` | Production Manager | Dashboard counts across all sites from the dispatch clock and the shared duty engine. Attention items for today and tomorrow in the service's severity order with the related screen or admin link. |
| PM trips and `FieldService.tripView` | `GET /app/dispatch/trips?date=&status=`, `GET /app/dispatch/trips/{id}` | Production Manager | Jobs in time order. Detail adds driver and vehicle, category and route, points and tasks, actual times, trip log, PODs and release. |
| `pmTripOptions(form)`, `pmReassignOptions(job)`, `pmApprovalOptions(request, form)` | `GET /app/dispatch/trip-options` or sub-resources `/trips/{id}/options`, `/requests/{id}/options` | `create_trips` for trips, `approve_requests` for request review | Ordered vehicles with photos, capacity, enabled state and reasons. Ordered drivers with eligibility, conflicts, rank tags and `needsRelease`. Emergency creation also returns the active roster and the best free driver. |
| `pmOpenRequests()` *(R8; was `pmPendingRequests`)* | `GET /app/dispatch/requests?status=Pending` | `approve_requests` | Pending and Change requested, Emergency first, then Fixed by time, then Flexible by its limit (`RequestService.inbox`). A planner cannot decide on an own request. |
| Fleet vehicles and drivers | `GET /app/fleet?at=` | `view_fleet_board` | Active driver accounts and vehicles excluding Retired/Inactive. Use `OpsService.getVehicleStatusAt` and `getDriverStatusAt` semantics and include the live duty, next duty, cutoff time and driver day summary. |
| `dailyChart(date)` | `GET /app/transport/chart?date=` | `view_daily_chart` | Non-cancelled generated or projected staff runs grouped by vehicle, driver and assignment state, planned and actual stop times, boarding and alighting users and groups, absences with reasons, and other non-cancelled trips. The prototype prints A4 from this data and copies the summary as text for Teams. |

### Write endpoints

All require an active Production Manager. They take the action time `at` and need an online connection. Confirm assignments against current data when saving. The prototype batches the linked writes. The API needs a transaction for the resulting trip, activities, request status, release, displacement and notifications. Approve and reject must update a Pending, unlinked request once, including when two people review the same request.

| Prototype | Endpoint idea and permission | Request | Writes and notifications |
|---|---|---|---|
| `createTrip(form)` | `POST /app/dispatch/trips` · `create_trips` | Category, priority, date, start/end, from/to, destination action and optional return location, driver and vehicle. Passenger count/contact and optional flight details, or goods items (material, custom material, quantity, unit and weight). Optional instructions, attachment file name, ordered stops (location, activity, planned time, description). Explicit confirmed release and emergency conflict confirmation when required. | `jobs` in the admin form's Direct Job shape. `job_number = trip_number = TRP-` followed by the next number above the largest stored number (floor 1000). A pickup, start, arrival or combined pickup and drop-off creates a Pending `jobPickupPoints` row. Other activities create Pending `jobTasks`. Default the point time to the start and the task time to the end. Save the trip log and activity log, alert the admin inbox, send `trip_assigned` or `emergency_trip` to the driver. |
| `reassignTrip(id, form)` | `POST /app/dispatch/trips/{id}/reassign` · `create_trips` | `vehicleId, driverId, reason, originalVehicle, originalDriver, confirmRelease` | Update assignment and write the trip log and activity log. Retain On Trip when already on the road and reject a driver change in that state. Send `trip_assigned` to the incoming driver and `trip_changed` to the replaced driver. Notify the admin inbox. |
| `cancelTrip(id, reason)` | `POST /app/dispatch/trips/{id}/cancel` · `create_trips` | Required reason | Set `jobs.status = 'Cancelled'` and `cancel_reason`, log the change and send `trip_cancelled` to the assigned driver. Trips on the road or already closed are locked. Match the admin trip-detail action, which cancels the trip separately from the request. |
| `approveRequest(id, form)` | `POST /app/dispatch/requests/{id}/approve` · `approve_requests` | Confirmed start/end, passenger count, vehicle, driver, optional flight number/remarks and release confirmation | Set request `status: 'Approved', reviewed_by, reviewed_at, approval_remarks, linked_job_id`. Create one Assigned job with source Vehicle Request, `vehicle_request_id`, requester contact, requested route and goods load, confirmed slot and assignment. Write the trip and activity logs. Deliver `trip_assigned` to the driver and `request_approved` with driver and vehicle to the requester. Notify the admin inbox. Refuse own requests and an end at or before the start. |
| `rejectRequest(id, reason)` | `POST /app/dispatch/requests/{id}/reject` · `approve_requests` | Required reason | Set request `status: 'Rejected', rejection_reason, reviewed_by, reviewed_at`. Log and notify the admin inbox. Deliver `request_rejected` with the reason to the requester. Refuse own requests. |
| `releaseDriver(driverId, from, to, jobId)` | Production release within assignment, or `POST /app/dispatch/trips/{id}/release` · `release_drivers` | Trip's assigned part-time driver, confirmed start and end times | Use `OpsService.createRelease` for `driverReleases {driver_id, date, from_time, to_time, reason, job_id, approved_by, status:'Active'}`. Write a release activity entry and send `production_release`. An already existing active release for the driver/trip is returned. Production hours change when the driving is recorded. |

- **Vehicle and driver rules.** The vehicle reasons use the admin trip form's eligibility (on the demo reference date), class, seat/load limits and booking conflicts, in storage order. The create picker shows the trip's class. Approval and reassignment also show disabled vehicles and their reasons. The admin reassignment list evaluates drivers using the original vehicle throughout the dialog. The app preserves that flow. All three use `OpsService.suggestDrivers` for the same rank, licence and conflict tags.
- **Emergency.** Use the scheduled start for the roster lookup. At the default clock the roster driver is busy at the airport and the panel also identifies the best free driver. The roster shortcut selects the roster resources. A staff run keeps its vehicle. A confirmed conflict displaces trips to Pending Assignment, clearing both assignments, or removes the driver from their staff run and records assignment history. Log a call-out in `onCallCallouts` only when the assigned driver is on call at that time. The app and admin both use the roster, with `driverAvailabilityLogs` used by S04 for the driver's availability and alerts.
- **Delivery metadata.** The existing event keys are reused. App dispatch deliveries include `related_type` and `related_id` pointing to the request or trip. The admin rejection path currently sends to the admin inbox. The app additionally sends a requester delivery.
- **Included S04 actions.** A PM can file a vehicle issue from Me or Fleet under `report_issues`. My transport still requires both `own_transport` and the user flag `transport_required`.

## v1.1 shared rules (R1): `RequestService`

`services/request-service.js`. Every action takes an explicit **actor** (`RequestService.actorUser(userId)` for an app user, `actorAdmin()` for the web panel) and an optional `{ at }` (the action time, as the offline outbox replays). It returns `{ ok: true, … }` or `{ ok: false, error, field }` (`field` names the form field for a per-field error). The prototype batches the writes of one action; **the API needs one transaction per action.** Estimates: straight-line (haversine) km, 30 km/h, 15 min per stop; "nearby" = `settings.nearby_km` (3 km); a Fixed time has a ±60 min window.

### Requests (spec 4.1, 4.4, 4.5, 5)
| Action | Endpoint idea | Who | Rules and writes | Notifies |
|---|---|---|---|---|
| `createRequest(form, actor)` | `POST /requests` | `request_vehicle` (+ `users.can_request_vehicle`); own department, or any with `request_any_department`; the admin on behalf (`form.requester_id`) | Form: `department_id, trip_type_id, priority` (Emergency only for `is_emergency` categories; Fixed needs `fixed_at`; Flexible needs `window_from` < `needed_by`), `start_location_id`, `tasks[{location_id, activity, description, contact_name, contact_phone}]` (at least one; each with a place and an activity; what to do ≤ 200), `passengers` / `passenger_names` or `goods_items`, `vehicle_type_id`, `outside_self_arrange` (needs `arrange_outside` and a vehicle type), `purpose` 3–200, `instructions` ≤ 300, `copied_from_request_id`. Writes the request (status Pending, `REQ-` + 4 digits), its `jobTasks` (`job_id` null, `request_sequence`), the v1.0 mirrors (`requested_start/end`, `pickup/drop_location_id`) and `requestEvents`. | planners: `request_submitted` or `emergency_request`; admin inbox |
| `editRequest(id, patch, actor)` | `PATCH /requests/{id}` | requester or a head of the department; planners | Pending: edits in place. Approved, not started: status **Change requested**, `change_request {changes, previous}`, its tasks `on_hold`. In progress: refused ("Phone the production manager"). Closed: refused. | planners: `request_changed` |
| `cancelRequest(id, reason, actor)` | `POST /requests/{id}/cancel` | same as edit; planners | Spec 5 table. Pending → Cancelled. Approved: its tasks leave the trip (a trip left with no tasks is cancelled; one made from this request alone too). In progress: its open tasks close as *Cancelled by requester* and the trip carries on. Returns `{ mode, tripCancelled }`. | driver + planners: `task_cancelled_by_requester` (urgent) or `request_cancelled`; driver `trip_cancelled` when the trip ends |
| `requestAgainDraft(id, actor)` | `GET /requests/{id}/again` | requester's department | A create form copied from a Partly done request with only the unfinished tasks. Nothing is re-planned. | — |
| `requestTimeline(id)` | `GET /requests/{id}/timeline` | who can see it | `requestEvents` in time order. | — |
| `requestsFor(actor)` / `inbox()` | `GET /requests?scope=mine\|department` / `GET /dispatch/requests` | heads: department; planners: Pending + Change requested by priority (Emergency, then Fixed by time, then Flexible by `needed_by`) | — | — |

### Planning (spec 4.2, 4.3, 7)
| Action | Endpoint idea | Who | Rules and writes | Notifies |
|---|---|---|---|---|
| `planNewTrip(requestIds, form, actor)` | `POST /dispatch/trips` (with `request_ids`) | planners | One or several requests (combine) on a new trip: `date, start_time, end_time, vehicle_id, driver_id, allow_conflicts, confirm_release`. Department: the request's, or **General** when several departments. Priority: the highest. The tasks get the trip's `job_id` and `sequence`; requests Approved with `planned_at`, `linked_job_id`. Warnings (not errors): a Fixed stop more than 60 min late. | driver `trip_assigned`; requesters `request_approved` |
| `addToTrip(requestId, jobId, actor)` | `POST /dispatch/trips/{id}/requests` | planners | Adds the request's tasks to a planned (not started) company trip; recomputes end, passengers, department. | driver `trip_updated`; requester `request_approved` |
| `planOutside(requestIds, form, actor)` | `POST /dispatch/outside` | planners | Way A: a trip with `vehicle_mode: 'outside'` (status To arrange), an `outsideBookings` row; `form.vehicle_type_id`, `arranger_user_id` (default the planner; must have `arrange_outside`), `note`. | arranger `outside_to_arrange`; requesters `request_approved` |
| `approveHeadArrangement(requestId, actor)` | `POST /dispatch/requests/{id}/approve-own-arrangement` | planners | Way B: the requesting head arranges (`outside_self_arrange`); approval makes the head the arranger. | head `outside_to_arrange` |
| `rejectRequest(id, reason, actor)` | `POST /dispatch/requests/{id}/reject` | planners | Reason required. | requester `request_rejected` |
| `keepPlan(id, actor)` / `planAgain(id, actor)` | `POST /dispatch/requests/{id}/keep` / `…/plan-again` | planners | After Change requested: keep (tasks off hold, back to Approved, the change applied) or plan again (tasks leave the trip, request Pending; an emptied trip is cancelled; the trip's department is recomputed). | keep: driver `trip_changed`, requester `request_approved`; plan again: driver `trip_changed`, or `trip_cancelled` when the trip empties |
| `canGoWith(requestId)` | `GET /dispatch/requests/{id}/can-go-with` | planners | Planned trips and pending requests that are nearby, in a compatible time, with room (seats / load). | — |
| `suggestOrder(jobId)` / `applyOrder(jobId, taskIds, actor)` | `GET /dispatch/trips/{id}/order` / `PUT …/order` | planners | Three or more open stops, all with map positions. Nearest-next from the start, Fixed stops kept in time order inside their windows; returns the order, times, km before and after, and warnings. | driver `trip_updated` when started |
| `cancelTrip(jobId, reason, actor)` *(R7)* | `POST /dispatch/trips/{id}/cancel` | `create_trips` | Reason required; not once On Trip. Each request on the trip goes back to Pending with its tasks; the trip's own tasks stay on it; an outside booking and a production release are cancelled. `FieldService.cancelTrip` uses it. | driver (or the outside arranger) `trip_cancelled`; requesters `request_changed` |
| `saveTripStops(jobId, stops, actor)` *(R7)* | part of `PATCH /dispatch/trips/{id}` | planners | The trip form's stops. A row with an id is updated in place; a request's stop keeps its request, place, activity and contact and cannot be removed here, only reordered; the trip's own stops can be added, changed and removed. | — |
| `tellReassigned(before, reason)` *(R7)* | inside `POST /dispatch/trips/{id}/reassign` | system | Called after a trip got another driver or vehicle; `before` is the trip as it was. | the replaced driver and every requester `trip_changed` |
| `createDirectOutsideTrip(form, actor)` *(R7)* | `POST /dispatch/outside` without `request_ids` | planners | An outside trip with no request: vehicle type, arranger, date, start, places, stops. Status To arrange. | arranger `outside_to_arrange` |
| `driverDay(driverId, date)` | `GET /dispatch/drivers/{id}/day?date=` | planners | Runs, trips, breaks, releases in time order, with "Add to this trip". | — |

### Driving: Job Done outcomes, closing (spec 4.3)
| Action | Endpoint idea | Who | Rules and writes | Notifies |
|---|---|---|---|---|
| `FieldService.completeTask(taskId, {outcome, remark, photo})` → `applyTaskOutcome` | `POST /app/trips/{id}/tasks/{task}/done` | the trip's driver; the admin on behalf | `outcome` done / partly_done / not_done; remark required unless done (3–300). Writes `outcome, outcome_remark, outcome_at, outcome_photo, completed_at`. A request closes when every task has an outcome: **Completed**, or **Partly done** if any is not done. | requester `task_partly_done` (not done / partly done) |
| `FieldService.startTrip` → `onTripStarted` | `POST /app/trips/{id}/start` | driver | Requests on the trip → In progress; the vehicle's custody ends. | requesters `trip_started` |
| `FieldService.finishTrip` → `onTripFinished` | `POST /app/trips/{id}/finish` | driver | The task that is the trip's end point (`trip_point: 'end'`) gets the finish outcome; a request stop with no Job Done is **not done** ("Trip finished without Job Done for this stop"). Goods trips still need a delivery proof (v1.0). | requesters `trip_completed` |

### Driver change at the site (spec 6)
| Action | Endpoint idea | Who | Rules and writes | Notifies |
|---|---|---|---|---|
| `askChange(jobId, input, actor)` | `POST /app/trips/{id}/changes` | the trip's driver, online, trip On Trip | `kind` move_task (`task_id`) or add_stop (after `task_id`); a saved `location_id` or `new_place {name, address, latitude, longitude, google_place_id, source}`; `what_to_do` required; `note`. Answer by the requester (a head of the department) until `escalate_at` = now + `settings.change_answer_minutes`; trips with no requester (General) go to the planners. | requester `driver_change_asked` |
| `escalateDueChanges()` | server job each minute | system | Waiting changes past `escalate_at` → `escalated_at`. | planners + admin `driver_change_escalated` |
| `decideChange(id, approve, reason, actor)` | `POST /changes/{id}/approve` / `…/reject` | the requester's department until escalation; then planners and the admin too | Approve: the task moves (`moved_from_location_id`) or a stop is added (`new_task_id`); a new place is saved as a location (`source: 'app'`, `needs_check`). Reject needs a reason. `decided_as` requester / planner / admin. | driver + requester `driver_change_decided` |

### Breaks and custody (spec 10)
| Action | Endpoint idea | Who | Rules and writes | Notifies |
|---|---|---|---|---|
| `startBreak(driverId, {break_type, vehicle_id, location_id}, actor)` | `POST /app/breaks` | the driver, not on a trip | Type from `settings.break_types`; place defaults to the driver's accommodation; a kept vehicle opens a custody log (`kind: 'break'`). | — |
| `endBreak(driverId, {vehicle_place, location_id}, actor)` | `POST /app/breaks/{id}/end` | the driver | With a vehicle: base (custody ends), here or other (custody `after_break`). | — |
| `setOvernightCustody(vehicleId, driverId, input, actor)` | part of the end-of-day odometer | the driver | "Where is the vehicle tonight?": base or a place (custody `overnight`). | — |
| `askBringBack(vehicleId, actor)` / `answerBringBack(id, answer, reason, actor)` / `bringBackDone(id, actor)` | `POST /vehicles/{id}/bring-back`, `POST /app/bring-back/{id}/answer`, `…/done` | planners / the holding driver | Answer On my way or Can't now (reason required). Done closes the custody. | driver `bring_back`; the asker `bring_back_answer` |

### Outside vehicles (spec 8)
| Action | Endpoint idea | Who | Rules and writes | Notifies |
|---|---|---|---|---|
| `recordBooking(bookingId, details, actor)` | `POST /outside/{id}/booking` | the arranger or a planner | `supplier, vehicle_number, driver_name, driver_phone` required, `cost` optional (number). Booking → Booked; the trip → Booked. | requester + planners `outside_booked` |
| `markOutsideDone(bookingId, {outcome, remark}, actor)` | `POST /outside/{id}/done` | the arranger or a planner | As Job Done (remark unless done); the trip → Completed; its tasks get the outcome. | requesters `trip_completed`; `task_partly_done` when not done |
| `cancelOutside(bookingId, reason, actor)` | `POST /outside/{id}/cancel` | the arranger or a planner | Reason required; the requests go back to planning. | requesters and planners `request_changed` |

### Location (spec 9)
| Action | Endpoint idea | Who | Rules and writes |
|---|---|---|---|
| pings | `POST /app/location` every `settings.location_interval_s` during a trip or run | the driver | `locationPings {driver_id, vehicle_id, job_id \| run_id, at, latitude, longitude, accuracy_m, speed_kmh, source}`; kept `settings.location_retention_days`. Only while a duty is in progress (the sharing notice says so). |
| `livePositions()` / `pingsFor(jobId)` | `GET /live` / `GET /trips/{id}/track` | `view_live_map`; heads for their own trips | Last position per driver on duty; a trip's track. |
| `arrivalPrompt(jobId, lat, lng)` / `recordGpsArrival(taskId)` | on each ping | the app | Within `settings.arrival_radius_m` of the next stop: "You are at X. Mark reached?"; the arrival time is kept as `gps_arrived_at` and used for punctuality before `reached_at`. |

### The app's own actions (R8): `FieldService`
Each one checks who is logged in and that the action is allowed, then calls the shared rule above. The endpoints are those of the shared rules.

| Prototype | What it adds |
|---|---|
| `reachTask(taskId, {gps})` | `POST /app/driver/trip-tasks/{id}/reached`. Writes `reached_at`; with `gps` (the answer to the arrival question) also `gps_arrived_at`. Refused for a stop on hold or cancelled. |
| `completeTask(taskId, {outcome, remark, photo, pod})` | A delivery on a goods trip needs a proof unless the outcome is not done. A stop on hold is refused. |
| `finishTrip(jobId, {pod, outcome, remark, results})` | `results: {taskId: reason}` for every stop without a result (3+ characters); `outcome` and `remark` are for the trip's own end point. |
| `startRun`, `startTrip` | Refused during a break ("End your break first."). |
| `logOdometer(vehicleId, 'end', {km, photo, tonight})` | `tonight: {place: base \| accommodation \| other, location_id}` is required and sets the overnight custody. |
| `startBreak`, `endBreak`, `answerBringBack`, `bringBackDone`, `askChange`, `breakOptions` | The driver's break, bring-back and change sheets. |
| `createRequest`, `editRequest`, `cancelRequest`, `decideChange`, `recordBooking`, `markOutsideDone`, `cancelOutside` | The department head's actions. |
| `savePlace('google' \| 'pin', place)` | Saves a place from the phone with `source: 'app'` and `needs_check: true`. |
| `planRequests(ids, form)`, `addRequestToTrip`, `approveOutside`, `approveHeadArrangement`, `keepPlan`, `planAgain` | The planner's four ways to approve and the two answers to a change. A Flexible request must start inside its window. |
| `applyStopOrder(jobId, taskIds)`, `addStopsToTrip(jobId, stops)`, `askBringBack(vehicleId)`, `pmArrangers()` | Stop order, "Add to this trip" from the driver's day, bring back, and who may arrange an outside vehicle. |

**New or changed in the shared rules (R8):**
- `editRequest`: the change is kept against the approved request (`change_request {changes, tasks, previous}`); asked stops are written only by `planAgain`; the same values again answer "Nothing changed."; everything put back returns `mode: 'withdrawn'` and the request is Approved. An unknown field is refused.
- `keepPlan`: refused when the stops, the load or the vehicle type changed, or with too few seats.
- `onTripFinished`: a stop on hold leaves the trip (`removed_from_job_id`) and its request stays Change requested.
- `planPreview(ids, form)`, `orderTimes(jobId, taskIds)`, `addToTrip(…, {preview: true})`: the figures and warnings before saving. Ideas: `?preview=1` on the same endpoints.
- `holdOf(vehicleId)`: who holds a vehicle, where, since when, and the open "bring it back". `vehicleTakenOut` ends the custody and the open ask when a trip or a run starts. `bringBackDone` also works after "Can't now".
- `seenText(at)`: "last known" when the last position is older than 5 minutes.
- An Emergency trip planned from a request sends `emergency_trip` to the driver in place of `trip_assigned`.
- Requests have `flight_number`, `flight_time` and `hospital_mode`; the same words stand once in `instructions`.

### Departments (spec 11)
| Action | Endpoint idea | Who | Rules |
|---|---|---|---|
| `departments()`, `departmentInUse(id)`, `createDepartment(name, actor)`, `renameDepartment(id, name, actor)`, `activateDepartment(id, actor)`, `deactivateDepartment(id, actor)`, `canDeleteDepartment(id)`, `deleteDepartment(id, actor)`, `movePeople(fromId, toId, actor, userIds?)` *(R7: create, rename, activate, delete, and moving only some people)* | `GET/POST/PATCH/DELETE /departments` | administrators | General (company) cannot be deleted or deactivated and is never a person's department. A department in use (people, requests, trips) can only be deactivated; move its people first to delete it. |

### Places (R7): `PlaceService`
`services/place-service.js`, no screen code, for the panel and the app (R8). The Google results are a fixed demo list; the real system calls Google Places from the server.

| Action | Endpoint idea | Who | Rules |
|---|---|---|---|
| `search(q)` | `GET /places?q=` | anyone who fills in a place | Saved active places first, then Google results; a result that is already saved is not offered twice. |
| `saveGoogleResult(result, opts)` / `savePin(pin, opts)` | `POST /locations` | same | A Google place that is already saved is reused. A new one gets `source` and coordinates, and `needs_check: true` unless an administrator adds it on the Locations page. |
| `needsCheck()` / `markChecked(id, by)` | `GET /locations?needs_check=1` / `POST /locations/{id}/checked` | administrators | — |
| `usage(id)` / `merge(fromId, intoId, actor)` | `GET /locations/{id}/usage` / `POST /locations/{id}/merge` | administrators | Every reference moves to the kept place; the duplicate becomes Inactive with `merged_into_id`. |

<!-- collections:start (generated by .app-verify-v1.1/tools/contract-catalog.mjs; edit the meanings there) -->

## Collections and fields (data model 3.2)

Every collection the prototype stores, old and new, with each field's meaning, type and allowed values. **New 3.2** marks a collection or field that is not in the v1.0 seed. "→ x" is a reference to collection x. Fields marked *(runtime)* are written by the services but absent from the seed. R2 (API) and R3 (DB) take this as their brief; their names may differ (for example jobs → trips, jobTasks → trip_tasks / request_tasks).

| Collection | Rows in seed 3.2.2 | What it holds |
|---|---:|---|
| `meta` | 1 record | The demo clock and the seed version. Not an API table: the real system uses the server clock. |
| `settings` | 1 record | One settings record (Settings in the web panel). New 3.2 keys drive the shared rules. |
| `roles` | 5 | App and panel roles. 3.2 adds Department Head. |
| `licenceCategories` | 2 | Driving licence categories. |
| `rolePermissions` | 5 | One row per app role: the Settings → Roles & permissions matrix (spec 3). |
| `documentTypes` | 6 | Kinds of vehicle and driver documents with expiry rules. |
| `notificationTemplates` | 29 | One row per event key: who gets it, channels, wording, on/off (spec 13). |
| `locations` | 21 | Places: sites, accommodations, shops, banks, hospitals… 3.2 adds map data and the app/Google source. |
| `vehicles` | 6 | Company vehicles. |
| `employeeGroups` | 12 | Groups of employees who ride the same staff run (accommodation → work site, shift). |
| `users` | 135 | Everyone: employees (records only in 3.2), drivers, production managers, management, department heads. |
| `employeeGroupMembers` | 115 | Who is in which group, from/to dates. |
| `driverProfiles` | 5 | Driver details for users with role Driver (licence, duty hours, weekly off). |
| `admins` | 2 | Web panel administrators. |
| `tripTypes` | 10 | Trip categories (Airport Pick-up, Local Purchase, Emergency Hospital…). 3.2 adds the priority default and the emergency flag. |
| `routes` | 10 | Staff-run routes (start → end). |
| `routeStops` | 0 | Ordered stops of a route (written by the Routes page; empty in the seed). |
| `timetables` | 6 | Staff-run timetables: vehicle, route, days, stops, passengers. 3.2 adds expected_passengers. |
| `timetableDays` | 6 | The weekdays a timetable runs. |
| `timetableStops` | 62 | Ordered stops of a timetable with planned times. |
| `timetablePassengers` | 34 | Who rides a timetable (a group or one user) and between which stops. |
| `driverAssignments` | 8 | Which driver drives a timetable, from/to dates (regular or cover). |
| `driverLeaves` | 3 | Driver leave. |
| `employeeAbsences` | 2 | "Not travelling" days of an employee. |
| `dailyTransportRunStops` | 414 | Stops of one day's run with actual times. |
| `dailyTransportRunPassengers` | 2286 | Who is on one day's run. |
| `dailyTransportRuns` | 41 | One day's staff run generated from a timetable. 3.2 adds expected_passengers. |
| `dailyTransportRunDelays` | 11 | Delays reported on a run. |
| `jobs` | 43 | Trips (trip sheets). In 3.2 a trip carries tasks of one or more requests, has a department (General allowed) and is a company or an outside vehicle. |
| `driverReleases` | 1 | A part-time driver released from production for a trip. |
| `jobPickupPoints` | 1 | Pick-up points of a trip (v1.0 shape; tasks are in jobTasks). |
| `jobTasks` | 33 | One task entity for requests and trips (3.2): a request's stops and activities; once planned, the same rows are the trip's stops (job_id set). |
| `jobDelays` | 1 | Delays reported on a trip. |
| `jobStatusLogs` | 121 | A trip's timeline lines. |
| `vehicleRequests` | 22 | Requests for a vehicle from a department. 3.2: department, priority (Emergency / Fixed / Flexible), several tasks, new statuses. |
| `emergencyOnCallRosters` | 41 | On-call driver and vehicle per day and night shift. |
| `onCallCallouts` | 1 | An on-call driver called out for an emergency trip. |
| `vehicleOdometerLogs` | 40 | Start and end odometer readings per driver, vehicle and day. |
| `vehicleServices` | 7 | Vehicle services and workshop visits. |
| `vehicleIssues` | 3 | Vehicle issues reported by drivers or managers. |
| `vehicleDocuments` | 30 | Vehicle and driver documents with expiry. |
| `notifications` | 10 | The administrators' inbox in the web panel. |
| `notificationDeliveries` | 28 | Every push / email sent to an app user (the app inbox). |
| `activityLogs` | 9 | Audit log of every change (web and app). |
| `departments` **new 3.2** | 9 | New 3.2. The eight departments plus the built-in General (company) (spec 11). |
| `vehicleTypes` **new 3.2** | 9 | New 3.2. Vehicle types; some are for outside vehicles only (spec 8). |
| `requestEvents` **new 3.2** | 52 | New 3.2. A request's timeline: one row per step (spec 4.4). |
| `outsideBookings` **new 3.2** | 3 | New 3.2. The outside vehicle of an outside trip: To arrange → Booked → Completed / Cancelled (spec 8). |
| `tripChangeRequests` **new 3.2** | 1 | New 3.2. A driver's change at the site (move a task, add a stop) and its answer (spec 6). |
| `driverBreaks` **new 3.2** | 3 | New 3.2. Driver breaks (spec 10). |
| `vehicleCustodyLogs` **new 3.2** | 2 | New 3.2. Who holds a vehicle away from base and where: breaks, overnight (spec 10). |
| `bringBackRequests` **new 3.2** | 0 | New 3.2. "Bring the vehicle back" asked by a production manager (spec 10). Empty in the seed. |
| `locationPings` **new 3.2** | 144 | New 3.2. Phone positions during trips and runs, every location_interval_s (spec 9). Simulated in the seed. |
| `vehicleReplacements` | 0 | A replacement vehicle for a timetable while the usual one is unavailable. Empty in the seed. |
| `appCredentials` | 0 (runtime) | App passwords changed from the demo password (prototype only; the real API stores a hash). Not in the seed. |
| `driverAvailabilityLogs` | 0 (runtime) | An on-call driver's "not available" / "available again" (S04). Not in the seed. |

### `meta`
The demo clock and the seed version. Not an API table: the real system uses the server clock.

| Field | Type | Allowed values / reference | Meaning |
|---|---|---|---|
| `reference_date` | date |  | Demo "today". |
| `demo_time` | time |  | Demo clock time (HH:mm). |
| `clock_mode` | string | `demo` | demo (fixed clock) or real. |
| `prototype_version` | string | `3.2.2` | Seed version (3.2.2); a change reloads the seed in browsers. |
| `data_model` **new 3.2** | string | `3.2` | Data model version (3.2). |
| `timezone` | string | `Asia/Dubai` | Asia/Dubai. |
| `planning_days` | number |  | Days ahead the planning views show. |
| `coordinates_note` **new 3.2** | string |  | Map coordinates are demo values. |

### `settings`
One settings record (Settings in the web panel). New 3.2 keys drive the shared rules.

| Field | Type | Allowed values / reference | Meaning |
|---|---|---|---|
| `company` | object |  | Company name, address, contacts. |
| `working_window` | object |  | Normal working hours. |
| `oncall_shifts` | object |  | Day / night on-call shift times. |
| `planning_days` | number |  | Days ahead to plan. |
| `late_start_minutes` | number |  | Minutes after the planned start before "not started" is raised. |
| `punctuality_tolerance` | number |  | Minutes late still counted on time. |
| `expiry_reminder_days` | number |  | Days before expiry to warn. |
| `service_due_km` | number |  | Service warning (km). |
| `service_due_days` | number |  | Service warning (days). |
| `materials` | array |  | Goods materials list. |
| `units` | array |  | Goods units list. |
| `vehicle_types` | array |  | v1.0 vehicle type names (text). 3.2 uses the vehicleTypes table. |
| `vehicle_classes` | array |  | Passenger / Goods. |
| `location_types` | array |  | Location types; 3.2 adds Bank. |
| `leave_types` | array |  | Leave types. |
| `driver_types` | array |  | Driver types. |
| `scheduled_reports` | array |  | Report e-mails. |
| `nearby_km` **new 3.2** | number |  | "Nearby" for Can go with (straight-line km, default 3). |
| `change_answer_minutes` **new 3.2** | number |  | Minutes the requester has to answer a driver change before the planners decide (default 10). |
| `arrival_radius_m` **new 3.2** | number |  | Distance that triggers "You are at X. Mark reached?" (default 150 m). |
| `location_interval_s` **new 3.2** | number |  | Seconds between location pings during trips (default 60). |
| `location_retention_days` **new 3.2** | number |  | Days location pings are kept (default 90). |
| `employees_on_no_run_check` **new 3.2** | boolean |  | Show "Employees not on any run" (default off: names are optional). |
| `break_types` **new 3.2** | array |  | Break types offered to drivers. |

### `roles`
App and panel roles. 3.2 adds Department Head.

| Field | Type | Allowed values / reference | Meaning |
|---|---|---|---|
| `id` | string | e.g. `ROLE-EMP` | Primary key; prefix + number, keeping the width of the collection's ids (JOB-0044 after JOB-0043). |
| `name` | string |  | Role name. |
| `fixed` | boolean |  | Built in; cannot be deleted. |

### `licenceCategories`
Driving licence categories.

| Field | Type | Allowed values / reference | Meaning |
|---|---|---|---|
| `id` | string | e.g. `LIC-LIGHT` | Primary key; prefix + number, keeping the width of the collection's ids (JOB-0044 after JOB-0043). |
| `name` | string |  | Display name. |
| `code` | string | `LIGHT`, `HEAVY` | Short code. |
| `active` | boolean |  | Offered in forms. |

### `rolePermissions`
One row per app role: the Settings → Roles & permissions matrix (spec 3).

| Field | Type | Allowed values / reference | Meaning |
|---|---|---|---|
| `id` | string | e.g. `RP-PM` | Primary key; prefix + number, keeping the width of the collection's ids (JOB-0044 after JOB-0043). |
| `role` | string | `Production Manager`, `Department Head`, `Driver`, `Management`, `Employee` | Role name. |
| `permissions` | object |  | Map permission key → true/false. Keys: create_trips, approve_requests, release_drivers, request_vehicle, request_any_department (3.2), arrange_outside (3.2), view_fleet_board, view_live_map (3.2), view_daily_chart, view_reports, own_transport, driver_functions, report_issues. |

### `documentTypes`
Kinds of vehicle and driver documents with expiry rules.

| Field | Type | Allowed values / reference | Meaning |
|---|---|---|---|
| `id` | string | e.g. `DT-01` | Primary key; prefix + number, keeping the width of the collection's ids (JOB-0044 after JOB-0043). |
| `name` | string |  | Display name. |
| `applies_to` | string | `Vehicle`, `Driver` | Vehicle or Driver. |
| `description` | string |  | Free text. |
| `required` | boolean |  | Must exist. |
| `blocks_when_expired` | boolean |  | An expired one blocks the vehicle / driver. |
| `reminder_days` | number |  | Days before expiry to remind. |
| `status` | string | `Active` | Record status. |

### `notificationTemplates`
One row per event key: who gets it, channels, wording, on/off (spec 13).

| Field | Type | Allowed values / reference | Meaning |
|---|---|---|---|
| `id` | string | e.g. `NT-01` | Primary key; prefix + number, keeping the width of the collection's ids (JOB-0044 after JOB-0043). |
| `event` | string |  | Event key used by notifyEvent. |
| `name` | string |  | Display name. |
| `recipients` | string |  | Who gets it (text for the settings page). |
| `channels` | array |  | Push and/or Email. |
| `text` | string |  | Wording with {placeholders}. |
| `active` | boolean |  | Off = not sent. |

### `locations`
Places: sites, accommodations, shops, banks, hospitals… 3.2 adds map data and the app/Google source.

| Field | Type | Allowed values / reference | Meaning |
|---|---|---|---|
| `id` | string | e.g. `LOC-001` | Primary key; prefix + number, keeping the width of the collection's ids (JOB-0044 after JOB-0043). |
| `name` | string |  | Display name. |
| `type` | string | `Work site`, `Accommodation`, `Hotel`, `Airport`, `Hospital`, `Supplier`, `Bank` | Kind of place. |
| `short_code` | string |  | Short code shown in tight places. |
| `alias` | string, nullable |  | Other names people use. |
| `city` | string | `Dubai`, `Abu Dhabi`, `Sharjah` | City. |
| `address` | string, nullable |  | Address. |
| `status` | string | `Active` | Record status. |
| `notes` | string, nullable |  | Free text. |
| `latitude` | number |  | Latitude (WGS84). Demo values in the seed. |
| `longitude` | number |  | Longitude (WGS84). Demo values in the seed. |
| `google_place_id` **new 3.2** | string, nullable | `demo-gp-al-noor-tools-al-quoz` | Google Places id when picked from search (demo ids in the seed). |
| `source` **new 3.2** | string | `seed`, `google`, `pin`, `app` | How it was added: seed, google (search), pin (dropped pin), app (driver change). |
| `needs_check` **new 3.2** | boolean |  | Added from the app or search; the admin checks and may merge it. |
| `merged_into_id` **new 3.2** | nullable (empty in the seed) | → `locations` | When merged as a duplicate, the place it was merged into. |

### `vehicles`
Company vehicles.

| Field | Type | Allowed values / reference | Meaning |
|---|---|---|---|
| `status` | string | `Active`, `Under Maintenance` | Record status. |
| `other_reason` | string, nullable |  | Why it is out of use (status Other). |
| `maintenance_until` | date, nullable |  | In the workshop until. |
| `base_site_id` | string | → `locations` | Home base (a location). |
| `current_odometer` | number |  | Last odometer (km). |
| `id` | string | e.g. `VEH-001` | Primary key; prefix + number, keeping the width of the collection's ids (JOB-0044 after JOB-0043). |
| `registration_number` | string |  | Plate (DXB 1000x). |
| `registration_date` | date |  | Registration date. |
| `make` | string | `Ashok Leyland`, `Toyota`, `Hyundai`, `Mitsubishi` | Make. |
| `model` | string | `70-seater bus`, `HiAce`, `Yaris`, `Accent`, `Hilux (1-ton pickup)`, `Canter (3-ton)` | Model. |
| `manufacturing_year` | number |  | Year. |
| `vehicle_type` | string | `Bus`, `Van`, `Car / Sedan`, `Pickup`, `Light truck` | v1.0 type text (kept as a mirror of vehicle_type_id). |
| `colour` | string | `White`, `Silver`, `Grey` | Colour. |
| `fuel_type` | string | `Diesel`, `Petrol` | Fuel. |
| `transmission` | string | `Manual`, `Automatic` | Transmission. |
| `passenger_capacity` | number |  | Seats for passengers. |
| `load_capacity_kg` | number, nullable |  | Goods load (kg); 0/null = no goods. |
| `licence_category` | string | `Heavy`, `Light` | Licence needed to drive it. |
| `vehicle_class` | string | `Passenger`, `Goods` | Passenger or Goods. |
| `photo` | string |  | Photo (data URL in the prototype; a file URL in the API). |
| `notes` | string |  | Free text. |
| `service_interval_km` | number |  | Service every … km. |
| `service_interval_months` | number |  | Service every … months. |
| `last_service_km` | number |  | Odometer at the last service. |
| `last_service_date` | date |  | Last service date. |
| `next_service_km` | number |  | Next service due (km). |
| `next_service_date` | date |  | Next service due (date). |
| `vehicle_type_id` **new 3.2** | string | → `vehicleTypes` | The vehicle type (vehicleTypes). |

### `employeeGroups`
Groups of employees who ride the same staff run (accommodation → work site, shift).

| Field | Type | Allowed values / reference | Meaning |
|---|---|---|---|
| `id` | string | e.g. `GRP-01` | Primary key; prefix + number, keeping the width of the collection's ids (JOB-0044 after JOB-0043). |
| `name` | string |  | Display name. |
| `accommodation_id` | string | → `locations` | Accommodation (a location). |
| `worksite_id` | string | → `locations` | Work site (a location). |
| `shift` | string | `Day`, `Night`, `General` | Shift (Day / Night…). |
| `description` | string |  | Free text. |
| `status` | string | `Active` | Record status. |

### `users`
Everyone: employees (records only in 3.2), drivers, production managers, management, department heads.

| Field | Type | Allowed values / reference | Meaning |
|---|---|---|---|
| `id` | string | e.g. `USR-001` | Primary key; prefix + number, keeping the width of the collection's ids (JOB-0044 after JOB-0043). |
| `employee_id` | string |  | Company employee number. |
| `first_name` | string |  | First name. |
| `last_name` | string, nullable |  | Last name. Blank for employees in the sample data. |
| `email` | string, nullable |  | Login email. 3.2: null for employees (no login); heads use <first name>@mspv.example. |
| `phone` | string, nullable |  | Mobile number. Blank for everybody in the sample data. |
| `role` | string | `Employee`, `Department Head`, `Driver`, `Production Manager`, `Management` | Role (roles). |
| `department` | string, nullable | `Production`, `Store`, `Procurement`, `Logistics`, `Accounts`, `Electrical Engineering`, `Design`, `IT` | Department name as text: the v1.0 field, kept as a mirror of department_id for old screens ("" when none). The API drops it. |
| `designation` | string |  | Job title. |
| `status` | string | `Active` | Record status. |
| `transport_required` | boolean |  | Uses staff transport (with own_transport). |
| `accommodation_id` | string, nullable | → `locations` | Accommodation (a location). |
| `worksite_id` | string, nullable | → `locations` | Work site (a location). |
| `shift` | string, nullable | `Day`, `Night`, `General` | Shift (Day / Night…). |
| `can_request_vehicle` | boolean |  | May request a vehicle (with request_vehicle). |
| `must_change_password` | boolean |  | Must set a new password at next login. |
| `locked_until` | nullable (empty in the seed) |  | Locked after 5 wrong passwords until… |
| `failed_login_attempts` | number |  | Wrong passwords in a row. |
| `photo` | nullable (empty in the seed) |  | Photo (data URL in the prototype; a file URL in the API). |
| `joined_on` | date |  | Joining date. |
| `department_id` **new 3.2** | string, nullable | → `departments` | The department; null for people with none (Jayesh, Joshy, Sreejith P.C., Benzine, Srinivas). General is never a person's department. |
| `app_access` **new 3.2** | boolean |  | false = no app login (all employees). Login is refused. |
| `last_login` *(runtime)* |  |  | Last app login (written at runtime). |

### `employeeGroupMembers`
Who is in which group, from/to dates.

| Field | Type | Allowed values / reference | Meaning |
|---|---|---|---|
| `id` | string | e.g. `EGM-001` | Primary key; prefix + number, keeping the width of the collection's ids (JOB-0044 after JOB-0043). |
| `group_id` | string | → `employeeGroups` | The employee group. |
| `user_id` | string | → `users` | The user. |
| `from_date` | date |  | Member from. |
| `to_date` | nullable (empty in the seed) |  | Member until (null = open). |

### `driverProfiles`
Driver details for users with role Driver (licence, duty hours, weekly off).

| Field | Type | Allowed values / reference | Meaning |
|---|---|---|---|
| `id` | string | e.g. `DRV-001` | Primary key; prefix + number, keeping the width of the collection's ids (JOB-0044 after JOB-0043). |
| `user_id` | string | → `users` | The user. |
| `driver_type` | string | `Part-time (production)`, `Permanent` | Full-time or part-time (part-time drivers work in production when not driving). |
| `nationality` | string | `India` | Nationality. |
| `dob` | date |  | Date of birth. |
| `passport_number` | string |  | Passport. |
| `blood_group` | string | `O+`, `B+`, `A+`, `O-`, `AB+` | Blood group. |
| `emergency_contact_name` | string |  | Emergency contact. |
| `emergency_phone` | string |  | Emergency phone. |
| `emergency_email` | string, nullable |  | Emergency email. |
| `emergency_relationship` | string | `Spouse` | Relationship. |
| `licence_number` | string |  | Licence number. |
| `licence_issue_date` | date |  | Issued. |
| `licence_expiry_date` | date |  | Expires (expired = cannot drive). |
| `licence_categories` | array |  | Categories held. |
| `licence_copy` | string | `licence_sreejith.pdf`, `licence_anandu.pdf`, `licence_mansoor.pdf`, `licence_joshy.pdf` | Scan file name. |
| `licence_notes` | string, nullable |  | Notes. |
| `is_restricted` | boolean |  | Restricted from driving. |
| `restriction_reason` | string, nullable |  | Why. |
| `duty_start` | time |  | Duty window start (HH:mm). |
| `duty_end` | time |  | Duty window end (HH:mm; after midnight allowed). |
| `weekly_off_days` | array |  | Weekly off (1 = Monday … 7 = Sunday). |
| `base_site_id` | string | → `locations` | Home base (a location). |
| `assigned_vehicle_ids` | array |  | Usual vehicles. |
| `notes` | string |  | Free text. |

### `admins`
Web panel administrators.

| Field | Type | Allowed values / reference | Meaning |
|---|---|---|---|
| `id` | string | e.g. `ADM-000` | Primary key; prefix + number, keeping the width of the collection's ids (JOB-0044 after JOB-0043). |
| `first_name` | string |  | First name. |
| `last_name` | string |  | Last name. |
| `email` | string |  | Login email. |
| `phone` | string |  | Phone. |
| `password_demo` | string | `Demo@123` | Prototype only: the demo password. |
| `status` | string | `Active` | Record status. |
| `must_change_password` | boolean |  | Must change at next login. |
| `failed_login_attempts` | number |  | Wrong passwords in a row. |
| `locked_until` | nullable (empty in the seed) |  | Locked until. |
| `last_login` | datetime |  | Last login. |
| `photo` | nullable (empty in the seed) |  | Photo (data URL in the prototype; a file URL in the API). |

### `tripTypes`
Trip categories (Airport Pick-up, Local Purchase, Emergency Hospital…). 3.2 adds the priority default and the emergency flag.

| Field | Type | Allowed values / reference | Meaning |
|---|---|---|---|
| `id` | string | e.g. `TYP-001` | Primary key; prefix + number, keeping the width of the collection's ids (JOB-0044 after JOB-0043). |
| `name` | string |  | Display name. |
| `code` | string | `EMPLOYEE_TRANS`, `HOSPITAL_DROP`, `HOSPITAL_PICK_`, `EMERGENCY_HOSP`, `AIRPORT_DROP`, `AIRPORT_PICK_U`, `LOCAL_PURCHASE`, `STEEL_DELIVERY`, `STEEL_COLLECTI`, `OFFICE_DUTY` | Short code. |
| `classification` | string | `Passenger`, `Goods` | Passenger or Goods. |
| `default_priority` | string | `Emergency`, `Fixed`, `Flexible` | 3.2: the priority a new request or trip of this category starts with: Emergency, Fixed or Flexible (v1.0 had Normal / Emergency). |
| `is_emergency` **new 3.2** | boolean |  | Only categories with this flag can be raised as Emergency (Emergency Hospital). |
| `extra_fields` | array |  | Extra form parts (flight, hospital, passenger, goods details). |
| `status` | string | `Active` | Record status. |
| `is_protected` | boolean |  | Built in. |

### `routes`
Staff-run routes (start → end).

| Field | Type | Allowed values / reference | Meaning |
|---|---|---|---|
| `id` | string | e.g. `RT-001` | Primary key; prefix + number, keeping the width of the collection's ids (JOB-0044 after JOB-0043). |
| `code` | string | `RT001`, `RT002`, `RT003`, `RT004`, `RT005`, `RT006`, `RT007`, `RT008`, `RT009`, `RT010` | Short code. |
| `name` | string |  | Display name. |
| `start_location_id` | string | → `locations` | Route start. |
| `end_location_id` | string | → `locations` | Route end. |
| `status` | string | `Active` | Record status. |
| `remarks` | string |  | Free text. |

### `routeStops`
Ordered stops of a route (written by the Routes page; empty in the seed).

| Field | Type | Allowed values / reference | Meaning |
|---|---|---|---|
| `id` | string | `RS-…` | Primary key; prefix + number, keeping the width of the collection's ids (JOB-0044 after JOB-0043). |
| `route_id` | string | → `routes` | The route. |
| `sequence` | number |  | Order within its parent. |
| `location_id` | string | → `locations` | The place. |

### `timetables`
Staff-run timetables: vehicle, route, days, stops, passengers. 3.2 adds expected_passengers.

| Field | Type | Allowed values / reference | Meaning |
|---|---|---|---|
| `id` | string | e.g. `TT-001` | Primary key; prefix + number, keeping the width of the collection's ids (JOB-0044 after JOB-0043). |
| `code` | string | `TT001`, `TT002`, `TT003`, `TT004`, `TT005`, `TT006` | Short code. |
| `name` | string |  | Display name. |
| `vehicle_id` | string | → `vehicles` | Usual vehicle. |
| `run_type` | string | `Morning`, `Evening`, `Other` | Morning, Evening or Other. |
| `timetable_type` | string | `Regular`, `Alternate` | Regular or Alternate. |
| `replaces_timetable_id` | string, nullable | → `timetables` | An alternate timetable replaces this one. |
| `alternate_reason` | string, nullable |  | Why the alternate exists. |
| `valid_from` | date |  | Valid from. |
| `valid_to` | date, nullable |  | Valid to. |
| `status` | string | `Active` | Record status. |
| `remarks` | string |  | Free text. |
| `route_id` | string | → `routes` | The route. |
| `expected_passengers` **new 3.2** | number, nullable |  | Head count for a run with no names (spec 12); null = count the names. |

### `timetableDays`
The weekdays a timetable runs.

| Field | Type | Allowed values / reference | Meaning |
|---|---|---|---|
| `id` | string | e.g. `TD-001` | Primary key; prefix + number, keeping the width of the collection's ids (JOB-0044 after JOB-0043). |
| `timetable_id` | string | → `timetables` | The timetable. |
| `days` | array |  | Weekdays (1 = Monday … 7 = Sunday). |

### `timetableStops`
Ordered stops of a timetable with planned times.

| Field | Type | Allowed values / reference | Meaning |
|---|---|---|---|
| `id` | string | e.g. `TTS-001-01` | Primary key; prefix + number, keeping the width of the collection's ids (JOB-0044 after JOB-0043). |
| `timetable_id` | string | → `timetables` | The timetable. |
| `sequence` | number |  | Order within its parent. |
| `location_id` | string | → `locations` | The place. |
| `planned_time` | time |  | Planned time (HH:mm). |
| `activity` | string | `Start`, `Pickup`, `Drop-off`, `End` | Start, Pickup, Drop-off, Pickup & Drop-off, End. |
| `remarks` | string |  | Free text. |

### `timetablePassengers`
Who rides a timetable (a group or one user) and between which stops.

| Field | Type | Allowed values / reference | Meaning |
|---|---|---|---|
| `id` | string | e.g. `TP-001` | Primary key; prefix + number, keeping the width of the collection's ids (JOB-0044 after JOB-0043). |
| `timetable_id` | string | → `timetables` | The timetable. |
| `route_id` | string | → `routes` | The route. |
| `target_type` | string | `Group` | Group or User. |
| `group_id` | string | → `employeeGroups` | The employee group. |
| `user_id` | nullable (empty in the seed) | → `users` | The user. |
| `pickup_stop_seq` | number |  | Boards at stop #. |
| `dropoff_stop_seq` | number |  | Leaves at stop #. |
| `pickup_stop_id` | string | → `timetableStops` | Boards at (timetableStops). |
| `dropoff_stop_id` | string | → `timetableStops` | Leaves at (timetableStops). |

### `driverAssignments`
Which driver drives a timetable, from/to dates (regular or cover).

| Field | Type | Allowed values / reference | Meaning |
|---|---|---|---|
| `id` | string | e.g. `DA-001` | Primary key; prefix + number, keeping the width of the collection's ids (JOB-0044 after JOB-0043). |
| `timetable_id` | string | → `timetables` | The timetable. |
| `driver_id` | string | → `driverProfiles` | The driver (driverProfiles). |
| `from_date` | date |  | First day (inclusive). |
| `to_date` | date |  | Last day (inclusive). |
| `assignment_days_mode` | string | `Selected days`, `All timetable days` | All days or chosen weekdays. |
| `weekdays` | array |  | Chosen weekdays. |
| `status` | string | `Published` | Record status. |
| `assignment_type` | string | `Regular`, `Cover` | Regular or Cover. |
| `remarks` | string |  | Free text. |
| `_created_seq` | number |  | Prototype only: creation order for "newest first" lists. The API uses created_at. |
| `leave_id` | string, nullable | → `driverLeaves` | The leave a cover is for. |
| `covers_driver_id` | string, nullable | → `driverProfiles` | The driver being covered. |

### `driverLeaves`
Driver leave.

| Field | Type | Allowed values / reference | Meaning |
|---|---|---|---|
| `id` | string | e.g. `LV-001` | Primary key; prefix + number, keeping the width of the collection's ids (JOB-0044 after JOB-0043). |
| `driver_id` | string | → `driverProfiles` | The driver (driverProfiles). |
| `leave_type` | string | `Sick`, `Annual` | Leave type. |
| `from_date` | date |  | First day (inclusive). |
| `to_date` | date |  | Last day (inclusive). |
| `total_days` | number |  | Days. |
| `reason` | string |  | Reason given by the user. |
| `attachment` | string, nullable | `medical_certificate.pdf` | File name. |
| `status` | string | `Active` | Record status. |
| `cancel_reason` | string, nullable |  | Why it was cancelled. |
| `_created_seq` | number |  | Prototype only: creation order for "newest first" lists. The API uses created_at. |

### `employeeAbsences`
"Not travelling" days of an employee.

| Field | Type | Allowed values / reference | Meaning |
|---|---|---|---|
| `id` | string | e.g. `ABS-001` | Primary key; prefix + number, keeping the width of the collection's ids (JOB-0044 after JOB-0043). |
| `user_id` | string | → `users` | The user. |
| `from_date` | date |  | First day (inclusive). |
| `to_date` | date |  | Last day (inclusive). |
| `reason` | string |  | Reason given by the user. |
| `status` | string | `Active` | Record status. |
| `created_by` | string |  | Who marked it (the employee from the app, or an admin). |

### `dailyTransportRunStops`
Stops of one day's run with actual times.

| Field | Type | Allowed values / reference | Meaning |
|---|---|---|---|
| `id` | string | e.g. `DRS-00001` | Primary key; prefix + number, keeping the width of the collection's ids (JOB-0044 after JOB-0043). |
| `run_id` | string | → `dailyTransportRuns` | The staff run. |
| `sequence` | number |  | Order within its parent. |
| `location_id` | string | → `locations` | The place. |
| `activity` | string | `Start`, `Pickup`, `Drop-off`, `End` | As timetableStops.activity. |
| `planned_time` | time |  | Planned time (HH:mm). |
| `actual_time` | time, nullable |  | Reached at. |
| `status` | string | `Reached`, `Pending` | Record status. |
| `remarks` | string |  | Free text. |
| `pickup_count` | number |  | Boarding here. |
| `dropoff_count` | number |  | Leaving here. |

### `dailyTransportRunPassengers`
Who is on one day's run.

| Field | Type | Allowed values / reference | Meaning |
|---|---|---|---|
| `id` | string | e.g. `DRP-00001` | Primary key; prefix + number, keeping the width of the collection's ids (JOB-0044 after JOB-0043). |
| `run_id` | string | → `dailyTransportRuns` | The staff run. |
| `user_id` | string | → `users` | The user. |
| `group_id` | string | → `employeeGroups` | The employee group. |
| `pickup_stop_seq` | number |  | Boards at stop #. |
| `dropoff_stop_seq` | number |  | Leaves at stop #. |

### `dailyTransportRuns`
One day's staff run generated from a timetable. 3.2 adds expected_passengers.

| Field | Type | Allowed values / reference | Meaning |
|---|---|---|---|
| `id` | string | e.g. `RUN-0001` | Primary key; prefix + number, keeping the width of the collection's ids (JOB-0044 after JOB-0043). |
| `run_number` | string |  | RUN number (projected runs use TTxxx-MMDD). |
| `date` | date |  | Day (YYYY-MM-DD). |
| `timetable_id` | string | → `timetables` | The timetable. |
| `name` | string |  | Timetable name. |
| `run_type` | string | `Morning`, `Evening`, `Other` | Morning, Evening or Other. |
| `vehicle_id` | string | → `vehicles` | The vehicle. |
| `replacement_id` | nullable (empty in the seed) |  | Replacement vehicle record when the usual one is out. |
| `driver_id` | string | → `driverProfiles` | The driver (driverProfiles). |
| `driver_source` | string, nullable | `Regular` | Regular, Cover or Manual. |
| `assignment_id` | string, nullable | → `driverAssignments` | The driver assignment used. |
| `original_driver_id` | string, nullable | → `driverProfiles` | Regular driver when someone else drives. |
| `driver_reason` | string, nullable |  | Why the driver changed. |
| `assignment_history` | array |  | Driver changes for the day. |
| `overrides` | object |  | What was changed by hand for the day. |
| `planned_start` | time |  | HH:mm. |
| `planned_end` | time |  | HH:mm. |
| `actual_start` | time, nullable |  | HH:mm. |
| `actual_end` | time, nullable |  | HH:mm. |
| `status` | string | `Completed`, `Assigned` | Record status. |
| `passenger_count` | number |  | Names on the run. |
| `absent_count` | number |  | Not travelling today. |
| `cancel_reason` | string, nullable |  | Why it was cancelled. |
| `_created_seq` | number |  | Prototype only: creation order for "newest first" lists. The API uses created_at. |
| `expected_passengers` **new 3.2** | number, nullable |  | Copied from the timetable; the count shown when the run has no names (OpsService.runPassengerCount). |

### `dailyTransportRunDelays`
Delays reported on a run.

| Field | Type | Allowed values / reference | Meaning |
|---|---|---|---|
| `id` | string | e.g. `DRD-001` | Primary key; prefix + number, keeping the width of the collection's ids (JOB-0044 after JOB-0043). |
| `run_id` | string | → `dailyTransportRuns` | The staff run. |
| `stop_sequence` | number |  | At stop #. |
| `event_type` | string | `Delay` | Delay or breakdown. |
| `reason` | string |  | Reason given by the user. |
| `description` | string |  | Free text. |
| `estimated_minutes` | number |  | Minutes late. |
| `reported_by` | string |  | Who reported. |
| `reported_at` | datetime |  | When. |
| `revised_arrival` | time |  | New arrival time. |
| `photo` | nullable (empty in the seed) |  | Photo (data URL in the prototype; a file URL in the API). |

### `jobs`
Trips (trip sheets). In 3.2 a trip carries tasks of one or more requests, has a department (General allowed) and is a company or an outside vehicle.

| Field | Type | Allowed values / reference | Meaning |
|---|---|---|---|
| `id` | string | e.g. `JOB-0001` | Primary key; prefix + number, keeping the width of the collection's ids (JOB-0044 after JOB-0043). |
| `job_number` | string |  | TRP number (same as trip_number). |
| `trip_number` | string |  | TRP-10xx, the number people use. |
| `priority` | string | `Emergency`, `Fixed`, `Flexible` | 3.2: Emergency, Fixed or Flexible (the highest of its requests). v1.0 Normal reads as Fixed. |
| `source_type` | string | `Direct Job`, `Vehicle Request` | Direct Job (made by a planner) or Vehicle Request. |
| `vehicle_request_id` | string, nullable | → `vehicleRequests` | v1.0 link to the request it was made from; with several requests, the first. Use jobTasks.request_id for all of them. |
| `revised_end` | datetime, nullable |  | After a delay. |
| `actual_start` | datetime, nullable |  | Driver tapped Start. |
| `actual_end` | datetime, nullable |  | Driver tapped Finish. |
| `passenger_count` | number |  | Passengers (sum of its requests). |
| `destination_action` | string | `Complete at Destination`, `Wait at Destination`, `Return to Base` | Complete at Destination, Wait at Destination or Return to Base. |
| `return_location_id` | string, nullable | → `locations` | Where to return. |
| `instructions` | string, nullable |  | For the driver. |
| `attachment` | nullable (empty in the seed) |  | File name. |
| `created_by` | string |  | Who created it (name; "<first> <last> (app)" from the app). The API stores the user id and renders the name. |
| `cancel_reason` | string, nullable |  | Why it was cancelled. |
| `vehicle_class` | string | `Goods`, `Passenger` | Passenger or Goods (Goods needs a delivery proof to finish). |
| `passenger_name` | string, nullable |  | Passenger names (text). |
| `contact_number` | string, nullable |  | Contact. |
| `flight_number` | string, nullable |  | Airport trips. |
| `flight_datetime` | string / datetime, nullable |  | Airport trips. |
| `goods_items` | array |  | [{material, custom_material, quantity, unit, weight_kg}]. |
| `total_weight_kg` | number |  | Sum of the goods. |
| `repeat_series_id` | string, nullable | `SER-001` | Repeating trips series (no table in the prototype). |
| `pod` | object, nullable |  | Last proof of delivery {photo, received_by, note, time, task_id}. |
| `trip_type_id` | string | → `tripTypes` | The trip category. |
| `date` | date |  | Trip day. |
| `planned_start` | datetime |  | YYYY-MM-DDTHH:mm. |
| `expected_end` | datetime |  | YYYY-MM-DDTHH:mm; recalculated when stops are added. |
| `vehicle_id` | string, nullable | → `vehicles` | The vehicle. |
| `driver_id` | string, nullable | → `driverProfiles` | The driver (driverProfiles). |
| `start_location_id` | string | → `locations` | Start (usually MSPV). |
| `end_location_id` | string | → `locations` | End point (back to the start for most 3.2 trips; the drop for one-stop v1.0 trips). |
| `status` | string | `Unassigned`, `Assigned`, `Pending Assignment`, `On Trip`, `Completed`, `Cancelled`, `To arrange`, `Booked` | Record status. |
| `_created_seq` | number |  | Prototype only: creation order for "newest first" lists. The API uses created_at. |
| `department_id` **new 3.2** | string | → `departments` | One department, or General (company) when its requests come from several departments or a planner makes it for the company. |
| `vehicle_mode` **new 3.2** | string | `company`, `outside` | company (our driver and vehicle) or outside (booked outside; no driver_id / vehicle_id; see outsideBookings). |
| `vehicle_type_id` **new 3.2** | string | → `vehicleTypes` | The vehicle type: the company vehicle's type, or the outside type booked. |
| `pods` *(runtime)* |  |  | Every proof of delivery of the trip (written at runtime). |
| `driver_phase` *(runtime)* |  |  | Waiting or Returning (driver taps after the last stop). |
| `driver_phase_at` *(runtime)* |  |  | When. |
| `driver_flag` *(runtime)* |  |  | A driver's flag ("can't do this trip"). |
| `original_driver_id` *(runtime)* |  | → `driverProfiles` | Regular driver before a leave cover. |
| `cover_reason` *(runtime)* |  |  | leave / vehicle cover. |
| `cover_leave_id` *(runtime)* |  | → `driverLeaves` | The leave. |

### `driverReleases`
A part-time driver released from production for a trip.

| Field | Type | Allowed values / reference | Meaning |
|---|---|---|---|
| `id` | string | e.g. `REL-001` | Primary key; prefix + number, keeping the width of the collection's ids (JOB-0044 after JOB-0043). |
| `driver_id` | string | → `driverProfiles` | The driver (driverProfiles). |
| `date` | date |  | Day (YYYY-MM-DD). |
| `from_time` | time |  | HH:mm. |
| `to_time` | time |  | HH:mm. |
| `reason` | string |  | Reason given by the user. |
| `job_id` | string | → `jobs` | The trip. |
| `approved_by` | string |  | Planner. |
| `status` | string | `Active` | Record status. |

### `jobPickupPoints`
Pick-up points of a trip (v1.0 shape; tasks are in jobTasks).

| Field | Type | Allowed values / reference | Meaning |
|---|---|---|---|
| `id` | string | e.g. `JPP-001` | Primary key; prefix + number, keeping the width of the collection's ids (JOB-0044 after JOB-0043). |
| `job_id` | string | → `jobs` | The trip. |
| `sequence` | number |  | Order within its parent. |
| `location_id` | string | → `locations` | The place. |
| `instructions` | string |  | Label. |
| `planned_time` | time |  | Planned time (HH:mm). |
| `reached_at` | time |  | HH:mm. |
| `status` | string | `Reached` | Record status. |
| `updated_by_admin` *(runtime)* |  |  | Marked by an admin on the driver's behalf. |

### `jobTasks`
One task entity for requests and trips (3.2): a request's stops and activities; once planned, the same rows are the trip's stops (job_id set).

| Field | Type | Allowed values / reference | Meaning |
|---|---|---|---|
| `id` | string | e.g. `JTK-001` | Primary key; prefix + number, keeping the width of the collection's ids (JOB-0044 after JOB-0043). |
| `job_id` | string, nullable | → `jobs` | The trip it is on; null while its request is not planned (or after it left the trip). |
| `sequence` | number |  | Order on the trip (Suggest order rewrites it). |
| `location_id` | string | → `locations` | The place. |
| `description` | string |  | What to do, in words. |
| `instructions` | string |  | Activity label (v1.0 screens read it). |
| `planned_time` | time, nullable |  | Planned time (HH:mm). |
| `reached_at` | time, nullable |  | HH:mm. |
| `completed_at` | time, nullable |  | HH:mm, Job Done. |
| `status` | string | `Pending`, `Completed`, `Cancelled` | Record status. |
| `request_id` **new 3.2** | string, nullable | → `vehicleRequests` | The request it belongs to; null for a planner's own trip task. |
| `request_sequence` **new 3.2** | number, nullable |  | Order within its request. |
| `contact_name` **new 3.2** | string, nullable |  | Who to meet. |
| `contact_phone` **new 3.2** | string, nullable |  | Their phone. |
| `outcome` **new 3.2** | string, nullable | `done`, `partly_done`, `not_done`, `null` | Job Done outcome. |
| `outcome_remark` **new 3.2** | string, nullable |  | Required unless done ("9 of 10 items; the cutter is out of stock"). |
| `outcome_at` **new 3.2** | datetime, nullable |  | When. |
| `outcome_photo` **new 3.2** | nullable (empty in the seed) |  | Optional photo. |
| `on_hold` **new 3.2** | boolean |  | The request changed after approval; the planner keeps the plan or plans again. |
| `cancelled_by_requester_at` **new 3.2** | nullable (empty in the seed) |  | Cancelled by the requester (during the trip: the driver skips it). |
| `gps_arrived_at` **new 3.2** | time, nullable |  | Arrival from the phone's position (HH:mm); used for punctuality before reached_at. |
| `trip_point` **new 3.2** | string, nullable | `end`, `null` | "end" = this task is the trip's end point (a one-stop v1.0-style trip): the driver closes it with Finish, not a separate Job Done. |
| `moved_from_location_id` **new 3.2** | nullable (empty in the seed) | → `locations` | Its place before an approved driver change moved it. |
| `activity` **new 3.2** | string | `drop`, `pick_up`, `collect`, `deliver`, `purchase`, `bank`, `documents`, `other` | What to do there. |
| `removed_from_job_id` *(runtime)* |  | → `jobs` | The trip it left (cancel / plan again; written at runtime). |
| `updated_by_admin` *(runtime)* |  |  | Marked by an admin on the driver's behalf. |

### `jobDelays`
Delays reported on a trip.

| Field | Type | Allowed values / reference | Meaning |
|---|---|---|---|
| `id` | string | e.g. `JDL-001` | Primary key; prefix + number, keeping the width of the collection's ids (JOB-0044 after JOB-0043). |
| `job_id` | string | → `jobs` | The trip. |
| `reported_at` | datetime |  | When. |
| `reason` | string |  | Reason given by the user. |
| `estimated_minutes` | number |  | Minutes late. |
| `reported_by` | string |  | Who. |
| `revised_end` | time |  | New end. |
| `photo` | nullable (empty in the seed) |  | Photo (data URL in the prototype; a file URL in the API). |

### `jobStatusLogs`
A trip's timeline lines.

| Field | Type | Allowed values / reference | Meaning |
|---|---|---|---|
| `id` | string | e.g. `JSL-0001` | Primary key; prefix + number, keeping the width of the collection's ids (JOB-0044 after JOB-0043). |
| `job_id` | string | → `jobs` | The trip. |
| `time` | datetime |  | Time stamp (local). |
| `event` | string |  | Line text. |

### `vehicleRequests`
Requests for a vehicle from a department. 3.2: department, priority (Emergency / Fixed / Flexible), several tasks, new statuses.

| Field | Type | Allowed values / reference | Meaning |
|---|---|---|---|
| `status` | string | `Pending`, `Change requested`, `Approved`, `In progress`, `Completed`, `Partly done`, `Rejected`, `Cancelled` | Record status. |
| `guest_details` | string, nullable |  | v1.0 guest text. |
| `instructions` | string, nullable |  | For the planner and driver (≤ 300). |
| `reviewed_by` | string, nullable |  | Planner who approved / rejected. |
| `reviewed_at` | datetime, nullable |  | When. |
| `approval_remarks` | string, nullable |  | Planner note. |
| `rejection_reason` | string, nullable |  | Why not. |
| `linked_job_id` | string, nullable | → `jobs` | The trip it is on (v1.0 link; with several trips, the latest). |
| `goods_items` | array |  | As jobs.goods_items. |
| `passengers` | number |  | Head count (0 for goods). |
| `cancel_reason` | string, nullable |  | Why it was cancelled. |
| `priority` **new 3.2** | string | `Emergency`, `Fixed`, `Flexible` | Emergency (only is_emergency categories), Fixed (a time) or Flexible (a window). |
| `fixed_at` **new 3.2** | datetime, nullable |  | Fixed / Emergency: the time (the first stop's time). |
| `window_from` **new 3.2** | datetime, nullable |  | Flexible: from. |
| `needed_by` **new 3.2** | datetime, nullable |  | Flexible: needed by. |
| `vehicle_type_id` **new 3.2** | string, nullable | → `vehicleTypes` | Vehicle type asked for (optional; required with outside_self_arrange). |
| `outside_self_arrange` **new 3.2** | boolean |  | "My department arranges it" (way B): the head books the outside vehicle after the planner approves. |
| `planned_at` **new 3.2** | datetime, nullable |  | Planned start shown to the requester. |
| `copied_from_request_id` **new 3.2** | nullable (empty in the seed) | → `vehicleRequests` | Request again: the request it copies. |
| `passenger_names` **new 3.2** | string, nullable |  | Optional names. |
| `return_needed` **new 3.2** | boolean |  | Return trip wanted. |
| `attachment` **new 3.2** | nullable (empty in the seed) |  | File name. |
| `source` **new 3.2** | string | `App`, `Web` | App or Web. |
| `cancelled_at` **new 3.2** | datetime, nullable |  | When cancelled. |
| `cancelled_by` **new 3.2** | string, nullable |  | Who cancelled. |
| `change_request` **new 3.2** | nullable (empty in the seed) |  | After "Change requested": {requested_at, by, by_user_id, changes, previous, decided (kept / plan_again), decided_by, decided_at}. |
| `closed_at` **new 3.2** | datetime, nullable |  | When it closed (Completed, Partly done, Rejected, Cancelled). |
| `request_number` | string |  | Same as id (REQ-00xx). |
| `created_by_user_id` **new 3.2** | string | → `users` | Who entered it (the requester; an admin on behalf leaves it null). |
| `id` | string | e.g. `REQ-0021` | Primary key; prefix + number, keeping the width of the collection's ids (JOB-0044 after JOB-0043). |
| `requester_id` | string | → `users` | Who asked (a department head, a planner or management). REQ-0027..0031 moved to the head of the original requester's department. |
| `department_id` **new 3.2** | string | → `departments` | The department it is for (General only with request_any_department). |
| `trip_type_id` | string | → `tripTypes` | The trip category. |
| `start_location_id` **new 3.2** | string | → `locations` | Where the trip starts (usually MSPV); the stops are in jobTasks. |
| `purpose` | string |  | Why (3–200 chars). |
| `created_at` **new 3.2** | datetime |  | When it was created (local time, Asia/Dubai). |
| `requested_start` | datetime |  | v1.0 mirror for old screens: fixed_at, or window_from for Flexible. |
| `requested_end` | datetime |  | v1.0 mirror: needed_by (Flexible) or fixed_at + 90 min. |
| `pickup_location_id` | string | → `locations` | v1.0 mirror: the first stop when there are several, else the start. |
| `drop_location_id` | string | → `locations` | v1.0 mirror: the last stop. |
| `_created_seq` | number |  | Prototype only: creation order for "newest first" lists. The API uses created_at. |
| `flight_number` *(runtime)* |  |  | Airport requests. Also written as a sentence in instructions, for the driver. |
| `flight_time` *(runtime)* |  |  | Airport requests (HH:mm). |
| `hospital_mode` *(runtime)* |  |  | Hospital requests: Drop, Pick-up or Both. Also in instructions. |

### `emergencyOnCallRosters`
On-call driver and vehicle per day and night shift.

| Field | Type | Allowed values / reference | Meaning |
|---|---|---|---|
| `id` | string | e.g. `OC-001` | Primary key; prefix + number, keeping the width of the collection's ids (JOB-0044 after JOB-0043). |
| `date` | date |  | Day (YYYY-MM-DD). |
| `shift` | string | `Day`, `Night` | Day or Night. |
| `start_time` | time |  | HH:mm. |
| `end_time` | time |  | HH:mm. |
| `driver_id` | string | → `driverProfiles` | The driver (driverProfiles). |
| `vehicle_id` | string | → `vehicles` | The vehicle. |
| `status` | string | `Active` | Record status. |
| `remarks` | string, nullable |  | Free text. |
| `cancel_reason` | string, nullable |  | Why it was cancelled. |
| `original_driver_id` *(runtime)* |  | → `driverProfiles` | Before a leave cover. |
| `cover_reason` *(runtime)* |  |  | leave. |
| `cover_leave_id` *(runtime)* |  | → `driverLeaves` | The leave. |

### `onCallCallouts`
An on-call driver called out for an emergency trip.

| Field | Type | Allowed values / reference | Meaning |
|---|---|---|---|
| `id` | string | e.g. `OCC-001` | Primary key; prefix + number, keeping the width of the collection's ids (JOB-0044 after JOB-0043). |
| `roster_id` | string | → `emergencyOnCallRosters` | The roster slot. |
| `driver_id` | string | → `driverProfiles` | The driver (driverProfiles). |
| `vehicle_id` | string | → `vehicles` | The vehicle. |
| `date` | date |  | Day (YYYY-MM-DD). |
| `time` | time |  | Time stamp (local). |
| `job_id` | string | → `jobs` | The trip. |
| `reason` | string |  | Reason given by the user. |
| `logged_by` | string |  | Who. |

### `vehicleOdometerLogs`
Start and end odometer readings per driver, vehicle and day.

| Field | Type | Allowed values / reference | Meaning |
|---|---|---|---|
| `id` | string | e.g. `ODO-001` | Primary key; prefix + number, keeping the width of the collection's ids (JOB-0044 after JOB-0043). |
| `vehicle_id` | string | → `vehicles` | The vehicle. |
| `driver_id` | string | → `driverProfiles` | The driver (driverProfiles). |
| `date` | date |  | Day (YYYY-MM-DD). |
| `start_km` | number |  | Start reading. |
| `start_time` | time |  | HH:mm. |
| `end_km` | number, nullable |  | End reading. |
| `end_time` | time, nullable |  | HH:mm. |
| `photo` | string, nullable |  | Photo (data URL in the prototype; a file URL in the API). |
| `notes` | string, nullable |  | Free text. |

### `vehicleServices`
Vehicle services and workshop visits.

| Field | Type | Allowed values / reference | Meaning |
|---|---|---|---|
| `id` | string | e.g. `VS-001` | Primary key; prefix + number, keeping the width of the collection's ids (JOB-0044 after JOB-0043). |
| `vehicle_id` | string | → `vehicles` | The vehicle. |
| `date` | date |  | Day (YYYY-MM-DD). |
| `odometer_km` | number |  | km. |
| `type` | string | `Scheduled service`, `Repair` | Service type. |
| `workshop` | string | `Ashok Leyland service centre`, `Toyota service centre`, `Hyundai service centre`, `Mitsubishi service centre`, `Tyre shop, Al Quoz` | Where. |
| `description` | string |  | Free text. |
| `status` | string | `Completed`, `In progress` | Record status. |
| `expected_back` | date, nullable |  | Date. |
| `recorded_by` | string |  | Who. |

### `vehicleIssues`
Vehicle issues reported by drivers or managers.

| Field | Type | Allowed values / reference | Meaning |
|---|---|---|---|
| `id` | string | e.g. `ISS-001` | Primary key; prefix + number, keeping the width of the collection's ids (JOB-0044 after JOB-0043). |
| `issue_number` | string |  | ISS number. |
| `vehicle_id` | string | → `vehicles` | The vehicle. |
| `issue_type` | string | `Damage`, `Service Required`, `Breakdown` | Kind. |
| `other_type_desc` | string, nullable |  | For Other. |
| `title` | string |  | Short title. |
| `description` | string |  | Free text. |
| `severity` | string | `Minor`, `Major` | Minor, Major, Critical. |
| `motorability` | string | `Motorable`, `Not Motorable` | Motorable or Not motorable. |
| `reported_by_id` | string | `DRV-004`, `DRV-005` | Driver (driverProfiles) or user who reported. |
| `reported_by_name` | string |  | Name. |
| `reported_at` | datetime |  | When. |
| `odometer_km` | number |  | km. |
| `photos` | array |  | Photos. |
| `related_type` | string, nullable | `Run` | What the row is about (type). |
| `related_id` | nullable (empty in the seed) | → by related_type | What the row is about (id). |
| `status` | string | `Open`, `Closed` | Record status. |
| `corrective_notes` | array |  | Fix notes. |
| `assessment_history` | array |  | Assessment steps. |
| `resolution` | object, nullable |  | How it was resolved. |

### `vehicleDocuments`
Vehicle and driver documents with expiry.

| Field | Type | Allowed values / reference | Meaning |
|---|---|---|---|
| `id` | string | e.g. `DOC-001` | Primary key; prefix + number, keeping the width of the collection's ids (JOB-0044 after JOB-0043). |
| `is_current` | boolean |  | The current one of its type. |
| `notes` | string, nullable |  | Free text. |
| `file_name` | string |  | File. |
| `owner_type` | string | `Vehicle`, `Driver` | Vehicle or Driver. |
| `owner_id` | string | → vehicles or driverProfiles (owner_type) | The vehicle or driver. |
| `document_type` | string | `Registration`, `Insurance`, `Driving Licence`, `Emirates ID`, `Residence Visa`, `Medical Fitness` | Type name. |
| `document_number` | string |  | Number. |
| `issue_date` | date |  | Issued. |
| `expiry_date` | date |  | Expires. |

### `notifications`
The administrators' inbox in the web panel.

| Field | Type | Allowed values / reference | Meaning |
|---|---|---|---|
| `id` | string | e.g. `NTF-001` | Primary key; prefix + number, keeping the width of the collection's ids (JOB-0044 after JOB-0043). |
| `title` | string |  | Title. |
| `message` | string |  | Text. |
| `timestamp` | datetime |  | When. |
| `read` | boolean |  | Read by an admin. |
| `related_type` | string | `job`, `run`, `vehicleRequest`, `vehicleIssue`, `tripChangeRequest` | What the row is about (type). |
| `related_id` | string | → by related_type | What the row is about (id). |
| `severity` *(runtime)* |  |  | critical for urgent items (written at runtime). |

### `notificationDeliveries`
Every push / email sent to an app user (the app inbox).

| Field | Type | Allowed values / reference | Meaning |
|---|---|---|---|
| `id` | string | e.g. `NDL-001` | Primary key; prefix + number, keeping the width of the collection's ids (JOB-0044 after JOB-0043). |
| `event` | string |  | Event key (notificationTemplates.event). |
| `to` | string | `Joshy`, `Suresh Babu`, `Administrators`, `Shaji Thomas`, `Priya Menon`, `Nikhil Raj`, `Ramesh Pillai`, `Arun Kumar`, `Jayesh M.`, `Anil` | Display name of the recipient. |
| `channels` | array |  | Push / Email used. |
| `title` | string |  | Push title. |
| `message` | string |  | Push text. |
| `time` | datetime |  | Time stamp (local). |
| `status` | string | `Sent` | Record status. |
| `to_user_id` **new 3.2** | string, nullable | → `users` | The recipient user (the app inbox filters on it). |
| `related_type` **new 3.2** | string, nullable | `vehicleRequest`, `job`, `tripChangeRequest` | What the row is about (type). |
| `related_id` **new 3.2** | string, nullable | → by related_type | What the row is about (id). |
| `read_at` *(runtime)* |  |  | Read in the app (written at runtime). |

### `activityLogs`
Audit log of every change (web and app).

| Field | Type | Allowed values / reference | Meaning |
|---|---|---|---|
| `id` | string | e.g. `ACT-001` | Primary key; prefix + number, keeping the width of the collection's ids (JOB-0044 after JOB-0043). |
| `time` | datetime |  | Time stamp (local). |
| `admin_name` | string |  | Who (admin name, or "<first> <last> (app)"). |
| `module` | string | `Vehicle Issues`, `Vehicle Requests`, `Trip Sheet`, `Leave & Cover`, `Outside Vehicles` | Page / area. |
| `action` | string | `Update`, `Approve`, `Create`, `Cover` | Create, Update, Approve, Cancel… |
| `description` | string |  | Free text. |
| `related_type` | string | `vehicleIssue`, `vehicleRequest`, `job`, `leave`, `outsideBooking` | What the row is about (type). |
| `related_id` | string | → by related_type | What the row is about (id). |
| `changes` | array |  | [{field, previous, updated}]. |

### `departments` (new 3.2)
New 3.2. The eight departments plus the built-in General (company) (spec 11).

| Field | Type | Allowed values / reference | Meaning |
|---|---|---|---|
| `id` | string | e.g. `DEP-00` | Primary key; prefix + number, keeping the width of the collection's ids (JOB-0044 after JOB-0043). |
| `name` | string |  | Display name. |
| `status` | string | `Active`, `Inactive` | Record status. |
| `is_system` | boolean |  | General (company): built in, cannot be deleted or deactivated, never a person's department. |
| `created_at` | datetime |  | When it was created (local time, Asia/Dubai). |
| `notes` | string, nullable |  | Free text. |

### `vehicleTypes` (new 3.2)
New 3.2. Vehicle types; some are for outside vehicles only (spec 8).

| Field | Type | Allowed values / reference | Meaning |
|---|---|---|---|
| `id` | string | e.g. `VT-01` | Primary key; prefix + number, keeping the width of the collection's ids (JOB-0044 after JOB-0043). |
| `name` | string |  | Display name. |
| `vehicle_class` | string, nullable | `Passenger`, `Goods` | Passenger or Goods. |
| `outside_only` | boolean |  | Only for outside vehicles (Trailer, 10-ton truck, Taxi, Other): never assigned to a company trip. |
| `status` | string | `Active` | Record status. |

### `requestEvents` (new 3.2)
New 3.2. A request's timeline: one row per step (spec 4.4).

| Field | Type | Allowed values / reference | Meaning |
|---|---|---|---|
| `id` | string | e.g. `REV-0001` | Primary key; prefix + number, keeping the width of the collection's ids (JOB-0044 after JOB-0043). |
| `request_id` | string | → `vehicleRequests` | The vehicle request. |
| `time` | datetime |  | When. |
| `status` | string | `Pending`, `Approved`, `In progress`, `Completed`, `Partly done`, `Rejected`, `Cancelled` | The request status after this step. |
| `event` | string |  | What happened, in words. |
| `by` | string |  | Who (name). |

### `outsideBookings` (new 3.2)
New 3.2. The outside vehicle of an outside trip: To arrange → Booked → Completed / Cancelled (spec 8).

| Field | Type | Allowed values / reference | Meaning |
|---|---|---|---|
| `request_id` | string | → `vehicleRequests` | The vehicle request. |
| `supplier` | string, nullable |  | Required to book. |
| `vehicle_number` | string, nullable |  | Required to book. |
| `driver_name` | string, nullable |  | Required to book. |
| `driver_phone` | string, nullable |  | Required to book. |
| `cost` | number, nullable |  | Optional (AED). |
| `booked_at` | datetime, nullable |  | When booked. |
| `booked_by` | string, nullable |  | Who booked. |
| `done_at` | datetime, nullable |  | Marked done. |
| `outcome` | string, nullable | `done`, `partly_done`, `not_done`, `null` | As jobTasks.outcome. |
| `outcome_remark` | string, nullable |  | Required unless done. |
| `cancelled_at` | nullable (empty in the seed) |  | When. |
| `cancel_reason` | string, nullable |  | Why it was cancelled. |
| `note` | string |  | Planner's note to the arranger. |
| `id` | string | e.g. `OUT-001` | Primary key; prefix + number, keeping the width of the collection's ids (JOB-0044 after JOB-0043). |
| `job_id` | string | → `jobs` | The trip. |
| `vehicle_type_id` | string | → `vehicleTypes` | The vehicle type (vehicleTypes). |
| `arranger_user_id` | string | → `users` | Who books it: a production manager or a department head with arrange_outside (default: the planner). |
| `arranger_is_requester` | boolean |  | Way B: the requesting head arranges it. |
| `approved_by` | string |  | Planner whose choice approved it. |
| `approved_at` | datetime |  | When. |
| `status` | string | `To arrange`, `Booked`, `Completed`, `Cancelled` | Record status. |

### `tripChangeRequests` (new 3.2)
New 3.2. A driver's change at the site (move a task, add a stop) and its answer (spec 6).

| Field | Type | Allowed values / reference | Meaning |
|---|---|---|---|
| `id` | string | e.g. `TCR-001` | Primary key; prefix + number, keeping the width of the collection's ids (JOB-0044 after JOB-0043). |
| `job_id` | string | → `jobs` | The trip. |
| `task_id` | string | → `jobTasks` | The task that moves (move_task) or the stop after which to add (add_stop). |
| `request_id` | string | → `vehicleRequests` | The vehicle request. |
| `kind` | string | `move_task`, `add_stop` | move_task ("This task is at another place") or add_stop. |
| `location_id` | nullable (empty in the seed) | → `locations` | A saved place, or null with new_place. |
| `new_place` | object |  | {name, address, latitude, longitude, google_place_id, source: google \| pin \| gps}. |
| `what_to_do` | string |  | Required. |
| `note` | string |  | Driver's note. |
| `requested_by_driver_id` | string | → `driverProfiles` | The driver. |
| `requested_at` | datetime |  | When. |
| `answer_by` | string | `requester`, `planners` | requester (a head of the request's department, until escalate_at) or planners (trips with no requester, General). |
| `requester_user_id` | string | → `users` | The requester asked. |
| `escalate_at` | datetime |  | requested_at + settings.change_answer_minutes; after it the planners (and the admin) can decide too. |
| `escalated_at` | nullable (empty in the seed) |  | When "Decide now" went to the planners. |
| `status` | string | `Waiting`, `Approved`, `Rejected` | Record status. |
| `decided_by` | string, nullable |  | Name. |
| `decided_by_user_id` | nullable (empty in the seed) | → `users` | User (null for an admin). |
| `decided_as` | nullable (empty in the seed) | `requester`, `planner`, `admin`, `null` | requester, planner or admin. |
| `decided_at` | nullable (empty in the seed) |  | When. |
| `reject_reason` | string, nullable |  | Required to reject. |
| `created_location_id` | nullable (empty in the seed) | → `locations` | The location saved from new_place on approval (source app, needs_check). |
| `old_location_id` | string | → `locations` | Task place before. |
| `new_task_id` | nullable (empty in the seed) | → `jobTasks` | add_stop: the new task. |

### `driverBreaks` (new 3.2)
New 3.2. Driver breaks (spec 10).

| Field | Type | Allowed values / reference | Meaning |
|---|---|---|---|
| `vehicle_id` | string, nullable | → `vehicles` | Vehicle kept during the break (optional). |
| `location_id` | string | → `locations` | Where (default: the driver's accommodation). |
| `ended_at` | datetime, nullable |  | End (null = on break now). |
| `end_vehicle_place` | nullable (empty in the seed) | `base`, `here`, `other`, `null` | At End break: base, here or other. |
| `end_location_id` | nullable (empty in the seed) | → `locations` | Where the vehicle is after the break. |
| `status` | string | `On break`, `Ended` | Record status. |
| `id` | string | e.g. `BRK-001` | Primary key; prefix + number, keeping the width of the collection's ids (JOB-0044 after JOB-0043). |
| `driver_id` | string | → `driverProfiles` | The driver (driverProfiles). |
| `date` | date |  | Day (YYYY-MM-DD). |
| `break_type` | string | `Lunch`, `Rest` | From settings.break_types. |
| `started_at` | datetime |  | Start. |

### `vehicleCustodyLogs` (new 3.2)
New 3.2. Who holds a vehicle away from base and where: breaks, overnight (spec 10).

| Field | Type | Allowed values / reference | Meaning |
|---|---|---|---|
| `id` | string | e.g. `CUS-001` | Primary key; prefix + number, keeping the width of the collection's ids (JOB-0044 after JOB-0043). |
| `vehicle_id` | string | → `vehicles` | The vehicle. |
| `driver_id` | string | → `driverProfiles` | The driver (driverProfiles). |
| `location_id` | string | → `locations` | The place. |
| `kind` | string | `break`, `after_break`, `overnight` | break, after_break or overnight. |
| `from` | datetime |  | Held from. |
| `to` | datetime, nullable |  | Until (null = holds it now; a trip start or "back at base" closes it). |
| `note` | string |  | Free text. |
| `break_id` | string, nullable | → `driverBreaks` | The break, for kind break. |

### `bringBackRequests` (new 3.2)
New 3.2. "Bring the vehicle back" asked by a production manager (spec 10). Empty in the seed.

| Field | Type | Allowed values / reference | Meaning |
|---|---|---|---|
| `id` | string | `BBR-…` | Primary key; prefix + number, keeping the width of the collection's ids (JOB-0044 after JOB-0043). |
| `vehicle_id` | string | → `vehicles` | The vehicle. |
| `driver_id` | string | → `driverProfiles` | The driver (driverProfiles). |
| `from_location_id` | string | → `locations` | Where the vehicle is. |
| `to_location_id` | string | → `locations` | Where to bring it (its base). |
| `asked_by` | string, nullable |  | Name. |
| `asked_by_user_id` | string | → `users` | Production manager (null for an admin). |
| `asked_at` | string, nullable |  | When. |
| `status` | string, nullable | `Asked`, `On my way`, `Can't now`, `Done` | Record status. |
| `answer` | string, nullable | `On my way`, `Can't now`, `null` | On my way or Can't now. |
| `answered_at` | string, nullable |  | When. |
| `reason` | string, nullable |  | Required with Can't now. |
| `done_at` | string, nullable |  | Vehicle back. |

### `locationPings` (new 3.2)
New 3.2. Phone positions during trips and runs, every location_interval_s (spec 9). Simulated in the seed.

| Field | Type | Allowed values / reference | Meaning |
|---|---|---|---|
| `id` | string | e.g. `GPS-00001` | Primary key; prefix + number, keeping the width of the collection's ids (JOB-0044 after JOB-0043). |
| `driver_id` | string | → `driverProfiles` | The driver (driverProfiles). |
| `vehicle_id` | string | → `vehicles` | The vehicle. |
| `job_id` | string | → `jobs` | The trip (or run_id for a run). |
| `run_id` | nullable (empty in the seed) | → `dailyTransportRuns` | The staff run. |
| `at` | datetime |  | Ping time. |
| `latitude` | number |  | Latitude (WGS84). Demo values in the seed. |
| `longitude` | number |  | Longitude (WGS84). Demo values in the seed. |
| `accuracy_m` | number |  | GPS accuracy (m). |
| `speed_kmh` | number |  | Speed. |
| `source` | string | `simulated` | gps (simulated in the seed). |

### `vehicleReplacements`
A replacement vehicle for a timetable while the usual one is unavailable. Empty in the seed.

| Field | Type | Allowed values / reference | Meaning |
|---|---|---|---|
| `id` | string | `VRP-…` | Primary key; prefix + number, keeping the width of the collection's ids (JOB-0044 after JOB-0043). |
| `timetable_id` | string | → `timetables` | The timetable. |
| `original_vehicle_id` | string | → `vehicles` | The usual vehicle. |
| `replacement_vehicle_id` | string | → `vehicles` | The replacement. |
| `from_date` | string, nullable |  | First day (inclusive). |
| `to_date` | string, nullable |  | Last day (inclusive). |
| `reason` | string, nullable |  | Reason given by the user. |
| `issue_id` | string | → `vehicleIssues` | The issue that caused it. |
| `status` | string, nullable |  | Record status. |
| `created_by` | string, nullable |  | Who created it (name; "<first> <last> (app)" from the app). The API stores the user id and renders the name. |
| `ended_early` | boolean |  | Ended before to_date. |

### `appCredentials`
App passwords changed from the demo password (prototype only; the real API stores a hash). Not in the seed.

| Field | Type | Allowed values / reference | Meaning |
|---|---|---|---|
| `id` | string | `APC-…` | Primary key; prefix + number, keeping the width of the collection's ids (JOB-0044 after JOB-0043). |
| `user_id` | string | → `users` | The user. |
| `password` | string, nullable |  | Prototype only (plain text). The API stores a hash. |
| `updated_at` | string, nullable |  | When changed. |

### `driverAvailabilityLogs`
An on-call driver's "not available" / "available again" (S04). Not in the seed.

| Field | Type | Allowed values / reference | Meaning |
|---|---|---|---|
| `id` | string | `DAV-…` | Primary key; prefix + number, keeping the width of the collection's ids (JOB-0044 after JOB-0043). |
| `driver_id` | string | → `driverProfiles` | The driver (driverProfiles). |
| `roster_id` | string | → `emergencyOnCallRosters` | The on-call slot. |
| `date` | string, nullable |  | Day (YYYY-MM-DD). |
| `shift` | string, nullable |  | Day or Night. |
| `available` | boolean |  | true / false. |
| `reason` | string, nullable |  | Reason given by the user. |
| `at` | string, nullable |  | When. |
| `created_by` | string, nullable |  | Who created it (name; "<first> <last> (app)" from the app). The API stores the user id and renders the name. |

<!-- collections:end -->
