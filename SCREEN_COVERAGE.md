# Screens

## Today
- **Dashboard:** `#/dashboard`. Needs attention, live tiles, open requests by priority, changes waiting, outside vehicles to arrange, vehicles with drivers, on the road now, next 4 hours, trips by category, 7-day vehicle use, site filter.
- **Daily Transport Chart:** `#/daily-transport/chart?date=`. Printable, PDF, Copy as text (Teams), Excel. Works without names (expected passengers).
- **Staff runs:** `#/daily-transport`, with detail at `/detail/:id`. Change driver, vehicle or times for a day, back to plan, hand-over, mark reached for the driver, cancel.
- **Trip sheets:** `#/trip-sheets`, `/add` (prefill with `?date&start&vehicle&driver&category`), `/edit/:id`, `/detail/:id` (`?tab=route` for the Route tab).
- **Outside vehicles** (v1.1): `#/outside-vehicles`, with detail at `/detail/:id` (record or change the booking, mark done, cancel).
- **Fleet board:** `#/fleet-board/vehicles`, `/drivers`, `/progress`, `/map` (v1.1).
- **Dispatch calendar:** `#/fleet-board/calendar?date=`.
- **Trip requests:** `#/vehicle-requests` (`?status=open&priority=Fixed`), `/add`, `/edit/:id`, `/detail/:id`. Approve dialog: new trip, add to a trip, combine, outside vehicle, the department arranges it.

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
- **App users** (v1.1): `#/users`, `/add`, `/edit/:id`, `/detail/:id`, `/import`.
- **Employees** (v1.1, records without a login): `#/employees`, `/add`, `/edit/:id`, `/detail/:id` (with "not travelling"), `/import`.
- **Employee groups:** `#/employee-groups`. Move employees between groups from a date.
- **Who travels where:** `#/employee-route-mapping`.
- **Drivers:** `#/drivers`, `/detail/:id`, `/trip-sheet/:id?date=` (printable daily trip sheet).
- **Admin users:** `#/admins`.

## Setup
- **Locations:** `#/locations`, `/add`, `/edit/:id` (search, pin on the map, To check, Merge into…).
- **Routes:** `#/routes`.
- **Settings:**
  - `#/settings/departments` (v1.1)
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
  - `#/reports/outside` (v1.1)
- **Activity log:** `#/activity-log`.
- **Notifications:** `#/notifications`, with tabs for admins and for app users (delivery log).
