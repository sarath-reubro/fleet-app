# Screens of the web admin panel (v1.1)

## Login
- `#/login`, `#/forgot-password`, `#/verify-otp`, `#/reset-password`.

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
- **Employee groups:** `#/employee-groups`, `/add`, `/edit/:id`. Move employees between groups from a date.
- **Who travels where:** `#/employee-route-mapping`.
- **Drivers:** `#/drivers`, `/detail/:id`, `/trip-sheet/:id?date=` (printable daily trip sheet).
- **Admin users:** `#/admins`, `/add`, `/edit/:id`.

## Setup
- **Locations:** `#/locations`, `/add`, `/edit/:id` (search, pin on the map, To check, Merge into…).
- **Routes:** `#/routes`, `/add`, `/edit/:id`.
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

# What changed in v1.1, screen by screen
Every row of the specification's change list (section 13), the demo story that shows it, and the test that checks it. The tests are in `.app-verify-v1.1/flows/`.

## Web admin panel
| Screen | Story | Test |
|---|---|---|
| Settings: Departments, Roles & permissions, Lists and types, Trip categories, Company and rules | Closing | `r7-departments`, `r7-settings` |
| App Users, Employees | | `r7-people` |
| Locations, place search | 8 (app) | `r7-locations`, `r7-place-picker` |
| Trip Requests, with the approve dialog | 1, 3, 4 | `r7-requests`, `r7-approve` |
| Trip Sheets: create, edit, detail, Route tab | 1, 2 | `r7-trips`, `r7-trip-office` |
| Outside Vehicles | 4 | `r7-outside` |
| Fleet Board, with the Map tab | 6, 7 | `r7-fleet` |
| Dispatch Calendar | | `r7-calendar` |
| Timetables, Daily Transport Chart | 9 | `r7-timetables-chart` |
| Dashboard | Opening | `r7-dashboard` |
| Reports | | `r7-reports` |
| Notifications, closing comment on an issue | | `r7-notifications-issues` |

## Mobile app
| Screen | Story | Test |
|---|---|---|
| H01 Department home, H02 Approve a change | 2, 4, 7 | `r8-head-home`, `r8-change-approval` |
| A11 Request a vehicle, with the place search | 3, 8 | `r8-request-form`, `r8-places` |
| A12 Requests, A13 Request | 1, 3, 5, 7 | `r8-request-detail` |
| D01 Today, D16 Take a break, D17 End break | 6 | `r8-driver-break` |
| D04 Trip: arrival question, Job Done result, sharing notice | 2, 8 | `r8-driver-trip`, `r8-arrival` |
| D15 Request a change | 2 (already asked) | `r8-driver-change` |
| D03 Staff run | 9 | `s03-a-run`, `r8-run-delay` |
| D09 Vehicle, D11 Odometer, D13 Trip sheet, D14 My hours | | `r8-driver-day` |
| P01 Home, P05, P06, P06b Requests and approve | 1, 3, 4, 8 | `r8-pm-requests`, `r8-pm-changes` |
| P02, P03, P04 Trips | | `r8-pm-trips` |
| P07, P08 Fleet | 6 | `r8-fleet-board` |
| P09 Daily chart | 9 | `r8-story-9`, `s05-f-fleet-chart` |
| P11 Live map | 7 | `r8-live-map` |
| P12 Outside vehicles | 4 | `r8-outside` |
| M01, M03 to M07 | | `r8-mgmt-reports` |
| A09, A10 My transport | | `r8-my-transport` |
| E01 Employee home | removed | |

# Demo
- **Demo page:** `app/demo.html`, the panel with two or three phones, and a script on the page for stories 2, 3 and 6 (`r8-demo-page`).
- **Each story from a clean start:** `r8-story-1` to `r8-story-9`.
- **The whole of `DEMO_SCRIPT.md` as one day:** `r9-demo-script`.
