# Cafe crew board: setup guide

A small website your team installs on their phones like an app. It is free to run.
Staff sign in with one team password. You sign in with a separate supervisor password.

You need: a Google account (for Firebase) and a GitHub account. Allow about 30 minutes.

---

## Step 1. Create the database (Firebase)

1. Go to https://console.firebase.google.com and click **Create a project**. Name it anything (for example `mycafe-board`). You can turn Google Analytics off.
2. In the left menu open **Build > Firestore Database** and click **Create database**.
   - Location: choose **asia-southeast1 (Singapore)**, which is closest to Malaysia.
   - Start in **production mode**.
3. Open the **Rules** tab, delete what is there, and paste in everything from `firestore.rules` in this folder.
   - Before you paste, change the two emails near the top if you want different ones. They must match step 2 and `firebase-config.js`.
   - Click **Publish**.

## Step 2. Create the two logins

1. Open **Build > Authentication** and click **Get started**.
2. Under **Sign-in method**, turn on **Email/Password** and save.
3. Open the **Users** tab and click **Add user** twice:
   - Email `staff@mycafe.app` with the **team password** your staff will use.
   - Email `supervisor@mycafe.app` with a **different password** only you and your supervisor know.
   - The emails do not need to be real. Use long passwords (at least 8 characters).
4. Open **Settings > User actions** and turn **off** "Enable create (sign-up)". This stops strangers from making their own accounts.

## Step 3. Get your Firebase settings

1. Click the gear icon next to Project Overview, then **Project settings**.
2. Scroll to **Your apps**, click the web icon `</>`, give it a name, and click **Register app**.
3. You will see a block of code with `apiKey`, `authDomain`, `projectId` and `appId`. Copy those four values.

## Step 4. Paste the settings in

Open `firebase-config.js` and replace the four `PASTE_...` values with yours. If you used different emails in step 2, change `staffEmail` and `supervisorEmail` too.

These values are not secret. The rules from step 1 are what keep your data private.

## Step 5. Put the site online (GitHub Pages)

1. On https://github.com click **New repository**. Name it, for example, `cafe-board`. Make it **Public**.
2. Click **uploading an existing file** and drag in everything from this folder (including the `icons` folder). Click **Commit changes**.
3. Open **Settings > Pages**. Under **Branch**, choose `main` and `/ (root)`, then **Save**.
4. Wait a minute or two. Your site address will be `https://YOUR-USERNAME.github.io/cafe-board/`.

If sign-in fails with an "unauthorized domain" error, go to Firebase **Authentication > Settings > Authorized domains** and add `YOUR-USERNAME.github.io`.

## Step 6. First use

1. Open your site address and sign in as the supervisor (tick "I am the supervisor").
2. On the My tasks tab, press **Add starter tasks for all roles**. Then edit them in the **Supervisor** tab to match your cafe.
3. Send staff the link and the team password.

### Put it on the home screen
- **Android (Chrome):** tap **Install** on the sign-in page, or the browser menu > Add to Home screen.
- **iPhone (Safari):** tap Share, then **Add to Home Screen**.

---

## Good to know

- **Staff:** can tick tasks and add or edit bookings. They cannot change the task list.
- **Supervisor:** sees what each role has not finished, for today and the last 6 days, and can add or remove daily tasks.
- Everyone enters their name when they first sign in. It shows next to ticks and bookings.
- To change the team password: Firebase **Authentication > Users**, click the three dots next to the staff user, then **Reset password**.
- Free limits (Firebase Spark plan) are far above what one cafe uses.
- Old ticks and bookings are kept. The supervisor can clear anything older than 30 days from the Supervisor tab.
