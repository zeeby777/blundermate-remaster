// Zero-dependency nickname profanity and hate/slur filter shared by client & server.

const CONFUSABLES = {
  "\u0430": "a", // Cyrillic а
  "\u0435": "e", // Cyrillic е
  "\u0451": "e", // Cyrillic ё
  "\u043e": "o", // Cyrillic о
  "\u0440": "p", // Cyrillic р
  "\u0441": "c", // Cyrillic с
  "\u0445": "x", // Cyrillic х
  "\u0443": "y", // Cyrillic у
  "\u0456": "i", // Cyrillic і
  "\u043a": "k", // Cyrillic к
  "\u043d": "h", // Cyrillic н
  "\u0432": "b", // Cyrillic в
  "\u043c": "m", // Cyrillic м
  "\u0442": "t", // Cyrillic т
  "\u03b1": "a", // Greek α
  "\u03b5": "e", // Greek ε
  "\u03bf": "o", // Greek ο
  "\u03c1": "p", // Greek ρ
  "\u03ba": "k", // Greek κ
  "\u03b9": "i", // Greek ι
};

const LEET_MAP = {
  "0": "o",
  "1": "i",
  "3": "e",
  "4": "a",
  "5": "s",
  "6": "g",
  "7": "t",
  "8": "b",
  "9": "g",
  "@": "a",
  "$": "s",
  "!": "i",
  "+": "t",
  "|": "i",
};

// Benign substrings that happen to contain a blocked fragment (e.g. "Scunthorpe").
const ALLOWLIST_SUBSTRINGS = ["scunthorpe", "penistone", "cockburn"];

// Strong profanity, sexual explicitness, and racial/ethnic/hate slurs safe for
// substring matching inside compacted text without breaking normal words/names.
const SUBSTRING_BANNED = [
  "fuck",
  "fck",
  "fuq",
  "phuck",
  "shit",
  "sh1t",
  "bitch",
  "b1tch",
  "biatch",
  "cunt",
  "kunt",
  "whore",
  "slut",
  "asshole",
  "dumbass",
  "jackass",
  "fatass",
  "smartass",
  "motherfuck",
  "cocksuck",
  "dickhead",
  "bastard",
  "wanker",
  "tosser",
  "dipshit",
  "bullshit",
  "horseshit",
  "apeshit",
  "nigg",
  "n1gg",
  "niglet",
  "sandnigger",
  "porchmonkey",
  "cottonpicker",
  "jigaboo",
  "kike",
  "chink",
  "gook",
  "wetback",
  "beaner",
  "spick",
  "raghead",
  "towelhead",
  "cameljockey",
  "zipperhead",
  "coonass",
  "darkie",
  "faggot",
  "fagot",
  "faggit",
  "shemale",
  "tranny",
  "retard",
  "rapist",
  "pedophil",
  "paedophil",
  "molest",
  "incest",
  "bestialit",
  "blowjob",
  "handjob",
  "rimjob",
  "cumshot",
  "bukkake",
  "jizz",
  "dildo",
  "porn",
  "hentai",
  "hitler",
  "nazi",
  "swastika",
  "heilhitler",
  "siegheil",
  "whitepower",
  "klux",
].filter(Boolean);

// Words checked only on token boundaries (split on punctuation, spaces, digits,
// camelCase) so substrings inside benign words ("Night", "Passant", "Montenegro",
// "Pakistan", "Nigeria", "Peacock", "Spice", "Grape", "Fukushima") are allowed.
const TOKEN_BANNED = new Set([
  "ass",
  "asses",
  "fag",
  "fags",
  "fuk",
  "fuker",
  "fuking",
  "fu",
  "stfu",
  "gtfo",
  "cock",
  "cocks",
  "dick",
  "dicks",
  "dix",
  "pussy",
  "pussies",
  "cum",
  "cums",
  "cumming",
  "tit",
  "tits",
  "titty",
  "titties",
  "boob",
  "boobs",
  "anal",
  "anus",
  "rape",
  "raped",
  "rapes",
  "raping",
  "sex",
  "sexy",
  "thot",
  "hoe",
  "hoes",
  "prick",
  "piss",
  "crap",
  "twat",
  "twats",
  "nig",
  "nigs",
  "niga",
  "nigas",
  "negro",
  "negros",
  "negroes",
  "negra",
  "spic",
  "spics",
  "coon",
  "coons",
  "paki",
  "pakis",
  "jap",
  "japs",
  "yid",
  "yids",
  "heeb",
  "dyke",
  "dykes",
  "kyke",
  "kkk",
]);

