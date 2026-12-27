"use client"

import { useStore } from "@/lib/store"
import { useDayPart } from "@/lib/use-day-part"
import { FoodScene, Glow } from "./food-scene"

const link = "h-11 px-1 text-base font-medium underline-offset-4 hover:underline"

function headline(part: ReturnType<typeof useDayPart>, name: string, hour: number) {
  if (part === "morning") return `Good morning, ${name}`
  if (part === "afternoon") return "What are you eating?"
  return hour >= 22 || hour < 5 ? "A late bite?" : "What\u2019s for dinner?"
}

export function ScanHero({
  name, onCamera, onGallery, onMenu, onType, onDropFile,
}: {
  name: string
  onCamera: () => void
  onGallery: () => void
  onMenu: () => void
  onType: () => void
  onDropFile: (file: File) => void
}) {
  const part = useDayPart()
  const { totalCalories, totalProtein, profile, streak } = useStore()
  const left = profile.dailyGoal - totalCalories
  const protein = Math.max(Math.round(profile.proteinGoal - totalProtein), 0)
  const facts = [
    { value: Math.abs(Math.round(left)).toLocaleString(), label: left < 0 ? "calories over" : "calories left" },
    { value: `${protein} g`, label: "protein to go" },
    ...(streak > 0 ? [{ value: streak, label: streak === 1 ? "day in a row" : "days in a row" }] : []),
  ]

  return (
    <section
      className="relative -mx-6 flex flex-1 flex-col sm:mx-0"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault()
        const file = e.dataTransfer.files[0]
        if (file) onDropFile(file)
      }}
    >
      <Glow />
      <FoodScene className="relative min-h-52 flex-1 sm:mt-6" />
      <div className="relative -mt-6 px-6 pb-2 sm:px-0">
        <h1 className="font-display text-[clamp(2.5rem,13.5vw,3.5rem)] text-balance break-words sm:text-[3.5rem]">
          {headline(part, name, new Date().getHours())}
        </h1>
        <dl className="mt-5 flex justify-between gap-3">
          {facts.map((fact) => (
            <div key={fact.label} className="flex flex-col-reverse">
              <dt className="text-sm">{fact.label}</dt>
              <dd className="text-2xl font-medium tabular-nums">{fact.value}</dd>
            </div>
          ))}
        </dl>
        <button
          onClick={onCamera}
          className="mt-6 flex h-16 w-full items-center justify-center gap-3 rounded-full bg-primary text-lg font-semibold text-primary-foreground transition active:scale-[.98]"
        >
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" aria-hidden="true">
            <path d="M3 8.5h4L8.500 6h7L17 8.500h4V19H3z" />
            <circle cx="12" cy="13.2" r="3.4" />
          </svg>
          Take a photo
        </button>
        <div className="mt-1 flex justify-around">
          <button className={link} onClick={onGallery}>Gallery</button>
          <button className={link} onClick={onMenu}>Read a menu</button>
          <button className={link} onClick={onType}>Type it</button>
        </div>
      </div>
    </section>
  )
}
