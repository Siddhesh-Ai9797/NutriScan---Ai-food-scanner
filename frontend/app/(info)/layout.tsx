import Link from "next/link"
import type { ReactNode } from "react"
import { Logo } from "@/components/nutriscan/logo"
import { APP_NAME } from "@/lib/site"

export default function InfoLayout({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto min-h-dvh max-w-2xl px-5 py-6">
      <Link href="/" aria-label={`${APP_NAME} home`}><Logo /></Link>
      <main className="mt-8 flex flex-col gap-4 text-sm leading-relaxed text-foreground [&_a]:font-semibold [&_a]:text-primary [&_h1]:text-2xl [&_h1]:font-bold [&_h2]:mt-4 [&_h2]:text-base [&_h2]:font-semibold [&_li]:ml-5 [&_li]:list-disc [&_ul]:flex [&_ul]:flex-col [&_ul]:gap-1.5">
        {children}
      </main>
      <footer className="mt-12 flex flex-wrap gap-x-5 gap-y-2 border-t border-border py-5 text-xs text-muted-foreground">
        <Link href="/privacy">Privacy</Link>
        <Link href="/terms">Terms</Link>
        <Link href="/support">Support</Link>
        <Link href="/delete-account">Delete account</Link>
      </footer>
    </div>
  )
}
