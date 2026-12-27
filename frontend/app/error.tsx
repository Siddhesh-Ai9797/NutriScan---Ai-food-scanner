"use client"

import { useEffect } from "react"
import { Button } from "@/components/ui/button"
import { reportCrash } from "@/components/nutriscan/app-startup"

export default function ErrorPage({ error, reset }: { error: Error; reset: () => void }) {
  useEffect(() => reportCrash(error), [error])
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-4 px-5 text-center">
      <h1 className="text-xl font-bold text-foreground">Something went wrong</h1>
      <p className="text-sm text-muted-foreground">Your saved meals are safe. Please try again.</p>
      <Button onClick={reset} className="h-11 rounded-full px-6">Try again</Button>
    </main>
  )
}
