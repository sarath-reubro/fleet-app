> **This is the v1.0 report of 3 and 4 Dec.** The results of v1.1 are in `CHANGES.md`, "R9".

# Test report: final prototype, 3 Dec 2026

The tests ran in headless Chrome against `index.html`, with the sample data reset before each group. They ran twice: once with the browser in **Asia/Dubai** and once in **UTC**. Result: **40 of 40 passed** in both timezones, and no script errors on any of the 59 screens.

| Area | What was checked |
|---|---|
| Driver detail (B1) | Page opens, all tabs render |
| Emergency leave → cover | The leave form lists all 3 affected bus runs, including days not generated yet. Saving opens the cover planner with a cover pre-selected for every duty, including the on-call slot. The cover applies to generated and future runs. Cancelling the leave gives the runs back to the regular driver and cancels the cover |
| No eligible cover | Leave form and Needs attention show "no eligible driver" when no heavy-licence driver is free |
| Run on the road (B3) | Leave does not remove the driver from a run that has started; the cover planner shows it locked |
| Re-publish (B4) | A change made for one day survives re-publishing the regular assignment |
| Trip conflicts (B5) | Booking the bus at 06:00 next Monday clashes with the morning run, which is not generated yet |
| Change vehicle (B6) | Busy and goods vehicles are not offered for a HiAce run |
| Dates (B2) | On-call slots for 14–16 Dec save on 14–16 Dec in Dubai and UTC |
| Breakdown | Its runs appear in Needs attention; the replacement planner lists them and says when no vehicle fits; closing the issue clears it |
| Timetable change | Moving the evening timetable by 30 minutes moves today's and tomorrow's runs that have not started |
| Group change | A member added from 4 Dec is on the 4 Dec run; today's completed run is unchanged |
| Not travelling | An absent employee drops off the run |
| Employees on no run | The two new joiners are flagged |
| Clock-aware status | At 10:30: Sreejith K.V. in production; Anandu off duty until 12:30; Joshy free until 11:00; Sreejith P.C. driving |
| Ranking | At 16:30 the permanent driver on duty is suggested first; part-time drivers come last |
| Update for the driver | Marking the first stop on the driver's behalf starts the run |
| On-call gap | The night of Sat 5 Dec is flagged |
| Emergency vs staff run | An emergency trip that takes Anandu sets the evening bus to "Needs driver" |
| Production hours | Part-time drivers show driving and production hours |
| Request approval | REQ-0031 offers only the Canter (load), ranks the permanent driver first, creates the trip with goods and notifies Anil |
| Transport per role (4 Dec) | Section 02 shows transport and vehicle request for Production Manager and Management, and transport only for Driver (with a hint). Editing Anil keeps his request access; giving Anil and Anandu transport puts them in the timetable passenger picker; a driver listed on the run they drive is left off it. All 78 screens load with no errors |

## Still to confirm with the client
These were open for v1.0. The questions for v1.1 are at the end of `DEMO_SCRIPT.md`.
- Driver duty hours and weekly off days.
- On-call shift hours and rota.
- Who drives the Saturday evening bus.
- Ramadan timings.
- The meaning of "trip sheet".
