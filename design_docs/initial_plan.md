# ghostdrop

**What?** E2E encrypted, serverless, ephemeral, cloud-native file-drop demo on AWS.

---

## Component list

- S3 bucket for the static single-page app
- S3 bucket for uploaded files
- CloudFront in front of the static site bucket (HTTPS for the SPA)
- Lambda for signing uploads
- Lambda for signing downloads
- API Gateway in front of the Lambdas

---

## Upload flow

The user opens a CloudFront link (the SPA in an S3 bucket). They select a local file; the browser encrypts it with a random key and a unique nonce per file (AES-GCM). The SPA requests a presigned POST from the upload Lambda via API Gateway (postUrl + formFields; the S3 POST policy includes content-length-range so size is enforced at the bucket). The SPA POSTs the encrypted file to the bucket under a random object ID. The SPA then builds a download link whose **fragment** contains the object ID, decryption key, nonce, and original filename. The key and nonce live only in the URL fragment (#) and are never sent to the server.

## Download flow

The user opens a CloudFront link that includes a fragment. The SPA loads, parses the fragment (key, nonce, object ID, filename), and requests a presigned download URL from the download Lambda via API Gateway. The SPA fetches the encrypted file, decrypts it in the browser, and saves it to disk. Files in the bucket expire after 24 hours; there is no configurable expiration.

---

## Deployment and goal

The project is designed to be deployed and torn down at will using Terraform. The goal is to demonstrate that the stack can be brought up and removed on short notice, not to run indefinitely. There is no custom domain; the app is served via CloudFront. Teardown removes all resources, including buckets. Terraform state is stored locally so the full infra can be reproduced from this repo with AWS credentials. One command brings the stack up (`make publish`); one tears it down (`make unpublish`).

---

## On Lambdas

- Short expiration for signed URLs
- Enforce upload size limit and object path
- Minimal IAM permissions
- No secrets; the service is public and internet-facing by design
- Shared constants (e.g. max file size): defined once (e.g. in the Makefile), passed to Lambdas via environment variables and to the SPA at build time (e.g. VITE_MAX_FILE_BYTES) so UI and backend stay in sync

## On S3 upload bucket

- Lifecycle rule to delete objects after 24h
- No public access; access only via presigned URLs from the Lambdas
- Lifecycle rule to abort incomplete multipart uploads after 24h
- Object keys under `uploads/<uuid>`

## On signed URLs

- Upload: presigned POST (not PUT); enforce size via S3 POST policy `content-length-range`

## On S3 SPA bucket

- No public access; only CloudFront via Origin Access Control (OAC)

## On the SPA (UX and behavior)

- Support Firefox, Edge, and other modern browsers with WebCrypto and enough memory for the max file size
- Show expiry and limits clearly (e.g. “File expires in 24h”, “Max upload 100 MB”)
- Handle errors with clear, user-facing messages (expired link, invalid fragment, upload/download failure) without leaking internal details

## Security headers (static site)

- Where the SPA is served (e.g. CloudFront response headers): Content-Security-Policy (CSP), X-Frame-Options, X-Content-Type-Options, and a minimal CSP so the demo is presentable and secure.

---

## Notes

- Rate limits on API Gateway
- CORS restricted to minimum required (e.g. CloudFront origin only)
- Lambdas validate all inputs from the SPA
- Geoblocking (e.g. WAF whitelist for Nordic countries or block list for specific regions)
- Budget notifications (e.g. SNS when cost exceeds a threshold; no kill switch—notification can remind to run unpublish)
- Cost: may fit free tier for light use; a few dollars is acceptable
- CloudWatch logging (Lambda logs); log groups can be removed on teardown so the demo stays ephemeral
- Optional: short cache TTL for the static site in CloudFront (invalidation on publish remains the main way to see updates)
- WebCrypto (AES-GCM 256) for encryption
- UUID v4 for object IDs to avoid guessable IDs
- README: document why Terraform state is local and why there is no remote backend or state locking; include an architecture diagram when the flow is stable
- URL fragments are never logged; avoid logging object IDs or other data that could tie requests to users
- Files are not streamed; upload is a single chunk. Max size 100 MB so they fit in browser memory (can be reduced if desired)
- CloudFront: route unknown paths to index.html for SPA fragment routing
