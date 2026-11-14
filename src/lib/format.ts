// Brauzer va server uchun umumiy yordamchi funksiyalar.
// Barcha sanalar O'zbekiston vaqtida (UTC+5, yozgi vaqt yo'q) ko'rsatiladi.

export const TZ_OFFSET_MS = 5 * 60 * 60 * 1000;
export const DAY_MS = 86_400_000;

export type LeagueCode = "PL" | "PD" | "SA" | "BL1" | "FL1" | "CL" | "EL" | "ECL" | "ACL" | "UNL";

export const LEAGUE_INFO: Record<LeagueCode, { name: string; short: string; flag: string }> = {
  PL: { name: "Premyer-liga", short: "APL", flag: "🏴󠁧󠁢󠁥󠁮󠁧󠁿" },
  PD: { name: "La Liga", short: "La Liga", flag: "🇪🇸" },
  SA: { name: "Seriya A", short: "Seriya A", flag: "🇮🇹" },
  BL1: { name: "Bundesliga", short: "Bundesliga", flag: "🇩🇪" },
  FL1: { name: "Liga 1", short: "Liga 1", flag: "🇫🇷" },
  CL: { name: "Chempionlar ligasi", short: "Chempionlar l.", flag: "🏆" },
  EL: { name: "Yevropa ligasi", short: "Yevropa l.", flag: "🟠" },
  ECL: { name: "Konferensiyalar ligasi", short: "Konferensiya l.", flag: "🟢" },
  ACL: { name: "AFC Chempionlar ligasi", short: "AFC ChL", flag: "🌏" },
  UNL: { name: "Millatlar ligasi", short: "Millatlar l.", flag: "🇪🇺" },
};

export const LEAGUE_CODES = Object.keys(LEAGUE_INFO) as LeagueCode[];

/** Milliy chempionat davlati — klub bayrog'i uchun (Chempionlar ligasida klublar davlati API'dan). */
export const LEAGUE_COUNTRY: Record<LeagueCode, string | null> = {
  PL: "England",
  PD: "Spain",
  SA: "Italy",
  BL1: "Germany",
  FL1: "France",
  CL: null,
  EL: null,
  ECL: null,
  ACL: null,
  UNL: null,
};

export function leagueLabel(code: string): string {
  const info = LEAGUE_INFO[code as LeagueCode];
  return info ? `${info.flag} ${info.name}` : code;
}

export const LIVE_STATUSES = ["IN_PLAY", "PAUSED", "EXTRA_TIME", "PENALTY_SHOOTOUT", "LIVE"];
export const FINISHED_STATUSES = ["FINISHED", "AWARDED"];
export const UPCOMING_STATUSES = ["SCHEDULED", "TIMED"];
/** O'tkazilmaydigan (yoki to'xtatilgan) o'yinlar. */
export const OFF_STATUSES = ["POSTPONED", "CANCELLED", "SUSPENDED"];

export function isLive(status: string) {
  return LIVE_STATUSES.includes(status);
}
export function isFinished(status: string) {
  return FINISHED_STATUSES.includes(status);
}
export function isUpcoming(status: string) {
  return UPCOMING_STATUSES.includes(status);
}

export function statusLabel(status: string): string {
  switch (status) {
    case "PAUSED":
      return "Tanaffus";
    case "EXTRA_TIME":
      return "Qo'shimcha vaqt";
    case "PENALTY_SHOOTOUT":
      return "Penaltilar";
    case "POSTPONED":
      return "Qoldirildi";
    case "CANCELLED":
      return "Bekor qilindi";
    case "SUSPENDED":
      return "To'xtatildi";
    case "AWARDED":
      return "Texnik natija";
    default:
      return isLive(status) ? "Jonli" : isFinished(status) ? "Tugadi" : "";
  }
}

// ---- CS2 (PandaScore) ---------------------------------------------------------

/** Turnir darajasi (PandaScore tier): S — eng nufuzli. */
export type CsTier = "s" | "a" | "b";

export const CS_TIER_INFO: Record<CsTier, { name: string; hint: string }> = {
  s: { name: "S-tier", hint: "Major, IEM, BLAST, ESL Pro League — eng kuchli turnirlar" },
  a: { name: "A-tier", hint: "Yirik xalqaro turnirlar" },
  b: { name: "B-tier", hint: "Ikkinchi darajali turnirlar va saralashlar" },
};

export const CS_TIERS = Object.keys(CS_TIER_INFO) as CsTier[];

export function isCsTier(value: unknown): value is CsTier {
  return (CS_TIERS as unknown[]).includes(value);
}

/** O'tkazilmaydigan (yoki ko'chirilgan) CS2 o'yinlari. */
export const CS_OFF_STATUSES = ["canceled", "postponed"];

