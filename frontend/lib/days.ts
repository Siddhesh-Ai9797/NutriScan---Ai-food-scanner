// Midnight at the start of the day, n days before today, in the user's time zone.
export function daysAgo(n: number, now: Date = new Date()): Date {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() - n)
}

// Days in a row with at least one meal. A streak still counts today before the
// first meal is logged, as long as yesterday had one.
export function countStreak(meals: { createdAt: { toDate(): Date } }[], now: Date = new Date()): number {
  const logged = new Set(meals.map((m) => m.createdAt.toDate().toDateString()))
  let day = logged.has(daysAgo(0, now).toDateString()) ? 0 : 1
  let count = 0
  while (logged.has(daysAgo(day, now).toDateString())) {
    count++
    day++
  }
  return count
}
