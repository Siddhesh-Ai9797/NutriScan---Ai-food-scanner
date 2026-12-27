import {
  collection, query, where,
  getDocs, serverTimestamp, orderBy,
  doc, setDoc, getDoc, updateDoc, deleteDoc,
  type QueryDocumentSnapshot, type Timestamp,
} from "firebase/firestore"
import { apiErrorMessage, apiFetch } from "./api"
import { db } from "./firebase"
import type { MealCategory } from "./nutriscan-data"
import type { UserProfile } from "./store"

export type MealRecord = {
  id          : string
  userId      : string
  name        : string
  calories    : number
  protein     : number
  carbs       : number
  fat         : number
  meal        : MealCategory
  weightGrams : number | null
  serving     : string | null
  source      : string
  imageUrl    : string | null
  createdAt   : Timestamp
}

// ── New meal id (created locally so the UI and Firestore share one id) ────
export function newMealId(): string {
  return doc(collection(db, "meals")).id
}

// ── Save a meal ───────────────────────────────────────────────────────────
export async function saveMeal(
  userId: string,
  data  : Omit<MealRecord, "id" | "userId" | "createdAt">,
  id    : string = newMealId(),
): Promise<string> {
  await setDoc(doc(db, "meals", id), {
    ...data,
    userId,
    createdAt: serverTimestamp(),
  })
  return id
}

// ── Update a meal after the user corrects it ──────────────────────────────
export type MealCorrection = Pick<MealRecord, "name" | "calories" | "protein" | "carbs" | "fat"> & {
  source : string
  serving: string | null
}

export async function updateMeal(id: string, data: MealCorrection): Promise<void> {
  await updateDoc(doc(db, "meals", id), data)
}

// ── Delete a meal, its photo and its food label ───────────────────────────
export async function deleteMeal(id: string): Promise<void> {
  const ref  = doc(db, "meals", id)
  const url  = (await getDoc(ref)).data()?.imageUrl as string | null | undefined
  if (url) {
    const response = await apiFetch("/photos/delete", {
      method : "POST",
      headers: { "Content-Type": "application/json" },
      body   : JSON.stringify({ image_url: url }),
    })
    // 404 means the photo is already gone, which is fine.
    if (!response.ok && response.status !== 404) throw new Error(await apiErrorMessage(response))
  }
  await deleteDoc(ref)
}

// ── Fetch every meal logged since a date, newest first ────────────────────
export async function fetchMealsSince(userId: string, since: Date): Promise<MealRecord[]> {
  const mine = where("userId", "==", userId)
  let docs: QueryDocumentSnapshot[]
  try {
    // Needs the userId + createdAt index from firestore.indexes.json
    docs = (await getDocs(query(
      collection(db, "meals"), mine, where("createdAt", ">=", since), orderBy("createdAt", "desc"),
    ))).docs
  } catch (err) {
    if ((err as { code?: string }).code !== "failed-precondition") throw err
    // The index does not exist yet: read all of the user's meals and filter here.
    docs = (await getDocs(query(collection(db, "meals"), mine))).docs
  }
  return docs
    .map((d) => ({ id: d.id, ...d.data() } as MealRecord))
    .filter((m) => m.createdAt?.toDate() >= since)
    .sort((a, b) => b.createdAt.toMillis() - a.createdAt.toMillis())
}

// ── Save user profile ─────────────────────────────────────────────────────
export async function saveUserProfile(uid: string, profile: UserProfile): Promise<void> {
  await setDoc(doc(db, "users", uid), profile, { merge: true })
}

// ── Fetch user profile ────────────────────────────────────────────────────
export async function fetchUserProfile(uid: string): Promise<Partial<UserProfile> | null> {
  const snap = await getDoc(doc(db, "users", uid))
  if (!snap.exists()) return null
  return snap.data() as Partial<UserProfile>
}

// ── Save water intake ─────────────────────────────────────────────────────
export async function saveWaterIntake(userId: string, ml: number): Promise<void> {
  const today = new Date().toLocaleDateString("en-CA")// "2026-07-02"
  await setDoc(doc(db, "water", `${userId}_${today}`), { ml, userId, date: today }, { merge: true })
}

// ── Fetch today's water intake ────────────────────────────────────────────
export async function fetchWaterIntake(userId: string): Promise<number> {
  const today = new Date().toLocaleDateString("en-CA")
  const snap  = await getDoc(doc(db, "water", `${userId}_${today}`))
  if (!snap.exists()) return 0
  return snap.data().ml ?? 0
}