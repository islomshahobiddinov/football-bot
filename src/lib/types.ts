// API javoblari uchun turlar (JSON'da sanalar satr ko'rinishida keladi).
import type { LeagueCode } from "./format";

export type Settings = {
  leagues: LeagueCode[];
  favorites: number[];
  notifySoon: boolean;
  notifyStart: boolean;
  notifyEnd: boolean;
  onlyFavorites: boolean;
};

export type Me = {
  user: { fullName: string | null; username: string | null };
  /** Bot orqali xabar yuborila oladimi. */
  botReady: boolean;
  /** football-data.org kaliti sozlanganmi. */
  dataReady: boolean;
  settings: Settings;
};

export type MatchTeam = { id: number | null; name: string; crest: string | null };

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
};

export type Team = { id: number; name: string; shortName: string; crest: string | null; league: LeagueCode | null };
