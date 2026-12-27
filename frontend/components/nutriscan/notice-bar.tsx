"use client"

import { X } from "lucide-react"
import { useStore } from "@/lib/store"

export function NoticeBar() {
  const { notice, setNotice } = useStore()
  if (!notice) return null
  return (
    <div role="alert" className="flex items-start gap-2 rounded-2xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
      <p className="flex-1">{notice}</p>
      <button onClick={() => setNotice(null)} aria-label="Close message">
        <X className="size-4" />
      </button>
    </div>
  )
}
