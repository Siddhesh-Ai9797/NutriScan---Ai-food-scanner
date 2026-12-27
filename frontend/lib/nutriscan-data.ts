export type Macros = {
  protein: number // grams
  carbs: number // grams
  fat: number // grams
}

export type Prediction = {
  name: string
  confidence: number // 0-100
}

export type ScanResult = {
  name: string
  confidence: number
  calories: number
  macros: Macros
  image: string
  predictions: Prediction[]
  weightGrams?: number
  serving?: string
  source?: string
  isOod?: boolean
  message?: string
  imageUrl?: string | null
  items?: FoodItem[]
}

// One food on a plate with several foods
export type FoodItem = {
  name: string
  calories: number
  protein: number
  carbs: number
  fat: number
  weightGrams: number | null
}

export type MealCategory = "breakfast" | "lunch" | "dinner" | "snacks"

// Grams of macro -> calories (4 / 4 / 9)
export const MACRO_CALORIES = { protein: 4, carbs: 4, fat: 9 } as const

export const MACRO_META = {
  protein: { label: "Protein", token: "protein", unit: "g" },
  carbs: { label: "Carbs", token: "carbs", unit: "g" },
  fat: { label: "Fat", token: "fat", unit: "g" },
} as const

export function totalMacroGrams(macros: Macros) {
  return macros.protein + macros.carbs + macros.fat
}
