"use client"

import { useStore } from "@/lib/store"
import { Section } from "./section"

export function CalorieTracker() {
  const { totalCalories, totalProtein, profile, mealBreakdown } = useStore()
  const { dailyGoal, proteinGoal } = profile

  const over       = totalCalories > dailyGoal
  const calPct     = Math.min((totalCalories / dailyGoal) * 100, 100)
  const proteinPct = proteinGoal > 0 ? Math.min((totalProtein / proteinGoal) * 100, 100) : 100

  return (
    <Section title="Today so far">
      <div className="flex justify-between gap-3">
        <p>
          <span className="text-2xl font-medium tabular-nums">{totalCalories.toLocaleString()}</span>
          <span className="text-muted-foreground"> of {dailyGoal.toLocaleString()} kcal</span>
        </p>
        <p className={`self-end text-sm font-medium ${over ? "text-destructive" : ""}`}>
          {Math.abs(dailyGoal - totalCalories).toLocaleString()} {over ? "over" : "left"}
        </p>
      </div>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-muted">
        <div className={`h-full rounded-full transition-all ${over ? "bg-destructive" : "bg-primary"}`} style={{ width: `${calPct}%` }} />
      </div>

      <div className="mt-4 flex justify-between text-sm">
        <span>Protein</span>
        <span className="tabular-nums">{Math.round(totalProtein)} g of {proteinGoal} g</span>
      </div>
      <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-muted">
        <div className="h-full rounded-full bg-protein transition-all" style={{ width: `${proteinPct}%` }} />
      </div>

      <dl className="mt-5 grid grid-cols-4 gap-2">
        {mealBreakdown.map((m) => (
          <div key={m.meal}>
            <dt className="text-sm text-muted-foreground">{m.label}</dt>
            <dd className="text-lg font-medium tabular-nums">{m.calories || "0"}</dd>
          </div>
        ))}
      </dl>
    </Section>
  )
}
