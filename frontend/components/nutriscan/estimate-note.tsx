import { cn } from "@/lib/utils"

export function EstimateNote({ className }: { className?: string }) {
  return (
    <p className={cn("text-xs leading-relaxed text-muted-foreground", className)}>
      These numbers are AI estimates and can be wrong. Do not use them to check for allergens or to make
      medical decisions.
    </p>
  )
}
