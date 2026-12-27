"use client"

import { useState } from "react"
import { Check, Loader2 } from "lucide-react"
import type { ScanResult } from "@/lib/nutriscan-data"
import { MacroSplit } from "./macro-split"
import { Button } from "@/components/ui/button"
import { apiFetch, apiErrorMessage } from "@/lib/api"
import { EstimateNote } from "./estimate-note"
import { Section } from "./section"


type ConfirmState = "confirming" | "editing" | "loading" | "confirmed"

export function ResultCard({
  result,
  onCorrected,
}: {
  result: ScanResult
  onCorrected?: (updated: ScanResult) => void
}) {
  const [confirmState, setConfirmState]   = useState<ConfirmState>("confirming")
  const [editedName, setEditedName]       = useState("")
  const [currentResult, setCurrentResult] = useState<ScanResult>(result)
  const [error, setError]                 = useState<string | null>(null)

  const items     = currentResult.items ?? []
  const multiItem = items.length > 1

  // ── User confirms food name ───────────────────────────────────────────
  async function handleConfirm() {
    setConfirmState("confirmed")
    try {
      await apiFetch("/label", {
        method : "POST",
        headers: { "Content-Type": "application/json" },
        body   : JSON.stringify({
          food_name : currentResult.name,
          image_url : result.imageUrl ?? null,
          source    : result.source ?? "openai",
          calories  : currentResult.calories,
          protein   : currentResult.macros.protein,
          carbs     : currentResult.macros.carbs,
          fat       : currentResult.macros.fat,
          confirmed : true,
        }),
      })
    } catch { /* silent */ }
  }

  // ── User edits food name ──────────────────────────────────────────────
  async function handleEdit() {
    if (!editedName.trim()) return
    setConfirmState("loading")
    setError(null)

    try {
      // Re-estimate the whole plate from the original photo plus the corrected
      // name. The server falls back to a per-100g lookup scaled by `grams`.
      const grams = currentResult.weightGrams
      const res = await apiFetch("/nutrition/estimate", {
        method : "POST",
        headers: { "Content-Type": "application/json" },
        body   : JSON.stringify({
          food     : editedName.trim(),
          image_url: currentResult.imageUrl ?? null,
          grams    : grams && grams > 0 ? grams : null,
        }),
      })
      if (!res.ok) throw new Error(await apiErrorMessage(res))
      const data = await res.json()
      if (data.calories == null) throw new Error("Couldn't find nutrition for this food. Try a different name.")

      const updated: ScanResult = {
        ...currentResult,
        name       : editedName.trim(),
        calories   : data.calories,
        macros     : {
          protein: data.protein ?? 0,
          carbs  : data.carbs   ?? 0,
          fat    : data.fat     ?? 0,
        },
        weightGrams: data.weight_grams ?? currentResult.weightGrams,
        serving    : data.serving ?? currentResult.serving,
        items      : [],   // the old list no longer matches the corrected plate
      }
      setCurrentResult(updated)
      setConfirmState("confirmed")
      onCorrected?.(updated)

      try {
        await apiFetch("/label", {
          method : "POST",
          headers: { "Content-Type": "application/json" },
          body   : JSON.stringify({
            food_name : editedName.trim(),
            image_url : result.imageUrl ?? null,
            source    : "user_correction",
            calories  : updated.calories,
            protein   : updated.macros.protein,
            carbs     : updated.macros.carbs,
            fat       : updated.macros.fat,
            confirmed : true,
          }),
        })
      } catch { /* silent */ }

    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : "Couldn't find nutrition for this food. Try a different name.")
      setConfirmState("editing")
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="relative -mx-6 h-[46svh] overflow-hidden" style={{ maskImage: "linear-gradient(#000 78%, transparent)" }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={currentResult.image}
          alt={currentResult.name}
          className="size-full object-cover"
          onError={(e) => { e.currentTarget.style.display = "none" }}
        />
      </div>

      <div className="-mt-10">
        {confirmState === "editing" || confirmState === "loading" ? (
          <div className="relative flex flex-col gap-3 pt-6">
            <label htmlFor="food-name" className="font-medium">What is it?</label>
            <input
              id="food-name"
              type="text"
              value={editedName}
              onChange={(e) => setEditedName(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleEdit()}
              placeholder="Chicken biryani with raita"
              autoFocus
              className="field"
            />
            {error && <p className="text-sm text-destructive">{error}</p>}
            <div className="flex gap-2">
              <Button
                onClick={handleEdit}
                disabled={!editedName.trim() || confirmState === "loading"}
                className="h-12 flex-1 rounded-full text-base font-semibold"
              >
                {confirmState === "loading" ? <Loader2 className="size-5 animate-spin" /> : "Count it again"}
              </Button>
              <Button
                variant="outline"
                onClick={() => setConfirmState("confirming")}
                disabled={confirmState === "loading"}
                className="h-12 rounded-full px-5 text-base"
              >
                Cancel
              </Button>
            </div>
          </div>
        ) : (
          <h1 className="relative font-display text-[2.5rem] text-balance break-words first-letter:uppercase">{currentResult.name}</h1>
        )}

        <p className="mt-3 flex items-baseline gap-2">
          <span className="text-5xl font-medium tabular-nums">{currentResult.calories.toLocaleString()}</span>
          <span className="text-lg">calories</span>
          {confirmState === "confirmed" && (
            <span className="ml-auto flex items-center gap-1 text-sm font-medium text-success">
              <Check className="size-4" aria-hidden="true" /> Saved
            </span>
          )}
        </p>
      </div>

      {confirmState === "confirming" && (
        <div>
          <p className="mb-2 font-medium">Did we get it right?</p>
          <div className="flex gap-2">
            <Button onClick={handleConfirm} className="h-12 flex-1 rounded-full text-base font-semibold">Yes, that&apos;s it</Button>
            <Button
              variant="outline"
              onClick={() => { setEditedName(currentResult.name); setConfirmState("editing") }}
              className="h-12 flex-1 rounded-full text-base font-semibold"
            >
              No, fix it
            </Button>
          </div>
        </div>
      )}

      <MacroSplit macros={currentResult.macros} />

      {multiItem && (
        <Section title="On the plate" note={`${items.length} foods`}>
          <ul className="flex flex-col gap-3">
            {items.map((item, i) => (
              <li key={i}>
                <p className="flex items-baseline gap-2">
                  <span className="first-letter:uppercase">{item.name}</span>
                  <span className="min-w-6 flex-1 border-b-2 border-dotted border-foreground/40" aria-hidden="true" />
                  <span className="font-medium tabular-nums">{item.calories}</span>
                </p>
                <p className="text-sm text-muted-foreground">
                  {item.weightGrams ? `${item.weightGrams} g, ` : ""}
                  {item.protein} g protein, {item.carbs} g carbs, {item.fat} g fat
                </p>
              </li>
            ))}
          </ul>
        </Section>
      )}
      <EstimateNote />
    </div>
  )
}
