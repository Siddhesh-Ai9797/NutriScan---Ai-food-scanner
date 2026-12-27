"use client"

import { useEffect } from "react"
import { rememberAndroidApp } from "@/lib/billing"

export function AppStartup() {
  useEffect(() => {
    rememberAndroidApp()
    const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN
    if (!dsn) return
    // Loaded only when crash alerts are set up. No user details or typed text are sent.
    import("@sentry/browser").then((Sentry) => Sentry.init({
      dsn,
      defaultIntegrations: false,
      integrations: [Sentry.globalHandlersIntegration(), Sentry.dedupeIntegration(), Sentry.linkedErrorsIntegration()],
    }))
  }, [])
  return null
}

export function reportCrash(error: Error) {
  console.error(error)
  if (process.env.NEXT_PUBLIC_SENTRY_DSN) import("@sentry/browser").then((Sentry) => Sentry.captureException(error))
}
