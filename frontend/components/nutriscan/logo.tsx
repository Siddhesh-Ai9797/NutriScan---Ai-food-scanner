import { APP_NAME } from "@/lib/site"
import { cn } from "@/lib/utils"

export function Logo({ className }: { className?: string }) {
  return (
    <div className={cn("flex items-center gap-2.5", className)}>
      {/* A plate that winks. The same picture is in the app icon. */}
      <svg viewBox="0 0 40 40" className="size-10" aria-hidden="true">
        <circle cx="20" cy="20" r="19" fill="#fff6d6" stroke="#33260a" strokeWidth="2" />
        <circle cx="20" cy="20" r="13.5" fill="none" stroke="#33260a" strokeWidth="1.4" opacity=".35" />
        <circle cx="15" cy="18" r="2.3" fill="#33260a" />
        <path d="M22.500 18.500q2.500-2.600 5 0M13.500 23.500q6.500 6.500 13 0" fill="none" stroke="#33260a" strokeWidth="2.3" strokeLinecap="round" />
      </svg>
      <span className="font-display text-[1.75rem]">{APP_NAME}</span>
    </div>
  )
}
