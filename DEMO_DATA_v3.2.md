# Demo data v3.2 (seed 3.2.2)

The sample data of the v1.1 prototype, fixed for every rollout session (bible Part 2.5) so the API examples, the DB design, the Stitch screens and the prototype all use the same names and ids. Built by `Deliverables/.build-prototype-seed-v1.1.js` into `data/seed-data.js` (`meta.prototype_version` 3.2.2, `meta.data_model` 3.2). Every field is described in `app/DATA_CONTRACT.md`, "Collections and fields".

All names, emails and phone numbers are invented demo values. In the sample data the last name and phone of every employee, and the phone of every app user, are blank (seed 3.2.2, 22 Dec 2026). The fields are still there. Map coordinates are approximate demo values (`meta.coordinates_note`).

## The demo clock

**Thursday 03 Dec 2026, 10:30** (Asia/Dubai). Every starting state below is true at that time. "Friday" is 04 Dec, "Monday" 07 Dec.

## Logins

Password for every app login: `Demo@123`. The web panel: `admin@fdms-demo.example` / `Demo@123`.

| User | Name | Role | Department | App login |
|---|---|---|---|---|
| USR-118 | Jayesh M. | Production Manager | none | in the presenter panel |
| USR-119 | Anil | Production Manager | Production | in the presenter panel |
| USR-120 | Benzine Sylvester | Management | none | in the presenter panel |
| USR-121 | Srinivas | Management | none | in the presenter panel |
| USR-122 / DRV-001 | Sreejith K.V. | Driver (part-time) | Production | in the presenter panel |
| USR-123 / DRV-002 | Anandu V.S. | Driver (part-time) | Production | in the presenter panel |
| USR-124 / DRV-003 | Mansoor | Driver (part-time) | Production | in the presenter panel |
| USR-125 / DRV-004 | Sreejith P.C. | Driver | none | in the presenter panel |
| USR-126 / DRV-005 | Joshy | Driver | none | in the presenter panel |
| USR-128 | Shaji Thomas | Department Head | Store | `shaji@mspv.example` |
| USR-129 | Liju Joseph | Department Head (deputy) | Store | `liju@mspv.example` |
| USR-130 | Priya Menon | Department Head | Accounts | `priya@mspv.example` |
| USR-131 | Arun Kumar | Department Head | Design | `arun@mspv.example` |
| USR-132 | Nikhil Raj | Department Head | IT | `nikhil@mspv.example` |
| USR-133 | Fathima Rahman | Department Head | Procurement | `fathima@mspv.example` |
| USR-134 | Ramesh Pillai | Department Head | Logistics | `ramesh@mspv.example` |
| USR-135 | Deepak Mohan | Department Head | Electrical Engineering | `deepak@mspv.example` |
| USR-136 | Suresh Babu | Department Head | Production | `suresh@mspv.example` |

- **User id 127 is left free:** it is the demo administrator in the DB design. No head's name clashed with a seed name, so the bible's names are used as they are.
- **Employees:** USR-001..117 are records only. They have `email` null and `app_access` false, and they cannot log in (spec 3). Production has 83 of them and Store 25. The 9 office employees are spread over Accounts, IT, Procurement, Design, Logistics and Electrical Engineering.
- **The presenter panel** (app, top right) lists the drivers, seven heads (Shaji, Liju, Priya, Suresh, Arun, Nikhil, Ramesh), the two production managers and Benzine.

## Departments, types and places

- **Departments:** `DEP-00` General (company), which is built in (`is_system`) and is never a person's department. Then `DEP-01` Accounts, `DEP-02` Logistics, `DEP-03` Procurement, `DEP-04` IT, `DEP-05` Design, `DEP-06` Electrical Engineering, `DEP-07` Production, `DEP-08` Store.
- **Vehicle types:**
  - Company types: `VT-01` Bus (DXB 10001), `VT-02` Van (DXB 10002 HiAce), `VT-03` Car / Sedan (DXB 10003 Yaris, DXB 10004 Accent), `VT-04` Pickup (DXB 10005 Hilux), `VT-05` Light truck (DXB 10006 Canter).
  - Outside only: `VT-06` Trailer, `VT-07` 10-ton truck, `VT-08` Taxi, `VT-09` Other.
