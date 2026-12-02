# SoulScore — Backend Deploy Checklist

Deploy the SoulScore backend (API Gateway + Lambda + Cognito + DynamoDB + S3)
with Terraform, then wire it into the Amplify frontend. Run every step
yourself — nothing here is automated, and nothing here touches the app code.

Repo: `smmalik3/soulscore`, branch `master`. This file is the checklist;
[`README.md`](README.md) is the product/stack reference.

> **Current status:** the Amplify frontend is live at
> `https://soulscore.amplify.app`, but it is running in **demo mode** — no
> backend exists in AWS yet. Completing this checklist takes it live.

---

## 0. What Terraform creates

All resources are in `infra/` and tagged `app = soulscore`, region
`us-east-1` by default.

| Resource | Name | Notes |
|---|---|---|
| API Gateway HTTP API | `soulscore-api` | `$default` stage, auto-deploy. Routes: `POST /analyze` (public), `POST /leaderboard` (Cognito JWT), `GET /leaderboard` (public) |
| Lambda | `soulscore-analyze` | Node.js 20, 30 s timeout, 256 MB. Bedrock verdict/roast, template fallback |
| Lambda | `soulscore-leaderboard` | Node.js 20, 10 s timeout, 256 MB. Submit + top-50 read |
| Cognito User Pool | `soulscore-users` | Email sign-in, self sign-up, email verification |
| Cognito User Pool Client | `soulscore-web` | Public SPA client, **no secret**, SRP + refresh-token flows, hosted UI with implicit flow (`response_type=token`) |
| Cognito hosted-UI domain | `<prefix>.auth.us-east-1.amazoncognito.com` | Prefix defaults to `soulscore-app` — must be globally unique |
| DynamoDB table | `soulscore-leaderboard` | Pay-per-request. PK `category`, SK `handle`; GSI `userSub-index` |
| S3 bucket | `soulscore-cards-<random hex>` | Private, all public access blocked, AES256, objects expire after 90 days. **Provisioned only in v1** — the frontend does not upload to it yet (presigned-URL Lambda is a v2 step), so don't expect uploads to work |
| IAM roles | `soulscore-analyze-role`, `soulscore-leaderboard-role` | Least-privilege: analyze can only `bedrock:InvokeModel` on the one configured model; leaderboard can only touch the one DynamoDB table (+ its GSI). Both get CloudWatch Logs only otherwise |

---

## 1. Prerequisites

- **AWS CLI v2** installed, with credentials configured for the account you
  want to deploy into. Verify with:
  ```bash
  aws sts get-caller-identity
  ```
  This must succeed before anything else. (If it fails, run
  `aws configure` with your access key / secret / region.)
- **Terraform ≥ 1.5** installed. Verify with `terraform version`.
- **Node.js + npm** (for the frontend build / local dev only — the backend
  itself needs no Node on your machine; the Lambdas are packaged by
  Terraform from `infra/lambda/`).
- A terminal in the repo: `cd` into the repo root, then `cd infra` for all
  Terraform commands below.

**Cost:** minimal at MVP scale, but it is your bill to watch. DynamoDB is
pay-per-request, Lambda is inside the free tier at this volume, API Gateway
is ~$1 per million requests, Bedrock Claude 3 Haiku is ~$0.25 per million
input tokens. The only recurring cost is Amplify hosting. There is no
billing alarm in this Terraform — consider adding one in the AWS console
after deploying.

**No secrets in this repo, ever.** `terraform.tfvars` is gitignored; only
`terraform.tfvars.example` is committed. Never paste your real
`SOUL.md`, `IDENTITY.md`, `AGENTS.md`, `MEMORY.md`, or `USER.md` content
into the repo, the Amplify console, or a demo — the app ships with
fictional demo files (Pip / Alex Rivers) for a reason.

---

## 2. Deploy the backend

### 2a. Set up `terraform.tfvars`

```bash
cd infra
cp terraform.tfvars.example terraform.tfvars
```

Open `terraform.tfvars` and review every value. The defaults are fine to
start with, except the two placeholders:

