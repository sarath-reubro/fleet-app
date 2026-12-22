# Client demo script, v1.1

Nine stories in one working day, about 35 minutes. You reset once at the start and then play straight through: each story continues from the one before. Words in **bold** are what you tap. "Say" is what to tell the client.

| # | Story | Who | Time |
|---|---|---|---|
| | Opening: the morning on the web panel | Admin | 2 min |
| 1 | Two departments, one trip | Jayesh, Priya | 4 min |
| 4 | Store arranges its own trailer | Jayesh, Shaji | 4 min |
| 5 | Accounts cancels, the driver is told | Priya, Joshy | 2 min |
| 7 | The live map | Jayesh, Shaji | 2 min |
| 2 | The purchase moves to the main store | Shaji, Joshy | 5 min |
| 6 | Lunch with the vehicle, "bring it back" | Joshy, Jayesh | 3 min |
| 3 | Nine of ten items, request again | Shaji, Jayesh | 3 min |
| 8 | An emergency from Production | Suresh, Jayesh, Mansoor | 4 min |
| 9 | A staff run without names | Jayesh, Anandu | 3 min |
| | Closing: settings and questions | Admin | 3 min |

The numbers are those of the specification and of the story buttons on the demo page. The order here is different on purpose: the stories follow the clock.

**Only 10 minutes?** Play stories 2, 6 and 3 with the **Stories** buttons on the demo page. They show the steps on the screen. Buttons 2 and 3 reset the sample first.

## Before you start

1. Open **https://html.reubro.com/FDMS-v1.1/app/demo.html** in Chrome on the laptop. Without internet: unzip the package, run `python3 -m http.server 8080` in the folder, and open `http://localhost:8080/app/demo.html`. Everything works except the map pictures.
2. Tap **Reset to the sample data** twice. The clock at the top must read **Thu 03 Dec 2026 · 10:30**.
3. In the panel on the left: **Fill in demo login**, then **Sign in**. On a small screen the menu is behind the button at the top left.
4. Choose who is on each phone with the list above it. The buttons Shaji, Jayesh and Joshy are shortcuts.
5. Set Chrome's language to **English (United Kingdom)** the day before, for 24-hour times and day/month dates in the date fields.

**During the demo**
- A detail page has no tabs at the bottom. Tap the arrow at the top left first, then the tab.
- Do not use the story buttons 2 and 3 in the full demo: they reset the day.
- A push stays on the phone for a few seconds. If you miss it, the message is under the bell.
- If something goes wrong, reset and start the story you want. Only story 6 needs an earlier one (story 2, played to the end). After a reset the new trip and request numbers start again, so they can differ from the ones below.

## Opening: the morning on the web panel

1. The **Dashboard** shows what is free now, the open requests by priority, one driver's change waiting, and one outside vehicle to arrange.
2. **Needs attention** lists what the office must solve, each with a button. For example, the Saturday evening bus has no driver.

> Say: "This is your own operation from Jayesh's schedule: five drivers, six vehicles, the bus and HiAce runs. New since our last meeting: the requests come from your departments."

## Story 1: two departments, one trip

*Phone A: Jayesh, production manager. Phone B: Priya Menon, head of Accounts.*

1. **Panel:** open **Trip Requests**. Accounts wants cheques deposited in Al Quoz on Friday at 10:00 (REQ-0041, Fixed time). Store needs gloves and welding rods from Al Quoz by Friday 17:00 (REQ-0042, Flexible).
2. **Phone A:** **Requests**, then **Review** on REQ-0041. Under **Can go with** the app shows REQ-0042, 1.2 km away.
3. Tap **Combine**. Set the planned start to **09:15** and the end to **12:00**. Choose **DXB 10005** and **Anandu V.S.** The app plans the bank for its fixed time.
4. Tap **Combine 2 requests into one trip**.
5. **Phone B:** Priya gets the push. **Requests**, **Approved**, REQ-0041: vehicle, driver and time. Of the Store's job she sees only the place.
6. **Panel:** **Trip Sheets**, the new trip **TRP-1044**: both requests are on it, and the department is General (company).

> Say: "You told us: it is really one trip. The app finds what fits together. The production manager still decides."

