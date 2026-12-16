#!/usr/bin/env python3
"""Builds the Playbook (original articles) from content/*.json:
  posts/<slug>.html  - one page per article
  playbook.html      - the Playbook index
  sitemap.xml        - every page, for Google
To add an article, add an entry to a content/*.json file; the next update run publishes it.
"""
import json, html
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SITE = "https://sidelinedispatch.com"
esc = html.escape


def load_posts():
    posts = []
    for f in sorted((ROOT / "content").glob("*.json")):
        posts += json.loads(f.read_text())
    return sorted(posts, key=lambda p: (p["date"], p["title"]), reverse=True)


def nav(prefix, active):
    items = [("./", "▶ Clips", "clips"), ("news.html", "Top Stories", "news"),
             ("playbook.html", "Playbook", "playbook")]
    return "".join(f'<a href="{prefix}{h}"{" class=\"active\"" if k == active else ""}>{t}</a>' for h, t, k in items)


ADS_JS = """<script>
(function(){var C=window.SITE_CONFIG||{},s=C.adSlots||{};document.querySelectorAll('.ad-slot').forEach(function(el){
var slot=s[el.dataset.adSlot];if(C.adsenseClient&&slot){if(!document.querySelector('script[src*=adsbygoogle]')){var x=document.createElement('script');
x.async=true;x.crossOrigin='anonymous';x.src='https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client='+C.adsenseClient;document.head.appendChild(x);}
el.classList.add('live');el.innerHTML='<ins class="adsbygoogle" style="display:block" data-ad-client="'+C.adsenseClient+'" data-ad-slot="'+slot+'" data-ad-format="auto" data-full-width-responsive="true"></ins>';
try{(window.adsbygoogle=window.adsbygoogle||[]).push({});}catch(e){}}else{el.textContent='Advertisement';}});})();
</script>"""

STYLE = """<style>
.article{max-width:740px;margin:0 auto;padding:22px 16px 50px}
.article h1{font-size:32px;line-height:1.15;margin:8px 0 10px;letter-spacing:-.4px}
.article .dek{font-size:18px;color:var(--ink2);margin:0 0 14px}
.article .byline{font-size:13px;color:var(--ink2);border-bottom:1px solid var(--line);padding-bottom:14px;margin-bottom:18px}
.article .body{font-size:17.5px;line-height:1.65}
.article .body h2{font-size:23px;margin:30px 0 8px}
.article .body h3{font-size:19px;margin:22px 0 6px}
.article .body li{margin:5px 0}
.article .ad-slot{margin:26px 0}
.crumbs{font-size:13px;color:var(--ink2)}
.crumbs a{color:var(--red);text-decoration:none;font-weight:600}
.more{margin-top:36px;border-top:1px solid var(--line);padding-top:16px}
.more h2{font-size:18px}
.cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:14px}
.pcard{display:block;background:#fff;border:1px solid var(--line);border-radius:10px;padding:16px;text-decoration:none}
.pcard:hover{border-color:var(--red)}
.pcard h3{margin:8px 0 6px;font-size:18px;line-height:1.25}
.pcard p{margin:0;color:var(--ink2);font-size:14.5px}
.pb-head{max-width:1180px;margin:0 auto;padding:22px 16px 6px}
.pb-head h1{margin:0 0 4px;font-size:30px}
.pb-wrap{max-width:1180px;margin:0 auto;padding:10px 16px 50px}
</style>"""


def page(prefix, title, desc, canonical, body, active):
    return f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{esc(title)}</title>
<meta name="description" content="{esc(desc)}">
<link rel="canonical" href="{canonical}">
<meta property="og:title" content="{esc(title)}">
<meta property="og:description" content="{esc(desc)}">
<link rel="stylesheet" href="{prefix}styles.css?v=9">
<script src="{prefix}config.js?v=9"></script>
{STYLE}
<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-1572815419846598" crossorigin="anonymous"></script>
</head>
<body>
<header class="site-header" id="site-header"></header>
{body}
<footer class="site-footer">
  <div class="wrap">
    <p><b>Sideline Dispatch</b>: clips, scores, headlines and guides for sports fans.</p>
    <p><a href="{prefix}about.html">About</a> · <a href="{prefix}privacy.html">Privacy Policy</a> · <a href="{prefix}terms.html">Community Rules</a> · <a href="{prefix}about.html#contact">Contact</a> · <a href="{prefix}#feedback">Feedback</a></p>
  </div>
</footer>
<script src="{prefix}shell.js?v=9" data-root="{prefix}" data-page="{active}"></script>
{ADS_JS}
</body>
</html>
"""


def card(p, prefix):
    return (f'<a class="pcard" href="{prefix}posts/{p["slug"]}.html"><span class="badge">{esc(p["sport"])}</span>'
            f'<h3>{esc(p["title"])}</h3><p>{esc(p["description"])}</p></a>')


def build():
    posts = load_posts()
    (ROOT / "posts").mkdir(exist_ok=True)
    for p in posts:
        body = p["body"]
        # put an ad after the second section heading, if there is one
        parts = body.split("<h2>")
        if len(parts) > 3:
            body = "<h2>".join(parts[:3]) + '<div class="ad-slot ad-infeed" data-ad-slot="infeed"></div><h2>' + "<h2>".join(parts[3:])
        others = [o for o in posts if o["slug"] != p["slug"]]
        related = [o for o in others if o["sport"] == p["sport"]] + [o for o in others if o["sport"] != p["sport"]]
        article = f"""<main class="article">
  <div class="crumbs"><a href="../playbook.html">Playbook</a> › {esc(p["sport"])}</div>
  <h1>{esc(p["title"])}</h1>
  <p class="dek">{esc(p["description"])}</p>
  <div class="byline">By Sideline Dispatch Staff · {p["date"]}</div>
  <div class="ad-slot ad-leaderboard" data-ad-slot="top"></div>
  <div class="body">{body}</div>
  <section class="more"><h2>Keep reading</h2><div class="cards">{"".join(card(o, "../") for o in related[:3])}</div></section>
</main>"""
        (ROOT / "posts" / f'{p["slug"]}.html').write_text(page(
            "../", f'{p["title"]} — Sideline Dispatch', p["description"],
            f'{SITE}/posts/{p["slug"]}.html', article, "playbook"))

    index = f"""<div class="pb-head"><h1>The Playbook</h1>
<p class="muted">Plain-English guides to the rules, stats and stories behind the games.</p></div>
<div class="wrap"><div class="ad-slot ad-leaderboard" data-ad-slot="top"></div></div>
<main class="pb-wrap"><div class="cards">{"".join(card(p, "") for p in posts)}</div></main>"""
    (ROOT / "playbook.html").write_text(page(
        "", "The Playbook: Sports Guides — Sideline Dispatch",
        "Plain-English guides to sports rules, scoring and stats: hockey, soccer, tennis, UFC, golf, basketball and baseball.",
        f"{SITE}/playbook.html", index, "playbook"))

    (ROOT / "data").mkdir(exist_ok=True)
    (ROOT / "data" / "guides.json").write_text(json.dumps(
        [{k: p[k] for k in ("slug", "title", "description", "sport")} for p in posts], indent=1))

    urls = ["", "scores.html", "news.html", "playbook.html", "community.html", "groups.html", "about.html", "privacy.html", "terms.html"] + [f'posts/{p["slug"]}.html' for p in posts]
    (ROOT / "sitemap.xml").write_text('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
        "".join(f"  <url><loc>{SITE}/{u}</loc></url>\n" for u in urls) + "</urlset>\n")
    print(f"Playbook: {len(posts)} articles built")


if __name__ == "__main__":
    build()
