const Filter = require('bad-words');

// ── Filipino bad words list ───────────────────────────────────────────────────
const FILIPINO_BAD_WORDS = [
  "amputa","animal ka","bilat","binibrocha","bobo","bogo","boto","brocha",
  "burat","bwesit","bwisit","demonyo ka","engot","etits","gaga","gagi","gago",
  "habal","hayop ka","hayup","hinampak","hinayupak","hindot","hindutan","hudas",
  "iniyot","inutel","inutil","iyot","kagaguhan","kagang","kantot","kantotan",
  "kantut","kantutan","kaululan","kayat","kiki","kikinginamo","kingina","kupal",
  "leche","leching","lechugas","lintik","nakakaburat","nimal","ogag","olok",
  "pakingshet","pakshet","pakyu","pesteng yawa","poke","poki","pokpok","poyet",
  "pu'keng","pucha","puchanggala","puchangina","puke","puki","pukinangina",
  "puking","punyeta","puta","putang","putang ina","putangina","putanginamo",
  "putaragis","putragis","puyet","ratbu","shunga","sira ulo","siraulo","suso",
  "susu","tae","taena","tamod","tanga","tangina","taragis","tarantado","tete",
  "teti","timang","tinil","tite","titi","tungaw","ulol","ulul","ungas"
];

// Initialize bad-words filter (handles English by default)
const filter = new Filter();

// Add Filipino bad words to the filter
filter.addWords(...FILIPINO_BAD_WORDS);

// Sort Filipino list by length desc so multi-word phrases match first
const SORTED_FILIPINO = [...FILIPINO_BAD_WORDS].sort((a, b) => b.length - a.length);

/**
 * Returns true if text contains any bad word (English or Filipino)
 */
function containsBadWord(text) {
  if (!text) return false;
  // Check via bad-words package (English + added Filipino)
  try {
    if (filter.isProfane(text)) return true;
  } catch { /* bad-words throws on some edge cases */ }

  // Secondary check: manual scan for multi-word Filipino phrases
  // (bad-words splits by spaces so "putang ina" may not be caught as one phrase)
  const lower = text.toLowerCase();
  return SORTED_FILIPINO.some(word => lower.includes(word.toLowerCase()));
}

/**
 * Replaces bad words with asterisks
 */
function censorText(text) {
  if (!text) return text;
  let result = text;

  // First pass: bad-words package (English + single-word Filipino)
  try {
    result = filter.clean(result);
  } catch { /* ignore */ }

  // Second pass: multi-word Filipino phrases
  SORTED_FILIPINO.forEach(word => {
    const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex   = new RegExp(escaped, 'gi');
    result = result.replace(regex, '*'.repeat(word.length));
  });

  return result;
}

module.exports = { containsBadWord, censorText, filter };
