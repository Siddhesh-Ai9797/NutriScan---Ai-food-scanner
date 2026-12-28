"use client"

import { useState, useRef, useEffect, useCallback } from "react"
import { Loader2 } from "lucide-react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { Logo } from "@/components/nutriscan/logo"
import { ScanHero } from "@/components/nutriscan/scan-hero"
import { MacroSplit } from "@/components/nutriscan/macro-split"
import { Section } from "@/components/nutriscan/section"
import { ResultCard } from "@/components/nutriscan/result-card"
import { CalorieTracker } from "@/components/nutriscan/calorie-tracker"
import { RecentScans } from "@/components/nutriscan/recent-scans"
import { BottomNav, type Tab } from "@/components/nutriscan/bottom-nav"
import { Button } from "@/components/ui/button"
import { CoachChat } from "@/components/nutriscan/coach-chat"
import { WaterTracker } from "@/components/nutriscan/water-tracker"
import { WeeklyChart } from "@/components/nutriscan/weekly-chart"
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
  const [tab, setTab] = useState<Tab>("today")
  const [scanState, setScanState] = useState<ScanState>("idle")
  const [result, setResult] = useState<ScanResult | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [photo, setPhoto] = useState<string | null>(null)
  const [typing, setTyping] = useState(false)
  const cameraRef = useRef<HTMLInputElement>(null)
  const galleryRef = useRef<HTMLInputElement>(null)
  // Id and pending save of the meal logged by the current scan, so an edit
  // can update that same meal instead of leaving the old name and calories.
  const scanMealRef = useRef<{ id: string; saved: Promise<unknown> } | null>(null)

  const {
    logMeal, updateLoggedMeal, totalCalories, streak,
    profile, profileLoaded, loadMeals, loadProfile, loadWater, refreshIfNewDay, setNotice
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
  const firstName = displayName.trim().split(/\s+/)[0]

  // Load all user data on mount
  useEffect(() => {
    if (user.uid) {
      loadProfile(user.uid)
      loadMeals(user.uid)
      loadWater(user.uid)
    }
  }, [user.uid])

  // Phones keep the app open for days. Start a new day at midnight, or when the user comes back.
  useEffect(() => {
    const check = () => refreshIfNewDay(user.uid)
    const timer = setInterval(check, 60_000)
    document.addEventListener("visibilitychange", check)
    return () => {
      clearInterval(timer)
      document.removeEventListener("visibilitychange", check)
    }
  }, [user.uid, refreshIfNewDay])

  async function handleFile(file: File) {
    setScanState("scanning")
    setError(null)
    setPhoto(URL.createObjectURL(file))
    window.scrollTo(0, 0)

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
    if (next === "today" && tab === "today" && scanState !== "scanning") reset()
  }

  const pickFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) handleFile(file)
    e.target.value = ""
  }

  return (
    <div className="mx-auto min-h-dvh max-w-md pb-[calc(5rem+env(safe-area-inset-bottom))]">
      {/* The first one opens the phone's camera, the second one opens saved photos. */}
      <input ref={cameraRef} type="file" accept="image/*" capture="environment" aria-label="Take a photo" tabIndex={-1} className="sr-only" onChange={pickFile} />
      <input ref={galleryRef} type="file" accept="image/*,.heic,.heif" aria-label="Choose a photo" tabIndex={-1} className="sr-only" onChange={pickFile} />

      <main className="flex flex-col gap-9 px-6">
        {/* The first screen. It fills the phone, whatever messages are at the top. */}
        <div className={`flex flex-col ${tab === "today" ? "min-h-[calc(100svh-4rem-env(safe-area-inset-bottom))]" : tab === "coach" ? "h-[calc(100svh-4rem-env(safe-area-inset-bottom))] pt-6" : "pt-8 empty:hidden"}`}>
          <div className="flex flex-col gap-3 pb-4 pt-3 empty:hidden">
            <NoticeBar />
            {unsaved && (
              <div role="alert" className="flex items-center gap-3 rounded-2xl bg-destructive/15 px-4 py-3 text-sm text-destructive">
                <p className="flex-1">Your last meal is not saved yet. Check your connection.</p>
                <button onClick={retrySave} disabled={unsaved.busy} className="font-semibold underline">
                  {unsaved.busy ? "Saving" : "Try again"}
                </button>
              </div>
            )}
            <VerifyEmail />
          </div>
            {tab === "today" && (scanState === "idle" ? (
              <ScanHero
                name={firstName}
                onCamera={() => cameraRef.current?.click()}
                onGallery={() => galleryRef.current?.click()}
                onMenu={() => document.getElementById("menu-photo")?.click()}
                onType={() => setTyping(true)}
                onDropFile={handleFile}
              />
            ) : (
              <ScanFlow
                scanState={scanState}
                photo={photo}
                result={result}
                error={error}
                onReset={reset}
                onCorrected={handleCorrected}
              />
            ))}
          {tab === "coach" && <CoachChat uid={user.uid} userName={firstName} />}
        </div>

        {tab === "today" && (
          <>
            <RecentScans adding={typing} setAdding={setTyping} />
            <CalorieTracker />
            <WaterTracker uid={user.uid} />
            <MenuScanner />
          </>
        )}

        {tab === "week" && (
          <>
            <h1 className="font-display text-[2.75rem]">
              {streak > 1 ? `${streak} day streak` : "Your week"}
            </h1>
            <WeeklyChart />
            <CalorieTracker />
            {result && (
              <Section title="Your last scan" note={`${result.calories} kcal`}>
                <MacroSplit macros={result.macros} />
              </Section>
            )}
          </>
        )}

        {tab === "you" && (
          <>
            <div>
              <h1 className="font-display text-[2.75rem] break-words">{displayName}</h1>
              <p className="mt-1 break-words text-muted-foreground">{user.email}</p>
              <p className="mt-3 first-letter:uppercase">
                {profile.fitnessGoal}, {totalCalories.toLocaleString()} of {profile.dailyGoal.toLocaleString()} kcal today
              </p>
            </div>
            <PlanCard status={plan} onUpgrade={() => setUpgrading(true)} />
            <GoalSetter key={profileLoaded ? "loaded" : "loading"} uid={user.uid} />
            <Button variant="outline" onClick={onLogout} className="h-12 rounded-full text-base font-semibold">
              Sign out
            </Button>
            <footer className="flex flex-col items-center gap-3 pb-4">
              <Logo />
              <nav className="flex flex-wrap justify-center gap-x-5 text-sm text-muted-foreground [&_a]:py-3">
                <Link href="/privacy">Privacy</Link>
                <Link href="/terms">Terms</Link>
                <Link href="/support">Support</Link>
                <Link href="/delete-account" className="text-destructive">Delete account</Link>
              </nav>
            </footer>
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
  photo,
  result,
  error,
  onReset,
  onCorrected,
}: {
  scanState: ScanState
  photo: string | null
  result: ScanResult | null
  error: string | null
  onReset: () => void
  onCorrected: (updated: ScanResult) => void
}) {
  if (scanState === "done" && result) {
    return (
      <div className="flex flex-col gap-6">
        <ResultCard result={result} onCorrected={onCorrected} />
        <Button onClick={onReset} className="h-14 w-full rounded-full text-lg font-semibold">
          Scan another meal
        </Button>
      </div>
    )
  }

  const words = scanState === "scanning"
    ? { title: "Looking at your plate", text: "This takes about ten seconds." }
    : scanState === "unknown"
      ? { title: "We can\u2019t see the food", text: "Try again with more light, and hold the phone right above the plate." }
      : { title: "That didn\u2019t work", text: error }

  return (
    <div role={scanState === "error" ? "alert" : "status"} className="flex flex-1 flex-col items-center justify-center gap-8 text-center">
      <div className="relative size-64">
        <div className={`absolute -inset-3 rounded-full border-4 border-dotted border-primary ${scanState === "scanning" ? "animate-[spin_9s_linear_infinite]" : "opacity-40"}`} />
        <div className="size-full overflow-hidden rounded-full bg-card">
          {photo && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={photo} alt="Your photo" className="size-full object-cover" onError={(e) => { e.currentTarget.style.display = "none" }} />
          )}
        </div>
      </div>
      <div>
        <h1 className="font-display text-[2.5rem] text-balance">{words.title}</h1>
        <p className="mt-3 text-lg text-balance">{words.text}</p>
      </div>
      {scanState !== "scanning" && (
        <Button onClick={onReset} className="h-14 w-full rounded-full text-lg font-semibold">Try again</Button>
      )}
    </div>
  )
}
