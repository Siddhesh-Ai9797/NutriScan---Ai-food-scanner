import { MACRO_CALORIES, type Macros } from "@/lib/nutriscan-data"

const PARTS = [
  { key: "protein", label: "Protein", colour: "bg-protein" },
  { key: "carbs", label: "Carbs", colour: "bg-carbs" },
  { key: "fat", label: "Fat", colour: "bg-fat" },
] as const

/** Grams of each macro, and a bar that shows its share of the calories. */
export function MacroSplit({ macros }: { macros: Macros }) {
  const calories = PARTS.map((p) => macros[p.key] * MACRO_CALORIES[p.key])
  const total = calories.reduce((sum, c) => sum + c, 0) || 1
  return (
    <div>
      <div className="flex h-3 gap-1" aria-hidden="true">
        {PARTS.map((p, i) => calories[i] > 0 && (
          <div key={p.key} className={`rounded-full ${p.colour}`} style={{ width: `${(calories[i] / total) * 100}%` }} />
        ))}
      </div>
      <dl className="mt-3 grid grid-cols-3 gap-3">
        {PARTS.map((p, i) => (
          <div key={p.key}>
            <dt className="flex items-center gap-1.5 text-sm">
              <span className={`size-2.5 rounded-full ${p.colour}`} aria-hidden="true" />{p.label}
            </dt>
            <dd className="text-xl font-medium tabular-nums">
              {macros[p.key]} g <span className="text-sm font-normal text-muted-foreground">{Math.round((calories[i] / total) * 100)}%</span>
            </dd>
          </div>
        ))}
      </dl>
    </div>
  )
}
