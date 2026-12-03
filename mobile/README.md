# Campusly mobile app

A phone app for **students, teachers and office staff**. It uses the same server and the same accounts as the Campusly website. Admins and the Campusly team use the website.

It runs in the free **Expo Go** app. You need no Mac and no Apple Developer account.

Made with **Expo SDK 58**.

## 1. What you need

* The Windows computer with the Campusly server and MongoDB
* Node.js 22.13 or newer. Check with `node -v`
* An iPhone with iOS 16.4 or newer
* The iPhone and the computer on the **same Wi-Fi**

## 2. Install Expo Go on the iPhone

1. Open the **App Store** and search for **Expo Go**.
2. Install it and open it once.
3. Check that it supports **SDK 58**. Expo Go opens only one SDK version. If it says the project needs another version, see step 9.

If the App Store in your country does not show Expo Go, the country of your Apple ID decides this.

4. Make a free account at https://expo.dev/signup and sign in to it in Expo Go. This account only opens the app. It is not a Campusly account.

## 3. Install the app's packages (once)

Open a terminal in the `mobile` folder:

```
cd F:\Project_Campusly\campusly\mobile
npm install
```

It may say "moderate severity vulnerabilities". **Do not run `npm audit fix`.** It can install versions that do not match Expo.

To add a package later, use `npx expo install <name>`, so the version matches the SDK.

## 4. Start the Campusly server

In **another** terminal, in the main `campusly` folder, start the server as usual (`npm run dev`, or `npm run campus` for campus mode). Keep it running.

## 5. Find your computer's IP address

1. Press **Windows + R**, type `cmd`, press Enter.
2. Type `ipconfig` and press Enter.
3. Look for **IPv4 Address** under your **Wi-Fi** adapter, for example `192.168.0.12`.

The address for the app is then `http://192.168.0.12:5000`.

**Test it first:** open `http://192.168.0.12:5000/api/health` in **Safari on the iPhone**. You should see `{"ok":true,...}`. If not, go to step 8.

Do not use `localhost` on the iPhone. There it means the iPhone itself.

## 6. Start the app

In the `mobile` folder, sign in once with the **same Expo account** as in Expo Go:

```
npx expo login
```

The password stays invisible while you type. Without this step Expo may say "You need to be signed in to Expo Go and Expo CLI".

Then start:

```
npx expo start
```

A QR code appears in the terminal.

1. Open the iPhone **Camera** and point it at the QR code.
2. Tap **Open in Expo Go**.
3. When the iPhone asks to find devices on your **local network**, tap **Allow**.
4. The first start takes a minute.

There are **two different addresses**:

| What | Example | Where |
|---|---|---|
| The QR code of `npx expo start` | `exp://192.168.0.12:8081` | iPhone Camera. It opens the app |
| The Campusly server | `http://192.168.0.12:5000` | The app's first screen, "Connect" |

Scanning the Expo QR code on the "Connect" screen gives "This QR code is not a Campusly address".

## 7. Connect and sign in

1. Type the server address, or tap **Scan QR code**.
   * To make that QR code, open `http://192.168.0.12:5000` in **Microsoft Edge** on the computer, right-click the page and choose **Create QR code for this page**. The page opens there only after `npm run build`, or you can type the address instead.
2. Tap **Connect**. The app checks `/api/health`.
3. Sign in with your email or student ID, for example the demo student `2023-1-60-145` / `student123`.

You can change the address later in **More > Server address**. You then sign in again.

## 8. The iPhone cannot reach the server

Try these in order:

1. **Same Wi-Fi?** Turn off mobile data and any VPN on the iPhone for a moment.
2. **Local network allowed?** iPhone **Settings > Apps > Expo Go > Local Network** must be on (older iOS: **Settings > Expo Go**).
3. **Windows Firewall.** It may block port 5000 (server) and port 8081 (Expo):
   1. Press **Start**, open **Windows Defender Firewall with Advanced Security**.
   2. **Inbound Rules > New Rule... > Port > TCP**, and type `5000, 8081`.
   3. Choose **Allow the connection**, tick **Private** only, and name it `Campusly`.
   4. In **Inbound Rules**, look for a rule that **blocks** Node.js. Delete it, because it wins over the new rule.
   5. **Settings > Network & internet > Wi-Fi > (your network) properties**: choose **Private network**.
4. **Guest or university Wi-Fi** often stops devices from seeing each other. Use a hotspot instead:
   * **iPhone hotspot:** iPhone **Settings > Personal Hotspot > Allow Others to Join**. Connect the computer to it. Run `ipconfig` again, because the address is new (often `172.20.10.x`).
   * **Windows hotspot:** **Settings > Network & internet > Mobile hotspot**. Connect the iPhone to it. The address is usually `http://192.168.137.1:5000`. Windows may treat it as a public network, so also tick **Public** in the rule during the test.
