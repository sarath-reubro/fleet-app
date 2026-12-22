# How to run and host the prototype, v1.1

The prototype is a folder of static files. It needs no PHP, no database and no server rules. All paths are relative, so it works in any folder of any web server.

## Run it on a computer

```bash
unzip FDMS_Prototype_v1.1_Admin_and_App.zip
cd FDMS_Prototype_v1.1
python3 -m http.server 8080
```

- Admin panel: `http://localhost:8080/`
- Mobile app: `http://localhost:8080/app/`
- Panel and phones side by side: `http://localhost:8080/app/demo.html`

## Put it on html.reubro.com

v1.1 gets its **own folder, `/FDMS-v1.1/`**, next to v1.0. Nothing in `/FDMS/` is replaced, changed or deleted.

1. Unzip `FDMS_Prototype_v1.1_Admin_and_App.zip` on your computer. Upload from this copy, not from the working folder: the working folder has a hidden `.git` folder.
2. Delete the `.md` files from the unzipped copy, here and in `app/`. The site does not need them, and they are internal notes that anybody with the address could read.
3. On the server, next to the folder `FDMS`, make a new folder with the exact name `FDMS-v1.1` (capitals count).
4. Upload the **contents** of `FDMS_Prototype_v1.1` into it: `index.html`, `dashboard.html`, `app`, `assets`, `components`, `data`, `pages`, `services`. `index.html` must lie directly in `FDMS-v1.1`.
5. Open the addresses below, each once in a private window.

| What | Address |
|---|---|
| Admin panel | https://html.reubro.com/FDMS-v1.1/ |
| Mobile app | https://html.reubro.com/FDMS-v1.1/app/ |
| Demo page (for the presenter) | https://html.reubro.com/FDMS-v1.1/app/demo.html |
| v1.0, unchanged | https://html.reubro.com/FDMS/ |

**Check after the upload**
- The login page of the panel shows the tag **v1.1**, and the clock reads Thu 03 Dec 2026, 10:30.
- On a phone, open the app address: the round black button is there, without any special link. Log in as `jayesh@mspv.example` / `Demo@123`. Play story 1 of `DEMO_SCRIPT.md`.
- Open v1.0 in the same browser. It still works, with its own data and its own login.

**To replace v1.1 later:** upload the new files over the old ones in `/FDMS-v1.1/` and reload with Ctrl + Shift + R. When the sample data has a new version, each browser loads it by itself; otherwise use **Reset to the sample data**.

## The app on a phone

Open the app address in Chrome or Safari and log in with an app email and `Demo@123`. To get an icon, use **Add to Home Screen** in the browser menu. The round black button opens the presenter panel (other people, demo clock, reset), also from the icon. Each phone or computer keeps its own copy of the data. Only the demo page shows the panel and the phones working together.

## Sample data

In the panel, **Prototype tools** (top bar) can:
- reset to the sample data (Thu 03 Dec 2026, 10:30);
- change the demo date and time;
- save the data to a JSON file and load it in another browser.

> **Privacy:** the sample has the client's driver names and vehicle photos. Share the address with the client only.