export const csIsLive = (status: string) => status === "running";
export const csIsFinished = (status: string) => status === "finished";
export const csIsUpcoming = (status: string) => status === "not_started";

export function csStatusLabel(status: string): string {
  switch (status) {
    case "running":
      return "Jonli";
    case "finished":
      return "Tugadi";
    case "canceled":
      return "Bekor qilindi";
    case "postponed":
      return "Qoldirildi";
    default:
      return "";
  }
}

/** "BO3"; bitta xaritali o'yin — "BO1". */
export const bestOfLabel = (n: number) => `BO${n}`;

const WEEKDAYS = ["Yak", "Dush", "Sesh", "Chor", "Pay", "Jum", "Shan"];

/** Sananing Toshkent vaqtidagi qismlari. */
function parts(value: string | number | Date) {
  const d = new Date(new Date(value).getTime() + TZ_OFFSET_MS);
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
    hour: d.getUTCHours(),
    minute: d.getUTCMinutes(),
    weekday: d.getUTCDay(),
  };
}

const pad = (n: number) => String(n).padStart(2, "0");

export function startOfDay(value: string | number | Date = Date.now()): Date {
  const p = parts(value);
  return new Date(Date.UTC(p.year, p.month - 1, p.day) - TZ_OFFSET_MS);
}

export function addDays(value: Date, days: number): Date {
  return new Date(value.getTime() + days * DAY_MS);
}

export function formatTime(value: string | number | Date): string {
  const p = parts(value);
  return `${pad(p.hour)}:${pad(p.minute)}`;
}

export function formatDate(value: string | number | Date): string {
  const p = parts(value);
  return `${pad(p.day)}.${pad(p.month)}`;
}

/** "Bugun", "Ertaga", "Kecha" yoki "Pay, 29.10". */
export function formatDay(value: string | number | Date): string {
  const diff = Math.round((startOfDay(value).getTime() - startOfDay().getTime()) / DAY_MS);
  if (diff === 0) return "Bugun";
  if (diff === 1) return "Ertaga";
  if (diff === -1) return "Kecha";
  const p = parts(value);
  return `${WEEKDAYS[p.weekday]}, ${pad(p.day)}.${pad(p.month)}`;
}

/** Kun tanlagich uchun qisqa nom: "Bugun" yoki "Pay". */
export function shortDay(value: string | number | Date): string {
  const diff = Math.round((startOfDay(value).getTime() - startOfDay().getTime()) / DAY_MS);
  if (diff === 0) return "Bugun";
  if (diff === 1) return "Ertaga";
  if (diff === -1) return "Kecha";
  return WEEKDAYS[parts(value).weekday];
}

