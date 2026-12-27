"use client"

import { useState } from "react"
import { Loader2, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useStore } from "@/lib/store"
import { useAuth } from "@/lib/auth"
import { deleteMeal } from "@/lib/meals"
import { ManualMealForm } from "./manual-meal-form"
import { Section } from "./section"

const MEAL_LABEL: Record<string, string> = {
  breakfast: "Breakfast",
  lunch: "Lunch",
  dinner: "Dinner",
  snacks: "Snack",
}

export function RecentScans({ adding, setAdding }: { adding: boolean; setAdding: (open: boolean) => void }) {
  const { loggedMeals, removeMeal, loadMeals } = useStore()
  const { user } = useAuth()
  const [confirmId, setConfirmId]   = useState<string | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [error, setError]           = useState<string | null>(null)

  async function handleDelete(id: string) {
    if (confirmId !== id) { setConfirmId(id); return }
    setDeletingId(id)
    setError(null)
    try {
      await deleteMeal(id)
      removeMeal(id)
      if (user) loadMeals(user.uid)
    } catch {
      setError("Couldn't delete that meal. Please try again.")
    } finally {
      setDeletingId(null)
      setConfirmId(null)
    }
  }

  return (
    <Section title="Meals today">
      {loggedMeals.length === 0 ? (
        <p className="text-muted-foreground">Nothing yet. Your meals will be listed here.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-border">
          {loggedMeals.map((scan) => (
            <li key={scan.id}>
              <div className="flex w-full items-center gap-3 py-3 text-left">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium first-letter:uppercase">
                    {scan.name}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {MEAL_LABEL[scan.meal]}, {scan.time.replace("Today, ", "")}
                  </p>
                </div>
                <span className="font-medium tabular-nums">{scan.calories} kcal</span>
                <button
                  type="button"
                  onClick={() => handleDelete(scan.id)}
                  onBlur={() => setConfirmId((c) => (c === scan.id ? null : c))}
                  disabled={deletingId === scan.id}
                  aria-label={`Delete ${scan.name}`}
                  className={`flex h-11 min-w-11 shrink-0 items-center justify-center rounded-full px-2 text-sm font-medium transition-colors ${
                    confirmId === scan.id
                      ? "bg-destructive/10 text-destructive"
                      : "text-muted-foreground hover:text-destructive"
                  }`}
                >
                  {deletingId === scan.id
                    ? <Loader2 className="size-4 animate-spin" />
                    : confirmId === scan.id
                      ? "Delete?"
                      : <Trash2 className="size-4" aria-hidden="true" />}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {error && <p className="mt-2 text-sm text-destructive">{error}</p>}

      {adding && user ? (
        <ManualMealForm uid={user.uid} onClose={() => setAdding(false)} />
      ) : (
        <Button
          variant="outline"
          className="mt-3 h-12 w-full rounded-full text-base font-semibold"
          onClick={() => setAdding(true)}
        >
          Type a meal
        </Button>
      )}
    </Section>
  )
}
