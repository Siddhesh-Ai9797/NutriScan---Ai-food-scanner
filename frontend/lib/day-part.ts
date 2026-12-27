export type DayPart = "morning" | "afternoon" | "evening"

/** Morning is 5:00 to 11:59, afternoon is 12:00 to 16:59, evening is the rest. */
export function dayPart(hour: number): DayPart {
  return hour >= 5 && hour < 12 ? "morning" : hour >= 12 && hour < 17 ? "afternoon" : "evening"
}

// The same backgrounds as app/globals.css, for the phone's status bar.
export const DAY_COLORS: Record<DayPart, string> = {
  morning: "#ffe79a",
  afternoon: "#efc48a",
  evening: "#4b0a1c",
}

/** Runs before the page is drawn, so the wrong colours never flash. Keep it in step with dayPart(). */
export const DAY_PART_SCRIPT =
  "var h=new Date().getHours();document.documentElement.dataset.day=h>=5&&h<12?'morning':h>=12&&h<17?'afternoon':'evening'"
