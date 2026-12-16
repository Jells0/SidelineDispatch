// ===== Sideline Dispatch — site settings =====
// This is the only file you need to edit to set up ads.
window.SITE_CONFIG = {
  siteName: "Sideline Dispatch",
  siteUrl: "https://sidelinedispatch.com",
  contactEmail: "hello@sidelinedispatch.com",

  // Google AdSense: paste your publisher ID once approved, e.g. "ca-pub-1234567890123456"
  adsenseClient: "",
  // AdSense ad unit IDs (create these in AdSense > Ads > By ad unit)
  adSlots: { top: "", sidebar: "", sidebar2: "", infeed: "" },
  infeedEvery: 8, // show an in-feed ad after every N headlines

  // Clips: from Supabase > Project Settings > API (the "anon public" key is safe to put here)
  supabaseUrl: "https://pjreellfibsvcnksstnr.supabase.co",
  supabaseAnonKey: "sb_publishable_3RtijYpEQeUnyX0SNIxSuw_1a5Yhirw",

  // Fetch live scores in the visitor's browser (falls back to data/scores.json)
  liveScores: true,

  leagues: [
    { id: "nfl",   name: "NFL",            espn: "football/nfl" },
    { id: "nba",   name: "NBA",            espn: "basketball/nba" },
    { id: "mlb",   name: "MLB",            espn: "baseball/mlb" },
    { id: "nhl",   name: "NHL",            espn: "hockey/nhl" },
    { id: "ncaaf", name: "College FB",     espn: "football/college-football" },
    { id: "epl",   name: "Premier League", espn: "soccer/eng.1" }
  ]
};
