/**
 * Landing page. Static (no providers) so it can be prerendered.
 */

import { Link } from 'react-router-dom'
import { Seo } from '../components/Seo'
import { Wordmark } from '../components/shell/Masthead'
import { PostureBadge, RiskLabel } from '../components/pqc/meta'
import type { Posture, Risk } from '../domain/pqc'
import { seo } from '../seo'

const LEDGER: { host: string; group: string; posture: Posture; risk: Risk; status: string }[] = [
  { host: 'legacy-pay.northwind.test:443', group: 'RSA key transport, TLS 1.0', posture: 'legacy', risk: 'critical', status: 'Open' },
  { host: 'vpn.northwind.test:443', group: 'secp256r1, TLS 1.2', posture: 'classical', risk: 'high', status: 'In progress' },
  { host: 'mail.northwind.test:993', group: 'x25519, TLS 1.3', posture: 'classical', risk: 'medium', status: 'Open' },
  { host: 'api.northwind.test:443', group: 'X25519MLKEM768', posture: 'hybrid', risk: 'low', status: 'Fixed' },
  { host: 'auth.northwind.test:443', group: 'X25519MLKEM768', posture: 'hybrid', risk: 'low', status: 'Fixed' },
]

export default function Landing() {
  return (
    <>
      <Seo {...seo} path="/" />
      <div data-testid="static-landing" className="min-h-screen bg-background text-foreground">
        <header className="border-b border-foreground">
          <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4 md:px-8">
            <Wordmark />
            <Link to="/home" className="text-sm font-semibold underline underline-offset-4 hover:text-ink-red">
              Open the ledger
            </Link>
          </div>
        </header>

        <main className="mx-auto max-w-6xl px-4 md:px-8">
          <section className="grid grid-cols-1 gap-10 py-14 md:py-20 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-start">
            <div>
              <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-muted-foreground">
                TLS key exchange, audited
              </p>
              <h1 className="mt-3 font-serif text-[44px] font-semibold leading-[1.05] tracking-tight md:text-[56px]">
                Recorded today, <span className="italic text-ink-red">read later.</span>
              </h1>
              <p className="mt-5 max-w-md text-[17px] leading-relaxed text-muted-foreground">
                Anyone storing your encrypted traffic now can open it once quantum computers break classical key
                exchange. PQC-Guard reads your handshake logs and tells your team which endpoints are exposed, and what
                to change on each.
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-3">
                <Link to="/home" className="bg-foreground px-5 py-2.5 text-sm font-semibold text-background hover:bg-ink-red">
                  Sign in and load the sample
                </Link>
                <span className="text-xs text-muted-foreground">Suricata EVE JSON or CSV. Nothing to install.</span>
              </div>
            </div>

            <figure aria-label="Example findings ledger" className="min-w-0 border border-foreground bg-card">
              <div className="flex items-baseline justify-between border-b border-foreground px-4 py-2">
                <span className="font-mono text-[11px] uppercase tracking-[0.16em]">Findings · northwind.test</span>
                <span className="font-mono text-[11px] text-muted-foreground">rescan 2 of 2</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-[13px]">
                  <tbody>
                    {LEDGER.map((r) => (
                      <tr key={r.host} className="border-b border-border last:border-b-0">
                        <td className="px-4 py-2.5">
                          <span className="block whitespace-nowrap font-mono">{r.host}</span>
                          <span className="block text-xs text-muted-foreground">{r.group}</span>
                        </td>
                        <td className="whitespace-nowrap px-2 py-2.5">
                          <PostureBadge posture={r.posture} />
                        </td>
                        <td className="hidden px-2 py-2.5 sm:table-cell">
                          <RiskLabel risk={r.risk} />
                        </td>
                        <td
                          className={`whitespace-nowrap px-4 py-2.5 text-right text-xs ${r.status === 'Fixed' ? 'text-muted-foreground line-through decoration-ink-red' : ''}`}
                        >
                          {r.status}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <figcaption className="border-t border-foreground px-4 py-2 text-xs text-muted-foreground">
                Two endpoints moved to hybrid ML-KEM since the last scan. The rescan closed them on its own.
              </figcaption>
            </figure>
          </section>

          <section className="grid gap-x-12 gap-y-8 border-t border-foreground py-12 md:grid-cols-[12rem_1fr]">
            <h2 className="font-mono text-[11px] uppercase tracking-[0.18em] text-muted-foreground">How it works</h2>
            <ol className="max-w-2xl space-y-6 font-serif text-[17px] leading-relaxed">
              <li>
                <strong className="font-semibold">Upload a log.</strong> EVE JSON from your sensors, or a CSV from the
                bundled openssl script. The raw file goes to your private storage; teammates only see the verdicts.
              </li>
              <li>
                <strong className="font-semibold">A background job classifies every endpoint</strong> as post-quantum,
                hybrid, classical or legacy, and everyone watches the progress live.
              </li>
              <li>
                <strong className="font-semibold">Work the ledger together.</strong> Assign owners, accept risk with a
                note. The next scan closes what was really fixed and reopens anything that slipped back.
              </li>
              <li>
                <strong className="font-semibold">Ask the analyst.</strong> It answers from your findings and from NIST
                FIPS 203 to 205 and IR 8547, and cites the endpoint or document behind every claim.
              </li>
            </ol>
          </section>
        </main>

        <footer className="border-t border-border">
          <div className="mx-auto max-w-6xl px-4 py-5 text-xs text-muted-foreground md:px-8">
            Runs on DeepSpace. Sample data uses fictional *.northwind.test hosts.
          </div>
        </footer>
      </div>
    </>
  )
}
