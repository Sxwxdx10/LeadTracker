import { emailToNotes, parseEmail } from '@/lib/emailText'

const GMAIL_FR = `Un bon lead, appelle jeudi

---------- Message transféré ---------
De : Ada Lovelace <ada@engines.example>
Date: mar. 5 janv. 2027 à 09:12
Objet: Demande de soumission
À : Mia Roy <mia@example.com>


Bonjour Mia,

Pouvez-vous nous envoyer une soumission pour 12 machines ?

Cordialement,
Ada Lovelace
Directrice des achats
Analytical Engines Inc.
514 555-1212 poste 4
www.engines.example`

const OUTLOOK_EN = `From: Tremblay, Jean <jean.tremblay@acme.example>
Sent: Tuesday, January 5, 2027 9:12 AM
To: Mia Roy <mia@example.com>
Cc: Luc Roy <luc@example.com>
Subject: Quote for
 the new office

Hi Mia,

We would like a quote. My number is (418) 555-7788.

Thanks,
Jean

From: Mia Roy <mia@example.com>
Sent: Monday, January 4, 2027 8:00 AM
To: Jean Tremblay
Subject: Hello

Call me at 450 555-0000
Mia Roy
Sales Director at Relansly`

const APPLE_EN = `Begin forwarded message:

From: "Zoé O'Brien" <zoe@example.org>
Subject: Meeting
Date: January 5, 2027 at 9:12:00 AM EST
To: mia@example.com

Can we meet?
`

const WEB_FORM = `From: Acme Website <no-reply@acme-site.example>
Date: 5 Jan 2027
Subject: New contact form submission

Name: Grace Hopper
Company: Navy
Email: grace@navy.example
Phone: 212-555-0199
Message: Please call me back`

