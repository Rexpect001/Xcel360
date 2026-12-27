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

function get(url: URL, signal: AbortSignal): Promise<Reply> {
  return new Promise((resolve, reject) => {
    const req = (url.protocol === 'https:' ? https : http).request(url, {
      signal, lookup: safeLookup,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36',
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
    const hidden = ['script', 'style', 'noscript', 'svg'].find((t) => lower.startsWith(t, lt + 1))
    const close = hidden ? lower.indexOf(`</${hidden}`, lt) : lt
    if (close < 0) break // never closed: nothing readable follows
    const gt = html.indexOf('>', close)
    if (gt < 0) break
    i = gt + 1
  }
  return parts.join(' ')
    .replace(/&nbsp;|&#160;/g, ' ').replace(/&amp;/g, '&').replace(/&euro;/g, '€').replace(/&pound;/g, '£')
    .replace(/&#(\d{1,7});/g, (_, n) => { try { return String.fromCodePoint(Number(n)) } catch { return ' ' } })
    .replace(/\s+/g, ' ').trim()
}

/**
 * Read a scholarship's official page as plain text. "dead" means the page is gone;
 * "unreadable" means it may be fine but refuses robots, is a PDF, or needs a browser.
 */
export async function fetchOfficialPage(link: string): Promise<PageResult> {
  const signal = AbortSignal.timeout(TIMEOUT_MS)
  try {
    let url = new URL(link)
    for (let hop = 0; hop < 6; hop++) {
      const host = url.hostname.replace(/^\[|\]$/g, '')
      // A bare address skips the lookup, so it is checked here. Only the normal web ports are allowed.
      if (!/^https?:$/.test(url.protocol) || url.port || (isIP(host) && isBlockedAddress(host))) return { state: 'unreadable' }
      const res = await get(url, signal)
      if (res.status >= 300 && res.status < 400 && res.location) { url = new URL(res.location, url); continue }
      if (res.status === 404 || res.status === 410) return { state: 'dead' }
      const text = toText(res.body).slice(0, MAX_TEXT)
      return text.length < 300 ? { state: 'unreadable' } : { state: 'ok', text }
    }
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOTFOUND') return { state: 'dead' }
  }
  return { state: 'unreadable' }
}
