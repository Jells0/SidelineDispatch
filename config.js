// ===== Sideline Dispatch — site settings =====
// This is the only file you need to edit to set up ads.
window.SITE_CONFIG = {
  siteName: "Sideline Dispatch",
  siteUrl: "https://sidelinedispatch.com",
  contactEmail: "sidelinedispatch.app@gmail.com",

  // Google AdSense: paste your publisher ID once approved, e.g. "ca-pub-1234567890123456"
  adsenseClient: "ca-pub-1572815419846598",
  // AdSense ad unit IDs (create these in AdSense > Ads > By ad unit)
  adSlots: { top: "", sidebar: "", sidebar2: "", infeed: "" },
  infeedEvery: 8, // show an in-feed ad after every N headlines

  // Clips: from Supabase > Project Settings > API (the "anon public" key is safe to put here)
  supabaseUrl: "https://pjreellfibsvcnksstnr.supabase.co",
  supabaseAnonKey: "sb_publishable_3RtijYpEQeUnyX0SNIxSuw_1a5Yhirw",

  // Fetch live scores in the visitor's browser (falls back to data/scores.json)
  liveScores: true,

  leagues: [   // men's leagues only; "q" = extra scoreboard options (all D-I / FBS games, not just Top 25)
    { id: "nfl",        name: "NFL",              espn: "football/nfl" },
    { id: "ncaaf",      name: "College FB",       espn: "football/college-football", q: "groups=80&limit=300" },
    { id: "nba",        name: "NBA",              espn: "basketball/nba" },
    { id: "ncaab",      name: "College BB",       espn: "basketball/mens-college-basketball", q: "groups=50&limit=400" },
    { id: "mlb",        name: "MLB",              espn: "baseball/mlb" },
    { id: "nhl",        name: "NHL",              espn: "hockey/nhl" },
    { id: "epl",        name: "Premier League",   espn: "soccer/eng.1" },
    { id: "laliga",     name: "La Liga",          espn: "soccer/esp.1" },
    { id: "bundesliga", name: "Bundesliga",       espn: "soccer/ger.1" },
    { id: "seriea",     name: "Serie A",          espn: "soccer/ita.1" },
    { id: "ligue1",     name: "Ligue 1",          espn: "soccer/fra.1" },
    { id: "ucl",        name: "Champions League", espn: "soccer/uefa.champions" },
    { id: "uel",        name: "Europa League",    espn: "soccer/uefa.europa" },
    { id: "mls",        name: "MLS",              espn: "soccer/usa.1" },
    { id: "ufc",        name: "UFC",              espn: "mma/ufc" },
    { id: "golf",       name: "PGA Tour",         espn: "golf/pga" },
    { id: "nascar",     name: "NASCAR",           espn: "racing/nascar-premier" },
    { id: "f1",         name: "Formula 1",        espn: "racing/f1" }
  ]
};