/** Boshlanishgacha qolgan vaqt: "45 daqiqa", "2 soat". */
export function formatLeft(value: string | number | Date): string {
  const min = Math.max(0, Math.round((new Date(value).getTime() - Date.now()) / 60000));
  if (min < 1) return "hozir";
  if (min < 60) return `${min} daqiqa`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} soat ${m} daqiqa` : `${h} soat`;
}

// ---- MMA ----------------------------------------------------------------------

export const MMA_PROMO_INFO = {
  ufc: { name: "UFC", hint: "ESPN — jonli natijalar" },
  pfl: { name: "PFL", hint: "ESPN — jonli natijalar" },
  octagon: { name: "Octagon", hint: "octagonleague.com — natijalar turnirdan keyin" },
  boxing: { name: "Boks", hint: "Boxerbook — titul janglari va 🇺🇿 bokschilar" },
} as const;

const FLAGS: Record<string, string> = {
  uzbekistan: "🇺🇿",
  kazakhstan: "🇰🇿",
  kyrgyzstan: "🇰🇬",
  tajikistan: "🇹🇯",
  turkmenistan: "🇹🇲",
  russia: "🇷🇺",
  azerbaijan: "🇦🇿",
  armenia: "🇦🇲",
  georgia: "🇬🇪",
  ukraine: "🇺🇦",
  belarus: "🇧🇾",
  moldova: "🇲🇩",
  mongolia: "🇲🇳",
  afghanistan: "🇦🇫",
  iran: "🇮🇷",
  "türkiye": "🇹🇷",
  turkey: "🇹🇷",
  usa: "🇺🇸",
  "united states": "🇺🇸",
  canada: "🇨🇦",
  mexico: "🇲🇽",
  brazil: "🇧🇷",
  argentina: "🇦🇷",
  peru: "🇵🇪",
  chile: "🇨🇱",
  colombia: "🇨🇴",
  venezuela: "🇻🇪",
  ecuador: "🇪🇨",
  england: "🏴󠁧󠁢󠁥󠁮󠁧󠁿",
  scotland: "🏴󠁧󠁢󠁳󠁣󠁴󠁿",
  wales: "🏴󠁧󠁢󠁷󠁬󠁳󠁿",
  ireland: "🇮🇪",
  "united kingdom": "🇬🇧",
  france: "🇫🇷",
  germany: "🇩🇪",
  spain: "🇪🇸",
  italy: "🇮🇹",
  poland: "🇵🇱",
  netherlands: "🇳🇱",
  belgium: "🇧🇪",
  sweden: "🇸🇪",
  norway: "🇳🇴",
  denmark: "🇩🇰",
  czechia: "🇨🇿",
  "czech republic": "🇨🇿",
  slovakia: "🇸🇰",
  austria: "🇦🇹",
  switzerland: "🇨🇭",
  serbia: "🇷🇸",
  croatia: "🇭🇷",
  romania: "🇷🇴",
  bulgaria: "🇧🇬",
  australia: "🇦🇺",
  "new zealand": "🇳🇿",
  china: "🇨🇳",
  japan: "🇯🇵",
  "south korea": "🇰🇷",
  korea: "🇰🇷",
  philippines: "🇵🇭",
  thailand: "🇹🇭",
  india: "🇮🇳",
  "south africa": "🇿🇦",
  nigeria: "🇳🇬",
  cameroon: "🇨🇲",
  "united arab emirates": "🇦🇪",
  uae: "🇦🇪",
  israel: "🇮🇱",
  portugal: "🇵🇹",
  greece: "🇬🇷",
  qatar: "🇶🇦",
  oman: "🇴🇲",
  kuwait: "🇰🇼",
  bahrain: "🇧🇭",
  "china pr": "🇨🇳",
  "ir iran": "🇮🇷",
  cyprus: "🇨🇾",
  slovenia: "🇸🇮",
  hungary: "🇭🇺",
  albania: "🇦🇱",
  "bosnia and herzegovina": "🇧🇦",
  "bosnia-herzegovina": "🇧🇦",
  montenegro: "🇲🇪",
  "north macedonia": "🇲🇰",
  kosovo: "🇽🇰",
  "northern ireland": "🇬🇧",
  iceland: "🇮🇸",
  "faroe islands": "🇫🇴",
  finland: "🇫🇮",
  estonia: "🇪🇪",
  latvia: "🇱🇻",
  lithuania: "🇱🇹",
  luxembourg: "🇱🇺",
  malta: "🇲🇹",
  gibraltar: "🇬🇮",
  andorra: "🇦🇩",
  "san marino": "🇸🇲",
  liechtenstein: "🇱🇮",
  cuba: "🇨🇺",
  "dominican republic": "🇩🇴",
  "puerto rico": "🇵🇷",
  uruguay: "🇺🇾",
  paraguay: "🇵🇾",
  bolivia: "🇧🇴",
  jamaica: "🇯🇲",
  egypt: "🇪🇬",
  morocco: "🇲🇦",
  tunisia: "🇹🇳",
  algeria: "🇩🇿",
  senegal: "🇸🇳",
  ghana: "🇬🇭",
  "dr congo": "🇨🇩",
  "congo dr": "🇨🇩",
  angola: "🇦🇴",
  "saudi arabia": "🇸🇦",
  iraq: "🇮🇶",
  syria: "🇸🇾",
  lebanon: "🇱🇧",
  jordan: "🇯🇴",
  dagestan: "🇷🇺",
  chechnya: "🇷🇺",
  indonesia: "🇮🇩",
  vietnam: "🇻🇳",
  taiwan: "🇹🇼",
  "hong kong": "🇭🇰",
  singapore: "🇸🇬",
  malaysia: "🇲🇾",
  pakistan: "🇵🇰",
  bangladesh: "🇧🇩",
  nepal: "🇳🇵",
  fiji: "🇫🇯",
  samoa: "🇼🇸",
  tonga: "🇹🇴",
  "russian federation": "🇷🇺",
  "korea republic": "🇰🇷",
  holland: "🇳🇱",
  "republic of ireland": "🇮🇪",
  "great britain": "🇬🇧",
  uk: "🇬🇧",
};

/** Davlat nomi (inglizcha, istalgan registrda) yoki ISO kodi ("UZ") → bayroq; noma'lum bo'lsa — bo'sh. */
export function countryFlag(country: string | null | undefined): string {
  if (!country) return "";
  return FLAGS[country.trim().toLowerCase()] || flagEmoji(country);
}

/** Davlat nomi yoki kodi ("Uzbekistan", "UZ", "UZB"). */
export const isUzbek = (country: string | null | undefined) =>
  ["uzbekistan", "uz", "uzb"].includes(country?.trim().toLowerCase() ?? "");

const WEIGHTS: [RegExp, string][] = [
  [/наилегч/i, "Flyweight"],
  [/легчайш/i, "Bantamweight"],
  [/полул[её]гк/i, "Featherweight"],
  [/л[её]гк/i, "Lightweight"],
  [/полусредн/i, "Welterweight"],
  [/средн/i, "Middleweight"],
  [/полутяж/i, "Light Heavyweight"],
  [/тяж/i, "Heavyweight"],
  [/минимальн|строу/i, "Strawweight"],
];

/** Vazn toifasi: Octagon'ning ruscha nomlari inglizchaga, "W Strawweight" → "Strawweight (ayollar)". */
export function weightLabel(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const women = /^W\s+|женщ/i.test(raw);
  const name = WEIGHTS.find(([re]) => re.test(raw))?.[1] ?? raw.replace(/^W\s+/, "").replace(/\s*вес$/i, "").trim();
  return women ? `${name} (ayollar)` : name;
}

// ---- Bayroqlar ----------------------------------------------------------------

/** ISO 3166-1 alpha-2 kod ("UZ", "ru") → 🇺🇿; boshqa qiymat — bo'sh. */
export function flagEmoji(code: string | null | undefined): string {
  const c = code?.trim().toUpperCase();
  if (!c || !/^[A-Z]{2}$/.test(c)) return "";
  const iso = c === "UK" ? "GB" : c;
  return String.fromCodePoint(...[...iso].map((ch) => 0x1f1e6 + ch.charCodeAt(0) - 65));
}

const GB_PARTS: Record<string, string> = {
  ENG: "🏴󠁧󠁢󠁥󠁮󠁧󠁿",
  SCO: "🏴󠁧󠁢󠁳󠁣󠁴󠁿",
  WLS: "🏴󠁧󠁢󠁷󠁬󠁳󠁿",
};

// FIDE federatsiya kodlari ISO kodlaridan farq qiladi (GER, NED, SUI, IRI…).
const FIDE_ISO: Record<string, string> = {
  AFG: "AF", ALB: "AL", ALG: "DZ", AND: "AD", ANG: "AO", ARG: "AR", ARM: "AM", AUS: "AU", AUT: "AT",
  AZE: "AZ", BAN: "BD", BAR: "BB", BEL: "BE", BIH: "BA", BLR: "BY", BOL: "BO", BOT: "BW", BRA: "BR",
  BRN: "BH", BUL: "BG", CAM: "KH", CAN: "CA", CHI: "CL", CHN: "CN", COL: "CO", CRC: "CR", CRO: "HR",
  CUB: "CU", CYP: "CY", CZE: "CZ", DEN: "DK", DOM: "DO", ECU: "EC", EGY: "EG", ESP: "ES", EST: "EE",
  ETH: "ET", FAI: "FO", FIN: "FI", FRA: "FR", GEO: "GE", GER: "DE", GHA: "GH", GRE: "GR", GUA: "GT",
  HKG: "HK", HUN: "HU", INA: "ID", IND: "IN", IRI: "IR", IRL: "IE", IRQ: "IQ", ISL: "IS", ISR: "IL",
  ITA: "IT", JAM: "JM", JOR: "JO", JPN: "JP", KAZ: "KZ", KEN: "KE", KGZ: "KG", KOR: "KR", KOS: "XK",
  KSA: "SA", KUW: "KW", LAO: "LA", LAT: "LV", LBA: "LY", LBN: "LB", LIE: "LI", LTU: "LT", LUX: "LU",
  MAR: "MA", MAS: "MY", MDA: "MD", MEX: "MX", MGL: "MN", MKD: "MK", MLT: "MT", MNC: "MC", MNE: "ME",
  MYA: "MM", NED: "NL", NEP: "NP", NGR: "NG", NOR: "NO", NZL: "NZ", OMA: "OM", PAK: "PK", PAN: "PA",
  PAR: "PY", PER: "PE", PHI: "PH", PLE: "PS", POL: "PL", POR: "PT", PUR: "PR", QAT: "QA", ROU: "RO",
  RSA: "ZA", RUS: "RU", SGP: "SG", SLO: "SI", SMR: "SM", SRB: "RS", SRI: "LK", SUD: "SD", SUI: "CH",
  SVK: "SK", SWE: "SE", SYR: "SY", TJK: "TJ", TKM: "TM", TPE: "TW", TTO: "TT", TUN: "TN", TUR: "TR",
  UAE: "AE", UGA: "UG", UKR: "UA", URU: "UY", USA: "US", UZB: "UZ", VEN: "VE", VIE: "VN", YEM: "YE",
  ZAM: "ZM", ZIM: "ZW",
};

/** FIDE federatsiyasi ("GER") → 🇩🇪; noma'lum (masalan "FID") — bo'sh. */
export function fedFlag(fed: string | null | undefined): string {
  if (!fed) return "";
  return GB_PARTS[fed] ?? flagEmoji(FIDE_ISO[fed]);
}
