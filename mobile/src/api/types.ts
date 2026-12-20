// Mirrors backend/app/schemas.py (kept by hand; the API also serves OpenAPI at /docs).
// Device-mode additions (match centre, players, leaders, news, other sports) are served by src/data/localApi.ts.

export type Outcome = 'home' | 'draw' | 'away';
export type Confidence = 'low' | 'medium' | 'high';
export type MatchStatus = 'scheduled' | 'live' | 'finished' | 'postponed' | 'cancelled';

export type ScoringRules = {
  result_points: number;
  exact_score_bonus: number;
  margin_bonus: number;
  margin_tolerance: number;
  max_points: number;
};

export type Sport = {
  id: string;
  slug: string;
  name: string;
  color: string;
  icon: string;
  has_draws: boolean;
  score_unit: string;
  tier: number;
  is_active: boolean;
  scoring: ScoringRules;
  phase?: number | null;
  predictions?: boolean;
  max_score?: number;
  stepper?: boolean;
};

export type League = {
  id: string;
  slug: string;
  sport: string;
  name: string;
  short_name: string;
  country: string | null;
  region: string | null;
  kind: string;
  is_featured: boolean;
  is_active: boolean;
  season: string | null;
  upcoming?: number;
  live?: number;
  color?: string;
  format?: 'match' | 'tennis' | 'racing' | 'cricket';
  theme?: { primary: string; secondary: string; accent: string };
  /** the competition's emblem (ESPN): the standard logo, and the one made for dark backgrounds */
  logo?: string | null;
  logo_dark?: string | null;
  has_leaders?: boolean;
};

export type TeamMini = { id: string; name: string; short_name: string; code: string; color: string; logo?: string | null };
export type Team = TeamMini & { sport: string; country: string | null; venue_name: string | null; venue_city: string | null; elo: number | null; form: string | null; leagues?: string[] };

export type CallTier = 'strong' | 'likely' | 'lean' | 'toss-up';
export type PredictionMini = { home: number; draw: number | null; away: number; score: [number, number]; confidence: Confidence; pick: Outcome; tier?: CallTier; safer?: string; safer_p?: number; source?: 'model' | 'device'; draw_note?: boolean };

export type MyPick = { pick: Outcome; home_score: number | null; away_score: number | null; status: 'pending' | 'won' | 'lost' | 'void'; points: number; banker?: boolean; probs?: Probs3 | null };
export type Probs3 = { home: number; draw: number; away: number };

export type MatchCard = {
  id: string;
  sport: string;
  league: { id: string; slug: string; short_name: string };
  start_time: string;
  status: MatchStatus;
  clock: string | null;
  round: string | null;
  home: TeamMini;
  away: TeamMini;
  home_score: number | null;
  away_score: number | null;
  prediction: PredictionMini | null;
  my_pick: MyPick | null;
  locked: boolean;
  /** A published prediction listed while its fixture can't be loaded (no match page). */
  offline?: boolean;
  /** Scorers, when the source lists them on the scoreboard. */
  goals?: { side: 'home' | 'away'; player: string | null; clock: string | null; type: string }[];
};

export type MatchPage = { items: MatchCard[]; next_cursor: string | null };

export type GradedCall = {
  match_id: string; competition: string; kickoff: string; home: string; away: string; score: string; pick: Outcome; probability: number;
  correct: number; tier?: CallTier | null; safer_call?: string | null; safer_correct?: number | null; over25_correct?: number | null;
};
export type RecordWindow = { matches: { n: number; hit_rate: number | null }; safer_call: { n: number; hit_rate: number | null }; strong: { n: number; hit_rate: number | null } };
export type ModelRecord = { last_7_days: RecordWindow | null; last_30_days: RecordWindow | null; graded: number; generated_at: string | null };

export type PredictionsList = {
  days: number;
  offline: boolean;
  /** the live fixtures were slow, not unreachable */
  slow?: boolean;
  results: { record: ModelRecord; items: GradedCall[] };
  items: MatchCard[];
  leagues: { slug: string; short_name: string; n: number }[];
  model: { version: string; generated_at: string; source: 'none' | 'network' | 'saved' | 'bundled' } | null;
  track: {
    model: { tiers: Partial<Record<CallTier, number | null>>; draw_calls: number | null; draw_base_rate: number; safer: number; safer_strong: number; draw_note: number } | null;
    device: { tiers: Record<CallTier, number>; safer: number; draw_note: number };
  };
  unavailable: string[];
};

