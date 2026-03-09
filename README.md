# 🏀 James Harden Fan Page
**Live scores · Prediction leaderboard · Stat card generator · Push notifications**

---

## 🚀 Deploy to Vercel in 5 Minutes

### Step 1 — Install Vercel CLI
```bash
npm install -g vercel
```

### Step 2 — Upload to GitHub
1. Go to https://github.com/new and create a new repo (e.g. `harden-fanpage`)
2. In this folder, run:
```bash
git init
git add .
git commit -m "initial commit"
git remote add origin https://github.com/YOURUSERNAME/harden-fanpage.git
git push -u origin main
```

### Step 3 — Deploy on Vercel
1. Go to https://vercel.com → **Add New Project**
2. Import your GitHub repo
3. Click **Deploy** (no build settings needed)

### Step 4 — Add Vercel KV (Free Database)
1. In your Vercel dashboard → **Storage** tab
2. Click **Create Database** → choose **KV**
3. Name it `harden-predictions` → click **Create**
4. Click **Connect to Project** → select your deployed project
5. Vercel automatically adds the env vars — done!

### Step 5 — Set Admin Key (for scoring predictions after games)
1. In Vercel dashboard → **Settings** → **Environment Variables**
2. Add: `ADMIN_KEY` = any secret password you choose (e.g. `beard2026`)
3. Redeploy for it to take effect

---

## ⚡ Automatic Cron Job via GitHub Actions (Free)

Vercel Hobby plan doesn't support cron jobs — so we use **GitHub Actions** instead. It's free, more reliable, and gives you full logs.

The workflow file is already included at `.github/workflows/cron-score.yml`. It runs every 15 minutes automatically once you add two secrets to your GitHub repo.

**Setup (2 minutes):**

1. Go to your GitHub repo → **Settings** → **Secrets and variables** → **Actions**
2. Click **New repository secret** and add these two:

| Secret name | Value |
|---|---|
| `CRON_SECRET` | Any long random string — generate one at https://generate-secret.vercel.app/32 |
| `VERCEL_URL` | Your live Vercel URL, e.g. `https://harden-fanpage.vercel.app` |

3. That's it — push your code and the cron starts running automatically.

**To trigger it manually** (useful for testing):
- Go to GitHub repo → **Actions** tab → **Auto-Score Harden Predictions** → **Run workflow**

**To view logs:**
- GitHub → Actions tab → click any workflow run → click the `score` job

After each Cavs game ends the cron will:
1. Detect the game is finished via ESPN
2. Pull Harden's exact PTS / AST / REB from the box score
3. Score every prediction in the leaderboard
4. Update the last game result banner on your page automatically



```bash
curl -X POST https://YOUR-SITE.vercel.app/api/score \
  -H "Content-Type: application/json" \
  -H "x-admin-key: YOUR_ADMIN_KEY" \
  -d '{
    "gameId": "PHI-Mar9",
    "actualPts": 24,
    "actualAst": 9,
    "actualReb": 5,
    "actualResult": "W"
  }'
```

The `gameId` must match the format used on the frontend (opponent + date, e.g. `PHI-Mar9`).

---

## 📁 Project Structure

```
harden-fanpage/
├── public/
│   └── index.html        ← Main fan page (all frontend)
├── api/
│   ├── leaderboard.js    ← GET/POST predictions (Vercel KV)
│   └── score.js          ← Score predictions after games (admin)
├── package.json
├── vercel.json           ← Routing config
└── .env.example          ← Env variable template
```

---

## 🔔 Push Notifications
Browser push notifications work automatically once deployed — no extra setup.
Users click "Notify Me" and get an alert 1 hour before every Cavs game.

---

## 🃏 Stat Card Generator
After each game:
1. Go to the **Stat Card** section on your page
2. Enter Harden's actual stats
3. Hit Generate → Download the PNG
4. Post it on TikTok & X with your page link 🔥

---

## 💰 Affiliate Links (Optional)
Add these to the page to earn commission:
- **Tickets**: StubHub affiliate → https://www.stubhub.com/affiliates
- **Shoes**: Amazon Associates → https://affiliate-program.amazon.com
  - Search "New Balance 1006 Harden" for his current shoe

---

## 🔧 Local Development
```bash
npm install
vercel dev
```
Visit http://localhost:3000

> **Note**: For local KV, create a `.env.local` file with your KV credentials from the Vercel dashboard.
