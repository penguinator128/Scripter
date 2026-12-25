# Put Scripter's website online

The website is the same Scripter, in a browser on your computer, iPad or phone. It's built and tested, and this puts it online with [Vercel](https://vercel.com).

**It's free.** Vercel's **Hobby** plan is for personal projects that don't make money. You don't need a bank card. If Vercel offers **Pro** or a trial, skip it.

**Your scripts aren't part of it.** Vercel only hands out the app. Your films stay on your device, and in your own Google Drive if you sign in.

**If a button has a different name,** look for the closest match. Vercel moves things around now and then.

---

## Before you start

1. **Put Scripter 0.3 in `main`**, because that's what Vercel puts online
   - Open [Scripter on GitHub](https://github.com/penguinator128/Scripter). If `vercel.json` is in the list of files, it's there already.
   - If it isn't, open [this page](https://github.com/penguinator128/Scripter/compare/main...claude/youthful-pascal-e1td24), then click **Create pull request** twice, **Merge pull request** and **Confirm merge**
2. **Stay signed in to GitHub** in the same browser, with the account Scripter belongs to

---

## 1. Make a Vercel account

1. Open [vercel.com/signup](https://vercel.com/signup)
2. If it asks what you're making, choose **personal projects**. That's the Hobby plan.
3. Click **Continue with GitHub**, then **Authorize Vercel**
   - It might send a code to your email or phone, to check it's you

Already have an account? Sign in at [vercel.com/login](https://vercel.com/login) instead.

## 2. Connect Scripter

1. Open [vercel.com/new](https://vercel.com/new)
2. Look for **Import Git Repository**, and choose GitHub if it asks
   - The first time, click **Install**. A GitHub page opens and asks what Vercel can see.
   - Choose **Only select repositories**, pick **Scripter**, then click **Install**
3. Find **Scripter** in the list, and click **Import** beside it

## 3. Check the settings

Scripter brings its own settings, in `vercel.json`, so there's hardly anything to choose.

| Setting | What to do |
|---|---|
| **Team** | Your own name, with **Hobby** beside it |
| **Project Name** | Your web address starts with this. `scripter` is fine, or make up your own. |
| **Framework Preset** | Leave it, whatever it says. Scripter's own settings win. |
| **Root Directory** | Leave it as `./` |
| **Build and Output Settings** | Leave these alone too |
| **Environment Variables** | Leave this empty for now. It's for Google Drive, in step 6. |

Click **Deploy**, and wait until it says **Congratulations**.

## 4. Find your address

1. Click **Continue to Dashboard**
2. Look for the short address under **Domains**, such as `scripter-example.vercel.app`
   - You might see longer ones too, with random letters or a branch's name in them. They're single versions that ask you to sign in to Vercel, so leave those.
3. If you'd like a different one, change it **now**
   - Open **Settings → Domains**, click **Edit** beside it, and type a new name that ends in `.vercel.app`
   - Browsers keep films separately for each address, so changing it later would leave yours behind

## 5. Try it

1. Open your address, click **New Film**, and write something
2. Put it on your other devices
   - **iPad or iPhone:** open the address in Safari, tap **Share**, then **Add to Home Screen**
   - **Android:** open it in Chrome, tap **⋮**, then **Add to Home screen**
   - **Mac:** in Safari, choose **File → Add to Dock**. In Chrome or Edge, click the install button at the end of the address bar.
3. Turn off your Wi-Fi and open it again. It still works.
   - The first visit needs a moment to fetch everything. **Settings → About** says when it's ready.

Films stay on the device you make them on. To have the same ones everywhere, carry on to step 6.

## 6. Connect Google Drive, if you'd like to

You need your address from step 4.

1. Follow steps 1 to 5 of [GOOGLE-SETUP.md](GOOGLE-SETUP.md), if you haven't yet
2. Follow its **step 7** to make the website's ID. Google asks for your address twice:
   - **Authorised JavaScript origins:** `https://scripter-example.vercel.app`, with **no** slash at the end
   - **Authorised redirect URIs:** `https://scripter-example.vercel.app/`, **with** a slash at the end
3. Give the ID to Vercel
   - Open your project on [vercel.com](https://vercel.com), then **Settings → Environment Variables**
   - **Key:** `GOOGLE_WEBSITE_ID`
   - **Value:** paste the Client ID, then click **Save**
4. Make the website again, so it knows
   - Open **Deployments**, click the **⋯** beside the newest one, choose **Redeploy**, then **Redeploy** again
5. Open your website. If it says a newer version is ready, click **Update Now**. Then **Sign in with Google** is on the first screen.

---

## Good to know

- **It keeps itself up to date.** Whenever something new goes into `main`, Vercel makes the website again by itself. Scripter fetches it in the background. With a film open it asks before using it, so it never refreshes while you're writing.
- **If a new version has a problem,** go back to the one before
  - Open **Deployments**, click the **⋯** beside the previous one, then **Instant Rollback**
  - New versions then wait until you choose **Promote** on one
- **Every branch gets a private copy.** Only you can open those. They don't have your films or the Google button, so you can ignore them.
- **There's a limit, and it's a big one.** The free plan sends out 100 GB a month, and Scripter is about 5 MB, so that's thousands of visits. If it ever goes over, Vercel pauses the website instead of charging you.
- **If Scripter ever makes money,** the free plan isn't for that. You'd need Vercel's paid plan, or somewhere else to put it.
- **To take it down,** open **Settings → General** and choose **Delete Project** at the bottom. Download a copy of any film that's only on the website first.

## If something isn't right

- **Scripter isn't in the list in step 2**
  - Click **Adjust GitHub App Permissions**, pick **Scripter**, then click **Save**
- **It says Error**
  - Check that `vercel.json` is in `main`. That's the first thing in **Before you start**.
  - If it is, open **Deployments** and click the one with the error. Copy the last few lines of its **Build Logs** into a chat with Claude.
- **It's a list of files, or says 404**
  - 0.3 isn't in `main` yet. Once it is, Vercel tries again by itself.
- **It asks somebody to sign in to Vercel**
  - That's one of the longer addresses. Use the short one from step 4.
- **A film isn't there**
  - It's still in the browser you made it in. Choose **File → Download a Copy** there, then **File → Open** here, or connect Google Drive.
- **Google says `origin_mismatch` or `redirect_uri_mismatch`**
  - The end of [GOOGLE-SETUP.md](GOOGLE-SETUP.md) has that one
- **A school or workplace network won't open it**
  - Ask the IT team. It's their setting to change.

---

## Where these steps come from

They were put together from Vercel's own guides in December 2026. Nobody's clicked through every page with them yet, so a name here or there might be different.

- [The Hobby plan](https://vercel.com/docs/plans/hobby), [its limits](https://vercel.com/docs/limits) and [fair use](https://vercel.com/docs/limits/fair-use-guidelines)
- [Connecting GitHub](https://vercel.com/docs/git), and [a repository that isn't in the list](https://vercel.com/kb/guide/unable-to-find-github-repository)
- [Which branch goes online](https://vercel.com/kb/guide/can-i-use-a-non-default-branch-for-production), and [who can open the others](https://vercel.com/docs/deployment-protection)
- [Environment variables](https://vercel.com/docs/environment-variables/managing-environment-variables), [settings in `vercel.json`](https://vercel.com/docs/project-configuration/vercel-json) and [Instant Rollback](https://vercel.com/docs/deployments/promoting-a-deployment)

The website has been built with Vercel's own build tool, and tested in the engines inside Chrome and Safari. It hasn't been online yet, and it couldn't be tried on a real iPad or phone.