export type KeyFactor = { text: string; impact: number; favours: 'home' | 'away' | 'neutral'; category: string };

export type PredictionFull = {
  version: number;
  created_at: string;
  trigger: string;
  model: string;
  model_version: string;
  probabilities: Partial<Record<Outcome, number>>;
  predicted_score: [number, number];
  expected: [number, number];
  confidence: Confidence;
  key_factors: KeyFactor[];
  explanation: { method: string; summary: string; steps: { title: string; detail: string }[]; inputs: Record<string, unknown> };
  call?: {
    tier: CallTier;
    tier_label: string;
    tier_hit_rate: number | null;
    draw_call: boolean;
    safer: { label: string; pair: 'home or draw' | 'away or draw' | 'home or away'; probability: number; hit_rate: number | null };
    source: 'model' | 'device';
    made_on?: string;
    draw_note?: string;
    movement?: { from: { home: number; draw: number; away: number }; from_pick: Outcome | null; at: string; reason: string };
    published?: { match_id: string; made_at: string };
  };
  goals?: { over25: number; btts: number | null; hit_rate?: number | null };
  versions: number;
  correct: boolean | null;
  /** Each independent forecast and its weight in the blend (device mode). */
  sources?: { source: string; label: string; description: string; probs: Partial<Record<Outcome, number>>; weight: number }[];
};

/** A team as a form or fixture strip shows it. */
export type StripTeam = { id: string; code: string; short_name: string; logo: string | null; color: string };
export type FormGame = { match_id: string; date: string; opponent: string; opponent_team?: StripTeam | null; home: boolean; score: string; result: 'W' | 'D' | 'L' };
export type NextFixture = { match_id: string; date: string; opponent: string; opponent_team: StripTeam; home: boolean; status: MatchStatus };
export type NextFixtures = { competition: string; home: NextFixture[]; away: NextFixture[] };
export type Injury = { player: string; position: string; status: string; detail: string | null; importance: number };
export type StandingRow = {
  position: number;
  group?: string | null;
  team: TeamMini;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  points_for: number;
  points_against: number;
  points: number;
  /** a past season ESPN has no table for: worked out from its results (no deductions) */
  from_results?: boolean;
  form: string;
  ot_losses?: number | null;
  win_pct?: number | null;
  games_behind?: string | null;
  streak?: string | null;
  note?: string | null;
  /** qualification or relegation place, from the competition's own rules (data/tables.ts) */
  zone?: { key: string; label: string; color: string } | null;
  /** points deducted by the competition */
  deduction?: number | null;
};

export type MatchDetail = MatchCard & {
  venue: string | null;
  neutral: boolean;
  score_detail: { half_time?: [number, number]; quarters?: [number, number][] };
  events: { type: string; minute: number | null; clock: string | null; side: 'home' | 'away'; player: string | null }[];
  prediction_full: PredictionFull | null;
  form: { home: FormGame[]; away: FormGame[] };
  head_to_head: FormGame[];
  standings: StandingRow[];
  injuries: { home: Injury[]; away: Injury[] };
  /** false when the source publishes no team news for this match (absence of data, not of injuries) */
  injuries_available?: boolean;
  league_name?: string;
  attendance?: number | null;
  ratings: { home: Record<string, number | string | null> | null; away: Record<string, number | string | null> | null };
  scoring: ScoringRules;
  has_draws: boolean;
  score_unit: string;
};

export type FeedSection = { key: string; title: string; items: MatchCard[] };
export type Feed = { personalised: boolean; open_picks: number; sections: FeedSection[]; predictions_loading?: boolean; unavailable?: string[] };

export type LeaderboardRow = {
  rank: number;
  user_id: string;
  display_name: string;
  country: string | null;
  points: number;
  picks: number;
  correct: number;
  exact: number;
  is_me: boolean;
};
export type Leaderboard = { scope: string; period: 'week' | 'season' | 'all'; period_key: string; total: number; items: LeaderboardRow[]; me: LeaderboardRow | null };

export type Badge = { slug: string; name: string; description: string; icon: string; awarded_at: string | null };

export type Me = {
  id: string;
  display_name: string;
  avatar?: string;
  /** the player's own picture, only on this phone (data URI) */
  photo?: string | null;
  email: string | null;
  phone: string | null;
  country: string | null;
  auth_provider: string;
  consented: boolean;
  marketing_opt_in: boolean;
  onboarded: boolean;
  notification_prefs: Record<string, boolean>;
  favourites: { sports: string[]; leagues: string[]; teams: string[] };
  stats: {
    total_points: number;
    picks_settled: number;
    picks_correct: number;
    exact_scores: number;
    accuracy: number | null;
    current_streak: number;
    best_streak: number;
    pending_picks: number;
    global_rank_season: number | null;
  };
  badges: Badge[];
  created_at: string;
};

