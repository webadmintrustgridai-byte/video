# Run and develop Gatewatch on this computer

Gatewatch is a Progressive Web App (PWA): one web app that can also be installed on a phone or computer.

Run `npm install` once first. If `.env` has the Google Sheet address, both commands below use that real sheet.

| Command       | Use it for                                           | Address               |
| ------------- | ---------------------------------------------------- | --------------------- |
| `npm run dev` | Changing the code. The page updates as you save.     | Shown in the terminal |
| `npm run app` | Trying the finished app: installing it, offline use. | http://localhost:3000 |
| `npm test`    | Checking nothing is broken.                          |                       |

Installing and offline use are switched off in `npm run dev`, so saved files never hide your changes.
After changing code, stop `npm run app` with Ctrl+C and run it again.

## The separate apps

Each folder is an app of its own with its own link. All of them use the same database and the same staff sign-in.

| Folder                                  | App                                          | Who opens it                                    |
| --------------------------------------- | -------------------------------------------- | ----------------------------------------------- |
| (this folder)                           | Command Center, on a computer                | Security team                                   |
| `mobile-app`                            | Command Center, on a phone                   | Guards                                          |
| `visitor-web-app`, `visitor-mobile-app` | Visitor registration and pass                | Visitors, no sign-in                            |
| `integration-app`                       | Setup, Integration and the Control Room (TV) | Administrators, and staff who watch the cameras |

To run one, for example: `cd integration-app`, then `npm run dev`.

## Install it

- **Computer (Chrome or Edge):** open http://localhost:3000, then **System & Tools → Install app**.
- **Android phone, by USB:** turn on USB debugging on the phone and connect it. On the computer open
  `chrome://inspect/#devices`, choose **Port forwarding**, add port `3000` to `localhost:3000`, and
  enable it. Then open http://localhost:3000 in Chrome on the phone.
- **iPhone:** it needs an https address, so use the online version: **Share → Add to Home Screen**.

Opening the computer's network address (such as http://192.168.1.5:3000) on a phone shows the app,
but phones block the camera, installing and offline use on addresses without https.

## Without internet

The screens open and records in this browser stay available. Vehicle records waiting for Google
Sheets are sent when the internet returns. New visitors and locations cannot be saved to Google
Sheets while offline. Live cameras need a connection. Camera video, visitor records and Google
Sheets answers are never put in the offline copy of the app.

## The mobile app

The guards' phone app is separate, in the [`mobile-app`](../mobile-app) folder, with its own Vercel project. It has five
screens: Home, Visitors, Capture, Vehicles and Alerts. It uses the shared parts in `src`, so a fix there reaches both apps.

| Command (inside `mobile-app`)      | Address               |
| ---------------------------------- | --------------------- |
| `npm run dev`                      | http://localhost:8097 |
| `npm run build`, `npm run preview` | http://localhost:8098 |

There are four apps, each with its own folder and Vercel project:

| App            | Folder               | For                                   |
| -------------- | -------------------- | ------------------------------------- |
| Admin web      | the main folder      | Staff, with the Admin login           |
| Admin mobile   | `mobile-app`         | Guards and staff on a phone           |
| Visitor web    | `visitor-web-app`    | Visitors, contractors and employees   |
| Visitor mobile | `visitor-mobile-app` | The same on a phone. Can be installed |

The customer app was removed on 28 December 2026. What is done and what is not: [ENTERPRISE_STATUS.md](./ENTERPRISE_STATUS.md).

When the mobile Vercel project is connected to GitHub, set its **Root Directory** to `mobile-app` and leave
**Include files outside the root directory** on.

For sign-in on both links, set `VITE_APPS_SCRIPT_URL` to the web app address in each Vercel project and deploy again.