- `cognito_domain_prefix = "soulscore-app"` — keep it, unless `terraform
  apply` fails on the Cognito domain (it must be **globally unique**; if
  it is taken, change it to something else, e.g. `"soulscore-app-2026"`).
- `callback_urls`, `logout_urls`, `amplify_origin` — these still contain
  `REPLACE_WITH_AMPLIFY_ID` / `""`. **Leave them exactly as they are for
  the first apply.** The real Amplify URL goes in at step 4, after the
  frontend exists. The first apply allows only `http://localhost:5173`
  (local dev works; the live site's sign-in callback and API calls will be
  rejected until step 4 — that is expected).
- `aws_region = "us-east-1"` — keep. The Bedrock model access in step 5
  must be enabled in this same region.
- `bedrock_model_id = "anthropic.claude-3-haiku-20240307-v1:0"` — keep.
  Changing it also changes the Lambda IAM policy, which scopes
  `bedrock:InvokeModel` to exactly this model.

### 2b. Validate, plan, apply

```bash
cd infra
terraform fmt -check     # formatting must be clean
terraform validate       # config must be valid (needs `terraform init` first if never run)
terraform init           # downloads the AWS provider (~> 5.0), archive (~> 2.0), random (~> 3.0)
terraform plan           # READ THIS OUTPUT before applying — first successful plan on a
                         # credentialed machine is the first real check against live AWS
terraform apply          # type `yes` when prompted
```

> Note: `terraform fmt` and `terraform validate` were last run clean in the
> build sandbox (Terraform 1.9.8, AWS provider 5.100.0), but `terraform
> plan` has never succeeded anywhere — it fails without AWS credentials.
> Your first `plan` is the first live check, so read it.

### 2c. Capture the outputs

```bash
terraform output
```

You need every value below. **Fill in from your own `terraform output` —
do not copy values from anywhere else; there are no real values in this
file.**

| Terraform output | What it is | Goes to (step 3) |
|---|---|---|
| `api_url` | API Gateway base URL, no trailing slash, e.g. `https://xxxxxxxxxx.execute-api.us-east-1.amazonaws.com` | `VITE_API_URL` |
| `user_pool_id` | Cognito User Pool id, e.g. `us-east-1_xxxxxxxxx` | `VITE_COGNITO_USER_POOL_ID` |
| `user_pool_client_id` | Cognito User Pool Client id | `VITE_COGNITO_CLIENT_ID` |
| `cognito_domain` | Hosted-UI domain, bare host, no scheme, e.g. `soulscore-app.auth.us-east-1.amazoncognito.com` | `VITE_COGNITO_DOMAIN` |
| `leaderboard_table_name` | `soulscore-leaderboard` | (reference only — no frontend use) |
| `cards_bucket_name` | `soulscore-cards-<random hex>` | (reference only — no frontend use in v1) |

You can also fetch one value at a time later, e.g.
`terraform output -raw api_url`.

---

## 3. Frontend env vars in Amplify

1. In the Amplify console, open the SoulScore app (the one serving
   `https://soulscore.amplify.app`).
2. Go to **App settings → Environment variables** and add all five:

   | Variable | Value (from `terraform output`, step 2c) |
   |---|---|
   | `VITE_API_URL` | `api_url` — **no trailing slash** |
   | `VITE_COGNITO_USER_POOL_ID` | `user_pool_id` |
   | `VITE_COGNITO_CLIENT_ID` | `user_pool_client_id` |
   | `VITE_COGNITO_DOMAIN` | `cognito_domain` — **bare host, no `https://`** (the app prepends it) |
   | `VITE_COGNITO_REDIRECT_URI` | `https://soulscore.amplify.app/` — the Amplify URL **with a trailing slash** |

   > Note: the app code (`app/src/lib/api.js`) actually reads only four of
   > these — `VITE_API_URL`, `VITE_COGNITO_DOMAIN`, `VITE_COGNITO_CLIENT_ID`,
   > and `VITE_COGNITO_REDIRECT_URI`. `VITE_COGNITO_USER_POOL_ID` is not
   > referenced by the current frontend code. Set it anyway (it is harmless
   > and the Terraform output documents it for this purpose); the four that
   > matter are the ones the app reads.

