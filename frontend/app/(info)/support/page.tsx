import type { Metadata } from "next"
import Link from "next/link"
import { Contact } from "@/components/nutriscan/contact"
import { APP_NAME, SUPPORT_EMAIL } from "@/lib/site"

export const metadata: Metadata = { title: `Support | ${APP_NAME}` }

export default function SupportPage() {
  return (
    <>
      <h1>Support</h1>
      <p>For help, contact <Contact />.</p>
      {!SUPPORT_EMAIL && <p>Messages there are public, so please leave out personal details.</p>}

      <h2>A scan is wrong</h2>
      <p>Tap No, fix it on the result and type the correct food. The calories update from your photo.</p>
      <h2>I forgot my password</h2>
      <p>Tap Forgot password on the <Link href="/auth">sign in page</Link>. Check your spam folder if the email does not arrive.</p>
      <h2>I want to cancel my plan</h2>
      <p>Open the You tab and tap Manage or cancel. If you bought it in the Android app, you can also cancel it in Google Play.</p>
      <h2>I want to delete my account</h2>
      <p>Use the <Link href="/delete-account">delete account page</Link>.</p>
    </>
  )
}
