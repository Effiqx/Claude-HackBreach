# HackCheck

Check whether your personal data has been leaked, in three steps:

1. **Check an email:** which known data breaches it appears in, what was exposed, and what to do next.
2. **Check a password:** whether it appears in leaked password lists. Only the first 5 characters of a SHA-1 hash leave the browser (k-anonymity), never the password.
3. **Check a website:** the site's known breaches, combined with the results of steps 1 and 2 into one verdict.

Scanning a different email in step 1 clears steps 2 and 3 so results never mix between people.

Data comes from the free [XposedOrNot](https://xposedornot.com) API and [Have I Been Pwned](https://haveibeenpwned.com)'s free breach catalogue and Pwned Passwords API. Nothing typed into the site is stored.

## How it's built

| Part | What it is |
| --- | --- |
| `src/` | The website: React + TypeScript, built with Vite |
| `dist/` | The built website, **committed on purpose** so the server needs no build step |
| `server.js` | A small Node server using only built-in modules: serves `dist/` and a backup email-check API at `POST /api/breach/check` |
| `app.cjs` | Startup file for cPanel, which loads `server.js` |
| `shared/` | Breach-summary code used by both the website and the server |

The browser asks the breach databases directly. The server is only used as a backup, and to double-check any "no breaches found" result with a second lookup. It logs counts only, never email addresses, and limits each visitor to 30 checks a minute.

Requires Node.js 18.17 or later. There are **no packages to install on the server**.

## Put it on your domain with cPanel

### 1. Get the code onto the server

**Option A: cPanel Git Version Control** (easiest for updates)

1. In cPanel, open **Git Version Control** and click **Create**.
2. Turn on **Clone a Repository**.
3. Clone URL: `https://github.com/Effiqx/Claude-HackBreach.git`
4. Repository Path: `hackcheck` (cPanel puts it in your home folder, outside `public_html`).
5. Click **Create**.

This works as-is if the GitHub repository is public. If it's private, cPanel needs an SSH key added to GitHub as a deploy key first, or use option B.

**Option B: upload a ZIP**

1. On GitHub, open the repository, tap **Code**, then **Download ZIP**.
2. In cPanel **File Manager**, go to your home folder (not `public_html`), create a folder called `hackcheck`, upload the ZIP into it and **Extract** it.
3. Make sure `app.cjs`, `server.js` and the `dist` folder sit directly inside `hackcheck` (move them up a level if the ZIP made an extra folder).

### 2. Create the Node.js app

1. In cPanel, open **Setup Node.js App** and click **Create Application**.
2. Fill in:
   - **Node.js version:** the newest offered (20 or 22 is ideal; at least 18).
   - **Application mode:** Production.
   - **Application root:** `hackcheck`
   - **Application URL:** your domain (leave the path after it empty).
   - **Application startup file:** `app.cjs`
3. Click **Create**. You don't need **Run NPM Install**.
4. Visit your domain. You should see HackCheck.

### 3. Turn on HTTPS

In cPanel, open **SSL/TLS Status** and run **AutoSSL** for your domain if it doesn't already have a certificate. Step 2 (password check) needs HTTPS to work in browsers.

### Updating later

After new code is pushed to GitHub:

- **Option A:** cPanel **Git Version Control** → **Manage** → **Pull or Deploy** → **Update from Remote**.
- **Option B:** upload the new ZIP and extract it over the old files.

Then in **Setup Node.js App**, click **Restart** on the app.

## Working on the code

```bash
npm install        # tools for building the website
npm start          # run the server on http://localhost:3000
npm run dev        # in a second terminal: live-reloading website at http://localhost:5173
npm run build      # rebuild dist/ — commit the result
npm run typecheck
```

## Limits

- Different breach databases know about different breaches, so counts can differ from other sites.
- Leaked password lists don't record which site a password came from, so step 3 shows the risk if the password was used on that site; it can't prove where it leaked.
- Website lookups use each site's main address (for example `canva.com`).
