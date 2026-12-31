/** Opportunity Finder rules. No network, database or AI: npx tsx scripts/test-finder.ts */
import { factPages, isOnPage, judge, realDate, sameListing, sameRound, type Listed } from '../src/lib/finder/checks'
import { isDue, lastDue, takeTurns } from '../src/lib/finder/run'
import { pageLinks, robotsAllow, isBlockedAddress, toText } from '../src/lib/social/fetch-page'
import type { PageFacts } from '../src/lib/finder/read'

let bad = 0, n = 0
const ok = (name: string, pass: boolean) => { n++; if (!pass) { bad++; console.log('FAIL', name) } }
const today = '2026-12-30'
const page = {
  url: 'https://www.example.ac.uk/award', links: [{ url: 'https://apply.example.ac.uk/', text: 'Apply' }, { url: 'https://forms.other.com/x', text: 'Form' }],
  text: 'The Example Award covers tuition and living costs. Applications close on 15 March 2027. Citizens of all Commonwealth countries may apply.',
}
const facts: PageFacts = {
  single: true, applications: 'open', opens: null, kind: 'SCHOLARSHIP', title: 'Example Award 2027', hostOrg: 'Example', country: 'United Kingdom',
  fundingType: 'Fully funded', fundingQuote: 'covers tuition and living costs', field: 'General', fieldTags: [], programLevel: ['Masters'],
  deadline: '2027-03-15', deadlineQuote: 'Applications close on 15 March 2027', africans: 'can_apply', africansQuote: 'Citizens of all Commonwealth countries may apply', feeQuote: null,
  eligibility: '• x', description: 'y', requiredDocs: [], applyLink: 0, salary: null, note: null,
}
const j = (f: Partial<PageFacts>, open: Listed[] = []) => judge({ ...facts, ...f }, page, open, today)
const skipped = (f: Partial<PageFacts>, open?: Listed[]) => { const v = j(f, open); return v.status === 'SKIPPED' ? v : null }
const warns = (f: Partial<PageFacts>, open?: Listed[]) => { const v = j(f, open); return v.status === 'PENDING' ? v.warnings.map((w) => w.text).join(' | ') : 'SKIPPED' }
const live = (o: Partial<Listed>): Listed => ({ id: 'a', title: 'The Example Award', applicationLink: 'https://x.org', deadline: new Date('2027-03-15'), category: 'SCHOLARSHIP', ...o })

