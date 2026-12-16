#!/usr/bin/env python3
"""Sideline Dispatch auto-updater.

Runs on a schedule (GitHub Actions, every 30 min). It:
  1. pulls headlines from sports RSS feeds -> data/headlines.json
     (headline + source + link only; full articles are never copied)
  2. pulls scoreboards for each league     -> data/scores.json

Standard library only, so there is nothing to install.
Edit FEEDS below to add or remove sources.
"""
import json, re, sys, html
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from pathlib import Path
from urllib.request import Request, urlopen
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
UA = "Mozilla/5.0 (compatible; SidelineDispatchBot/1.0; +https://sidelinedispatch.com/about.html)"

# league id -> list of (source name, RSS url)
FEEDS = {
    "nfl": [("ESPN", "https://www.espn.com/espn/rss/nfl/news"),
            ("CBS Sports", "https://www.cbssports.com/rss/headlines/nfl/"),
            ("Yahoo Sports", "https://sports.yahoo.com/nfl/rss.xml")],
    "nba": [("ESPN", "https://www.espn.com/espn/rss/nba/news"),
            ("CBS Sports", "https://www.cbssports.com/rss/headlines/nba/"),
            ("Yahoo Sports", "https://sports.yahoo.com/nba/rss.xml")],
    "mlb": [("ESPN", "https://www.espn.com/espn/rss/mlb/news"),
            ("CBS Sports", "https://www.cbssports.com/rss/headlines/mlb/"),
            ("Yahoo Sports", "https://sports.yahoo.com/mlb/rss.xml")],
    "nhl": [("ESPN", "https://www.espn.com/espn/rss/nhl/news"),
            ("CBS Sports", "https://www.cbssports.com/rss/headlines/nhl/"),
            ("Yahoo Sports", "https://sports.yahoo.com/nhl/rss.xml")],
    "ncaaf": [("ESPN", "https://www.espn.com/espn/rss/ncf/news"),
              ("CBS Sports", "https://www.cbssports.com/rss/headlines/college-football/"),
              ("Yahoo Sports", "https://sports.yahoo.com/college-football/rss.xml")],
    "epl": [("ESPN", "https://www.espn.com/espn/rss/soccer/news"),
            ("CBS Sports", "https://www.cbssports.com/rss/headlines/soccer/"),
            ("Yahoo Sports", "https://sports.yahoo.com/soccer/rss.xml")],
}
SCOREBOARDS = {
    "nfl": "football/nfl", "nba": "basketball/nba", "mlb": "baseball/mlb",
    "nhl": "hockey/nhl", "ncaaf": "football/college-football", "epl": "soccer/eng.1",
}
PER_LEAGUE = 60
MAX_AGE_DAYS = 4
# Skip betting promos and sponsored filler (bad for AdSense)
BLOCK = re.compile(r"promo code|bonus code|bonus bets?|sign-?up bonus|sportsbook|betting|\bodds\b|best bets?|\bpicks\b|prediction|parlay|casino|polymarket|kalshi|sponsored|coupon", re.I)


def get(url, timeout=20):
    with urlopen(Request(url, headers={"User-Agent": UA}), timeout=timeout) as r:
        return r.read()


def parse_date(s):
    if not s:
        return None
    s = s.strip()
    try:
        d = parsedate_to_datetime(s)
    except Exception:
        try:
            d = datetime.fromisoformat(s.replace("Z", "+00:00"))
        except Exception:
            return None
    if d.tzinfo is None:
        d = d.replace(tzinfo=timezone.utc)
    return d.astimezone(timezone.utc)


def clean(text):
    text = html.unescape(re.sub(r"<[^>]+>", "", text or ""))
    return re.sub(r"\s+", " ", text).strip()


def parse_feed(xml_bytes, league, source):
    """Return headline dicts from RSS 2.0 or Atom bytes."""
    root = ET.fromstring(xml_bytes)
    out = []
    for it in root.iter():
        tag = it.tag.split("}")[-1]
        if tag not in ("item", "entry"):
            continue
        f = {c.tag.split("}")[-1]: c for c in it}
        title = clean(f["title"].text if "title" in f else "")
        link = ""
        if "link" in f:
            link = (f["link"].text or f["link"].get("href") or "").strip()
        if not link and "guid" in f and (f["guid"].text or "").startswith("http"):
            link = f["guid"].text.strip()
        date = None
        for k in ("pubDate", "published", "updated", "date"):
            if k in f:
                date = parse_date(f[k].text)
                if date:
                    break
        if title and link.startswith("http") and not BLOCK.search(title):
            out.append({"title": title, "link": link, "source": source, "league": league,
                        "published": (date or datetime.now(timezone.utc)).isoformat(timespec="seconds")})
    return out


def norm_title(t):
    return re.sub(r"[^a-z0-9 ]", "", t.lower())[:80]


