import type { VercelRequest, VercelResponse } from "@vercel/node"
import { getDocusignConfig } from "../lib/env.js"
import {
  AgreementDeskError,
  getRequest,
  getUserInfo,
  listRequestDocuments,
  listRequestStatuses,
  listRequestTypeFields,
  listRequestTypes,
  listRequests,
} from "../lib/agreementDesk.js"

/**
 * Read-only test endpoint for the Agreement Desk API (EA).
 *
 *   GET /api/docusign/agreement-desk?resource=<name>[&accountId=<GUID>][&id=<id>]
 *
 * resource:
 *   userinfo          — accounts the JWT user belongs to (find the account GUID)
 *   request-types     — GET /request-types
 *   request-type-fields (id=requestTypeId)
 *   request-statuses  — GET /request-statuses
 *   requests          — GET /requests
 *   request (id=requestId)
 *   request-documents (id=requestId)
 *
 * accountId defaults to DOCUSIGN_ACCOUNT_ID.
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "GET") {
    res.status(405).json({ error: "Method not allowed" })
    return
  }

  const resource = String(req.query.resource || "request-types")
  const id = req.query.id ? String(req.query.id) : ""
  const accountId = String(req.query.accountId || getDocusignConfig().accountId)

  if (!/^[0-9a-fA-F-]{36}$/.test(accountId)) {
    res.status(400).json({ error: "accountId must be an API Account ID (GUID)" })
    return
  }

  const needsId = ["request-type-fields", "request", "request-documents"]
  if (needsId.includes(resource) && !id) {
    res.status(400).json({ error: `resource=${resource} requires id` })
    return
  }

  try {
    let data: unknown
    switch (resource) {
      case "userinfo":
        data = await getUserInfo()
        break
      case "request-types":
        data = await listRequestTypes(accountId)
        break
      case "request-type-fields":
        data = await listRequestTypeFields(accountId, id)
        break
      case "request-statuses":
        data = await listRequestStatuses(accountId)
        break
      case "requests":
        data = await listRequests(accountId)
        break
      case "request":
        data = await getRequest(accountId, id)
        break
      case "request-documents":
        data = await listRequestDocuments(accountId, id)
        break
      default:
        res.status(400).json({ error: `Unknown resource: ${resource}` })
        return
    }
    res.status(200).json({ resource, accountId, data })
  } catch (error) {
    console.error("Agreement Desk call failed:", error)
    res.status(error instanceof AgreementDeskError ? error.status : 502).json({
      error: "Agreement Desk API call failed",
      resource,
      accountId,
      detail: error instanceof Error ? error.message : String(error),
    })
  }
}
