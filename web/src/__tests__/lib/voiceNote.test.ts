import { parseVoiceNote } from '@/lib/voiceNote'

/** A Saturday */
const TODAY = new Date(2026, 11, 26, 15, 0)
const read = (text: string) => parseVoiceNote(text, TODAY, 'Mia Roy')

it.each([
  ['Je viens de parler avec Ada Lovelace de Moteurs Tremblay. Son numéro est le 514-555-1212. Rappelle-la jeudi à 14 h.',
    { firstName: 'Ada', lastName: 'Lovelace', company: 'Moteurs Tremblay', phoneNumber: '+15145551212' }],
  ['I just spoke with Ada Lovelace from Acme Engines, her email is ada@acme.example. Call her Thursday.', { firstName: 'Ada', lastName: 'Lovelace', company: 'Acme Engines', email: 'ada@acme.example' }],
  ['Ici Mia Roy. J’ai rencontré Paul St-Pierre, il travaille chez Garage du Coin.', { firstName: 'Paul', lastName: 'St-Pierre', company: 'Garage du Coin' }],
  ['J’ai parlé avec Mia Roy puis appelé Ada.', { firstName: 'Ada' }],
  ['J’ai parlé à monsieur Tremblay de Laval.', { lastName: 'Tremblay' }],
  ['Rappeler Jean de la Fontaine chez Fables inc.', { firstName: 'Jean', lastName: 'de la Fontaine', company: 'Fables inc' }],
  ['Met with Grace Hopper at Navy Labs yesterday.', { firstName: 'Grace', lastName: 'Hopper', company: 'Navy Labs' }],
  ['Son courriel est ada point lovelace arobase exemple point com.', { email: 'ada.lovelace@exemple.com' }],
  ['Her email is ada at acme dot com and her phone is 212 555 0199.', { email: 'ada@acme.com', phoneNumber: '+12125550199' }],
  ['Met with Mary Smith at 10 AM. Follow up Monday.', { firstName: 'Mary', lastName: 'Smith' }],
  ['Spoke with Mary Smith at 2:30 today.', { firstName: 'Mary', lastName: 'Smith' }],
  ['Her company is called Acme Engines.', { company: 'Acme Engines' }],
  ['J’ai parlé avec Toitures Gagnon.', { company: 'Toitures Gagnon' }],
  ['J’ai appelé Bell Canada.', { company: 'Bell Canada' }],
  ['Il faut rappeler Mme. Roy jeudi.', { lastName: 'Roy' }],
  ['J’ai parlé à Marie Tremblay de Saint-Jérôme.', { firstName: 'Marie', lastName: 'Tremblay' }],
  ['She works at acme.com, call her.', { website: 'https://acme.com' }],
  ['Check out the website at johnsplumbing.com. Her email is mary@johnsplumbing.com.', { email: 'mary@johnsplumbing.com', website: 'https://johnsplumbing.com' }],
  ['Son email est marie tremblay arobase gmail point com.', {}],
  ['Il fait beau, je vais dîner à Montréal.', {}],
  ['', {}],
])('finds the lead in "%s"', (text, lead) => {
  expect(read(text).lead).toEqual(lead)
})

