# Launch guide

Everything new is off or harmless until you set it up here. Do the parts in order.

## 0. Pick a new name first

Do not launch as NutriScan. Several calorie apps on Google Play already use the name, one of them with more than 100,000 downloads, and NUTRISCAN is a registered US trademark for nutrition software (registration 5630332). Search the name you like on Google Play, the App Store and tmsearch.uspto.gov, and ask a lawyer.

Then change it in these places:

- `NEXT_PUBLIC_APP_NAME` on Vercel and `APP_NAME` on Railway
- `appName` and `appId` in `android/gradle.properties`, and `NEXT_PUBLIC_ANDROID_PACKAGE` on Vercel
- `siteHost` in the same file and `APP_URL` on Railway, if the web address changes
- The Firebase project's public name, which appears in its emails
- The picture `store/feature-graphic-1024x500.png` and the text in part 5

## 1. Before merging

1. **AWS.** Nothing to do. The server's AWS user already has the rights it needs, checked on December 27, 2026. If you ever narrow them, keep listing and deleting photo versions in S3 and scanning and deleting in `food-labels`.
2. **Firebase, Firestore, Indexes.** Create a composite index on `meals`: `userId` ascending, `createdAt` descending. The app works without it, but reads more data.
3. **Firebase, Firestore, Rules.** Paste `firestore.rules` and publish. Confirm the email of your admin account first, because the rules now ask for a confirmed email.
4. **Vercel.** Set `NEXT_PUBLIC_SUPPORT_EMAIL`. Google Play needs a contact address.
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
| `APP_NAME` | The new name |
| `BILLING` | `on`, last |

The app reads the price from Stripe and Google Play, so set the same price in both.

## 4. Android

1. Set the final name, app id and web address first (part 0). The app id is permanent after the first upload.
2. Make an upload key on your computer and keep a safe copy:
   `keytool -genkeypair -v -keystore upload.keystore -alias upload -keyalg RSA -keysize 2048 -validity 10000`
3. In GitHub, add the secrets `ANDROID_UPLOAD_KEYSTORE` (the file as base64) and `ANDROID_UPLOAD_PASSWORD`.
4. Run the **Android app** workflow from the Actions tab and download the `.aab` file.
5. Upload it to a closed test in Play Console. Copy the SHA-256 fingerprints of the app signing key and the upload key into `ANDROID_CERT_SHA256` on Vercel, separated by a comma, and redeploy. Until then the app shows a browser address bar and cannot take payments.

## 5. Store listing

**Name:** NutriScan: AI Food Scanner

**Short description:** Take a photo of your meal and see its estimated calories and macros.

**Full description:**

> Take a photo of your meal. NutriScan finds the foods on your plate and estimates calories, protein, carbs and fat. If it gets a food wrong, type the right name and the numbers update.
>
> - Scan home cooked and restaurant meals from many cuisines
> - Track calories, protein and water each day
> - See your last 7 days and your streak
> - Set goals from your weight, height and activity
> - Ask NutriCoach about the meals you logged
> - Scan a restaurant menu for dishes that fit your day
>
> NutriScan gives AI estimates, not medical advice. Do not use it to check for allergens.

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
