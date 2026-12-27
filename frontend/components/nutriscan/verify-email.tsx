"use client"

import { useState } from "react"
import { MailCheck } from "lucide-react"
import { useAuth } from "@/lib/auth"

export function VerifyEmail() {
  const { user, resendVerification, refreshUser } = useAuth()
  const [message, setMessage] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  if (!user || user.emailVerified) return null

  async function run(action: () => Promise<string | null>) {
    setBusy(true)
    try {
      setMessage(await action())
    } catch (err) {
      setMessage((err as { code?: string }).code === "auth/too-many-requests"
        ? "Please wait a few minutes before asking for another email."
        : "That didn't work. Please try again.")
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="rounded-2xl border border-border bg-accent px-4 py-3 text-sm">
      <p className="flex items-start gap-2 text-foreground">
        <MailCheck className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
        <span>Please confirm your email. Open the link we sent to {user.email}.</span>
      </p>
      {message && <p className="mt-1 text-xs text-muted-foreground">{message}</p>}
      <div className="mt-2 flex gap-4 font-semibold text-primary">
        <button disabled={busy} onClick={() => run(async () => (await refreshUser()) ? null : "Your email is not confirmed yet.")}>
          I confirmed it
        </button>
        <button disabled={busy} onClick={() => run(async () => { await resendVerification(); return "We sent a new email. Check your spam folder too." })}>
          Send again
        </button>
      </div>
    </div>
  )
}
