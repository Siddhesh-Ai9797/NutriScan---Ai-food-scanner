import { apiFetch, throwIfFailed } from "./api"

export type BillingStatus = {
  enabled: boolean
  plan: "free" | "pro"
  provider?: "stripe" | "google" | null
  renews?: boolean
  expires_at?: number | null
  scans_used?: number
  scans_limit?: number | null
  web_price?: { amount: number; currency: string; interval: string } | null
  play_product?: string | null
  play_account?: string
}

const PLAY = "https://play.google.com/billing"

type DigitalGoodsService = {
  getDetails(ids: string[]): Promise<{ itemId: string; price: { currency: string; value: string }; subscriptionPeriod?: string }[]>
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

const PERIODS: Record<string, string> = { P1W: "week", P1M: "month", P3M: "3 months", P6M: "6 months", P1Y: "year" }

// Text such as "$4.99 per month", read from Google Play or Stripe. Null when buying is not possible here.
export async function priceLabel(status: BillingStatus): Promise<string | null> {
  if (inAndroidApp()) {
    const service = await playService()
    if (!service || !status.play_product) return null
    const [item] = await service.getDetails([status.play_product])
    if (!item) return null
    return `${formatPrice(Number(item.price.value), item.price.currency)} per ${PERIODS[item.subscriptionPeriod ?? "P1M"] ?? "period"}`
  }
  const p = status.web_price
  if (!p) return null
  const digits = new Intl.NumberFormat("en", { style: "currency", currency: p.currency.toUpperCase() }).resolvedOptions().maximumFractionDigits ?? 2
  return `${formatPrice(p.amount / 10 ** digits, p.currency)} per ${p.interval}`
}

async function openStripe(path: "/billing/checkout" | "/billing/portal"): Promise<void> {
  const response = await apiFetch(path, { method: "POST" })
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
export async function buyPro(status: BillingStatus): Promise<boolean> {
  if (!inAndroidApp()) {
    await openStripe("/billing/checkout")
    return false
  }
  if (!status.play_product) throw new Error("Payments are not available yet.")
  const request = new PaymentRequest(
    [{ supportedMethods: PLAY, data: { sku: status.play_product, obfuscatedAccountId: status.play_account } }],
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
