# Campus-server mode

Run Campusly on one computer inside the campus. Phones join the campus Wi-Fi and open Campusly in the browser.
**No internet is needed while people use it.**

```
 Phones  ──Wi-Fi──>  Router  ──>  Campus computer (Campusly + MongoDB)
```

## 1. What you need

* **One computer** with Windows 10 or 11 that stays on: any laptop or mini PC, 8 GB of memory is comfortable. Plug it in.
* **Wi-Fi that phones can join.** Use one of these:
  * **A Wi-Fi router (recommended).** A cheap home router is enough for a small school. It does not need internet. A bigger campus needs proper access points.
  * **The Windows hotspot.** Only good for a demo: it allows **8 phones**, and Windows may refuse to start it when the computer has no network connection at all.
* **Internet once, for installing.** After that it is not needed.

## 2. Install (once, with internet)

1. Install **Node.js 18 or newer** from https://nodejs.org
2. Install **MongoDB Community Server** from https://www.mongodb.com/try/download/community and keep "Install MongoDB as a Service" ticked.
3. Put the Campusly folder on the computer. `package.json` must be directly inside it, not in a second `campusly` folder.
4. Open that folder, click the address bar, type `cmd`, press Enter, and run:

   ```
   npm run install-all
   npm run build
   ```

5. Stop the computer from sleeping: **Settings > System > Power**, and set sleep to **Never** when plugged in.

## 3. Before real students use it

The first start fills an empty database with **demo accounts whose passwords are written in the README**. Before real use:

1. Copy `server\.env.example` to `server\.env` and set `DEMO_MODE=false`, so the sign-in page stops showing demo accounts.
2. Change the password of every demo account you keep, **including the Campusly owner and company staff**. Remove the rest.

Keep the computer in a locked room. Campusly uses plain `http` on the campus network, so protect the Wi-Fi with a strong **WPA2 or WPA3 password**. Never forward port 5000 to the internet.

## 4. Start MongoDB

MongoDB normally starts with Windows. To check:

1. Press **Windows + R**, type `services.msc`, press Enter.
2. Find **MongoDB Server (MongoDB)**. The status should be **Running**.
3. If it is not, right-click it and choose **Start**. Set **Startup type** to **Automatic**.

## 5. Start Campusly

Double-click **`start-campus-server.bat`** in the Campusly folder (or run `npm run campus`).

The window shows the address for phones, for example:

```
Phones on the same Wi-Fi open this address in their browser:

  http://192.168.0.12:5000   (Wi-Fi)
```

Keep this window open. Closing it stops Campusly. After updating Campusly, run `npm run build` once before starting.

## 6. Find the IP address yourself

1. Press **Windows + R**, type `cmd`, press Enter.
2. Type `ipconfig` and press Enter.
3. Look for **IPv4 Address** under your Wi-Fi or Ethernet adapter, for example `192.168.0.12`. Ignore addresses that start with `169.254`.

The address can change after a restart. To keep it the same, open your router's settings page and **reserve** the address for this computer (often called "DHCP reservation").

## 7. Open Windows Firewall for port 5000

Do this once. You need an administrator account.

1. Press **Start**, type **Windows Defender Firewall with Advanced Security**, and open it.
2. Click **Inbound Rules** on the left, then **New Rule...** on the right.
3. Choose **Port**, then **Next**.
4. Choose **TCP** and **Specific local ports**, type `5000`, then **Next**.
5. Choose **Allow the connection**, then **Next**.
6. Tick **Private**. Leave **Domain** and **Public** unticked. Then **Next**.
7. Name it `Campusly 5000` and click **Finish**.
8. Tell Windows that the campus Wi-Fi is private: **Settings > Network & internet > Wi-Fi > (your network) properties > Private network**.

If Windows asks "Allow Node.js to communicate on these networks?", tick **Private networks** only. If someone pressed **Cancel** there before, Inbound Rules may have a **blocking** rule for Node.js. Delete that rule, because it wins over the new one.

Using the Windows hotspot and phones still cannot connect? Windows may treat the hotspot as a public network. Edit the rule, open the **Advanced** tab and tick **Public** too. Untick it after the demo.

