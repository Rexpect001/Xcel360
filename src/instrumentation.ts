/** Runs once when the server starts: begin the background work, and carry on any mailbox campaign a restart interrupted. */
export async function register() {
  // The imports must sit inside this exact check, so the edge bundle (middleware) leaves them out
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    if (process.env.NEXT_PHASE === 'phase-production-build') return
    // Azure sets CONTAINER_APP_NAME, so nothing is sent from a developer's computer. RUN_JOBS=1 turns it on for a test.
    if (!process.env.CONTAINER_APP_NAME && process.env.RUN_JOBS !== '1') return
    const [{ startMailboxWorker }, { startTicker }] = await Promise.all([import('@/lib/mailbox-worker'), import('@/lib/jobs/ticker')])
    // Give the old version time to shut down during a deploy
    setTimeout(() => { startMailboxWorker(); startTicker() }, process.env.RUN_JOBS === '1' ? 1000 : 60_000)
  }
}