5. **The address changed.** It can change after a restart. Run `ipconfig` again.
6. **Only the Expo part fails** (the app itself does not open): try `npx expo start --tunnel`. It needs internet, may ask to install a package, and sends the app's code through an outside service. The tunnel does **not** carry the Campusly server, so the steps above still matter.

## 9. Expo Go wants another SDK version

Expo Go on the App Store moves to a newer SDK a few times a year. Then this project must be upgraded too. Follow https://docs.expo.dev/workflow/upgrading-expo-sdk-walkthrough/ and make a copy of the folder first.

## 10. What the app does

| Tab | Student | Teacher | Office staff |
|---|---|---|---|
| Home | Two actions, two recent items | Same | Same |
| Appointments | See, book, cancel | Accept, decline, record the outcome | Not shown |
| Reports | New report with photo, tracking | Same | The office's queue, change the status |
| Messages | Yes | Yes | Yes |
| More | Notifications, account, change password, server address, light or dark, sign out | Same | Same |

The Messages tab is hidden if the server has no messages.

**More > Nearby messages** is **UNTESTED** with Bluetooth, which needs an installed app. In Expo Go it shows "Nearby messages need a custom build", and messages there go through the server. See [NEARBY.md](NEARBY.md).

**Only on the website:** admin tools, changing office hours, moving a report to another office, insights, joining with a class code and forgotten passwords.

**Offline**

* Pages opened before stay readable. A small "Offline" line is shown.
* New reports and messages wait on the phone. They are sent when the server can be reached and the app is **open**.
* A report written offline is sent **without its photo**, like on the website.
* Bookings cannot be made offline.
* Signing out deletes what is waiting. The app warns you first.

## 11. Where to change things

| File | What |
|---|---|
| `src/config.js` | API address and limits. Put your address in `DEFAULT_SERVER` to skip typing it |
| `src/strings.js` | Every word the person reads |
| `src/theme.js` | Colours, the same as the website |
| `src/app/` | The screens. The file name is the page address |
| `src/lib/api.js` | Requests, saved pages, waiting items |

## 12. Checks

```
npx expo-doctor
npx expo export --platform ios
npm test
npm run check-api
```

`npm test` checks the logic of Nearby messages. The last one needs the running server. It signs in as the demo student and only reads. For another address: `npm run check-api -- http://192.168.0.12:5000`. The export makes a `dist` folder, which you can ignore.

## 13. What was tested and what was not

**On a real iPhone, only this was tried:** the app opens in Expo Go, the QR scanner opens the camera and reads a code, and it connects to the server over Wi-Fi. All other checks ran on a Windows computer on 3 December 2026.

Passed:

* `npx expo-doctor`: 20 of 20 checks.
* `npx expo export --platform ios`: finished with no errors. This shows that the code builds, not that it works on a phone.
* `npm run check-api`: signed in as the demo student and read appointments, reports and everything else the app reads.
* The same screens in a **desktop browser** at phone size, with a real server and a temporary database: 27 of 27 checks. They covered connecting, sign-in, booking, accepting and declining, reports and tracking, messages, staff status changes, the admin notice, the forced password change, a paused institution, offline reading, offline sending without duplicates, changing the address, the Nearby messages page, light and dark, and signing out. For this, the Keychain and the pop-up questions were replaced with browser versions.
* `npm test`: 15 of 15 checks of the Nearby messages and Bluetooth logic, with a pretend server and pretend phones.
* Photo upload: a JPG sent with Expo's own upload code was accepted by the server and came back unchanged. This ran on the computer, not on a phone.

**Not tested. Please try these on the iPhone:**

1. Sign in, and switch light and dark (on the sign-in page and in **More**).
2. The camera: take a report photo, and choose a photo from the library. The photo should appear in the report.
3. Staying signed in after closing Expo Go (Keychain).
4. Airplane mode: write a report and a message, then turn Wi-Fi on again.
5. The keyboard does not cover the text box in Messages and in the report form.
6. The notch and the bottom bar, light and dark mode, and large text.
7. The pop-up questions for cancelling an appointment and signing out.
8. VoiceOver.

Built but not tried, not even in the browser: cancelling an appointment, sending a course booking, "Mark completed" and "No-show", reopening a report, staff "Send message only", saving SMS settings, and "Change password" in More.

Not tested at all: Bluetooth on a phone, Android, iPad, choosing between two institutions, a server without messages, and an installed app outside Expo Go.
