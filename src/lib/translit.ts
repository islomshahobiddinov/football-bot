// O'zbek kirill yozuvidan lotin yozuviga (1995-yilgi imlo qoidalari bo'yicha).

const MAP: Record<string, string> = {
  а: "a", б: "b", в: "v", г: "g", д: "d", ё: "yo", ж: "j", з: "z", и: "i", й: "y", к: "k", л: "l",
  м: "m", н: "n", о: "o", п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f", х: "x", ч: "ch", ш: "sh",
  щ: "sh", ъ: "ʼ", ы: "i", ь: "", э: "e", ю: "yu", я: "ya", ў: "oʻ", қ: "q", ғ: "gʻ", ҳ: "h",
};

const VOWELS = "аеёиоуэюяўАЕЁИОУЭЮЯЎ";
const isUpper = (ch: string) => ch !== ch.toLowerCase();
const isLetter = (ch: string | undefined) => !!ch && ch.toLowerCase() !== ch.toUpperCase();

/** Katta harf: "Ч" → "Ch", lekin butun so'z katta bo'lsa ("ЧЕМПИОН") → "CH". */
function capital(latin: string, next: string | undefined) {
  if (latin.length < 2) return latin.toUpperCase();
  const wordUpper = next !== undefined && isLetter(next) && isUpper(next);
  return wordUpper ? latin.toUpperCase() : latin[0].toUpperCase() + latin.slice(1);
}

export function cyrillicToLatin(text: string): string {
  let out = "";
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const lower = ch.toLowerCase();
    const prev = text[i - 1];
    let latin: string | undefined;
    if (lower === "е") {
      // So'z boshida, unli yoki ъ/ь dan keyin — "ye": "Европа" → "Yevropa", "поезд" → "poyezd".
      latin = !isLetter(prev) || VOWELS.includes(prev) || "ъьЪЬ".includes(prev) ? "ye" : "e";
    } else if (lower === "ц") {
      // So'z boshida va undoshdan keyin — "s" ("цирк" → "sirk"), unlidan keyin — "ts" ("Ницца" → "Nitssa").
      latin = isLetter(prev) && VOWELS.includes(prev) ? "ts" : "s";
    } else {
      latin = MAP[lower];
    }
    if (latin === undefined) {
      out += ch;
      continue;
    }
    out += isUpper(ch) ? capital(latin, text[i + 1]) : latin;
  }
  return out;
}
