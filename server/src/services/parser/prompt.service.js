"use strict";

/**
 * Visual Prompt Service
 *
 * Converts narrative scene text into precise, stock-photo-friendly search queries.
 * Runs entirely locally — zero API calls, zero cost, zero latency.
 *
 * Strategy:
 *   1. Detect the topic domain (finance, history, nature, war, etc.)
 *   2. Extract the most visually searchable nouns from that domain
 *   3. Pair with relevant adjectives
 *   4. Append a domain-appropriate style qualifier
 *
 * This replaces the previous Anthropic API approach which cost credits
 * and added ~1s latency per scene with a WARN on every call.
 */

// ─── Domain Definitions ──────────────────────────────────────────────────────
// Each domain has:
//   triggers  — words that signal this domain is active
//   nouns     — concrete, photographable subjects from this domain
//   adjectives — visual modifiers that improve search quality
//   qualifier  — appended to every query for style consistency

const DOMAINS = [
  {
    name: "football",
    triggers: new Set([
      "football",
      "soccer",
      "goal",
      "goals",
      "match",
      "club",
      "team",
      "player",
      "manager",
      "coach",
      "stadium",
      "league",
      "cup",
      "championship",
      "tournament",
      "premier",
      "champions",
      "fifa",
      "uefa",
      "arsenal",
      "liverpool",
      "united",
      "barcelona",
      "madrid",
      "juventus",
      "bundesliga",
      "serie",
      "transfer",
      "tactic",
      "formation",
      "penalty",
      "final",
      "trophy",
      "title",
      "season",
      "relegation",
      "promotion",
      "derby",
      "rivalry",
      "winger",
      "striker",
      "defender",
      "goalkeeper",
      "midfielder",
      "ronaldo",
      "messi",
      "pelé",
    ]),
    nouns: [
      "football stadium aerial view",
      "soccer crowd celebration",
      "football trophy ceremony",
      "stadium empty seats",
      "football training session",
      "stadium floodlights night",
      "football fans scarves",
      "old football photograph vintage",
      "football pitch green aerial",
      "newspaper sports headline",
      "football boot grass",
      "stadium construction workers",
      "football manager touchline",
      "crowd atmosphere match",
      "trophy cabinet silverware",
    ],
    adjectives: ["dramatic", "vintage", "atmospheric", "packed", "historic"],
    qualifier: "football",
  },
  {
    name: "finance",
    triggers: new Set([
      "stock",
      "stocks",
      "market",
      "markets",
      "invest",
      "investor",
      "investors",
      "investment",
      "portfolio",
      "shares",
      "equity",
      "capital",
      "fund",
      "funds",
      "profit",
      "loss",
      "revenue",
      "earnings",
      "dividend",
      "wealth",
      "rich",
      "money",
      "dollar",
      "dollars",
      "billion",
      "million",
      "trillion",
      "wall street",
      "nasdaq",
      "nyse",
      "trading",
      "trader",
      "broker",
      "berkshire",
      "hathaway",
      "buffett",
      "munger",
      "hedge",
      "bonds",
      "recession",
      "inflation",
      "economy",
      "economic",
      "financial",
      "bank",
      "banking",
      "interest",
      "rate",
      "rates",
      "price",
      "crash",
      "bubble",
    ]),
    nouns: [
      "stock market",
      "trading floor",
      "financial charts",
      "wall street",
      "money bills",
      "gold bars",
      "skyscraper office",
      "business meeting",
      "stock ticker",
      "investment graph",
      "bank vault",
      "coins currency",
      "newspaper financial",
      "boardroom",
      "corporate office",
    ],
    adjectives: ["rising", "falling", "dramatic", "modern", "crowded"],
    qualifier: "finance",
  },
  {
    name: "biography",
    triggers: new Set([
      "born",
      "childhood",
      "father",
      "mother",
      "family",
      "grew",
      "young",
      "life",
      "career",
      "legacy",
      "story",
      "journey",
      "dream",
      "ambition",
      "success",
      "failure",
      "struggle",
      "overcome",
      "achieved",
      "built",
      "founded",
      "created",
      "started",
      "began",
      "decided",
      "believed",
    ]),
    nouns: [
      "person silhouette",
      "old photograph",
      "family home",
      "graduation",
      "handshake business",
      "mentor student",
      "old office",
      "typewriter desk",
      "newspaper portrait",
      "vintage photograph",
    ],
    adjectives: ["vintage", "black and white", "nostalgic", "inspiring"],
    qualifier: "portrait",
  },
  {
    name: "technology",
    triggers: new Set([
      "technology",
      "tech",
      "computer",
      "software",
      "hardware",
      "digital",
      "internet",
      "data",
      "algorithm",
      "code",
      "programming",
      "artificial",
      "intelligence",
      "machine",
      "robot",
      "automation",
      "innovation",
      "startup",
      "silicon",
      "app",
      "platform",
      "network",
      "cloud",
      "server",
    ]),
    nouns: [
      "computer code",
      "server room",
      "technology abstract",
      "digital network",
      "circuit board",
      "robot machine",
      "data center",
      "smartphone screen",
      "laptop workspace",
      "futuristic interface",
    ],
    adjectives: ["digital", "futuristic", "glowing", "modern"],
    qualifier: "technology",
  },
  {
    name: "war_conflict",
    triggers: new Set([
      "war",
      "battle",
      "soldier",
      "soldiers",
      "army",
      "military",
      "weapon",
      "fight",
      "attack",
      "defense",
      "siege",
      "enemy",
      "victory",
      "defeat",
      "troops",
      "invasion",
      "revolution",
      "revolt",
      "conflict",
      "combat",
    ]),
    nouns: [
      "soldiers battlefield",
      "military camp",
      "war ruins",
      "army formation",
      "medieval battle",
      "fortress siege",
      "cavalry charge",
      "war memorial",
    ],
    adjectives: ["dramatic", "dark", "smoky", "ancient", "medieval"],
    qualifier: "dramatic",
  },
  {
    name: "nature",
    triggers: new Set([
      "forest",
      "ocean",
      "mountain",
      "river",
      "desert",
      "jungle",
      "storm",
      "rain",
      "snow",
      "sun",
      "sunset",
      "sunrise",
      "sky",
      "cloud",
      "clouds",
      "tree",
      "trees",
      "flower",
      "animal",
      "wildlife",
      "earth",
      "nature",
      "landscape",
      "wilderness",
      "environment",
      "climate",
      "weather",
    ]),
    nouns: [
      "mountain landscape",
      "ocean waves",
      "forest trees",
      "sunset sky",
      "river valley",
      "desert dunes",
      "storm clouds",
      "snowy landscape",
      "tropical jungle",
      "wildlife nature",
    ],
    adjectives: ["vast", "dramatic", "serene", "lush", "golden"],
    qualifier: "landscape",
  },
  {
    name: "history",
    triggers: new Set([
      "ancient",
      "medieval",
      "century",
      "empire",
      "kingdom",
      "dynasty",
      "pharaoh",
      "roman",
      "greek",
      "egyptian",
      "civilization",
      "historical",
      "history",
      "era",
      "period",
      "age",
      "ruins",
      "artifact",
      "monument",
      "temple",
      "palace",
      "throne",
      "king",
      "queen",
      "emperor",
      "pope",
    ]),
    nouns: [
      "ancient ruins",
      "medieval castle",
      "historical monument",
      "old temple",
      "royal palace",
      "ancient artifact",
      "cobblestone street",
      "old map",
    ],
    adjectives: ["ancient", "medieval", "grand", "crumbling", "golden"],
    qualifier: "historical",
  },
  {
    name: "business",
    triggers: new Set([
      "company",
      "companies",
      "business",
      "corporation",
      "enterprise",
      "firm",
      "industry",
      "sector",
      "product",
      "service",
      "customer",
      "client",
      "management",
      "strategy",
      "growth",
      "expand",
      "acquisition",
      "merger",
      "ceo",
      "executive",
      "employee",
      "employees",
      "workforce",
      "team",
      "office",
      "corporate",
      "headquarters",
      "brand",
      "marketing",
      "sales",
    ]),
    nouns: [
      "business meeting",
      "corporate office",
      "team collaboration",
      "handshake deal",
      "office building",
      "presentation boardroom",
      "busy workplace",
      "entrepreneur laptop",
      "startup office",
      "industrial factory",
    ],
    adjectives: ["modern", "professional", "busy", "sleek"],
    qualifier: "business",
  },
];

