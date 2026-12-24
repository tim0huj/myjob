// How AI is likely to change an occupation or a skill (docs/analysis-method.md, "AI impact").
//
// The four types and the three questions behind them follow OpenAI's "AI Jobs Transition
// Framework" (April 2026). OpenAI published the framework and the shares, not its list of
// occupations, so the scores below are MYJOB's own estimates, set per ISCO-08 group. The
// examples OpenAI names (data entry clerks, lawyers, tutors, electricians, ...) were used
// as anchors.

import OBSERVED from "./aiObserved.json";

export const AI_IMPACT_VERSION = "2026-12-24.1";

export const AI_TYPES = ["risk", "reorganize", "grow", "steady"] as const;
// risk: high automation risk · reorganize: the job stays, the work changes ·
// grow: grows with AI · steady: less immediate change
export type AiType = (typeof AI_TYPES)[number];

// The three questions, each answered from 0 to 1.
export type AiFactors = {
  exposure: number; // Can AI do a meaningful share of the tasks?
  // Is a person still central? The strongest of three reasons counts.
  accountable: number; // someone must answer for the work (law, licence, safety, sign-off)
  relational: number; // the value is in the contact between people
  physical: number; // the work is done with the body, on site
  demand: number; // If AI makes the service cheaper, do people buy enough more of it?
};

// observed: the share of the occupation's tasks seen in real AI use (Anthropic Economic
// Index, 0 to 1), null where the index has no matching occupation.
// estimate: MYJOB's own exposure score before real use is taken into account.
export type AiImpact = AiFactors & { type: AiType; human: number; observed: number | null; estimate: number };

export const HIGH_EXPOSURE = 0.5;
export const ENOUGH_DEMAND = 0.6;
export const STRONG_HUMAN = 0.6;

// OpenAI's rule: without high exposure nothing changes soon. With it, the job grows when
// demand answers, is reorganized when a person stays central, and is at risk otherwise.
export function aiType(f: AiFactors): AiType {
  if (f.exposure < HIGH_EXPOSURE) return "steady";
  if (f.demand >= ENOUGH_DEMAND) return "grow";
  if (Math.max(f.accountable, f.relational, f.physical) >= STRONG_HUMAN) return "reorganize";
  return "risk";
}

