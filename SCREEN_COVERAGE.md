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

# Screens of the mobile app (v1.1)
The full list with addresses is in `app/README.md`, "Routes".

| Role | Screens |
|---|---|
| Everyone | A01–A05 login and passwords, A06 Alerts, A07 Me, A08 Change password; A09 My transport for a person with staff transport |
| Department head | H01 Home, H02 Approve a change, A11 Request a vehicle, A12 Requests, A13 Request, P12 Outside vehicles (when the department arranges), P07 and P08 Fleet (view only) |
| Driver | D01 Today, D02 Trips, D03 Staff run, D04 Trip, D05 Delay, D06 Proof of delivery, D07 Flag a problem, D08 Emergency alert, D09 Vehicle, D10 Report an issue, D11 Odometer, D12 On call, D13 Trip sheet, D14 My hours, D15 Request a change, D16 Take a break, D17 End break |
| Production manager | P01 Home, P02 Trips, P03 Trip, P04 New trip, P05 Requests, P06 Request, P06b Approve, P07 Vehicles, P08 Drivers, P09 Daily chart, P10 Release, P11 Live map, P12 Outside vehicles; H02 after the answer time; A11–A13 for own requests; D10 |
| Management | M01 Home, P07–P09 and P11 (view only), M03 Reports, M04 Utilisation, M05 Punctuality, M06 Driver hours, M07 Trips by category; A11–A13 for own requests |
