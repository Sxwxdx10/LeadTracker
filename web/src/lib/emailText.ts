import type { CapturedLead } from '@/types/lead';
import { EMAIL, isBusiness, normalizePhoneNumber, normalizeWebsite, parseLeadText } from './leadText';

/**
 * Reads an email copied from Gmail, Outlook or Apple Mail, in French or English: who wrote it, its subject, its message,
 * and the contact in its signature. What is not clearly there stays empty: the user reviews the fields next to the email.
 */
export interface ReadEmail {
  /** As written in the email: "Ada Lovelace <ada@example.com>" */
  from?: string;
  subject?: string;
  /** Everything above the email of the lead, such as the comment of the person who forwarded it */
  comment?: string;
  body: string;
  lead: CapturedLead;
}

const HEADERS = {
  from: /^(?:from|de)$/i,
  to: /^(?:to|à|a)$/i,
  subject: /^(?:subject|objet|sujet)$/i,
  other: /^(?:cc|bcc|cci|date|sent|envoyé|envoyé le|reply-to|répondre à|importance|attachments?|pièces? jointes?)$/i,
};
type Header = keyof typeof HEADERS;

/** "From: ...", "*De :* ...", with the spaces and the bold that a mail app adds */
const HEADER_LINE = /^[\s>]*\*{0,2}([\p{L}-]+(?: [\p{L}'’-]+){0,2})\s*:\*{0,2}\s*(.*)$/u;

const FORWARDED =
  /^[\s>]*(?:-{2,}\s*(?:forwarded message|message transféré|message d['’]origine|original message)\s*-{2,}|begin forwarded message\s*:|début du message (?:transféré|réexpédié)\s*:|_{10,})\s*$/i;

/** "On Mon, Jan 4, Mia <mia@example.com> wrote:", which a mail app can cut in two or three lines */
const ATTRIBUTION = /^\s*(?:on|le)\s.{6,300}\s(?:wrote|a écrit)\s*:\s*$/i;

const CLOSING =
  /^\s*(?:--|(?:(?:bien |très )?cordialement|(?:meilleures |sincères |mes )?salutations|bonne (?:journée|soirée|fin de)|au plaisir|à bientôt|(?:kind |best |warm )?regards|cheers|sincerely)(?!\p{L})[^.?]{0,40}|(?:merci|thanks|thank you|best)(?: (?:beaucoup|bien|again|so much|d['’]avance|à l['’]avance|in advance|(?:et|and) .{1,30}))?(?:[\s,.!]*|,\s*\p{Lu}[^.?]{0,40}))$/iu;

/** What a mail app or a company adds below a signature */
const DISCLAIMER =
  /^\s*(?:avis(?: de)? (?:confidentialité|important|juridique)|confidentialité|confidential|disclaimer|(?:this|ce|cet|le présent) (?:e-?mail|message|courriel)\s|sent from my|envoyé (?:de|depuis) mon|get outlook|obtenir outlook|télécharger outlook|unsubscribe|se désabonner)/i;

/** Addresses of a program: the lead is in the message, not in the sender */
const AUTOMATIC = /^(?:no-?reply|ne-?pas-?repondre|do-?not-?reply|notifications?|mailer|mailer-daemon|postmaster|wordpress|forms?|formulaires?)(?:[+._-].*)?@/i;

/** Providers whose addresses say nothing about the company of a person */
const PUBLIC_DOMAIN = /^(?:gmail|googlemail|outlook|hotmail|live|msn|yahoo|icloud|me|mac|aol|proton|protonmail|gmx|videotron|bell|sympatico|orange|free|laposte|wanadoo|sfr)\.[a-z.]+$/i;

/** The labels of a website form */
const FORM_FIELDS: [RegExp, 'firstName' | 'lastName' | 'name' | 'company' | 'jobTitle' | 'email' | 'phoneNumber' | 'website'][] = [
  [/^(?:first name|prénom)$/i, 'firstName'],
  [/^(?:last name|nom de famille)$/i, 'lastName'],
  [/^(?:name|full name|nom|nom complet|your name|votre nom)$/i, 'name'],
  [/^(?:company|company name|business|entreprise|société|compagnie|organisation|organization)$/i, 'company'],
  [/^(?:job title|title|poste|fonction)$/i, 'jobTitle'],
  [/^(?:e-?mail|email address|your email|courriel|adresse courriel|adresse e-?mail|votre courriel)$/i, 'email'],
  [/^(?:phone|phone number|telephone|téléphone|tél|tel|mobile|cell|cellulaire)$/i, 'phoneNumber'],
  [/^(?:website|site web|site)$/i, 'website'],
];

/** Below this label, the text is written by the person */
const FORM_MESSAGE = /^(?:message|your message|votre message|comments?|commentaires?|questions?|description)$/i;

const TITLE = /^(?:dre?|m|mr|mrs|ms|mme|mlle|me|prof)\.?\s+(?=\p{L})/iu;

/** Names of a mailbox shared by a team */
const SHARED_MAILBOX = /(?<!\p{L})(?:info|support|sales|ventes|service|team|équipe|contact|admin|administration|billing|facturation|comptabilité|marketing|office|reception|réception)(?!\p{L})/iu;

interface HeaderBlock extends Partial<Record<Header, string>> {
  start: number;
  end: number;
  from: string;
}

const addressIn = (text: string) => text.match(EMAIL)?.[0];

function readHeader(line: string | undefined): { kind: Header; value: string } | null {
  const [, name, value] = line?.match(HEADER_LINE) ?? [];
  const kind = name && (Object.keys(HEADERS) as Header[]).find((key) => HEADERS[key].test(name.trim()));
  return kind ? { kind, value: value!.trim() } : null;
}

/** Every "From: ... Subject: ..." of the text. "De : Montréal, à : Québec" in a message is not one. */
function findHeaders(lines: string[]): HeaderBlock[] {
  const blocks: HeaderBlock[] = [];
  for (let start = 0; start < lines.length; start++) {
    if (!readHeader(lines[start])) continue;

    const values: Partial<Record<Header, string>> = {};
    let last: Header | null = null;
    let end = start;
    for (; end < lines.length; end++) {
      const line = lines[end]!;
      const header = readHeader(line);
      if (header) {
        if (header.kind === 'from' && values.from !== undefined) break;
        values[header.kind] ??= header.value;
        last = header.kind;
      } else if (!line.trim()) {
        // Outlook can put a blank line between two headers
        if (!readHeader(lines[end + 1]) || (values.from !== undefined && values.subject !== undefined)) break;
      } else if (last && (/^\s/.test(line) || (last !== 'subject' && last !== 'from' && /@|;\s*$/.test(line)))) {
        // A long value goes on below
        values[last] = `${values[last]} ${line.trim()}`;
      } else break;
    }
    const { from } = values;
    if (from !== undefined && ((addressIn(from) && Object.keys(values).length > 1) || (values.subject !== undefined && (values.to ?? values.other) !== undefined))) {
      blocks.push({ ...values, start, end, from: from.replace(/\s+/g, ' ') });
    }
    start = Math.max(start, end - 1); // Never read the same lines twice
  }
  return blocks;
}

/** The name a mail app shows: "Lovelace, Ada", "TREMBLAY Jean", "Dr. Paul St-Pierre", or a business */
function readName(shown: string, email = ''): CapturedLead {
  let name = shown.replace(/["*<>]/g, ' ').replace(/\s+(?:via|par l['’]intermédiaire de)\s.*$/i, '').replace(/\s*\([^)]*\)\s*$/, '').replace(/\s+/g, ' ').trim();
  if (!/\p{L}{2}/u.test(name) || name.includes('@') || name.length > 100) return {};
  const site = PUBLIC_DOMAIN.test(email.split('@')[1] ?? '') ? '' : email.split('@')[1]?.split('.')[0]?.replace(/-/g, '').toLowerCase();
  if (isBusiness(name) || SHARED_MAILBOX.test(name) || /[&\d]/.test(name) || (site && name.toLowerCase().replace(/[^\p{L}]/gu, '') === site)) return { company: name };

  name = name.replace(TITLE, '');
  const [, last, first] = name.match(/^([^,]+), ([^,]+)$/) ?? [];
  if (last && first) name = `${first} ${last}`;
  else name = name.replace(/^(\p{Lu}[\p{Lu}'’-]+) (\p{Lu}[\p{Ll}'’-]+)$/u, '$2 $1');
  const words = name.split(' ');
  if (words.length > 5 || !words.every((word) => /^\p{L}[\p{L}'’.-]*$/u.test(word))) return {};
  // Typed all in capitals or all in lowercase
  const [firstName, ...rest] = words.map((word) =>
    word.length > 2 && word === word.toUpperCase() || name === name.toLowerCase()
      ? word.toLowerCase().replace(/(?<![\p{L}])\p{L}/gu, (letter) => letter.toUpperCase())
      : word);
  return { firstName: firstName!, ...(rest.length > 0 && { lastName: rest.join(' ') }) };
}

/** "Ada Lovelace <ada@example.com>", "Ada [mailto:ada@example.com]" */
function readContact(text: string): CapturedLead {
  const email = addressIn(text);
  const name = text.replace(/[<[(]?\s*(?:mailto:)?[^\s<>[\]()"]{1,64}@[^\s<>[\]()"]{1,255}\s*[>\])]?/gi, ' ');
  return { ...(email && { email }), ...readName(name, email) };
}

function readForm(lines: string[]): CapturedLead & { named?: boolean } {
  const values: Partial<Record<(typeof FORM_FIELDS)[number][1], string>> = {};
  for (const line of lines) {
    const [, label = '', value = ''] = line.match(HEADER_LINE) ?? [];
    if (FORM_MESSAGE.test(label.trim())) break;
    const field = FORM_FIELDS.find(([names]) => names.test(label.trim()))?.[1];
    if (field && value.trim()) values[field] ??= value.trim();
  }
  const { name, email, phoneNumber, website, ...lead } = values;
  const address = email && addressIn(email);
  const named = name && values.firstName ? { lastName: name } : name ? readName(name) : {};
  return {
    ...named,
    ...(name && Object.keys(named).length === 0 && { lastName: name }),
    ...lead,
    ...(address && { email: address }),
    ...(phoneNumber && phoneNumber.replace(/\D/g, '').length >= 7 && { phoneNumber: normalizePhoneNumber(phoneNumber) ?? phoneNumber }),
    ...(website && /^\S+\.\S{2,}$/.test(website) && { website: normalizeWebsite(website) }),
    ...((name || values.firstName || values.lastName) && { named: true }),
  };
}

/** What the sender wrote, without the messages they answer to: only this says who they are. */
function withoutQuotes(lines: string[]): string[] {
  const own: string[] = [];
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index]!;
    if (FORWARDED.test(line)) break;
    if (/^\s*>/.test(line)) continue;
    const length = /^\s*(?:on|le)\s/i.test(line) ? [1, 2, 3].find((count) => ATTRIBUTION.test(lines.slice(index, index + count).join(' '))) : undefined;
    if (length) {
      // The answer can be below the quote when each of its lines starts with ">"
      if (!/^\s*>/.test(lines.slice(index + length).find((next) => next.trim()) ?? '')) break;
      index += length - 1;
      continue;
    }
    own.push(line);
  }
  return own;
}

/** The end of the message, where people write who they are */
function findSignature(lines: string[]): string {
  const disclaimer = lines.findIndex((line) => DISCLAIMER.test(line));
  const filled = (disclaimer >= 0 ? lines.slice(0, disclaimer) : lines).filter((line) => line.trim());
  const closing = filled.map((line) => CLOSING.test(line)).lastIndexOf(true);
  return (closing >= 0 ? filled.slice(closing + 1) : filled.slice(-6)).join('\n');
}

const trimLines = (lines: string[]) => lines.join('\n').replace(/^\s*\n/, '').trim();

/** @param ownEmail The address of the user. The emails they or their colleagues wrote are not the lead's. */
export function parseEmail(text: string, ownEmail = ''): ReadEmail {
  const lines = text.replace(/\r\n?/g, '\n').replace(/[\u00a0\u202f]/g, ' ').replace(/[\u200b\u200e\u200f\ufeff]/g, '').split('\n');
  const headers = findHeaders(lines);
  const ownDomain = ownEmail.split('@')[1]?.toLowerCase() ?? '';
  const isMine = (address = '') => !!ownEmail && address.toLowerCase() === ownEmail.toLowerCase();
  const isColleague = (address = '') => !!ownDomain && !PUBLIC_DOMAIN.test(ownDomain) && address.toLowerCase().endsWith(`@${ownDomain}`);

  // The most recent email from outside, else a form, else a colleague, else the user
  const rank = ({ from }: HeaderBlock) => {
    const address = addressIn(from);
    return isMine(address) ? 3 : AUTOMATIC.test(address ?? '') ? 1 : isColleague(address) ? 2 : 0;
  };
  const header = headers.reduce<HeaderBlock | undefined>((best, next) => (!best || rank(next) < rank(best) ? next : best), undefined);
  const next = header && headers[headers.indexOf(header) + 1];
  const comment = header && trimLines(lines.slice(0, header.start).filter((line) => !FORWARDED.test(line)));
  const email = {
    ...(header && { from: header.from }),
    ...(header?.subject && { subject: header.subject }),
    ...(comment && { comment }),
    body: trimLines(lines.slice(header?.end ?? 0)),
  };

  if (header && rank(header) === 3) {
    // The user wrote to the lead: their own signature says nothing about the lead
    const recipient = readContact((header.to ?? '').split(/[;>]/)[0]!);
    return { ...email, lead: isMine(recipient.email) ? {} : recipient };
  }

  const message = withoutQuotes(lines.slice(header?.end ?? 0, next?.start));
  const sender = header ? readContact(header.from) : {};
  const automatic = !!header && rank(header) === 1;
  const { named, ...form } = readForm(message);
  const { phoneNumber } = parseLeadText(message.join('\n'), false);
  // The person who filled a form, whatever address the website sends it from
  if (named && (automatic || !header || (form.email && form.email.toLowerCase() !== sender.email?.toLowerCase()))) {
    return { ...email, lead: form };
  }

  const signature = parseLeadText(findSignature(message), false);
  if (isMine(signature.email)) delete signature.email;
  // The sender is sure. A signature completes it, but never changes the person.
  const { firstName, lastName, ...details } = signature;
  const person = !automatic && (sender.firstName || sender.company) ? {} : { ...(firstName && { firstName }), ...(lastName && { lastName }) };
  return { ...email, lead: { ...(phoneNumber && { phoneNumber }), ...details, ...person, ...(automatic ? form : sender) } };
}

/** What the notes of the lead keep of an email */
export function emailToNotes({ from, subject, comment, body }: ReadEmail, labels: { from: string; subject: string }): string {
  const headers = [from && `${labels.from} ${from}`, subject && `${labels.subject} ${subject}`].filter(Boolean).join('\n');
  return [comment, headers, body].filter(Boolean).join('\n\n');
}
