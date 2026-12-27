"use client"

import { useState, useEffect } from "react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import { Loader2 } from "lucide-react"
import { useAuth } from "@/lib/auth"
import { Button } from "@/components/ui/button"
import { Logo } from "@/components/nutriscan/logo"
import { APP_NAME } from "@/lib/site"

type Mode = "login" | "signup" | "reset"

export default function AuthPage() {
  const router = useRouter()
  const { user, login, signup, resetPassword } = useAuth()
  const [mode, setMode]       = useState<Mode>("login")
  const [name, setName]       = useState("")
  const [email, setEmail]     = useState("")
  const [password, setPass]   = useState("")
  const [error, setError]     = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [agreed, setAgreed]   = useState(false)
  const [sent, setSent]       = useState(false)

  function switchTo(next: Mode) {
    setMode(next)
    setError(null)
    setSent(false)
  }

  useEffect(() => {
    if (!user) return
    const next = new URLSearchParams(window.location.search).get("next")
    router.push(next === "/delete-account" ? next : "/")
  }, [user, router])

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setLoading(true)

    try {
      if (mode === "reset") {
        await resetPassword(email)
        setSent(true)
      } else if (mode === "signup") {
        if (!name.trim()) throw new Error("Please enter your name.")
        await signup(name.trim(), email, password)
      } else {
        await login(email, password)
      }
    } catch (err: unknown) {
      console.error("Auth error:", err)
      const msg = err instanceof Error ? err.message : "Something went wrong."
      // Clean up Firebase error messages
      setError(
        msg.includes("email-already-in-use")
          ? "An account with this email already exists."
          : msg.includes("wrong-password") || msg.includes("invalid-credential")
          ? "Incorrect email or password."
          : msg.includes("weak-password")
          ? "Password must be at least 6 characters."
          : msg.includes("invalid-email")
          ? "Please enter a valid email address."
          : msg.includes("too-many-requests")
          ? "Too many tries. Please wait a few minutes."
          : msg.includes("network-request-failed")
          ? "We couldn't connect. Check your internet connection."
          : msg.includes("auth/")
          ? "Something went wrong. Please try again."
          : msg
      )
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center px-5">
      <div className="mb-8 flex flex-col items-center gap-2">
        <Logo />
        <p className="text-sm text-muted-foreground">
          {mode === "login" ? "Welcome back" : mode === "signup" ? "Create your account" : "Reset your password"}
        </p>
      </div>

      <div className="w-full rounded-3xl border border-border bg-card p-6">
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">

          {mode === "signup" && (
            <div className="flex flex-col gap-1.5">
              <label htmlFor="name" className="text-sm font-medium text-foreground">Name</label>
              <input
                id="name"
                autoComplete="name"
                type="text"
                placeholder="Your name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                className="h-11 w-full rounded-xl border border-border bg-background px-4 text-sm outline-none focus:border-primary"
              />
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            <label htmlFor="email" className="text-sm font-medium text-foreground">Email</label>
            <input
              id="email"
              autoComplete="email"
              type="email"
              placeholder="you@email.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              className="h-11 w-full rounded-xl border border-border bg-background px-4 text-sm outline-none focus:border-primary"
            />
          </div>

          {mode !== "reset" && <div className="flex flex-col gap-1.5">
            <div className="flex justify-between">
              <label htmlFor="password" className="text-sm font-medium text-foreground">Password</label>
              {mode === "login" && (
                <button type="button" onClick={() => switchTo("reset")} className="text-sm font-semibold text-primary">
                  Forgot password?
                </button>
              )}
            </div>
            <input
              id="password"
              autoComplete={mode === "login" ? "current-password" : "new-password"}
              type="password"
              placeholder="Min. 6 characters"
              value={password}
              onChange={(e) => setPass(e.target.value)}
              required
              minLength={6}
              className="h-11 w-full rounded-xl border border-border bg-background px-4 text-sm outline-none focus:border-primary"
            />
          </div>}

          {mode === "signup" && (
            <label className="flex items-start gap-2 text-xs leading-relaxed text-muted-foreground">
              <input type="checkbox" required checked={agreed} onChange={(e) => setAgreed(e.target.checked)} className="mt-0.5 size-4" />
              <span>
                I am 13 or older and agree to the <Link href="/terms" className="font-semibold text-primary">terms</Link> and
                the <Link href="/privacy" className="font-semibold text-primary">privacy policy</Link>. My food photos are
                sent to OpenAI for analysis and may help train {APP_NAME}.
              </span>
            </label>
          )}

          {sent && (
            <p role="status" className="rounded-xl bg-accent px-4 py-3 text-sm text-foreground">
              If {email} has an account, a reset link is on its way. Check your spam folder too.
            </p>
          )}

          {error && (
            <p className="rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive">
              {error}
            </p>
          )}

          <Button
            type="submit"
            disabled={loading}
            className="h-11 w-full rounded-full text-sm font-semibold"
          >
            {loading
              ? <Loader2 className="size-4 animate-spin" />
              : mode === "login" ? "Sign in" : mode === "signup" ? "Create account" : "Email me a reset link"
            }
          </Button>
        </form>

        <p className="mt-4 text-center text-sm text-muted-foreground">
          {mode === "login" ? "Don't have an account? " : mode === "signup" ? "Already have an account? " : "Remembered it? "}
          <button
            type="button"
            onClick={() => switchTo(mode === "login" ? "signup" : "login")}
            className="font-semibold text-primary hover:underline"
          >
            {mode === "login" ? "Sign up" : "Sign in"}
          </button>
        </p>
      </div>

      <nav className="mt-6 flex gap-5 text-xs text-muted-foreground">
        <Link href="/privacy">Privacy</Link>
        <Link href="/terms">Terms</Link>
        <Link href="/support">Support</Link>
      </nav>
    </div>
  )
}
