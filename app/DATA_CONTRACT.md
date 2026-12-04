# MSPV Transport app: data contract (API brief)

For Athulya's Laravel API. Each app action in the prototype goes through `services/field-service.js` (`FieldService`). This file lists, for each action, what the real API must support. Sessions add entries as they build actions (bible Part 2.6).

Status: **S01**. Conventions and the read helpers are listed below. The first write actions arrive in S02.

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

## Write endpoints
| Prototype | Endpoint idea | Who | Request | Writes | Notifies | Rules |
|---|---|---|---|---|---|---|
| `FieldService.markRead(deliveryId)` | `POST /app/notifications/{id}/read` | the recipient | — | `notificationDeliveries.read_at = at` | — | only your own message; reading twice keeps the first `read_at` |
| `FieldService.markAllRead(userId)` | `POST /app/notifications/read-all` | the recipient | — | `read_at = at` on every unread delivery of the user | — | one batch write |

Arriving in later sessions (bible Part 2.6): login / logout / change password / forgot password (S02), not travelling, vehicle requests (S02), runs and trips, delays, POD, flag a problem (S03), odometer, vehicle issues, on-call availability (S04), new trip, reassign, cancel, approve and reject, release (S05).