// [exposure, accountable, relational, physical, demand] per ISCO-08 code. The longest
// code that matches wins: a unit group (4 digits) over its minor group (3) over its
// sub-major group (2).
type Row = [number, number, number, number, number];
const SCORES: Record<string, Row> = {
  // Armed forces
  "0": [0.3, 0.8, 0.5, 0.7, 0.2],
  // Managers
  "11": [0.6, 0.9, 0.7, 0.1, 0.5],
  "12": [0.7, 0.7, 0.6, 0.1, 0.5],
  "13": [0.55, 0.7, 0.6, 0.3, 0.4],
  "131": [0.35, 0.6, 0.5, 0.6, 0.3], // agriculture, forestry and fishery production managers
  "133": [0.7, 0.7, 0.5, 0.1, 0.5], // ICT service managers
  "14": [0.45, 0.5, 0.7, 0.5, 0.4], // hotel, restaurant, shop managers
  // Professionals
  "21": [0.65, 0.65, 0.3, 0.3, 0.5],
  "212": [0.85, 0.6, 0.3, 0, 0.5], // mathematicians, actuaries, statisticians
  "216": [0.65, 0.6, 0.5, 0.2, 0.55], // architects, planners, surveyors, designers
  "2166": [0.8, 0.3, 0.4, 0, 0.65], // graphic and multimedia designers
  "22": [0.45, 0.9, 0.8, 0.7, 0.6],
  "221": [0.5, 0.95, 0.8, 0.6, 0.7], // medical doctors
  "222": [0.35, 0.9, 0.9, 0.8, 0.6], // nurses and midwives
  "2262": [0.6, 0.9, 0.5, 0.3, 0.4], // pharmacists
  "2265": [0.6, 0.6, 0.8, 0.1, 0.7], // dieticians and nutritionists
  "23": [0.6, 0.5, 0.9, 0.3, 0.4], // teachers
  "2342": [0.35, 0.5, 0.95, 0.7, 0.4], // early childhood educators
  "2359": [0.6, 0.3, 0.8, 0.1, 0.75], // teaching professionals not elsewhere classified (tutors)
  "24": [0.8, 0.7, 0.5, 0, 0.45],
  "2412": [0.75, 0.7, 0.8, 0, 0.75], // financial and investment advisers
  "243": [0.8, 0.4, 0.6, 0, 0.5], // sales, marketing and public relations professionals
  "25": [0.85, 0.6, 0.3, 0, 0.55], // software developers, database and network professionals
  "26": [0.7, 0.6, 0.6, 0.1, 0.5],
  "261": [0.8, 0.95, 0.6, 0, 0.5], // lawyers, judges
  "262": [0.75, 0.4, 0.6, 0.2, 0.3], // librarians, archivists, curators
  "263": [0.65, 0.6, 0.8, 0, 0.5], // economists, sociologists, psychologists, social workers
  "2634": [0.55, 0.8, 0.95, 0, 0.75], // psychologists
  "2635": [0.5, 0.7, 0.95, 0.1, 0.7], // social work and counselling professionals
  "2636": [0.4, 0.6, 0.95, 0.2, 0.3], // religious professionals
  "264": [0.9, 0.4, 0.3, 0, 0.4], // authors, translators, linguists
  "2642": [0.85, 0.6, 0.5, 0.1, 0.4], // journalists
  "265": [0.4, 0.2, 0.6, 0.6, 0.6], // creative and performing artists
  "2651": [0.55, 0.2, 0.3, 0.4, 0.6], // visual artists
  "2654": [0.55, 0.6, 0.7, 0.2, 0.5], // film, stage and related directors and producers
  "2656": [0.6, 0.3, 0.5, 0.1, 0.3], // announcers on radio, television and other media
  // Technicians and associate professionals
  "31": [0.45, 0.5, 0.3, 0.6, 0.4],
  "3118": [0.7, 0.3, 0.2, 0.1, 0.3], // draughtspersons
  "315": [0.3, 0.9, 0.4, 0.7, 0.4], // ship and aircraft controllers and technicians
  "32": [0.35, 0.7, 0.7, 0.8, 0.6],
  "3252": [0.8, 0.4, 0.2, 0, 0.3], // medical records and health information technicians
  "33": [0.7, 0.6, 0.6, 0, 0.4],
  "3313": [0.85, 0.4, 0.3, 0, 0.3], // accounting associate professionals (bookkeepers)
  "3314": [0.85, 0.3, 0.2, 0, 0.3], // statistical, mathematical and related associate professionals
  "332": [0.65, 0.5, 0.75, 0.1, 0.5], // sales and purchasing agents and brokers
  "333": [0.7, 0.5, 0.7, 0.1, 0.5], // business services agents
  "334": [0.8, 0.4, 0.5, 0, 0.3], // administrative and specialized secretaries
  "3341": [0.7, 0.5, 0.65, 0, 0.3], // office supervisors
  "335": [0.7, 0.85, 0.5, 0.2, 0.3], // customs, tax, benefits and licensing officials
  "34": [0.4, 0.4, 0.7, 0.5, 0.5],
  "3411": [0.85, 0.5, 0.3, 0, 0.4], // legal and related associate professionals (paralegals)
  "3432": [0.6, 0.3, 0.6, 0.3, 0.6], // interior designers and decorators
  "35": [0.7, 0.6, 0.4, 0.3, 0.45],
  "3512": [0.8, 0.3, 0.5, 0.1, 0.3], // ICT user support technicians
  "3514": [0.85, 0.3, 0.3, 0, 0.4], // web technicians
  "352": [0.4, 0.4, 0.3, 0.7, 0.4], // telecommunications and broadcasting technicians
  // Clerical support workers
  "41": [0.9, 0.2, 0.3, 0, 0.2], // general office clerks, secretaries, typists, data entry clerks
  "42": [0.75, 0.3, 0.5, 0.1, 0.3],
  "4212": [0.3, 0.4, 0.6, 0.6, 0.3], // bookmakers, croupiers
  "4224": [0.55, 0.3, 0.7, 0.5, 0.3], // hotel receptionists
  "4226": [0.55, 0.3, 0.7, 0.5, 0.3], // receptionists
  "43": [0.85, 0.4, 0.2, 0.1, 0.2], // accounting, payroll, statistical and production clerks
  "4321": [0.45, 0.3, 0.2, 0.6, 0.2], // stock clerks
  "44": [0.8, 0.3, 0.3, 0.1, 0.2], // filing, coding and proofreading, personnel clerks
  "4412": [0.2, 0.3, 0.3, 0.9, 0.3], // mail carriers and sorting clerks
  // Service and sales workers
  "51": [0.2, 0.3, 0.8, 0.9, 0.5],
  "52": [0.4, 0.2, 0.6, 0.5, 0.3],
  "5244": [0.85, 0.2, 0.5, 0, 0.2], // contact centre salespersons (telemarketers)
  "53": [0.15, 0.6, 0.95, 0.9, 0.6],
  "5312": [0.4, 0.4, 0.9, 0.5, 0.4], // teachers' aides
  "54": [0.2, 0.8, 0.6, 0.9, 0.3],
  // Skilled agricultural, forestry and fishery workers
  "6": [0.1, 0.3, 0.2, 0.95, 0.2],
  // Craft and related trades workers
  "7": [0.15, 0.5, 0.3, 0.95, 0.3],
  "7321": [0.6, 0.2, 0.2, 0.3, 0.2], // pre-press technicians
  // Plant and machine operators, assemblers, drivers
  "8": [0.15, 0.4, 0.2, 0.9, 0.2],
  // Elementary occupations
  "9": [0.1, 0.2, 0.3, 0.95, 0.2],
};