// Generic fallback nouns when no domain matches — broad but visually searchable
const GENERIC_NOUNS = [
  "person thinking",
  "urban street",
  "dramatic sky",
  "open road",
  "crowd people",
  "abstract light",
  "city skyline",
  "hands working",
];

// Words that should never appear in a search query (non-visual)
const NON_VISUAL = new Set([
  "wasn",
  "didn",
  "couldn",
  "wouldn",
  "isn",
  "aren",
  "hasn",
  "hadn",
  "while",
  "their",
  "about",
  "really",
  "every",
  "something",
  "nothing",
  "because",
  "thought",
  "believed",
  "comes",
  "unlike",
  "became",
  "began",
  "anyone",
  "everyone",
  "nobody",
  "somebody",
  "things",
  "stuff",
  "guarantee",
  "ensure",
  "prevent",
  "allow",
  "enable",
  "require",
  "poor",
  "good",
  "great",
  "best",
  "worst",
  "better",
  "worse",
  "true",
  "false",
  "real",
  "fake",
  "actual",
  "possible",
  "impossible",
]);

/**
 * Detects which domain(s) a scene text belongs to.
 * Returns the best-matching domain, or null for generic.
 *
 * @param {string[]} words  - Lowercased word array
 * @returns {Object|null}
 */