3. **Redeploy the Amplify app** (Deployments → Redeploy this version, or
   push a commit to `master`). This is not optional: **Vite bakes
   `VITE_*` variables into the build at build time**, so changing an env
   var without a rebuild changes nothing on the live site.

   Build settings (already encoded in `amplify.yml` at the repo root, which
   Amplify picks up — the console form equivalent is): root directory
   `app`, install `npm ci`, build `npm run build`, output directory `dist`.
   If the console's build settings ever disagree with `amplify.yml`, the
   file wins — keep them in sync.

---

## 4. Cognito callback round-trip (do this after step 3)

The live site cannot sign in yet: Cognito only allows callbacks to URLs
listed in `callback_urls`, and API/S3 CORS only allow origins listed in
`amplify_origin`. Both still point at the placeholder / localhost.

1. In `infra/terraform.tfvars`, replace the placeholder Amplify URL with
   the real one — `https://soulscore.amplify.app`:

   ```hcl
   callback_urls = [
     "http://localhost:5173/",
     "https://soulscore.amplify.app/",
   ]

   logout_urls = [
     "http://localhost:5173/",
     "https://soulscore.amplify.app/",
   ]

   # Same origin, WITHOUT a trailing slash.
   amplify_origin = "https://soulscore.amplify.app"
   ```

   The trailing slash matters: `callback_urls` / `logout_urls` entries must
   match `VITE_COGNITO_REDIRECT_URI` **exactly** (including the trailing
   slash), while `amplify_origin` must have **no** trailing slash (it is a
   CORS origin, and the browser's `Origin` header has none). Keep the
   `http://localhost:5173/` entries — local dev still needs them.

2. Re-apply:
   ```bash
   cd infra && terraform apply
   ```
   This is a small, safe change — it only updates the Cognito client,
   API Gateway CORS, and S3 CORS. No resources are recreated.

3. No Amplify redeploy is needed for this step (no `VITE_*` value changed).

---

## 5. Bedrock model access (Claude 3 Haiku) — optional

The `/analyze` Lambda calls Bedrock's Converse API with
`anthropic.claude-3-haiku-20240307-v1:0`. For that call to succeed, the AWS
account needs model access enabled in `us-east-1`:

1. AWS console → **Amazon Bedrock** → (make sure the region is
   **us-east-1**) → **Model access** (left nav).
2. Click **Modify model access** / **Enable specific models**, tick
   **Anthropic – Claude 3 Haiku**, save. (Anthropic models may ask for a
   short use-case form on first enablement — fill it in; access is usually
   granted immediately.)
3. Confirm the model shows as **Access granted**.

**This step is optional.** If Bedrock is not enabled, `/analyze` still
works — the Lambda catches *any* Bedrock failure (not enabled, no
permission, timeout, malformed reply) and returns a deterministic template
verdict/roast with `"source": "template"` instead. It never returns an
error for a Bedrock failure. The only difference is the verdict is
template-written, not LLM-written. See the verification section for how to
tell which one you are getting.

If you ever change `bedrock_model_id` in `terraform.tfvars`, re-run
`terraform apply` — the Lambda IAM policy scopes `bedrock:InvokeModel` to
that exact model ARN, so a new model needs the new policy *and* model
access enabled for that model.

---

## 6. Verification — is it actually live?

Run these against the live site, `https://soulscore.amplify.app`, after
steps 2–4 (and step 5 if you did it). Work through them in order — each
one depends on the previous step.

### 6a. The API answers (backend up)

```bash
API_URL=$(cd infra && terraform output -raw api_url)

# Public leaderboard read — should return {"category":"unplugged","entries":[]}
# (empty is correct on a fresh deploy: no entries yet).
curl -s "$API_URL/leaderboard?category=unplugged"

# Public analyze — should return a verdict + roast + "source".
curl -s -X POST "$API_URL/analyze" -H 'Content-Type: application/json' -d '{
  "scores": {"nicest":80,"meanest":10,"creepiest":5,"paranoid":20,"unplugged":90,"banter":70,"ghost":15,"power":60,"favorite":75},
  "topCategory": "unplugged", "wordCount": 1234
}'
```

- `"source": "bedrock"` → Bedrock is enabled and answering (step 5 done).
- `"source": "template"` → the template fallback answered. The backend
  works; Bedrock model access is not enabled (or the call failed). Go back
  to step 5 if you want LLM verdicts.
- `curl` fails / connection error → the API URL is wrong or the deploy
  didn't finish. Re-check `terraform output` and the apply log.

### 6b. Sign-in works (Cognito wired)

1. On the live site, sign up with your email (the sign-up link goes to
   the Cognito hosted UI at `<your-domain>.auth.us-east-1.amazoncognito.com`).
   You will get an email verification code — Cognito sends it, not the app.
2. Confirm the code, sign in, and confirm you land back on
   `https://soulscore.amplify.app/` signed in (not on an error page).
3. Sign out and sign back in to confirm the round-trip is stable.

### 6c. A leaderboard submit persists to the live board

1. Signed in, generate a report card (paste the demo files or your own
   files), then submit it to the leaderboard with a handle.
2. The submit should return a rank (e.g. `{"entryId": "unplugged#YourHandle",
   "rank": 1}`).
3. Check it persisted — in another browser / incognito window, open the
   leaderboard for that category: your handle must be there. It is stored
   in DynamoDB table `soulscore-leaderboard`, so you can also confirm in
   the AWS console (DynamoDB → `soulscore-leaderboard` → Explore items).
4. Resubmitting overwrites your previous entry (one entry per user, keyed
   by Cognito `sub`); if you pick a handle someone else already holds in
   any category, you get a `409` — pick another handle.

### 6d. The LLM verdict appears on a report card

Generate a report card on the live site. If step 5 is done, the verdict
and roast are fresh, specific LLM text. If you only ever see the same
template-style verdicts for a given top category, you are on the template
fallback — re-check step 5 and the CloudWatch log group
`/aws/lambda/soulscore-analyze` (Bedrock failures are logged there as
warnings, by design).

### 6e. How to tell you are still in demo mode

If any step above was missed, the site does **not** error — it quietly
falls back to demo mode, so check for these tells:

| Tell | Meaning | Missed step |
|---|---|---|
| Banner / footer reads **"Demo mode: backend not connected yet."** | `VITE_API_URL` is empty in the Amplify build | Step 3 — env var missing, or redeploy not done after adding it (Vite bakes vars in at build time) |
| Leaderboard shows **"Demo docket — sample entries. Connect the backend to see the live board."** and fictional handles (PolitePat, CaptainCaps, SweetheartSam…) | Board is seeded demo data, not DynamoDB | Step 3, or the API call failed (see below) |
| Auth panel says sign-in is **"not connected yet"** | `VITE_COGNITO_DOMAIN` / `VITE_COGNITO_CLIENT_ID` missing | Step 3 |
| A leaderboard submit "works" but the entry only ever shows in your own browser | Demo submit — saved to `localStorage`, never leaves the browser | Step 3 |
| Verdicts are always template-style | Backend works, Bedrock not enabled | Step 5 (optional) |

**Subtle one:** even with `VITE_API_URL` set, if the API call itself fails
(wrong URL, CORS rejection, API down), the leaderboard *silently* falls
back to demo data — it looks like demo mode, not an error. If the board
shows demo entries after step 3, open the browser dev tools → Network tab
and look at the `GET /leaderboard?...` request: a failed request means the
problem is the API/CORS (step 4 / troubleshooting), not the env var.

---

## 7. Troubleshooting

These are the most likely failures, based on what the Terraform actually
provisions — in rough order of likelihood.

### 7a. `terraform apply` fails on the Cognito domain: "already exists" / domain taken

`cognito_domain_prefix` (default `"soulscore-app"`) must be **globally
unique** across all AWS accounts. If it is taken, change it in
`terraform.tfvars` (e.g. `"soulscore-app-2026"`) and re-run `terraform
apply`. This also changes the `cognito_domain` output, so you must update
`VITE_COGNITO_DOMAIN` in Amplify and redeploy (step 3).

### 7b. Sign-in fails with a redirect / `redirect_mismatch` error, or lands on Cognito's error page

The callback URL Cognito was given does not exactly match the redirect URI
the app sent. All three must agree **character for character, including
the trailing slash**:

- `VITE_COGNITO_REDIRECT_URI` in Amplify (step 3),
- the `callback_urls` entry in `terraform.tfvars` (step 4),
- the URL the browser is actually on (`https://soulscore.amplify.app/`).

Fix the mismatch, re-run `terraform apply` (step 4), and — if the Amplify
env var changed — redeploy Amplify too. Also confirm you are testing on
`https://soulscore.amplify.app`, not a `*.amplifyapp.com` preview URL:
callbacks are allow-listed per exact URL, so a different Amplify domain
will be rejected.

### 7c. API calls from the live site fail with CORS errors (browser console: `Access-Control-Allow-Origin`)

API Gateway CORS (`apigw.tf`) and S3 CORS (`s3.tf`) both allow only
`local.cors_origins` = `amplify_origin` + `http://localhost:5173`. If
`amplify_origin` is still `""` in `terraform.tfvars`, or still holds the
`REPLACE_WITH_AMPLIFY_ID` placeholder, the live origin is not allowed and
every fetch from `https://soulscore.amplify.app` is blocked by the browser
— while `curl` (which ignores CORS) works fine, which is the giveaway.
Fix: set `amplify_origin = "https://soulscore.amplify.app"` (no trailing
slash) and re-run `terraform apply` (step 4).

### 7d. Leaderboard submit returns 401

`POST /leaderboard` is behind the Cognito JWT authorizer — the request
must carry a valid, unexpired Cognito ID token. The app uses the implicit
flow (tokens in the URL fragment, stored in `localStorage`), so tokens
expire: sign out and sign back in. If it still 401s, check that
`VITE_COGNITO_CLIENT_ID` matches the `user_pool_client_id` output — a
token minted for a different client/pool will not pass the authorizer,
whose audience is the pool client id and whose issuer is the pool id.

### 7e. Verdicts are always `"source": "template"` (backend works, no LLM)

Bedrock model access is not enabled for Claude 3 Haiku in `us-east-1`
(step 5), or the model id is wrong. Check CloudWatch Logs →
`/aws/lambda/soulscore-analyze` — the Lambda logs a warning with the
Bedrock error name/message on every fallback. This is **by design, not a
bug**: the endpoint still returns 200 with a template verdict. Enable
model access (step 5) and re-test with the `curl` in 6a — no redeploy or
re-apply needed.

### 7f. `terraform plan` fails: no credentials / "no EC2 IMDS role found"

Terraform is running somewhere with no AWS credentials (this is exactly
what happened in the build sandbox). Run `aws sts get-caller-identity` —
if that fails, fix credentials first (`aws configure`), then re-run
`terraform plan`. Never paste credentials into any repo file.

### 7g. Amplify build fails

Check the Amplify build log first. Common causes: the console build
settings disagree with `amplify.yml` (the file wins — see step 3), or an
env var was added after the build started (redeploy). The build itself
needs no AWS credentials — it only needs `npm ci` + `npm run build` to
succeed in `app/`.

### Logs — where to look

| Symptom | Log |
|---|---|
| `/analyze` failing / Bedrock fallback reason | CloudWatch → `/aws/lambda/soulscore-analyze` (14-day retention) |
| `/leaderboard` 4xx/5xx | CloudWatch → `/aws/lambda/soulscore-leaderboard` (14-day retention) |
| API-level errors (auth, throttling) | API Gateway console → `soulscore-api` → Monitor / CloudWatch |
| Sign-up / verification email never arrives | Cognito console → User pool `soulscore-users` → Users (check the user exists and its status); check spam |

---

## 8. Tear-down (if you ever need it)

```bash
cd infra
terraform destroy   # removes everything in section 0; type `yes` when prompted
```

Then remove the five `VITE_*` variables from Amplify and redeploy — the
site will go back to clearly-labelled demo mode rather than erroring.
