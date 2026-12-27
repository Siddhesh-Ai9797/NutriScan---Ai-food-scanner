# Platewink

[![CI](https://github.com/Siddhesh-Ai9797/NutriScan---Ai-food-scanner/actions/workflows/ci.yml/badge.svg)](https://github.com/Siddhesh-Ai9797/NutriScan---Ai-food-scanner/actions/workflows/ci.yml)

Platewink, formerly NutriScan AI, is a food nutrition scanner that is live with real users. Take a photo of a meal and get every item on the plate with calories, protein, carbs and fat.

**Live app:** https://nutri-scan-ai-food-scanner.vercel.app

## Results

| Metric | Value |
|---|---|
| Trained model, top 1 accuracy on the Food-101 test set | 88.46% on 25,250 photos |
| Users | 50+ |
| Photos scanned | about 800 |
| Retraining runs | 8+ in the first 2 months |

## How it works

```mermaid
flowchart LR
    U[User photo] --> C{Seen this photo?}
    C -- yes --> R[Nutrition result]
    C -- no --> G[OpenAI API]
    G -- call fails --> B[Backup OpenAI model]
    G -- not food --> N[Ask for a food photo]
    G --> V[Number checks]
    B --> V
    V --> R
    R --> S3[(S3 private bucket)]
```

1. **Cache.** The same photo uploaded again, or retried after a slow network, is answered from memory with no new AI call. Typed food names are cached too.
2. **Ask the OpenAI API.** One call decides whether the photo shows food, names every item on the plate and estimates its weight, calories and macros. If the call fails, a backup model is tried once.
3. **Check the answer.** Negative numbers, foods denser than pure fat, calories lower than their own macros, and plates over 6000 kcal are fixed or rejected, and totals are rebuilt from the items.
4. **Monitor.** Every scan records its route, the time spent, tokens used, dollar cost, cache hits and guardrail hits. These show on the admin page and in the server logs, and are saved to DynamoDB when `METRICS_TABLE` is set.

## Trained model

Until December 2026 the live app also used an EfficientNet-B3 model, fine tuned on Food-101. The live app no longer uses it. The training code in `model/` and the retraining pipeline in `pipeline/` are kept. The pipeline trains on a food name only after 3 different users have confirmed it, keeps the old foods while learning new ones, and accepts a new model only if it passes accuracy checks on both.

### Settings

| Variable | Default | What it does |
|---|---|---|
| `VISION_MODEL` | `gpt-6.1-terra` | OpenAI model for food and menu photos |
| `VISION_BACKUP_MODEL` | `gpt-6-luna` | Used once when the first photo call fails |
| `TEXT_MODEL` | `gpt-6-luna` | NutriCoach and typed food names |
| `CACHE` | `on` | Photo and food name caches |
| `PHOTO_CACHE_TTL_HOURS` | `24` | How long a photo answer is kept |
| `APP_NAME` | `Platewink` | Public name in messages. The website uses `NEXT_PUBLIC_APP_NAME` |
| `REQUIRE_VERIFIED_EMAIL` | `off` | AI features need a confirmed email address |
| `BILLING` | `off` | Free and paid plans. See [docs/LAUNCH.md](docs/LAUNCH.md) |
| `SENTRY_DSN` | not set | Crash alerts |
| `METRICS_TABLE` | not set | DynamoDB table for monitoring records, kept for 400 days |

## Tech stack

| Area | Tools |
|---|---|
| Live AI | OpenAI API |
| Trained model | PyTorch, EfficientNet-B3 |
| Backend | FastAPI, Docker, Railway |
| Frontend | Next.js, TypeScript, Tailwind, Vercel |
| MLOps | Airflow, MLflow, AWS S3, AWS Lambda, DynamoDB |
| Reliability | Output validation, backup model, caching, cost and latency monitoring |
| Auth | Firebase, verified on the server for every request |
| Payments | Stripe on the web, Google Play Billing on Android |

## Project structure

```
backend/     FastAPI app, routers, services and tests
frontend/    Next.js app
model/       Training scripts for the base model
pipeline/    Airflow DAG, retraining, evaluation, deployment, Lambda alert
android/     Android app that opens the website, with Google Play Billing
docs/        Launch guide and store listing
store/       Google Play images
```

## Running locally

```bash
# Backend
cd backend
pip install -r requirements.txt
uvicorn main:app --reload

# Frontend
cd frontend
npm ci
npm run dev
```

The backend reads its settings from a `.env` file in the project root: OpenAI key, AWS region and keys, S3 bucket name, DynamoDB table name, Firebase project id and admin email.

Or run both with Docker:

```bash
docker compose up --build
```

## Tests

```bash
cd backend
pip install -r requirements-test.txt
python -m pytest -q
```

The tests stub Firebase, OpenAI and AWS, so they run in seconds without any keys. They cover sign in checks, rate limits, admin access, portion scaling, the backup model, both caches, every guardrail rule, cost tracking, plans and payments, account deletion, and the 3 user training rule. GitHub Actions runs them on every push, along with the frontend build and the Docker build.

## Security

* Every API route requires a Firebase sign in, and paid routes have per user limits.
* Users can delete their account and all of their data from the app or the website.
* The S3 bucket is private. Photos are shown through short lived signed links.
* User supplied food names are cleaned before they are stored or used for training.
* Monitoring records hold no user ids, photos or food names, only counts, timings and costs.

## Author

Siddhesh Patil, MS in Artificial Intelligence, DePaul University
