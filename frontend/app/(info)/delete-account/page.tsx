import type { Metadata } from "next"
import { Contact } from "@/components/nutriscan/contact"
import { DeleteAccountForm } from "@/components/nutriscan/delete-account-form"
import { APP_NAME } from "@/lib/site"

export const metadata: Metadata = { title: `Delete your account | ${APP_NAME}` }

export default function DeleteAccountPage() {
  return (
    <>
      <h1>Delete your {APP_NAME} account</h1>
      <p>This cannot be undone. We delete:</p>
      <ul>
        <li>your sign in, name and email address</li>
        <li>your photos and the food names you confirmed or corrected</li>
        <li>your meals, water log and goals</li>
        <li>your plan record, after cancelling your subscription</li>
      </ul>
      <p>Stripe and Google Play keep payment records for as long as the law requires.</p>
      <DeleteAccountForm />
      <p className="text-muted-foreground">If you cannot sign in, ask for deletion through <Contact />.</p>
    </>
  )
}
