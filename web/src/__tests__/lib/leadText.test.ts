import { normalizePhoneNumber, parseLeadText } from '@/lib/leadText'

describe('parseLeadText', () => {
  it.each([
    ['an iPhone contact in French',
      ['9:41', '< Contacts   Modifier', 'Élodie Tremblay-Roy', 'Boréal Marketing', 'message  appeler  vidéo  courriel', 'mobile', '+33 6 12 34 56 78', 'courriel', 'elodie@boreal.example'],
      { firstName: 'Élodie', lastName: 'Tremblay-Roy', company: 'Boréal Marketing', phoneNumber: '+33612345678', email: 'elodie@boreal.example' }],
    ['an Android contact in English',
      ['10:15 LTE 85%', "Liam O'Brien", 'Call  Text  Video  Email', '+44 (0)20 7946 0958', 'Mobile', 'liam.obrien@example.com', 'Work'],
      { firstName: 'Liam', lastName: "O'Brien", phoneNumber: '+442079460958', email: 'liam.obrien@example.com' }],
    ['a Maps card in French',
      ['Café Olimpico', '4,6 ★★★★★ (3 214)', 'Café · $', 'Itinéraire  Démarrer  Appeler', '124 Rue Saint-Viateur O, Montréal, QC H2T 2L1', 'Ouvert · Ferme à 23:00', 'cafeolimpico.com', '(514) 495-0746'],
      { company: 'Café Olimpico', website: 'https://cafeolimpico.com', phoneNumber: '+15144950746' }],
    ['a Maps card in English, for a business named after a person',
      ['Joe Beef', '4.5 ★★★★☆ (1,987)', 'Restaurant', 'Directions  Start  Call', '2491 Notre-Dame St W', '+1 514-935-6504', 'www.joebeef.example'],
      { company: 'Joe Beef', website: 'https://www.joebeef.example', phoneNumber: '+15149356504' }],
    ['a LinkedIn profile in English',
      ['Priya Sharma (She/Her) • 2nd', 'Senior Engineer at Northwind Robotics | Speaker', 'Toronto, Ontario, Canada · Contact info', '500+ connections', 'Connect  Message  More', 'linkedin.com/in/priya-sharma'],
      { firstName: 'Priya', lastName: 'Sharma', jobTitle: 'Senior Engineer', company: 'Northwind Robotics' }],
    ['a LinkedIn profile in French',
      ['Marc-André de la Durantaye', 'Directeur des ventes chez Groupe Laurentides', 'Québec, Canada · Coordonnées', 'Se connecter  Message  Plus'],
      { firstName: 'Marc-André', lastName: 'de la Durantaye', jobTitle: 'Directeur des ventes', company: 'Groupe Laurentides' }],
    ['a LinkedIn headline on two lines',
      ['Marc-André Dubois · 2e', 'Directeur des ventes chez Groupe', 'Laurentides', 'Québec, Québec, Canada · Coordonnées', 'Se connecter  Message  Plus'],
      { firstName: 'Marc-André', lastName: 'Dubois', jobTitle: 'Directeur des ventes', company: 'Groupe Laurentides' }],
    ['a chat in French',
      ['14:02', '+1 438 555 0199', 'en ligne', 'Bonjour, je m\'appelle Fatima Benali de chez Atlas Déco.', 'Rappelez-moi demain svp', 'Mon courriel: fatima@atlas.example'],
      { firstName: 'Fatima', lastName: 'Benali', company: 'Atlas Déco', phoneNumber: '+14385550199', email: 'fatima@atlas.example' }],
    ['a chat in English',
      ['Today 2:15 PM', "Hi, I'm Noah from Brightside.", 'Can you call me at 212-555-0147?', 'Delivered'],
      { firstName: 'Noah', company: 'Brightside', phoneNumber: '+12125550147' }],
    ['a business sign above a name',
      ['ACME AUTO WASH', 'Jean Luc Picard', '5143883819'],
      { firstName: 'Jean', lastName: 'Luc Picard', company: 'ACME AUTO WASH', phoneNumber: '+15143883819' }],
    ['a business with a common word in its name',
      ['Downtown Consultant Service Shop', 'Call 514-388-3819'],
      { company: 'Downtown Consultant Service Shop', phoneNumber: '+15143883819' }],
    ['a name below a phone, an email, a website and numbers',
      ['514-388-3819', 'info@shop.example', 'https://shop.example', '123 456', 'Marie Curie'],
      { firstName: 'Marie', lastName: 'Curie', email: 'info@shop.example', phoneNumber: '+15143883819', website: 'https://shop.example' }],
  ])('reads %s', (_name, lines, expected) => {
    expect(parseLeadText(lines.join('\n'))).toEqual(expected)
  })

  it.each([
    ['an hour below a number', '+33 6 12 34 56 78\n14:02', { phoneNumber: '+33612345678' }],
    ['an hour beside a number', '14:02 +1 438 555 0199 10:45', { phoneNumber: '+14385550199' }],
    ['the battery below a number', '+41 79 123 45 67\n85', { phoneNumber: '+41791234567' }],
    ['two numbers', '514 555 1212\n438 555 0199', { phoneNumber: '+15145551212' }],
    ['a number cut at its dash', 'Call me at 212-555-\n0147?', { phoneNumber: '+12125550147' }],
    ['a greeting before an introduction', 'Hi Sarah, this is John Miller from Acme', { firstName: 'John', lastName: 'Miller', company: 'Acme' }],
    ['a greeting in French', 'Bonjour Marie\nje suis Paul Roy de chez Acme', { firstName: 'Paul', lastName: 'Roy', company: 'Acme' }],
    ['an introduction cut by the screen', "Bonjour, je m'appelle Fatima\nBenali de chez Atlas\nDéco.", { firstName: 'Fatima', lastName: 'Benali', company: 'Atlas Déco' }],
    ['a new message after an introduction', "I'm Noah from Brightside\nCan you call me?", { firstName: 'Noah', company: 'Brightside' }],
    ['a place after an introduction', 'Je suis Marie Tremblay de Montréal', { firstName: 'Marie', lastName: 'Tremblay' }],
    ['the buttons below a contact', 'Marie Tremblay\nmobile\n(514) 555-1212\nEnvoyer un message\nPartager le contact\nAnniversaire', { firstName: 'Marie', lastName: 'Tremblay', phoneNumber: '+15145551212' }],
    ['a trade below a contact', 'Jean Tremblay\nPlombier\nmobile\n(514) 555-1212', { firstName: 'Jean', lastName: 'Tremblay', jobTitle: 'Plombier', phoneNumber: '+15145551212' }],
    ['a contact in capitals', 'JEAN TREMBLAY\nmobile\n(514) 555-1212', { firstName: 'Jean', lastName: 'Tremblay', phoneNumber: '+15145551212' }],
    ['the search bar of Maps', 'Rechercher ici\nRestaurant Pastaga\n4,5 (230)', { company: 'Restaurant Pastaga' }],
    ['directions in a chat', "Marie Roy\nVoici l'itinéraire pour demain", { firstName: 'Marie', lastName: 'Roy' }],
    ['a banner above a profile', 'Data Science\nPriya Sharma\nSenior Engineer at Northwind', { firstName: 'Priya', lastName: 'Sharma', jobTitle: 'Senior Engineer', company: 'Northwind' }],
    ['a sentence before a title', 'David Lee\nI look at Software | Product Manager at Stripe', { firstName: 'David', lastName: 'Lee', jobTitle: 'Product Manager', company: 'Stripe' }],
  ])('is not misled by %s', (_name, text, expected) => expect(parseLeadText(text)).toEqual(expected))

  it.each([
    'Merci Paul', 'Bonne Journée', 'Good Morning', 'Joyeux Noël', 'Mon Oct 12', 'Wed Dec 24', 'Block Caller', "C'est Parfait merci", "I'm Good thanks",
    'This is Great', 'Je ne peux pas demain car je travaille', 'Our company is growing', 'Ok, I will take the car', 'Je cherche un service de paie',
    'I will ask the owner', 'Salut! Mon associé sera là', 'ada @example.com', 'facebook.com/marie.roy',
  ])('finds no lead in "%s"', (text) => expect(parseLeadText(text)).toEqual({}))

  it('takes the website that is shown, never the domain of the email', () => {
    expect(parseLeadText('ada@gmail.com\nwww.engines.example').website).toBe('https://www.engines.example')
    expect(parseLeadText('ada@gmail.com').website).toBeUndefined()
  })

  it('leaves the fields empty when nothing says what they are', () => {
    for (const text of ['', '\n \n', '~ | =', 'On se voit demain.je pense que oui', '4111 1111 1111 1111', '2026-12-26 10:45', 'See you in October, it will be cool'])
      expect(parseLeadText(text)).toEqual({})
  })
})

describe('normalizePhoneNumber', () => {
  it.each([
    ['06 12 34 56 78', '+33612345678'],
    ['0033 6 12 34 56 78', '+33612345678'],
    ['+44 (0)20 7946 0958', '+442079460958'],
    ['+213 555 12 34 56', '+213555123456'],
    ['1-800-555-0199', '+18005550199'],
  ])('%s is %s', (typed, stored) => expect(normalizePhoneNumber(typed)).toBe(stored))

  it.each(['0612345678', '1145551212', '+1 5551212', '+0 123 456 789'])('does not guess the country of %s', (typed) =>
    expect(normalizePhoneNumber(typed)).toBeNull())
})
