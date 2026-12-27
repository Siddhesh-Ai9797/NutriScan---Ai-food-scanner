"use client"

import { useState, useRef, useEffect, useCallback } from "react"
import { Loader2, RotateCcw, AlertCircle, LogOut } from "lucide-react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { Logo } from "@/components/nutriscan/logo"
import { UploadZone } from "@/components/nutriscan/upload-zone"
import { ResultCard } from "@/components/nutriscan/result-card"
import { CalorieTracker } from "@/components/nutriscan/calorie-tracker"
import { RecentScans } from "@/components/nutriscan/recent-scans"
import { BottomNav, type Tab } from "@/components/nutriscan/bottom-nav"
import { MacroDonut } from "@/components/nutriscan/macro-donut"
import { Button } from "@/components/ui/button"
import { CoachChat } from "@/components/nutriscan/coach-chat"
import { WaterTracker } from "@/components/nutriscan/water-tracker"
import { WeeklyChart } from "@/components/nutriscan/weekly-chart"
import { StreakBadge } from "@/components/nutriscan/streak-badge"
import { GoalSetter } from "@/components/nutriscan/goal-setter"
import { MenuScanner } from "@/components/nutriscan/menu-scanner"
import { scanFood } from "@/lib/api"
import { saveMeal, newMealId, updateMeal } from "@/lib/meals"
import { useStore, getCurrentMeal } from "@/lib/store"
import { useAuth } from "@/lib/auth"
import { NoticeBar } from "@/components/nutriscan/notice-bar"
import { VerifyEmail } from "@/components/nutriscan/verify-email"
import { PlanCard, UpgradeSheet, usePlan } from "@/components/nutriscan/plan-card"
import type { ScanResult } from "@/lib/nutriscan-data"

type ScanState = "idle" | "scanning" | "done" | "error" | "unknown"

export default function Page() {
  const { user, loading, logout } = useAuth()
  const router = useRouter()

  useEffect(() => {
    if (!loading && !user) router.push("/auth")
  }, [user, loading, router])

  if (loading) return (
    <div className="flex min-h-dvh items-center justify-center">
      <Loader2 className="size-8 animate-spin text-primary" />
    </div>
  )

  if (!user) return null
  return <AppShell user={user} onLogout={logout} />
}

// Firestore waits silently while offline, so a save that takes too long counts as not saved yet.
function withTimeout<T>(work: Promise<T>, ms = 12000): Promise<T> {
  return Promise.race([
    work,
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error("timed out")), ms)),
  ])
}

