"use client"

import { cn } from "@/lib/utils"

export type Tab = "today" | "week" | "coach" | "you"

const TABS: { id: Tab; label: string }[] = [
  { id: "today", label: "Today" },
  { id: "week", label: "Week" },
  { id: "coach", label: "Coach" },
  { id: "you", label: "You" },
]

export function BottomNav({ active, onChange }: { active: Tab; onChange: (tab: Tab) => void }) {
  return (
    <nav aria-label="Primary" className="fixed inset-x-0 bottom-0 z-20 bg-background">
      <ul className="mx-auto grid max-w-md grid-cols-4 px-3 pb-[env(safe-area-inset-bottom)]">
        {TABS.map((tab) => (
          <li key={tab.id}>
            <button
              type="button"
              onClick={() => onChange(tab.id)}
              aria-current={tab.id === active ? "page" : undefined}
              className={cn("h-16 w-full text-base font-medium", tab.id !== active && "text-muted-foreground")}
            >
              <span className={cn("border-b-2 pb-1", tab.id === active ? "border-foreground" : "border-transparent")}>
                {tab.label}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </nav>
  )
}
