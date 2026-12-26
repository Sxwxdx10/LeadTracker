import type { CapturedLead } from '@/types/lead';
import type { TaskType } from '@/types/task';
import { NAME_WORD, isBusiness, isName, parseLeadText } from './leadText';

/**
 * Finds the lead and the next step in what a person said after a call or a visit, in French or English:
 * "I just spoke with Ada Lovelace from Acme, call her Thursday at 2 p.m." What was not clearly said stays empty.
 */
export interface SpokenNextStep {
  title: string;
  type: TaskType;
  /** As a date field writes it: 2027-01-07 */
  dueDate?: string;
  /** 14:00 */
  dueTime?: string;
}

const word = (words: string) => new RegExp(`(?<![\\p{L}'’-])(?:${words})(?![\\p{L}])`, 'iu');

/** "At 10 AM" and "at 2:30" are hours */
const COMPANY =
  "(?!\\d+(?:\\s?(?:AM|PM|h)\\b|[^\\p{L}\\d]|$))(?:[A-ZÀ-Þ0-9&][\\wÀ-ÿ&'’-]*)(?: (?:(?:de|du|des|la|le|et|and|of|&) )?[A-ZÀ-Þ0-9&][\\wÀ-ÿ&'’-]*){0,4}(?: inc\\b| ltée\\b)?";
/** "Ada Lovelace de Moteurs Tremblay": after a full name, "de" starts the company */
const PERSON =
  `(?:(?<title>[Mm]onsieur|[Mm]adame|M\\.|Mme\\.?|Mr\\.?|Mrs\\.?|Ms\\.?|Dre?\\.?) )?(?<name>${NAME_WORD}(?: (?:(?:de la|la|le|van|van der|von) )?${NAME_WORD}(?: ${NAME_WORD})?)?)(?![\\p{L}'’-])`;

/** What people say right before the name of the lead */
const MEETING =
  "(?:[Pp]arl(?:é|er)|[Dd]iscut(?:é|er)|[Jj]as(?:é|er)|[ÉéEe]chang(?:é|er)|[Rr]endez-vous|[Rr]éunion|[Rr]encontre|[Aa]ppel|[Vv]isite)(?: au téléphone)? (?:avec|à|de|chez) " +
  "|(?:[Rr]encontr(?:é|er)|[Vv]u|[Aa]ppel(?:é|er)|[Rr]appel(?:é|er|le|ez)|[Rr]elanc(?:é|er|e|ez)|[Vv]isit(?:é|er)|[Cc]ontact(?:é|er)) " +
  "|(?:[Ss]poke|[Tt]alked|[Cc]hatted|[Mm]et|[Mm]eeting|[Cc]all|[Vv]isit)(?: on the phone)? (?:with|to|from) |(?:[Mm]et|(?<!is |are )[Cc]alled|[Cc]all|[Ss]aw|[Vv]isited|[Cc]ontact(?:ed)?|[Ff]ollow up with) " +
  "|(?:[Ii]l|[Ee]lle) s['’]appelle |[Ss]on nom(?: c['’])?(?: ?est) |(?:[Hh]is|[Hh]er|[Tt]heir) name is |(?:[Nn]ouve(?:au|lle)|[Nn]ew) (?:client|cliente|lead|prospect|contact)[ ,:]+(?:c['’]est |it['’]s )?";
const LEAD = new RegExp(`(?<![\\p{L}])(?:${MEETING})${PERSON}(?:,? (?:de la compagnie|de chez|chez|de|du|from|with|at|of) (?<company>${COMPANY}))?`, 'gu');
const EMPLOYER = new RegExp(
  `(?<![\\p{L}])(?:(?:travaille|works?) (?:chez|pour|at|for|with) |(?:[Ll]a compagnie|[Ll]['’]entreprise|[Ll]a société|[Tt]he company|(?:[Ss]a|[Ss]on|[Hh]is|[Hh]er) (?:compagnie|entreprise|company)(?: (?:s['’]appelle|is called|est|is|c['’]est))?)[ ,:]+)(?<company>${COMPANY})`,
  'u'
);

