# Launch guide

Everything new is off or harmless until you set it up here. Do the parts in order.

## 0. Finish the name change

The app is now called Platewink. On December 27, 2026 the exact name had no US trademark record, platewink.com was not registered, and a web search found no app using it. That is not a legal check. Search it on Google Play and the App Store yourself, and ask a lawyer.

The name and the app id `com.siddheshpatil.platewink` are already the defaults in the code. What is left:

- If `NEXT_PUBLIC_APP_NAME` or `NEXT_PUBLIC_ANDROID_PACKAGE` is set on Vercel, or `APP_NAME` on Railway, update or delete it, because it overrides the code
- Change the Firebase project's public name to Platewink. It appears in the emails Firebase sends
- If you buy a new web address, set `siteHost` in `android/gradle.properties` and `APP_URL` on Railway, and add the address to the allowed domains in Firebase sign-in

The AWS table, the photo bucket, the Firebase project id and the GitHub repository keep their old names. Users do not see them in the app, and renaming them could break it.

## 1. Before merging

1. **AWS.** Nothing to do. The server's AWS user already has the rights it needs, checked on December 27, 2026. If you ever narrow them, keep listing and deleting photo versions in S3 and scanning and deleting in `food-labels`.
2. **Firebase, Firestore, Indexes.** Create a composite index on `meals`: `userId` ascending, `createdAt` descending. The app works without it, but reads more data.
3. **Firebase, Firestore, Rules.** Paste `firestore.rules` and publish. Confirm the email of your admin account first, because the rules now ask for a confirmed email.
4. **Support email.** `support.platewink@gmail.com` is the default in the code. Use the same address as the contact on Google Play. `NEXT_PUBLIC_SUPPORT_EMAIL` on Vercel overrides it.
5. Have a lawyer read `/privacy` and `/terms`.

## 2. After merging

- The daily alert Lambda and the retraining pipeline no longer affect the live app. Switch the Lambda's schedule off if you do not plan to train again.
- Turn on `REQUIRE_VERIFIED_EMAIL=on` on Railway once your current users have had time to confirm their email.
- For crash alerts, make a free Sentry account with two projects. Put the Python one in `SENTRY_DSN` on Railway and the browser one in `NEXT_PUBLIC_SENTRY_DSN` on Vercel.

## 3. Payments

Leave `BILLING` unset until all of this is done and tested.

**Prices, chosen on December 27, 2026: 4.99 USD a month or 29.99 USD a year. Free has 3 scans a day, Pro has 30.** One scan should cost about half a cent or less in OpenAI calls, so 6 scans a day cost about 0.90 USD a month. That is an estimate from token prices. Check the real cost on the admin page after launch.

1. The DynamoDB table `nutriscan-users` already exists: string partition key `pk`, on-demand billing, TTL on the attribute `ttl`.
2. **Stripe, for the website.** Create a product called Pro with two prices: 4.99 USD monthly and 29.99 USD yearly. Switch on the customer portal with cancelling allowed. Add a webhook to `https://<railway address>/billing/stripe-webhook` for `checkout.session.completed` and `customer.subscription.created`, `.updated` and `.deleted`.
3. **Google Play, for Android.** Create two subscriptions, `pro_monthly` at 4.99 USD and `pro_yearly` at 29.99 USD, each with one auto-renewing base plan. Mark the base plan as backwards compatible, because web based apps can only sell that one. Create a Google Cloud service account and give it access to orders and subscriptions in Play Console.
4. Set these on Railway:

