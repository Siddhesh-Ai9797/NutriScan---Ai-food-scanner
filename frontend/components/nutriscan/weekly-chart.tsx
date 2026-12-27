"use client"

import { useStore } from "@/lib/store"
import { Section } from "./section"

export function WeeklyChart() {
  const { weeklyData, profile } = useStore()
  const goal   = profile.dailyGoal || 2200
  const max    = Math.max(...weeklyData.map((d) => d.calories), goal) * 1.05
  const logged = weeklyData.filter((d) => d.calories > 0)

  if (logged.length === 0) {
    return (
      <Section title="Calories">
        <p className="py-4 text-muted-foreground">Your week will show here after your first meal.</p>
      </Section>
    )
  }
  const average = Math.round(logged.reduce((sum, d) => sum + d.calories, 0) / logged.length)

  return (
    <Section title="Calories" note={`${average.toLocaleString()} a day on average`}>
      <div className="relative mt-6 h-48">
        <div className="absolute inset-x-0 border-t-2 border-dashed border-foreground/50" style={{ bottom: `${(goal / max) * 100}%` }} />
        <div className="flex h-full items-end gap-2">
          {weeklyData.map((day, i) => (
            <div
              key={day.date}
              className={`relative flex-1 rounded-t-md transition-all ${
                day.calories > goal ? "bg-destructive text-background" : i === weeklyData.length - 1 ? "bg-primary text-primary-foreground" : "bg-primary/35"
              }`}
              style={{ height: `${day.calories > 0 ? Math.max((day.calories / max) * 100, 2) : 0}%` }}
            >
              {day.calories > 0 && (
                <span className={`absolute inset-x-0 text-center text-xs font-medium tabular-nums ${day.calories / max < 0.15 ? "-top-5 text-foreground" : "top-1.5"}`}>{day.calories}</span>
              )}
            </div>
          ))}
        </div>
      </div>
      <div className="mt-2 flex gap-2 text-center text-sm">
        {weeklyData.map((day, i) => (
          <span key={day.date} className={`flex-1 ${i === weeklyData.length - 1 ? "font-semibold" : "text-muted-foreground"}`}>
            {day.date}
          </span>
        ))}
      </div>
      <p className="mt-4 text-sm text-muted-foreground">
        The dashed line is your goal of {goal.toLocaleString()} kcal.
      </p>
    </Section>
  )
}
