import { clearLimits, giveBack, ipGroup, spend, type Limit } from './shared-limiter'

/**
 * Wrong-password limits, shared by the website and the app.
 *
 * The old limit was 5 per network and any correct sign-in cleared it, so someone could sign in
 * to their own account between guesses and never be stopped. Nothing counted guesses against
 * one account from many networks.
 */
export const TOO_MANY_SIGN_INS = 'Too many failed sign-in attempts. Please wait 15 minutes and try again.'

const clean = (email: string) => email.trim().toLowerCase().slice(0, 320)
const pair = (email: string, ip: string): Limit => ({ name: 'login-pair', key: `${clean(email)}|${ipGroup(ip)}`, points: 5, seconds: 900 })
// Higher, because a campus or a phone network can put many students behind one address
const network = (ip: string): Limit => ({ name: 'login-ip', key: ipGroup(ip), points: 30, seconds: 900 })
// Above what one network can reach in an hour (4 x 5), so one person can't lock a student out
const account = (email: string): Limit => ({ name: 'login-account', key: clean(email), points: 30, seconds: 3600 })

/** Call before checking a password. Counts the attempt first, so many sent at once can't slip through. */
export async function mayTryPassword(email: string, ip: string): Promise<boolean> {
  // The account is only counted when this network still has tries left
  return (await spend([pair(email, ip), network(ip)])) && (await spend([account(email)]))
}

/** The password was right: this attempt no longer counts, but earlier wrong ones still do. */
export async function passwordWasRight(email: string, ip: string): Promise<void> {
  await Promise.all([clearLimits([pair(email, ip)]), giveBack([network(ip), account(email)])])
}

/** After a password reset, let the owner in straight away. */
export async function passwordWasReset(email: string, ip?: string): Promise<void> {
  await clearLimits([account(email), ...(ip ? [pair(email, ip)] : [])])
}
