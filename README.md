# Sideline Dispatch: setup guide

Live scores plus sports headlines from ESPN, CBS Sports and Yahoo Sports, refreshed every 30 minutes by a free GitHub robot. Ad slots are ready for Google AdSense.

## What's in here
| File | What it does |
|---|---|
| `index.html`, `styles.css`, `app.js` | The website |
| `config.js` | **The only file you edit**: site name, AdSense IDs, leagues |
| `scripts/update_data.py` | Fetches headlines and scores |
| `.github/workflows/update.yml` | Runs the script every 30 min and saves the results |
| `about.html`, `privacy.html` | Pages AdSense requires |
| `ads.txt` | AdSense verification file (add your ID later) |

## Launch it (free hosting, about 30 minutes, easiest on a computer)
1. **Make a GitHub account** at github.com and create a new **public** repository named `sidelinedispatch`.
2. **Upload these files.** Go to *Add file → Upload files* and drag in everything from this folder, keeping the folders as they are. If the `.github` folder doesn't upload by dragging, create the file `.github/workflows/update.yml` by hand and paste its contents in.
3. **Turn on the robot.** Go to *Actions* → enable workflows → *Update headlines and scores* → **Run workflow**. Within a minute, `data/headlines.json` fills with real headlines. After that it runs on its own every 30 minutes.
4. **Turn on hosting.** Go to *Settings → Pages → Source: Deploy from a branch → main / root*. Your site goes live at `https://YOURNAME.github.io/sidelinedispatch`.
5. **Buy the domain.** Buy `sidelinedispatch.com` (about $10–15 a year at Cloudflare, Namecheap or Porkbun). In *Settings → Pages → Custom domain*, enter it, then follow GitHub's DNS instructions.

## Get paid (Google AdSense)
1. Apply at adsense.google.com with your domain.
2. Once approved, paste your `ca-pub-…` ID and ad unit IDs into `config.js`, and put your ID in `ads.txt`.
3. The grey "Advertisement" boxes become real ads automatically.

**Important:** AdSense often rejects sites that only aggregate links, because Google calls it "low-value content." To get approved, add some original writing, such as a weekly "5 things from this weekend" post or a picks column. Even 10–15 short original posts make a big difference. Ask Claude to add a blog section if you want one.

## Good to know
- **Traffic is the real job.** Ads typically pay a few dollars per 1,000 visitors. Share the site in team subreddits, group chats and social media.
- **Headlines only, by design.** The site shows the headline and links to the original story. It never copies articles, which keeps you clear of copyright problems.
- **Scores** come from ESPN's public but unofficial scoreboard feed. It's free and widely used, but it isn't licensed for commercial use. Once the site earns real money, switch to a paid sports-data API (SportsDataIO, API-Sports, etc.).
- If a feed stops working, edit `FEEDS` in `scripts/update_data.py`. Failed feeds are skipped, so the site keeps working.
- `privacy.html` is a standard template, not legal advice.
