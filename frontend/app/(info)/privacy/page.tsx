import type { Metadata } from "next"
import Link from "next/link"
import { Contact } from "@/components/nutriscan/contact"
import { APP_NAME, LEGAL_UPDATED } from "@/lib/site"

export const metadata: Metadata = { title: `Privacy policy | ${APP_NAME}` }

export default function PrivacyPage() {
  return (
    <>
      <h1>Privacy policy</h1>
      <p>Last updated {LEGAL_UPDATED}. {APP_NAME} is run by Siddhesh Patil in Illinois, United States.</p>

      <h2>What we collect</h2>
      <ul>
        <li>Your name and email address. Your password is handled by Firebase, and we cannot see it.</li>
        <li>Food and menu photos that you choose to scan.</li>
        <li>Your meals, calories, macros and water log.</li>
        <li>Your goals, and your weight, height, age and sex if you enter them.</li>
        <li>Questions you ask NutriCoach.</li>
        <li>Food names you confirm or correct after a scan.</li>
        <li>Your plan and subscription status if you subscribe. Stripe or Google Play handles the payment, and we never see your card number.</li>
        <li>Basic visit counts for our website, technical records such as scan time and cost, and crash reports.</li>
      </ul>

      <h2>How we use it</h2>
      <ul>
        <li>To estimate nutrition, show your history and answer your questions.</li>
        <li>To improve our food recognition. Photos and food names you confirm or correct may be used to train our own model.</li>
        <li>To keep the service working, stop misuse and manage your plan.</li>
      </ul>
      <p>We do not sell your data, and we do not use it for ads. The person who runs {APP_NAME} can see meals and photos when checking quality or fixing a problem.</p>

      <h2>Who processes it for us</h2>
      <ul>
        <li>OpenAI analyses photos, food names and NutriCoach questions. NutriCoach also sends your name, goals and today&apos;s meals.</li>
        <li>Google Firebase stores accounts, meals, goals and water logs.</li>
        <li>Amazon Web Services stores photos, food names and plan status.</li>
        <li>Railway and Vercel run our server and website.</li>
        <li>Stripe and Google Play process payments.</li>
        <li>Sentry receives crash reports when crash alerts are switched on.</li>
      </ul>
      <p>These companies may process data in the United States and other countries.</p>

      <h2>How long we keep it</h2>
      <p>
        We keep your data until you delete it or your account. Your NutriCoach chat is saved only on your own device.
        Messages older than 4 hours are removed when you open the app, and signing out removes the whole chat. Menu photos are not stored by us. When you delete a
        meal, we delete its photo too. When you delete your account, we delete your photos, food labels, meals,
        water log, goals and plan record. A model that has already learned from a photo cannot unlearn it, but the
        model does not contain the photo. Payment companies keep the records the law requires.
      </p>

      <h2>Your choices</h2>
      <p>
        You can change your goals or delete meals in the app at any time, and you
        can <Link href="/delete-account">delete your account</Link> yourself. To ask for a copy of your data, to
        correct it, or to ask us not to use your photos for training, contact <Contact />.
      </p>

      <h2>Security</h2>
      <p>
        Data travels over encrypted connections. Photos are in private storage, and each user can read only their
        own records. No system is perfectly secure. If a breach affects you, we will tell you as the law requires.
      </p>

      <h2>Children</h2>
      <p>{APP_NAME} is not for children under 13. If you think a child has an account, contact us and we will delete it.</p>

      <h2>Changes and contact</h2>
      <p>We will show a notice in the app before an important change takes effect. For questions, contact <Contact />.</p>
    </>
  )
}