/** "Jean de Laval" lives there */
const CITY = new RegExp(
  '^(?:Sainte?-.+|Montréal|Montreal|Québec|Quebec|Laval|Longueuil|Gatineau|Sherbrooke|Lévis|Saguenay|Trois-Rivières|Terrebonne|Brossard|Repentigny|Drummondville|Granby|Blainville|Mirabel|' +
    'Rimouski|Shawinigan|Victoriaville|Boucherville|Vaudreuil|Mascouche|Châteauguay|Joliette|Magog|Alma|Chicoutimi|Rouyn-Noranda|Sept-Îles|Toronto|Ottawa|Mississauga|Hamilton|London|Kingston|' +
    'Windsor|Vancouver|Victoria|Calgary|Edmonton|Winnipeg|Regina|Saskatoon|Halifax|Moncton|Fredericton|Paris|Lyon|New York|Boston|Chicago|Miami|Canada|Ontario|France)$',
  'i'
);

/** "Toitures Gagnon" and "Bell Canada" look like people, but are not */
const TRADE = word(
  'toitures?|couvreurs?|rénovations?|renovations?|roofing|paysagistes?|paysagement|landscaping|peintures?|painting|transports?|moteurs?|motors|engines|meubles|furniture|assurances?|insurance|' +
    'banque|bank|université|university|école|school|ville|canada|québec|équipements?|equipment|industries|distribution|informatique|technologies|tech|labs|media|design|fleuriste|dentaire|dental|traiteur|catering'
);

const PAST = word('hier|avant-hier|yesterday|ce matin|this morning|last|passée?s?|dernière?s?');

/** "On a eu une réunion", "I had a meeting": over, whatever the day */
const PAST_VERB = new RegExp(
  "(?<!\\p{L})(?:(?:j['’]ai|a|as|ont|avons|avez|s['’]est|est)(?: (?:bien|déjà|juste|aussi|enfin|lui|leur|\\p{L}{1,20}ment))? (?:\\p{L}{1,20}é|eu|fait|vu|pris|tenu|reçu|fini)e?s?|" +
    'était|étaient|avait|avaient|had|was|were|went|met|spoke|talked|called|discussed|sent|finished|just (?:got|came))(?!\\p{L})',
  'iu'
);

