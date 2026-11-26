> ## ▶ [WATCH THE DEMO VIDEO (79 s)](docs/demo.mp4)
> **Live app: [pqc-guard.app.space](https://pqc-guard.app.space)**

<p align="center">
  <a href="docs/demo.mp4"><img src="docs/demo-poster.png" alt="PQC-Guard demo video: click to play" width="820"></a><br>
  <a href="docs/demo.mp4"><b>▶ Click to play the demo</b></a>: upload a log, live classification, team triage, rescan, cited analyst answers
</p>

# PQC-Guard

A team workspace for post-quantum readiness of TLS endpoints, built on [DeepSpace](https://docs.deep.space).

Upload TLS handshake logs (Suricata EVE JSON or a CSV from the bundled scan script). A background job classifies every endpoint's key exchange as **post-quantum**, **hybrid ML-KEM**, **classical**, **legacy** or **unknown**, and merges the results into one shared, live findings board. The team triages on that board: owner, status, notes. An AI analyst answers questions using the team's findings and a small library of NIST/IETF guidance, and cites both.

## Why the key exchange decides urgency

"Harvest now, decrypt later": traffic recorded today can be decrypted once a quantum computer breaks the classical key exchange (x25519, P-256, RSA key transport). Certificate signatures only need replacing *before* that day. So findings are ranked by key exchange. A TLS 1.3 server on x25519 is a configuration change (enable `X25519MLKEM768`); a TLS 1.2-only server has to upgrade the protocol first.

## How it uses DeepSpace

| Primitive | Where | Why |
|---|---|---|
| RecordRoom collections + RBAC | `src/schemas/*` | `findings` are written only by the job (`create: false`); members can edit only `status`, `assigneeId`, `note` (`writableFields`). `uniqueOn: ['endpointKey']` makes "one row per endpoint" a server-side invariant. `scans` keeps job-computed fields out of client reach. `activity` is append-only. |
| Real-time sync | every page | A scan finishing or a teammate triaging updates every open dashboard; no refresh, no polling. |
| File storage (R2) | `UploadPanel.tsx`, `jobs.ts` | Raw logs go to the uploader's *private* folder (`scope: 'self'`). Teammates see the derived findings, never the raw network log. |
| Background jobs | `src/jobs.ts` | Parsing and classification run in `JobRoom` with live progress for the whole team, cancel/retry, and idempotent upserts, so a retried job is safe. |
| Managed knowledge (AI Search) | `src/server/guidance.ts` | The analyst's reference library is indexed in the app's knowledge base and searched with hybrid retrieval. |
| Cron | `src/cron.ts` | Hourly idempotent sync of the guidance library, so a fresh deploy heals itself. |
| AI chat + agent tools | `src/ai/tools.ts` | Purpose-built tools (`posture_overview`, `list_findings`, `get_finding`, `search_guidance`, `update_finding_triage`) that run as the calling user, so RBAC still applies. The same tools are also reachable over MCP via `deepspace agent tools`. |
| Presence | `findings.tsx`, `home.tsx` | Shows who is online and who is looking at the same endpoint, so two people don't fix the same thing. |
| Server action | `src/actions/index.ts` | Admin-only "check and sync now" for the guidance library. |

**Integrations left out on purpose:** web search (the analyst should answer from vetted guidance, not the open web), email/Slack alerts (useful, but they add noise without changing the core loop), payments (not a product), and live packet capture (Workers can't sniff a network; ingestion is by upload, see tradeoffs).

## Try it

1. Sign in, go to **Overview**, click **Sample Suricata log**. Watch the progress bar, then the findings board fills.
2. Open **Findings**, assign an owner, mark something *In progress*.
3. Click **Sample rescan (CSV)**: endpoints the team was working on that now negotiate `X25519MLKEM768` move to *Fixed*; `cdn.northwind.test` regresses and is reopened.
4. Ask the analyst: "What should we fix first, and why?" or "What does NIST say about 2030?"

## Real data

- **Suricata:** stock EVE `tls` events log version and SNI but not the negotiated group, so such endpoints show as *unknown* (or *inferred hybrid* if `client_hello_len` is present). A PQC-aware parser can add `tls.named_group`, `tls.cipher_suite`, `tls.sigalg`, `tls.client_hello_len`.
- **Active scan:** `./scripts/pqc-scan.sh hosts.txt > scan.csv` (needs OpenSSL 3.5+), then upload the CSV.

## Develop

```sh
npm install
npx deepspace auth login
npx deepspace dev start        # local dev server
npm run validate               # tsc + unit tests (classifier, parser, reconcile)
npx deepspace deploy           # ship to <name>.app.space
```

Domain logic (`src/domain/`) is pure TypeScript with unit tests: `pqc.ts` (classification rules, IANA group codes), `parse.ts` (EVE/CSV parsing, per-endpoint aggregation), `reconcile.ts` (how rescans interact with human triage).
