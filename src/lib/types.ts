// API javoblari uchun turlar (JSON'da sanalar satr ko'rinishida keladi).
import type { CsTier, LeagueCode } from "./format";

export type Settings = {
  leagues: LeagueCode[];
  favorites: number[];
  notifySoon: boolean;
  notifyStart: boolean;
  notifyEnd: boolean;
  onlyFavorites: boolean;
  /** CS2: kuzatiladigan turnir darajalari (bo'sh — o'chirilgan). */
  csTiers: CsTier[];
  csFavorites: number[];
  /** CS2: har bir xarita tugaganda natija. */
  csNotifyMaps: boolean;
  /** CS2: xarita boshlanganda (2-xaritadan). */
  csNotifyMapStart: boolean;
  /** Yangiliklar: futbol (sports.uz) va CS2 (dust2.us, tarjima). */
  newsFootball: boolean;
  newsCs: boolean;
  newsChess: boolean;
  /** Shaxmat: tur natijalari va o'zbek shaxmatchilari partiyalari. */
  chessRounds: boolean;
  chessUzb: boolean;
  /** MMA: turnirlar (1 soat oldin, natijalar) va UFC'da har bir jang natijasi. */
  mmaUfc: boolean;
  mmaPfl: boolean;
  mmaBoxing: boolean;
  mmaOctagon: boolean;
  mmaFights: boolean;
  /** Tarjima kinolar: kino va multfilmlar, seriallar. */
  movieFilms: boolean;
  movieSerials: boolean;
  /** YouTube: kanallarning Shorts videolari ham. */
  youtubeShorts: boolean;
};

export type Me = {
  user: { fullName: string | null; username: string | null };
  /** Bot orqali xabar yuborila oladimi. */
  botReady: boolean;
  /** football-data.org kaliti sozlanganmi. */
  dataReady: boolean;
  /** PandaScore (CS2) kaliti sozlanganmi. */
  csReady: boolean;
  settings: Settings;
};

/** country — davlat nomi ("Portugal"), bayroq uchun. */
export type MatchTeam = { id: number | null; name: string; crest: string | null; country: string | null };

export type Match = {
  id: number;
  league: LeagueCode;
  matchday: number | null;
  kickoff: string;
  status: string;
  home: MatchTeam;
  away: MatchTeam;
  homeScore: number | null;
  awayScore: number | null;
};

export type MatchEventKind = "goal" | "own-goal" | "penalty" | "missed-penalty" | "yellow" | "red";

/** O'yin voqeasi (gol, kartochka); score — goldan keyingi hisob (aniq bo'lsa). */
export type MatchEvent = {
  minute: string;
  home: boolean;
  kind: MatchEventKind;
  player: string;
  assist: string | null;
  score: string | null;
};

/** homeShare — uy jamoasi ulushi (0–1), chiziq uchun. */
export type MatchStatRow = { label: string; home: string; away: string; homeShare: number };

export type MatchPlayerRating = {
  name: string;
  rating: number;
  minutes: number | null;
  substitute: boolean;
  goals: number;
  assists: number;
};

type ScorePair = { home: number | null; away: number | null };

/** Tugagan o'yin tafsilotlari (API-Football). */
export type MatchDetailsView = {
  halfTime: ScorePair | null;
  penalties: ScorePair | null;
  events: MatchEvent[];
  stats: MatchStatRow[];
  ratings: { home: MatchPlayerRating[]; away: MatchPlayerRating[] };
  best: { name: string; team: string; rating: number } | null;
};

export type MatchView = Match & {
  details: MatchDetailsView | null;
  /** API-Football kaliti sozlanganmi (statistika shundan). */
  detailsEnabled: boolean;
};

export type StandingRow = {
  position: number;
  teamId: number;
  name: string;
  shortName: string;
  tla: string | null;
  crest: string | null;
  played: number;
  won: number;
  draw: number;
  lost: number;
  goalsFor: number;
  goalsAgainst: number;
  points: number;
  form: string | null;
  /** Guruh (AFC: "Sharq zonasi"); bitta jadvalda — null. */
  group?: string | null;
};

