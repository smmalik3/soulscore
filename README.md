# SoulScore

**Spotify Wrapped for your relationship with your AI.** Paste or upload the
files your AI harness writes about itself and its user (`soul.md`,
`identity.md`, `memory.md`, `AGENTS.md`), get an instant report card on how
you treat your agent — plus a one-line roast — and optionally put your scores
on a public leaderboard (nicest / meanest / creepiest / most paranoid / most
likely to get unplugged / best banter / ghost / power user / agent's favorite
human). The shareable report card is what goes viral; Roast Mode is the
screenshot.

> **Status: not yet deployed.** The backend config and the frontend app are
> built, but nothing has been created in AWS yet — this sandbox has no AWS
> CLI and no AWS credentials (verified: `aws` is not installed;
> `terraform plan` fails with "no EC2 IMDS role found"). Terraform 1.9.8
> was downloaded to /tmp purely to run `fmt` + `validate` (both clean);
> it is not installed system-wide. Follow
> [Deploy the backend](#deploy-the-backend) to create everything.

## Stack

| Piece | Tech |
|---|---|
| Frontend | React + Vite + Tailwind (`app/`) |
| Hosting | AWS Amplify (build config: `amplify.yml`) |
| API | API Gateway HTTP API, `POST /analyze`, `POST /leaderboard`, `GET /leaderboard` |
| Analysis | Lambda (Node.js 20) → Bedrock Converse API (Claude 3 Haiku), deterministic template fallback |
| Auth | Cognito User Pool (email sign-in, self sign-up) — leaderboard only |
| Leaderboard storage | DynamoDB `soulscore-leaderboard` (pay-per-request) |
| Report-card images | S3 bucket (private, 90-day expiry) — provisioned; uploads are a v2 step |
| Infra as code | Terraform ≥ 1.5, AWS provider ~> 5.0 (`infra/`) |

## API contract

Base URL is the Terraform `api_url` output, exposed to the frontend as
`VITE_API_URL` (no trailing slash).

### `POST /analyze` — public, no auth

Request:

```json
{
  "metrics": { "...opaque metric object..." },
  "scores": {
    "nicest": 0, "meanest": 0, "creepiest": 0, "paranoid": 0,
    "unplugged": 0, "banter": 0, "ghost": 0, "power": 0, "favorite": 0
  },
  "topCategory": "unplugged",
  "wordCount": 1234
}
```

Response:

```json
{ "verdict": "One-paragraph personality verdict.", "roast": "One-line roast.", "source": "bedrock" }
```

`source` is `"bedrock"` when Claude answered, `"template"` when the
deterministic fallback did. **Bedrock is best-effort by design:** if the
model call fails for any reason (Bedrock not enabled in the account, missing
permission, timeout, malformed reply), the Lambda returns a template
verdict/roast with `source: "template"` — it never returns an error for a
Bedrock failure. Bad input (missing/out-of-range scores, invalid JSON) still
returns `400`. The model id is configurable via the Lambda env var
`BEDROCK_MODEL_ID` (Terraform var `bedrock_model_id`, default
`anthropic.claude-3-haiku-20240307-v1:0`).

### `POST /leaderboard` — requires Cognito JWT

Send the Cognito ID token as `Authorization: Bearer <token>`.

Request:

```json
{
  "handle": "Salman",
  "scores": { "...same 9 keys, 0-100..." },
  "verified": true
}
```

Response: `{ "entryId": "unplugged#Salman", "rank": 3 }` — `rank` is the
entry's position in its best (highest-scoring) category; entries tied on
score share a rank. One entry per user per category set, keyed by Cognito
`sub`: resubmitting overwrites the previous entry (even if the handle
changed). Handles are unique per category — submitting a handle another
user already holds returns `409`.

### `GET /leaderboard?category=<key>` — public, no auth

`category` must be one of the 9 keys. Response:

```json
{
  "category": "unplugged",
  "entries": [
    { "handle": "Salman", "score": 87, "verified": true, "submittedAt": "2026-12-01T12:00:00.000Z" }
  ]
}
```

Top 50 by score, descending. Sorting happens in the Lambda (MVP scale);
if a category grows past a few thousand entries, add a score-ordered GSI
instead — noted in `infra/dynamodb.tf`.

## Auth model

- **Analysis is anonymous.** `POST /analyze` takes no credentials and the
  backend stores nothing from it.
- **Leaderboard requires sign-in.** `POST /leaderboard` is behind a Cognito
  JWT authorizer; the frontend signs users up / in with email via the
  Cognito hosted UI (User Pool Client has no secret — it's a public SPA
  client using SRP + refresh-token flows).
- `GET /leaderboard` is public — anyone can read the board.

## Privacy

- PII scrubbing runs **in the browser before anything leaves it** (frontend
  responsibility): names, addresses, emails, phone numbers, financial/legal
  details, health info. The user sees exactly what was scrubbed before
  submitting.
- The backend never receives file contents — only computed metrics, scores,
  and a word count.
- The leaderboard stores scores + handle + Cognito `sub` only. Never file
  contents, never raw text.
- The S3 report-card bucket is private with public access fully blocked;
  objects expire after 90 days. **v2 step:** a presigned-URL Lambda for
  frontend PNG uploads — the bucket is provisioned now, the upload Lambda
  is not built yet.

## Repo layout

```text
soulscore/
├── MVP_SPEC.md            # product spec (draft)
├── amplify.yml            # Amplify build settings (frontend: app/)
├── README.md              # this file
├── app/                   # React/Vite/Tailwind frontend
└── infra/                 # Terraform backend — everything AWS
    ├── main.tf            # provider, region, default tags (app=soulscore)
    ├── variables.tf
    ├── outputs.tf
    ├── cognito.tf         # User Pool, User Pool Client, hosted-UI domain
    ├── dynamodb.tf        # soulscore-leaderboard table + userSub GSI
    ├── iam.tf             # least-privilege roles (Bedrock / DynamoDB)
    ├── lambda.tf          # analyze + leaderboard functions (Node.js 20)
    ├── apigw.tf           # HTTP API, JWT authorizer, routes, CORS
    ├── s3.tf              # report-card bucket
    ├── terraform.tfvars.example
    ├── .gitignore
    └── lambda/
        ├── analyze/index.mjs       # Bedrock + template fallback
        └── leaderboard/index.mjs   # submit (JWT) + public top-50
```

## Deploy the backend

Prerequisites: Terraform ≥ 1.5 and AWS CLI v2 installed, with AWS
credentials configured (`aws sts get-caller-identity` succeeds). The
account needs Bedrock model access for Claude 3 Haiku enabled in the target
region (Bedrock console → Model access) — if it isn't enabled, `/analyze`
still works via the template fallback.

```bash
cd infra
cp terraform.tfvars.example terraform.tfvars
# Edit terraform.tfvars: keep the defaults, or change cognito_domain_prefix
# if "soulscore-app" is already taken (it must be globally unique).

terraform init
terraform plan
terraform apply
terraform output
```

`terraform output` gives you the values for Amplify (see next section).
Expected cost at MVP scale is ~$0: DynamoDB pay-per-request, Lambda free
tier, API Gateway ~$1/million requests, Bedrock Haiku ~$0.25/million input
tokens. The only recurring cost is Amplify hosting.

## Amplify setup

1. In the Amplify console: **New app → Host web app**, connect this repo,
   pick the branch. Amplify picks up `amplify.yml` at the repo root
   (`appRoot: app`).
2. **App settings → Environment variables**, add the five values from
   `terraform output` in `infra/`:
   - `VITE_API_URL` = `api_url` (no trailing slash)
   - `VITE_COGNITO_USER_POOL_ID` = `user_pool_id`
   - `VITE_COGNITO_CLIENT_ID` = `user_pool_client_id`
   - `VITE_COGNITO_DOMAIN` = `cognito_domain`
   - `VITE_COGNITO_REDIRECT_URI` = your Amplify app URL, e.g.
     `https://main.d1234567890.amplifyapp.com/`
3. **Deploy** (or redeploy — Vite bakes `VITE_*` vars in at build time, so
   env-var changes need a rebuild).
4. Back in `infra/terraform.tfvars`, replace
   `REPLACE_WITH_AMPLIFY_ID` in `callback_urls`, `logout_urls`, and
   `amplify_origin` with the real Amplify URL, then:
   ```bash
   cd infra && terraform apply
   ```
   This wires the real origin into Cognito callbacks and API/S3 CORS.
   Until then, only `http://localhost:5173` is allowed (local dev works;
   the live site's sign-in callback and API calls from the Amplify origin
   will be rejected).

## Run locally

```bash
cd app
npm install
npm run dev        # Vite dev server on http://localhost:5173
```

The frontend reads its config from a `.env` file in `app/` (not committed):

```bash
# app/.env — local dev. Values from `terraform output` in infra/.
VITE_API_URL=https://xxxxxxxxxx.execute-api.us-east-1.amazonaws.com
VITE_COGNITO_USER_POOL_ID=us-east-1_xxxxxxxxx
VITE_COGNITO_CLIENT_ID=xxxxxxxxxxxxxxxxxxxxxxxxxx
VITE_COGNITO_DOMAIN=soulscore-app.auth.us-east-1.amazoncognito.com
VITE_COGNITO_REDIRECT_URI=http://localhost:5173/
```

With no backend deployed yet, local dev can only exercise the UI — API
calls will fail until `terraform apply` has run and `VITE_API_URL` points
at the real API.

## Not yet deployed — what still needs doing

1. Install Terraform ≥ 1.5 + AWS CLI, configure AWS credentials.
2. Enable Claude 3 Haiku model access in Bedrock (us-east-1) — optional;
   the template fallback covers the gap.
3. `cd infra && terraform init && terraform plan && terraform apply`
   (see [Deploy the backend](#deploy-the-backend)). **Note:**
   `terraform fmt` and `terraform validate` **have** been run in this
   sandbox (Terraform 1.9.8, AWS provider 5.100.0 — clean, no warnings),
   and the Lambda handlers were smoke-tested locally (see below).
   `terraform plan` has **not** succeeded yet — it fails here on missing
   AWS credentials, which is expected. The first successful `plan` on a
   credentialed machine is still the first real check against live AWS,
   so read its output before applying.
4. Amplify: connect repo, set the five env vars, deploy, then update
   `terraform.tfvars` with the real Amplify URL and re-apply.
5. v2: presigned-URL Lambda for report-card PNG uploads to the S3 bucket.

## Security notes

- No secrets or credentials anywhere in this repo. Config is via env vars
  and `terraform.tfvars` (gitignored; only the `.example` is committed).
- Lambda IAM is least-privilege: `/analyze` can only `bedrock:InvokeModel`
  on the one configured model; `/leaderboard` can only touch the one
  DynamoDB table (+ its GSI). Both get only CloudWatch Logs otherwise.
- The S3 bucket blocks all public access; report cards are private until
  the v2 upload flow exists.
- No demo data in this repo contains any real person's information.
