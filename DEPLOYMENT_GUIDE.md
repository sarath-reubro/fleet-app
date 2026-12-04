# FDMS Admin Panel Prototype — Deployment & Execution Guide

## 1. Running Locally

Extract `FDMS_Prototype_Final_Admin_and_App.zip` to any folder and serve it using any static HTTP server (recommended):

### Python
```bash
cd FDMS_Admin_Panel_Prototype_Final
python3 -m http.server 8080
```
Open `http://localhost:8080` in Chrome, Edge, Firefox, or Safari.

### VS Code Live Server
1. Open the `FDMS_Admin_Panel_Prototype_Final` folder in VS Code.
2. Right-click `index.html` and choose **Open with Live Server**.

---

## 2. Deploying Online (Static Hosting)

Because the prototype uses relative paths (`./assets/...`, `./services/...`) and hash-based routing (`#/dashboard`, `#/trip-sheets`, etc.), it works on **any** static host—including subdirectories—without server rewrite rules.

### Option A: Netlify (Drag & Drop or CLI)
1. Go to [app.netlify.com](https://app.netlify.com) and log in.
2. Drag and drop the `FDMS_Admin_Panel_Prototype_Final` folder onto the **Sites** dropzone (or run `netlify deploy --prod --dir=FDMS_Admin_Panel_Prototype_Final`).
3. Share the generated `https://<site-name>.netlify.app` URL.

### Option B: GitHub Pages
1. Push the contents of `FDMS_Admin_Panel_Prototype_Final` to a GitHub repository (e.g., `main` branch root or `/docs` folder).
2. Open **Settings → Pages**, choose **Deploy from a branch**, select the branch/folder, and save.
3. Share the resulting `https://<username>.github.io/<repo>/` URL.

### Option C: Vercel
1. Run `vercel --prod` inside `FDMS_Admin_Panel_Prototype_Final` (or import the repository on vercel.com with Framework Preset: **Other**).
2. Share the generated HTTPS URL.

### Option D: Existing Company Web Server (Apache / Nginx / IIS)
1. Upload the `FDMS_Admin_Panel_Prototype_Final` folder via SFTP/SSH to your web root (e.g., `/var/www/html/fdms-prototype/`).
2. Access `https://your-company-domain.com/fdms-prototype/`. No PHP or MySQL setup is needed.

---

## Open the app on a phone

1. Extract `FDMS_Prototype_Final_Admin_and_App.zip` and upload the entire `FDMS_Admin_Panel_Prototype_Final` folder to a static host. In Netlify, you can drag the folder to the site drop area. The app and admin load the same services, assets and seed from that folder.
2. Open `https://<site>/app/` on the phone and log in with a sample app user's email and `Demo@123`. To add it to the home screen, use **Share → Add to Home Screen** in Safari or the corresponding menu action in Chrome.
3. Open `https://<site>/app/demo.html` on the presenter laptop for the admin and two synced sample phones. Data changes sync within that browser and origin. Each separate phone or laptop starts with its own copy.

## 3. Updating the Prototype

- Edit page logic in `pages/<module>/*.js` or services in `services/*.js`.
- To update the initial sample dataset, edit the JSON files in `data/` and regenerate `data/seed-data.js` (or update `data/seed-data.js` directly).
- Re-upload or redeploy the folder. Visitors with existing LocalStorage state can click **Prototype Tools → Reset Demo Data** to load updated seed data.

---

## 4. Resetting, Exporting, and Importing Demo Data

1. Sign in with `admin@fdms-demo.example` / `Demo@123`.
2. Click **Prototype Tools** in the top bar (or footer).
3. **Reset to the sample data:** restores the client's sample operation (3 Dec 2026).
4. **Export Demo Data as JSON:** Downloads a complete JSON snapshot of your current test data.
5. **Import Demo Data from JSON:** Loads a previously exported JSON snapshot into another browser or device (validates required collections before saving).
6. **Demo date and time:** defaults to Thu 03 Dec 2026, 10:30, so every status and alert matches the demo script. Change it or use the computer's clock in Prototype tools.


> **Privacy:** the sample data uses the client's driver names and staff first names. Before hosting it on a public address (Netlify, GitHub Pages), share the link only with the client, or ask the client first.