function AppShell({
  user,
  onLogout,
}: {
  user: { displayName?: string | null; email?: string | null; uid: string }
  onLogout: () => Promise<void>
}) {
  const [tab, setTab] = useState<Tab>("home")
  const [scanState, setScanState] = useState<ScanState>("idle")
  const [result, setResult] = useState<ScanResult | null>(null)
  const [error, setError] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  // Id and pending save of the meal logged by the current scan, so an edit
  // can update that same meal instead of leaving the old name and calories.
  const scanMealRef = useRef<{ id: string; saved: Promise<unknown> } | null>(null)

  const {
    logMeal, updateLoggedMeal, totalCalories, totalProtein,
    profile, profileLoaded, loadMeals, loadProfile, loadWater, setNotice
  } = useStore()

  const { status: plan, reload: reloadPlan } = usePlan()
  const [upgrading, setUpgrading] = useState(false)
  // A meal that could not be saved, kept so the user can try again.
  const [unsaved, setUnsaved] = useState<{ save: () => Promise<unknown>; busy: boolean } | null>(null)

  // Any request the free plan does not cover opens the plan page.
  useEffect(() => {
    const open = () => { reloadPlan(); setUpgrading(true) }
    window.addEventListener("nutriscan:upgrade", open)
    return () => window.removeEventListener("nutriscan:upgrade", open)
  }, [reloadPlan])

  const displayName = user.displayName ?? user.email?.split("@")[0] ?? "User"
  const initials = displayName.slice(0, 2).toUpperCase()

  // Load all user data on mount
  useEffect(() => {
    if (user.uid) {
      loadProfile(user.uid)
      loadMeals(user.uid)
      loadWater(user.uid)
    }
  }, [user.uid])

  async function handleFile(file: File) {
    setScanState("scanning")
    setError(null)

    try {
      const data = await scanFood(file)

      if (data.source === "unknown") {
        setScanState("unknown")
        return
      }

      setResult(data)
      setScanState("done")
      const meal = getCurrentMeal()
      const mealId = newMealId()
      logMeal(data, meal, mealId)

      // Save to Firestore
      const save = () => withTimeout(saveMeal(user.uid, {
        name: data.name,
        calories: data.calories,
        protein: data.macros.protein,
        carbs: data.macros.carbs,
        fat: data.macros.fat,
        meal,
        weightGrams: data.weightGrams ?? null,
        serving: data.serving ?? null,
        source: data.source ?? "openai",
        imageUrl: data.imageUrl ?? null,
      }, mealId))
      const saved = save().then(
        () => loadMeals(user.uid),
        (err) => { console.error("Failed to save meal:", err); setUnsaved({ save, busy: false }) },
      )
      scanMealRef.current = { id: mealId, saved }
      reloadPlan()
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.")
      setScanState("error")
    }
  }

  async function retrySave() {
    if (!unsaved) return
    setUnsaved({ ...unsaved, busy: true })
    try {
      await unsaved.save()
      setUnsaved(null)
      loadMeals(user.uid)
    } catch {
      setUnsaved({ ...unsaved, busy: false })
    }
  }

  // User corrected the food name → update the meal this scan logged
  async function handleCorrected(updated: ScanResult) {
    setResult(updated)
    const current = scanMealRef.current
    if (!current) return
    updateLoggedMeal(current.id, updated)
    try {
      await current.saved
      await updateMeal(current.id, {
        name: updated.name,
        calories: updated.calories,
        protein: updated.macros.protein,
        carbs: updated.macros.carbs,
        fat: updated.macros.fat,
        source: "user_correction",
        serving: updated.serving ?? null,
      })
      loadMeals(user.uid)
    } catch (err) {
      console.error("Failed to update meal:", err)
      setNotice("Your correction was not saved to your log. Please delete the meal and add it again.")
    }
  }

  const closeUpgrade = useCallback(() => setUpgrading(false), [])

  function reset() {
    setScanState("idle")
    setResult(null)
    setError(null)
    scanMealRef.current = null
  }

  function changeTab(next: Tab) {
    setTab(next)
    window.scrollTo(0, 0)
    if (next === "scan" && scanState === "done") reset()
  }

  const greeting =
    new Date().getHours() < 12
      ? "Good morning"
      : new Date().getHours() < 17
        ? "Good afternoon"
        : "Good evening"

  return (
    <div className="mx-auto min-h-dvh max-w-md bg-background pb-24">
      <header className="sticky top-0 z-10 flex items-center justify-between border-b border-border bg-background/90 px-5 py-4 backdrop-blur">
        <Logo />
        <div className="flex items-center gap-2">
          <StreakBadge />
          <button
            onClick={onLogout}
            className="flex size-9 items-center justify-center rounded-full text-muted-foreground hover:text-foreground"
            title="Sign out"
          >
            <LogOut className="size-4" />
          </button>
          <span className="flex size-9 items-center justify-center rounded-full bg-secondary text-sm font-semibold text-secondary-foreground">
            {initials}
          </span>
        </div>
      </header>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*,.heic,.heif"
        capture={undefined}
        className="sr-only"
        onChange={(e) => {
          const file = e.target.files?.[0]
          if (file) handleFile(file)
          e.target.value = ""
        }}
      />

      <main className="flex flex-col gap-5 px-5 py-5">
        <NoticeBar />
        {unsaved && (
          <div role="alert" className="flex items-center gap-3 rounded-2xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
            <p className="flex-1">Your last meal is not saved yet. Check your connection.</p>
            <button onClick={retrySave} disabled={unsaved.busy} className="font-semibold underline">
              {unsaved.busy ? "Saving" : "Try again"}
            </button>
          </div>
        )}
        <VerifyEmail />
        {tab === "home" && (
          <>
            <div>
              <p className="text-sm text-muted-foreground">{greeting}, {displayName}</p>
              <h1 className="text-2xl font-bold text-foreground">What did you eat?</h1>
            </div>
            <ScanFlow
              scanState={scanState}
              result={result}
              error={error}
              onFileSelect={() => fileInputRef.current?.click()}
              onReset={reset}
              onCorrected={handleCorrected}
            />
            <CalorieTracker />
            <WaterTracker uid={user.uid} />
            <RecentScans />
          </>
        )}

        {tab === "scan" && (
          <>
            <h1 className="text-2xl font-bold text-foreground">Scan a meal</h1>
            <ScanFlow
              scanState={scanState}
              result={result}
              error={error}
              onFileSelect={() => fileInputRef.current?.click()}
              onReset={reset}
              onCorrected={handleCorrected}
            />
            <MenuScanner />
          </>
        )}

        {tab === "stats" && (
          <>
            <h1 className="text-2xl font-bold text-foreground">Your stats</h1>
            <CalorieTracker />
            <WeeklyChart />
            {result && (
              <div className="rounded-3xl border border-border bg-card p-5">
                <h3 className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Last scan macros
                </h3>
                <MacroDonut macros={result.macros} calories={result.calories} />
              </div>
            )}
            <RecentScans />
          </>
        )}

        {tab === "profile" && (
          <>
            <h1 className="text-2xl font-bold text-foreground">Profile</h1>
            <div className="flex flex-col items-center gap-3 rounded-3xl border border-border bg-card p-8 text-center">
              <span className="flex size-16 items-center justify-center rounded-full bg-primary text-xl font-bold text-primary-foreground">
                {initials}
              </span>
              <div>
                <p className="text-lg font-semibold text-foreground">{displayName}</p>
                <p className="text-sm text-muted-foreground">{user.email}</p>
                <p className="mt-1 text-sm text-muted-foreground capitalize">
                  Goal: {profile.fitnessGoal}
                </p>
                <p className="text-sm text-muted-foreground">
                  {totalCalories} / {profile.dailyGoal} kcal today
                </p>
              </div>
              <Button
                variant="outline"
                onClick={onLogout}
                className="mt-2 h-10 rounded-full px-6 text-sm font-semibold text-destructive border-destructive/30 hover:bg-destructive/10"
              >
                <LogOut className="size-4" />
                Sign out
              </Button>
            </div>
            <PlanCard status={plan} onUpgrade={() => setUpgrading(true)} />
            <GoalSetter key={profileLoaded ? "loaded" : "loading"} uid={user.uid} />
            <CoachChat userName={displayName} />
            <nav className="flex flex-wrap justify-center gap-x-5 gap-y-2 py-2 text-xs text-muted-foreground">
              <Link href="/privacy">Privacy</Link>
              <Link href="/terms">Terms</Link>
              <Link href="/support">Support</Link>
              <Link href="/delete-account" className="text-destructive">Delete account</Link>
            </nav>
          </>
        )}
      </main>

      <BottomNav active={tab} onChange={changeTab} />
      {upgrading && plan?.enabled && plan.plan === "free" && (
        <UpgradeSheet
          status={plan}
          onClose={closeUpgrade}
          onUpgraded={() => { setUpgrading(false); reloadPlan() }}
        />
      )}
    </div>
  )
}

