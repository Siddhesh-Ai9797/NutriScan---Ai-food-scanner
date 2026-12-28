"use client"

import { createContext, useContext, useState, useCallback, useRef, type ReactNode } from "react"
import type { ScanResult, MealCategory } from "./nutriscan-data"
import { countStreak, daysAgo } from "./days"
import { useAuth } from "./auth"
import { fetchMealsSince, saveUserProfile, fetchUserProfile, saveWaterIntake, fetchWaterIntake } from "./meals"

export type LoggedMeal = {
  id: string
  name: string
  calories: number
  protein: number
  carbs: number
  fat: number
  meal: MealCategory
  time: string
  image: string
}

export type UserProfile = {
  dailyGoal: number
  proteinGoal: number
  fitnessGoal: "cutting" | "bulking" | "maintaining"
  activityLevel: "sedentary" | "moderate" | "active"
  weightKg: number | null
  age: number | null
  waterGoal: number   // ml per day
  gender: "male" | "female" | null
  heightCm: number | null
}

export type DayCalories = {
  date: string   // "Mon", "Tue" etc
  calories: number
}

type StoreState = {
  // Profile
  profile: UserProfile
  updateProfile: (p: Partial<UserProfile>, uid: string) => Promise<void>
  loadProfile: (uid: string) => Promise<void>
  profileLoaded: boolean

  // Meals
  loggedMeals: LoggedMeal[]
  logMeal: (result: ScanResult, meal: MealCategory, id?: string) => void
  updateLoggedMeal: (id: string, result: ScanResult) => void
  removeMeal: (id: string) => void
  /** Returns today's meals, or null when they could not be loaded. */
  loadMeals: (uid: string) => Promise<LoggedMeal[] | null>
  /** Today's meals. Loads them first if the list is missing or from yesterday. */
  mealsToday: (uid: string) => Promise<LoggedMeal[] | null>
  /** Starts a new day if midnight has passed since the last load. */
  refreshIfNewDay: (uid: string) => void

  // Weekly chart data
  weeklyData: DayCalories[]

  // Water
  waterMl: number
  addWater: (ml: number, uid?: string) => void
  undoWater: (uid?: string) => void
  lastWaterAdd: number | null
  resetWater: () => void
  loadWater: (uid: string) => Promise<void>

  // Streak
  streak: number

  // Message shown at the top of the app when something was not saved
  notice: string | null
  setNotice: (message: string | null) => void

  // Derived
  totalCalories: number
  totalProtein: number
  mealBreakdown: { meal: MealCategory; label: string; calories: number }[]
}

const DEFAULT_PROFILE: UserProfile = {
  dailyGoal: 2200,
  proteinGoal: 150,
  fitnessGoal: "maintaining",
  activityLevel: "moderate",
  weightKg: null,
  age: null,
  waterGoal: 2500,
  gender: null,
  heightCm: null,
}

const MEAL_LABELS: Record<MealCategory, string> = {
  breakfast: "Breakfast",
  lunch: "Lunch",
  dinner: "Dinner",
  snacks: "Snacks",
}

function formatTime(date: Date): string {
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
}

const StoreContext = createContext<StoreState | null>(null)

// A new store for each user, so one person's meals and goals can never show
// up for the next person who signs in on the same phone.
export function StoreProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  return <UserStore key={user?.uid ?? "signed-out"}>{children}</UserStore>
}

