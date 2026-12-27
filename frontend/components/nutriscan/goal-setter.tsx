"use client"

import { useState } from "react"
import { Loader2, Check } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useStore } from "@/lib/store"
import { calculateGoals } from "@/lib/api"
import { Section } from "./section"

type FitnessGoal = "cutting" | "bulking" | "maintaining"

const GOAL_OPTIONS: { value: FitnessGoal; label: string; desc: string }[] = [
  { value: "cutting",    label: "Cutting",    desc: "Lose fat, preserve muscle" },
  { value: "maintaining",label: "Maintaining", desc: "Stay at current weight" },
  { value: "bulking",    label: "Bulking",    desc: "Build muscle mass" },
]

// Same limits the server uses; values outside them are not saved.
const LIMITS = {
  weightKg   : { min: 25,   max: 300,  label: "Weight",       unit: "kg" },
  age        : { min: 13,   max: 100,  label: "Age",          unit: "years" },
  heightCm   : { min: 120,  max: 230,  label: "Height",       unit: "cm" },
  dailyGoal  : { min: 1200, max: 6000, label: "Daily calories", unit: "kcal" },
  proteinGoal: { min: 0,    max: 400,  label: "Protein",      unit: "g" },
  waterGoal  : { min: 500,  max: 6000, label: "Water goal",   unit: "ml" },
} as const

type LimitKey = keyof typeof LIMITS

function rangeErrors(form: Record<LimitKey, unknown>, keys: LimitKey[], required: LimitKey[]): string[] {
  const errors: string[] = []
  for (const key of keys) {
    const raw = form[key]
    const { min, max, label, unit } = LIMITS[key]
    if (raw === "" || raw === null || raw === undefined) {
      if (required.includes(key)) errors.push(`${label} is required.`)
      continue
    }
    const n = Number(raw)
    if (!Number.isFinite(n) || n < min || n > max) {
      errors.push(`${label} must be between ${min} and ${max} ${unit}.`)
    }
  }
  return errors
}

const ACTIVITY_OPTIONS = [
  { value: "sedentary", label: "Sedentary",  desc: "Desk job, little exercise" },
  { value: "moderate",  label: "Moderate",   desc: "Exercise 3 to 5 days a week" },
  { value: "active",    label: "Very Active", desc: "Hard exercise 6 or 7 days a week" },
]

