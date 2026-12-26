import type { CapturedLead } from '@/types/lead';

/**
 * Finds the person or the business in the text of a screenshot (a phone contact, a Maps card, a LinkedIn profile, a chat)
 * or the signature of an email, in French or English. What is not clearly there stays empty: the user reviews the fields next to the image.
 */

export const EMAIL = /[a-z0-9._%+-]{1,64}@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}/gi;

/** Without "www." or "https://", only usual endings count: "demain.je" is the end of a sentence, not a website. */
const WEBSITE =
  /(?:https?:\/\/|www\.)[^\s,;()<>]+|\b(?:[a-z0-9-]{1,63}\.){1,8}(?:com|ca|quebec|net|org|fr|be|ch|io|co|app|dev|biz|info|shop|store|eu|uk|us)\b(?:\/[^\s,;()<>]*)?/gi;

/** The site the screenshot was taken on, or a profile on it: not the website of the lead */
const HOST_SITES = /^(?:https?:\/\/)?(?:[a-z0-9-]+\.)*(?:linkedin\.com|google\.[a-z.]+|goo\.gl|whatsapp\.com|wa\.me|facebook\.com|fb\.com|instagram\.com|tiktok\.com|youtube\.com|twitter\.com|x\.com)(?:\/|$)/i;

const PHONE = /(?:\+|\b00)?\(?\d(?:[ ().\u2010-\u2015-]{0,3}\d){7,16}/g;
const TIME = /\b\d{1,2}\s?[:h]\s?\d{2}\b/g;

export const NAME_WORD = "[A-ZÀ-ÖØ-Þ](?:['’][A-ZÀ-ÖØ-Þ])?[a-zà-öø-ÿ]+(?:[-'’]?[A-ZÀ-ÖØ-Þ][a-zà-öø-ÿ]+)*";
const PARTICLE = "(?:de|du|des|la|le|van|von|der|den|di|da|dos|el|al|bin|ben|[A-Z]\\.)";
const PERSON = `${NAME_WORD}(?:\\s+${PARTICLE})*(?:\\s+${NAME_WORD}(?:\\s+${PARTICLE})*){0,2}\\s+${NAME_WORD}`;
const FULL_NAME = new RegExp(`^${PERSON}$`);

/**
 * "Je m'appelle Ada Lovelace de chez Acme", "This is Ada from Acme". The lines of a chat are cut anywhere, so the name can
 * go on below; the company only does when the sentence ends there.
 */
const COMPANY_NAME_WORD = "[A-ZÀ-Þ0-9&][\\wÀ-ÿ&'’-]*";
const INTRODUCTION = new RegExp(
  `(?<![\\p{L}])(?:(?<sure>[Jj]e m['’]appelle|[Mm]on nom est|[Mm]y name is)|[Jj]e suis|[Cc]['’]est|[Ii]ci(?= )|I am|I['’]m|[Tt]his is)\\s+` +
    `(?<name>${NAME_WORD}(?:\\s+${NAME_WORD}){0,2})(?![\\p{L}'’-])` +
    `(?:,?\\s+(?:de chez|chez|from|with|at)\\s+(?<company>${COMPANY_NAME_WORD}(?: ${COMPANY_NAME_WORD}){0,4}(?:\\n${COMPANY_NAME_WORD}(?: ${COMPANY_NAME_WORD}){0,2}(?=[.,!]))?))?`,
  'gu'
);

/** Words of a message, never of a name, a title or a company */
const SENTENCE =
  /(?<![\p{L}])(?:I|we|you|he|she|they|it|my|our|your|his|her|their|me|us|is|are|was|will|can|could|would|have|has|do|did|please|je|tu|il|elle|on|nous|vous|ils|elles|mon|ma|mes|ton|ta|notre|nos|votre|vos|est|sont|suis|sera|serai|peux|peut|pouvez|veux|avez|ai|merci|svp|car|thanks|thank)(?![\p{L}])|(?<![\p{L}])(?:j|qu|n)['’]/iu;

const JOB_TITLE =
  /(?<![\p{L}])(?:CEO|CTO|CFO|COO|CMO|PDG|VP|Director|Directeur|Directrice|Manager|Gestionnaire|Responsable|Pr[eé]sident(?:e)?|Owner|Propri[eé]taire|Founder|Co-?founder|(?:Co-?)?[Ff]ondat(?:eur|rice)|Engineer|Ing[eé]nieure?|Developer|D[eé]veloppeu(?:r|se)|Designer|Analyste?|Consultante?|Specialist|Sp[eé]cialiste|Coordinator|Coordonnat(?:eur|rice)|Assistante?|Associate|Associ[eé]e?|Representative|Repr[eé]sentante?|Conseill(?:er|[eè]re)|Courti(?:er|[eè]re)|Broker|Realtor|Agente?|Lawyer|Avocate?|Notaire|Accountant|Comptable|Plombi(?:er|[eè]re)|Plumber|[EÉ]lectricien(?:ne)?|Electrician|Contractor|Entrepreneure?|Architecte?|Dentiste?|M[eé]decin)(?![\p{L}])/iu;

/** One or two words with a capital: the end of a name, not the start of a sentence or a place, which has a comma */
const END_OF_NAME = new RegExp(`^${NAME_WORD}(?:\\s+${NAME_WORD})?$`);

const COMPANY_SUFFIX =
  /(?<![\p{L}])(?:Inc|INC|LLC|Ltd|LTD|Lt[eé]e|LT[EÉ]E|Corp|CORP|Corporation|S\.?A\.?R\.?L|S\.A|SAS|CPA|S\.?E\.?N\.?C(?:\.?R\.?L)?|GmbH)(?![\p{L}])\.?|(?<=[\s,])(?:inc|lt[eé]e|ltd|corp|llc)\.?$/u;

const COMPANY_WORD =
  /(?<![\p{L}])(?:auto|autos|wash|consultants?|services?|restaurant|bistro|caf[eé]|coffee|boulangerie|bakery|shop|store|boutique|garage|clinique|clinic|salon|studio|agence|agency|groupe|group|solutions|construction|plomberie|plumbing|[eé]lectrique|electric|immobilier|realty|h[oô]tel|pharmacie|pharmacy|entreprises?)(?![\p{L}])/iu;

const ADDRESS =
  /(?<![\p{L}])(?:rue|avenue|av|ave|boulevard|boul|blvd|chemin|street|st|road|rd|drive|suite|bureau|[A-Z]\d[A-Z]\s?\d[A-Z]\d)(?![\p{L}])/iu;

/** The buttons and labels around the information, on the screens the images come from */
const LABELS = new Set(
  (
    'text mobile cellulaire iphone téléphone telephone phone home domicile maison work travail bureau office main principal principale email mail e-mail courriel ' +
    'contact contacts edit modifier done ok terminé cancel annuler back retour message messages messagerie call appeler appel audio video vidéo facetime notes ' +
    'favorites favoris recents récents keypad clavier voicemail share partager save enregistrer saved enregistré block bloquer add ajouter create créer new nouveau ' +
    'to the this a an ce cet cette le la les au aux à de du et and or ou in en on my mon more plus see voir all tout show afficher ' +
    'directions itinéraire itinéraires website site web overview aperçu présentation menu reviews avis photos about propos updates start démarrer nearby proximité order commander ' +
    'open ouvert closed fermé closes ferme opens ouvre soon bientôt now maintenant claimed ' +
    'connect connexion connecter se follow suivre following followers abonnés pending experience expérience activity activité education formation info ' +
    'online ligne today aujourd’hui aujourd\'hui yesterday hier typing écrit delivered distribué read lu sent envoyé imessage whatsapp sms rcs send envoyer texto ' +
    'lte wifi wi-fi 5g 4g am pm ringtone sonnerie default défaut location position emergency urgence address adresse search recherche rechercher here ici google maps photo poster birthday anniversaire settings paramètres last dernier caller report signaler'
  ).split(' ')
);

/** Capitalized like names, at the start of a message or in a date */
const NOT_NAMES = new Set(
  (
    'hi hello hey dear good great nice happy merry best thank thanks please sorry sure see yes no ok okay well bonjour bonsoir salut allo allô coucou cher chère merci bon bonne ' +
    'joyeux joyeuse meilleurs parfait super oui non désolé envoyé maybe peut-être ' +
    'mon tue wed thu fri sat sun monday tuesday wednesday thursday friday saturday sunday lundi mardi mercredi jeudi vendredi samedi dimanche ' +
    'jan feb mar apr jun jul aug sep sept oct nov dec january february march april june july august september october november december ' +
    'janvier février mars avril mai juin juillet août septembre octobre novembre décembre'
  ).split(' ')
);

const RATING = /(?:^|\s)[1-5][.,]\d(?:\s|[^\s\d]){0,14}\(\s?\d[\d\s,.]*\)|\b\d[\d ,.\u00a0\u202f]*\s(?:avis|reviews)\b(?! de)/i;
const DIRECTIONS = /(?<![\p{L}])(?:itinéraires?|directions)(?![\p{L}])/iu;
const PHONE_CONTACT = /facetime|(?:^|\n)\s*(?:mobile|cellulaire|iphone|domicile|home|work|travail|téléphone|phone)\b/i;

/** Phone number as the API stores it: "+" and 8 to 15 digits. A number without its country can only be from Canada or the US. */
export function normalizePhoneNumber(phone: string): string | null {
  const international = /^\s*\(?\s*(?:\+|00)/.test(phone);
  // "+44 (0)20": the zero is only dialled inside the country
  const digits = (international ? phone.replace(/\(\s*0\s*\)/, '') : phone).replace(/\D/g, '').replace(international ? /^00/ : /^$/, '');

  if (international && !digits.startsWith('1')) return /^[2-9]\d{7,14}$/.test(digits) ? `+${digits}` : null;
  // France writes its numbers in pairs: 06 12 34 56 78
  if (!international && /^\s*0[1-9](?:[\s.-]\d{2}){4}\s*$/.test(phone)) return `+33${digits.slice(1)}`;

  const national = digits.length === 11 && digits.startsWith('1') ? digits.slice(1) : digits;
  return /^[2-9]\d{9}$/.test(national) ? `+1${national}` : null;
}

/** Website with its scheme */
export function normalizeWebsite(url: string): string {
  const trimmed = url.trim();
  return !trimmed || /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

/** Dates and card numbers have many digits too: without a country, only the usual ways to write a phone number count. */
const NATIONAL_PHONE = /^(?:(?:1[\s.-]*)?\(?\d{3}\)?[\s.-]*\d{3}[\s.-]*\d{4}|0\d(?:[\s.-]\d{2}){4})$/;

function findPhone(text: string): string | null {
  // A number cut at its dash goes on below; an hour next to a number is not part of it
  for (const [candidate] of text.replace(/-\n/g, '-').replace(TIME, '\n').matchAll(PHONE)) {
    const phone = /^\(?(?:\+|00)/.test(candidate) || NATIONAL_PHONE.test(candidate) ? normalizePhoneNumber(candidate) : null;
    if (phone) return phone;
  }
  return null;
}

function findWebsite(text: string): string | null {
  for (const [candidate] of text.matchAll(WEBSITE)) {
    const url = candidate.replace(/[.…:!?'"]+$/, '');
    if (!HOST_SITES.test(url)) return normalizeWebsite(url);
  }
  return null;
}

const isLabel = (line: string) =>
  line.toLowerCase().split(/[\s/,.:•·|()+>-]+/).filter(Boolean).every((word) => word.length === 1 || LABELS.has(word) || /^\d+%?$/.test(word));

interface Line {
  text: string;
  /** Its place in the image, to know what is right below what */
  position: number;
}

/** The lines that say something: no buttons, no phone number, no date or hour */
function meaningfulLines(text: string): Line[] {
  return text
    .split('\n')
    .filter((line) => line.trim())
    .map((line, position) => ({
      text: line.replace(/^[^\p{L}\p{N}]+/u, '').replace(/[^\p{L}\p{N}.!?)]+$/u, '').replace(/\s+/g, ' '),
      position,
    }))
    .filter(({ text: line }) => line.length > 1 && !isLabel(line) && !findPhone(line) && !/^[\d\s:.,/()%-]+$/.test(line) && !/^\d{1,2}[:h]\d{2}\b/.test(line));
}

export const isBusiness = (line: string) => COMPANY_SUFFIX.test(line) || COMPANY_WORD.test(line);

/** "Ada Lovelace (She/Her) • 1st" is about Ada Lovelace */
const withoutDetails = (line: string) => line.split(/\s*[(|•·,]|\s[-–—]\s|\s\d/)[0]!.trim();

export const isName = (words: string[]) =>
  words.every((word) => !NOT_NAMES.has(word.toLowerCase()) && (!/^\p{Lu}/u.test(word) || !LABELS.has(word.toLowerCase())));

const toPerson = (name: string): CapturedLead => {
  const [firstName, ...rest] = name.split(/\s+/);
  return { firstName: firstName!, ...(rest.length > 0 && { lastName: rest.join(' ') }) };
};

function asPerson(line: string): CapturedLead | null {
  const name = withoutDetails(line);
  if (!FULL_NAME.test(name) || !isName(name.split(' ')) || isBusiness(name) || JOB_TITLE.test(name) || ADDRESS.test(name)) return null;
  return toPerson(name);
}

/** "JEAN TREMBLAY", as some people type their contacts */
const withoutCapitals = (line: string) =>
  line === line.toUpperCase() ? line.toLowerCase().replace(/(?<![\p{L}])\p{L}/gu, (letter) => letter.toUpperCase()) : line;

function findIntroduction(text: string): CapturedLead | null {
  for (const { groups } of text.matchAll(INTRODUCTION)) {
    const name = groups!.name!;
    const company = groups!.company?.replace(/\s+/g, ' ');
    // "C'est Parfait" and "I'm Good" are not introductions
    if (!isBusiness(name) && isName(name.split(/\s+/)) && (groups!.sure || company || /\s/.test(name))) return { ...toPerson(name), ...(company && { company }) };
  }
  return null;
}

/** "Directrice des ventes chez Acme": the title and the company of a profile */
function asPosition(line: string): Pick<CapturedLead, 'jobTitle' | 'company'> | null {
  for (const part of line.split(/\s*[|•·]\s*/)) {
    const [, jobTitle, company] = part.match(/^(.{2,100}?)\s+(?:at|chez|@)\s*(.+)$/i) ?? [];
    if (jobTitle && company && company.length <= 100 && JOB_TITLE.test(jobTitle) && !SENTENCE.test(jobTitle) && /^[\p{Lu}\d]/u.test(company)) return { jobTitle, company };
  }
  return null;
}

/** A line that can only be a name or a title: it starts with a capital and is not a sentence */
const isHeading = (line: string) => line.length <= 80 && /^[\p{Lu}\d]/u.test(line) && !/[!?]$/.test(line) && !SENTENCE.test(line) && !ADDRESS.test(line);

const mostlyCapitals = (line: string) => {
  const words = line.split(' ').filter((word) => /^\p{L}/u.test(word));
  return words.filter((word) => /^\p{Lu}/u.test(word)).length * 2 >= words.length;
};

/** @param places False when the text can't be a Maps card, such as an email */
export function parseLeadText(text: string, places = true): CapturedLead {
  const withoutEmails = text.replace(EMAIL, ' ').replace(/@\s{0,5}[^\s@]{1,255}\.[a-z]{2,}/gi, ' ');
  const lines = meaningfulLines(withoutEmails.replace(WEBSITE, ' '));
  const introduction = findIntroduction(text);
  const lead: CapturedLead = {};

  const email = text.match(EMAIL)?.[0];
  if (email) lead.email = email;
  const phoneNumber = findPhone(withoutEmails);
  if (phoneNumber) lead.phoneNumber = phoneNumber;
  const website = findWebsite(withoutEmails);
  if (website) lead.website = website;

  if (introduction) return { ...lead, ...introduction };

  if (places && (RATING.test(text) || text.split('\n').some((line) => DIRECTIONS.test(line) && isLabel(line) && line.trim().includes(' ')))) {
    // A business, even when its name looks like the name of a person
    const company = lines.find((line) => /\p{L}{2}/u.test(line.text) && !/^(?:search|rechercher)\b/i.test(line.text))?.text;
    if (company) lead.company = company.replace(/\s[1-5][.,]\d\b.*$/, '');
    return lead;
  }

  const isContact = PHONE_CONTACT.test(text);
  const positionIndex = lines.findIndex((line) => asPosition(line.text));
  const position = positionIndex >= 0 ? asPosition(lines[positionIndex]!.text)! : null;
  // The name is at the top, right above the headline when there is one
  const candidates = [...(position && positionIndex > 0 ? [positionIndex - 1] : []), 0, 1, 2, 3];
  const readPerson = (index: number) => lines[index] && asPerson(isContact && index === 0 ? withoutCapitals(lines[index].text) : lines[index].text);
  const personIndex = candidates.find((index) => readPerson(index)) ?? -1;
  if (personIndex >= 0) Object.assign(lead, readPerson(personIndex));

  if (position) {
    Object.assign(lead, position);
    // A long headline goes on below: "Directeur des ventes chez Groupe", then "Laurentides"
    const headline = lines[positionIndex]!.text;
    const next = lines[positionIndex + 1]?.text;
    if (headline.length >= 28 && headline.endsWith(position.company!) && next && END_OF_NAME.test(next) && isName(next.split(' '))) lead.company += ` ${next}`;
    return lead;
  }

  const person = lines[personIndex];
  const below = person && lines[personIndex + 1]?.position === person.position + 1 ? lines[personIndex + 1]!.text : undefined;
  if (below && isHeading(below) && below.length <= 60 && JOB_TITLE.test(below) && !COMPANY_SUFFIX.test(below)) lead.jobTitle = below;

  const headings = lines.map((line) => line.text).filter((line) => isHeading(line) && line !== lead.jobTitle);
  const company =
    headings.find((line) => COMPANY_SUFFIX.test(line)) ??
    headings.slice(0, 3).find((line) => COMPANY_WORD.test(line) && mostlyCapitals(line)) ??
    // Phones show the company of a contact right under the name
    (isContact && below && below !== lead.jobTitle && isHeading(below) && mostlyCapitals(below) ? below : undefined);
  if (company) lead.company = company;

  return lead;
}
