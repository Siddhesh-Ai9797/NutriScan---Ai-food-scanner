import Link from "next/link"
import { APP_NAME } from "@/lib/site"

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-3 px-5 text-center">
      <h1 className="text-xl font-bold text-foreground">This page does not exist</h1>
      <Link href="/" className="font-semibold text-primary">Go to {APP_NAME}</Link>
    </main>
  )
}