Do **not** open port 27017 (MongoDB). Only this computer needs it.

## 8. Make a Wi-Fi hotspot on Windows (for a demo)

1. Open **Settings > Network & internet > Mobile hotspot**.
2. Click **Properties > Edit** and set a name and a password.
3. Turn **Mobile hotspot** on. Turn off **Power saving**, or it stops when no phone is connected.
4. Start Campusly **after** the hotspot is on. The hotspot address is usually `http://192.168.137.1:5000`.

If Windows says it cannot set up the hotspot, the computer has no connection to share. Use a router instead.

## 9. How students open the app

1. Join the campus Wi-Fi. If the phone says "No internet connection", stay connected.
2. Open **Safari** (iPhone) or **Chrome** (Android).
3. Type the full address with `http://`, for example `http://192.168.0.12:5000`.
4. Sign in as usual.

If it does not open, try turning off mobile data and any VPN for a moment.

### Put it on the home screen

* **iPhone:** in Safari tap **Share**, then **Add to Home Screen**, then **Add**.
* **Android:** in Chrome tap the **three dots**, then **Add to Home screen**.

This adds a shortcut. Phones allow full offline apps only on secure `https` addresses, so in campus mode:

* The app opens only while the phone is on the campus Wi-Fi.
* If the Wi-Fi drops while Campusly is open, pages already opened stay readable. New messages and reports wait on the phone and are sent when the Wi-Fi returns. Do not sign out before that, because signing out deletes what is waiting.

## 10. Daily backup

`mongodump` is a separate download. Get **MongoDB Database Tools** from https://www.mongodb.com/try/download/database-tools (choose the MSI file). It installs into a folder like `C:\Program Files\MongoDB\Tools\100\bin`.

Every day, open **PowerShell** and run this. Change `D:\campusly-backup` to your USB drive or backup folder:

```powershell
& "C:\Program Files\MongoDB\Tools\100\bin\mongodump.exe" --uri="mongodb://127.0.0.1:27017/campusly" --out="D:\campusly-backup\$(Get-Date -Format yyyy-MM-dd)"
```

This only reads the database. It makes a new folder for each day. Also copy the report photos from the `server\uploads` folder.

The backup contains personal data, so keep it locked away. Restoring a backup can overwrite current data, so ask the Campusly team before you do it.

**Never run `npm run seed` or `npm run reset`. They delete everything.**

## 11. What works without internet

| Works | Does not work |
|---|---|
| Sign-in, appointments, reports, photos, messages, in-app notifications | Real SMS. The SMS log shows "Not sent, campus mode" |
| People, Excel import, class codes, offices, insights | Forgot-password links. The admin makes a new password in **People** |
| Opening Campusly on the campus Wi-Fi | Opening Campusly from home |
| | Web fonts. The phone's own font is used |

## 12. What happens when the internet comes back

* Nothing has to be done. Campusly keeps working in campus mode, and all data stays on the campus computer.
* Messages and reports waiting on phones are sent when the phone reaches **the campus computer** again. The internet makes no difference to them.
* **There is no automatic copy to an online Campusly.** The campus computer and an online Campusly are two separate systems. Choose one as the main system, so records do not split in two.
* SMS skipped in campus mode are **not** sent later. To use real SMS, stop Campusly and start it normally with `npm start`, with the SMS settings in `server\.env`.
* The plan end date is checked on the campus computer, so keep its clock correct. A renewal made on the campus computer must also be confirmed there by the Campusly team.

## 13. If something goes wrong

| Problem | Try this |
|---|---|
| "Could not connect to MongoDB" | Start MongoDB (step 4) |
| "EADDRINUSE" or port 5000 is busy | Campusly is probably already open in another window. If not, set `PORT=5055` in `server\.env`, and use 5055 in the firewall rule and in the address |
| Opens on the computer but not on phones | Check the firewall (step 7), and that the phone is on the same Wi-Fi |
| Still not on phones | Some Wi-Fi networks stop devices from seeing each other ("client isolation" or "guest network"). Turn that off in the router |
| The address stopped working | It may have changed. Look at the Campusly window again (step 6) |
