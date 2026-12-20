/**
 * Christmas season: 20 December to 5 January inclusive, on Lagos time (UTC+1).
 * Turns the Santa cap on the logo on and off by
 * itself, so nothing needs to be deployed to take it down. It comes back each year.
 */
export function isFestiveSeason(now: Date = new Date()): boolean {
  const lagos = new Date(now.getTime() + 60 * 60 * 1000)
  const month = lagos.getUTCMonth()
  const day = lagos.getUTCDate()
  return (month === 11 && day >= 20) || (month === 0 && day <= 5)
}
