import { ScanLine } from "lucide-react"
import { APP_NAME } from "@/lib/site"
import { cn } from "@/lib/utils"

export function Logo({ className }: { className?: string }) {
  // The second half is coloured: Plate + wink. Any other name stays in one colour.
  const [, first, second] = APP_NAME.match(/^(Plate)(wink)$/) ?? [null, APP_NAME, ""]
  return (
    <div className={cn("flex items-center gap-2", className)}>
      <span className="flex size-9 items-center justify-center rounded-xl bg-primary text-primary-foreground">
        <ScanLine className="size-5" aria-hidden="true" />
      </span>
      <span className="text-xl font-semibold tracking-tight text-foreground">
        {first}<span className="text-primary">{second}</span>
      </span>
    </div>
  )
}
