"use client"

import { useCallback, useEffect, useState } from "react"
import { Check, Loader2, Sparkles, X } from "lucide-react"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import {
  buyPro, fetchBilling, inAndroidApp, managePlan, planOptions, restorePurchase, yearlySaving,
  type BillingStatus, type PlanId, type PlanOption,
} from "@/lib/billing"
import { APP_NAME } from "@/lib/site"

export function usePlan() {
  const [status, setStatus] = useState<BillingStatus | null>(null)
  const reload = useCallback(async () => {
    try {
      const next = await fetchBilling()
      setStatus(next)
      return next
    } catch (err) {
      console.error("Failed to load plan:", err)
      return null
    }
  }, [])

  useEffect(() => {
    reload()
    if (!new URLSearchParams(window.location.search).has("upgraded")) return
    // Back from Stripe: its confirmation can take a few seconds to arrive.
    window.history.replaceState(null, "", "/")
    let tries = 0
    const timer = setInterval(async () => {
      const next = await reload()
      if (next?.plan === "pro" || ++tries >= 10) clearInterval(timer)
    }, 2000)
    return () => clearInterval(timer)
  }, [reload])

  return { status, reload }
}

export function PlanCard({ status, onUpgrade }: { status: BillingStatus | null; onUpgrade: () => void }) {
  const [error, setError] = useState<string | null>(null)
  if (!status?.enabled) return null
  const until = status.expires_at ? new Date(status.expires_at * 1000).toLocaleDateString() : null

  return (
    <div className="rounded-3xl border border-border bg-card p-5">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Your plan</h3>
      {status.plan === "pro" ? (
        <>
          <p className="mt-2 text-lg font-semibold text-foreground">{APP_NAME} Pro</p>
          <p className="text-sm text-muted-foreground">{status.scans_used} of {status.scans_limit} scans used today</p>
          {until && <p className="text-sm text-muted-foreground">{status.renews ? `Renews on ${until}` : `Ends on ${until}`}</p>}
          {status.provider === "stripe" && inAndroidApp() ? (
            <p className="mt-3 text-sm text-muted-foreground">You bought this plan on our website. Sign in there to change it.</p>
          ) : status.provider ? (
            <Button
              variant="outline"
              className="mt-3 h-10 w-full rounded-full text-sm font-semibold"
              onClick={() => managePlan(status).catch((e: Error) => setError(e.message))}
            >
              Manage or cancel
            </Button>
          ) : null}
        </>
      ) : (
        <>
          <p className="mt-2 text-lg font-semibold text-foreground">Free</p>
          <p className="text-sm text-muted-foreground">
            {status.scans_used} of {status.scans_limit} scans used today
          </p>
          <Button className="mt-3 h-10 w-full rounded-full text-sm font-semibold" onClick={onUpgrade}>
            <Sparkles className="size-4" /> See {APP_NAME} Pro
          </Button>
        </>
      )}
      {error && <p className="mt-2 text-xs text-destructive">{error}</p>}
    </div>
  )
}

export function UpgradeSheet({
  status, onClose, onUpgraded,
}: { status: BillingStatus; onClose: () => void; onUpgraded: () => void }) {
  const [options, setOptions] = useState<PlanOption[] | null>(null)
  const [plan, setPlan] = useState<PlanId>("year")
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const android = inAndroidApp()

  useEffect(() => {
    planOptions(status).then(setOptions).catch(() => setOptions([]))
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose() }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [status, onClose])

  const chosen = options?.find((o) => o.id === plan) ?? options?.[0]
  const saving = yearlySaving(options ?? [])
  const features = [`${status.pro_scans} photo scans a day`, "NutriCoach answers about your meals", "Restaurant menu scanner"]

  async function run(action: () => Promise<boolean>, emptyMessage: string | null) {
    setBusy(true)
    setMessage(null)
    try {
      if (await action()) onUpgraded()
      else setMessage(emptyMessage)
    } catch (err) {
      setMessage((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="pro-title"
        className="max-h-dvh w-full max-w-md overflow-y-auto rounded-t-3xl bg-card p-6 sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between">
          <h2 id="pro-title" className="text-xl font-bold text-foreground">{APP_NAME} Pro</h2>
          <button onClick={onClose} aria-label="Close" autoFocus className="p-1 text-muted-foreground">
            <X className="size-5" />
          </button>
        </div>
        <p className="mt-1 text-sm text-muted-foreground">
          The free plan has {status.free_scans} photo scans a day.
        </p>
        <ul className="mt-4 flex flex-col gap-2">
          {features.map((f) => (
            <li key={f} className="flex items-center gap-2 text-sm text-foreground">
              <Check className="size-4 text-primary" aria-hidden="true" /> {f}
            </li>
          ))}
        </ul>

        {options === null ? (
          <Loader2 className="mx-auto mt-6 size-5 animate-spin text-primary" />
        ) : !chosen ? (
          <p className="mt-6 text-sm text-muted-foreground">
            You can&apos;t buy Pro here right now. Please try again later.
          </p>
        ) : (
          <>
            <div role="radiogroup" aria-label="Plan" className="mt-5 flex flex-col gap-2">
              {options.map((o) => (
                <button
                  key={o.id}
                  role="radio"
                  aria-checked={o.id === chosen.id}
                  onClick={() => setPlan(o.id)}
                  className={`flex items-center justify-between rounded-2xl border px-4 py-3 text-left text-sm ${
                    o.id === chosen.id ? "border-primary bg-accent" : "border-border"
                  }`}
                >
                  <span className="font-semibold text-foreground">{o.label}</span>
                  {o.id === "year" && saving > 0 && <span className="text-xs font-semibold text-primary">Save {saving}%</span>}
                </button>
              ))}
            </div>
            <Button
              disabled={busy}
              className="mt-4 h-11 w-full rounded-full text-sm font-semibold"
              onClick={() => run(() => buyPro(status, chosen.id), null)}
            >
              {busy ? <Loader2 className="size-4 animate-spin" /> : `Subscribe for ${chosen.label}`}
            </Button>
            <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
              You pay {chosen.label}, and it renews automatically until you cancel. Cancel any time from your profile and
              keep Pro until the end of the time you paid for. By subscribing you agree to
              our <Link href="/terms" className="underline">terms</Link>.
            </p>
          </>
        )}
        {android && (
          <button
            disabled={busy}
            className="mt-3 w-full text-center text-sm font-semibold text-primary"
            onClick={() => run(restorePurchase, "We found no active purchase on this Google account.")}
          >
            Restore purchase
          </button>
        )}
        {message && <p role="alert" className="mt-3 text-sm text-destructive">{message}</p>}
      </div>
    </div>
  )
}
