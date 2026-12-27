"use client"

import { useState, useRef } from "react"
import { Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useStore } from "@/lib/store"
import { EstimateNote } from "./estimate-note"
import { Section } from "./section"
import { scanMenu, type MenuScanResult } from "@/lib/api"

export function MenuScanner() {
  const { totalCalories, totalProtein, profile } = useStore()
  const [result,  setResult]  = useState<MenuScanResult | null>(null)
  const [loading, setLoading] = useState(false)
  const [error,   setError]   = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  async function handleFile(file: File) {
    setLoading(true)
    setError(null)
    setResult(null)

    try {
      const data = await scanMenu(
        file,
        totalCalories,
        profile.dailyGoal,
        totalProtein,
        profile.proteinGoal,
      )
      setResult(data)
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : "Could not scan menu. Try a clearer photo with readable text.")
    } finally {
      setLoading(false)
    }
  }

  return (
    <Section title="Eating out?">
      <input
        ref={fileRef}
        id="menu-photo"
        type="file"
        accept="image/*,.heic,.heif"
        className="sr-only"
        onChange={(e) => {
          const file = e.target.files?.[0]
          if (file) handleFile(file)
          e.target.value = ""
        }}
      />

      {!result && !loading && (
        <p className="mb-4">We read the menu and tell you what fits the calories you have left.</p>
      )}
      {!result && !loading && (
        <Button
          onClick={() => fileRef.current?.click()}
          variant="outline"
          className="h-12 w-full rounded-full text-base font-semibold"
        >
          Take a photo of the menu
        </Button>
      )}

      {loading && (
        <div className="flex flex-col items-center gap-3 py-8 text-center">
          <Loader2 className="size-8 animate-spin text-primary" />
          <p className="text-sm text-muted-foreground">Reading the menu</p>
        </div>
      )}

      {error && (
        <div className="mt-3 rounded-2xl bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {error}
        </div>
      )}

      {result && (
        <div className="flex flex-col gap-4">
          <p>{result.summary}</p>
          <p className="font-medium">You have {result.remaining_calories.toLocaleString()} kcal left today.</p>

          {result.recommendations.length > 0 && (
            <div>
              <h3 className="mb-2 text-lg font-medium">Good choices for you</h3>
              <ul className="flex flex-col divide-y divide-border">
                {result.recommendations.map((dish, i) => (
                  <li key={i} className="py-3">
                    <p className="flex items-baseline gap-2">
                      <span className="font-medium">{dish.name}</span>
                      <span className="min-w-6 flex-1 border-b-2 border-dotted border-foreground/40" aria-hidden="true" />
                      <span className="font-medium tabular-nums">{dish.estimated_calories}</span>
                    </p>
                    <p className="text-sm text-muted-foreground">{dish.protein} g protein. {dish.reason}</p>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {result.avoid.length > 0 && (
            <div>
              <h3 className="mb-2 text-lg font-medium">Better to skip</h3>
              <ul className="flex flex-col gap-1.5 text-destructive">
                {result.avoid.map((dish, i) => <li key={i}>{dish}</li>)}
              </ul>
            </div>
          )}

          <EstimateNote />

          <Button
            variant="outline"
            onClick={() => { setResult(null); setError(null) }}
            className="h-12 w-full rounded-full text-base"
          >
            Scan another menu
          </Button>
        </div>
      )}
    </Section>
  )
}