// ISCO-08 sub-major groups by name, for reports that carry the group's name but not the code.
const GROUP_CODES: Record<string, string> = {
  "commissioned armed forces officers": "01",
  "non-commissioned armed forces officers": "02",
  "armed forces occupations, other ranks": "03",
  "chief executives, senior officials and legislators": "11",
  "administrative and commercial managers": "12",
  "production and specialised services managers": "13",
  "hospitality, retail and other services managers": "14",
  "science and engineering professionals": "21",
  "health professionals": "22",
  "teaching professionals": "23",
  "business and administration professionals": "24",
  "information and communications technology professionals": "25",
  "legal, social and cultural professionals": "26",
  "science and engineering associate professionals": "31",
  "health associate professionals": "32",
  "business and administration associate professionals": "33",
  "legal, social, cultural and related associate professionals": "34",
  "information and communications technicians": "35",
  "general and keyboard clerks": "41",
  "customer services clerks": "42",
  "numerical and material recording clerks": "43",
  "other clerical support workers": "44",
  "personal service workers": "51",
  "sales workers": "52",
  "personal care workers": "53",
  "protective services workers": "54",
  "market-oriented skilled agricultural workers": "61",
  "market-oriented skilled forestry, fishery and hunting workers": "62",
  "subsistence farmers, fishers, hunters and gatherers": "63",
  "building and related trades workers, excluding electricians": "71",
  "metal, machinery and related trades workers": "72",
  "handicraft and printing workers": "73",
  "electrical and electronic trades workers": "74",
  "food processing, wood working, garment and other craft and related trades workers": "75",
  "stationary plant and machine operators": "81",
  "assemblers": "82",
  "drivers and mobile plant operators": "83",
  "cleaners and helpers": "91",
  "agricultural, forestry and fishery labourers": "92",
  "labourers in mining, construction, manufacturing and transport": "93",
  "food preparation assistants": "94",
  "street and related sales and service workers": "95",
  "refuse workers and other elementary workers": "96",
};

// --- Observed AI use ---------------------------------------------------------------------
// Anthropic Economic Index, labor_market_impacts 2026_12 job_exposure.csv (MIT licence,
// huggingface.co/datasets/Anthropic/EconomicIndex): per U.S. occupation (SOC), the share of its
// tasks seen in real Claude conversations. Carried to ISCO-08 unit groups through the official
// ESCO–O*NET crosswalk (sources/onet-esco-crosswalk-2022-09.csv.gz) and ESCO's ISCO codes, as the
// mean of the matching SOC codes (lib/aiObserved.json, 413 unit groups).
//
// It measures use already seen, not what AI could do, so it never lowers MYJOB's estimate: it
// raises exposure where real use is ahead of it. Half of the tasks seen in use counts as full
// exposure.
export const OBSERVED_FULL = 0.5;
const observed: Record<string, number> = OBSERVED;

