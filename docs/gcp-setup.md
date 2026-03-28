# GCP Infrastructure Setup

Run these commands once to provision all required Google Cloud resources.
Replace `YOUR_PROJECT_ID` with your actual GCP project ID throughout.

## Prerequisites

```bash
# Install Google Cloud CLI
# https://cloud.google.com/sdk/docs/install

gcloud auth login
gcloud config set project YOUR_PROJECT_ID
gcloud services enable \
  run.googleapis.com \
  sql-component.googleapis.com \
  sqladmin.googleapis.com \
  redis.googleapis.com \
  storage.googleapis.com \
  secretmanager.googleapis.com \
  cloudscheduler.googleapis.com \
  aiplatform.googleapis.com \
  artifactregistry.googleapis.com
```

## Step 1: Artifact Registry (Container Registry)

```bash
gcloud artifacts repositories create healthguard \
  --repository-format=docker \
  --location=us-central1 \
  --description="HealthGuard AI container images"
```

## Step 2: Cloud SQL (PostgreSQL)

```bash
# Create instance (db-f1-micro = free tier eligible)
gcloud sql instances create healthguard-db \
  --database-version=POSTGRES_15 \
  --tier=db-f1-micro \
  --region=us-central1 \
  --storage-type=SSD \
  --storage-size=10GB \
  --backup-start-time=02:00 \
  --enable-point-in-time-recovery

# Create database and user
gcloud sql databases create healthguard --instance=healthguard-db
gcloud sql users create healthguard \
  --instance=healthguard-db \
  --password=GENERATE_A_STRONG_PASSWORD

# Get connection name (needed for Cloud Run)
gcloud sql instances describe healthguard-db --format='value(connectionName)'
# Output: YOUR_PROJECT_ID:us-central1:healthguard-db
```

## Step 3: Cloud Memorystore (Redis)

```bash
gcloud redis instances create healthguard-redis \
  --size=1 \
  --region=us-central1 \
  --redis-version=redis_7_0

# Get the Redis IP (needed for Cloud Run env var)
gcloud redis instances describe healthguard-redis \
  --region=us-central1 \
  --format='value(host)'
```

## Step 4: Cloud Storage

```bash
# Create private PDF bucket
gcloud storage buckets create gs://healthguard-pdfs-YOUR_PROJECT_ID \
  --location=us-central1 \
  --uniform-bucket-level-access

# Block all public access
gcloud storage buckets update gs://healthguard-pdfs-YOUR_PROJECT_ID \
  --no-public-access-prevention=false
```

Update `.env` and Cloud Run env vars: `GCS_BUCKET_NAME=healthguard-pdfs-YOUR_PROJECT_ID`

## Step 5: Secret Manager

```bash
# Store all secrets (replace values with real ones)
echo -n "YOUR_AUTH0_SECRET" | gcloud secrets create AUTH0_SECRET --data-file=-
echo -n "YOUR_AUTH0_CLIENT_ID" | gcloud secrets create AUTH0_CLIENT_ID --data-file=-
echo -n "YOUR_AUTH0_CLIENT_SECRET" | gcloud secrets create AUTH0_CLIENT_SECRET --data-file=-
echo -n "YOUR_AUTH0_MANAGEMENT_CLIENT_ID" | gcloud secrets create AUTH0_MANAGEMENT_CLIENT_ID --data-file=-
echo -n "YOUR_AUTH0_MANAGEMENT_CLIENT_SECRET" | gcloud secrets create AUTH0_MANAGEMENT_CLIENT_SECRET --data-file=-
echo -n "YOUR_DB_PASSWORD" | gcloud secrets create DB_PASSWORD --data-file=-
echo -n "YOUR_JOB_TRIGGER_SECRET" | gcloud secrets create JOB_TRIGGER_SECRET --data-file=-
echo -n "YOUR_FGA_CLIENT_SECRET" | gcloud secrets create FGA_CLIENT_SECRET --data-file=-
echo -n "mock-oauth-signing-secret-prod-change-this" | \
  gcloud secrets create MOCK_OAUTH_JWT_SECRET --data-file=-
```

## Step 6: Service Accounts

