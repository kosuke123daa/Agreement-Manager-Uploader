import { useCallback, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Progress } from "@/components/ui/progress"
import { FileText, Loader2, UploadCloud, CheckCircle2, XCircle, ListChecks, Inbox } from "lucide-react"

type UploadState = "idle" | "uploading" | "success" | "error"

// Agreement Desk API: RequestSummary (GET /v1/accounts/{accountId}/requests)
interface DeskRequestSummary {
  id?: string
  title?: string
  friendly_id?: string | null
  status?: { id?: string; name?: string; state?: string }
  request_type_name?: string | null
  due_date?: string | null
  document_count?: number
  approval_count?: number
  last_activity_at?: string | null
  metadata?: { created_at?: string | null }
}

interface AgreementListItem {
  id: string
  title?: string
  type?: string
  status?: string
  file_name?: string
  source_name?: string
  source_id?: string
  metadata?: {
    created_at?: string
  }
}

function ConsentHelp({ onOpen }: { onOpen: () => void }) {
  return (
    <div className="col-start-2 mt-2 space-y-2 text-xs text-foreground">
      <p>
        DocuSignの「許可」がまだです。下のボタンで同意画面を開き、DocuSign
        にログインして「許可（Allow）」を押してください。許可するとこのアプリに戻ってくるので、もう一度取得してください。
      </p>
      <p className="text-muted-foreground">
        「redirect URI is not registered」と出る場合は、DocuSignの Apps and Keys →
        このIntegration Key → Redirect URIs に、/api/docusign/consent-url を開いて表示される
        <code className="mx-1 font-mono text-foreground">redirectUri</code>
        の値をそのまま追加してください。
      </p>
      <Button size="sm" onClick={onOpen}>
        同意画面を開く
      </Button>
    </div>
  )
}

