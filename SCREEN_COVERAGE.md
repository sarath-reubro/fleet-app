# Screens

## Today
- **Dashboard:** `#/dashboard`. Needs attention, live tiles, on the road now, next 4 hours, trips by category, 7-day vehicle use, site filter.
- **Daily Transport Chart:** `#/daily-transport/chart?date=`. Printable, PDF, WhatsApp share, Excel.
- **Staff runs:** `#/daily-transport`, with detail at `/detail/:id`. Change driver, vehicle or times for a day, back to plan, hand-over, mark reached for the driver, cancel.
- **Trip sheets:** `#/trip-sheets`, `/add` (prefill with `?date&start&vehicle&driver&category`), `/edit/:id`, `/detail/:id`.
- **Fleet board:** `#/fleet-board/vehicles`, `/drivers`, `/progress`.
- **Dispatch calendar:** `#/fleet-board/calendar?date=`.
- **Trip requests:** `#/vehicle-requests`, with detail at `/detail/:id`.

## Plan
- **Timetables:** `#/timetables`, `/add`, `/edit/:id`, `/detail/:id`.
- **Driver assignment** (regular rota and cover): `#/driver-assignments`, `/add`, `/edit/:id`.
- **On-call roster** (with gaps and call-outs): `#/rosters`, `/add`.
- **Leave & cover:** `#/leave`, `/add`, `/detail/:id`, `/cover/:id`.

## Fleet
- **Vehicles:** `#/vehicles`, `/add`, `/edit/:id`, `/detail/:id` (Service and Odometer tabs), `/replace/:id` (replacement planner).
- **Issues & service:** `#/vehicle-issues`, with detail at `/detail/:id`.
- **Documents & expiry:** `#/documents`, `/add`, `/renew/:id`.

## People
- **Employees & users:** `#/users`, `/add`, `/edit/:id`, `/import`. The view dialog includes "not travelling".
- **Employee groups:** `#/employee-groups`. Move employees between groups from a date.
- **Who travels where:** `#/employee-route-mapping`.
- **Drivers:** `#/drivers`, `/detail/:id`, `/trip-sheet/:id?date=` (printable daily trip sheet).
- **Admin users:** `#/admins`.

## Setup
- **Locations:** `#/locations`.
- **Routes:** `#/routes`.
- **Settings:**
  - `#/settings/company`
  - `#/settings/trip-categories`
  - `#/settings/masters`
  - `#/settings/roles`
  - `#/settings/notifications`
  - `#/settings/scheduled-reports`
  - `#/settings/profile`
  - `#/settings/password`

## Records
- **Reports:**
  - `#/reports/utilisation`
  - `#/reports/punctuality`
  - `#/reports/trip-types`
  - `#/reports/driver-activity`
  - `#/reports/register`
  - `#/reports/callouts`
- **Activity log:** `#/activity-log`.
- **Notifications:** `#/notifications`, with tabs for admins and for app users (delivery log).