function detectDomain(words) {
  const wordSet = new Set(words);
  let bestDomain = null;
  let bestScore = 0;

  for (const domain of DOMAINS) {
    let score = 0;
    for (const word of wordSet) {
      if (domain.triggers.has(word)) score++;
    }
    if (score > bestScore) {
      bestScore = score;
      bestDomain = domain;
    }
  }

  // Require at least 1 trigger word to use a domain
  return bestScore >= 1 ? bestDomain : null;
}

/**
 * Picks the most visually searchable noun phrase from a domain's noun list.
 * Prioritises phrases whose individual words appear in the scene text.
 *
 * @param {string[]} domainNouns
 * @param {Set<string>} wordSet
 * @returns {string}
 */
function pickBestNoun(domainNouns, wordSet) {
  // Score each noun phrase by how many of its words appear in the scene
  const scored = domainNouns.map((noun) => {
    const nounWords = noun.split(" ");
    const overlap = nounWords.filter((w) => wordSet.has(w)).length;
    return { noun, score: overlap };
  });

  scored.sort((a, b) => b.score - a.score);

  // If top pick has overlap, use it; otherwise use the first noun (most generic/useful)
  return scored[0].noun;
}

/**
 * Extracts concrete nouns from the scene text itself.
 * Filters out stop words, non-visual words, and short words.
 *
 * @param {string[]} words
 * @returns {string[]}
 */
function extractConcreteWords(words) {
  return words.filter(
    (w) =>
      w.length > 4 &&
      !NON_VISUAL.has(w) &&
      !/^\d+$/.test(w) && // Skip pure numbers
      !/^(ing|tion|ness|ment)/.test(w), // Skip common suffixes alone
  );
}

/**
 * Main prompt generation function.
 * Converts scene text into a 2-4 word stock photo search query.
 *
 * @param {string} sceneText
 * @returns {string}
 */
function buildLocalPrompt(sceneText) {
  if (!sceneText || sceneText.trim().length < 3) {
    return GENERIC_NOUNS[0];
  }

  const lower = sceneText.toLowerCase().replace(/[^a-z0-9\s]/g, " ");
  const words = lower.split(/\s+/).filter(Boolean);
  const wordSet = new Set(words);

  const domain = detectDomain(words);

  if (domain) {
    // Domain detected — pick the most relevant noun from this domain
    const noun = pickBestNoun(domain.nouns, wordSet);

    // Find any domain adjectives present in the text
    const adj = domain.adjectives.find((a) => {
      const adjWords = a.split(" ");
      return adjWords.every((w) => wordSet.has(w));
    });

    // Build query: [adj] noun [qualifier if no adj]
    if (adj && !noun.includes(adj)) {
      return `${adj} ${noun}`;
    }
    return noun;
  }

  // No domain — try to extract concrete words from the text itself
  const concrete = extractConcreteWords(words);
  // Also filter words that appear in NON_VISUAL set (wasn't caught by extractConcreteWords)
  const clean = concrete.filter((w) => !NON_VISUAL.has(w) && w.length > 4);
  if (clean.length >= 2) {
    return clean.slice(0, 3).join(" ");
  }

  // Final fallback — pick a generic noun phrase
  const idx = Math.abs(sceneText.charCodeAt(0)) % GENERIC_NOUNS.length;
  return GENERIC_NOUNS[idx];
}

/**
 * Public API — matches the interface expected by resource.service.js.
 *
 * apiKey parameter is accepted but ignored — kept for interface compatibility
 * so switching back to an API-based approach requires no changes in the caller.
 *
 * @param {string} sceneText
 * @param {string} _apiKey    - Ignored (no longer used)
 * @param {Object} log
 * @returns {Promise<string>} Always returns a prompt — never returns null
 */
async function generateVisualPrompt(sceneText, _apiKey, log) {
  const prompt = buildLocalPrompt(sceneText);
  log.debug(
    { prompt, textPreview: sceneText.slice(0, 60) },
    "Local visual prompt generated",
  );
  return prompt;
}

module.exports = { generateVisualPrompt, buildLocalPrompt, detectDomain };
