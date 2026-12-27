"use client"

import { useEffect, useSyncExternalStore } from "react"
import { usePathname } from "next/navigation"
import { DAY_COLORS, dayPart } from "./day-part"

// Checks every minute, and again when the user comes back to the app.
function subscribe(check: () => void) {
  const timer = setInterval(check, 60_000)
  document.addEventListener("visibilitychange", check)
  return () => {
    clearInterval(timer)
    document.removeEventListener("visibilitychange", check)
  }
}

export function useDayPart() {
  return useSyncExternalStore(subscribe, () => dayPart(new Date().getHours()), () => "morning" as const)
}

/** Keeps the colours of the whole page and the phone's status bar in step with the clock. */
export function DayTheme() {
  const part = useDayPart()
  const page = usePathname()   // A new page can bring back the default status bar colour.
  useEffect(() => {
    document.documentElement.dataset.day = part
    document.querySelectorAll('meta[name="theme-color"]').forEach((meta) => meta.setAttribute("content", DAY_COLORS[part]))
  }, [part, page])
  return null
}
