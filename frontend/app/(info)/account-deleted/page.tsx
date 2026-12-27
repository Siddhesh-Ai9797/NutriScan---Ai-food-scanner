import type { Metadata } from "next"
import { APP_NAME } from "@/lib/site"

export const metadata: Metadata = { title: `Account deleted | ${APP_NAME}` }

export default function AccountDeletedPage() {
  return (
    <>
      <h1>Your account and data are deleted</h1>
      <p>Thank you for trying {APP_NAME}. You can make a new account at any time.</p>
    </>
  )
}
