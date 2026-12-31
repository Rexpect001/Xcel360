import { withAuth } from 'next-auth/middleware'
import { NextResponse } from 'next/server'
import { NextRequest } from 'next/server'
import { securityHeaders, corsConfig } from './lib/security/headers'

// Security headers middleware
function applySecurityHeaders(response: NextResponse, req: NextRequest): NextResponse {
  // Apply all security headers except the CSP. next.config.mjs sends the site-wide
  // CSP on every path (it allows the analytics and ad scripts the root layout loads);
  // overwriting it here blocked analytics on every dashboard and admin page.
  Object.entries(securityHeaders).forEach(([key, value]) => {
    if (key !== 'Content-Security-Policy') response.headers.set(key, value)
  })

  // Handle CORS
  const origin = req.headers.get('origin')
  if (origin && corsConfig.allowedOrigins.includes(origin)) {
    response.headers.set('Access-Control-Allow-Origin', origin)
    response.headers.set('Access-Control-Allow-Methods', corsConfig.allowedMethods.join(', '))
    response.headers.set('Access-Control-Allow-Headers', corsConfig.allowedHeaders.join(', '))
    response.headers.set('Access-Control-Expose-Headers', corsConfig.exposedHeaders.join(', '))
    response.headers.set('Access-Control-Allow-Credentials', String(corsConfig.credentials))
  }

  return response
}

export default withAuth(
  function middleware(req) {
    const { pathname } = req.nextUrl
    const token = req.nextauth.token

    // Admin routes require an admin role  -  redirect non-admins to dashboard
    const adminRoles = ['ADMIN', 'MANAGER', 'EDITOR', 'MODERATOR', 'MENTOR']
    if (pathname.startsWith('/admin') && !adminRoles.includes(token?.role as string)) {
      const response = NextResponse.redirect(new URL('/dashboard', req.url))
      return applySecurityHeaders(response, req)
    }

    // Apply security headers to all protected routes
    const response = NextResponse.next()
    return applySecurityHeaders(response, req)
  },
  {
    callbacks: {
      // Allow access only if a valid session token exists
      authorized: ({ token }) => !!token,
    },
  }
)

export const config = {
  // Protect dashboard and admin routes at the edge  -  before any page renders
  // NOTE: /api/auth/ must be excluded so NextAuth sign-in callbacks can complete.
  // settings/ is excluded because the announcement bar and popup read public
  // (non-sensitive) site settings for anonymous visitors.
  // track is excluded because signed-out visitors' views and searches are recorded too
  // (the route reads the session itself when there is one).
  // giveaway is excluded because people play without an account.
  // cron/ is excluded because the Azure scheduler has no login session; every
  // cron route checks the CRON_SECRET bearer token itself (src/lib/cron-auth.ts).
  // comments are excluded so signed-out visitors can read them; posting, deleting
  // and reporting check the session in the route (src/app/api/comments).
  // mobile/ is excluded because the app signs in with bearer tokens, not the
  // website cookie; its signed-in routes check the token themselves (withUser).
  // resources/<id>/download is excluded because the free templates and guides can be
  // downloaded without an account; the route only serves published resources.
  // health is the deploy health check, called with no session.
  matcher: ['/dashboard/:path*', '/admin/:path*', '/api/((?!auth/|billing/paystack/webhook|tools/|settings/|unsubscribe$|subscribe$|contact$|giveaway$|track$|og|events/|certificate/|verify/|cron/|mobile/|comments$|comments/|resources/[^/]+/download$|health$).*)'],
}
