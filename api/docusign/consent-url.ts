import type { VercelRequest, VercelResponse } from "@vercel/node"
import { getDocusignConfig } from "../lib/env.js"

/**
 * Returns the one-time individual consent URL that must be visited (logged
 * in as the user identified by DOCUSIGN_USER_ID) before JWT Grant token
 * requests will succeed. Visit the returned URL once in a browser, log in,
 * and click "Allow" — after that, JWT Grant works without further consent
 * until scopes change.
 */
export default function handler(req: VercelRequest, res: VercelResponse) {
  const config = getDocusignConfig()
  // The redirect URI must exactly match one registered on the Integration
  // Key (Apps and Keys → Redirect URIs). Default: this app's own top page,
  // so after clicking Allow the user lands back in the app. Prefer the
  // project's stable production domain (Vercel system env var) over the
  // request host, which may be a per-deployment URL that changes every deploy.
  const host =
    process.env.VERCEL_PROJECT_PRODUCTION_URL ||
    req.headers["x-forwarded-host"] ||
    req.headers.host
  const redirectUri =
    (req.query.redirectUri as string) ||
    process.env.DOCUSIGN_REDIRECT_URI ||
    `https://${host}/`

  const url = new URL("/oauth/auth", config.authServer)
  url.searchParams.set("response_type", "code")
  url.searchParams.set("scope", config.scopes)
  url.searchParams.set("client_id", config.integrationKey)
  url.searchParams.set("redirect_uri", redirectUri)

  res.status(200).json({ consentUrl: url.toString(), redirectUri })
}
