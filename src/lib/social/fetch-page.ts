import dns from 'dns'
import http from 'http'
import https from 'https'
import zlib from 'zlib'
import { BlockList, isIP, type LookupFunction } from 'net'

export type PageResult = { state: 'ok'; text: string } | { state: 'dead' } | { state: 'unreadable' }

const TIMEOUT_MS = 15_000
const MAX_BYTES = 2_000_000
const MAX_TEXT = 40_000

// Addresses a listing's link must never reach: our own network and the cloud host's control services
const blocked = new BlockList()
for (const [net, bits] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
  ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 3], ['168.63.129.16', 32], // last one: Azure
] as const) blocked.addSubnet(net, bits, 'ipv4')

export function isBlockedAddress(ip: string): boolean {
  if (isIP(ip) === 4) return blocked.check(ip, 'ipv4')
  // Only ordinary public IPv6. 2001::/32 and 2002::/16 can wrap a private IPv4 address.
  return !/^[23][0-9a-f]{3}:/i.test(ip) || /^(2002:|2001:(0{1,4})?:)/i.test(ip)
}

/** The address is checked here, as the connection is made, so it cannot change between the check and the use. */
const safeLookup: LookupFunction = (hostname, options, callback) => {
  dns.lookup(hostname, { ...options, all: true }, (err, addresses) => {
    if (err) return callback(err, '', 0)
    if (!addresses.length || addresses.some((a) => isBlockedAddress(a.address))) {
      return callback(Object.assign(new Error('Address not allowed'), { code: 'EBLOCKED' }), '', 0)
    }
    if (options.all) return callback(null, addresses)
    callback(null, addresses[0].address, addresses[0].family)
  })
}

interface Reply { status: number; location?: string; type: string; body: string }

const BROWSER = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36'

function get(url: URL, signal: AbortSignal, userAgent: string): Promise<Reply> {
  return new Promise((resolve, reject) => {
    const req = (url.protocol === 'https:' ? https : http).request(url, {
      signal, lookup: safeLookup,
      headers: {
        'User-Agent': userAgent,
        Accept: 'text/html,*/*;q=0.5', 'Accept-Language': 'en', 'Accept-Encoding': 'gzip, deflate, br',
      },
    }, (res) => {
      const reply = { status: res.statusCode ?? 0, location: res.headers.location, type: res.headers['content-type'] ?? '' }
      if (reply.status !== 200 || !/html|text\/plain/.test(reply.type)) {
        res.destroy()
        return resolve({ ...reply, body: '' })
      }
      const enc = res.headers['content-encoding']
      const unzip = enc === 'gzip' ? zlib.createGunzip() : enc === 'deflate' ? zlib.createInflate() : enc === 'br' ? zlib.createBrotliDecompress() : null
      const stream = unzip ? res.pipe(unzip) : res
      const chunks: Buffer[] = []
      let size = 0
      const finish = () => { res.destroy(); resolve({ ...reply, body: Buffer.concat(chunks).toString('utf8') }) }
      stream.on('data', (c: Buffer) => {
        if (size > MAX_BYTES) return
        chunks.push(c)
        size += c.length // counted after unzipping, so a small file cannot unpack into a huge one
        if (size > MAX_BYTES) finish()
      })
      stream.on('end', finish)
      stream.on('error', reject)
      res.on('error', reject)
    })
    req.on('error', reject)
    req.end()
  })
}