export type Team = { id: number; name: string; shortName: string; crest: string | null; league: LeagueCode | null };

/** GK — darvozabon, DF — himoyachi, MF — yarim himoyachi, FW — hujumchi. */
export type PlayerPosition = "GK" | "DF" | "MF" | "FW";

export type SquadPlayer = {
  name: string;
  position: PlayerPosition | null;
  number: number | null;
  age: number | null;
  /** Fuqaroligi (inglizcha nomi) — bayroq uchun. */
  nationality: string | null;
};

/** Jamoa o'yini uning nuqtai nazaridan: raqib, urilgan va o'tkazib yuborilgan gollar. */
export type TeamGame = {
  id: string;
  kickoff: string;
  /** "Premyer-liga", "O'rtoqlik o'yini". */
  competition: string | null;
  home: boolean;
  opponent: { id: number | null; name: string; crest: string | null };
  goalsFor: number | null;
  goalsAgainst: number | null;
  /** G'alaba / durang / mag'lubiyat (penaltilar bilan); hali o'ynalmagan — null. */
  result: "W" | "D" | "L" | null;
};

export type TeamProfile = {
  team: {
    id: number;
    name: string;
    shortName: string;
    crest: string | null;
    country: string | null;
    founded: number | null;
    venue: string | null;
    colors: string | null;
    website: string | null;
    coach: { name: string; nationality: string | null } | null;
    /** Joriy turnirlar nomlari. */
    competitions: string[];
  };
  /** Jadvaldagi o'rni (milliy chempionat yoki ESPN turniri). */
  standing: { league: LeagueCode; position: number; points: number; played: number; group: string | null } | null;
  squad: SquadPlayer[];
  /** So'nggi tugagan o'yinlar, yangisi birinchi. */
  recent: TeamGame[];
  upcoming: TeamGame[];
  fetchedAt: string;
};

// ---- CS2 ----------------------------------------------------------------------

export type CsTeamRef = {
  id: number | null;
  name: string;
  acronym: string | null;
  logo: string | null;
  /** Davlat (ISO kod: "UA", "DK") — bayroq uchun. */
  location: string | null;
};

export type CsGame = {
  position: number;
  status: string;
  winnerId: number | null;
  map: string | null;
  /** Raundlar [1-jamoa, 2-jamoa] — faqat o'yin sahifasida (bo3.gg'dan). */
  rounds?: [number, number] | null;
};

export type CsMatch = {
  id: number;
  tournamentId: number;
  /** "IEM Cologne 2026". */
  event: string;
  /** Turnir bosqichi: "Playoffs", "Group A". */
  tournament: string;
  tier: CsTier | null;
  /** "Grand final", "Upper bracket semifinal 1". */
  stage: string | null;
  bestOf: number;
  kickoff: string;
  status: string;
  team1: CsTeamRef;
  team2: CsTeamRef;
  /** Yutilgan xaritalar. */
  score1: number | null;
  score2: number | null;
  winnerId: number | null;
  games: CsGame[];
  stream: string | null;
};

export type CsTournament = {
  id: number;
  name: string;
  event: string;
  tier: CsTier | null;
  beginAt: string | null;
  endAt: string | null;
  prizepool: string | null;
  region: string | null;
  winnerId: number | null;
  logo: string | null;
};

export type CsStandingRow = {
  rank: number;
  team: CsTeamRef;
  /** Pley-off jadvalida g'alaba/mag'lubiyat soni bo'lmaydi. */
  wins: number | null;
  losses: number | null;
  mapWins: number | null;
  mapLosses: number | null;
};

export type CsTournamentDetails = {
  tournament: CsTournament;
  standings: CsStandingRow[];
  matches: CsMatch[];
  fetchedAt: string;
};

