"use client"

import type { CSSProperties } from "react"
import { cn } from "@/lib/utils"
import type { DayPart } from "@/lib/day-part"
import { useDayPart } from "@/lib/use-day-part"

// The food changes every day, so the screen is not the same two days in a row.
const BREAKFAST = ["eggs", "roll", "tea"]
const LUNCH = ["pastry", "lasagna", "ragu"]
const DINNER = [["dessert", "greens"], ["shakshuka", "grains"], ["bake", "greens"], ["dessert", "paella"]]

function Plate({ name, style }: { name: string; style: CSSProperties }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={`/food/${name}.webp`} alt="" className="plate" style={style} />
}

function Beam(style: CSSProperties) {
  return <div className="light-beam" style={style} />
}

function Plates({ part, day }: { part: DayPart; day: number }) {
  if (part === "morning") {
    const [big, top, low] = [0, 1, 2].map((i) => BREAKFAST[(day + i) % BREAKFAST.length])
    const shadow = "18px 26px 44px rgba(130,90,0,.36), 4px 6px 10px rgba(130,90,0,.2)"
    return (
      <>
        {[20, 48, 76].map((left) => (
          <Beam key={left} left={`${left}%`} top="-30%" width="17%" height="170%" rotate="28deg" opacity={0.6} />
        ))}
        <Plate name={top} style={{ left: "-11%", top: "-7%", width: "55%", boxShadow: shadow }} />
        <Plate name={big} style={{ left: "38%", top: "20%", width: "73%", boxShadow: shadow, animationDelay: ".08s" }} />
        <Plate name={low} style={{ left: "-7%", top: "54%", width: "48%", boxShadow: shadow, animationDelay: ".16s" }} />
      </>
    )
  }
  const [big, small] = DINNER[day % DINNER.length]
  return (
    <>
      <Plate name={big} style={{ left: "13%", top: "-15%", width: "118%", boxShadow: "0 40px 70px rgba(20,0,6,.65)" }} />
      <Plate name={small} style={{ left: "-16%", top: "58%", width: "48%", boxShadow: "0 24px 44px rgba(20,0,6,.7)", animationDelay: ".12s" }} />
    </>
  )
}

/** Light behind the words: sun stripes after lunch, a warm glow at dinner. */
export function Glow() {
  const part = useDayPart()
  if (part === "morning") return null
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden" style={{ maskImage: "linear-gradient(#000 84%, transparent)" }}>
      {part === "afternoon"
        ? [64, 77, 91].map((top) => <Beam key={top} left="-25%" top={`${top}%`} width="150%" height="30px" rotate="-24deg" opacity={0.6} />)
        : <div className="absolute inset-0" style={{ background: "radial-gradient(75% 48% at 60% 26%, var(--glow), transparent)" }} />}
    </div>
  )
}

/** The food behind the home and sign in screens. It fills its parent. */
export function FoodScene({ className }: { className?: string }) {
  const part = useDayPart()
  const now = new Date()
  const day = Math.floor((now.getTime() - now.getTimezoneOffset() * 60_000) / 86_400_000)
  return (
    <div
      aria-hidden="true"
      suppressHydrationWarning
      className={cn("overflow-hidden sm:rounded-t-[2.5rem]", className)}
      style={{ maskImage: `linear-gradient(#000 ${part === "afternoon" ? 58 : 84}%, transparent 98%)` }}
    >
      {part === "afternoon" ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={`/food/${LUNCH[day % LUNCH.length]}.webp`} alt="" className="absolute inset-0 size-full object-cover" />
      ) : (
        <div className="absolute inset-x-0 top-0 aspect-[390/450]"><Plates part={part} day={day} /></div>
      )}
    </div>
  )
}