function normalizeText(input) {
  let out = String(input ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .toLowerCase();

  let mapped = "";
  for (const ch of out) {
    mapped += CONFUSABLES[ch] ?? ch;
  }
  return mapped;
}

function applyLeet(str) {
  let out = "";
  for (const ch of str) {
    out += LEET_MAP[ch] ?? ch;
  }
  return out;
}

function collapseRuns(str, maxRun) {
  let out = "";
  let prev = "";
  let count = 0;
  for (const ch of str) {
    if (ch === prev) {
      count += 1;
      if (count <= maxRun) out += ch;
    } else {
      prev = ch;
      count = 1;
      out += ch;
    }
  }
  return out;
}

function splitCamelAndSeparators(raw) {
  return String(raw ?? "")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2");
}

function checkCompactSubstrings(compactAlpha) {
  let cleaned = compactAlpha;
  for (const safe of ALLOWLIST_SUBSTRINGS) {
    if (cleaned.includes(safe)) {
      cleaned = cleaned.split(safe).join("");
    }
  }
  const squeeze2 = collapseRuns(cleaned, 2);
  const squeeze1 = collapseRuns(cleaned, 1);

  for (const term of SUBSTRING_BANNED) {
    if (cleaned.includes(term) || squeeze2.includes(term)) {
      return true;
    }
    // Single-letter squeeze catches "fuuuuck" -> "fuk" (checked for 4+ char terms
    // without natural double letters like "nigg"/"faggot").
    if (
      term.length >= 4 &&
      !/(.)\1/.test(term) &&
      squeeze1.includes(term)
    ) {
      return true;
    }
  }

  // Explicitly catch double-g slurs squeezed to 1 g only when followed by a/e/o/u
  // (so "niga"/"nigerian" isn't false-flagged while "n1gg4" -> squeeze2 catches "nigg").
  if (/(nigg|fagg|fagot)/.test(squeeze2)) {
    return true;
  }
  return false;
}

export function containsProfanity(raw) {
  const input = String(raw ?? "").trim();
  if (!input) return false;

  const normalized = normalizeText(input);
  const leetNormalized = applyLeet(normalized);

  // 1. Compact check: catches "f.u.c.k", "n_i_g_g_e_r", "n1gg4", "f u c k"
  const compactRaw = normalized.replace(/[^a-z]/g, "");
  const compactLeet = leetNormalized.replace(/[^a-z]/g, "");
  if (checkCompactSubstrings(compactRaw) || checkCompactSubstrings(compactLeet)) {
    return true;
  }

  // 2. Token check: catches standalone/separated short words without Scunthorpe collisions
  const splitSource = normalizeText(splitCamelAndSeparators(input));
  const rawTokens = splitSource.split(/[^a-z0-9@$!+|]+/).filter(Boolean);
  const alphaTokens = splitSource.split(/[^a-z]+/).filter(Boolean);

  for (const tok of alphaTokens) {
    if (
      TOKEN_BANNED.has(tok) ||
      TOKEN_BANNED.has(collapseRuns(tok, 2)) ||
      TOKEN_BANNED.has(collapseRuns(tok, 1))
    ) {
      return true;
    }
  }

  for (const tok of rawTokens) {
    const candidates = [
      tok.replace(/[^a-z]/g, ""),
      applyLeet(tok).replace(/[^a-z]/g, ""),
    ];
    for (const cand of candidates) {
      if (!cand) continue;
      if (
        TOKEN_BANNED.has(cand) ||
        TOKEN_BANNED.has(collapseRuns(cand, 2)) ||
        TOKEN_BANNED.has(collapseRuns(cand, 1))
      ) {
        return true;
      }
    }
  }

  return false;
}

export function sanitizeNickname(raw, fallback = "Anonymous") {
  const clean = String(raw ?? "").trim().slice(0, 18);
  if (!clean || containsProfanity(clean)) {
    return fallback;
  }
  return clean;
}
