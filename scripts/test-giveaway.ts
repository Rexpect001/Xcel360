/** Giveaway rules: one person per email and phone, real names, grading and prizes. No network or database: npx tsx scripts/test-giveaway.ts */
import { EntryForm, GiveawayForm, STARTER_QUESTIONS, emailKey, grade, phoneKey, pickPrize, stateOf } from '../src/lib/giveaway/core'

let bad = 0, n = 0
const ok = (name: string, pass: boolean) => { n++; if (!pass) { bad++; console.log('FAIL', name) } }
ok('Gmail dots and plus are one inbox', emailKey('Ada.Obi+2@Gmail.com') === emailKey('adaobi@googlemail.com'))
ok('dots matter elsewhere', emailKey('a.b@yahoo.com') !== emailKey('ab@yahoo.com'))
ok('Nigerian numbers, every way of typing', new Set(['08031234567', '+234 803 123 4567', '2348031234567', '002348031234567', '+234 0803 123 4567'].map(phoneKey)).size === 1 && phoneKey('08031234567') === '2348031234567')
ok('other countries', phoneKey('+44 7700 900123') === '447700900123')
ok('not a number', phoneKey('12345') === null && phoneKey('hello') === null)
const form = { fullName: 'Ada  Obi', email: 'a@b.co', phone: '08031234567', agree: true }
const names = (fullName: string) => EntryForm.safeParse({ ...form, fullName }).success
ok('real names', names('Ada Obi') && names('Oluwatòbi O’Neil-Ade') && names('Adaeze N. Obi'))
ok('no nicknames', !names('Ada') && !names('Ada O') && !names('KingAda99 Obi') && !names('www.win.com now'))
ok('spaces are tidied', EntryForm.parse(form).fullName === 'Ada Obi')
ok('agreement is needed', !EntryForm.safeParse({ ...form, agree: false }).success)
ok('grading', grade(STARTER_QUESTIONS, STARTER_QUESTIONS.map((q) => q.answer)) === 5 && grade(STARTER_QUESTIONS, [9, 9, 9, 9, 9]) === 0 && grade(STARTER_QUESTIONS, []) === 0)
const p = [{ id: 1, quantity: 2, won: 2 }, { id: 2, quantity: 3, won: 1 }, { id: 3, quantity: 1, won: 0 }]
ok('only prizes that are left', [0, 1, 2].map((r) => pickPrize(p, r)?.id).join() === '2,2,3' && pickPrize(p, 3) === null)
const t = (s: string) => new Date(s), g = { startsAt: t('2027-01-01'), endsAt: t('2027-01-02') }
ok('open times', stateOf(g, t('2026-12-31')) === 'soon' && stateOf(g, t('2027-01-01')) === 'open' && stateOf(g, t('2027-01-02')) === 'closed')
const set = { title: 'Abc', intro: 'Abc', startsAt: '2027-01-01T10:00:00+01:00', endsAt: '2027-01-02T10:00:00+01:00', winChance: 5, passMark: 3, questions: STARTER_QUESTIONS, prizes: [{ label: 'Card', quantity: 1 }] }
const why = (x: object) => { const r = GiveawayForm.safeParse({ ...set, ...x }); return r.success ? '' : r.error.issues[0].message }
ok('a good giveaway is accepted', why({}) === '')
ok('mistakes are explained', why({ endsAt: set.startsAt }).includes('after the start') && why({ passMark: 6 }).includes('pass mark') && why({ winChance: null }).includes('chance') && why({ prizes: [{ label: 'Card', quantity: null }] }).includes('how many') && why({ startsAt: '' }).includes('date'))
console.log(`${n - bad}/${n} passed`)
process.exit(bad ? 1 : 0)