// Observed use for an ISCO code: the unit group's value, or for a shorter code the mean of its
// unit groups. Null when none is known.
export function observedOfIsco(code: string | null | undefined): number | null {
  const digits = (code ?? "").trim();
  if (!/^\d{1,4}$/.test(digits)) return null;
  if (digits.length === 4) return observed[digits] ?? null;
  const values = Object.entries(observed).filter(([unit]) => unit.startsWith(digits)).map(([, value]) => value);
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
}

// The ISCO-08 unit groups that have an observed value, for charts over groups.
export const observedUnits = (prefix: string): string[] => Object.keys(observed).filter((unit) => unit.startsWith(prefix));

// The impact of an occupation from its ISCO-08 code (any length). Null when the code is unknown.
export function impactOfIsco(code: string | null | undefined): AiImpact | null {
  const digits = (code ?? "").trim();
  if (!/^\d{1,4}$/.test(digits)) return null;
  for (let length = digits.length; length >= 1; length -= 1) {
    const row = SCORES[digits.slice(0, length)];
    if (!row) continue;
    const [estimate, accountable, relational, physical, demand] = row;
    const seen = observedOfIsco(digits);
    const exposure = seen === null ? estimate : Math.max(estimate, Math.round(Math.min(1, seen / OBSERVED_FULL) * 100) / 100);
    const factors = { exposure, accountable, relational, physical, demand };
    return { ...factors, type: aiType(factors), human: Math.max(accountable, relational, physical), observed: seen, estimate };
  }
  return null;
}

// The impact of an occupation in a report: by its ISCO code, else by the name of its group.
export function impactOfOccupation(item: { isco?: string; group?: string }): AiImpact | null {
  return impactOfIsco(item.isco) ?? impactOfIsco(GROUP_CODES[(item.group ?? "").trim().toLowerCase()]);
}

// --- Skills ---------------------------------------------------------------------------
// A skill is not a job, so it gets a simpler reading: what happens to the skill itself.
// ai: AI can do much of it · with: stronger together with AI ·
// people: lives between people or needs someone to answer for it · hands: done by hand, on site
export const SKILL_AI_KINDS = ["ai", "with", "people", "hands"] as const;
export type SkillAiKind = (typeof SKILL_AI_KINDS)[number];

const word = (list: string) => new RegExp(`(?<![a-z])(?:${list})`, "i");
const HANDS = word(
  "operat(?:e|ing) |repair|install|weld|solder|assembl|driv(?:e|ing)|clean|lift|load |cut |build |construct|machiner|machining|machine tool|tend |harvest|cook|drill|" +
    "equipment|vehicle|hand tools|power tools|maintain .*(?:equipment|machin|vehicle|system)|mechanic|plumb|electrical wiring|carpentr|masonry|" +
    "manual dexterity|stamina|physical",
);
const PEOPLE = word(
  "lead |leading|leadership|team|negotiat|coach|mentor|teach|train (?:employees|staff)|counsel|care |caring|" +
    "persua|motivat|supervis|collaborat|liais|relationship|relations(?![a-z])|interview|advis|public speaking|empath|conflict|sell |selling|social perceptiveness|" +
    "service orientation|active listening|speaking|instructing|recruit|ethic|approve|accountab",
);
// Words that point to people or responsibility only when the skill is not itself digital work
// ("customer service" is people work; "customer segmentation" and "patient record software" are not).
const PEOPLE_WEAK = word("patient|customer|client|stakeholder|complian|audit|safety|quality assurance|decision");
// Knowledge of rules (regulations, law, standards): AI looks them up well, a person still
// answers for applying them, so it reads as "stronger with AI", ahead of the AI words
// ("bookkeeping regulations", "customs law").
const RULES = word("regulation|legislation|law(?![a-z])|laws|legal|statut|standards|guidelines|policies|policy(?![a-z])");
// Work done on screens: never hands-on, and the weak people words above do not count for it.
// "physical" keeps things like "build a product's physical model" hands-on.
const DIGITAL = word(
  "software|database|data(?![a-z])|data |dataset|digital|online|computer|website|web |internet|e-commerce|spreadsheet|" +
    "(?:predictive|statistical|financial|data|machine learning|business) model|models|algorithm|analytic|segment|" +
    "machine learning|artificial intelligence|programming|cloud|electronic (?:medical|health)? ?record|information system|erp|crm",
);
const PHYSICAL = word("physical|by hand|manual");
const AI = word(
  "writ(?:e|ing)|draft|translat(?!(?:e|ing) (?:requirements|needs|ideas|concepts|business|customer|client|user)|ion strateg)|summar|transcri|proofread|typing(?![a-z])|touch typ|data entry|record|bookkeep|calculat|schedul|" +
    "document|report|filing|invoice|spreadsheet|sql|python|java|javascript|typescript|c\\+\\+|c#|html|css|php|programming|scripting|" +
    "coding|query language|compile|correspondence|clerical|reading comprehension|search(?:ing)? (?:for|databases)|gather data",
);

