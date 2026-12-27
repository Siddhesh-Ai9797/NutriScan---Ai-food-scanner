import type { Metadata } from "next"

export const metadata: Metadata = { title: "Account deleted | NutriScan" }

export default function AccountDeletedPage() {
  return (
    <>
      <h1>Your account and data are deleted</h1>
      <p>Thank you for trying NutriScan. You can make a new account at any time.</p>
    </>
  )
}
