"use client"

import { useState } from "react"
import { Loader2, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { apiFetch, apiErrorMessage } from "@/lib/api"
import { newMealId, saveMeal } from "@/lib/meals"
import { getCurrentMeal, useStore } from "@/lib/store"
import type { MealCategory, ScanResult } from "@/lib/nutriscan-data"

const MEALS: { value: MealCategory; label: string }[] = [
  { value: "breakfast", label: "Breakfast" },
  { value: "lunch",     label: "Lunch" },
  { value: "dinner",    label: "Dinner" },
  { value: "snacks",    label: "Snack" },
]

type Found = { name: string; calories: number; protein: number; carbs: number; fat: number; serving: string }

export function ManualMealForm({ uid, onClose }: { uid: string; onClose: () => void }) {
  const { logMeal, loadMeals } = useStore()
  const [name, setName]       = useState("")
  const [grams, setGrams]     = useState("250")
  const [meal, setMeal]       = useState<MealCategory>(getCurrentMeal())
  const [found, setFound]     = useState<Found | null>(null)
  const [loading, setLoading] = useState(false)
  const [saving, setSaving]   = useState(false)
  const [error, setError]     = useState<string | null>(null)

  const gramsNum   = Number(grams)
  const gramsValid = Number.isFinite(gramsNum) && gramsNum >= 1 && gramsNum <= 3000

  async function lookUp() {
    if (!name.trim() || !gramsValid) return
    setLoading(true)
    setError(null)
    setFound(null)
    try {
      const params = new URLSearchParams({ food: name.trim(), grams: String(gramsNum) })
      const res = await apiFetch(`/nutrition?${params}`)
      if (!res.ok) throw new Error(await apiErrorMessage(res))
      const data = await res.json()
      setFound({
        name    : name.trim(),
        calories: data.calories,
        protein : data.protein,
        carbs   : data.carbs,
        fat     : data.fat,
        serving : data.serving ?? `${gramsNum}g`,
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't look up that food.")
    } finally {
      setLoading(false)
    }
  }

  async function addToLog() {
    if (!found) return
    setSaving(true)
    setError(null)
    const id = newMealId()
    const result: ScanResult = {
      name       : found.name,
      calories   : found.calories,
      macros     : { protein: found.protein, carbs: found.carbs, fat: found.fat },
      image      : "",
      weightGrams: gramsNum,
      serving    : found.serving,
      source     : "manual",
    }
    try {
      await saveMeal(uid, {
        name       : found.name,
        calories   : found.calories,
        protein    : found.protein,
        carbs      : found.carbs,
        fat        : found.fat,
        meal,
        weightGrams: gramsNum,
        serving    : found.serving,
        source     : "manual",
        imageUrl   : null,
      }, id)
      logMeal(result, meal, id)
      loadMeals(uid)
      onClose()
    } catch {
      setError("Couldn't save this meal. Please try again.")
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="mt-4 flex flex-col gap-3 rounded-2xl bg-card p-4">
      <div className="flex items-center justify-between">
        <p className="text-lg font-medium">What did you eat?</p>
        <button onClick={onClose} aria-label="Close" className="-m-3 p-3">
          <X className="size-5" />
        </button>
      </div>

      <input
        type="text"
        value={name}
        onChange={(e) => { setName(e.target.value); setFound(null) }}
        onKeyDown={(e) => e.key === "Enter" && lookUp()}
        aria-label="Food"
        placeholder="Chicken salad with bread"
        maxLength={120}
        autoFocus
        className="field"
      />

      <div className="flex gap-2">
        <div className="flex-1">
          <label className="mb-1 block text-sm">Portion (grams)</label>
          <input
            type="number"
            min={1}
            max={3000}
            value={grams}
            onChange={(e) => { setGrams(e.target.value); setFound(null) }}
            className="field"
          />
        </div>
        <div className="flex-1">
          <label className="mb-1 block text-sm">Meal</label>
          <select
            value={meal}
            onChange={(e) => setMeal(e.target.value as MealCategory)}
            className="field"
          >
            {MEALS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
          </select>
        </div>
      </div>
      {!gramsValid && <p className="text-sm text-destructive">Portion must be between 1 and 3000 grams.</p>}

      {!found ? (
        <Button
          onClick={lookUp}
          disabled={!name.trim() || !gramsValid || loading}
          className="h-12 w-full rounded-full text-base font-semibold"
        >
          {loading ? <Loader2 className="size-4 animate-spin" /> : "Find the calories"}
        </Button>
      ) : (
        <>
          <div className="rounded-xl bg-accent px-4 py-3">
            <p className="font-medium first-letter:uppercase">{found.name}</p>
            <p className="text-sm text-muted-foreground">
              {found.calories} kcal for {found.serving}. {found.protein} g protein, {found.carbs} g carbs, {found.fat} g fat.
            </p>
          </div>
          <Button onClick={addToLog} disabled={saving} className="h-12 w-full rounded-full text-base font-semibold">
            {saving ? <Loader2 className="size-4 animate-spin" /> : "Add to log"}
          </Button>
        </>
      )}

      {error && <p className="text-sm text-destructive">{error}</p>}
    </div>
  )
}
