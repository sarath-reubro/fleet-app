# Client demo script

> **This is the v1.0 script.** It is rewritten for the nine v1.1 stories in session R9. Employees such as Sudheesh Das and Thomas Mendoza no longer log in, so the steps of Part B that use them do not work any more. To show v1.1 now, open `app/demo.html` and play stories 2, 3 and 6 with its story script. All nine stories are described in `DEMO_DATA_v3.2.md`.

## Part A: The admin panel (about 20 min)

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
- Show **Print / PDF** and **Copy as text (Teams)**. Anil can follow this sheet.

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
- Passenger example: open Sudheesh Das's REQ-0030 for **Mon 07 Dec 09:00–10:30**. In **Approve**, first change **Expected end** to **10:00**. The requested window clashes with vehicle availability and offers no free vehicle. The shorter window makes the Hyundai Accent available.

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


## Part B: The mobile app (about 15 min)

Serve the whole prototype folder with `python3 -m http.server 8080` and open `http://localhost:8080/app/demo.html` in Chrome. For UK-style date and 24-hour time controls, set the demo laptop and Chrome's preferred language to **English (United Kingdom)** ahead of rehearsal. Restart Chrome and check the pickers. Their appearance follows the browser and operating system.

The left panel is the admin. Sign in with **Fill in demo login → Sign in** or use `admin@fdms-demo.example` / `Demo@123`. At 1366 × 768, open the admin navigation with the top-left menu and use the sliders button for **Prototype tools**. Change the **Demo date** and **Demo time**, then click **Apply date and time**. The top clock and both phones follow the admin. The demo page's **Reset to the sample data** takes two clicks and signs out both phones. Reset before each story and choose the personas again. The sample starts on **Thu 03 Dec 2026 at 10:30**.

### 1. Request, approve and drive (4 min)

1. Pick **Sudheesh Das** on Phone A and **Anil** on Phone B. In admin, open **Trip Requests**. On A, tap **Requests → Request a vehicle → Airport Drop**. Choose **MSPV** to **Dubai International Airport (DXB)**, **Thu 03 Dec 2026**, **12:00**, one passenger, **No** return. Type **Airport drop** as the purpose. Tap **Send request**, then confirm with **Send request**. The new request is **REQ-0032**, Pending in the admin. B receives the request banner.
2. On B, open the banner or **Requests → To approve → REQ-0032 → Approve**. Keep **12:00–13:30**. Choose **DXB 10004 Hyundai Accent** and **Sreejith P.C.** Pause on the approval sheet. To show the assignment arriving live, change A to **Sreejith P.C.**, then tap **Approve and create trip** on B. A receives the **TRP-1030** banner. The admin shows REQ-0032 Approved with its linked trip. Switch B to **Sudheesh Das** and open **Alerts** to see the approval details.
3. Sreejith P.C. already has **TRP-1021** on the road. Set the clock to **11:58**. On A, open **Trips → TRP-1021** and confirm **Job Done → Returning to Fortune Park → Finish trip**, one action at a time. The admin's TRP-1021 detail shows completion.
4. Set the clock to **12:00**. On A, open **Today** and the **TRP-1030** duty. Tap **Start trip** and confirm. Check **On Trip** and **Driver tapped Start** on the admin trip detail. Set the clock to **12:45**, then on A tap **Finish trip** and confirm. The admin sees **Completed** and the finish log. B receives the completion banner and can open the request timeline.

### 2. Staff run and passenger delay (3 min)

1. Reset. Pick **Joshy** on A and **Thomas Mendoza** on B. On B open **My transport**. In admin set **Thu 03 Dec 2026 at 18:25** and open **Staff Runs → HiAce evening – office staff & MSPV night shift** (RUN-0040, shown in admin as RUN-20261203-04).
2. On A open the HiAce evening duty on **Today**. Tap **Start run**, enter **97110** in the odometer sheet, then **Save and start run**. The admin run shows **On Trip** and actual start **18:25**. Thomas sees **On the way**.
3. Leave **Dugasta** as the next stop. Tap **Report a delay → Heavy traffic → 10 min → Send**. The admin **Delays** tab shows the entry. Thomas sees **Delayed ~10 min** and the banner gives his revised LV-2 pick-up, about **19:30**.
4. Return to **Stops & progress** in admin. Advance the clock before each driver tap. Confirm **Reached Dugasta** at **18:55**, **Reached Al Ghadeer** at **19:08**, **Reached LV-2** at **19:30**, then **Reached MSPV** at **19:40**. The admin shows every actual time and the completed run. Thomas sees **Arrived**.

### 3. Breakdown and return to service (2 min)

1. Reset. On A pick **Joshy → Vehicle → DXB 10002 → Report an issue**. Choose **Breakdown**, **No, it can't be driven**, **Major** and type **Engine warning light**. Tap **Send to the office → Yes, report it**.
2. In admin open **Issues & Service → ISS-005 → Plan replacement** and show the affected evening run. Go back to the issue and click **Close Issue**. Enter **Inspected and cleared the engine warning**, tick **Confirm Vehicle Is Motorable**, then **Confirm & Close Issue**. The issue is Closed, A shows the HiAce as Motorable and the evening run is assigned to DXB 10002.

### 4. Emergency call-out (3 min)

1. Reset. On A pick **Anil** and on B pick **Sreejith P.C.** Leave the clock at **10:30**. On A tap **New trip → Emergency Hospital Drop and Pick-up**. Continue through the passenger details with one passenger. Confirm **10:30–11:00**, **MSPV** to **City Care Hospital**.
2. The assignment step shows **Sreejith P.C.** on call, **TRP-1021** as his conflict and **Joshy** as the best free driver. Tap **Use on-call driver and vehicle → Review trip → Create trip**. Type **Urgent hospital transfer** and tap **Confirm emergency**.
3. B receives the full-screen emergency alert. Tap **Open trip**. In admin, open **On-call Roster → Call-outs** and show the trip, driver, time and PM. The earlier TRP-1021 appears as **Pending Assignment** in Trip Sheets.

### 5. Offline driver and later delivery (3 min)

1. Reset. Pick **Joshy** on A and set **Thu 03 Dec 2026 at 18:25**. Open the HiAce evening duty on the phone and its **Staff Runs** detail in admin. Click **Offline** above Phone A. Tap **Start run**, enter **97110** and tap **Save and start run**. The phone shows **Waiting to send** while the admin run remains Assigned.
2. Set the clock to **18:44** and confirm **Reached Dugasta**. Set it to **18:58** and confirm **Reached Al Ghadeer**. Tap the grey offline bar on the phone to show four queued updates. Close the sheet. The admin still shows an unstarted run.
3. Set **19:06**. Click **Offline** above A again. The toast says **4 updates sent**. The admin shows **18:25**, **18:44** and **18:58** in the run detail, and the vehicle's odometer tab shows the original **18:25** reading. Reset at the end of rehearsal.
