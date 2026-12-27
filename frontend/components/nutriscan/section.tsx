import type { ReactNode } from "react"
import { cn } from "@/lib/utils"

/** One part of a screen: a line above it, a heading, and an optional note on the right. */
export function Section({
  title, note, className, children,
}: { title: string; note?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <section className={cn("border-t border-foreground/25 pt-5", className)}>
      <div className="mb-4 flex items-baseline justify-between gap-3">
        <h2 className="font-display text-[1.75rem]">{title}</h2>
        {note && <span className="text-sm text-muted-foreground">{note}</span>}
      </div>
      {children}
    </section>
  )
}