export type PickResult = {
  match_id: string;
  pick: Outcome;
  home_score: number | null;
  away_score: number | null;
  status: string;
  points: number;
  locks_at: string;
  new_badges: string[];
};

export type PickHistory = { items: { match: MatchCard; pick: MyPick; created_at: string }[]; next_cursor: string | null };

export type AccuracyRow = {
  key: string;
  name: string;
  sport: string;
  n: number;
  correct: number;
  hit_rate: number | null;
  brier: number | null;
  log_loss: number | null;
  by_confidence: Partial<Record<Confidence, { n: number; hit_rate: number }>>;
};
/** One sport on the Accuracy screen: the model's hit rate next to the bookmakers' on the same games (Step 13). */
export type SportVsBookmakers = {
  sport: string;
  label: string;
  /** the model on every game it was tested on */
  n: number;
  hit_rate: number | null;
  /** the games that had a bookmakers' price: the model and the bookmakers' favourite on exactly those */
  same_games: { n: number; model: number; bookmaker: number } | null;
  bookmaker_label: string | null;
  period: string;
  /** 'published': the backtest in the repository's audit; 'phone': replayed on this phone (no published test yet) */
  measured: 'published' | 'phone';
  graded_on: string;
  note?: string | null;
};
/** Football's two groups of leagues: why its figure fell when the 9 added leagues started to count (version 2.11). */
export type FootballGroups = Record<'original_11' | 'added_9', { label: string; competitions: number; n: number; model: number; same_games: { n: number; model: number; bookmaker: number } }>;
/** Live, same matches: the last prediction made with bookmaker odds fetched just before kick-off vs the one made with
 * football-data.co.uk's Tuesday/Friday odds before it (hit rate of the call shown; RPS, lower is better). */
export type OddsSplit = { definition: string; matches: number; fresh: { hit_rate: number; rps: number } | null; tue_fri: { hit_rate: number; rps: number } | null; graded_by_odds_source?: Record<string, number> };
export type LeagueVsBookmakers = { key: string; name: string; n: number; hit_rate: number; same_n: number | null; model_same: number | null; bookmaker: number | null };

export type Accuracy = {
  source: string;
  updated_at: string;
  /** every sport together: a mix of sports, not shown on the screen (kept for older screens) */
  overall: AccuracyRow;
  /** one row per sport, no total across sports */
  vs_bookmakers?: SportVsBookmakers[];
  football_groups?: FootballGroups | null;
  /** football backtest per league: the model and the bookmakers on the same matches */
  football_leagues?: LeagueVsBookmakers[];
  odds_split?: OddsSplit | null;
  sports: AccuracyRow[];
  leagues: AccuracyRow[];
  recent: { match_id: string; home: string; away: string; score: string; predicted: Outcome; probability: number; correct: boolean; confidence: Confidence }[];
  baseline_note: string;
  by_source?: { source: string; kind: string; label: string; n: number; hit_rate: number; brier: number; log_loss: number }[];
  football_backtest?: { key: string; name: string; n: number; new_log_loss: number; previous_log_loss: number | null; bookmaker_log_loss: number | null }[];
  football_note?: string | null;
  football_track?: {
    tiers: Partial<Record<CallTier, { n: number; hit_rate: number; share: number }>>;
    draw_calls: { n: number; hit_rate: number; share: number; base_rate: number };
    all_matches: { n: number; hit_rate: number };
    bookmaker: { n: number; hit_rate: number };
    double_chance: { n: number; hit_rate: number; strong: { n: number; hit_rate: number; share: number } };
    draw_note?: { min_draw: number; n: number; share: number; ended_level: number };
    over25?: { n: number; hit_rate: number; confident: { n: number; hit_rate: number; share: number } };
    btts?: { n: number; hit_rate: number; confident: { n: number; hit_rate: number; share: number } };
  } | null;
  /** probability quality: RPS (backtest, bookmakers, live), calibration of the calls, and the live record's range */
  football_quality?: FootballQuality | null;
  source_evidence?: Record<string, Record<string, { n: number; delta: number }>>;
};

