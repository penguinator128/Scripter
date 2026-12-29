# Connect Scripter to Google Drive

Google Drive is built in and tested, but it's hidden for now. Before the **Sign in with Google** button can appear, Google needs to know what Scripter is. You tell it once, and it gives you two IDs:

- one for the Mac and Windows app
- one for the website

Until then, everything else works as normal and nothing in Scripter mentions Google.

**It's free.** You don't need a bank card. If Google offers a free trial or asks about billing, skip it.

**If a button has a different name,** look for the closest match. Google moves things around now and then.

---

## Before you start

1. **Use a Google account of your own**, not one from a school or workplace
   - A school can block this, and anything made with its account belongs to it
2. **Turn on 2-Step Verification**, because Google won't let you make IDs without it
   - Go to [myaccount.google.com/security](https://myaccount.google.com/security) and choose **2-Step Verification**
3. **You can do the app now and the website later**
   - The website's ID needs its web address, so follow [WEBSITE-SETUP.md](WEBSITE-SETUP.md) before step 7
   - Use the same project for both, or the app and the website won't see the same films

---

## 1. Make a project

1. Open [console.cloud.google.com/projectcreate](https://console.cloud.google.com/projectcreate)
   - The first time, choose your country, tick the box for the terms, then click **Agree and continue**
2. In **Project name**, type `Scripter`
   - Leave everything else as it is
3. Click **Create**, and wait a moment
4. Choose the project
   - Click the project's name at the very top of the page, then choose **Scripter**

Everything from here on belongs to whichever project is named at the top of the page. If something ever looks empty, check that it still says **Scripter**.

## 2. Turn on Google Drive

1. Open [console.cloud.google.com/apis/library/drive.googleapis.com](https://console.cloud.google.com/apis/library/drive.googleapis.com)
2. Click **Enable**

## 3. Say what Scripter is

1. Open [console.cloud.google.com/auth/overview](https://console.cloud.google.com/auth/overview)
2. Click **Get started**
3. Fill in each part, and click **Next** after each one
   - **App name:** `Scripter`
   - **User support email:** choose yours
   - **Audience:** **External**
   - **Contact information:** your email address
4. Tick the box to agree to Google's policy, click **Continue**, then **Create**

There's no need to add a logo. If you do, Google has to check it first.

## 4. Ask for as little as possible

Scripter only ever asks for files it makes itself. It can't see anything else in your Google Drive.

1. Click **Data Access** on the left
2. Click **Add or remove scopes**
3. Scroll to **Manually add scopes** at the bottom, and paste this in:

   ```
   https://www.googleapis.com/auth/drive.file
   ```

4. Click **Add to table**, then **Update**
5. Click **Save**

It should be under **Your non-sensitive scopes**, and it should be the only one.

## 5. Stay signed in

1. Click **Audience** on the left
2. Under **Publishing status**, click **Publish app**, then **Confirm**

- This only means that people who have Scripter can use it with their **own** Google Drive. Nobody can see yours, and it doesn't put Scripter or your films online.
- If you leave it on **Testing**, Google signs you out every 7 days, and only lets in people you've listed
- If Google mentions verifying the app, you can leave that. It's for apps that ask for more than this one does.

---

## 6. The ID for the Mac and Windows app

**Make it**

1. Click **Clients** on the left, then **Create client**
2. **Application type:** choose **Desktop app**
3. **Name:** `Scripter for Mac and Windows`
4. Click **Create**
5. Leave the next box open. It shows a **Client ID** and a **Client secret**, and it might be the only time you see the secret.

**Give it to GitHub**

1. In a new tab, open [Scripter's secrets on GitHub](https://github.com/penguinator128/Scripter/settings/secrets/actions)
2. Click **New repository secret**
   - **Name:** `GOOGLE_DESKTOP_ID`
   - **Secret:** paste the Client ID
   - Click **Add secret**
3. Click **New repository secret** again
   - **Name:** `GOOGLE_DESKTOP_SECRET`
   - **Secret:** paste the Client secret
   - Click **Add secret**

**Then make a new version**

- The next version you publish has the button in it. The copies you've already got won't change.
- So if you're about to publish one, do this first

## 7. The ID for the website

You need the website's address for this, such as `https://scripter-example.vercel.app`.

**Make it**

1. Click **Clients** on the left, then **Create client**
2. **Application type:** choose **Web application**
3. **Name:** `Scripter website`
4. Under **Authorised JavaScript origins**, click **Add URI**
   - Paste the address, with **no** slash at the end
5. Under **Authorised redirect URIs**, click **Add URI**
   - Paste the address again, this time **with** a slash at the end
   - This one's for when a browser won't open Google's window, and for Scripter on an iPad's Home Screen
6. Click **Create**, and copy the **Client ID**
   - The website doesn't use the secret, so you can leave that where it is

**Give it to Vercel**

1. Open the Scripter project on [vercel.com](https://vercel.com), then **Settings → Environment Variables**
2. Add one:
   - **Key:** `GOOGLE_WEBSITE_ID`
   - **Value:** paste the Client ID
   - Click **Save**
3. Go to **Deployments**, click the **⋯** beside the newest one, then choose **Redeploy**

---

## 8. Try it

1. Open Scripter, and click **Sign in with Google** on the first screen
2. Choose your account, then click **Continue** or **Allow**
   - If there's a tick box about Google Drive, tick it
   - Google's page might show a web address or a project's name instead of "Scripter". That's because Google hasn't checked the name, and it's fine.
3. Go back to Scripter. The little cloud at the top should say **Synced**.
4. Do the same on your other computer or the website, with the same account. Your films should turn up there.

---

## Good to know

- **Where your films are:** in a folder called **Scripter** in your Google Drive, and always on your computer too
- **Adding a film yourself:** Scripter can't see files you drag into that folder. Open the film in Scripter instead, and it goes there by itself.
- **On the website,** Google asks you to sign in again each time you come back, or after about an hour. It's one click. That's how Google does it for websites that don't have a server, and it means nothing that could open your Google Drive is ever kept in the browser.
- **On a Mac,** you might be asked whether Scripter can use **Scripter Safe Storage**, usually after an update. That's where your sign-in is locked away, so choose **Always Allow**. If you'd rather not, Scripter still works, and you can sign in again later.
- **Signing out** never deletes a film. To stop Scripter using your Google account anywhere at all, remove it at [myaccount.google.com/connections](https://myaccount.google.com/connections).
- **Keep the secret out of the project's files.** This project is public. Google doesn't treat a desktop app's secret like a password, because everyone with the app has a copy, but GitHub's secrets page is still the right home for it.

## If something isn't right

- **There's no Sign in with Google button**
  - The app or website was made before the ID was added, so publish a new version, or redeploy the website
  - Check the names match exactly: `GOOGLE_DESKTOP_ID`, `GOOGLE_DESKTOP_SECRET` and `GOOGLE_WEBSITE_ID`
- **Google says `redirect_uri_mismatch` or `origin_mismatch`**
  - One of the addresses in step 7 is a little different from the website's real one. Check the `https://`, and the slash at the end.
  - Changes can take a few minutes, and sometimes a few hours
- **Google says access is blocked, or `access_denied`**
  - Step 5 isn't done yet, so the app is still on **Testing**
- **It says your school or work doesn't allow it**
  - Use an account of your own, or ask the IT team. It's their setting to change.
- **Scripter says Google Drive isn't switched on**
  - That's step 2. Check the project at the top of the page is **Scripter** before you click **Enable**.
- **You're signed out every week**
  - That's step 5 again

---

## Where these steps come from

They were put together from Google's own guides in December 2026. Nobody's clicked through every page with them yet, so a name here or there might be different.

- [Get started with the Google Auth Platform](https://support.google.com/cloud/answer/15544987?hl=en), [Manage OAuth Clients](https://support.google.com/cloud/answer/15549257?hl=en) and [Manage App Audience](https://support.google.com/cloud/answer/15549945?hl=en)
- [Create access credentials](https://developers.google.com/workspace/guides/create-credentials) and [Choose Google Drive API scopes](https://developers.google.com/workspace/drive/api/guides/api-specific-auth)
- [OAuth 2.0 for Desktop Apps](https://developers.google.com/identity/protocols/oauth2/native-app) and [Choose an authorization model](https://developers.google.com/identity/oauth2/web/guides/choose-authorization-model), for websites
- [2-Step Verification for Google Cloud](https://docs.cloud.google.com/docs/authentication/mfa-requirement) and [what the Google Drive API costs](https://developers.google.com/workspace/drive/api/guides/limits)

The sign-in itself was tested with a pretend Google, with Google's real sign-in script on the website, and never with a real account. Signing in from an iPad's Home Screen couldn't be tried on a real iPad.