/** Web page to plain text in one pass. Patterns that rescan the page could be made to hang the server. */
export function toText(html: string): string {
  const lower = html.toLowerCase()
  const parts: string[] = []
  let i = 0
  while (i < html.length) {
    const lt = html.indexOf('<', i)
    if (lt < 0) { parts.push(html.slice(i)); break }
    parts.push(html.slice(i, lt))
    if (html.startsWith('<!--', lt)) { // a comment can hold whole tags
      const end = html.indexOf('-->', lt + 4)
      if (end < 0) break
      i = end + 3
      continue
    }
    const hidden = ['script', 'style', 'noscript', 'svg'].find((t) => lower.startsWith(t, lt + 1))
    const close = hidden ? lower.indexOf(`</${hidden}`, lt) : lt
    if (close < 0) break // never closed: nothing readable follows
    const gt = html.indexOf('>', close)
    if (gt < 0) break
    i = gt + 1
  }
  return parts.join(' ')
    .replace(/&nbsp;|&#160;/g, ' ').replace(/&amp;/g, '&').replace(/&euro;/g, '€').replace(/&pound;/g, '£')
    .replace(/&#(?:(\d{1,7})|x([\da-f]{1,6}));/gi, (_, n, hex) => { try { return String.fromCodePoint(n ? Number(n) : parseInt(hex, 16)) } catch { return ' ' } })
    .toWellFormed().replace(/[\s\0]+/g, ' ').trim() // half characters and NUL cannot be stored in the database
}

/** Follow redirects to a page, checking the address at every step. `allow` can refuse a step (robots.txt). */
async function open(link: string, userAgent: string, allow?: (url: URL, signal: AbortSignal) => Promise<boolean>): Promise<{ url: URL; res: Reply } | 'refused'> {
  const signal = AbortSignal.timeout(TIMEOUT_MS)
  let url = new URL(link)
  for (let hop = 0; hop < 6; hop++) {
    const host = url.hostname.replace(/^\[|\]$/g, '')
    // A bare address skips the lookup, so it is checked here. Only the normal web ports are allowed.
    if (!/^https?:$/.test(url.protocol) || url.port || (isIP(host) && isBlockedAddress(host))) return 'refused'
    if (allow && !(await allow(url, signal))) return 'refused'
    const res = await get(url, signal, userAgent)
    if (res.status >= 300 && res.status < 400 && res.location) { url = new URL(res.location, url); continue }
    return { url, res }
  }
  return 'refused'
}

/**
 * Read a scholarship's official page as plain text. "dead" means the page is gone;
 * "unreadable" means it may be fine but refuses robots, is a PDF, or needs a browser.
 */
export async function fetchOfficialPage(link: string): Promise<PageResult> {
  try {
    const page = await open(link, BROWSER)
    if (page === 'refused') return { state: 'unreadable' }
    if (page.res.status === 404 || page.res.status === 410) return { state: 'dead' }
    const text = toText(page.res.body).slice(0, MAX_TEXT)
    return text.length < 300 ? { state: 'unreadable' } : { state: 'ok', text }
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOTFOUND') return { state: 'dead' }
  }
  return { state: 'unreadable' }
}

// ─── Automatic visits by the Opportunity Finder ──────────────────────────────
// Unlike the check above, nobody asked for these pages one by one, so the finder
// says it is a robot and stays out of places a site's robots.txt closes to robots.

const BOT = 'OpportunityFinder'
const BOT_AGENT = `Mozilla/5.0 (compatible; ${BOT}/1.0)`

export type PageLink = { url: string; text: string }
export type CrawlResult =
  | { state: 'ok'; url: string; text: string; links: PageLink[] }
  | { state: 'dead' | 'unreadable' | 'not_allowed' }

/** Whether robots.txt lets our robot open a path. The longest matching rule wins; a tie goes to Allow. */
export function robotsAllow(robots: string, path: string): boolean {
  const groups: { agents: string[]; rules: { allow: boolean; path: string }[] }[] = []
  let inRules = true
  for (const raw of robots.split(/\r?\n/).slice(0, 5000)) {
    const line = raw.replace(/#.*/, '')
    const colon = line.indexOf(':')
    if (colon < 0) continue
    const key = line.slice(0, colon).trim().toLowerCase(), value = line.slice(colon + 1).trim()
    if (key === 'user-agent') {
      if (inRules) groups.push({ agents: [], rules: [] })
      inRules = false
      groups[groups.length - 1].agents.push(value.toLowerCase())
    } else if ((key === 'allow' || key === 'disallow') && groups.length) {
      inRules = true
      if (value) groups[groups.length - 1].rules.push({ allow: key === 'allow', path: value })
    }
  }
  const mine = groups.filter((g) => g.agents.includes(BOT.toLowerCase()))
  const rules = (mine.length ? mine : groups.filter((g) => g.agents.includes('*'))).flatMap((g) => g.rules)
  let best = { length: -1, allow: true }
  for (const r of rules) {
    if (!ruleMatches(r.path, path)) continue
    if (r.path.length > best.length || (r.path.length === best.length && r.allow)) best = { length: r.path.length, allow: r.allow }
  }
  return best.allow
}

/** robots.txt patterns: * is any text, a final $ is the end. Matched piece by piece, so no pattern can hang us. */
function ruleMatches(rule: string, path: string): boolean {
  const end = rule.endsWith('$')
  const pieces = (end ? rule.slice(0, -1) : rule).split('*')
  if (!path.startsWith(pieces[0])) return false
  let at = pieces[0].length
  for (let i = 1; i < pieces.length; i++) {
    const last = end && i === pieces.length - 1
    const found = last ? path.length - pieces[i].length : path.indexOf(pieces[i], at)
    if (found < at || !path.startsWith(pieces[i], found)) return false
    at = found + pieces[i].length
  }
  return !end || at === path.length
}

const ROBOTS_TTL_MS = 60 * 60_000
const robotsCache = new Map<string, { until: number; text: string | null }>()

async function allowedByRobots(url: URL, signal: AbortSignal): Promise<boolean> {
  let known = robotsCache.get(url.origin)
  if (!known || known.until < Date.now()) {
    let text: string | null = null // null: we could not find out, so stay away for now
    try {
      const file = await open(`${url.origin}/robots.txt`, BOT_AGENT)
      if (file !== 'refused') text = file.res.status === 200 ? file.res.body : file.res.status < 500 ? '' : null
    } catch { /* stays null */ }
    known = { until: Date.now() + ROBOTS_TTL_MS, text }
    if (robotsCache.size > 500) robotsCache.clear()
    robotsCache.set(url.origin, known)
  }
  signal.throwIfAborted()
  return known.text !== null && robotsAllow(known.text, url.pathname + url.search)
}

const decode = (s: string) => s.replace(/&amp;|&#0?38;/g, '&')

/** Every web link on a page with its words, in one pass. */
export function pageLinks(html: string, base: URL): PageLink[] {
  const lower = html.toLowerCase()
  const found = new Map<string, string>()
  for (let i = lower.indexOf('<a'); i >= 0 && found.size < 1500; i = lower.indexOf('<a', i + 2)) {
    if (!/\s/.test(html[i + 2] ?? '')) continue
    const gt = html.indexOf('>', i)
    if (gt < 0) break
    const tag = html.slice(i, Math.min(gt, i + 4000))
    const href = tag.match(/\shref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/i)
    const raw = decode((href?.[1] ?? href?.[2] ?? href?.[3] ?? '').trim())
    if (!raw || raw.startsWith('#')) continue
    let url: URL
    try { url = new URL(raw, base) } catch { continue }
    if (!/^https?:$/.test(url.protocol) || url.href.length > 1000) continue
    url.hash = ''
    const close = lower.indexOf('</a', gt)
    const text = toText(html.slice(gt + 1, close < 0 ? gt + 1 : Math.min(close, gt + 3000))).slice(0, 200)
    if ((found.get(url.href)?.length ?? -1) < text.length) found.set(url.href, text)
  }
  return Array.from(found, ([url, text]) => ({ url, text }))
}

export async function crawlPage(link: string): Promise<CrawlResult> {
  try {
    let closed = false
    const page = await open(link, BOT_AGENT, async (url, signal) => {
      const ok = await allowedByRobots(url, signal)
      closed ||= !ok
      return ok
    })
    if (page === 'refused') return { state: closed ? 'not_allowed' : 'unreadable' }
    if (page.res.status === 404 || page.res.status === 410) return { state: 'dead' }
    const text = toText(page.res.body).slice(0, MAX_TEXT)
    return text.length < 300 ? { state: 'unreadable' } : { state: 'ok', url: page.url.href, text, links: pageLinks(page.res.body, page.url) }
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOTFOUND') return { state: 'dead' }
  }
  return { state: 'unreadable' }
}