*Why Anandu: on Friday Joshy and Mansoor are off, and Sreejith P.C. already has a trip at 10:00. Anandu is marked Overtime.*

## Story 4: Store arranges its own trailer

*Phone A: Jayesh. Phone B: Shaji Thomas, head of Store.*

1. **Phone B:** Shaji's Home shows the trailer for Friday 10:00: "Waiting for the production manager".
2. **Phone A:** **Requests**, **Review** on REQ-0040. "Store asks to arrange the trailer itself." Tap **Approve**, then **Approve: Store arranges it**.
3. **Phone B:** the push says that Shaji can book. On Home, tap **Book the vehicle** and enter a supplier (Emirates Trailer Hire LLC), a vehicle number, a driver name and a phone. Tap **Record booking**.
4. **Panel:** **Outside Vehicles**, **Booked**: the supplier, the driver and who arranged it.
5. **Phone B:** **Mark done**, choose **Done**, **Mark done**. The request is closed.

> Say: "Sometimes you arrange it, sometimes Store does. Either way nothing is booked before the production manager has approved it, and everybody sees the state. An outside vehicle has no tracking and no driver app."

## Story 5: Accounts cancels, the driver is told

*Phone A: Priya. Phone B: Joshy, driver.*

1. **Phone B:** open the 14:35 **Office Duty** on Today. It has two stops: the bank for Accounts and the laptops for IT.
2. **Phone A:** **Requests**, **Approved**, REQ-0033, **Cancel request**. The sheet says what happens: the trip goes on for the other departments. Choose **Not needed any more** and tap **Cancel request**.
3. **Phone B:** Joshy gets "Accounts cancelled REQ-0033: skip the stop at Karama Bank Branch". The IT stop stays.

> Say: "The person who asked cancels it. Nobody has to phone, and the vehicle does not go for nothing."

## Story 7: the live map

*Phone A: Jayesh. Phone B: Shaji.*

1. **Phone A:** **Fleet**, **Map**: the two vehicles on a trip now, each with the time it was last seen.
2. **Phone B:** on Home, tap **View live map** at REQ-0032. Shaji sees only the trip that works for Store.
3. **Panel:** **Fleet Board**, **Map** shows the same vehicles.

> Say: "The position comes from the driver's phone, only from Start to Finish. Not on a break, not off duty. No GPS tracker is needed."

*The positions in the prototype are simulated.*

## Story 2: the purchase moves to the main store

*Phone A: Shaji. Phone B: Joshy.*

1. **Phone B:** Joshy is at Al Noor Tools. The shop says the grinders are at the main store. He has asked to move the stop, and his phone says "Waiting for Shaji Thomas until 10:36".
2. **Phone A:** **Needs your answer** on Home. Open the card: the old and the new place on a map, and the reason. Tap **Approve**.
3. **Phone B:** the answer arrives at once. Open **TRP-1040** under "On the road now": the stop is now the main store in Ras Al Khor.
4. **Top bar:** **Move Joshy near the next stop**. Phone B asks "You are at Al Noor Tools main store… Mark reached?" Tap **Yes**.
5. **Phone B:** **Job Done**, choose **Done**, **Save**. Then tap the blue button until the finish sheet opens, enter who received the goods (Store counter), and tap **Finish trip**.
6. **Phone A:** the request is Completed.

> Say: "The person who asked approves the new place, on the phone, with the map. If there is no answer in ten minutes, the production manager decides. You can change the ten minutes in Settings."

## Story 6: lunch with the vehicle, "bring it back"

*Phone A: Jayesh. Phone B: Joshy. This story needs story 2 played to the end.*

1. **Top bar:** **Pass 10 minutes**, twice. It is 10:50.
2. **Phone B:** go back to **Today** and tap **Take a break**. Lunch, the Hilux and LV-2 are chosen already. Tap **Start break**.
3. **Phone A:** **Fleet**. DXB 10005 shows "With Joshy at LV-2 (break) since 10:50". Tap **Ask to bring it back**, and confirm.
4. **Phone B:** "Please bring DXB 10005 to MSPV now". Tap **On my way**. Jayesh sees the answer on the fleet board, and so does the panel.
5. **Phone B:** **It's back**, then **End break** and confirm. Joshy is free for the 11:00 trip.