export type CalibrationBin = { lo: number; hi: number; n: number; mean_p: number; hit_rate: number };
export type RecordCheck = { status: 'no_data' | 'too_few' | 'within' | 'below' | 'above'; n: number; live?: number; expected: number | null; band: number | null; min_n: number; message: string };
/** The live record next to the bookmakers' on the same graded matches (the prices each prediction was made with). */
export type LiveBookmaker = { n: number; model_hit_rate?: number; bookmaker_hit_rate?: number; model_rps?: number; bookmaker_rps?: number };
export type FootballQuality = {
  backtest_n: number;
  rps: number | null;
  bookmaker_rps: number | null;
  model_rps_same_matches: number | null;
  live_rps: number | null;
  live_n: number;
  calibration: CalibrationBin[];
  record: RecordCheck | null;
  live_bookmaker?: LiveBookmaker | null;
};

export type LocalPoints = { current_week: string; season: string; season_points: number; weeks: { key: string; points: number; picks: number; correct: number; exact: number }[] };

export type Meta = { disclaimer: string; free_to_play: boolean; shows_odds: boolean; age_gate_required: boolean };

// ------------------------------------------------------------------ match centre
export type LineupPlayer = {
  id: string;
  name: string;
  short: string;
  jersey: string | null;
  position: string;
  positionName: string | null;
  place: number;
  starter: boolean;
  headshot: string | null;
  subbedIn: string | null;
  subbedOut: string | null;
  goals: number;
  assists: number;
  ownGoals: number;
  yellow: boolean;
  red: boolean;
  stats: Record<string, number>;
  /** this match's expected goals from the player's shots (MK Sports' model) */
  xg?: number;
  /** minutes on the pitch so far (null before kick-off, 0 for an unused substitute) */
  minutes?: number | null;
};
export type Lineup = { side: 'home' | 'away'; teamId: string; formation: string | null; rows: LineupPlayer[][]; bench: LineupPlayer[]; color: string | null; kit?: { color: string; alt: string | null } | null };
export type TeamStat = { key: string; label: string; home: string; away: string; homeValue: number | null; awayValue: number | null; percent?: boolean; note?: string };
export type TimelineItem = { minute: string; type: string; side: 'home' | 'away' | null; player: string | null; detail: string | null; text: string };
export type Shot = { side: 'home' | 'away'; x: number | null; y: number | null; penalty: boolean; goal: boolean; minute: string | null; player: string | null; type: string };
export type MatchCentre = {
  match_id: string;
  sport: string;
  status: MatchStatus;
  clock: string | null;
  home: TeamMini;
  away: TeamMini;
  home_score: number | null;
  away_score: number | null;
  lineups: { home: Lineup; away: Lineup } | null;
  stats: TeamStat[];
  xg: { home: number; away: number; shots: number; located: number } | null;
  xg_model: { shots: number; matches: number };
  shots: Shot[];
  timeline: TimelineItem[];
  commentary: { minute: string; text: string }[];
  performers: { side: 'home' | 'away'; category: string; player: string; value: string; headshot: string | null; id: string | null }[];
  referee: string | null;
};

/** Football team news from the line-ups (ESPN publishes no injury list for football). */
export type TeamNewsSide = {
  /** The team's previous match, from ESPN's list of its last five. */
  last: { match_id: string | null; date: string; competition: string; opponent: string; home: boolean; score: string | null; result: 'W' | 'D' | 'L' | null } | null;
  /** Changes to the starting XI from that match; null until both line-ups are known. */
  changes: { in: string[]; out: { name: string; bench: boolean }[] } | null;
};
export type TeamNews = { lineups_out: boolean; kickoff: string; home: TeamNewsSide; away: TeamNewsSide };

export type PlayerPage = {
  id: string;
  name: string;
  position: string | null;
  jersey: string | null;
  age: number | null;
  nationality: string | null;
  flag: string | null;
  height: string | null;
  team: { id: string; espnId: string; name: string; logo: string | null } | null;
  headshot: string | null;
  season: { competition: string; labels: string[]; names: string[]; values: string[] }[];
  summary: { label: string; value: string }[];
  recent: { eventId: string; date: string; opponent: string; opponentLogo: string | null; home: boolean; score: string; result: string | null; competition: string; stats: { label: string; value: string }[] }[];
  this_match: LineupPlayer | null;
  /** the player's own shots and where they led the match, worked out from ESPN's match data */
  this_match_extra?: PlayerMatchExtra | null;
  league: string;
};
export type ShotOutcome = 'goal' | 'saved' | 'off_target' | 'blocked' | 'woodwork';
export type PlayerShot = Shot & { outcome: ShotOutcome; xg: number | null; playerId?: string | null };
export type PlayerMatchExtra = { state: MatchStatus; side: 'home' | 'away'; shots: PlayerShot[]; shots_located: boolean; highlights: { key: string; text: string; joint: boolean }[] };