// Read from the skill's name alone, in this order: people, hands, rules, ai, otherwise "with".
// Digital work is never hands-on ("build predictive models", "install software").
export function skillAiKind(name: string): SkillAiKind {
  const text = ` ${name.toLowerCase()} `;
  const digital = DIGITAL.test(text) && !PHYSICAL.test(text);
  if (PEOPLE.test(text)) return "people";
  if (!digital && HANDS.test(text)) return "hands";
  if (!digital && PEOPLE_WEAK.test(text)) return "people";
  if (RULES.test(text)) return "with";
  if (AI.test(text)) return "ai";
  return "with";
}

// --- A person's report ------------------------------------------------------------------
export type AiOccupation = { id: string; name: string; ko?: string; share: number; impact: AiImpact };
export type AiIndicator = {
  // 0 to 100, weighted by the share of each occupation in the career.
  exposure: number;
  human: number;
  demand: number;
  // How the career divides between the four types (sums to 1), and the largest of them.
  mix: Record<AiType, number>;
  type: AiType;
  covered: number; // the part of the career whose occupations could be read (0 to 1)
  occupations: AiOccupation[];
  skills: { id: string; name: string; ko?: string; kind: SkillAiKind }[];
};

type ReportLike = {
  occupations: { id: string; name: string; ko?: string; share: number; isco?: string; group?: string }[];
  minor_occupations?: { id: string; name: string; ko?: string; share: number; isco?: string; group?: string }[];
  skills: { id: string; name: string; ko?: string }[];
};

// The AI indicator of a report. Null when none of its occupations has a known group.
export function aiIndicator(report: ReportLike): AiIndicator | null {
  const occupations: AiOccupation[] = [];
  for (const item of [...report.occupations, ...(report.minor_occupations ?? [])]) {
    const impact = impactOfOccupation(item);
    if (impact && item.share > 0) occupations.push({ id: item.id, name: item.name, ...(item.ko ? { ko: item.ko } : {}), share: item.share, impact });
  }
  const covered = occupations.reduce((sum, item) => sum + item.share, 0);
  if (covered <= 0) return null;
  const mean = (pick: (impact: AiImpact) => number) =>
    Math.round((occupations.reduce((sum, item) => sum + item.share * pick(item.impact), 0) / covered) * 100);
  const mix: Record<AiType, number> = { risk: 0, reorganize: 0, grow: 0, steady: 0 };
  for (const item of occupations) mix[item.impact.type] += item.share / covered;
  // On a tie the type listed first in AI_TYPES wins, so the more pressing reading is shown.
  const type = AI_TYPES.reduce((best, next) => (mix[next] > mix[best] + 1e-9 ? next : best));
  return {
    exposure: mean((impact) => impact.exposure),
    human: mean((impact) => impact.human),
    demand: mean((impact) => impact.demand),
    mix,
    type,
    covered: Math.min(1, covered),
    occupations,
    skills: report.skills.map((skill) => ({ id: skill.id, name: skill.name, ...(skill.ko ? { ko: skill.ko } : {}), kind: skillAiKind(skill.name) })),
  };
}
