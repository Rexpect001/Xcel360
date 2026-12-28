import { NextAuthOptions, getServerSession } from 'next-auth'
import CredentialsProvider from 'next-auth/providers/credentials'
import GoogleProvider from 'next-auth/providers/google'
import { PrismaAdapter } from '@next-auth/prisma-adapter'
import bcrypt from 'bcryptjs'
import prisma from './prisma'
import { trackFailedLogin, resetLoginAttempts, isLoginLockedOut } from './security/rate-limiter'
import { clientIp } from './security/client-ip'
import { canAccess } from './permissions'
import { liveAccount } from './security/account-check'

export const authOptions: NextAuthOptions = {
  adapter: PrismaAdapter(prisma) as any,
  session: { strategy: 'jwt' },
  secret: process.env.NEXTAUTH_SECRET,
  pages: {
    signIn: '/signin',
    error: '/auth/error',
  },
  logger: {
    error(code, metadata) {
      console.error('[NEXTAUTH ERROR]', code, metadata)
    },
    warn(code) {
      console.warn('[NEXTAUTH WARN]', code)
    },
  },
  providers: [
    GoogleProvider({
      clientId: process.env.GOOGLE_CLIENT_ID ?? '',
      clientSecret: process.env.GOOGLE_CLIENT_SECRET ?? '',
    }),
    CredentialsProvider({
      name: 'credentials',
      credentials: {
        email: { label: 'Email', type: 'email' },
        password: { label: 'Password', type: 'password' },
      },
      async authorize(credentials, req) {
        if (!credentials?.email || !credentials?.password) {
          return null
        }

        // Get IP from request
        const headers = req?.headers as Record<string, string> | undefined
        const ip = clientIp(headers)
        const userAgent = headers?.['user-agent'] ?? 'unknown'

        // Too many failed sign-ins from this address: refuse before checking the password
        // (trackFailedLogin below counts them; before Dec 2026 nothing acted on the count)
        const limiterReq = { headers: { get: (h: string) => headers?.[h.toLowerCase()] } } as any // eslint-disable-line @typescript-eslint/no-explicit-any
        if (await isLoginLockedOut(limiterReq)) {
          throw new Error('Too many failed sign-in attempts. Please wait 15 minutes and try again.')
        }

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const db = prisma as any
        // Match email case-insensitively so "John@X.com" logs in as "john@x.com".
        // If duplicate accounts exist for one email (differing only by case),
        // prefer the one that actually has a password (credentials-capable).
        const emailInput = credentials.email.trim().toLowerCase()
        const candidates = await db.user.findMany({
          where: { email: { equals: emailInput, mode: 'insensitive' } },
        })
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const user = candidates.find((u: any) => u.password) ?? candidates[0] ?? null

        if (!user || !user.password) {
          // Track failed attempt
          const mockReq = { ip, headers: { get: (h: string) => headers?.[h.toLowerCase()] } } as any
          await trackFailedLogin(mockReq)
          return null
        }

        // Block suspended or disabled accounts (status may be null for legacy rows  -  treat as ACTIVE)
        if (user.status === 'SUSPENDED') {
          throw new Error('Your account has been suspended. Please contact support.')
        }
        if (user.status === 'DISABLED') {
          throw new Error('Your account has been disabled. Please contact support.')
        }
        // (status null or ACTIVE → proceed)

        const isValid = await bcrypt.compare(credentials.password, user.password)

        if (!isValid) {
          // Track failed attempt
          const mockReq = { ip, headers: { get: (h: string) => headers?.[h.toLowerCase()] } } as any
          await trackFailedLogin(mockReq)
          return null
        }

        // Reset failed login attempts on successful login
        const mockReq = { ip, headers: { get: (h: string) => headers?.[h.toLowerCase()] } } as any
        await resetLoginAttempts(mockReq)

        // Track last login time (non-blocking  -  may fail if Prisma client not yet regenerated)
        db.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } }).catch(() => {})

        return {
          id: user.id,
          email: user.email,
          name: user.name,
          image: user.image,
          role: user.role,
          emailVerified: user.emailVerified,
        }
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user, trigger, session }) {
      if (user) {
        token.id = user.id
        token.role = (user as any).role
        token.emailVerified = (user as any).emailVerified
        token.pw = (await liveAccount(user.id, true))?.pw ?? ''
      } else if (token.id) {
        // Re-check the account (cached 5 min). Throwing here makes NextAuth clear the
        // cookie and treat the request as signed out.
        const live = await liveAccount(token.id)
        if (!live || !live.active) throw new Error('Account removed or blocked')
        // Tokens issued before this check existed have no fingerprint; they keep working
        if (token.pw !== undefined && token.pw !== live.pw) throw new Error('Password was reset')
        token.role = live.role
      }

      // Handle session update
      // Only fields that were sent change (an update with just a new picture must not
      // wipe the name). NextAuth reads the picture from token.picture.
      if (trigger === 'update' && session) {
        if (typeof session.name === 'string') token.name = session.name
        if ('image' in session) token.picture = typeof session.image === 'string' ? session.image : null
      }
      
      return token
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.id = token.id as string
        session.user.role = token.role as string
        session.user.emailVerified = token.emailVerified as Date | null
      }
      return session
    },
    async signIn({ user, account }) {
      // Allow OAuth sign-ins without email verification
      if (account?.provider !== 'credentials') {
        // Existing accounts arrive as the DB user: refuse suspended/disabled ones, as the
        // password sign-in does (a brand-new Google user has no status yet).
        const status = (user as { status?: string | null }).status
        if (status && status !== 'ACTIVE') return false
        // Mark email verified for OAuth users (non-blocking  -  never reject sign-in)
        if (!user.emailVerified && user.id) {
          prisma.user.update({
            where: { id: user.id },
            data: { emailVerified: new Date() },
          }).catch(() => {})
        }
        return true
      }
      return true
    },
  },
  events: {
    async signIn({ user, account }) {
      console.log(`[SIGNIN] ${user.email} via ${account?.provider}`)
      // Write to ActivityLog (non-blocking)
      prisma.activityLog.create({
        data: {
          userId: user.id,
          userEmail: user.email ?? undefined,
          action: 'LOGIN',
          resource: 'user',
          resourceId: user.id,
          resourceName: user.email ?? undefined,
          details: `Signed in via ${account?.provider ?? 'credentials'}`,
          source: 'web',
        },
      }).catch(() => {})
    },
    async createUser({ user }) {
      // Referral reward for Google sign-ups: the code rides in a cookie set on /signup
      try {
        const { cookies } = await import('next/headers')
        const { REFERRAL_COOKIE, applyReferral } = await import('@/lib/referrals')
        const ref = (await cookies()).get(REFERRAL_COOKIE)?.value
        if (ref && user.id) await applyReferral(user.id, ref)
      } catch (e) {
        console.error('[createUser] referral failed', e)
      }
      // Log new user registrations (OAuth-created accounts)
      prisma.activityLog.create({
        data: {
          userId: user.id,
          userEmail: user.email ?? undefined,
          action: 'SIGNUP',
          resource: 'user',
          resourceId: user.id,
          resourceName: user.email ?? undefined,
          details: 'New account created via OAuth',
          source: 'web',
        },
      }).catch(() => {})
    },
  },
}