/** "Ne la rappelle pas avant jeudi", "don't call her" */
const NO_FIRST = /(?<!\p{L})(?:ne(?!\p{L})|n['’]\p{L})/iu;
const NO_SECOND = /(?<!\p{L})(?:pas|jamais|plus|rien)(?!\p{L})/iu;
const NOT = /n['’]t(?!\p{L})|(?<!\p{L})(?:not|never)(?!\p{L})/iu;
const isNegative = (clause: string) => NOT.test(clause) || (NO_FIRST.test(clause) && NO_SECOND.test(clause));
const REMINDER =
  /(?:rappel(?:le|ez)-moi de|n['’]oublie[rz]?(?: pas)? de|ne pas oublier de|(?:il )?(?:ne )?faut pas (?:que j['’]oublie|oublier) de|don['’]?t forget to|do not forget to|remember to|remind me to)\s+/giu;

/** "Elle va me rappeler", "she will call me back": not for the user to do */
const SOMEONE_ELSE = new RegExp(
  "(?<!\\p{L})(?:(?:she|he|they)(?:['’]ll| will| is going to| are going to|['’]s going to|['’]re going to| wants? to| should| has to)(?!\\p{L})|(?:il|elle|ils|elles) (?:va|vont|doit|doivent|veut|veulent|devrait) (?!falloir)|" +
    "(?:me|nous) (?:rappel|appel|envo|enverr|téléphon|recontact)|m['’](?:appel|envo|enverr|écri)|(?:call|email|send|phone) (?:me|us)(?!\\p{L}))",
  'iu'
);

/** The first that matches says what to do. An event only counts with a date to come: "the meeting went well" is not a next step. */
const ACTIONS: { says: RegExp; type: TaskType; isEvent?: true }[] = [
  {
    says: word("rappel(?:er|le|ez|ler|lerai|lerait)|(?:la|le|les|lui|leur|l['’])\\s?(?:rappeler|rappelle|appeler|appelle|téléphoner)|appel(?:er|ez|lerai)|appelle-(?:le|la|les)|téléphoner|call (?:her|him|them|back|[a-z]+ back)|give (?:her|him|them) a call|phone (?:her|him|them)"),
    type: 'Call',
  },
  { says: word('envo(?:yer|ie|yez)|enverrai|send|email(?!:| (?:is|address|est)\\b)|écrire'), type: 'Email' },
  { says: word('rencontrer|visiter|meet|visit (?:her|him|them)'), type: 'Meeting' },
  { says: word('relanc(?:er|e|ez)|faire (?:un|le) suivi|follow up|follow-up|check in'), type: 'Follow-up' },
  { says: word('call|appel'), type: 'Call', isEvent: true },
  { says: word('rendez-vous|réunion|rencontre|visite|meeting|appointment|visit|demo|démo'), type: 'Meeting', isEvent: true },
];
/** "Her email is", "un email de sa part" */
const EMAIL_NOUN = /(?<!\p{L})(?:(?:her|his|their|the|an|my|son|leur|un|une|mon)\s|l['’])e-?mail(?!\p{L})/giu;

const DAYS = [['dimanche', 'sunday'], ['lundi', 'monday'], ['mardi', 'tuesday'], ['mercredi', 'wednesday'], ['jeudi', 'thursday'], ['vendredi', 'friday'], ['samedi', 'saturday']];
const MONTHS = [
  ['janvier', 'january'], ['février', 'february'], ['mars', 'march'], ['avril', 'april'], ['mai', 'may'], ['juin', 'june'],
  ['juillet', 'july'], ['août', 'august'], ['septembre', 'september'], ['octobre', 'october'], ['novembre', 'november'], ['décembre', 'december'],
];
const NUMBERS = [
  [], ['un', 'une', 'a', 'an', 'one'], ['deux', 'two', 'a couple of'], ['trois', 'three'], ['quatre', 'four'], ['cinq', 'five'], ['six'], ['sept', 'seven'],
  ['huit', 'eight'], ['neuf', 'nine'], ['dix', 'ten'], ['onze', 'eleven'], ['douze', 'twelve'],
];
const anyOf = (names: string[][]) => names.flat().join('|');
const indexOf = (names: string[][], name: string) => names.findIndex((same) => same.includes(name.toLowerCase()));
/** Not "a" or "an": "at a meeting" is not an hour */
const HOURS = NUMBERS.flat().filter((name) => !name.startsWith('a')).join('|');
const toNumber = (text: string) => (/^\d+$/.test(text) ? Number(text) : indexOf(NUMBERS, text));

const DAY = new RegExp(`(?<!\\p{L})(${anyOf(DAYS)})(?!\\p{L})`, 'iu');
const NEXT_WEEK = word('(?:la )?semaine prochaine|next week');
const DELAY = new RegExp(`(?<!\\p{L})(?:dans|d['’]ici|in)\\s+(\\d{1,2}|${anyOf(NUMBERS)})\\s+(jours?|days?|semaines?|weeks?|mois|months?)(?!\\p{L})`, 'iu');
const ORDINAL = '(?:er|st|nd|rd|th)?';
const YEAR = '(?:,? (20\\d\\d)(?!\\d))?';
const MONTH_DATE = new RegExp(
  `(?<![\\p{L}\\d])(\\d{1,2})${ORDINAL}(?: of)? (${anyOf(MONTHS)})(?!\\p{L})${YEAR}|(?<!\\p{L})(${anyOf(MONTHS)}) (?:the )?(\\d{1,2})${ORDINAL}(?![\\d\\p{L}])${YEAR}`,
  'iu'
);
const DAY_OF_MONTH = /(?<!\p{L})(?:le (\d{1,2})(?:er)?|the (\d{1,2})(?:st|nd|rd|th))(?=\s*(?:$|[.,;!?]|à |at |pour |to |en |prochain))/iu;

const TIME = new RegExp(
  `(?<![\\p{L}\\d])(?:à|vers|at|around|by)\\s+(?:(midi|noon)|(\\d{1,2}|${HOURS})(?!\\p{L}{2})(\\s?(?:h(?:eures?)?(?!\\p{L})|:(?=\\d)|\\.(?=\\d\\d)|o['’]clock))?(?:\\s?(\\d{2}(?!\\d)))?)` +
    `(?:,? (et demie?|et quart|moins (?:le |un )?quart|trente|quinze|quarante-cinq|thirty|fifteen|forty-five)(?!\\p{L}))?\\s?([ap]\\.?\\s?m(?!\\p{L}))?`,
  'iu'
);
const MORNING = word('matin|morning');
const AFTERNOON = /après-midi|afternoon|(?<!\p{L})soir|evening|tonight/iu;

const twoDigits = (value: number) => String(value).padStart(2, '0');

function findDate(text: string, today: Date): string | undefined {
  const inDays = (days: number) => new Date(today.getFullYear(), today.getMonth(), today.getDate() + days);
  const written = (date: Date) => `${date.getFullYear()}-${twoDigits(date.getMonth() + 1)}-${twoDigits(date.getDate())}`;
  /** The next time this day comes. Undefined for a day that does not exist, such as 30 February. */
  const inMonth = (day: number, month: number, step: 'month' | 'year') => {
    for (let tries = 0; tries < 12; tries++) {
      const date = new Date(today.getFullYear() + (step === 'year' ? tries : 0), month + (step === 'month' ? tries : 0), day);
      if (date.getDate() === day && date >= inDays(0)) return written(date);
    }
    return undefined;
  };

  const monthDate = text.match(MONTH_DATE);
  if (monthDate) {
    const day = Number(monthDate[1] ?? monthDate[5]);
    const month = indexOf(MONTHS, (monthDate[2] ?? monthDate[4])!);
    const year = monthDate[3] ?? monthDate[6];
    if (!year) return inMonth(day, month, 'year');
    const date = new Date(Number(year), month, day);
    return date.getDate() === day && date >= inDays(0) ? written(date) : undefined;
  }

  if (word('après-demain|day after tomorrow').test(text)) return written(inDays(2));
  if (word('demain|tomorrow').test(text)) return written(inDays(1));
  if (word("aujourd['’]hui|today|ce soir|tonight|cet après-midi|this afternoon").test(text)) return written(inDays(0));

  const delay = text.match(DELAY);
  if (delay) {
    const count = toNumber(delay[1]!);
    if (/^(?:mois|month)/i.test(delay[2]!)) {
      const lastDay = new Date(today.getFullYear(), today.getMonth() + count + 1, 0).getDate();
      return written(new Date(today.getFullYear(), today.getMonth() + count, Math.min(today.getDate(), lastDay)));
    }
    return written(inDays(/^(?:semaine|week)/i.test(delay[2]!) ? count * 7 : count));
  }

  // "Jeudi le 7": the number is surer than the day
  const dayOfMonth = text.match(DAY_OF_MONTH);
  if (dayOfMonth) return inMonth(Number(dayOfMonth[1] ?? dayOfMonth[2]), today.getMonth(), 'month');

  const day = text.match(DAY);
  const weekday = day ? indexOf(DAYS, day[1]!) : 1;
  if (NEXT_WEEK.test(text)) return written(inDays(((8 - today.getDay()) % 7 || 7) + ((weekday + 6) % 7)));
  return day ? written(inDays((weekday - today.getDay() + 7) % 7 || 7)) : undefined;
}

function findTime(text: string): string | undefined {
  const [found, noon, hours, separator, digits, words, half] = text.match(TIME) ?? [];
  if (!found) return undefined;
  let hour = noon ? 12 : toNumber(hours!);
  let minutes = digits ? Number(digits) : 0;
  const morning = half ? /^a/i.test(half) : MORNING.test(text);
  const afternoon = half ? /^p/i.test(half) : AFTERNOON.test(text);
  if (!noon) {
    // "At 2" can be in the morning or in the afternoon
    if (!morning && !afternoon && (!separator || hour < 7)) return undefined;
    if (afternoon && hour < 12) hour += 12;
    else if (morning && hour === 12) hour = 0;
  }
  if (words && /^moins/i.test(words)) {
    hour -= 1;
    minutes = 45;
  } else if (words) {
    minutes = /demi|trente|thirty/i.test(words) ? 30 : /cinq|five/i.test(words) ? 45 : 15;
  }
  return hour >= 0 && hour < 24 && minutes < 60 ? `${twoDigits(hour)}:${twoDigits(minutes)}` : undefined;
}

const TITLE_END = /(?:^|[\s(])(?:M|Mr|Mrs|Ms|Dre?|Mme|Mlle)\.$/i;
const HALF_END = /[ap]\.?\s?m\.$/i;
const GOES_ON = new RegExp(`^(?:${anyOf(DAYS)}|${anyOf(MONTHS)})(?!\\p{L})`, 'iu');

/** The dot of "M. Roy" or "2 p.m. on Thursday" does not end the sentence */
function toSentences(text: string): string[] {
  const sentences: string[] = [];
  for (const part of text.split(/(?<=[.!?…])\s+|\n+/)) {
    const last = sentences.at(-1);
    if (last && (TITLE_END.test(last) || (HALF_END.test(last) && (/^\p{Ll}/u.test(part) || GOES_ON.test(part))))) sentences[sentences.length - 1] = `${last} ${part}`;
    else if (part.trim()) sentences.push(part.trim());
  }
  return sentences;
}

/** Between two things to do or to say. A comma stays with what is before it. */
const CLAUSE_END =
  /(?<=,)\s+|\s+(?=(?:et|and|donc|so|puis|then|mais|but) (?:il |je |j['’]|on |I |we |she |he |elle )?(?:faut|faudra|dois|doit|vais|va|need|should|have|must|will|['’]ll|call|send|email|meet|follow|la |le |lui |l['’]|rappel|envo|relanc|appel))/iu;

const WHEN_WORD = new RegExp(
  `^(?:${anyOf(DAYS)}|${anyOf(MONTHS)}|${anyOf(NUMBERS)}|\\d{1,4}(?:er|st|nd|rd|th|h\\d*)?|h|heures?|am|pm|a|p|m|o|clock|le|la|the|of|on|de|du|à|vers|at|around|by|dans|in|midi|noon|matin|soir|après|morning|afternoon|evening|` +
    'semaine|prochaine?|next|week|days?|weeks?|months?|jours?|semaines|mois|demain|tomorrow|et|demie?|quart|moins|trente|quinze|idéalement|ideally|si|possible|if)$',
  'iu'
);
/** "Le 8 janvier à 10 h" */
const saysOnlyWhen = (clause: string) => clause.split(/[^\p{L}\d]+/u).filter(Boolean).every((part) => WHEN_WORD.test(part));

/** "Donc il faut que je la rappelle jeudi" is about the call */
const LEAD_IN =
  /^(?:(?:et|and|donc|so|puis|then|alors|ensuite|mais|but|ok|okay|also|aussi|please|svp|s['’]il (?:te|vous) plaît)[\s,]+|(?:il )?(?:faut|faudrait|faudra|va falloir)(?: (?:que je|qu['’]on|absolument))?\s+|(?:je|on) (?:dois|doit|vais|va|devrais|devrait)\s+|(?:I|we)(?: (?:need|have|want) to| should| must| will|['’]ll) |(?:need|have) to )/iu;

function toTitle(said: string): string {
  let title = said;
  for (let before = ''; before !== title;) {
    before = title;
    title = title.replace(LEAD_IN, '');
  }
  if (!/[ap]\.m\.$/i.test(title)) title = title.replace(/[\s.!?…,;]{1,20}$/, '');
  return (title.charAt(0).toUpperCase() + title.slice(1)).slice(0, 200).trim();
}

function findNextStep(text: string, today: Date): SpokenNextStep | undefined {
  let best: (SpokenNextStep & { rank: number }) | undefined;
  for (const sentence of toSentences(text)) {
    const clauses = sentence.replace(REMINDER, '').split(CLAUSE_END);
    for (let index = 0; index < clauses.length; index++) {
      let said = clauses[index]!;
      if (isNegative(said) || SOMEONE_ELSE.test(said)) continue;
      const action = ACTIONS.find(({ says }) => says.test(said.replace(EMAIL_NOUN, ' ')));
      if (!action || (action.isEvent && PAST_VERB.test(said))) continue;

      // "Call him Friday, January 8th, at 10 a.m."
      while (index + 1 < clauses.length && saysOnlyWhen(clauses[index + 1]!)) said += ` ${clauses[++index]!}`;
      const dueDate = findDate(said, today);
      if (!dueDate && (action.isEvent || PAST.test(said))) continue;
      const dueTime = findTime(said);

      // What to do comes before what is planned, and a day before no day
      const rank = (dueDate ? 0 : 2) + (action.isEvent ? 1 : 0);
      if (!best || rank < best.rank) best = { title: toTitle(said), type: action.type, ...(dueDate && { dueDate }), ...(dueTime && { dueTime }), rank };
    }
  }
  if (!best) return undefined;
  const { rank: _, ...nextStep } = best;
  return nextStep;
}

const SPOKEN_NAME = '[a-z0-9][\\w-]{0,40}(?:(?:\\.| point | dot | tiret | underscore )[\\w-]{1,40}){0,4}';
const SPOKEN_DOMAIN = '[\\w-]{1,60}(?:(?:\\.| point | dot )[\\w-]{1,60}){0,2}(?:\\.| point | dot )[a-z]{2,10}';
/**
 * The word before says where the address starts: "Marie Tremblay arobase" could be "marietremblay" or "marie.tremblay".
 * "At" is also a place: "his website is at acme.com".
 */
const SPOKEN_EMAIL = new RegExp(
  `(?:^|[:,.]\\s|(?<!\\p{L})(?:est|c['’]est|is|it['’]s|courriel|e-?mail|address|adresse|à|at|le)\\s)(${SPOKEN_NAME}) ?(?:arobase|arrobase|@) ?(${SPOKEN_DOMAIN})(?![\\p{L}\\d])` +
    `|(?<!\\p{L})(?:e-?mail|address)(?: address)?(?: is|:|,)? (${SPOKEN_NAME}) at (${SPOKEN_DOMAIN})(?![\\p{L}\\d])`,
  'iu'
);

/** "ada point lovelace arobase exemple point com", when the service writes what it hears */
function findSpokenEmail(text: string): string | undefined {
  const [found, name, domain, otherName, otherDomain] = text.match(SPOKEN_EMAIL) ?? [];
  if (!found) return undefined;
  return `${name ?? otherName}@${domain ?? otherDomain}`.replace(/ (?:point|dot) /gi, '.').replace(/ tiret /gi, '-').replace(/ underscore /gi, '_').toLowerCase();
}

/** @param self The first and last name of the user, who can say their own name in the note */
export function parseVoiceNote(text: string, today: Date = new Date(), self = ''): { lead: CapturedLead; nextStep?: SpokenNextStep } {
  const { email = findSpokenEmail(text), phoneNumber, website } = parseLeadText(text, false);
  const lead: CapturedLead = { ...(email && { email }), ...(phoneNumber && { phoneNumber }), ...(website && { website }) };

  for (const { groups } of text.matchAll(LEAD)) {
    const name = groups!.name!;
    const company = groups!.company && !CITY.test(groups!.company) ? groups!.company : undefined;
    if (name.toLowerCase() === self.toLowerCase() || !isName(name.split(' ')) || DAY.test(name) || CITY.test(name)) continue;
    if (isBusiness(name) || TRADE.test(name)) {
      lead.company ??= name;
      continue;
    }
    const [firstName, ...rest] = name.split(' ');
    if (groups!.title && rest.length === 0) lead.lastName = name;
    else lead.firstName = firstName!;
    if (rest.length > 0) lead.lastName = rest.join(' ');
    if (company) lead.company = company;
    break;
  }
  const employer = text.match(EMPLOYER)?.groups?.company;
  if (!lead.company && employer) lead.company = employer;

  const nextStep = findNextStep(text, today);
  return { lead, ...(nextStep && { nextStep }) };
}