ok('clean page has no warnings', warns({}) === '')
ok('apply link used', (() => { const v = j({}); return v.status === 'PENDING' && v.data.applicationLink === 'https://apply.example.ac.uk/' })())
ok('made-up link number falls back to the page', (() => { const v = j({ applyLink: 99 }); return v.status === 'PENDING' && v.data.applicationLink === page.url })())
ok('invented deadline quote is caught', /exact words on the page/.test(warns({ deadlineQuote: 'Closes 1 April 2027' })))
ok('invented funding is caught', /fully funded/.test(warns({ fundingQuote: 'pays for flights' })))
ok('no deadline is flagged', /does not give a full deadline/.test(warns({ deadline: null })))
ok('impossible date is treated as none', /does not give a full deadline/.test(warns({ deadline: '2027-02-31' })))
ok('fee is flagged', /fee/.test(warns({ feeQuote: 'Pay $50' })))
ok('other website is flagged', /other\.com/.test(warns({ applyLink: 1 })))
ok('closing soon is flagged', /less than a week/.test(warns({ deadline: '2027-01-02' })))
ok('past deadline skipped', /deadline was/.test(skipped({ deadline: '2026-12-01' })?.reason ?? ''))
ok('today is not past', j({ deadline: today }).status === 'PENDING')
ok('closed skipped, read again', skipped({ applications: 'closed' })?.recheckDays === 14)
ok('opens later: read again then', skipped({ applications: 'not_open_yet', opens: '2027-01-10' })?.recheckDays === 11)
ok('opens far away: at most 30 days', skipped({ applications: 'not_open_yet', opens: '2027-08-01' })?.recheckDays === 30)
ok('Africans excluded', skipped({ africans: 'cannot_apply' })?.recheckDays === null)
ok('same award and date skipped', /Already/.test(skipped({}, [live({})])?.reason ?? ''))
ok('same award, new date goes to staff', /different deadline/.test(warns({}, [live({ deadline: new Date('2027-01-31') })])))
ok('another award with same link is not a duplicate', sameListing('Example Award', [page.url], [live({ title: 'Something Else Entirely', applicationLink: page.url })]).length === 0)
ok('short names never match', sameListing('PhD', [], [live({ title: 'PhD' })]).length === 0)
ok('real dates only', realDate('2028-02-29') !== null && realDate('2027-02-29') === null && realDate('soon') === null)
ok('quote ignores punctuation', isOnPage('close on: 15 March, 2027', page.text) && !isOnPage('5 March 2027', page.text) && !isOnPage('', page.text))
ok('robots: disallow all', !robotsAllow('User-agent: *\nDisallow: /', '/a'))
ok('robots: empty', robotsAllow('', '/a') && robotsAllow('User-agent: *\nDisallow:', '/a'))
ok('robots: longest wins', robotsAllow('User-agent: *\nDisallow: /a\nAllow: /a/b', '/a/b/c') && !robotsAllow('User-agent: *\nDisallow: /a\nAllow: /a/b', '/a/x'))
ok('robots: our own group wins', !robotsAllow('User-agent: *\nAllow: /\nUser-agent: OpportunityFinder\nDisallow: /', '/a'))
ok('robots: others’ rules ignored', robotsAllow('User-agent: GPTBot\nDisallow: /\n\nUser-agent: *\nDisallow: /admin', '/a'))
ok('robots: shared group', !robotsAllow('User-agent: x\nUser-agent: *\nDisallow: /', '/a'))
ok('robots: wildcards', !robotsAllow('User-agent: *\nDisallow: /*.pdf$', '/a/b.pdf') && robotsAllow('User-agent: *\nDisallow: /*.pdf$', '/a/b.pdfx') && !robotsAllow('User-agent: *\nDisallow: /*?q=', '/a?q=1'))
const l = pageLinks(`<a href="/x?a=1&amp;b=2"><b>One</b></a><a class=q href='https://b.org/y#z'>Two</a><abbr>no</abbr><a href="mailto:a@b.c">m</a><a href="javascript:x">j</a><a name="q">n</a>`, new URL('https://a.org/p/'))
ok('links', JSON.stringify(l) === JSON.stringify([{ url: 'https://a.org/x?a=1&b=2', text: 'One' }, { url: 'https://b.org/y', text: 'Two' }]))
const t0 = Date.now(); pageLinks('<a '.repeat(600_000), new URL('https://a.org')); robotsAllow('User-agent: *\n' + ('Disallow: /' + '*a'.repeat(500) + '\n').repeat(500), '/' + 'a'.repeat(900)); 
ok(`hostile pages do not hang (${Date.now() - t0} ms)`, Date.now() - t0 < 3000)
const fp = factPages({ url: 'https://a.org/award/', links: ['award/eligibility', 'award/timeline', 'news/deadline', 'award/funding', 'award/login'].map((p) => ({ url: `https://a.org/${p}`, text: p.split('/')[1] })).concat([{ url: 'https://b.org/deadline', text: 'Deadline' }, { url: 'https://a.org/award/', text: 'Who can apply' }]) })
ok('fact pages', fp.map((u) => u.split('/').pop()).join() === 'timeline,eligibility,funding')
ok('too few facts skipped', /too few/.test(skipped({ deadline: null, applications: 'not_stated', africans: 'not_stated' })?.reason ?? ''))
ok('Monday only', isDue('monday', '2027-01-04') && ['2027-01-03', '2027-01-05', '2027-01-09'].every((d) => !isDue('monday', d)))
ok('daily and off', isDue('daily', '2027-01-05') && !isDue('off', '2027-01-04'))
ok('last due day', lastDue('monday', '2027-01-04') === '2027-01-04' && lastDue('monday', '2027-01-07') === '2027-01-04' && lastDue('daily', '2027-01-07') === '2027-01-07' && lastDue('off', '2027-01-04') === null)
const round = (title: string, deadline: string | null) => ({ title, deadline })
ok('rejected round stays out, even with new dates', sameRound(round('A 2027', '2027-01-15'), round('A 2027', '2027-02-28'), 20))
ok('next year is a new round', !sameRound(round('A', '2026-01-15'), round('A', '2027-01-20'), 300))
ok('years in the title', !sameRound(round('A 2026/27', null), round('A 2027/28', '2027-05-01'), 20) && sameRound(round('A 2027/28', null), round('A 2027', null), 300))
ok('nothing to go by: half a year', sameRound(round('A', null), round('A', '2027-05-01'), 20) && !sameRound(round('A', null), round('A', '2027-05-01'), 200))
ok('page text', toText('a<!-- <script>x</script> <b> -->b<script>c</script> T&#xFC;r&#252;\u0000 \ud800z') === 'a b Tür\u00fc \ufffdz')
ok('internal addresses blocked', isBlockedAddress('169.254.169.254') && isBlockedAddress('10.1.2.3') && !isBlockedAddress('8.8.8.8'))
ok('sources take turns', takeTurns([{ sourceId: 'a', i: 1 }, { sourceId: 'a', i: 2 }, { sourceId: 'b', i: 3 }]).map((x) => x.i).join() === '1,3,2')
console.log(`${n - bad} of ${n} passed`)
process.exit(bad ? 1 : 0)
