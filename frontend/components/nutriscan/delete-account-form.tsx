"use client"

import { useState } from "react"
import Link from "next/link"
import { Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useAuth } from "@/lib/auth"

export function DeleteAccountForm() {
  const { user, loading, deleteAccount } = useAuth()
  const [password, setPassword] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (loading) return <Loader2 className="size-5 animate-spin text-primary" />
  if (!user) return (
    <p><Link href="/auth?next=/delete-account">Sign in</Link> first, so we know the account is yours.</p>
  )

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await deleteAccount(password)
      // A full page load also clears everything the app still holds in memory.
      window.location.replace("/account-deleted")
    } catch (err) {
      const code = (err as { code?: string }).code ?? ""
      setError(
        code === "auth/wrong-password" || code === "auth/invalid-credential" ? "That password is not correct."
        : code === "auth/too-many-requests" ? "Too many tries. Please wait a few minutes."
        : code || !(err instanceof Error) ? "We couldn't delete your account. Please try again."
        : err.message,
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3 rounded-2xl border border-destructive/30 p-4">
      <p>You are signed in as <strong>{user.email}</strong>.</p>
      <label htmlFor="delete-password" className="font-medium">Enter your password to confirm</label>
      <input
        id="delete-password"
        type="password"
        autoComplete="current-password"
        required
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        className="h-11 rounded-xl border border-border bg-background px-4 outline-none focus:border-primary"
      />
      {error && <p role="alert" className="text-destructive">{error}</p>}
      <Button type="submit" variant="outline" disabled={busy || !password} className="h-11 rounded-full border-destructive/30 font-semibold text-destructive">
        {busy ? <Loader2 className="size-4 animate-spin" /> : "Delete my account forever"}
      </Button>
    </form>
  )
}