function UserStore({ children }: { children: ReactNode }) {
  const [profileLoaded, setProfileLoaded] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [loggedMeals, setLoggedMeals] = useState<LoggedMeal[]>([])
  const [profile, setProfile] = useState<UserProfile>(DEFAULT_PROFILE)
  const [weeklyData, setWeeklyData] = useState<DayCalories[]>([])
  const [waterMl, setWaterMl] = useState(0)
  // Amounts added in this session, newest last, so a wrong tap can be undone.
  const [waterAdds, setWaterAdds] = useState<number[]>([])
  // Refs hold the latest values so fast repeated taps never use a stale total.
  const waterRef = useRef(0)
  const waterAddsRef = useRef<number[]>([])

  const [streak, setStreak] = useState(0)
  // The day that the lists on the screen belong to. Null until the meals are loaded.
  const loadedDay = useRef<string | null>(null)

  // ── Profile ────────────────────────────────────────────────────────────
  const loadProfile = useCallback(async (uid: string) => {
    try {
      const p = await fetchUserProfile(uid)
      if (p) setProfile({ ...DEFAULT_PROFILE, ...p })
      setProfileLoaded(true)
    } catch (err) {
      console.error("Failed to load profile:", err)
      setNotice("We couldn't load your goals. Check your connection and reopen the app.")
    }
  }, [])

  const updateProfile = useCallback(async (updates: Partial<UserProfile>, uid: string) => {
    const newProfile = { ...profile, ...updates }
    setProfile(newProfile)
    try {
      await saveUserProfile(uid, newProfile)
    } catch (err) {
      console.error("Failed to save profile:", err)
      setNotice("Your goals were not saved. Please try again.")
      throw err
    }
  }, [profile])

  // ── Meals ──────────────────────────────────────────────────────────────
  const logMeal = useCallback((result: ScanResult, meal: MealCategory, id?: string) => {
    const newMeal: LoggedMeal = {
      id: id ?? crypto.randomUUID(),
      name: result.name,
      calories: result.calories,
      protein: result.macros.protein,
      carbs: result.macros.carbs,
      fat: result.macros.fat,
      meal,
      time: `Today, ${formatTime(new Date())}`,
      image: result.image,
    }
    setLoggedMeals((prev) => [newMeal, ...prev])
    setStreak((prev) => Math.max(prev, 1))
  }, [])

  // One read covers today's list, the weekly chart and the streak.
  const loadMeals = useCallback(async (uid: string): Promise<LoggedMeal[] | null> => {
    try {
      let days = 30
      let meals = await fetchMealsSince(uid, daysAgo(days))
      let count = countStreak(meals)
      // A streak that fills the whole window may be longer, so look further back.
      while (count >= days - 1 && days < 2000) {
        days *= 3
        meals = await fetchMealsSince(uid, daysAgo(days))
        count = countStreak(meals)
      }
      setStreak(count)

      const today = daysAgo(0)
      const todaysMeals = meals.filter((m) => m.createdAt.toDate() >= today).map((m): LoggedMeal => ({
        id: m.id,
        name: m.name,
        calories: m.calories,
        protein: m.protein,
        carbs: m.carbs,
        fat: m.fat,
        meal: m.meal,
        time: `Today, ${formatTime(m.createdAt.toDate())}`,
        image: m.imageUrl ?? "",
      }))
      setLoggedMeals(todaysMeals)
      loadedDay.current = today.toDateString()

      const totals: Record<string, number> = {}
      meals.forEach((m) => {
        const key = m.createdAt.toDate().toDateString()
        totals[key] = (totals[key] || 0) + m.calories
      })
      setWeeklyData(Array.from({ length: 7 }, (_, i) => {
        const day = daysAgo(6 - i)
        return {
          date: day.toLocaleDateString("en-US", { weekday: "short" }),
          calories: totals[day.toDateString()] || 0,
        }
      }))
      return todaysMeals
    } catch (err) {
      console.error("Failed to load meals:", err)
      setNotice("We couldn't load your meals. Check your connection and reopen the app.")
      return null
    }
  }, [])

  const mealsToday = useCallback(async (uid: string) => (
    loadedDay.current === new Date().toDateString() ? loggedMeals : loadMeals(uid)
  ), [loggedMeals, loadMeals])

  const updateLoggedMeal = useCallback((id: string, result: ScanResult) => {
    setLoggedMeals((prev) =>
      prev.map((m) =>
        m.id === id
          ? {
              ...m,
              name: result.name,
              calories: result.calories,
              protein: result.macros.protein,
              carbs: result.macros.carbs,
              fat: result.macros.fat,
            }
          : m,
      ),
    )
  }, [])

  const removeMeal = useCallback((id: string) => {
    setLoggedMeals((prev) => prev.filter((m) => m.id !== id))
  }, [])

  // ── Water ──────────────────────────────────────────────────────────────
  const loadWater = useCallback(async (uid: string) => {
    try {
      const ml = await fetchWaterIntake(uid)
      waterRef.current = ml
      waterAddsRef.current = []
      setWaterAdds([])
      setWaterMl(ml)
    } catch (err) {
      console.error("Failed to load water:", err)
    }
  }, [])
  const addWater = useCallback((ml: number, uid?: string) => {
    waterRef.current += ml
    waterAddsRef.current = [...waterAddsRef.current, ml]
    setWaterMl(waterRef.current)
    setWaterAdds(waterAddsRef.current)
    if (uid) saveWaterIntake(uid, waterRef.current).catch((err) => {
      console.error("Failed to save water:", err)
      setNotice("Your water was not saved. Please try again.")
    })
  }, [])

  const refreshIfNewDay = useCallback((uid: string) => {
    if (loadedDay.current === null || loadedDay.current === new Date().toDateString()) return
    loadMeals(uid)
    loadWater(uid)
  }, [loadMeals, loadWater])

  const undoWater = useCallback((uid?: string) => {
    const last = waterAddsRef.current[waterAddsRef.current.length - 1]
    if (last === undefined) return
    waterRef.current = Math.max(waterRef.current - last, 0)
    waterAddsRef.current = waterAddsRef.current.slice(0, -1)
    setWaterMl(waterRef.current)
    setWaterAdds(waterAddsRef.current)
    if (uid) saveWaterIntake(uid, waterRef.current).catch((err) => {
      console.error("Failed to save water:", err)
      setNotice("Your water was not saved. Please try again.")
    })
  }, [])
  const resetWater = useCallback(() => {
    waterRef.current = 0
    waterAddsRef.current = []
    setWaterAdds([])
    setWaterMl(0)
  }, [])

  // ── Derived ────────────────────────────────────────────────────────────
  const totalCalories = loggedMeals.reduce((sum, m) => sum + m.calories, 0)
  const totalProtein = loggedMeals.reduce((sum, m) => sum + m.protein, 0)

  const mealBreakdown = (["breakfast", "lunch", "dinner", "snacks"] as MealCategory[]).map(
    (meal) => ({
      meal,
      label: MEAL_LABELS[meal],
      calories: loggedMeals
        .filter((m) => m.meal === meal)
        .reduce((sum, m) => sum + m.calories, 0),
    })
  )

  return (
    <StoreContext.Provider value={{
      profile,
      updateProfile,
      loadProfile,
      profileLoaded,
      loggedMeals,
      logMeal,
      updateLoggedMeal,
      removeMeal,
      loadMeals,
      mealsToday,
      refreshIfNewDay,
      weeklyData,
      waterMl,
      addWater,
      undoWater,
      lastWaterAdd: waterAdds.length ? waterAdds[waterAdds.length - 1] : null,
      resetWater,
      loadWater,
      streak,
      notice,
      setNotice,
      totalCalories,
      totalProtein,
      mealBreakdown,
    }}>
      {children}
    </StoreContext.Provider>
  )
}

export function useStore() {
  const ctx = useContext(StoreContext)
  if (!ctx) throw new Error("useStore must be used inside StoreProvider")
  return ctx
}

export function getCurrentMeal(): MealCategory {
  const hour = new Date().getHours()
  if (hour >= 6 && hour < 11) return "breakfast"
  if (hour >= 11 && hour < 15) return "lunch"
  if (hour >= 15 && hour < 18) return "snacks"
  if (hour >= 18 && hour < 22) return "dinner"
  return "snacks"   // 10 PM — 6 AM
}