// ------------------------------------------------------------------ stats, news, teams
export type LeaderCategory = { key: string; label: string; team_stat: boolean; rows: { rank: number; athlete_id: string | null; name: string; position: string | null; headshot: string | null; team: TeamMini | null; value: string }[] };
export type Leaders = { league: string; season: string | null; categories: LeaderCategory[] };

export type Article = { id: string; headline: string; description: string | null; published: string; image: string | null; url: string | null; byline: string | null; league: string; teamIds: string[]; type: string; my_team?: boolean };
export type NewsFeed = { items: Article[]; my_team: Article[] };

export type SquadPlayer = { id: string; name: string; jersey: string | null; position: string | null; age: number | null; nationality: string | null; headshot: string | null; dob?: string | null };
export type TeamHub = {
  team: TeamMini;
  sport: string;
  league: League;
  leagues: League[];
  standing: StandingRow | null;
  table: StandingRow[];
  upcoming: MatchCard[];
  recent: MatchCard[];
  form: string;
  elo: number | null;
  news: Article[];
  leaders: LeaderCategory[];
  squad: SquadPlayer[];
};

// ------------------------------------------------------------------ tennis, F1, cricket
export type TennisPlayer = { id: string | null; name: string; short: string; flag: string | null; seed: string | null; winner: boolean; sets: (number | null)[]; tiebreaks: (number | null)[] };
export type TennisMatch = { id: string; tournament: string; draw: string; round: string | null; start: string; state: 'pre' | 'in' | 'post'; status: string; court: string | null; players: [TennisPlayer, TennisPlayer] };
export type TennisBoard = { tournaments: { id: string; name: string; start: string; end: string | null; venue: string | null; major: boolean }[]; matches: TennisMatch[] };
export type RankRow = { rank: number; previous: number | null; points: number | null; name: string; flag: string | null; id: string | null; trend: string | null };
export type RaceWeekend = { id: string; name: string; start: string; end: string | null; circuit: string | null; city: string | null; sessions: { name: string; start: string; state: 'pre' | 'in' | 'post'; results: { pos: number; driver: string; flag: string | null; winner: boolean }[] }[] };
export type F1Board = { current: RaceWeekend[]; calendar: { name: string; start: string; end: string | null }[] };
export type F1Standing = { rank: number; name: string; flag: string | null; points: number; color: string | null };
export type CricketMatch = { id: string; competition: string; description: string | null; format: string | null; start: string; state: 'pre' | 'in' | 'post'; status: string; venue: string | null; teams: { name: string; abbr: string; logo: string | null; score: string; winner: boolean }[] };

// ------------------------------------------------------------------ game (levels, you vs the AI)
export type GamePick = {
  match_id: string; sport: string; league: string; kickoff: string; home: string; away: string; home_code: string; away_code: string;
  home_color: string; away_color: string; home_logo: string | null; away_logo: string | null; pick: Outcome; ai_pick: Outcome | null;
  status: 'pending' | 'won' | 'lost' | 'void'; points: number; final_score: [number, number] | null; exact_score: boolean; banker?: boolean;
};
export type GameSummary = {
  consented: boolean;
  display_name: string;
  level: { level: number; name: string; next: string | null; points: number; from: number; to: number | null; progress: number };
  stats: { total_points: number; picks_settled: number; picks_correct: number; exact_scores: number; accuracy: number | null; current_streak: number; best_streak: number; pending_picks: number };
  vs_ai: { matches: number; you: number; ai: number; you_beat_ai: number; ai_beat_you: number; leader: 'you' | 'ai' | 'level' };
  badges: { slug: string; name: string; description: string; icon: string; awarded_at: string | null }[];
  unseen: GamePick[];
  recent: GamePick[];
  pending: GamePick[];
  /** this week's banker pick (double points), if one is set */
  banker?: GamePick | null;
  seasons?: SeasonRecord[];
  /** probability picks against the AI, by Brier score (lower is better) */
  probability?: { matches: number; you: number | null; ai: number | null; better: number; worse: number; leader: 'you' | 'ai' | 'level' | 'none' };
  specials?: SpecialPick[];
  recap?: SeasonRecap;
  week_report?: WeekReport;
};
export type WeekReport = {
  week: string;
  current: boolean;
  points: number;
  picks: number;
  correct: number;
  exact: number;
  vs_ai: { matches: number; you: number; ai: number };
  banker: { match: string; won: boolean; points: number } | null;
};
type SpecialBase = { id: string; name: string; start: string; status: 'pending' | 'won' | 'lost' | 'void'; points: number; created_at: string; settled_at: string | null };
export type SpecialPick =
  | (SpecialBase & { kind: 'f1'; podium: [string, string, string]; result: [string, string, string] | null })
  | (SpecialBase & { kind: 'tennis'; tour: 'atp' | 'wta'; players: [string, string]; winner: 0 | 1; sets: number; bestOf: 3 | 5; result: { winner: 0 | 1; sets: number } | null });
