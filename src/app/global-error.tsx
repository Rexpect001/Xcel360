'use client'

import { useEffect } from 'react'
import { reloadOnceForStaleCode, reportWebError } from '@/lib/web-error'

/** Last-resort screen when the root layout itself fails (plain styles: the app CSS may not be loaded). */
export default function GlobalError({ error }: { error: Error & { digest?: string } }) {
  useEffect(() => {
    if (!reloadOnceForStaleCode(error)) reportWebError(error)
  }, [error])

  return (
    <html lang="en">
      <body style={{ margin: 0, minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#f5f7fb', color: '#0f1b2d', fontFamily: 'system-ui, sans-serif', padding: 24 }}>
        <div style={{ maxWidth: 420, textAlign: 'center', background: '#fff', borderRadius: 16, padding: 32, border: '1px solid #e2e8f0' }}>
          <h1 style={{ fontSize: 22, margin: 0 }}>Xcel360 didn&apos;t load properly</h1>
          <p style={{ fontSize: 14, color: '#475569', marginTop: 8 }}>This can happen right after we update the site. Reloading usually fixes it.</p>
          <button type="button" onClick={() => location.reload()} style={{ marginTop: 20, background: '#2266b1', color: '#fff', border: 0, borderRadius: 12, padding: '12px 20px', fontSize: 14, fontWeight: 600 }}>
            Reload page
          </button>
          {error?.digest && <p style={{ fontSize: 11, color: '#94a3b8', marginTop: 16 }}>Error code: {error.digest}</p>}
        </div>
      </body>
    </html>
  )
}
