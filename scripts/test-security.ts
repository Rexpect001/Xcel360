/** Staff-form whitelist, IPv6 grouping and certificate IDs. No network or database: npx tsx scripts/test-security.ts */
import { FieldError, eventFields, listingFields } from '../src/lib/security/admin-fields'
import { ipGroup } from '../src/lib/security/shared-limiter'

let bad = 0, n = 0
const ok = (name: string, pass: boolean) => { n++; if (!pass) { bad++; console.log('FAIL', name) } }
const refused = (f: () => unknown) => { try { f(); return false } catch (e) { return e instanceof FieldError } }

const evil = { title: 'T', comments: { create: { body: 'x', user: { connect: { id: 'me' } } } }, savedBy: { create: {} }, applications: {}, views: 9, postedBy: 'x', id: 'x' }
ok('nested writes and unknown fields are dropped', JSON.stringify(listingFields(evil)) === '{"title":"T"}')
ok('an object in place of text is refused', refused(() => listingFields({ title: { set: 'x' } })))
ok('an object in place of a list is refused', refused(() => listingFields({ skills: { push: 'x' } })))
ok('a list with an object in it is refused', refused(() => listingFields({ skills: ['a', {}] })))
ok('unknown category is refused', refused(() => listingFields({ category: 'USER' })))
ok('null is refused where a value is needed', refused(() => listingFields({ title: null })))
ok('null clears an optional field', listingFields({ salary: null }).salary === null)
ok('blank deadline means no deadline', listingFields({ deadline: '' }).deadline === null)
ok('a broken deadline is refused, not cleared', refused(() => listingFields({ deadline: 'soon' })))
ok('deadline becomes a date', listingFields({ deadline: '2027-03-15' }).deadline?.toISOString() === '2027-03-15T00:00:00.000Z')
ok('fields that were not sent stay out', !('deadline' in listingFields({ featured: true })))
ok('inherited names are ignored', Object.keys(listingFields(Object.create({ title: 'x' }))).length === 0)
ok('a list as the body is refused', refused(() => listingFields([])))
ok('event nested writes are dropped', Object.keys(eventFields({ title: 'E', certificates: { create: {} }, registrations: {} })).join() === 'title')
ok('event date is needed', refused(() => eventFields({ date: '' })))
ok('IPv4 is kept', ipGroup('41.58.1.2') === '41.58.1.2')
ok('IPv6 is cut to its /64', ipGroup('2c0f:f5c0:0123:4:aaaa:bbbb:cccc:dddd') === '2c0f:f5c0:123:4')
ok('short IPv6 is the same block', ipGroup('2c0f:f5c0:123:4::1') === '2c0f:f5c0:123:4' && ipGroup('2c0f:f5c0::1') === '2c0f:f5c0:0:0')
console.log(`${n - bad}/${n} passed`)
process.exit(bad ? 1 : 0)
