# My Ledger

A private income and expense ledger for one person, in Bangla and English. It is a static web app: the page is hosted on GitHub Pages, the data lives in your own Firebase project, and a small helper on your Mac copies every entry into Apple Numbers.

```
iPhone / iPad / Mac browser  ->  Firebase (Auth + Firestore)  ->  Mac helper  ->  iCloud Drive / Numbers / My Ledgers / 2027.numbers
```

## What it does

- Monthly view of money in, money out and what is left, by category or by date
- Your own categories, clients, monthly limits, loans and debts
- Dollar income with an exchange rate
- On iPhone, iPad and Android, entries made after the connection drops are kept and sent later. Opening the app needs a connection. On a computer, saving needs one too
- One Numbers file per year, kept up to date when entries are added, edited or deleted
- CSV export, full backup and restore

## Files

| File | Purpose |
|---|---|
| `index.html` | The whole app |
| `config.js` | Firebase web config for your project |
| `cloud.js` | Sign-in and storage, bundled with the Firebase SDK |
| `cloud.src.js` | Readable source of `cloud.js` |
| `icon-*.png` | Home Screen icon |
| `manifest.webmanifest` | No longer linked: Safari on macOS requested it in an endless loop |
| `sw.js` | Removes the service worker that earlier versions installed. Keep it |
| `firestore.rules` | Security rules to paste into the Firebase console |
| `mac-numbers/` | The helper that writes to Apple Numbers |

## Setup

### 1. Create the Firebase project

1. Open the [Firebase console](https://console.firebase.google.com) and create a project. Google Analytics is not needed. The free Spark plan is enough.
2. **Authentication > Sign-in method**: enable **Email/Password**. Leave **Email link** off.
3. **Authentication > Users > Add user**: enter your email and a strong password that you use nowhere else. Copy the **User UID** shown in the list.
4. **Authentication > Settings > User actions**: turn off **Enable create (sign-up)**, so nobody else can register.
5. **Firestore**: create a database in **production mode** and pick the location nearest to you. The location can't be changed later.

### 2. Publish the security rules

This step is what keeps your data private. Don't skip it.

1. Open **Firestore > Rules** and replace everything there with the contents of `firestore.rules`.
2. Replace `YOUR_UID_HERE` with your User UID, keeping the quotes.
3. Press **Publish**.

Only your account can then read or write anything.

### 3. Add the web config

1. Go to **Project settings > General > Your apps** and press the web icon (`</>`). Register an app. Leave Firebase Hosting unticked.
2. Copy `apiKey`, `authDomain`, `projectId` and `appId` into `config.js`.

### 4. Host it

Commit the `my-ledger` folder to a repository served by GitHub Pages, then push:

```bash
git add my-ledger
git commit -m "Update my-ledger"
git push
```

The app opens at `https://<your-domain>/my-ledger/`. Sign in with the email and password from step 1.

### 5. Install it on iPhone or iPad

1. Open the address in Safari.
2. Tap **Share > Add to Home Screen**.
3. Open the app from its icon and sign in.

### 6. Turn on Apple Numbers (Mac)

You need a Mac with Numbers installed and iCloud Drive turned on. Open Numbers once first, then run this from the repository folder:

```bash
bash my-ledger/mac-numbers/install.sh
```

Enter the same email and password as in the app. The password is used once to sign in and is not stored. A sign-in token is kept in the macOS Keychain.

macOS then asks for permission. Choose **Allow** when `osascript` wants to control Numbers. `osascript` is part of macOS and runs the helper.

The files appear in **iCloud Drive > Numbers > My Ledgers**, one per year, such as `2026.numbers` and `2027.numbers`. Each has four sheets: Transactions, Summary, Debts and Budget.

- The helper checks for changes once a minute while the Mac is awake. Entries made while it is off are written later.
- Syncing goes one way, from the app to Numbers. Make changes in the app.
- Don't rename the column headings or remove the **ID** column. The helper uses them to find rows.

To stop it:

```bash
bash my-ledger/mac-numbers/install.sh uninstall
```

Your Numbers files stay as they are.

## First use

1. Open **Settings** and add your income and expense categories.
2. For freelance income, turn on **Client and dollars** in that category. Entries then ask for the client and the dollar amount.
3. Tap **+** to add an entry.

## Is it safe for this repository to be public?

Yes, provided the rules in step 2 are published.

- The values in `config.js` identify the Firebase project. They are not passwords, and every Firebase web app sends them to the browser.
- Access is decided by the Firestore rules and your password. Neither your password nor your entries are in this repository.
- GitHub may send an alert about a Google API key. For this web key, that is expected.

Never commit:

- `my-ledger-backup.json` or any CSV export, because they hold your real entries
- your password
- a Firebase **service account** key (a JSON file containing `private_key`), because it bypasses the rules

If you restrict the API key in Google Cloud, use **API restrictions** and allow Identity Toolkit API, Token Service API and Cloud Firestore API. Don't use website (referrer) restrictions: the Mac helper sends no website address, so it would stop working.

## Troubleshooting

| Problem | What to do |
|---|---|
| "Firebase details are missing from config.js" | Fill in `config.js` and push again |
| "Firestore rules refuse this account" | Check that the UID in the published rules matches your user, with no extra spaces |
| "The email or password is wrong" | Reset the password in **Authentication > Users** |
| An old version still shows | Close the app fully and open it again while online |
| Numbers shows "Waiting for your Mac" | Check that the Mac is awake and online, then wait two minutes |
| The helper can't control Numbers | **System Settings > Privacy & Security > Automation**: allow Numbers for `osascript` |
| The helper isn't running | Run `launchctl list \| grep my-ledger`. If nothing shows, run `install.sh` again |

Helper errors are written to `~/Library/Application Support/Amar Hisab/error.log`.

## Changing the code

`index.html` has no build step. Only `cloud.js` is built, from `cloud.src.js`:

```bash
npm install firebase esbuild
npx esbuild cloud.src.js --bundle --minify --format=esm --target=safari15 --outfile=cloud.js
```
