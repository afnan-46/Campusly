# UNTESTED: Nearby messages

**The Bluetooth code is written and connected, but it has never run on a real phone.** The logic was tested on a computer with pretend phones, and the app's code builds for iPhone and Android. No installable app was built yet, and no message was ever sent from phone to phone.

Nearby messages is an extra page in the app: **More > Nearby messages**. The rest of the app does not need it.

## 1. What is implemented

| Part | File | State |
|---|---|---|
| Message format and checks (max 1000 characters) | `src/nearby/message.js` | Done, tested on the computer |
| Server transport: messages through the Campusly server, also in campus-server mode | `src/nearby/ServerTransport.js` | Done, tested on the computer |
| Store-and-forward: saved on the phone, no duplicates, uploaded later | `src/nearby/NearbyService.js` | Done, tested on the computer |
| On/off switch, background runner, error boundary | `src/nearby/index.js` | Done. The switch appears only in an installed app, and it is off at first |
| Screens | `src/app/nearby/` | Done, tried in a desktop browser |
| Bluetooth sending and receiving | `src/nearby/BluetoothTransport.js` | **UNTESTED on phones.** Logic tested with two pretend phones |
| The door to the Bluetooth library | `src/nearby/bluetooth.js` | **UNTESTED on phones.** Loads the library only where its phone part exists, never in Expo Go |

A message looks like this: `{ id, from, fromName, text, createdAt, hops }`.

Every transport has the same functions: `start()`, `stop()`, `discover(onPeerFound, onPeerLost)`, `send(peerId, message)` and `onMessage(callback)`.

## 2. What is not implemented

* Passing a message on through a third phone. Each phone uploads only its own user's messages.
* Sending while the app is closed or in the background.
* Encryption, and a proof of who the sender is. See section 4.
* Wi-Fi Direct and Apple Multipeer.

**Library:** `munim-bluetooth` 0.11.1 with `react-native-nitro-modules`. A phone must both search and be found, and this library offers both on Android and iPhone. It is young, so its version is fixed. `react-native-ble-plx` says in its own README that it does not support phone-to-phone communication. `react-dom` is there only so that npm accepts the versions, and `expo-build-properties` lets the installed Android app use the `http://` address of a campus server.

**Permissions in `app.json`:** Bluetooth text for iPhone; scan, connect and advertise for Android. On Android 11 and older, the phone asks for location instead and location must be on. Campusly does not use the location.

## 3. Why it cannot run in Expo Go

Expo Go contains a fixed set of native modules. Phone-to-phone Bluetooth needs a native module that is not among them, so the app must be built with it inside (a "development build").

In Expo Go the app runs normally, and **More** shows "Nearby messages need a custom build". Messages on that page go through the Campusly server.

The "custom build" is the installed app from section 6.

## 4. Privacy

* Messages are shown only to a signed-in user, and only from people on the contact list the server gave for that user. That list holds only people of the same institution.
* A message has only the six fields above. Never put passwords or tokens in it.
* Waiting messages are deleted from the phone at sign-out. The app warns first.
* **Known limit:** a phone without internet cannot prove who sent a Bluetooth message. Someone could pretend to be a contact. Solve this before real use, for example with a key per institution from the server.
* The message text would not be end-to-end encrypted. Do not use it for private matters.

## 5. What works today

1. Start the server and the app, as in [README.md](README.md).
2. Open **More > Nearby messages** and choose a person.
3. Send a message. It goes through the server.
4. Without a connection, the message waits and is sent later. It is stored once.

Check the logic on the computer, in the `mobile` folder: `npm test`

## 6. Trying Bluetooth

You need **two real phones that both have the installed app**. Two Android phones are the easiest. A phone with Expo Go cannot take part. Emulators do not help.

### (a) Android, free

**In Expo's cloud (no Android Studio)**

This sends the app's code to Expo's servers. It needs a free Expo account. Free builds are limited and can wait in a queue, so start early.

In PowerShell, in the `mobile` folder:

1. `$env:EAS_NO_VCS="1"` (the project has no git repository)
2. `npx eas-cli@latest login`
3. `npx eas-cli@latest build --platform android --profile preview`
4. Answer **Yes** when it asks to create a project and an Android keystore. It writes a project id into `app.json`.
5. When it is ready, open the link on each Android phone and install the APK. Android may ask to allow installing from the browser.

The app then works without `npx expo start`. After changing the code, build again.

**On the Windows computer**

1. Install Android Studio and a JDK. Follow https://docs.expo.dev/workflow/android-studio-emulator/ for the versions.
2. On the phone, turn on **Developer options** and **USB debugging**, and connect the cable.
3. In the `mobile` folder: `npx expo run:android --device --variant release`
4. Repeat with the second phone.

This creates an `android` folder. It is generated, so do not share it.

### (b) iPhone

**With a Mac and Xcode**

1. Copy the `mobile` folder to the Mac without `node_modules`, and run `npm install`.
2. Connect the iPhone and turn on **Developer Mode** on it.
3. `npx expo run:ios --device --configuration Release`
4. Choose your Apple ID as the team in Xcode if it asks. A free Apple ID may be enough for your own phone, but the app then stops opening after some days and must be installed again.

**Without a Mac: EAS Build and a paid Apple Developer account**

1. `npx eas-cli@latest device:create`, then open the link on the iPhone to register it.
2. `npx eas-cli@latest build --platform ios --profile preview`
3. Install from the build link.

None of these build steps has been run for this project.

## 7. Test checklist for two real phones

Use two demo accounts that may message each other, for example the student `2023-1-60-145` and the teacher `mahfuz.rahman@ewubd.edu`. Call the phones A and B.

**Prepare**

- [ ] Both phones have the new build and are signed in.
- [ ] Both opened **Nearby messages** once while connected to the server.
- [ ] The Bluetooth switch is **off** at first.

**Permissions**

- [ ] Turning it on asks for Bluetooth with a clear reason.
- [ ] Choosing "Don't allow" shows a message, and the rest of the app works.
- [ ] Allowing it later in the phone's settings works.
- [ ] Bluetooth turned off in the phone's settings: a clear message, no crash.

**Send**

- [ ] Wi-Fi and mobile data off, Bluetooth on, both apps open: A and B see each other under "Near you".
- [ ] A message from A arrives on B once, and the other way round.
- [ ] A Bangla message, and one with 1000 characters, arrive complete.
- [ ] Walk away until B disappears. A new message waits, and goes when B is back.
- [ ] Note the distance at which it stops working.

**Store and forward**

- [ ] Close and reopen the app while a message waits. It is still there.
- [ ] Connect to the server again. The message is on the website once.

**Privacy**

- [ ] A phone with a user of another institution does not appear and receives nothing.
- [ ] After sign-out, the next user sees none of the old messages.

**Other**

- [ ] Android to Android, iPhone to iPhone, and Android to iPhone.
- [ ] Screen locked or app in the background: write down what happens. Expect it to stop.
- [ ] Battery use after 30 minutes.
- [ ] In Expo Go the app still runs and shows "Nearby messages need a custom build".