export function GoalSetter({ uid }: { uid: string }) {
  const { profile, updateProfile } = useStore()
  const [saved,    setSaved]    = useState(false)
  const [loading,  setLoading]  = useState(false)
  const [calcLoading, setCalcLoading] = useState(false)
  const [calcNotes, setCalcNotes] = useState<string[]>([])
  const [calcError, setCalcError] = useState<string | null>(null)

  const [form, setForm] = useState({
    fitnessGoal  : profile.fitnessGoal,
    activityLevel: profile.activityLevel,
    dailyGoal    : profile.dailyGoal,
    proteinGoal  : profile.proteinGoal,
    waterGoal    : profile.waterGoal,
    weightKg     : profile.weightKg ?? "",
    age          : profile.age ?? "",
    heightCm     : profile.heightCm ?? "",
    gender       : profile.gender ?? "",
  })

  const saveErrors = rangeErrors(
    form as unknown as Record<LimitKey, unknown>,
    ["weightKg", "age", "heightCm", "dailyGoal", "proteinGoal", "waterGoal"],
    ["dailyGoal", "proteinGoal", "waterGoal"],
  )
  const calcErrors = [
    ...rangeErrors(form as unknown as Record<LimitKey, unknown>, ["weightKg", "age", "heightCm"], ["weightKg", "age", "heightCm"]),
    ...(form.gender ? [] : ["Please choose male or female for the calculation."]),
  ]

  async function autoCalculate() {
    if (calcErrors.length) return
    setCalcLoading(true)
    setCalcError(null)
    setCalcNotes([])
    try {
      const result = await calculateGoals(
        Number(form.weightKg),
        Number(form.age),
        form.fitnessGoal,
        form.activityLevel,
        form.gender as "male" | "female",
        Number(form.heightCm),
      )
      setForm((prev) => ({
        ...prev,
        dailyGoal  : result.daily_goal,
        proteinGoal: result.protein_goal,
        fitnessGoal: (result.fitness_goal as FitnessGoal) ?? prev.fitnessGoal,
      }))
      setCalcNotes(result.notes ?? [])
    } catch (err) {
      setCalcError(err instanceof Error ? err.message : "Couldn't calculate goals. Please try again.")
    } finally {
      setCalcLoading(false)
    }
  }

  async function handleSave() {
    if (saveErrors.length) return
    setLoading(true)
    try {
    await updateProfile({
      fitnessGoal  : form.fitnessGoal,
      activityLevel: form.activityLevel,
      dailyGoal    : Number(form.dailyGoal),
      proteinGoal  : Number(form.proteinGoal),
      waterGoal    : Number(form.waterGoal),
      weightKg     : form.weightKg ? Number(form.weightKg) : null,
      age          : form.age ? Number(form.age) : null,
      heightCm     : form.heightCm ? Number(form.heightCm) : null,
      gender       : form.gender === "male" || form.gender === "female" ? form.gender : null,
    }, uid)
    setSaved(true)
    setTimeout(() => setSaved(false), 2000)
    } catch {
      // The notice at the top of the app says it was not saved.
    } finally {
      setLoading(false)
    }
  }

  return (
    <Section title="Your goals" className="flex flex-col gap-5">

      {/* Fitness goal */}
      <div>
        <p className="mb-2 text-sm font-medium text-foreground">Fitness goal</p>
        <div className="flex gap-2">
          {GOAL_OPTIONS.map((g) => (
            <button
              key={g.value}
              onClick={() => setForm((prev) => ({ ...prev, fitnessGoal: g.value }))}
              className={`flex flex-1 flex-col items-center rounded-2xl border px-1.5 py-3 text-center transition-colors ${
                form.fitnessGoal === g.value
                  ? "border-primary bg-card"
                  : "border-border"
              }`}
            >
              <span className="text-sm font-semibold">{g.label}</span>
              <span className="mt-0.5 text-xs text-muted-foreground">{g.desc}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Activity level */}
      <div>
        <p className="mb-2 text-sm font-medium text-foreground">Activity level</p>
        <div className="flex flex-col gap-2">
          {ACTIVITY_OPTIONS.map((a) => (
            <button
              key={a.value}
              onClick={() => setForm((prev) => ({ ...prev, activityLevel: a.value as any }))}
              className={`flex items-center justify-between rounded-xl border px-4 py-3 text-left transition-colors ${
                form.activityLevel === a.value
                  ? "border-primary bg-card"
                  : "border-border"
              }`}
            >
              <span className="text-sm font-medium text-foreground">{a.label}</span>
              <span className="text-xs text-muted-foreground">{a.desc}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Sex for the calorie formula */}
      <div>
        <label className="mb-1.5 block text-sm font-medium text-foreground">Sex (for the calorie formula)</label>
        <div className="flex gap-2">
          {(["female", "male"] as const).map((g) => (
            <button
              key={g}
              type="button"
              onClick={() => setForm((prev) => ({ ...prev, gender: g }))}
              className={`h-12 flex-1 rounded-xl border text-sm font-medium capitalize transition-colors ${
                form.gender === g ? "border-primary bg-card" : "border-border text-muted-foreground"
              }`}
            >
              {g}
            </button>
          ))}
        </div>
      </div>

      {/* Weight, height and age for auto-calc */}
      <div className="flex gap-3">
        <div className="flex-1">
          <label className="mb-1.5 block text-sm font-medium">Weight (kg)</label>
          <input
            type="number"
            value={form.weightKg}
            onChange={(e) => setForm((prev) => ({ ...prev, weightKg: e.target.value }))}
            placeholder="75"
            min={LIMITS.weightKg.min}
            max={LIMITS.weightKg.max}
            className="field"
          />
        </div>
        <div className="flex-1">
          <label className="mb-1.5 block text-sm font-medium text-foreground">Age</label>
          <input
            type="number"
            value={form.age}
            onChange={(e) => setForm((prev) => ({ ...prev, age: e.target.value }))}
            placeholder="24"
            min={LIMITS.age.min}
            max={LIMITS.age.max}
            className="field"
          />
        </div>
        <div className="flex-1">
          <label className="mb-1.5 block text-sm font-medium text-foreground">Height (cm)</label>
          <input
            type="number"
            value={form.heightCm}
            onChange={(e) => setForm((prev) => ({ ...prev, heightCm: e.target.value }))}
            placeholder="170"
            min={LIMITS.heightCm.min}
            max={LIMITS.heightCm.max}
            className="field"
          />
        </div>
      </div>

      <Button
        variant="outline"
        onClick={autoCalculate}
        disabled={calcErrors.length > 0 || calcLoading}
        className="h-12 w-full rounded-full text-base"
      >
        {calcLoading ? <Loader2 className="size-4 animate-spin" /> : "Work out my goals for me"}
      </Button>
      {(form.weightKg !== "" || form.age !== "" || form.heightCm !== "") && calcErrors.length > 0 && (
        <p className="text-xs text-muted-foreground">{calcErrors[0]}</p>
      )}
      {calcError && <p className="text-xs text-destructive">{calcError}</p>}
      {calcNotes.map((note) => (
        <p key={note} className="rounded-xl border border-border bg-card px-3 py-2 text-sm">
          {note}
        </p>
      ))}

      {/* Manual overrides */}
      <div className="flex gap-3">
        <div className="flex-1">
          <label className="mb-1.5 block text-sm font-medium text-foreground">Daily calories</label>
          <input
            type="number"
            value={form.dailyGoal}
            onChange={(e) => setForm((prev) => ({ ...prev, dailyGoal: e.target.value as any }))}
            className="field"
          />
        </div>
        <div className="flex-1">
          <label className="mb-1.5 block text-sm font-medium text-foreground">Protein (g)</label>
          <input
            type="number"
            value={form.proteinGoal}
            onChange={(e) => setForm((prev) => ({ ...prev, proteinGoal: e.target.value as any }))}
            className="field"
          />
        </div>
      </div>

      <div>
        <label className="mb-1.5 block text-sm font-medium text-foreground">Daily water goal (ml)</label>
        <input
          type="number"
          value={form.waterGoal}
          onChange={(e) => setForm((prev) => ({ ...prev, waterGoal: e.target.value as any }))}
          className="field"
        />
      </div>

      {saveErrors.length > 0 && (
        <ul className="flex flex-col gap-1">
          {saveErrors.map((e) => (
            <li key={e} className="text-xs text-destructive">{e}</li>
          ))}
        </ul>
      )}

      <Button
        onClick={handleSave}
        disabled={loading || saveErrors.length > 0}
        className="h-12 w-full rounded-full text-base font-semibold"
      >
        {loading
          ? <Loader2 className="size-4 animate-spin" />
          : saved
          ? <><Check className="size-4" /> Saved</>
          : "Save goals"
        }
      </Button>
      <p className="text-xs leading-relaxed text-muted-foreground">
        Goals are estimates, not medical advice. Talk to a doctor or dietitian before a big change to how you eat.
      </p>
    </Section>
  )
}