export type CsTeamStats = {
  team: CsTeamRef & { location: string | null };
  played: number;
  wins: number;
  losses: number;
  mapsWon: number;
  mapsLost: number;
  /** So'nggi 5 ta o'yin, yangisi birinchi. */
  form: ("W" | "L")[];
  streak: { win: boolean; count: number } | null;
  /** Xaritalar bo'yicha (PandaScore xarita nomini bergan bo'lsa). */
  maps: { name: string; played: number; won: number }[];
  recent: CsMatch[];
  upcoming: CsMatch[];
  fetchedAt: string;
};

// ---- Shaxmat (Lichess) ----------------------------------------------------------

export type ChessPlayer = { name: string; title?: string; rating?: number; fed?: string };

export type ChessRound = {
  id: string;
  name: string;
  url: string;
  startsAt?: number;
  finishedAt?: number;
  finished?: boolean;
  ongoing?: boolean;
};

export type ChessTourSummary = {
  id: string;
  name: string;
  tier: number | null;
  dates: number[];
  /** O'zbek shaxmatchisi qatnashadimi. */
  uzb: boolean;
  round: ChessRound | null;
};

export type ChessStanding = ChessPlayer & { played?: number; score?: number; rank?: number };

export type ChessTourDetails = {
  tour: {
    id: string;
    name: string;
    url: string;
    dates: number[];
    info: { format?: string; location?: string; tc?: string; players?: string };
  };
  rounds: ChessRound[];
  standings: ChessStanding[];
};

/** status: "*" — davom etmoqda, "1-0", "0-1", "½-½". */
export type ChessGame = { id: string; players: [ChessPlayer, ChessPlayer]; status: string };

// ---- MMA (UFC — ESPN, Octagon — octagonleague.com) ------------------------------

export type MmaPromo = "ufc" | "pfl" | "octagon" | "boxing";

/** pre — hali boshlanmagan, live — davom etmoqda, done — tugagan. */
export type MmaStatus = "pre" | "live" | "done";

export type MmaFighter = { name: string; country: string | null; record: string | null };

export type MmaFight = {
  id: string;
  /** main — asosiy kard, prelims — dastlabki janglar. */
  card: "main" | "prelims";
  weight: string | null;
  /** "Titul uchun jang" (Octagon). */
  title: string | null;
  status: MmaStatus;
  fighters: [MmaFighter, MmaFighter];
  /** G'olib (0 yoki 1); durang yoki natijasiz — null. */
  winner: 0 | 1 | null;
  /** "KO/TKO (Punches)", "SUB", "Hakamlar qarori", "Durang". */
  method: string | null;
  round: number | null;
  /** Raund ichidagi vaqt: "4:54". */
  time: string | null;
};

export type MmaEventSummary = {
  /** "ufc-600061267", "oct-octagon-92-". */
  id: string;
  promo: MmaPromo;
  /** "UFC 334", "OCTAGON 92". */
  name: string;
  /** Asosiy jang: "Gane vs. Hokit". */
  headline: string | null;
  /** Boshlanish (UFC — asosiy kard), ms. */
  date: number;
  status: MmaStatus;
};

export type MmaEvent = MmaEventSummary & {
  location: string | null;
  url: string;
  stream: string | null;
  /** Asosiy jang birinchi. */
  fights: MmaFight[];
};

/** Tarjima kino: bir xil kino bir nechta saytda bo'lsa — bitta yozuv, har sayt uchun havola. */
export type MovieItem = {
  key: string;
  title: string;
  year: number | null;
  kind: "film" | "serial" | "cartoon";
  summary: string | null;
  poster: string | null;
  /** Birinchi chiqqan sayt vaqti (ISO). */
  publishedAt: string;
  sources: { source: string; link: string }[];
};

/** Mini App'da qo'shilgan YouTube kanal. */
export type YoutubeChannelItem = {
  id: string;
  title: string;
  avatar: string | null;
};