export type SeasonRecap = {
  season: string;
  points: number;
  picks: number;
  correct: number;
  accuracy: number | null;
  exact: number;
  longest_streak: number;
  best_pick: { match: string; kickoff: string; pick: Outcome; home: string; away: string; final_score: [number, number] | null; points: number; ai_chance: number | null; against_ai: boolean } | null;
  best_team: { name: string; code: string; color: string; logo: string | null; picks: number; correct: number } | null;
  vs_ai: { matches: number; you: number; ai: number };
  probability: NonNullable<GameSummary['probability']>;
  bankers: { played: number; won: number };
  other_sports: { picks: number; points: number };
};
export type SeasonRecord = { season: string; current: boolean; points: number; picks: number; correct: number; accuracy: number | null; exact: number; best_streak: number; bankers: number; bankers_won: number };

// ------------------------------------------------------------------ private leagues
export type LeagueCard = { id: string; name: string; avatar: string; points: number; week: number; wk: string; correct: number; settled: number; streak: number; at: number; pw?: number; pwk?: string; sv?: number; svb?: number };
export type LeagueAward = { key: 'sharpshooter' | 'climber' | 'streak' | 'survivor'; emoji: string; title: string; winners: { id: string; name: string; avatar: string }[]; detail: string };
export type LeagueRow = LeagueCard & { rank: number; score: number };
export type PrivateLeague = { code: string; name: string; created_at: string; live?: boolean; synced_at?: number | null; members: LeagueRow[]; week_table: LeagueRow[]; my_rank: number | null; awards?: { last_week: { week: string; items: LeagueAward[] }; this_week: { week: string; items: LeagueAward[] } } };
export type PrivateLeagues = { me: LeagueCard; week: string; live?: { available: boolean; active: boolean }; leagues: PrivateLeague[] };

// ------------------------------------------------------------------ Survivor (data/survivor.ts)
export type SvTeam = { id: string; name: string; code: string; color: string; logo: string | null };
export type SvPick = {
  week: string; matchId: string; league: string; kickoff: string; side: 'home' | 'away'; team: SvTeam; opponent: SvTeam;
  prob: number | null; status: 'pending' | 'won' | 'lost' | 'void'; score: [number, number] | null; made_at: string;
};
export type SvEnd = { week: string; reason: 'lost' | 'draw' | 'missed' };
export type SvRunSummary = {
  id: string; started: string; alive: boolean; weeks: number; ai_weeks: number; ai_alive: boolean; ended: SvEnd | null; ai_ended: SvEnd | null;
  verdict: 'you' | 'ai' | 'level' | null;
};
export type SurvivorSummary = {
  consented: boolean;
  week: string;
  week_ends: string;
  alive: boolean;
  run: (SvRunSummary & { picks: SvPick[]; ai: SvPick[] }) | null;
  this_week: SvPick | null;
  ai_this_week: SvPick | null;
  used: string[];
  best: number;
  runs: number;
  beat_ai: number;
  lost_to_ai: number;
  history: SvRunSummary[];
};
export type SurvivorOption = MatchCard & { chance: { home: number; away: number } | null; used: { home: string | null; away: string | null } };
export type SurvivorOptions = { week: string; week_ends: string; items: SurvivorOption[]; leagues: { slug: string; short_name: string; n: number }[] };

/** A season the competition has (ESPN's year: 2025 is 2025/26). */
export type SeasonChoice = { year: number; label: string; start: string; end: string; has_table: boolean };
export type LeagueSeasons = { current: number | null; seasons: SeasonChoice[] };