```bash
# API service account
gcloud iam service-accounts create healthguard-api \
  --display-name="HealthGuard API"

# Grant Cloud SQL access
gcloud projects add-iam-policy-binding YOUR_PROJECT_ID \
  --member="serviceAccount:healthguard-api@YOUR_PROJECT_ID.iam.gserviceaccount.com" \
  --role="roles/cloudsql.client"

# Grant Cloud Storage access
gcloud projects add-iam-policy-binding YOUR_PROJECT_ID \
  --member="serviceAccount:healthguard-api@YOUR_PROJECT_ID.iam.gserviceaccount.com" \
  --role="roles/storage.objectAdmin"

# Grant Vertex AI access (for Gemini)
gcloud projects add-iam-policy-binding YOUR_PROJECT_ID \
  --member="serviceAccount:healthguard-api@YOUR_PROJECT_ID.iam.gserviceaccount.com" \
  --role="roles/aiplatform.user"

# Grant Secret Manager access
gcloud projects add-iam-policy-binding YOUR_PROJECT_ID \
  --member="serviceAccount:healthguard-api@YOUR_PROJECT_ID.iam.gserviceaccount.com" \
  --role="roles/secretmanager.secretAccessor"

# Mock portals service account (no GCP service access needed)
gcloud iam service-accounts create healthguard-mock-portals \
  --display-name="HealthGuard Mock Portals"
```

## Step 7: Build and Push Container Images

```bash
# Authenticate Docker with Artifact Registry
gcloud auth configure-docker us-central1-docker.pkg.dev

PROJECT_ID=YOUR_PROJECT_ID
REGISTRY=us-central1-docker.pkg.dev/$PROJECT_ID/healthguard

# Build and push API image
docker build -f apps/api/Dockerfile \
  -t $REGISTRY/healthguard-api:latest .
docker push $REGISTRY/healthguard-api:latest

# Build and push mock portals image
docker build -f apps/mock-portals/Dockerfile \
  -t $REGISTRY/mock-portals:latest .
docker push $REGISTRY/mock-portals:latest
```

## Step 8: Deploy Cloud Run Services

```bash
PROJECT_ID=YOUR_PROJECT_ID
REGISTRY=us-central1-docker.pkg.dev/$PROJECT_ID/healthguard
SQL_CONNECTION=YOUR_PROJECT_ID:us-central1:healthguard-db
REDIS_IP=10.x.x.x  # Replace with actual Redis IP from Step 3

# Deploy main API
gcloud run deploy healthguard-api \
  --image=$REGISTRY/healthguard-api:latest \
  --region=us-central1 \
  --service-account=healthguard-api@$PROJECT_ID.iam.gserviceaccount.com \
  --add-cloudsql-instances=$SQL_CONNECTION \
  --set-env-vars="NODE_ENV=production" \
  --set-env-vars="DATABASE_URL=postgresql://healthguard:$(gcloud secrets versions access latest --secret=DB_PASSWORD)@/healthguard?host=/cloudsql/$SQL_CONNECTION" \
  --set-env-vars="REDIS_URL=redis://$REDIS_IP:6379" \
  --set-env-vars="GOOGLE_CLOUD_PROJECT=$PROJECT_ID" \
  --set-env-vars="GCS_BUCKET_NAME=healthguard-pdfs-$PROJECT_ID" \
  --set-env-vars="VERTEX_AI_LOCATION=us-central1" \
  --set-secrets="AUTH0_SECRET=AUTH0_SECRET:latest" \
  --set-secrets="AUTH0_CLIENT_ID=AUTH0_CLIENT_ID:latest" \
  --set-secrets="AUTH0_CLIENT_SECRET=AUTH0_CLIENT_SECRET:latest" \
  --set-secrets="AUTH0_MANAGEMENT_CLIENT_ID=AUTH0_MANAGEMENT_CLIENT_ID:latest" \
  --set-secrets="AUTH0_MANAGEMENT_CLIENT_SECRET=AUTH0_MANAGEMENT_CLIENT_SECRET:latest" \
  --set-secrets="JOB_TRIGGER_SECRET=JOB_TRIGGER_SECRET:latest" \
  --allow-unauthenticated \
  --min-instances=0 \
  --max-instances=3 \
  --memory=512Mi \
  --cpu=1

# Get API URL
API_URL=$(gcloud run services describe healthguard-api \
  --region=us-central1 --format='value(status.url)')
echo "API URL: $API_URL"

# Deploy mock OAuth server
gcloud run deploy mock-oauth-server \
  --image=$REGISTRY/mock-portals:latest \
  --region=us-central1 \
  --service-account=healthguard-mock-portals@$PROJECT_ID.iam.gserviceaccount.com \
  --set-env-vars="MOCK_OAUTH_PORT=4000" \
  --set-secrets="MOCK_OAUTH_JWT_SECRET=MOCK_OAUTH_JWT_SECRET:latest" \
  --allow-unauthenticated \
  --min-instances=0 \
  --max-instances=2 \
  --memory=256Mi \
  --port=4000

# Deploy mock FHIR server (same image, different CMD)
gcloud run deploy mock-fhir-server \
  --image=$REGISTRY/mock-portals:latest \
  --region=us-central1 \
  --service-account=healthguard-mock-portals@$PROJECT_ID.iam.gserviceaccount.com \
  --command="node" \
  --args="dist/fhir/server.js" \
  --set-env-vars="MOCK_FHIR_PORT=4001" \
  --set-secrets="MOCK_OAUTH_JWT_SECRET=MOCK_OAUTH_JWT_SECRET:latest" \
  --allow-unauthenticated \
  --min-instances=0 \
  --max-instances=2 \
  --memory=256Mi \
  --port=4001
```