it.each([
  ['J’ai vu Ada hier. Il faut la rappeler jeudi à 14 h 30.', { title: 'La rappeler jeudi à 14 h 30', type: 'Call', dueDate: '2026-12-31', dueTime: '14:30' }],
  ['Spoke with Ada, she loves it, and we need to call her Thursday at 2 p.m.', { title: 'Call her Thursday at 2 p.m.', type: 'Call', dueDate: '2026-12-31', dueTime: '14:00' }],
  ['Rappelle-moi de lui envoyer la soumission demain.', { title: 'Lui envoyer la soumission demain', type: 'Email', dueDate: '2026-12-27' }],
  ['Send her a quote in two weeks.', { title: 'Send her a quote in two weeks', type: 'Email', dueDate: '2027-01-09' }],
  ['On a une réunion le 12 janvier à 9 heures.', { title: 'On a une réunion le 12 janvier à 9 heures', type: 'Meeting', dueDate: '2027-01-12', dueTime: '09:00' }],
  ['Follow up next week.', { title: 'Follow up next week', type: 'Follow-up', dueDate: '2026-12-28' }],
  ['Je dois le rencontrer mardi de la semaine prochaine.', { title: 'Le rencontrer mardi de la semaine prochaine', type: 'Meeting', dueDate: '2026-12-29' }],
  ['Relancer Ada.', { title: 'Relancer Ada', type: 'Follow-up' }],
  ['Meet them on March 3rd at noon.', { title: 'Meet them on March 3rd at noon', type: 'Meeting', dueDate: '2027-03-03', dueTime: '12:00' }],
  ['Faut la rappeler, idéalement samedi.', { title: 'La rappeler, idéalement samedi', type: 'Call', dueDate: '2027-01-02' }],
  ['Call her back at 2 on the 5th.', { title: 'Call her back at 2 on the 5th', type: 'Call', dueDate: '2027-01-05' }],
  ['Rappeler M. Roy jeudi à 14 h.', { title: 'Rappeler M. Roy jeudi à 14 h', type: 'Call', dueDate: '2026-12-31', dueTime: '14:00' }],
  ['Send Mrs. Smith the quote by Friday.', { title: 'Send Mrs. Smith the quote by Friday', type: 'Email', dueDate: '2027-01-01' }],
  ['Call her at 2 p.m. on Thursday.', { title: 'Call her at 2 p.m. on Thursday', type: 'Call', dueDate: '2026-12-31', dueTime: '14:00' }],
  ['Call her Thursday at 2 p.m. She is nice.', { title: 'Call her Thursday at 2 p.m.', type: 'Call', dueDate: '2026-12-31', dueTime: '14:00' }],
  ['I had a meeting with John Smith today. I need to send him the contract by Friday.', { title: 'Send him the contract by Friday', type: 'Email', dueDate: '2027-01-01' }],
  ['J’ai eu un appel avec Paul Gagnon aujourd’hui. Le rappeler vendredi.', { title: 'Le rappeler vendredi', type: 'Call', dueDate: '2027-01-01' }],
  ['On a eu une rencontre lundi. Je dois l’appeler vendredi.', { title: 'L’appeler vendredi', type: 'Call', dueDate: '2027-01-01' }],
  ['On a eu une réunion le 12 décembre. Rappeler Marie demain.', { title: 'Rappeler Marie demain', type: 'Call', dueDate: '2026-12-27' }],
  ['J’ai une réunion avec elle mardi à 10 h.', { title: 'J’ai une réunion avec elle mardi à 10 h', type: 'Meeting', dueDate: '2026-12-29', dueTime: '10:00' }],
  ['N’oublie pas de la rappeler jeudi.', { title: 'La rappeler jeudi', type: 'Call', dueDate: '2026-12-31' }],
  ['Her email is mary@acme.com. Email her the quote tomorrow.', { title: 'Email her the quote tomorrow', type: 'Email', dueDate: '2026-12-27' }],
  ['Call him Friday, January 8th at 10 AM.', { title: 'Call him Friday, January 8th at 10 AM', type: 'Call', dueDate: '2027-01-08', dueTime: '10:00' }],
  ['Rappeler Marie vendredi, le 8 janvier, à 10h.', { title: 'Rappeler Marie vendredi, le 8 janvier, à 10h', type: 'Call', dueDate: '2027-01-08', dueTime: '10:00' }],
  ['Call her next week, Thursday at 10 a.m.', { title: 'Call her next week, Thursday at 10 a.m.', type: 'Call', dueDate: '2026-12-31', dueTime: '10:00' }],
  ['Rappeler Marie jeudi le 7.', { title: 'Rappeler Marie jeudi le 7', type: 'Call', dueDate: '2027-01-07' }],
  ['Rappeler Marie le 5 janvier 2028 à 9h.', { title: 'Rappeler Marie le 5 janvier 2028 à 9h', type: 'Call', dueDate: '2028-01-05', dueTime: '09:00' }],
  ['Rappeler Ada dans deux mois.', { title: 'Rappeler Ada dans deux mois', type: 'Call', dueDate: '2027-02-26' }],
])('proposes the next step said in "%s"', (text, step) => {
  expect(read(text).nextStep).toEqual(step)
})

it.each([
  ['ce soir à 8 h', '20:00'], ['demain à 7 h le soir', '19:00'], ['tomorrow evening at 7:30', '19:30'], ['demain à 8 heures et demie', '08:30'], ['jeudi à midi trente', '12:30'],
  ['demain vers 9 heures moins quart', '08:45'], ['demain à deux heures de l’après-midi', '14:00'], ['tomorrow at 12:15 a.m.', '00:15'], ['demain à 25 h', undefined], ['tomorrow at 2', undefined],
])('reads the hour of "%s"', (when, time) => {
  expect(read(`Rappeler Ada ${when}`).nextStep?.dueTime).toBe(time)
})

it.each(['Il ne faut pas la rappeler avant jeudi.', 'Elle m’a demandé de ne pas l’appeler vendredi.', 'Don’t call her Friday.', 'Elle va me rappeler jeudi.', 'She said she will call me back Thursday.',
  'Her email is mary@acme.com.', 'Son email est ada@acme.example.', 'La réunion de mardi s’est bien passée.', 'La réunion s’est bien passée.', 'I had a call with Ada and it went well.', 'Elle s’appelle Ada.', 'Je lui ai envoyé la soumission hier.', 'I called her yesterday.', ''])(
  'proposes no next step for "%s"', (text) => {
    expect(read(text).nextStep).toBeUndefined()
  })

it('does not move to another month when the day does not exist', () => {
  expect(parseVoiceNote('Rappeler Ada le 31', new Date(2027, 1, 10)).nextStep?.dueDate).toBe('2027-03-31')
  expect(parseVoiceNote('Rappeler Ada dans un mois', new Date(2027, 0, 31)).nextStep?.dueDate).toBe('2027-02-28')
  expect(parseVoiceNote('Rappeler Ada le 30 février', TODAY).nextStep?.dueDate).toBeUndefined()
})

it.each(['Rappeler Ada '.repeat(20000), 'a'.repeat(200000), 'a point '.repeat(30000), 'le 5 '.repeat(40000), 'Ada '.repeat(50000), 'call, '.repeat(30000), 'a-'.repeat(25000), 'a.'.repeat(25000), 'a arobase '.repeat(20000), 'ne la rappelle '.repeat(10000), 'est '.repeat(40000)])('stays fast on a long text', (text) => {
  const start = Date.now()
  read(text)
  expect(Date.now() - start).toBeLessThan(2000)
})
