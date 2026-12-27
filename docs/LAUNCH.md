# Launch guide

Everything new is off or harmless until you set it up here. Do the parts in order.

## 1. Before merging

1. **AWS.** The server's AWS user needs `s3:DeleteObject` and `s3:ListBucket` on the photo bucket, and `dynamodb:Scan` and `dynamodb:DeleteItem` on the `food-labels` table. Without them, deleting a meal with a photo or an account shows an error.
2. **Firebase, Firestore, Indexes.** Create a composite index on `meals`: `userId` ascending, `createdAt` descending. The app works without it, but reads more data.
3. **Firebase, Firestore, Rules.** Paste `firestore.rules` and publish. Confirm the email of your admin account first, because the rules now ask for a confirmed email.
4. **Vercel.** Set `NEXT_PUBLIC_SUPPORT_EMAIL`. Google Play needs a contact address.
5. Have a lawyer read `/privacy` and `/terms`.

## 2. After merging

- Run `pipeline/build_lambda.sh` and upload the new zip to the daily alert Lambda, so it uses the 3 user rule.
- Turn on `REQUIRE_VERIFIED_EMAIL=on` on Railway once your current users have had time to confirm their email.
- For crash alerts, make a free Sentry account with two projects. Put the Python one in `SENTRY_DSN` on Railway and the browser one in `NEXT_PUBLIC_SENTRY_DSN` on Vercel.

## 3. Payments

Leave `BILLING` unset until all of this is done and tested.

1. Create a DynamoDB table called `nutriscan-users` with the string partition key `pk`, on-demand billing, and TTL on the attribute `ttl`. The server's AWS user needs `dynamodb:GetItem`, `PutItem`, `UpdateItem` and `DeleteItem` on it.
2. **Stripe, for the website.** Create a product with a monthly price. Switch on the customer portal with cancelling allowed. Add a webhook to `https://<railway address>/billing/stripe-webhook` for `checkout.session.completed` and `customer.subscription.created`, `.updated` and `.deleted`.
3. **Google Play, for Android.** Create a subscription with one monthly base plan. Create a Google Cloud service account and give it access to orders and subscriptions in Play Console.
4. Set these on Railway:

| Variable | Value |
|---|---|
| `APP_URL` | Website address |
| `STRIPE_SECRET_KEY` | From Stripe, test key first |
| `STRIPE_WEBHOOK_SECRET` | From the Stripe webhook |
| `STRIPE_PRICE_ID` | Starts with `price_` |
| `GOOGLE_PLAY_PACKAGE` | `com.siddheshpatil.nutriscan` |
| `GOOGLE_PLAY_PRODUCT_ID` | Subscription id from Play Console |
| `GOOGLE_PLAY_SERVICE_ACCOUNT` | The whole service account JSON |
| `FREE_SCANS_PER_DAY` | `5` by default |
| `USERS_TABLE` | `nutriscan-users` by default |
| `BILLING` | `on`, last |

The app reads the price from Stripe and Google Play, so set the same price in both.

## 4. Android

1. The app id `com.siddheshpatil.nutriscan` is permanent after the first upload. To change it, edit `android/app/build.gradle`, the Java folder, and `NEXT_PUBLIC_ANDROID_PACKAGE` on Vercel. If you move to your own domain, do it before launch and change `siteHost` in the same file.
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