def update_headlines():
    now = datetime.now(timezone.utc)
    old = {}
    try:
        old = json.loads((DATA / "headlines.json").read_text())
    except Exception:
        pass
    items, seen_links, seen_titles = [], set(), set()
    ok = 0
    for league, feeds in FEEDS.items():
        league_items = []
        for source, url in feeds:
            try:
                got = parse_feed(get(url), league, source)
                league_items += got
                ok += 1
                print(f"  ok   {league:6} {source:13} {len(got)} items")
            except Exception as e:
                print(f"  FAIL {league:6} {source:13} {e.__class__.__name__}: {e}", file=sys.stderr)
        league_items.sort(key=lambda h: h["published"], reverse=True)
        kept = 0
        for h in league_items:
            nt = norm_title(h["title"])
            age = (now - parse_date(h["published"])).days
            if h["link"] in seen_links or nt in seen_titles or age > MAX_AGE_DAYS:
                continue
            seen_links.add(h["link"]); seen_titles.add(nt)
            items.append(h); kept += 1
            if kept >= PER_LEAGUE:
                break
    if ok == 0 and old.get("items"):
        print("All feeds failed; keeping previous headlines.", file=sys.stderr)
        return
    items.sort(key=lambda h: h["published"], reverse=True)
    (DATA / "headlines.json").write_text(json.dumps(
        {"updated": now.isoformat(timespec="seconds"), "items": items}, indent=1))
    print(f"headlines.json: {len(items)} headlines")


def norm_game(league, ev):
    comp = (ev.get("competitions") or [{}])[0]
    cs = comp.get("competitors") or []
    def team(side):
        c = next((x for x in cs if x.get("homeAway") == side), None)
        if not c:
            return {"abbr": "TBD", "score": ""}
        t = c.get("team", {})
        return {"abbr": t.get("abbreviation"), "name": t.get("shortDisplayName") or t.get("displayName"),
                "score": c.get("score", ""), "winner": bool(c.get("winner"))}
    st = (ev.get("status") or {}).get("type") or {}
    return {"id": ev.get("id"), "league": league, "state": st.get("state", "pre"),
            "detail": st.get("shortDetail", ""), "date": ev.get("date"),
            "home": team("home"), "away": team("away")}


def update_scores():
    games, ok = [], 0
    for league, path in SCOREBOARDS.items():
        try:
            d = json.loads(get(f"https://site.api.espn.com/apis/site/v2/sports/{path}/scoreboard"))
            games += [norm_game(league, ev) for ev in d.get("events", [])]
            ok += 1
        except Exception as e:
            print(f"  FAIL scores {league}: {e}", file=sys.stderr)
    if ok == 0:
        print("All scoreboards failed; keeping previous scores.", file=sys.stderr)
        return
    (DATA / "scores.json").write_text(json.dumps(
        {"updated": datetime.now(timezone.utc).isoformat(timespec="seconds"), "games": games}, indent=1))
    print(f"scores.json: {len(games)} games")


# ---------- official league highlights (YouTube channel feeds) ----------
from urllib.request import build_opener, HTTPRedirectHandler
from urllib.error import HTTPError

YT_CHANNELS = {
    "nba": ("NBA", "UCWJ2lWNubArHWmf3FIHbfcQ"),
    # NFL is left out: the NFL blocks its YouTube videos from playing on other websites
    "mlb": ("MLB", "UCoLrcjPV5PbUrUyXq5mjc_A"),
    "nhl": ("NHL", "UCqFMzb-4AUf6WAIbl132QKA"),
    "epl": ("Premier League", "UCG5qGWdu8nIRZqJ_GgDwQ-w"),
    "mls": ("MLS", "UCSZbXT5TLLW_i-5W8FZpFsg"),
    "bundesliga": ("Bundesliga", "UC6UL29enLNe4mqwTfAyeNuw"),
    "seriea": ("Serie A", "UCBJeMCIeLQos7wacox4hmLQ"),
    "golf": ("PGA Tour", "UCKwGZZMrhNYKzucCtTPY2Nw"),
    "nascar": ("NASCAR", "UCuN9hYw2RpoAW8rZ3VK3isA"),
    "gleague": ("NBA G League", "UCpGimyrbwRtrcJ-CIiRDXbA"),
    "ufc": ("UFC", "UCvgfXK4nTYKudb0rFR6noLA"),
    "boxing": ("Top Rank Boxing", "UCbzRzJNHx7ZLlJML9BjZQVQ"),
    "wwe": ("WWE", "UCJ5v_MCY6GNUBTO8-D3XoAg"),
    "tennis": ("ATP Tour", "UCY_5h5zaSwN7Or4kIJDYNXA"),
    "pbr": ("PBR", "UCG4XUaXP0uhE27acYsJ0Xlg"),
    # Also blocked from other websites: UEFA, LaLiga, Formula 1
    # Not included by choice: WNBA, NCAA (mixes in women's sports)
}
# Clips feed is men's sports only: skip highlights whose titles point to women's sports
WOMENS = re.compile(r"\bwomen'?s?\b|\bwomens\b|\bwnba\b|\bnwsl\b|\bwsl\b|\blpga\b|\bwta\b|\buswnt\b|"
                    r"\blionesses\b|\bmatildas\b|\bgirls'?\b|\bladies\b|\bunrivaled\b|\bpwhl\b|\bwbb\b", re.I)
