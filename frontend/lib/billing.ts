import { apiFetch, throwIfFailed } from "./api"

export type PlanId = "month" | "year"
export type PlanOption = { id: PlanId; value: number; currency: string; label: string }

export type BillingStatus = {
  enabled: boolean
  plan: "free" | "pro"
  provider?: "stripe" | "google" | null
  renews?: boolean
  expires_at?: number | null
  scans_used?: number
  scans_limit?: number
  free_scans?: number
  pro_scans?: number
  web_prices?: Partial<Record<PlanId, { amount: number; currency: string }>>
  play_products?: Partial<Record<PlanId, string>>
  play_account?: string
}

const PLAY = "https://play.google.com/billing"

type DigitalGoodsService = {
  getDetails(ids: string[]): Promise<{ itemId: string; price: { currency: string; value: string } }[]>
  listPurchases(): Promise<{ itemId: string; purchaseToken: string }[]>
}

export async function fetchBilling(): Promise<BillingStatus> {
  const response = await apiFetch("/billing/status")
  await throwIfFailed(response)
  return response.json()
}

// The Android app opens the site with an android-app:// referrer. Google's rules
// do not allow a card checkout there, so the app must know where it is running.
export function rememberAndroidApp(): void {
  try {
    if (document.referrer.startsWith("android-app://")) sessionStorage.setItem("android-app", "1")
  } catch { /* storage blocked */ }
}

export function inAndroidApp(): boolean {
  if (typeof window === "undefined") return false
  try {
    return document.referrer.startsWith("android-app://") || sessionStorage.getItem("android-app") === "1"
  } catch {
    return false
  }
}

// The iPhone app adds this name to its browser details. See ios/Platewink/App.swift.
export function inIosApp(): boolean {
  return typeof navigator !== "undefined" && navigator.userAgent.includes("PlatewinkiOS")
}

async function playService(): Promise<DigitalGoodsService | null> {
  const getter = (window as unknown as { getDigitalGoodsService?: (m: string) => Promise<DigitalGoodsService> }).getDigitalGoodsService
  if (!getter) return null
  try {
    return await getter.call(window, PLAY)
  } catch {
    return null
  }
}

function formatPrice(value: number, currency: string): string {
  return new Intl.NumberFormat(undefined, { style: "currency", currency: currency.toUpperCase() }).format(value)
}

const PLAN_IDS: PlanId[] = ["year", "month"]

// Plans that can be bought here, with prices from Google Play or Stripe. Empty when buying is not possible.
export async function planOptions(status: BillingStatus): Promise<PlanOption[]> {
  const option = (id: PlanId, value: number, currency: string): PlanOption => (
    { id, value, currency, label: `${formatPrice(value, currency)} per ${id}` }
  )
  // Apple does not allow a card checkout inside an iPhone app, and Apple payments are not built yet.
  if (inIosApp()) return []
  if (inAndroidApp()) {
    const service = await playService()
    const products = status.play_products ?? {}
    const ids = PLAN_IDS.filter((id) => products[id])
    if (!service || !ids.length) return []
    const items = await service.getDetails(ids.map((id) => products[id]!))
    return ids.flatMap((id) => {
      const item = items.find((i) => i.itemId === products[id])
      return item ? [option(id, Number(item.price.value), item.price.currency)] : []
    })
  }
  return PLAN_IDS.flatMap((id) => {
    const p = status.web_prices?.[id]
    if (!p) return []
    const digits = new Intl.NumberFormat("en", { style: "currency", currency: p.currency.toUpperCase() }).resolvedOptions().maximumFractionDigits ?? 2
    return [option(id, p.amount / 10 ** digits, p.currency)]
  })
}

// How much cheaper the yearly plan is than 12 months, in whole percent.
export function yearlySaving(options: PlanOption[]): number {
  const month = options.find((o) => o.id === "month")
  const year = options.find((o) => o.id === "year")
  return month && year && month.currency === year.currency
    ? Math.max(Math.floor((1 - year.value / (month.value * 12)) * 100), 0)
    : 0
}

async function openStripe(path: "/billing/checkout" | "/billing/portal", body: object = {}): Promise<void> {
  const response = await apiFetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })
  await throwIfFailed(response)
  window.location.assign((await response.json()).url)
}

async function confirmPlayPurchase(purchaseToken: string): Promise<boolean> {
  const response = await apiFetch("/billing/google", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ purchase_token: purchaseToken }),
  })
  await throwIfFailed(response)
  return (await response.json()).active === true
}

// Returns true when the plan is active now. On the web it leaves for Stripe instead.
export async function buyPro(status: BillingStatus, plan: PlanId): Promise<boolean> {
  if (inIosApp()) throw new Error("Payments are not available in the iPhone app yet.")
  if (!inAndroidApp()) {
    await openStripe("/billing/checkout", { plan })
    return false
  }
  const sku = status.play_products?.[plan]
  if (!sku) throw new Error("Payments are not available yet.")
  const request = new PaymentRequest(
    [{ supportedMethods: PLAY, data: { sku, obfuscatedAccountId: status.play_account } }],
    { total: { label: "Total", amount: { currency: "USD", value: "0" } } },
  )
  let answer: PaymentResponse
  try {
    answer = await request.show()
  } catch (err) {
    if ((err as Error).name === "AbortError") return false   // user closed the Google Play window
    throw new Error("Google Play could not start the purchase. Please try again.")
  }
  try {
    const active = await confirmPlayPurchase((answer.details as { purchaseToken: string }).purchaseToken)
    await answer.complete(active ? "success" : "fail")
    return active
  } catch (err) {
    await answer.complete("fail")
    throw new Error(`${(err as Error).message} If you were charged, tap Restore purchase.`)
  }
}

export async function restorePurchase(): Promise<boolean> {
  const service = await playService()
  if (!service) throw new Error("Google Play is not available on this device.")
  let active = false
  for (const purchase of await service.listPurchases()) {
    active = (await confirmPlayPurchase(purchase.purchaseToken)) || active
  }
  return active
}

export async function managePlan(status: BillingStatus): Promise<void> {
  if (status.provider === "google") {
    window.open("https://play.google.com/store/account/subscriptions", "_blank", "noopener")
    return
  }
  await openStripe("/billing/portal")
}
