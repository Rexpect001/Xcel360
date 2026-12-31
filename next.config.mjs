/** @type {import('next').NextConfig} */
const nextConfig = {
  // Azure Container Apps runs the minimal standalone Next.js server image.
  output: 'standalone',
  // Bundle the certificate fonts into the server function so
  // fs.readFileSync can load them at runtime.
  outputFileTracingIncludes: {
    '/api/admin/certificates/**': ['./src/lib/certificates/fonts/**', './src/lib/certificates/panels/**'],
    '/api/admin/social/**': ['./src/lib/social/fonts/**'],
  },

  async redirects() {
    return [
      // Mentorship is paused; keep old links useful without exposing its page.
      { source: '/mentorship', destination: '/resources', permanent: false },
      { source: '/mentor-apply', destination: '/resources', permanent: false },
      // Public certificate page lives at /certificate  -  forward the common
      // plural so users who type /certificates don't hit a 404.
      {
        source: '/certificates',
        destination: '/certificate',
        permanent: false,
      },
      // Event held & registration closed  -  send /ai to the "Event Successful /
      // Registration Closed" page (which links to /certificate). To reopen,
      // change destination back to '/events/cmobns2gx0000u9klishjmwqr'.
      {
        source: '/ai',
        destination: '/registration-closed',
        permanent: false,
      },
      // Branded short link → joins the Leveraging AI Zoom meeting directly
      // (passcode embedded in the URL, so one-tap join, no code entry).
      {
        source: '/join',
        destination: 'https://umsystem.zoom.us/j/91459172327?pwd=qMeOcaOMXBXeVwCKJxb6MTdqIebXpY.1',
        permanent: false,
      },
      {
        source: '/volunteer',
        destination: 'https://edifier.thexcel360.com/volunteer',
        permanent: false,
      },
      // Branded short link → Clarity Zone webinar registration page. Paths are
      // case-sensitive, so the lowercase spelling is forwarded too.
      ...['/ClarityZone', '/clarityzone'].map((source) => ({
        source,
        destination: '/events/cmxn9at9u032lko18gzcezzx5',
        permanent: false,
      })),
    ]
  },

  images: {
    // The resizing service is off: Next 14 has unpatched remote-code-execution holes in it
    // (GHSA-2464-fhr4-w9xw, GHSA-2xp9-vwfh-vxw4). Only the About page used it.
    // Turn it back on only after moving to a patched Next release.
    unoptimized: true,
    // Serve modern formats - dramatically smaller images for supported browsers
    formats: ['image/avif', 'image/webp'],
    remotePatterns: [
      { protocol: 'https', hostname: 'lh3.googleusercontent.com' },
      { protocol: 'https', hostname: 'avatars.githubusercontent.com' },
      { protocol: 'https', hostname: 'images.unsplash.com' },
      // Temporary compatibility while existing database objects are copied to Azure.
      { protocol: 'https', hostname: '*.public.blob.vercel-storage.com' },
      { protocol: 'https', hostname: '*.blob.core.windows.net' },
      { protocol: 'https', hostname: 'thexcel360.com' },
      { protocol: 'https', hostname: 'i.ytimg.com' },
    ],
  },

  // Don't advertise the framework in response headers
  poweredByHeader: false,
  
  // Security headers for all routes
  async headers() {
    // Files in /public have no content hash in their names, so they get a day
    // of caching (plus a week of stale-while-revalidate) rather than "immutable".
    // /_next/static assets are hashed and Next already marks them immutable.
    const publicAssetCache = {
      key: 'Cache-Control',
      value: 'public, max-age=86400, s-maxage=86400, stale-while-revalidate=604800',
    }
    // Pages rebuilt in the background (`export const revalidate`). Next's own header would
    // let Cloudflare serve an old copy for up to a year, and lowering `expireTime` makes
    // visitors wait for the database once a page is that old. So the header is set here:
    // Cloudflare keeps a copy for 60 s and may serve it for 60 s more while it refreshes.
    // Add new pages that export `revalidate` to this list.
    const isrPageCache = { key: 'Cache-Control', value: 's-maxage=60, stale-while-revalidate=60' }
    return [
      ...[
        '/',
        '/:page(about|events|how-to-search|impact|internships|jobs|mentorship|news|opportunities|programs|resources|scholarships|success-stories)',
        // Fixed pages too: a copy kept for a year outlives the deploy whose files it needs
        '/:page(certificate|contact|forgot-password|giveaway|mentor-apply|post|privacy|registration-closed|reset-password|terms|unsubscribe|verify-email)',
        '/:section(events|internships|jobs|news|opportunities|resources|scholarships)/:id',
      ].map((source) => ({ source, headers: [isrPageCache] })),
      // Signed-in pages stay out of shared caches
      { source: '/dashboard/:path*', headers: [{ key: 'Cache-Control', value: 'private, no-cache, no-store, max-age=0, must-revalidate' }] },
      ...['/brand/:file*', '/downloads/:file*', '/:file(logo.*|logo-icon.jpg|logo-white.jpg|hero-image.png|og-image.jpg|llms.txt)'].map(
        (source) => ({ source, headers: [publicAssetCache] })
      ),
      {
        source: '/:path*',
        headers: [
          {
            key: 'Content-Security-Policy',
            value: [
              "default-src 'self'",
              // Google AdSense needs its loader plus the ad-serving/quality domains
              "script-src 'self' 'unsafe-eval' 'unsafe-inline' https://pagead2.googlesyndication.com https://*.googlesyndication.com https://*.doubleclick.net https://*.google.com https://*.gstatic.com https://*.adtrafficquality.google https://www.googletagservices.com https://www.sabilytics.com",
              "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
              // Posters/covers live in Azure Blob Storage; ads and YouTube thumbnails use HTTPS
              "img-src 'self' blob: data: https:",
              "font-src 'self' https://fonts.gstatic.com",
              "connect-src 'self' https://*.tile.openstreetmap.org https://*.googlesyndication.com https://*.doubleclick.net https://*.google.com https://*.adtrafficquality.google https://www.sabilytics.com https://sabilytics.com",
              "frame-src 'self' https://www.youtube-nocookie.com https://www.youtube.com https://*.doubleclick.net https://*.googlesyndication.com https://*.google.com https://*.adtrafficquality.google",
              "frame-ancestors 'none'",
              "base-uri 'self'",
              "form-action 'self'",
            ].join('; '),
          },
          {
            key: 'X-Frame-Options',
            value: 'DENY',
          },
          {
            key: 'X-Content-Type-Options',
            value: 'nosniff',
          },
          {
            key: 'X-XSS-Protection',
            value: '1; mode=block',
          },
          {
            key: 'Strict-Transport-Security',
            value: 'max-age=31536000; includeSubDomains; preload',
          },
          {
            key: 'Referrer-Policy',
            value: 'strict-origin-when-cross-origin',
          },
          {
            key: 'Permissions-Policy',
            value: [
              'camera=()',
              'microphone=()',
              'geolocation=()',
              'payment=()',
              'usb=()',
              'magnetometer=()',
              'gyroscope=()',
              'speaker=()',
              'fullscreen=(self)',
            ].join(', '),
          },
          {
            key: 'Cross-Origin-Opener-Policy',
            value: 'same-origin-allow-popups',
          },
        ],
      },
    ]
  },
}

export default nextConfig