export const getAuth = () => getServerSession(authOptions)

export const requireAuth = async () => {
  const session = await getAuth()
  if (!session) throw new Error('Unauthorized')
  return session
}

const ADMIN_ROLES = ['ADMIN', 'MANAGER', 'EDITOR', 'MODERATOR', 'MENTOR'] as const

/**
 * Staff only. Pass the admin section the route belongs to (a ROLE_ACCESS entry such as
 * '/contacts') so a role gets only the APIs behind the pages it can open; without a
 * section any staff role passes. Middleware guards /admin pages, not /api/admin.
 */
export const requireAdmin = async (section?: string) => {
  const session = await requireAuth()
  const role = session.user.role
  if (!(ADMIN_ROLES as readonly string[]).includes(role)) throw new Error('Forbidden')
  if (section && !canAccess(role, section)) throw new Error('Forbidden')
  return session
}

// Require one of the specified roles
export const requireRole = async (...roles: string[]) => {
  const session = await requireAuth()
  if (!roles.includes(session.user.role)) throw new Error('Forbidden')
  return session
}

// Extend next-auth types
declare module 'next-auth' {
  interface Session {
    user: {
      id: string
      email: string
      name?: string | null
      image?: string | null
      role: string
      emailVerified?: Date | null
    }
  }
  
  interface User {
    role?: string
    emailVerified?: Date | null
  }
}

declare module 'next-auth/jwt' {
  interface JWT {
    id?: string
    role?: string
    emailVerified?: Date | null
    /** Password fingerprint at sign-in (see security/account-check) */
    pw?: string
  }
}
