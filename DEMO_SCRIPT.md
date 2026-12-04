# Client demo script (about 20 minutes)

**Before you start:**
- Open Prototype tools and click **Reset to the sample data**.
- Check that the clock in the top bar reads **Thu 03 Dec 2026, 10:30**.
- Log in with `admin@fdms-demo.example` / `Demo@123`.

The sample data is the client's own operation from Jayesh's schedule of 16 Nov:
- The Ashok Leyland morning chain (05:10–09:10) and evening chain (18:00–21:10).
- The HiAce office runs and the MSPV night-shift pick-up.
- Their 5 drivers and 6 vehicles, with the photos from their own wireframe.

## 1. The morning view (Dashboard)
- The top tiles show what is free now: vehicles, drivers, runs done, and trips on the road.
- **Needs attention** is the administrator's list for the morning:
  - The Saturday evening bus has no driver yet.
  - Nobody is on night call on Saturday.
  - The Hilux insurance expires in 12 days.
  - The bus service is due.
  - Two new joiners are not on any run.
- Each item has one button that fixes it.

## 2. The chart Benzine asked for (Daily Transport Chart)
- Show the bus morning chain: every stop, the time, and who gets on and off.
- Two employees are marked "not travelling today" (one on home leave, one sick).
- Show **Print / PDF** and **Share** (WhatsApp). Anil can follow this sheet.

## 3. Who is free, and until when (Fleet Board → Drivers, then Dispatch Calendar)
- **Sreejith P.C.** is driving to DXB until 11:55. The flight landed late and the driver reported the delay.
- **Sreejith K.V.** and **Mansoor** are part-time drivers. They are *in production* now and are suggested last.
- **Anandu** is off duty until 12:30. **Joshy** is free until 11:00.
- **Dispatch Calendar:** the whole day for every vehicle and driver. Click an empty space on the Canter's row at 14:00 and the trip form opens with the time and vehicle filled in.

## 4. A request from production (Trip Requests)
- Open REQ-0031: Anil asks for 3 bundles of bending steel (1,500 kg) to go to ARES tomorrow at 14:00.
- Click **Approve**:
  - Only goods vehicles that can carry the load and are free are offered.
  - Drivers are listed best first.
- The trip sheet is created, and Anil is told who is coming and in which vehicle.

## 5. Emergency (Create trip → Emergency Hospital Drop and Pick-up, now)
- The form shows who is on call. Sreejith P.C. is on day call but busy at the airport, so the system points to the driver who is free.
- On save, the call-out is logged in the on-call record and the driver gets an emergency alert.

## 6. A driver calls in sick (this is the key story)
1. Dashboard → **Report driver absence** → Sreejith K.V., Emergency, Fri 4 to Sat 5 Dec.
2. The form already lists what he would have done: Friday's morning bus and Friday night on-call.
3. **Save and plan cover.** The system suggests a cover for each duty:
   - It needs a heavy licence for the bus.
   - It checks the driver is free and not on leave or weekly off.
   - Overtime is marked.
4. **Save cover.** Open the Daily Transport Chart for Friday: the bus shows the cover driver.
5. He comes back early: open the leave → **Cancel leave**. Friday's bus goes back to him by itself.

## 7. A vehicle breaks down (Issues & Service → Report an issue)
- Report the HiAce as *not motorable*. The replacement planner opens with every run and trip on the HiAce.
- No other vehicle has 10 seats free at that time, so the system says so. It does not hide the problem.
- Close the issue: the HiAce is back in service and its runs return to it.

## 8. One trip, three jobs (Trip Sheets → TRP-1024, tomorrow)
- Mr. Varma's example: deliver steel to ARES, drop a welding machine for repair, and collect cut parts.
- The driver does them in any order and taps Job Done after each.
- TRP-1020 (this morning) shows the **proof of delivery** photo.

## 9. Utilisation and hours (Reports)
- **Vehicle utilisation:** hours on the road against the 05:00–22:00 day. The bus is used about a third of the day; the cars much less.
- **Driver hours:** driving, production hours of the part-time drivers, and overtime.

## 10. Their own settings (Settings)
- Trip categories (and what each one asks), materials, location types, document types, on-call shift times and permissions per role.
- "No software change needed when you add a hospital, a supplier or a new trip category."

## Questions to confirm with the client at the end
1. **Part-time drivers:** they can be given trips between bus runs only as a last resort, with production's agreement. Is that right?
2. **Duty hours and weekly off:** the prototype assumes Sreejith K.V. and Mansoor work 05:00–14:00, Anandu 12:30–21:30, Sreejith P.C. 06:30–15:30 and Joshy 10:30–19:30, with weekly off on Sunday, except Mansoor and Joshy on Friday.
3. **On-call shifts:** day 06:00–18:00 and night 18:00–06:00. Who is on call on which days?
4. **Saturday evening bus:** who drives it?
5. **"Trip sheet":** do they mean one trip, or the driver's daily sheet? Both are in the system.
6. **Ramadan timings** for the bus (the prototype shows an example 30 minutes later).
7. **Transport for managers and drivers:** do Jayesh, Anil or management need the staff bus? Which drivers ride the bus on days they are not driving? (Set per person; on/off per role in Settings.)
8. **Data to load:** the employee list with accommodation, site, shift and group; the hospitals and suppliers they use; vehicle documents and service history.