| Variable | Value |
|---|---|
| `APP_URL` | Website address |
| `STRIPE_SECRET_KEY` | From Stripe, test key first |
| `STRIPE_WEBHOOK_SECRET` | From the Stripe webhook |
| `STRIPE_PRICE_ID` | Monthly price, starts with `price_` |
| `STRIPE_YEARLY_PRICE_ID` | Yearly price |
| `GOOGLE_PLAY_PACKAGE` | Same as `appId` |
| `GOOGLE_PLAY_PRODUCT_ID` | `pro_monthly` |
| `GOOGLE_PLAY_YEARLY_PRODUCT_ID` | `pro_yearly` |
| `GOOGLE_PLAY_SERVICE_ACCOUNT` | The whole service account JSON |
| `FREE_SCANS_PER_DAY` | `3` by default |
| `PRO_SCANS_PER_DAY` | `30` by default |
| `USERS_TABLE` | `nutriscan-users` by default |
| `APP_NAME` | `Platewink` by default |
| `BILLING` | `on`, last |

The app reads the price from Stripe and Google Play, so set the same price in both.

## 4. Android

1. Set the final name, app id and web address first (part 0). The app id is permanent after the first upload.
2. Make an upload key on your computer and keep a safe copy:
   `keytool -genkeypair -v -keystore upload.keystore -alias upload -keyalg RSA -keysize 2048 -validity 10000`
3. In GitHub, add the secrets `ANDROID_UPLOAD_KEYSTORE` (the file as base64) and `ANDROID_UPLOAD_PASSWORD`.
4. Run the **Android app** workflow from the Actions tab and download the `.aab` file.
5. Upload it to a closed test in Play Console. Copy the SHA-256 fingerprints of the app signing key and the upload key into `ANDROID_CERT_SHA256` on Vercel, separated by a comma, and redeploy. Until then the app shows a browser address bar and cannot take payments.

### iPhone

The iPhone app is in `ios/`. It shows the live website full screen, like the Android app, so changes to the website need no new upload. Payments are off inside it, because Apple only allows its own payment system there and that is not built yet.

1. Join the Apple Developer Program at https://developer.apple.com/programs/enroll/. It costs $99 a year.
2. In App Store Connect, make a new app with the bundle id `com.siddheshpatil.platewink`. Register that id first under Certificates, Identifiers and Profiles.
3. In App Store Connect, open Users and Access, then Integrations. Make a team API key with the Admin role and download it. Apple lets you download it only once.
4. In GitHub, add the secrets `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_ISSUER_ID` and `APPLE_PRIVATE_KEY` (the whole text of the downloaded file).
5. Run the **iPhone app** workflow from the Actions tab. It sends the app to TestFlight.
6. Install the TestFlight app on your iPhone, add yourself as an internal tester, and install Platewink from there. A TestFlight build works for 90 days.

## 5. Store listing

**Name:** Platewink: AI Food Scanner

**Short description:** Take a photo of your meal and see its estimated calories and macros.

**Full description:**

> Take a photo of your meal. Platewink finds the foods on your plate and estimates calories, protein, carbs and fat. If it gets a food wrong, type the right name and the numbers update.
>
> - Scan home cooked and restaurant meals from many cuisines
> - Track calories, protein and water each day
> - See your last 7 days and your streak
> - Set goals from your weight, height and activity
> - Ask NutriCoach about the meals you logged
> - Scan a restaurant menu for dishes that fit your day
>
> Platewink gives AI estimates, not medical advice. Do not use it to check for allergens.

Images are in `store/`. Take phone screenshots from the live app with a test account.

**Privacy policy:** `/privacy`. **Account deletion link:** `/delete-account`.

**Data safety form**

| Question | Answer |
|---|---|
| Name, email, user id | Collected, for account management |
| Photos | Collected, for app function and to improve recognition |
| Health and fitness info: weight, height, meals | Collected, optional except meals |
| Messages to the coach | Collected, for app function |
| Purchase history | Collected when payments are on |
| Crash logs | Collected when Sentry is on |
| Shared with third parties | No, only service providers that work for you |
| Encrypted in transit | Yes |
| Users can ask for deletion | Yes |

Also fill in the Health apps declaration, content rating, target age of 13 and older, and the AI generated content questions.