HIGHLIGHTS_PER_LEAGUE = 15  # YouTube feeds list each channel's latest 15
YT_NS = {"a": "http://www.w3.org/2005/Atom", "yt": "http://www.youtube.com/xml/schemas/2015"}


class _NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def is_short(video_id):
    """YouTube serves /shorts/ID directly for Shorts and redirects normal videos.
    True = Short, False = normal video, None = couldn't tell."""
    try:
        r = build_opener(_NoRedirect).open(
            Request("https://www.youtube.com/shorts/" + video_id, headers={"User-Agent": UA}), timeout=10)
        return r.status == 200
    except HTTPError as e:
        return False if e.code in (301, 302, 303, 307, 308) else None
    except Exception:
        return None


def video_ok_in_us(video_id):
    """False only when YouTube clearly says the video can't play in the US or can't be embedded.
    True when it clearly can. None when YouTube didn't say (e.g. it showed a bot check)."""
    try:
        page = get("https://www.youtube.com/watch?v=" + video_id + "&hl=en&gl=US", timeout=15).decode("utf-8", "ignore")
    except Exception:
        return None
    countries = re.search(r'"availableCountries":\[([^\]]*)\]', page)
    if countries and countries.group(1).strip() and '"US"' not in countries.group(1):
        return False                                   # region-locked to other countries
    status = re.search(r'"playabilityStatus":\{"status":"(\w+)"', page)
    if status and status.group(1) == "OK":
        return '"playableInEmbed":false' not in page   # plays, unless embedding is switched off
    if status and status.group(1) == "ERROR":
        return False                                   # removed or private
    return True if countries else None                 # bot check etc.: trust the country list if we have it


def parse_yt_feed(xml_bytes, league, channel, known, blocked):
    out = []
    for e in ET.fromstring(xml_bytes).findall("a:entry", YT_NS):
        vid = e.findtext("yt:videoId", namespaces=YT_NS)
        title = clean(e.findtext("a:title", namespaces=YT_NS))
        date = parse_date(e.findtext("a:published", namespaces=YT_NS))
        if not vid or not title or not date or vid in blocked or BLOCK.search(title) or WOMENS.search(title):
            continue
        if vid in known and known[vid].get("us_ok"):
            short = known[vid]["short"]
        else:
            # Clips only: keep YouTube Shorts (quick vertical clips), skip full games, shows and pressers
            short = is_short(vid)
            if short is None:
                continue           # couldn't tell this time; try again next run
            if not short:
                blocked.add(vid)   # a long video: remembered so it isn't re-checked every run
                continue
            ok = video_ok_in_us(vid)
            if ok is False:
                blocked.add(vid)   # can't play in the US / on other sites
                continue
            # ok is None: YouTube didn't say. Include it; the site skips any clip that won't play for a viewer.
        if not short:
            continue
        out.append({"id": vid, "title": title, "league": league, "channel": channel,
                    "published": date.isoformat(timespec="seconds"), "short": short, "us_ok": True})
        if len(out) >= HIGHLIGHTS_PER_LEAGUE:
            break
    return out


def update_highlights():
    known, blocked = {}, set()
    try:
        old = json.loads((DATA / "highlights.json").read_text())
        known = {h["id"]: h for h in old.get("items", [])}
        blocked = set(old.get("skipped", []))
    except Exception:
        pass
    items, ok = [], 0
    for league, (channel, cid) in YT_CHANNELS.items():
        try:
            got = parse_yt_feed(get("https://www.youtube.com/feeds/videos.xml?channel_id=" + cid), league, channel, known, blocked)
            items += got
            ok += 1
            print(f"  ok   highlights {league:10} {len(got)} videos")
        except Exception as e:
            print(f"  FAIL highlights {league}: {e}", file=sys.stderr)
    if ok == 0 or not items:
        print("No highlights confirmed; keeping previous highlights.", file=sys.stderr)
        return
    items.sort(key=lambda h: h["published"], reverse=True)
    (DATA / "highlights.json").write_text(json.dumps(
        {"updated": datetime.now(timezone.utc).isoformat(timespec="seconds"), "items": items,
         "skipped": sorted(blocked)[-2000:]}, indent=1))
    print(f"highlights.json: {len(items)} videos ({len(blocked)} skipped: long videos, or unavailable in the US / on other sites)")

if __name__ == "__main__":
    DATA.mkdir(exist_ok=True)
    update_headlines()
    update_scores()
    update_highlights()
