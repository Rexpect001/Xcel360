import { headers } from 'next/headers'
import { clientIp } from '@/lib/security/client-ip'
import { ipGroup, spend } from '@/lib/security/shared-limiter'

/**
 * Certificate numbers issued before 30 Dec 2026 run in order, so a script could read every
 * holder's name by counting. Checking a page and opening the PDF share these limits.
 */
export async function mayCheckCertificate(): Promise<boolean> {
  const key = ipGroup(clientIp(await headers()))
  return spend([
    { name: 'cert-hour', key, points: 60, seconds: 3600 },
    { name: 'cert-day', key, points: 200, seconds: 86400 },
  ])
}
