/** Reminder days, snoozes, automatic posting rules and the email limit. No network or database: npx tsx scripts/test-delivery.ts */
import { dueDay, lagosMidnight } from '../src/lib/reminders'
import { autoDue } from '../src/lib/social/schedule'
import { accountReserve } from '../src/lib/mail-room'
import { newMatchesMail } from '../src/lib/email'

let bad = 0, n = 0
const ok = (name: string, pass: boolean) => { n++; if (!pass) { bad++; console.log('FAIL', name) } }

const days = [30, 14, 7, 2]
ok('a reminder is due on its day', dueDay(days, 7, 0) === 7)
ok('nothing is due between days', dueDay(days, 6, 0) === null && dueDay(days, 8, 0) === null)
ok('one missed day is caught up', dueDay(days, 6, 1) === 7)
ok('a day further back than the break is not', dueDay(days, 5, 1) === null)
ok('only the nearest reminder is caught up', dueDay([7, 3, 1], 1, 5) === 1 && dueDay([7, 5, 3], 4, 3) === 5)

const at = (s: string) => new Date(s)
ok('snooze in the afternoon ends before tomorrow’s run', lagosMidnight(1, at('2026-12-31T15:00:00Z')).toISOString() === '2026-12-31T23:00:00.000Z')
ok('snooze just after midnight in Lagos waits a day', lagosMidnight(1, at('2026-12-31T23:30:00Z')).toISOString() === '2027-01-01T23:00:00.000Z')
ok('three days', lagosMidnight(3, at('2026-12-30T08:00:00Z')).toISOString() === '2027-01-01T23:00:00.000Z')

const now = Date.now()
const post = (o: object) => ({ confirmed: true, postedAt: null, scheduledFor: null, autoTries: 0, buffer: [] as object[], updatedAt: new Date(now - 36e5), ...o }) as Parameters<typeof autoDue>[0]
const refused = { postId: null, error: 'x' }, unsure = { ...refused, unsure: true }, taken = { postId: '1', error: null }
ok('a new post is sent', autoDue(post({}), now))
ok('an unchecked post waits for a person', !autoDue(post({ confirmed: false }), now))
ok('a cancelled post stays cancelled', !autoDue(post({ autoTries: 99 }), now))
ok('one staff scheduled is left alone', !autoDue(post({ scheduledFor: new Date(), buffer: [refused] }), now))
ok('a refused channel is tried again', autoDue(post({ autoTries: 1, buffer: [taken, refused] }), now))
ok('but not at once', !autoDue(post({ autoTries: 1, buffer: [refused], updatedAt: new Date(now - 6e4) }), now))
ok('never when Buffer may have it', !autoDue(post({ autoTries: 1, buffer: [taken, unsure] }), now))
ok('gives up after 4 tries', !autoDue(post({ autoTries: 4, buffer: [refused] }), now))

ok('a fifth is kept for account mail', accountReserve(100) === 20 && accountReserve(5000) === 200)
const item = { id: 'a', title: '<b>X</b>', hostOrg: 'H', country: 'C', category: 'SCHOLARSHIP', fellowship: false, fundingType: 'Full', salary: null, deadline: null, score: 90, reasons: ['r'] }
const one = newMatchesMail({ to: 'a@b.c', name: 'N', items: [item], more: 0 }), many = newMatchesMail({ to: 'a@b.c', name: 'N', items: [item, item], more: 3 })
ok('titles are escaped', !one.html.includes('<b>X') && one.html.includes('&lt;b&gt;X'))
ok('counts everything', many.subject.startsWith('5 new') && many.html.includes('See all 5'))
console.log(`${n - bad}/${n} passed`)
process.exit(bad ? 1 : 0)
