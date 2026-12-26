/** Runs once when the server starts: carry on any mailbox campaign a restart interrupted. */
export async function register() {
  // The import must sit inside this exact check, so the edge bundle (middleware) leaves it out
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    // Only the live server has the mailbox key, so nothing is sent from a developer's computer
    if (process.env.NEXT_PHASE === 'phase-production-build' || !process.env.MICROSOFT_MAIL_CLIENT_SECRET) return
    const { startMailboxWorker } = await import('@/lib/mailbox-worker')
    // Give the old version time to shut down during a deploy
    setTimeout(startMailboxWorker, 60_000)
  }
}