## Step 9: Cloud Scheduler (Job Triggers)

```bash
API_URL=https://healthguard-api-XXXX-uc.a.run.app  # Replace with actual URL
JOB_SECRET=$(gcloud secrets versions access latest --secret=JOB_TRIGGER_SECRET)

# Daily alert scan at 06:00 UTC
gcloud scheduler jobs create http healthguard-daily-alert-scan \
  --location=us-central1 \
  --schedule="0 6 * * *" \
  --uri="$API_URL/jobs/daily-alert-scan" \
  --http-method=POST \
  --headers="Content-Type=application/json,X-Job-Secret=$JOB_SECRET" \
  --message-body='{}' \
  --time-zone="UTC"

# Brief check every hour
gcloud scheduler jobs create http healthguard-brief-check \
  --location=us-central1 \
  --schedule="0 * * * *" \
  --uri="$API_URL/jobs/brief-check" \
  --http-method=POST \
  --headers="Content-Type=application/json,X-Job-Secret=$JOB_SECRET" \
  --message-body='{}' \
  --time-zone="UTC"

echo "Schedulers created. Verify:"
gcloud scheduler jobs list --location=us-central1
```

## Step 10: Run Database Migrations

```bash
# Connect to Cloud SQL via proxy and run migrations
cloud-sql-proxy YOUR_PROJECT_ID:us-central1:healthguard-db &
DATABASE_URL="postgresql://healthguard:YOUR_DB_PASSWORD@localhost:5432/healthguard" \
  pnpm --filter @healthguard/api db:migrate

# Or apply the SQL directly:
gcloud sql connect healthguard-db --user=healthguard < \
  apps/api/src/db/migrations/0000_initial_schema.sql
```

## Step 11: Seed Demo Account

```bash
# Point at production database and run the seed script
DATABASE_URL="postgresql://healthguard:YOUR_DB_PASSWORD@localhost:5432/healthguard" \
  pnpm --filter @healthguard/mock-portals seed
```

## Final Checklist

- [ ] All Cloud Run services show green health checks
- [ ] `curl $API_URL/health` returns `{"status":"ok"}`
- [ ] Mock OAuth server reachable at its Cloud Run URL
- [ ] Mock FHIR server reachable at its Cloud Run URL
- [ ] Cloud Scheduler jobs show "Enabled" status
- [ ] Auth0 Token Vault connections updated to use Cloud Run mock portal URLs (not localhost)
- [ ] Frontend deployed to Vercel with `NEXT_PUBLIC_API_URL` pointing to Cloud Run API URL
