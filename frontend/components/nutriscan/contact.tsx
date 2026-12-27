import { SUPPORT_EMAIL, SUPPORT_URL } from "@/lib/site"

export function Contact() {
  return SUPPORT_EMAIL
    ? <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>
    : <a href={SUPPORT_URL}>our support page on GitHub</a>
}