function App() {
  const [file, setFile] = useState<File | null>(null)
  const [state, setState] = useState<UploadState>("idle")
  const [progress, setProgress] = useState(0)
  const [message, setMessage] = useState<string | null>(null)
  const [jobId, setJobId] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  // Optional Salesforce link applied at upload time via linked_data metadata.
  const [sfObjectName, setSfObjectName] = useState("Opportunity")
  const [sfRecordId, setSfRecordId] = useState("")

  const [agreements, setAgreements] = useState<AgreementListItem[] | null>(null)
  const [agreementsLoading, setAgreementsLoading] = useState(false)
  const [agreementsError, setAgreementsError] = useState<string | null>(null)

  const [inspectingId, setInspectingId] = useState<string | null>(null)

  const [deskAccountId, setDeskAccountId] = useState("")
  const [deskRequests, setDeskRequests] = useState<DeskRequestSummary[] | null>(null)
  const [deskLoading, setDeskLoading] = useState(false)
  const [deskError, setDeskError] = useState<string | null>(null)
  const [inspectResult, setInspectResult] = useState<string | null>(null)
  const [inspectError, setInspectError] = useState<string | null>(null)

  const handleFile = useCallback((selected: File | null) => {
    setState("idle")
    setMessage(null)
    setJobId(null)
    if (selected && selected.type !== "application/pdf") {
      setMessage("PDFファイルのみアップロードできます。")
      setFile(null)
      return
    }
    setFile(selected)
  }, [])

  const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    handleFile(event.dataTransfer.files[0] ?? null)
  }

  const handleUpload = async () => {
    if (!file) return
    setState("uploading")
    setProgress(15)
    setMessage(null)

    try {
      setProgress(40)
      const headers: Record<string, string> = {
        "Content-Type": file.type || "application/pdf",
        // HTTP headers must be ISO-8859-1; percent-encode to safely carry
        // non-ASCII filenames (e.g. Japanese), decoded server-side.
        "X-Filename": encodeURIComponent(file.name),
      }
      // If a Salesforce record was specified, attach it as linked_data so the
      // document is associated with that record at ingest time.
      if (sfRecordId.trim() && sfObjectName.trim()) {
        headers["X-Linked-Data"] = encodeURIComponent(
          JSON.stringify([
            {
              application_name: "Salesforce",
              object_name: sfObjectName.trim(),
              record_id: sfRecordId.trim(),
            },
          ])
        )
      }
      const response = await fetch("/api/docusign/upload", {
        method: "POST",
        headers,
        body: file,
      })

      setProgress(80)
      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.detail || data.error || "アップロードに失敗しました。")
      }

      setProgress(100)
      setJobId(data.jobId)
      setState("success")
      setMessage("Agreement Manager への取り込みジョブを送信しました。")
    } catch (error) {
      setState("error")
      setMessage(error instanceof Error ? error.message : String(error))
    }
  }

  const handleFetchAgreements = async () => {
    setAgreementsLoading(true)
    setAgreementsError(null)
    try {
      const response = await fetch("/api/docusign/agreements")
      const data = await response.json()
      if (!response.ok) {
        throw new Error(data.detail || data.error || "一覧の取得に失敗しました。")
      }
      setAgreements(data.data ?? [])
    } catch (error) {
      setAgreementsError(error instanceof Error ? error.message : String(error))
      setAgreements(null)
    } finally {
      setAgreementsLoading(false)
    }
  }

  const openConsentPage = async () => {
    // Open the tab synchronously so the browser doesn't block it as a popup.
    const tab = window.open("", "_blank")
    try {
      const response = await fetch("/api/docusign/consent-url")
      const data = await response.json()
      if (!response.ok || !data.consentUrl) {
        throw new Error(data.error || "同意URLの取得に失敗しました。")
      }
      if (tab) tab.location.href = data.consentUrl
      else window.location.href = data.consentUrl
    } catch (error) {
      tab?.close()
      alert(error instanceof Error ? error.message : String(error))
    }
  }

  const handleFetchDeskRequests = async () => {
    setDeskLoading(true)
    setDeskError(null)
    try {
      const params = new URLSearchParams({ resource: "requests" })
      if (deskAccountId.trim()) params.set("accountId", deskAccountId.trim())
      const response = await fetch(`/api/docusign/agreement-desk?${params}`)
      const data = await response.json()
      if (!response.ok) {
        throw new Error(data.detail || data.error || "リクエスト一覧の取得に失敗しました。")
      }
      setDeskRequests(data.data?.requests ?? [])
    } catch (error) {
      setDeskError(error instanceof Error ? error.message : String(error))
      setDeskRequests(null)
    } finally {
      setDeskLoading(false)
    }
  }

  const handleInspectAgreement = async (agreementId: string) => {
    if (inspectingId === agreementId) {
      setInspectingId(null)
      return
    }
    setInspectingId(agreementId)
    setInspectResult(null)
    setInspectError(null)
    try {
      const response = await fetch(
        `/api/docusign/agreement?id=${encodeURIComponent(agreementId)}`
      )
      const data = await response.json()
      if (!response.ok) {
        throw new Error(data.detail || data.error || "取得に失敗しました。")
      }
      setInspectResult(JSON.stringify(data, null, 2))
    } catch (error) {
      setInspectError(error instanceof Error ? error.message : String(error))
    }
  }

  const reset = () => {
    setFile(null)
    setState("idle")
    setProgress(0)
    setMessage(null)
    setJobId(null)
    if (inputRef.current) inputRef.current.value = ""
  }

  return (
    <div className="min-h-screen flex flex-col items-center justify-center gap-6 bg-muted/30 p-6">
      <Card className="w-full max-w-lg">
        <CardHeader>
          <CardTitle>Agreement Manager アップロード</CardTitle>
          <CardDescription>
            PDFをDocusign Agreement Managerに取り込みます。
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div
            onDrop={handleDrop}
            onDragOver={(e) => e.preventDefault()}
            onClick={() => inputRef.current?.click()}
            className="flex flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed border-border p-10 text-center cursor-pointer hover:border-primary/50 transition-colors"
          >
            <input
              ref={inputRef}
              type="file"
              accept="application/pdf"
              className="hidden"
              onChange={(e) => handleFile(e.target.files?.[0] ?? null)}
            />
            {file ? (
              <>
                <FileText className="size-8 text-primary" />
                <p className="text-sm font-medium">{file.name}</p>
                <p className="text-xs text-muted-foreground">
                  {(file.size / 1024 / 1024).toFixed(2)} MB
                </p>
              </>
            ) : (
              <>
                <UploadCloud className="size-8 text-muted-foreground" />
                <p className="text-sm">
                  クリックまたはドラッグ＆ドロップでPDFを選択
                </p>
              </>
            )}
          </div>

          <div className="space-y-2">
            <p className="text-xs text-muted-foreground">
              Salesforceレコードとひも付け（任意・linked_dataとして取り込み時に付与）
            </p>
            <div className="flex gap-2">
              <input
                type="text"
                value={sfObjectName}
                onChange={(e) => setSfObjectName(e.target.value)}
                placeholder="オブジェクト名 (例: Opportunity)"
                className="w-1/3 rounded-md border px-3 py-2 text-sm"
              />
              <input
                type="text"
                value={sfRecordId}
                onChange={(e) => setSfRecordId(e.target.value)}
                placeholder="レコードID (例: 006al00000PmxicAAB)"
                className="flex-1 rounded-md border px-3 py-2 text-sm font-mono"
              />
            </div>
          </div>

          {state === "uploading" && <Progress value={progress} />}

          {state === "success" && (
            <Alert>
              <CheckCircle2 />
              <AlertTitle>送信完了</AlertTitle>
              <AlertDescription>
                {message}
                {jobId && (
                  <Badge variant="secondary" className="mt-1">
                    Job ID: {jobId}
                  </Badge>
                )}
              </AlertDescription>
            </Alert>
          )}

          {state === "error" && (
            <Alert variant="destructive">
              <XCircle />
              <AlertTitle>エラー</AlertTitle>
              <AlertDescription>{message}</AlertDescription>
            </Alert>
          )}

          {state === "idle" && message && (
            <Alert variant="destructive">
              <XCircle />
              <AlertDescription>{message}</AlertDescription>
            </Alert>
          )}
        </CardContent>
        <CardFooter className="flex gap-2">
          <Button
            onClick={handleUpload}
            disabled={!file || state === "uploading"}
            className="flex-1"
          >
            {state === "uploading" ? (
              <>
                <Loader2 className="animate-spin" /> アップロード中…
              </>
            ) : (
              "アップロード"
            )}
          </Button>
          {(file || state !== "idle") && (
            <Button variant="outline" onClick={reset}>
              リセット
            </Button>
          )}
        </CardFooter>
      </Card>

      <Card className="w-full max-w-lg">
        <CardHeader>
          <CardTitle>最新の契約書一覧</CardTitle>
          <CardDescription>
            Agreement Managerに保存されている契約書を作成日の新しい順に10件取得します（GET動作確認用）。
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {agreementsError && (
            <Alert variant="destructive">
              <XCircle />
              <AlertTitle>エラー</AlertTitle>
              <AlertDescription className="break-all">{agreementsError}</AlertDescription>
              {agreementsError.includes("consent_required") && (
                <ConsentHelp onOpen={openConsentPage} />
              )}
            </Alert>
          )}

          {agreements && agreements.length === 0 && !agreementsError && (
            <p className="text-sm text-muted-foreground">
              契約書が見つかりませんでした。
            </p>
          )}

          {agreements && agreements.length > 0 && (
            <ul className="space-y-2">
              {agreements.map((agreement) => (
                <li key={agreement.id} className="rounded-md border p-3 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-medium truncate">
                        {agreement.title || agreement.file_name || agreement.id}
                      </p>
                      <p className="text-xs text-muted-foreground font-mono truncate">
                        {agreement.id}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {agreement.metadata?.created_at ?? "作成日不明"}
                      </p>
                      {(agreement.source_name || agreement.source_id) && (
                        <p className="text-xs text-primary font-mono truncate">
                          🔗 {agreement.source_name}: {agreement.source_id}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {agreement.status && (
                        <Badge variant="secondary">{agreement.status}</Badge>
                      )}
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleInspectAgreement(agreement.id)}
                      >
                        {inspectingId === agreement.id ? "閉じる" : "紐付け確認"}
                      </Button>
                    </div>
                  </div>

                  {inspectingId === agreement.id && (
                    <div className="mt-2 border-t pt-2">
                      {inspectError && (
                        <p className="text-xs text-destructive break-all">
                          {inspectError}
                        </p>
                      )}
                      {inspectResult && (
                        <pre className="whitespace-pre-wrap break-all text-xs">
                          {inspectResult}
                        </pre>
                      )}
                      {!inspectResult && !inspectError && (
                        <p className="text-xs text-muted-foreground">取得中…</p>
                      )}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
        <CardFooter>
          <Button
            onClick={handleFetchAgreements}
            disabled={agreementsLoading}
            variant="outline"
            className="w-full"
          >
            {agreementsLoading ? (
              <>
                <Loader2 className="animate-spin" /> 取得中…
              </>
            ) : (
              <>
                <ListChecks /> 最新10件を取得
              </>
            )}
          </Button>
        </CardFooter>
      </Card>
      <Card className="w-full max-w-lg">
        <CardHeader>
          <CardTitle>Agreement Desk リクエスト一覧</CardTitle>
          <CardDescription>
            Agreement Desk API（EA）の GET /requests でリクエスト一覧を取得します。
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-1">
            <label htmlFor="desk-account-id" className="text-sm font-medium">
              API Account ID（GUID・空欄なら DOCUSIGN_ACCOUNT_ID）
            </label>
            <input
              id="desk-account-id"
              value={deskAccountId}
              onChange={(e) => setDeskAccountId(e.target.value)}
              placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
              className="w-full rounded-md border px-3 py-2 text-sm font-mono"
            />
          </div>

          {deskError && (
            <Alert variant="destructive">
              <XCircle />
              <AlertTitle>エラー</AlertTitle>
              <AlertDescription className="break-all">{deskError}</AlertDescription>
              {deskError.includes("consent_required") && (
                <ConsentHelp onOpen={openConsentPage} />
              )}
            </Alert>
          )}

          {deskRequests && deskRequests.length === 0 && !deskError && (
            <p className="text-sm text-muted-foreground">
              リクエストが見つかりませんでした。
            </p>
          )}

          {deskRequests && deskRequests.length > 0 && (
            <ul className="space-y-2">
              {deskRequests.map((request, i) => (
                <li key={request.id ?? i} className="rounded-md border p-3 text-sm">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-medium truncate">
                        {request.friendly_id && (
                          <span className="mr-1 text-muted-foreground">
                            {request.friendly_id}
                          </span>
                        )}
                        {request.title || request.id}
                      </p>
                      {request.request_type_name && (
                        <p className="text-xs text-muted-foreground">
                          種別: {request.request_type_name}
                        </p>
                      )}
                      <p className="text-xs text-muted-foreground">
                        作成: {request.metadata?.created_at ?? "不明"}
                        {request.due_date && ` ／ 期日: ${request.due_date}`}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        文書 {request.document_count ?? 0} 件 ／ 承認 {request.approval_count ?? 0} 件
                      </p>
                      <p className="text-xs text-muted-foreground font-mono truncate">
                        {request.id}
                      </p>
                    </div>
                    {request.status?.name && (
                      <Badge variant="secondary" className="shrink-0">
                        {request.status.name}
                      </Badge>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
        <CardFooter>
          <Button
            onClick={handleFetchDeskRequests}
            disabled={deskLoading}
            variant="outline"
            className="w-full"
          >
            {deskLoading ? (
              <>
                <Loader2 className="animate-spin" /> 取得中…
              </>
            ) : (
              <>
                <Inbox /> リクエスト一覧を取得
              </>
            )}
          </Button>
        </CardFooter>
      </Card>
    </div>
  )
}

export default App
