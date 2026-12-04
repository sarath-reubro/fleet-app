# MSPV Transport app: data contract (API brief)

For Athulya's Laravel API. Each app action in the prototype goes through `services/field-service.js` (`FieldService`). This file lists, for each action, what the real API must support. Sessions add entries as they build actions (bible Part 2.6).

Status: **S02**: conventions, notifications, account (login, passwords), not travelling, vehicle requests.

## Conventions
- **Auth.** The app user is a `users` record with `status = 'Active'` and one of these roles: `Employee`, `Driver`, `Production Manager`, `Management`. There is no admin role in the app. A driver's profile is the `driverProfiles` row with `user_id` = the user. The API reads the user from the token, never from the request body.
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
- **Event keys** the app adds (no template needed; the default channel is Push): `request_submitted`, `request_cancelled`, `run_delay`, `trip_started`, `trip_completed`, `driver_flag`, `oncall_unavailable`, `issue_reported`. Existing keys the app receives: `trip_assigned`, `trip_changed`, `trip_cancelled`, `emergency_trip`, `request_approved`, `request_rejected`, `cover_assigned`, `run_changed`, `production_release`.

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
| `FieldService.submitRequest(form)` | `POST /app/requests` | `request_vehicle` (role + `users.can_request_vehicle`) | `trip_type_id, pickup_location_id, drop_location_id, date, time, passengers, guest_details, purpose, instructions`; per category: `flight_number, flight_time` (airport), `hospital_mode` Drop\|Pick-up\|Both, `goods_items[{material, custom_material, quantity, unit, weight_kg}]` (goods); `return_needed, return_time` | `vehicleRequests` with the seed fields: `id = request_number = 'REQ-' + 4 digits`, `requester_id`, `requested_start = date T time`, `requested_end` (return time, else start + 90 min), `status: 'Pending'`, `reviewed_by/at, approval_remarks, rejection_reason, linked_job_id = null`, `passengers` (0 for goods). **New fields:** `created_at`, `source: 'App'`, `return_needed`, `flight_number`, `flight_time`, `hospital_mode`. Flight, hospital and return lines are also added to `instructions` so the web panel shows them. Log `Vehicle Requests / Create`. | admin inbox "New vehicle request" (`vehicleRequest`, id); each PM with `approve_requests` except the requester: event **`request_submitted`** (`related: vehicleRequest`) | Errors per field: `trip_type_id` (active category), `pickup_location_id, drop_location_id` (required, different), `date` (today or later) and `time` (after now when today), `passengers` 1–60 for people, ≥ 1 goods item with material (+ text for "Other") + quantity + unit for goods, `return_time` after the start, `flight_time` HH:mm when given, `purpose` 3–200 chars, `instructions` ≤ 300, `guest_details` ≤ 120. `form`: no `request_vehicle` permission. Places come from `locations` only (no free text: the admin approval needs a location). |
| `FieldService.cancelRequest(id, reason)` | `POST /app/requests/{id}/cancel` | the requester | `reason` | request `status: 'Cancelled'`, `cancel_reason`; if a trip is linked and not started: job `status: 'Cancelled'`, `cancel_reason: 'Request cancelled: <reason>'` + a `jobStatusLogs` line. Log `Vehicle Requests / Cancel` "Cancelled <REQ>: <reason>" (the admin's wording). | the driver: `trip_cancelled` (`related: job`); admin inbox; PMs: event **`request_cancelled`** | Own request only; status Pending or Approved; refused once the trip is On Trip or Completed ("The trip is already on the road. Call the driver or a production manager."). |

**Approval and rejection** are done by an admin (web panel) now, and by PMs in S05. The admin's approve already sends `request_approved` to the requester (by `user_id`, without `related`; the app finds the `REQ-` number in the text). The admin's reject sends nothing to the requester today. The real build should send **`request_rejected`** with the reason (PROGRESS Q12).

Arriving in later sessions (bible Part 2.6): runs and trips, delays, POD, flag a problem (S03), odometer, vehicle issues, on-call availability (S04), new trip, reassign, cancel, approve and reject from the app, release (S05).