> Say: "This was your real problem: an emergency comes, and nobody knows where the vehicle is. Now the board says who has it and where, and one tap asks for it."

## Story 3: nine of ten items, request again

*Phone A: Shaji. Phone B: Jayesh.*

1. **Phone A:** **Requests**, **Past**, REQ-0026. It is **Partly done**: "9 of 10 items; the cutter is out of stock". The driver wrote this at Job Done.
2. Tap **Request again**. The form is filled in with the stop that was left. Choose tomorrow 08:00 to 17:00, change the quantity to **1**, and tap **Send request** twice.
3. **Phone B:** **Requests**, **Review** on REQ-0043: "Again for REQ-0026". Under **Can go with**, tomorrow's trip from story 1 (TRP-1044) already goes to the same market.

> Say: "The driver can close the job honestly, and the last item is not forgotten. It can even ride along on a trip that is already planned."

## Story 8: an emergency from Production

*Phone A: Suresh Babu, head of Production, then Mansoor, driver. Phone B: Jayesh.*

1. **Phone A (Suresh):** **Request a vehicle**, **Emergency Hospital Drop and Pick-up**. The priority is Emergency already. Set the time to **10:55**, search **City Care** as the place, write "Hand injury in the press shop". Tap **Send request** twice.
2. **Phone B:** Jayesh gets a loud alert. In **Requests** the emergency is first in the list.
3. **Phone A:** change to **Mansoor**.
4. **Phone B:** **Review**, **Approve**. Choose **DXB 10002** and **Mansoor**. Tap **Approve and create trip**. Mansoor is working in production, so the app asks for the release: **Confirm release**.
5. **Phone A:** the whole screen is red. Tap **Open trip**, then the blue button: **Start trip** (with the odometer reading), and **Finish trip**. The request is Completed, and Suresh is told.

> Say: "Only trip types that you mark as emergency can be sent like this. A part-time driver is taken out of production only after someone confirms it."

## Story 9: a staff run without names

*Phone A: Jayesh. Phone B: Anandu V.S., driver.*

1. **Panel:** **Daily Transport Chart**. The 12:40 HiAce run says "12 expected" and has no names. The other runs still have names: both ways work.
2. **Phone A:** **Fleet**, **Daily chart**, the 12:40 run. **Copy for Teams** and **Print or PDF** are at the bottom.
3. **Top bar:** **Pass 10 minutes**, eleven times, until 12:40.
4. **Phone B:** open **HiAce midday**, and drive it with the blue button: start with the odometer reading, then **Reached** at each stop. Nobody is asked for a name.

> Say: "You do not have to enter your employees at all. An expected number per run is enough. You can add names later."

## Closing: settings, more to show, questions

**Settings, one minute:** departments (add your own), trip categories, break types, vehicle types, and who may do what under Roles & permissions. "No software change is needed when you add a department."

**If they ask for more, on the web panel:**
- **Report driver absence** on the Dashboard: the affected runs and trips are listed, and a cover is suggested for each.
- **Issues & Service**, **Report an issue**, not motorable: the replacement planner opens.
- **Dispatch Calendar:** the whole day per vehicle and driver.
- **Reports:** utilisation, punctuality, driver hours with breaks, and outside vehicles, all by department.
- **Offline**, above a phone: the driver keeps working, and everything is sent with the original times afterwards.

**Questions for the client**
1. Who is the head, and who is the deputy, of each department? Name, email and phone.
2. Which departments may arrange outside vehicles themselves?
3. Which break types do you want?
4. Will you enter employee names, or work with expected numbers only?
5. The production head: a planner (production manager) or a requester (head of Production)?
6. Can Intune allow location and the Google Maps app on the drivers' phones? Who opens the Google Maps Platform account?
7. Will you tell the drivers that the app shares their location during trips and runs?
8. Who drives the Saturday evening bus, and who is on call at night on Saturdays?

## Good to know

- The department heads' names, the vehicle positions and the Google search results are examples. The bus, HiAce and driver data comes from the client's schedules.
- One browser is one demo. Your phone and your laptop do not share data. On the demo page the panel and the phones do.
- All logins, ids and starting states: `DEMO_DATA_v3.2.md`. This script is played button by button by the test `r9-demo-script`, so it matches the screens.
