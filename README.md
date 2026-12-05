# Habit Garden

Plant a habit, punch its calendar, and grow one of 160 surprise pixel plants.

## Privacy
- Everyone signs in with a username and password.
- The garden is encrypted on the device (AES-256-GCM, key stretched from the password with PBKDF2, 600,000 rounds) before it is saved anywhere.
- The Google Sheet holds only scrambled text, a hashed account ID and a sign-in check. It holds no habit names, dates or passwords.
- **There is no password reset.** A forgotten password means that garden cannot be opened again, by anyone.
- A short or common password can be guessed by someone who has a copy of the sheet. Use a long one.
- "Stay signed in" keeps the unlocking key on that device. Leave it off on shared devices.
- If you use a Google Calendar reminder link, the habit name is sent to Google Calendar, outside this encryption.

## Friends (optional, not encrypted)
- A garden stays private until its owner chooses **Friends > Open my gate** and picks a garden name.
- Other logged-in gardeners can then see that name, the shapes and growth of the plants, and the signs. Never habit names, calendars or login names.
- This shared part is **not** encrypted. It sits in the sheet's `Gates` and `Signs` tabs, where the sheet's owner can read it.
- Visitors get one sign per garden. The garden's owner can pull any sign out, or block its writer. Closing the gate removes your garden and its signs.

## 1. Set up the Google Sheet
1. Open your Google Sheet (or make a new one).
2. Extensions > Apps Script. Replace what is there with `Code.gs`.
3. Change `INVITE_CODE` to your own long phrase and save. Do this only inside Apps Script, never on GitHub.
4. Deploy > New deployment > type: Web app. Execute as: **Me**. Who has access: **Anyone**. Approve the permissions Google asks for.
5. Copy the web app link (it ends in `/exec`).

## 2. Connect the app
Open `config.js` and paste the link between the quotes:

    window.HABIT_GARDEN_SYNC = 'https://script.google.com/macros/s/XXXX/exec';

Left empty, each garden stays encrypted on its own device and does not sync.

## 3. Put it online with GitHub Pages
1. Upload `index.html`, `config.js`, `.nojekyll`, `README.md` and `Code.gs` to a public repository.
2. In the repository: Settings > Pages > Build and deployment > Deploy from a branch > `main` / `(root)` > Save.
3. After a minute or two the app is at `https://YOUR-USERNAME.github.io/REPOSITORY-NAME/`.

## Accounts
Choose **Create account** in the app and enter the invite code. After that, log in with the same username and password on any device. Each account gets its own row in the sheet's `Accounts` tab. Do not edit that tab by hand.

If you change `Code.gs` later, use Deploy > Manage deployments > edit > New version.

"Anyone" means anyone with the link can reach the script. The invite code controls who can create accounts, and a password is needed to read or change one. Anyone who can edit the sheet can still delete rows, so keep sheet access to yourself.
