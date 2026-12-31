/** Listing rules: deadlines, apply links, repeats and spreadsheet import. No network or database: npx tsx scripts/test-listings.ts */
import * as XLSX from 'xlsx'
import { applyEmail, applyHref } from '../src/lib/apply-link'
import { awardKey, uniqueListings } from '../src/lib/listing-keys'
import { deadlineInfo, isClosed, known } from '../src/lib/opportunity-display'
import { jobRows, readDate, readFunding, readSheet, scholarshipRows, writesMonthFirst } from '../src/lib/import-rows'

let bad = 0, n = 0
const ok = (name: string, pass: boolean) => { n++; if (!pass) { bad++; console.log('FAIL', name) } }
const same = (name: string, got: unknown, want: unknown) => { const a = JSON.stringify(got), b = JSON.stringify(want); ok(a === b ? name : `${name}: got ${a}, want ${b}`, a === b) }

async function main() {
  // Deadlines: open all through the last day
  const at = (days: number) => { const d = new Date(); d.setUTCHours(0, 0, 0, 0); return new Date(d.getTime() + days * 864e5) }
  same('today is open', [isClosed({ status: 'OPEN', deadline: at(0) }), deadlineInfo(at(0)).label], [false, 'Closes today'])
  same('tomorrow', [isClosed({ status: 'OPEN', deadline: at(1) }), deadlineInfo(at(1)).label], [false, '1 day left'])
  same('yesterday is closed', isClosed({ status: 'OPEN', deadline: at(-1) }), true)
  same('no deadline is open', isClosed({ status: 'OPEN', deadline: null }), false)
  same('closed by staff', isClosed({ status: 'CLOSED', deadline: at(30) }), true)

  // Apply links
  same('email', applyHref(' jobs@company.com '), 'mailto:jobs@company.com')
  same('mailto', applyHref('mailto:jobs@company.com?subject=x'), 'mailto:jobs@company.com')
  same('email in a sentence', applyHref('Send your CV to hr@org.co.uk, or bring it.'), 'mailto:hr@org.co.uk')
  same('https kept', applyHref('https://a.org/x?y=1#z'), 'https://a.org/x?y=1#z')
  same('http stays http', applyHref('http://old.gov.ng/apply'), 'http://old.gov.ng/apply')
  same('address with an @ is a page', [applyEmail('https://a.org/@team'), applyHref('https://a.org/@team')], [null, 'https://a.org/@team'])
  same('no scheme', applyHref('www.a.org/apply'), 'https://www.a.org/apply')
  same('port', applyHref('a.org:8080/x'), 'https://a.org:8080/x')
  same('angle brackets', [applyHref('<https://en.uw.edu.pl/>'), applyHref('<https://a.eu/s/> more-words')], ['https://en.uw.edu.pl/', 'https://a.eu/s/'])
  for (const x of ['javascript:alert(1)', ' JavaScript:alert(1)', 'data:text/html,x', 'vbscript:x', 'file:///etc', 'ftp://a.org', 'see poster', '', null, 'https://', '2026-12-31', 'jav\nascript:alert(1)']) same(`refused: ${x}`, applyHref(x), null)

  // Repeats
  const l = (title: string, hostOrg: string, country = 'Kenya', applicationLink = '') => ({ title, hostOrg, country, applicationLink })
  same('same title, two companies: both stay', uniqueListings([l('Graduate Trainee', 'A'), l('Graduate Trainee', 'B')]).length, 2)
  same('same title, two countries: both stay', uniqueListings([l('Officer', 'A', 'Kenya'), l('Officer', 'A', 'Ghana')]).length, 2)
  same('posted twice', uniqueListings([l('Award X', 'A'), l(' award  x', 'a')]).length, 1)
  same('same title and link', uniqueListings([l('Award X', 'A', 'UK', 'https://www.x.org/a/'), l('Award X', 'The A Trust', 'Global', 'http://x.org/a')]).length, 1)
  same('job number in the link', uniqueListings([l('Clerk', 'A', 'UK', 'https://x.org/a?job=1'), l('Clerk', 'B', 'UK', 'https://x.org/a?job=2')]).length, 2)
  same('one portal, many awards', uniqueListings([l('Award X', 'A', 'UK', 'https://x.org'), l('Award Y', 'A', 'UK', 'https://x.org')]).length, 2)
  ok('other alphabets have a key', awardKey('منحة الحكومة التركية') !== awardKey('منحة جامعة القاهرة') && awardKey('منحة الحكومة التركية').length > 4)
  same('accents', awardKey('Bourse d’Université 2027'), awardKey('bourse d universite 2028'))
  same('placeholders', ['Not stated', 'unknown', '', null, 'Partial'].map(known), ['', '', '', '', 'Partial'])

  // Dates
  const now = new Date('2026-12-31T10:00:00Z')
  const d = (v: unknown, m = false) => { const r = readDate(v, m, now); return r.bad ? 'bad' : r.date?.slice(0, 10) ?? null }
  same('dates', ['31/12/2026', '12/31/2026', '5/6/2027', '2027-03-15', '2027-03-15T23:59:59Z', '2027/3/5', '31.12.26', '46387', 46387.9, '31st December 2026', 'Thursday, Dec 31, 2026', '31-Dec-2026', '15 January', '30 December'].map((v) => d(v)),
    ['2026-12-31', '2026-12-31', '2027-06-05', '2027-03-15', '2027-03-15', '2027-03-05', '2026-12-31', '2026-12-31', '2026-12-31', '2026-12-31', '2026-12-31', '2026-12-31', '2027-01-15', '2027-12-30'])
  same('month first', d('5/6/2027', true), '2027-05-06')
  same('no date', ['', null, 'Rolling', 'N/A', 'Open all year', 'TBC'].map((v) => d(v)), [null, null, null, null, null, null])
  same('unreadable is reported', ['31/02/2027', '13/13/2027', 'soon', '2027', '2027-02-30'].map((v) => d(v)), ['bad', 'bad', 'bad', 'bad', 'bad'])
  same('whole sheet decides', [writesMonthFirst(['05/06/2027', '12/31/2026']), writesMonthFirst(['05/06/2027', '31/12/2026']), writesMonthFirst(['12/31/2026', '31/12/2026']), writesMonthFirst(['05/06/2027'])], [true, false, false, false])

  // Funding: never "Fully funded" unless the sheet says so
  same('funding', ['', 'N/A', 'Fully funded', 'Full Scholarship', 'full', 'Fully-funded', 'Not fully funded', 'Partially funded', 'Full tuition', 'Tuition + living stipend', 'Monthly stipend', '$5,000 award', 'Fulbright'].map(readFunding),
    ['Not stated', 'Not stated', 'Fully funded', 'Fully funded', 'Fully funded', 'Fully funded', 'Other', 'Partial', 'Tuition only', 'Other', 'Stipend only', 'Other', 'Other'])

  // A real Excel file and a CSV, through the same code the page uses
  const ws = XLSX.utils.aoa_to_sheet([['Title', 'Deadline'], ['Bare Award', { t: 'n', v: 46387, z: 'm/d/yy' }], ['', ''], ['Second', 'whenever']])
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'x')
  const x = await readSheet(XLSX.write(wb, { type: 'array', bookType: 'xlsx' }))
  const s = scholarshipRows(x.rows, x.raw)
  const { title, hostOrg, country, fundingType, field, deadline, requiredDocs } = s.parsed[0] as Record<string, unknown>
  same('nothing invented', { title, hostOrg, country, fundingType, field, deadline, requiredDocs }, { title: 'Bare Award', hostOrg: 'Unknown', country: 'Not stated', fundingType: 'Not stated', field: 'General', deadline: '2026-12-31T00:00:00.000Z', requiredDocs: [] })
  ok('staff are told', ['Funding is not', 'could not be read', 'No country', 'No application link'].every((w) => s.notes.some((m) => m.text.includes(w))))
  const csv = await readSheet(new TextEncoder().encode('Title,Company,Type,Salary,Application Deadline\nClerk,A,JOB,,05/06/2027\nIntern,B,INTERNSHIP,Unpaid,12/31/2026\n').buffer as ArrayBuffer)
  const j = jobRows(csv.rows, csv.raw)
  same('jobs', j.parsed.map((p) => [p.category, p.jobType, p.experienceLevel, p.fundingType, p.applicationLink, String(p.deadline).slice(0, 10)]),
    [['JOB', null, null, 'Not stated', '', '2027-05-06'], ['INTERNSHIP', null, null, 'Unpaid', '', '2026-12-31']])

  console.log(`${n - bad} of ${n} passed`)
  process.exit(bad ? 1 : 0)
}
main()