- **New places:**

  | Place | Notes |
  |---|---|
  | `LOC-018` Al Quoz Bank Branch | 1.2 km from `LOC-017` Hardware Market, Al Quoz, so the two are "nearby" (`settings.nearby_km` 3) |
  | `LOC-019` Al Noor Tools, Al Quoz | Added from Google search, `needs_check` |
  | `LOC-020` Karama Bank Branch | |
  | `LOC-021` Karama IT Services | |

  `LOC-015` Al Quoz Steel Supply is 3.7 km from Hardware Market, so it is not nearby.
- **Settings:**

  | Setting | Value |
  |---|---|
  | Nearby | 3 km |
  | Driver-change answer time | 10 min |
  | Arrival radius | 150 m |
  | Location interval | 60 s |
  | Location kept for | 90 days |
  | "Employees on no run" check | off |
  | Break types | Lunch, Tea, Prayer, Rest, Other |

## Next ids

`REQ-0043`, `JOB-0044` / `TRP-1044`, `OUT-004`, `TCR-002`, `BRK-004`, `CUS-003`, `BBR-001`. New ids keep each collection's width (JOB-0044, not JOB-044).

## Requests and trips in the seed

| Request | Department | Priority | State at 10:30 | Trip |
|---|---|---|---|---|
| REQ-0021..0025 | Logistics, Procurement, Store, Accounts, Design | mixed | Completed (history for reports) | TRP-1039, 1034, 1031 (outside), 1033, 1030 |
| REQ-0026 | Store | Flexible | **Partly done** (story 3) | TRP-1032 |
| REQ-0027 | Design | Fixed | Cancelled (v1.0, moved to Arun Kumar) | — |
| REQ-0028 | Production | Fixed | Rejected (v1.0, moved to Suresh Babu) | — |
| REQ-0029 | Production | Fixed | Approved (v1.0, moved to Suresh Babu; Sudheesh is the passenger) | TRP-1023 Thu 14:00 |
| REQ-0030 | Logistics | Fixed | Pending (v1.0, moved to Ramesh Pillai) | — |
| REQ-0031 | Production | Fixed | Pending (v1.0, moved from Anil to Suresh Babu) | — |
| REQ-0032 | Store | Flexible | **In progress** (story 2) | TRP-1040 |
| REQ-0033 | Accounts | Fixed Thu 15:00 | **Approved** (story 5) | TRP-1043 (combined, General) |
| REQ-0034 | IT | Flexible Thu 13:00–18:00 | Approved | TRP-1043 |
| REQ-0035 | Design | Fixed Fri 08:00 | Approved, outside vehicle Booked (OUT-002, Gulf Heavy Transport, arranger Jayesh) | TRP-1041 |
| REQ-0036 | Logistics | Fixed Mon 07:30 | Approved, outside vehicle To arrange (OUT-003, arranger Ramesh) | TRP-1042 |
| REQ-0037 | Procurement | Flexible Fri | Pending (Al Quoz Steel Supply: same day as story 1 but 3.7 km away, so not "Can go with") | — |
| REQ-0038 | Electrical Engineering | Fixed Mon 11:00 | Pending (Equipment Repair Workshop) | — |
| REQ-0039 | Store (Liju) | Flexible Mon–Tue | Pending (same workshop, so it can go with REQ-0038) | — |
| REQ-0040 | Store | Fixed Fri 10:00 | **Pending, Store arranges a trailer** (story 4) | — |
| REQ-0041 | Accounts | Fixed Fri 10:00 | **Pending** (story 1) | — |
| REQ-0042 | Store | Flexible Fri, by 17:00 | **Pending** (story 1) | — |

The v1.0 pushes and admin notes of REQ-0027..0031 follow the requests to their new requesters: NDL-002 "REQ-0029 approved" goes to Suresh Babu, and the admin's "New request" note for REQ-0031 names him.

**Today's other duties for Joshy** (they matter when you play the stories):
- TRP-1040, 10:00–10:55, On Trip (Hilux);
- TRP-1022, 11:00 (Canter), Assigned;
- TRP-1043, 14:35–16:30 (Hilux), Assigned;
- the HiAce evening run RUN-0040 at 18:35.

Joshy's duty window is 9 h, and he is off on Fridays.

