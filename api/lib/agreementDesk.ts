import { getDocusignConfig } from "./env.js"
import { getAccessToken } from "./docusignAuth.js"

/**
 * Read-only client for the Docusign Agreement Desk API (Early Access).
 * Base path: {apiBaseUrl}/v1/accounts/{accountId}/...
 *
 * Required OAuth scopes (in addition to signature/impersonation):
 *   tickets_read             — request statuses, types, fields, requests, documents
 *   search_read              — list / search requests
 *   public_dms_document_read — create requests, upload documents
 *
 * The account must also have the Agreement Desk API EA enabled.
 */

export class AgreementDeskError extends Error {
  status: number
  body: string
  constructor(status: number, path: string, body: string, correlationId?: string | null) {
    super(
      `Agreement Desk API request failed (${status}) for ${path}` +
        (correlationId ? ` [x-ds-correlation-id: ${correlationId}]` : "") +
        `: ${body}`
    )
    this.status = status
    this.body = body
  }
}

async function agreementDeskGet(accountId: string, path: string) {
  const config = getDocusignConfig()
  const token = await getAccessToken()
  const fullPath = `/v1/accounts/${accountId}${path}`

  const response = await fetch(`${config.apiBaseUrl}${fullPath}`, {
    method: "GET",
    headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
  })

  const text = await response.text()
  if (!response.ok) {
    throw new AgreementDeskError(
      response.status,
      fullPath,
      text,
      response.headers.get("x-ds-correlation-id")
    )
  }
  return text ? JSON.parse(text) : null
}

export function listRequestTypes(accountId: string) {
  return agreementDeskGet(accountId, "/request-types")
}

export function listRequestTypeFields(accountId: string, requestTypeId: string) {
  return agreementDeskGet(
    accountId,
    `/request-types/${encodeURIComponent(requestTypeId)}/fields`
  )
}

export function listRequestStatuses(accountId: string) {
  return agreementDeskGet(accountId, "/request-statuses")
}

export function listRequests(accountId: string) {
  return agreementDeskGet(accountId, "/requests")
}

export function getRequest(accountId: string, requestId: string) {
  return agreementDeskGet(accountId, `/requests/${encodeURIComponent(requestId)}`)
}

export function listRequestDocuments(accountId: string, requestId: string) {
  return agreementDeskGet(
    accountId,
    `/requests/${encodeURIComponent(requestId)}/documents`
  )
}

/**
 * GET {authServer}/oauth/userinfo — shows which accounts (and their GUIDs)
 * the impersonated user belongs to. Scopes are not returned here; verify them
 * with an actual Agreement Desk call.
 */
export async function getUserInfo() {
  const config = getDocusignConfig()
  const token = await getAccessToken()
  const response = await fetch(`${config.authServer}/oauth/userinfo`, {
    headers: { Authorization: `Bearer ${token}` },
  })
  const text = await response.text()
  if (!response.ok) {
    throw new AgreementDeskError(response.status, "/oauth/userinfo", text)
  }
  return JSON.parse(text) as {
    sub: string
    accounts: Array<{
      account_id: string
      account_name: string
      is_default: boolean
      base_uri: string
    }>
  }
}