function ScanFlow({
  scanState,
  result,
  error,
  onFileSelect,
  onReset,
  onCorrected,
}: {
  scanState: ScanState
  result: ScanResult | null
  error: string | null
  onFileSelect: () => void
  onReset: () => void
  onCorrected: (updated: ScanResult) => void
}) {
  if (scanState === "scanning") {
    return (
      <div className="flex flex-col items-center gap-3 rounded-3xl border border-border bg-card px-6 py-16 text-center">
        <Loader2 className="size-8 animate-spin text-primary" />
        <p className="text-sm font-medium text-foreground">Analyzing your meal…</p>
        <p className="text-xs text-muted-foreground">Estimating calories and macros</p>
      </div>
    )
  }

  if (scanState === "done" && result) {
    return (
      <div className="flex flex-col gap-4">
        <ResultCard result={result} onCorrected={onCorrected} />
        <Button
          variant="outline"
          onClick={onReset}
          className="h-11 w-full rounded-full text-sm font-semibold"
        >
          <RotateCcw className="size-4" />
          Scan Another
        </Button>
      </div>
    )
  }

  if (scanState === "unknown") {
    return (
      <div className="flex flex-col items-center gap-4 rounded-3xl border border-border bg-card px-6 py-12 text-center">
        <AlertCircle className="size-10 text-muted-foreground" />
        <div>
          <p className="text-sm font-medium text-foreground">Could not identify this food</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Please try a clearer photo or better lighting.
          </p>
        </div>
        <Button variant="outline" onClick={onReset} className="h-11 rounded-full px-6 text-sm font-semibold">
          <RotateCcw className="size-4" /> Try Again
        </Button>
      </div>
    )
  }

  if (scanState === "error") {
    return (
      <div className="flex flex-col items-center gap-4 rounded-3xl border border-destructive/30 bg-card px-6 py-12 text-center">
        <AlertCircle className="size-10 text-destructive" />
        <div>
          <p className="text-sm font-medium text-foreground">Something went wrong</p>
          <p className="mt-1 text-xs text-muted-foreground">{error}</p>
        </div>
        <Button variant="outline" onClick={onReset} className="h-11 rounded-full px-6 text-sm font-semibold">
          Try Again
        </Button>
      </div>
    )
  }

  return <UploadZone onScan={onFileSelect} />
}