## The nine stories (spec 17): starting state and how to play them

1. **Combine a Store purchase and an Accounts bank deposit.**
   - *Starting state:* REQ-0042 (Store, Hardware Market, Flexible, needed by Fri 17:00) and REQ-0041 (Accounts, cheque deposit at Al Quoz Bank Branch, Fixed Fri 10:00). Both are Pending, 1.2 km apart.
   - *Play:* as Jayesh, approve REQ-0041 and use Can go with, which shows REQ-0042. Combine them on one trip on Friday. The trip's department is General (two departments).
   - *Note:* on Friday Joshy and Mansoor are off and Sreejith P.C. has TRP-1024 (10:00–13:30). The rule checks use Anandu V.S. (tagged Overtime) in the Hilux, starting 09:15, so the bank stop is on time; a 09:30 start shows the "later than its Fixed time" warning.
2. **A driver change at the site.**
   - *Starting state:* TRP-1040 is in progress with Joshy in DXB 10005 Hilux, for REQ-0032 (Store purchase at Al Noor Tools, Al Quoz). TCR-001 waits for Shaji ("the main store is in another area"). The phone's arrival was recorded at 10:23, and the change escalates at 10:36.
   - *Play:* as Shaji, approve or reject. Or let 10 minutes pass so that Jayesh decides. Then, as Joshy, tap Job Done with an outcome and finish: a goods trip still needs a delivery note, as in v1.0. The trip ends at 10:55.
3. **Partly done and Request again.**
   - *Starting state:* REQ-0026 (Store, TRP-1032), Partly done: "9 of 10 items; the cutter is out of stock".
   - *Play:* as Shaji, use Request again. The copy has only the unfinished task.
4. **Store arranges a trailer itself.**
   - *Starting state:* REQ-0040, a Trailer from Al Quoz Steel Supply to ARES, Fri 10:00, with "my department arranges it" ticked. Pending.
   - *Play:* as Jayesh, approve the head's own arrangement. As Shaji, record the booking, then mark it done.
5. **Cancel an approved request.**
   - *Starting state:* REQ-0033 (Accounts), Approved, on TRP-1043. TRP-1043 is planned and not started, and it also carries REQ-0034 (IT).
   - *Play:* as Priya, cancel REQ-0033. Its bank stop leaves TRP-1043, which carries on for IT, and the trip's department becomes IT.
6. **A break with the vehicle, and "bring it back".**
   - *Starting state:* Sreejith K.V. is already On break (Rest, since 09:30) at LV-2 with DXB 10001 bus (BRK-003, custody CUS-002).
   - *Play this after story 2:* at 10:30 Joshy is still on TRP-1040, so finish it first (10:55). Joshy is then Free and can take Lunch at LV-2 with the Hilux. Then, as Jayesh, ask him to bring it back before TRP-1022 at 11:00.
   - *Why:* the bible's state for story 6 (Joshy back and Free) and story 2 (TRP-1040 in progress) cannot both hold at 10:30. Story 2 wins the starting state, and story 6 follows it.
7. **Live map.**
   - *Starting state:* simulated GPS positions (`locationPings`, 144) for every trip in progress at 10:30: TRP-1021 and TRP-1040 (TRP-1020, finished earlier today, keeps its track). No run is in progress at 10:30.
   - *Play:* the live map and the trip tracks (R7, R8).
8. **Emergency request.**
   - *Starting state:* "Emergency Hospital Drop and Pick-up" (TYP-004) is the only category with the emergency flag.
   - *Play:* as Suresh Babu, request it as Emergency. The planners get `emergency_request`.
9. **A staff run with no names.**
   - *Starting state:* TT-006 "HiAce midday – ARES half-day staff (no names)" has no passengers and expects 12. Today's run is RUN-0041 (RUN-20261203-05, 12:40–13:25, Anandu V.S., DXB 10002), and it carries the 12.
   - *Play:* the chart and run screens show "12 expected" instead of names.

## Checking the data

`node Deliverables/.app-verify-v1.1/rules/data.mjs` checks the following:
- every reference resolves;
- ids are unique;
- every event has a template;
- the settings, roles, departments and people above;
- the starting state of each story.

`node Deliverables/.app-verify-v1.1/rules/run-all.mjs` runs it with the rule scripts.
