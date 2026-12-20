/**
 * The real client address, for rate limits. Never trust a value the client can set.
 *
 * Requests reach the app as: client -> Cloudflare -> Azure Container Apps ingress -> app.
 * The ingress appends the address it saw (its direct peer) to X-Forwarded-For, so the LAST
 * entry is the only one nobody upstream can forge. When that peer is a Cloudflare server,
 * Cloudflare's own CF-Connecting-IP header holds the real client (Cloudflare overwrites any
 * value the client sent). Anything else (someone calling the *.azurecontainerapps.io address
 * directly) is keyed on the peer itself, so a forged header can't buy a fresh limit.
 *
 * Earlier code used the whole header or its first entry, which a script can change on every
 * request to get unlimited sign-in attempts.
 */

// https://www.cloudflare.com/ips-v4 and /ips-v6 (fetched 2026-12-20; they change rarely)
const CLOUDFLARE_V4 = [
  '173.245.48.0/20', '103.21.244.0/22', '103.22.200.0/22', '103.31.4.0/22', '141.101.64.0/18',
  '108.162.192.0/18', '190.93.240.0/20', '188.114.96.0/20', '197.234.240.0/22', '198.41.128.0/17',
  '162.158.0.0/15', '104.16.0.0/13', '104.24.0.0/14', '172.64.0.0/13', '131.0.72.0/22',
]
const CLOUDFLARE_V6 = [
  '2400:cb00::/32', '2606:4700::/32', '2803:f800::/32', '2405:b500::/32', '2405:8100::/32',
  '2a06:98c0::/29', '2c0f:f248::/32',
]

function v4ToBig(ip: string): bigint | null {
  const p = ip.split('.')
  if (p.length !== 4) return null
  let n = BigInt(0)
  for (const part of p) {
    if (!/^\d{1,3}$/.test(part)) return null
    const v = Number(part)
    if (v > 255) return null
    n = (n << BigInt(8)) + BigInt(v)
  }
  return n
}

function v6ToBig(ip: string): bigint | null {
  const [head, tail, extra] = ip.split('::')
  if (extra !== undefined) return null
  const a = head ? head.split(':') : []
  const b = tail !== undefined ? (tail ? tail.split(':') : []) : null
  const groups = b === null ? a : [...a, ...Array(8 - a.length - b.length).fill('0'), ...b]
  if (groups.length !== 8) return null
  let n = BigInt(0)
  for (const g of groups) {
    if (!/^[0-9a-f]{1,4}$/i.test(g)) return null
    n = (n << BigInt(16)) + BigInt(parseInt(g, 16))
  }
  return n
}

function inRanges(ip: string, ranges: string[], bits: number, parse: (s: string) => bigint | null): boolean {
  const addr = parse(ip)
  if (addr === null) return false
  return ranges.some((r) => {
    const [base, len] = r.split('/')
    const b = parse(base)
    if (b === null) return false
    const shift = BigInt(bits - Number(len))
    return (addr >> shift) === (b >> shift)
  })
}

/** Strip a port and IPv4-mapped IPv6 prefix ("::ffff:1.2.3.4", "1.2.3.4:5678", "[::1]:80"). */
export function cleanIp(raw: string): string {
  let ip = raw.trim()
  const bracket = ip.match(/^\[([^\]]+)\](?::\d+)?$/)
  if (bracket) ip = bracket[1]
  else if (/^\d+\.\d+\.\d+\.\d+:\d+$/.test(ip)) ip = ip.split(':')[0]
  return ip.replace(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i, '$1').toLowerCase()
}

export function isCloudflare(ip: string): boolean {
  const c = cleanIp(ip)
  return c.includes(':') ? inRanges(c, CLOUDFLARE_V6, 128, v6ToBig) : inRanges(c, CLOUDFLARE_V4, 32, v4ToBig)
}

type HeaderSource = Headers | Record<string, string | string[] | undefined> | null | undefined

function header(h: HeaderSource, name: string): string | undefined {
  if (!h) return undefined
  if (typeof (h as Headers).get === 'function') return (h as Headers).get(name) ?? undefined
  const v = (h as Record<string, string | string[] | undefined>)[name]
  return Array.isArray(v) ? v.join(',') : v
}

/** Best client address for rate limiting (see the note at the top). */
export function clientIp(h: HeaderSource): string {
  const chain = (header(h, 'x-forwarded-for') ?? '').split(',').map((s) => s.trim()).filter(Boolean)
  const peer = chain.length ? cleanIp(chain[chain.length - 1]) : ''
  if (peer && isCloudflare(peer)) {
    const cf = header(h, 'cf-connecting-ip')
    if (cf) return cleanIp(cf)
  }
  return peer || cleanIp(header(h, 'x-real-ip') ?? '') || 'unknown'
}