describe('parseEmail', () => {
  it('reads an email forwarded with Gmail in French, its signature and the comment above it', () => {
    const email = parseEmail(GMAIL_FR, 'mia@example.com')

    expect(email).toMatchObject({ from: 'Ada Lovelace <ada@engines.example>', subject: 'Demande de soumission', comment: 'Un bon lead, appelle jeudi' })
    expect(email.body).toMatch(/^Bonjour Mia,[\s\S]*www\.engines\.example$/)
    expect(email.lead).toEqual({
      firstName: 'Ada', lastName: 'Lovelace', email: 'ada@engines.example', jobTitle: 'Directrice des achats',
      company: 'Analytical Engines Inc.', phoneNumber: '+15145551212', website: 'https://www.engines.example',
    })
  })

  it('reads an Outlook conversation without taking the contact of the earlier message', () => {
    const email = parseEmail(OUTLOOK_EN, 'mia@example.com')

    expect(email.subject).toBe('Quote for the new office')
    expect(email.body).toContain('Call me at 450 555-0000')
    expect(email.lead).toEqual({ firstName: 'Jean', lastName: 'Tremblay', email: 'jean.tremblay@acme.example', phoneNumber: '+14185557788' })
  })

  it('reads an email forwarded with Apple Mail', () => {
    expect(parseEmail(APPLE_EN)).toEqual({
      from: '"Zoé O\'Brien" <zoe@example.org>', subject: 'Meeting', body: 'Can we meet?',
      lead: { firstName: 'Zoé', lastName: "O'Brien", email: 'zoe@example.org' },
    })
  })

  it('takes the person who filled a website form, not the address that sent it', () => {
    expect(parseEmail(WEB_FORM).lead).toEqual({
      firstName: 'Grace', lastName: 'Hopper', company: 'Navy', email: 'grace@navy.example', phoneNumber: '+12125550199',
    })
  })

  it('skips the email the user wrote to forward the one of the lead', () => {
    const email = parseEmail(`From: Mia Roy <Mia@Example.com>\nTo: Luc\nSubject: Fwd: Prix\n\nÀ suivre\n\n${GMAIL_FR.split('\n').slice(2).join('\n')}`, 'mia@example.com')

    expect(email).toMatchObject({ subject: 'Demande de soumission', comment: 'From: Mia Roy <Mia@Example.com>\nTo: Luc\nSubject: Fwd: Prix\n\nÀ suivre', lead: { firstName: 'Ada', email: 'ada@engines.example' } })
  })

  it('reads only the signature when the email was copied without its header', () => {
    const email = parseEmail('Hello,\n\nThe price of Blue Widgets is too high.\n\nBest regards,\nGrace Hopper\ngrace@navy.example')

    expect(email).toEqual({
      body: 'Hello,\n\nThe price of Blue Widgets is too high.\n\nBest regards,\nGrace Hopper\ngrace@navy.example',
      lead: { firstName: 'Grace', lastName: 'Hopper', email: 'grace@navy.example' },
    })
  })

  it.each([
    ['ada@example.com', { email: 'ada@example.com' }],
    ['Ada <ada@example.com>', { firstName: 'Ada', email: 'ada@example.com' }],
    ['ADA LOVELACE <ada@example.com>', { firstName: 'Ada', lastName: 'Lovelace', email: 'ada@example.com' }],
    ['Garage Tremblay inc. [mailto:info@garage.example]', { company: 'Garage Tremblay inc.', email: 'info@garage.example' }],
    ['Ada Lovelace via LinkedIn <ada@example.com>', { firstName: 'Ada', lastName: 'Lovelace', email: 'ada@example.com' }],
  ])('reads the sender %s', (from, lead) => {
    expect(parseEmail(`*From:* ${from}\n*Subject:* Hi\n\nOk`).lead).toEqual(lead)
  })

  it('does not take a message for a header, and accepts an empty text', () => {
    expect(parseEmail('De : la part de tous\nbonjour')).toEqual({ body: 'De : la part de tous\nbonjour', lead: {} })
    expect(parseEmail('  \n')).toEqual({ body: '', lead: {} })
  })

  const HEADER = 'De : Ada Lovelace <ada@x.example>\nObjet : Prix\n\n'
  const ADA = { firstName: 'Ada', lastName: 'Lovelace', email: 'ada@x.example' }
  const leadOf = (text: string) => parseEmail(text, 'mia@relansly.example').lead

  it.each([
    ['a company written "inc."', 'Bonjour\n\nCordialement,\nAda Lovelace\nMoteurs Tremblay inc.', { company: 'Moteurs Tremblay inc.' }],
    ['a confidentiality notice', 'Bonjour\n\nCordialement,\nAda Lovelace\nDirectrice des achats\nMoteurs Tremblay Inc.\n514 555-1212\n\nAvis de confidentialité : ce courriel est confidentiel.',
      { jobTitle: 'Directrice des achats', company: 'Moteurs Tremblay Inc.', phoneNumber: '+15145551212' }],
    ['an earlier message, cut in two lines', 'Oui.\n\nLe mar. 5 janv. 2027 à 09:12, Mia Roy <mia@relansly.example>\na écrit :\n\nBonjour Ada,\n\nCordialement,\nMia Roy\nDirectrice des ventes\nRelansly Inc.\n450 555-0000', {}],
    ['the same in English', 'Yes.\n\nOn Tue, Jan 5, 2027 at 9:12 AM Mia Roy <mia@relansly.example>\nwrote:\n\nMia Roy\n450 555-0000', {}],
    ['an answer below the quote', 'On Mon, Jan 4, 2027 at 8:00 AM Mia Roy <mia@relansly.example> wrote:\n> Call me at 450 555-0000\n\nSure. 514 555-1212\nAda Lovelace', { phoneNumber: '+15145551212' }],
    ['a trip in the message', 'De : Montréal\nÀ : Québec\nDate : lundi\nPrix : 100\n\nMerci,\nAda Lovelace\n514 555-1212', { phoneNumber: '+15145551212' }],
    ['a sentence that starts with thanks', 'Merci de rappeler Paul Durand\n\nBonne journée\nAda', {}],
  ])('is not misled by %s', (_, message, details) => {
    expect(leadOf(HEADER + message)).toEqual({ ...ADA, ...details })
  })

  it('takes the person a user wrote to, not the user', () => {
    expect(leadOf('From: Mia Roy <mia@relansly.example>\nSent: Mon\nTo: Ada Lovelace <ada@x.example>; Luc <luc@x.example>\nSubject: Quote\n\nHere is our price.\n\nRegards,\nMia Roy\nRelansly Inc.\n450 555-0000')).toEqual(ADA)
  })

  it('looks below a colleague who forwarded the email, unless the domain is public', () => {
    const forwarded = (domain: string) => `From: Luc Roy <luc@${domain}>\nTo: Mia\nSubject: Fwd: Prix\n\nPour toi\n\nLuc Roy\n450 555-0000\n\n${HEADER}Bonjour`
    expect(leadOf(forwarded('relansly.example'))).toEqual(ADA)
    expect(parseEmail(forwarded('gmail.com'), 'mia@gmail.com').lead).toEqual({ firstName: 'Luc', lastName: 'Roy', email: 'luc@gmail.com', phoneNumber: '+14505550000' })
  })

  it('keeps every message above the one of the lead', () => {
    const mine = (text: string) => `From: Mia Roy <mia@relansly.example>\nTo: Ada\nSubject: Prix\n\n${text}\n\n`
    const { comment, lead } = parseEmail(`${mine('Final price is 900.')}${mine('Reminder.')}${HEADER}Hi`, 'mia@relansly.example')
    expect(comment).toMatch(/Final price is 900\.[\s\S]*Reminder\./)
    expect(lead).toEqual(ADA)
  })

  const GRACE = { firstName: 'Grace', lastName: 'Hopper', email: 'grace@navy.example' }
  it.each([
    ['first and last names apart', 'De : WordPress <wordpress@site.example>\nObjet : Contact\n\nPrénom : Grace\nNom : Hopper\nCourriel : grace@navy.example', {}],
    ['the last name first', 'De : WordPress <wordpress@site.example>\nObjet : Contact\n\nNom : Hopper\nPrénom : Grace\nCourriel : grace@navy.example', {}],
    ['the mailbox of the website', 'De : Plomberie Roy <info@plomberieroy.example>\nObjet : Contact\n\nNom : Grace Hopper\nCourriel : grace@navy.example', {}],
    ['a sender inside the message', 'From: WordPress <wordpress@site.example>\nSubject: New message\n\nFrom: Grace Hopper <grace@navy.example>\nSubject: Prix\n\nMessage Body:\nHello', {}],
    ['labels in the message', 'From: <no-reply@site.example>\nSubject: Form\n\nName: Grace Hopper\nEmail: grace@navy.example\nPhone: 212-555-0199\nMessage: Hello\nSite: the old mill\nPhone: call after 5', { phoneNumber: '+12125550199' }],
  ])('reads a website form with %s', (_, text, details) => {
    expect(leadOf(text)).toEqual({ ...GRACE, ...details })
  })

  it.each([
    ['Paul St-Pierre', 'Paul', 'St-Pierre'], ['St-Pierre, Paul', 'Paul', 'St-Pierre'], ['Marc Bureau', 'Marc', 'Bureau'], ['TREMBLAY Jean', 'Jean', 'Tremblay'],
    ['April Jones', 'April', 'Jones'], ['Sylvie Mars', 'Sylvie', 'Mars'], ['ada lovelace', 'Ada', 'Lovelace'], ['Dr. Ada Lovelace', 'Ada', 'Lovelace'],
    ['Ada Lovelace (Acme)', 'Ada', 'Lovelace'], ['Jean de la Fontaine', 'Jean', 'de la Fontaine'],
  ])('reads %s as a person', (name, firstName, lastName) => {
    expect(leadOf(`From: ${name} <x@y.example>\nSubject: Hi\n\nOk`)).toEqual({ firstName, lastName, email: 'x@y.example' })
  })

  it.each([['Équipe Acme', 'a@y.example'], ['Joe Beef', 'info@joebeef.example'], ['Roy & Fils', 'a@y.example']])('reads %s as a business', (company, email) => {
    expect(leadOf(`From: ${company} <${email}>\nSubject: Hi\n\nOk`)).toEqual({ company, email })
  })

  it.each([
    ['blank lines', 'From: Ada Lovelace <ada@x.example>\n\nSent: Monday\n\nTo: Mia\n\nSubject: Quote\n\nHi, call me.'],
    ['attachments', 'From: Ada Lovelace <ada@x.example>\nSent: Monday\nAttachments: plan.pdf\nSubject: Quote\n\nHi, call me.'],
    ['many recipients', 'From: Ada Lovelace <ada@x.example>\nTo: Mia <mia@relansly.example>;\nLuc <luc@relansly.example>\nSubject: Quote\n\nHi, call me.'],
  ])('reads an Outlook header with %s', (_, text) => {
    expect(parseEmail(text)).toMatchObject({ subject: 'Quote', body: 'Hi, call me.', lead: ADA })
  })

  it.each([
    ['words', `${'on '.repeat(20000)}\n${'a '.repeat(20000)}`], ['no space', 'a'.repeat(200000)], ['senders', 'From: x\n'.repeat(20000)],
    ['recipients', 'To: x\n'.repeat(20000)], ['an interview', 'A: oui je suis\n'.repeat(13000)], ['addresses', 'a@b'.repeat(50000)], ['quotes', 'On x\n'.repeat(40000)],
    ['digits', '1 '.repeat(100000)], ['capitals', 'Ada '.repeat(50000)],
  ])('stays fast on a long text made of %s', (_, text) => {
    const start = Date.now()
    parseEmail(text)
    expect(Date.now() - start).toBeLessThan(2000)
  })
})

it('keeps the comment, the sender, the subject and the message in the notes', () => {
  const labels = { from: 'De :', subject: 'Objet :' }
  expect(emailToNotes({ from: 'Ada', subject: 'Prix', comment: 'Urgent', body: 'Bonjour', lead: {} }, labels)).toBe('Urgent\n\nDe : Ada\nObjet : Prix\n\nBonjour')
  expect(emailToNotes({ body: 'Bonjour', lead: {} }, labels)).toBe('Bonjour')
})
