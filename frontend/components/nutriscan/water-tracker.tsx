"use client"

import { Undo2 } from "lucide-react"
import { useStore } from "@/lib/store"
import { Section } from "./section"

const QUICK_ADD = [150, 250, 350, 500]
const GLASSES = 8

const litres = (ml: number) => (ml >= 1000 ? `${+(ml / 1000).toFixed(2)} L` : `${ml} ml`)

export function WaterTracker({ uid }: { uid: string }) {
  const { waterMl, addWater, undoWater, lastWaterAdd, profile } = useStore()
  const goal = profile.waterGoal || 2500

  return (
    <Section title="Water" note={`${litres(waterMl)} of ${litres(goal)}`}>
      {/* Eight glasses make the day's goal. The last one fills part of the way. */}
      <div className="flex justify-between" role="img" aria-label={`${Math.round((waterMl / goal) * 100)} percent of your water goal`}>
        {Array.from({ length: GLASSES }, (_, i) => {
          const full = Math.min(Math.max((waterMl / goal) * GLASSES - i, 0), 1)
          return (
            <svg key={i} viewBox="0 0 30 40" className="w-[9.5%] text-water" aria-hidden="true">
              <clipPath id={`glass-${i}`}><path d="M3 2h24l-3.500 36h-17z" /></clipPath>
              <rect y={40 - full * 36} width="30" height="40" fill="currentColor" clipPath={`url(#glass-${i})`} className="transition-all duration-500" />
              <path d="M3 2h24l-3.500 36h-17z" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" />
            </svg>
          )
        })}
      </div>

      <div className="mt-4 grid grid-cols-4 gap-2">
        {QUICK_ADD.map((ml) => (
          <button
            key={ml}
            onClick={() => addWater(ml, uid)}
            className="h-11 rounded-full border border-foreground/40 text-sm font-medium tabular-nums hover:bg-accent"
          >
            +{ml} ml
          </button>
        ))}
      </div>

      {lastWaterAdd !== null && (
        <button
          onClick={() => undoWater(uid)}
          className="mt-2 flex h-11 w-full items-center justify-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"
        >
          <Undo2 className="size-4" aria-hidden="true" />
          Undo last {lastWaterAdd} ml
        </button>
      )}
    </Section>
  )
}
