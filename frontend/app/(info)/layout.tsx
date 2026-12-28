import Link from "next/link"
import { ChevronLeft } from "lucide-react"
import type { ReactNode } from "react"
import { Logo } from "@/components/nutriscan/logo"
import { APP_NAME } from "@/lib/site"

export default function InfoLayout({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto min-h-dvh max-w-2xl px-5 pb-6">
      {/* Stays at the top while scrolling. The phone apps have no back button of their own. */}
      <header className="sticky top-0 z-10 -mx-5 flex items-center justify-between bg-background px-5 py-3">
        <Link href="/" className="flex h-11 items-center gap-1.5 rounded-full bg-primary pl-3 pr-5 font-semibold text-primary-foreground">
          <ChevronLeft className="size-5" aria-hidden="true" />
          Back
        </Link>
        <Link href="/" aria-label={`${APP_NAME} home`}><Logo /></Link>
      </header>
      <main className="mt-5 flex flex-col gap-4 leading-relaxed [&_a]:font-semibold [&_a]:underline [&_h1]:font-display [&_h1]:text-[2.75rem] [&_h2]:mt-4 [&_h2]:text-lg [&_h2]:font-semibold [&_li]:ml-5 [&_li]:list-disc [&_ul]:flex [&_ul]:flex-col [&_ul]:gap-1.5">
        {children}
      </main>
      <footer className="mt-12 flex flex-wrap gap-x-5 border-t border-border py-3 text-sm text-muted-foreground [&_a]:py-2.5">
        <Link href="/privacy">Privacy</Link>
        <Link href="/terms">Terms</Link>
        <Link href="/support">Support</Link>
        <Link href="/delete-account">Delete account</Link>
      </footer>
    </div>
  )
}
