import type { Metadata } from "next"
import { Contact } from "@/components/nutriscan/contact"
import { APP_NAME, LEGAL_UPDATED } from "@/lib/site"

export const metadata: Metadata = { title: `Terms of use | ${APP_NAME}` }

export default function TermsPage() {
  return (
    <>
      <h1>Terms of use</h1>
      <p>Last updated {LEGAL_UPDATED}. By using {APP_NAME} you agree to these terms with Siddhesh Patil, who runs it.</p>

      <h2>{APP_NAME} is not medical advice</h2>
      <p>
        Calories, macros, goals and coach answers are AI estimates and can be wrong. {APP_NAME} cannot tell you
        whether food is safe for an allergy. Talk to a doctor or dietitian before changing your diet if you are
        pregnant, are under 18, have a medical condition, or have or had an eating disorder. In an emergency, call
        your local emergency number.
      </p>

      <h2>Your account</h2>
      <p>You must be at least 13. If you are under 18, a parent or guardian must agree to these terms. Keep your password private and use your own details.</p>

      <h2>Your photos</h2>
      <p>
        Your photos stay yours. You let us store and analyse them to run {APP_NAME}, and to train our food
        recognition as the privacy policy describes. Upload only photos you have the right to use.
      </p>

      <h2>Fair use</h2>
      <p>Do not break the law with {APP_NAME}, attack it, copy it in bulk, or use it to resell our AI access. We may limit or close accounts that do. Each plan has daily limits on scans, coach questions and menu scans.</p>

      <h2>Paid plans</h2>
      <p>
        The price is shown before you pay. A subscription renews automatically until you cancel it. You can cancel
        from your profile, or in Google Play if you bought it there, and you keep access until the end of the time
        you paid for. Google Play handles refunds for purchases made there. For purchases on our website,
        contact <Contact />. Your legal refund rights always apply.
      </p>

      <h2>Our responsibility</h2>
      <p>
        We provide {APP_NAME} as it is and cannot promise that it will always work or always be correct. As far as
        the law allows, we are not responsible for indirect losses, and our total responsibility is limited to what
        you paid us in the last 12 months. Nothing here removes rights that the law does not let us limit.
      </p>

      <h2>Changes and law</h2>
      <p>We will show a notice in the app before an important change to these terms. Illinois law applies, together with any consumer rights where you live. For questions, contact <Contact />.</p>
    </>
  )
}
