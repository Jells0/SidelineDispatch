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
from datetime import datetime, timezone, timedelta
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
SCOREBOARDS = {   # men's leagues only (path, extra options)
    "nfl": "football/nfl", "ncaaf": "football/college-football?groups=80&limit=300",
    "nba": "basketball/nba", "ncaab": "basketball/mens-college-basketball?groups=50&limit=400",
    "mlb": "baseball/mlb", "nhl": "hockey/nhl",
    "epl": "soccer/eng.1", "laliga": "soccer/esp.1", "bundesliga": "soccer/ger.1", "seriea": "soccer/ita.1",
    "ligue1": "soccer/fra.1", "ucl": "soccer/uefa.champions", "uel": "soccer/uefa.europa", "mls": "soccer/usa.1",
    "ufc": "mma/ufc", "golf": "golf/pga", "nascar": "racing/nascar-premier", "f1": "racing/f1",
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
    """team games: away/home; fight cards: the main event; golf/racing: top two on the leaderboard"""
    def one(c):
        if not c:
            return {"abbr": "TBD", "score": ""}
        t, a = c.get("team") or {}, c.get("athlete") or {}
        sc = c.get("score", "")
        if isinstance(sc, dict):
            sc = sc.get("displayValue", "")
        return {"abbr": t.get("abbreviation") or t.get("shortDisplayName") or a.get("shortName") or a.get("displayName") or "TBD",
                "name": t.get("shortDisplayName") or a.get("displayName"), "score": sc, "winner": bool(c.get("winner"))}
    comps = ev.get("competitions") or [{}]
    st = (ev.get("status") or {}).get("type") or {}
    g = {"id": ev.get("id"), "league": league, "state": st.get("state", "pre"),
         "detail": st.get("shortDetail", ""), "date": ev.get("date")}
    if len(comps) > 1:
        c = comps[-1]; cs = c.get("competitors") or []
        s2 = (c.get("status") or {}).get("type") or st
        g.update(kind="fight", title=ev.get("shortName") or ev.get("name"), state=s2.get("state", g["state"]),
                 detail=s2.get("shortDetail", g["detail"]), away=one(cs[0] if cs else None), home=one(cs[1] if len(cs) > 1 else None))
        return g
    cs = comps[0].get("competitors") or []
    if len(cs) > 2 or (cs and not any(x.get("homeAway") for x in cs)):
        lead = sorted(cs, key=lambda x: x.get("order") or 999)
        g.update(kind="field", title=ev.get("shortName") or ev.get("name"), away=one(lead[0]), home=one(lead[1] if len(lead) > 1 else None))
        return g
    g.update(home=one(next((x for x in cs if x.get("homeAway") == "home"), None)),
             away=one(next((x for x in cs if x.get("homeAway") == "away"), None)))
    return g


def update_scores():
    games, ok = [], 0
    for league, path in SCOREBOARDS.items():
        try:
            base, _, q = path.partition("?")
            d = json.loads(get(f"https://site.api.espn.com/apis/site/v2/sports/{base}/scoreboard" + (f"?{q}" if q else "")))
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

YT_CHANNELS = [   # (league, channel name, YouTube channel id)
    ("nba", "NBA", "UCWJ2lWNubArHWmf3FIHbfcQ"),
    ("nba", "Los Angeles Lakers", "UC8CSt-oVqy8pUAoKSApTxQw"),
    ("nba", "Golden State Warriors", "UCeYc_OjHs3QNxIjti2whKzg"),
    ("nba", "Boston Celtics", "UCMfT9dr6xC_RIWoA9hI0meQ"),
    ("nba", "Chicago Bulls", "UCvZi1jVVZ2yq0k5kkjzmuGw"),
    ("nba", "Miami HEAT", "UC8bZbiKoPNRi3taABIaFeBw"),
    ("nba", "Philadelphia 76ers", "UC5qJUyng_ezl0TVjVJFqtfQ"),
    ("nba", "Milwaukee Bucks", "UCRZDEVva3Z8h_Q0VetTgDUA"),
    ("nba", "Dallas Mavericks", "UCwMUtT-zjoJOrtNmSWoMo0w"),
    ("nba", "Phoenix Suns", "UCLxlWVVHz2a8SdCfxzVXzQw"),
    ("nba", "Oklahoma City Thunder", "UCpXdQhy6kb5CTD8hKlmOL3w"),
    ("nba", "Cleveland Cavaliers", "UCOdS-I1sYkKWhtTjMUWP_TA"),
    ("nba", "Minnesota Timberwolves", "UCXWDN5NKVFgnPt25CMh98Cg"),
    ("nba", "Indiana Pacers", "UCUQDCnAwU-35cOo8WCzg6zA"),
    ("nba", "San Antonio Spurs", "UCEZHE-0CoHqeL1LGFa2EmQw"),
    ("nba", "Atlanta Hawks", "UCpfcwELvR1wtcRJ0UxNXHYw"),
    ("nba", "Brooklyn Nets", "UCTenKHt0h3VjdMvRWP6Lbvw"),
    ("nba", "Sacramento Kings", "UCSgFigczGdNMilV1K23JgUQ"),
    ("nba", "Utah Jazz", "UCv9iSdeI9IzWfV8yTDsMYWA"),
    ("nba", "Portland Trail Blazers", "UCXk66yyzXo7-2M1BMqLhltQ"),
    ("nba", "Charlotte Hornets", "UCPhFI5lIFnSggz7HgY9UuuQ"),
    # NFL: the league channel, TV partners and team channels (their Shorts play on other sites)
    ("nfl", "NFL", "UCDVYQ4Zhbm3S2dlz7P1GBDg"),
    ("nfl", "NFL Network", "UC_1H9v258pXiyLDaW0R5exw"),
    ("nfl", "NFL on FOX", "UCvQrivswRDGK0lZ_AcUHp8g"),
    ("nfl", "NFL on CBS", "UC7ZUfHFsuQcW7BkTHnXJtqw"),
    ("nfl", "NFL on ESPN", "UCiio0ydw439X13KyZgMIcHw"),
    ("nfl", "Kansas City Chiefs", "UC-hXefb6XBFSubWz6Ezf_lA"),
    ("nfl", "Dallas Cowboys", "UCC0BPKJxAyxjQoRTYbpW0FQ"),
    ("nfl", "Buffalo Bills", "UCcEvCxUe2Sm5W6MliEUv0vg"),
    ("nfl", "Cincinnati Bengals", "UCnQUpSnJ39KsjZKbT0CprHQ"),
    ("nfl", "Chicago Bears", "UCP0Cdc6moLMyDJiO0s-yhbQ"),
    ("nfl", "Denver Broncos", "UCDGdBexlDZA8T7hnweWWyow"),
    ("nfl", "Cleveland Browns", "UCQQQO7Kdo0cu9iEb19qOoYA"),
    ("nfl", "Tampa Bay Buccaneers", "UC0Wwu7r1ybaaR09ANhudTzA"),
    ("nfl", "Arizona Cardinals", "UCzNfiKcvNjLHljohEkO83Rg"),
    ("nfl", "Los Angeles Chargers", "UCUyz_gEY_N-KBU4zjt2s-uQ"),
    ("nfl", "Indianapolis Colts", "UCyYn26HPC4HIedifGnNbjBw"),
    ("nfl", "Washington Commanders", "UC2a0ENbCZqIO5C1fWXGXZXA"),
    ("nfl", "Jacksonville Jaguars", "UCsGacW6z0GedR-Wv45SBRZg"),
    ("nfl", "New England Patriots", "UCMm_V8YjmnZRhToXIqDYDuw"),
    ("nfl", "Las Vegas Raiders", "UC1es5fp8FEK1L0EgHjCvmtQ"),
    ("nfl", "Seattle Seahawks", "UCzkFCRiMcOBeef8xcaqipmw"),
    ("nfl", "Pittsburgh Steelers", "UChaRXjMDs4ppKfnTPE6Z89w"),
    ("nfl", "Tennessee Titans", "UCHBsqVkFraWvtNd1w0Qx4_g"),
    ("nfl", "Minnesota Vikings", "UCcsw_KrB_wg5lQ5nXWR_LFA"),
    ("nfl", "San Francisco 49ers", "UCeIOarQkwmGhimim9cDUTng"),
    ("nfl", "Green Bay Packers", "UCJtI-l6La0zniodFtSHYrBg"),
    ("mlb", "MLB", "UCoLrcjPV5PbUrUyXq5mjc_A"),
    ("mlb", "MLB Network", "UCnfdlSStduhKXE9Qp9-edsA"),
    ("mlb", "New York Yankees", "UCmAQ_4ELJodnKuNqviK86Dg"),
    ("mlb", "Los Angeles Dodgers", "UC05cNJvMKzDLRPo59X2Xx7g"),
    ("mlb", "Boston Red Sox", "UCoLrny_Oky6BE206kOfTmiw"),
    ("mlb", "Chicago Cubs", "UCnU7B7B0U0t2vs-2HMLjgvg"),
    ("mlb", "New York Mets", "UCgIMbGazP0uBDy9JVCqBUaA"),
    ("mlb", "Atlanta Braves", "UCNWnkblY5_kmf4OQ9l0LgnA"),
    ("mlb", "Houston Astros", "UC3RPfeyaEIPosC4eIcNr4Gw"),
    ("mlb", "Philadelphia Phillies", "UCWkTX0S0Ii5pT2aRVz7Zctw"),
    ("mlb", "San Diego Padres", "UCdhukF6o5_ENjbf_9oNGXNQ"),
    ("mlb", "Seattle Mariners", "UCWWLs-O8JGYYcNea7AgumAA"),
    ("mlb", "Texas Rangers", "UCZjXWMvOrhc91chSDPDUspA"),
    ("mlb", "Baltimore Orioles", "UC2jqf9lgDjMUtTow1Q4IKzg"),
    ("mlb", "Detroit Tigers", "UCKKG465DFaJ3Yp-jQHA3jhw"),
    ("mlb", "St. Louis Cardinals", "UCwaMqLYzbyp2IbFgcF_s5Og"),
    ("mlb", "Milwaukee Brewers", "UCybiT6P8jSv7gIxC4cHXl2Q"),
    ("mlb", "Toronto Blue Jays", "UCVPkZh_H6m_stW8hq-2-yNw"),
    ("mlb", "Minnesota Twins", "UCkXEh3jSl4oB1mQqjIePfTg"),
    ("mlb", "Pittsburgh Pirates", "UCmBaK2wdmP1LZ9gLkkHiM4Q"),
    ("mlb", "Kansas City Royals", "UCvA2SgPVi3Hw6n_WER0VrcQ"),
    ("mlb", "Los Angeles Angels", "UCS7H_WWPj5_qfD-zoUzuX2A"),
    ("mlb", "Chicago White Sox", "UCve-Ci-M4CkBOmNi2LQdCRg"),
    ("mlb", "Cincinnati Reds", "UCENXPJrzbHXudxhURfk5NCg"),
    ("mlb", "Washington Nationals", "UCUnB3WNX238eraj5IK3fFEw"),
    ("mlb", "Miami Marlins", "UC1Gh_pQ7l41tyBn2HeJ1k-A"),
    ("mlb", "Tampa Bay Rays", "UCZaT7TplNF541ySP8SlHVGA"),
    ("mlb", "Colorado Rockies", "UCBci3py0IfkjkjPKDE-B6Bw"),
    ("nhl", "NHL", "UCqFMzb-4AUf6WAIbl132QKA"),
    ("nhl", "Chicago Blackhawks", "UCCHMwCiwlE6MQ_i1kS31bEw"),
    ("nhl", "Colorado Avalanche", "UCHTK6AY98k4zEajawwbHqMA"),
    ("nhl", "Seattle Kraken", "UCG5WYwbX6wB21twsJovUsQg"),
    ("nhl", "Tampa Bay Lightning", "UCTYrReifu1UAnnIMU1shS0Q"),
    ("nhl", "Montreal Canadiens", "UCuk7SSU1vCc5y9Sd8H9ioWA"),
    ("epl", "Premier League", "UCG5qGWdu8nIRZqJ_GgDwQ-w"),
    ("mls", "MLS", "UCSZbXT5TLLW_i-5W8FZpFsg"),
    ("bundesliga", "Bundesliga", "UC6UL29enLNe4mqwTfAyeNuw"),
    ("seriea", "Serie A", "UCBJeMCIeLQos7wacox4hmLQ"),
    ("golf", "PGA Tour", "UCKwGZZMrhNYKzucCtTPY2Nw"),
    ("nascar", "NASCAR", "UCuN9hYw2RpoAW8rZ3VK3isA"),
    ("gleague", "NBA G League", "UCpGimyrbwRtrcJ-CIiRDXbA"),
    ("ufc", "UFC", "UCvgfXK4nTYKudb0rFR6noLA"),
    ("boxing", "Top Rank Boxing", "UCbzRzJNHx7ZLlJML9BjZQVQ"),
    ("wwe", "WWE", "UCJ5v_MCY6GNUBTO8-D3XoAg"),
    ("tennis", "ATP Tour", "UCY_5h5zaSwN7Or4kIJDYNXA"),
    ("pbr", "PBR", "UCG4XUaXP0uhE27acYsJ0Xlg"),
    ("nhl", "Toronto Maple Leafs", "UCMrpTL3zZyNA5S1p9B3FhWg"),
    ("nhl", "New York Rangers", "UCXlX2t7ziIJpZQWZcrHGnow"),
    ("nhl", "Pittsburgh Penguins", "UCykaXC_7OKsseaCnnq1bF-A"),
    ("nhl", "Washington Capitals", "UCAX21FrzWy76WBRtOX1LgbA"),
    ("nhl", "Philadelphia Flyers", "UCr6jSk2_SLOmjCG-3GeIStw"),
    ("nhl", "Edmonton Oilers", "UCyfbxrAcT9w7pHvDeYCtc0Q"),
    ("nhl", "LA Kings", "UCP1bDIMe-hTC2nJprRJHtRg"),
    ("nhl", "Florida Panthers", "UCSSc4wVk6telelb58RrLYdg"),
    ("nhl", "New Jersey Devils", "UCTB0WLJJBDRFxtqPLndvw6g"),
    ("nhl", "Dallas Stars", "UCxfgTxo6HUmnZkxHWFV5T-A"),
    ("nhl", "St. Louis Blues", "UCtN4OcxSgiJhDMPXo5A5Gqg"),
    ("nhl", "Buffalo Sabres", "UCygaJ2FHLv2HkmGua22dDYg"),
    ("nhl", "Anaheim Ducks", "UCM7xcVV9BAWEOuiXi0_wqWw"),
    ("nhl", "San Jose Sharks", "UCxQ6TOrK5RtG1Rt3GI02EJA"),
    ("nba", "New York Knicks", "UC0hb8f0OXHEzDrJDUq-YVVw"),
    ("nba", "LA Clippers", "UCoK6pw3iIVF9WAWnQd3hj-g"),
    ("nfl", "Miami Dolphins", "UCHUSfEzpSRkUUsRkk_aJwDw"),
    ("nfl", "New York Jets", "UCROj9vBjc4ZW3AL4cd_BjHg"),
    ("nfl", "Philadelphia Eagles", "UCaogx6OHpsGg0zuGRKsjbtQ"),
    ("nfl", "Atlanta Falcons", "UCzjCfV3LHyarKbdb-2ScGZg"),
    ("nfl", "Houston Texans", "UCa_FcpOBe8G6VAR18RYS-aA"),
    ("ncaaf", "ESPN College Football", "UCzRWWsFjqHk1an4OnVPsl9g"),
    ("nhl", "Columbus Blue Jackets", "UCxdPjcb73fJilPpcRxgzi3A"),
    ("nhl", "Winnipeg Jets", "UCRaSe1OUiCAsgFJy8tWAPBw"),
    ("nhl", "Utah Mammoth", "UCT0uj5F-RnIAqkp0XLSMaqg"),
    ("nba", "Toronto Raptors", "UCYBFE432C2AmNRDGEXE4uVg"),
    ("nba", "Orlando Magic", "UCxHFH-yfbhUrsWY4prPx3oQ"),
    ("nba", "Washington Wizards", "UChvzoBPvORuNGtHTMzjUsIQ"),
    ("nba", "Denver Nuggets", "UCl8hzdP5wVlhuzNG3WCJa1w"),
    ("nba", "NBA on ESPN", "UCVSSpcmZD2PwPBqb8yKQKBA"),
    ("nfl", "Baltimore Ravens", "UCbpj2JAUMb8G_oQQFPeGrhg"),
    ("nfl", "New York Giants", "UCk2FqoG8dN5EAz5WU3A0D7A"),
    ("nfl", "Detroit Lions", "UCv5J06V-ESk5_1uriG65f3w"),
    ("nfl", "Carolina Panthers", "UC6vl4XAyO5mZLczhFC8MgpA"),
    ("nfl", "New Orleans Saints", "UCwuddf1JrodMlc5fYpVlrQA"),
    ("nfl", "Los Angeles Rams", "UCyJ6yZdVUkBvt2vl4R03jcA"),
    ("ncaab", "CBS Sports College Basketball", "UCeFb_xyBgOekQPZYC7Ijilw"),
    ("nhl", "Boston Bruins", "UCeNx7hBcFlZ4OXkd-18hJ-g"),
    ("nhl", "Minnesota Wild", "UCQRr7SxnnndFYuuRUtOIEnA"),
    ("nhl", "Carolina Hurricanes", "UCsjx7L3gOJJYxmaEMiwxvVQ"),
    ("nba", "Memphis Grizzlies", "UCCK5EpWKYrAmILfaZThCV-Q"),
    ("mlb", "San Francisco Giants", "UCpXMHgjrpnynDSV5mXpqImw"),
    ("mlb", "Athletics", "UCeiRABiGBQTzpuEYohN_I1Q"),
    ("mlb", "Arizona Diamondbacks", "UCxeK534L7DDIwPFv_o9CZjw"),
    ("mlb", "MLB on FOX", "UCqZpfPdpFoEP-CQgVZuoHNQ"),
    ("nfl", "NFL Films", "UCY3NEq2LYrmdoGkevo9BH5A"),
    ("nhl", "Ottawa Senators", "UCtgGJaIlIzYE2Ney_P2ps9w"),
    ("ncaab", "Duke Basketball", "UC9KCzNMmf0IRcEIsFDgt2bg"),
    ("nascar", "NASCAR on FOX", "UCWw4HqQcexuZfeFd4XLrNNg"),
    ("golf", "DP World Tour", "UCvZwbZt6YZQ4wj_7qyjPDZw"),
    ("golf", "PGA Tour Champions", "UCA7NPMCfXmvsGeosBkio52Q"),
    ("golf", "The Masters", "UCSZxaHGo1OEs06vQumIooug"),
    ("facup", "The Emirates FA Cup", "UCChcWqwYXCEs657MQ00qVWA"),
    ("racing", "MotoGP", "UC8pYaQzbBBXg9GIOHRvTmDQ"),
    ("racing", "Monster Energy Supercross", "UCkaNo2FUEWips2z4BkOHl6Q"),
    # Blocked from other websites: UEFA, LaLiga, Formula 1
    # Not included by choice: WNBA, NCAA (mixes in women's sports), soccer club channels (post their women's teams too)
]
KEEP_DAYS = 30        # clips stay in the feed this long after they're posted
CLASSICS_MAX = 150    # ...except "classics": the most-liked clips stay for good
CLASSIC_MIN_LIKES = 3
MAX_CLIPS = 1200      # most clips kept in the feed at once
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


def vote_totals():
    """Likes/dislikes per clip from the site database (public totals only)."""
    try:
        cfg = (ROOT / "config.js").read_text()
        url = re.search(r'supabaseUrl:\s*"([^"]+)"', cfg).group(1)
        key = re.search(r'supabaseAnonKey:\s*"([^"]+)"', cfg).group(1)
        req = Request(url + "/rest/v1/rpc/vote_totals", data=b"{}", method="POST",
                      headers={"apikey": key, "Authorization": "Bearer " + key, "Content-Type": "application/json", "User-Agent": UA})
        with urlopen(req, timeout=20) as r:
            rows = json.loads(r.read())
        return {row["item"]: (int(row.get("likes") or 0), int(row.get("dislikes") or 0)) for row in rows}
    except Exception as e:
        print(f"  vote totals unavailable: {e}", file=sys.stderr)
        return {}


def update_highlights():
    known, blocked = {}, set()
    try:
        old = json.loads((DATA / "highlights.json").read_text())
        known = {h["id"]: h for h in old.get("items", [])}
        blocked = set(old.get("skipped", []))
    except Exception:
        pass
    items, ok = [], 0
    for league, channel, cid in YT_CHANNELS:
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
    # keep earlier clips too (until they're KEEP_DAYS old), so the feed keeps growing
    fresh = {h["id"] for h in items}
    cutoff = (datetime.now(timezone.utc) - timedelta(days=KEEP_DAYS)).isoformat(timespec="seconds")
    keep = lambda h: h["id"] not in fresh and h["id"] not in blocked and h.get("short") and not WOMENS.search(h.get("title", ""))
    items += [h for h in known.values() if keep(h) and h.get("published", "") >= cutoff]
    # classics: older clips fans liked the most stay in the feed for good
    votes = vote_totals()
    def liked(h):
        v = votes.get("y:" + h["id"], (0, 0))
        return v[0] >= CLASSIC_MIN_LIKES and v[0] >= 2 * v[1]
    old_pool = [h for h in known.values() if keep(h) and h.get("published", "") < cutoff and (h.get("classic") or liked(h))]
    old_pool.sort(key=lambda h: votes.get("y:" + h["id"], (0, 0))[0], reverse=True)
    classics = [dict(h, classic=True) for h in old_pool[:CLASSICS_MAX]]
    items.sort(key=lambda h: h["published"], reverse=True)
    items = items[:MAX_CLIPS] + classics
    print(f"classics kept: {len(classics)}")
    (DATA / "highlights.json").write_text(json.dumps(
        {"updated": datetime.now(timezone.utc).isoformat(timespec="seconds"), "items": items,
         "skipped": sorted(blocked)[-2000:]}, indent=1))
    print(f"highlights.json: {len(items)} videos ({len(blocked)} skipped: long videos, or unavailable in the US / on other sites)")

if __name__ == "__main__":
    DATA.mkdir(exist_ok=True)
    update_headlines()
    update_scores()
    update_highlights()
