/**
 * Signed-in app frame: masthead on top, page in the middle, analyst panel on
 * the right. Pages under (app)/ get the auth and realtime data providers.
 */

import { Suspense, useCallback, useEffect, useState, type ReactNode } from 'react'
import { Outlet } from 'react-router-dom'
import { DeepSpaceAuthProvider, useAuthStatus } from 'deepspace'
import { RecordProvider, RecordScope, AgentTools } from 'deepspace'
import { Masthead } from '../../components/shell/Masthead'
import { ChatDock } from '../../components/shell/ChatDock'
import { useToast } from '@/components/ui'
import { APP_DISPLAY_NAME, SCOPE_ID } from '../../constants'
import { schemas } from '../../schemas'

const ANALYST_KEY = 'analyst-open'

export default function AppLayout() {
  const [analystOpen, setAnalystOpen] = useState(false)
  useEffect(() => {
    try {
      if (localStorage.getItem(ANALYST_KEY) === 'open' && window.matchMedia('(min-width: 900px)').matches) setAnalystOpen(true)
    } catch {
      /* storage unavailable */
    }
  }, [])
  const toggleAnalyst = useCallback(() => {
    setAnalystOpen((prev) => {
      try {
        localStorage.setItem(ANALYST_KEY, prev ? 'closed' : 'open')
      } catch {
        /* storage unavailable */
      }
      return !prev
    })
  }, [])
  const closeAnalyst = useCallback(() => {
    setAnalystOpen(false)
    try {
      localStorage.setItem(ANALYST_KEY, 'closed')
    } catch {
      /* storage unavailable */
    }
  }, [])

  return (
    <DeepSpaceAuthProvider>
      <title>{APP_DISPLAY_NAME}</title>
      <AuthBoot>
        <div className="flex h-screen flex-col overflow-hidden bg-background">
          <Masthead analystOpen={analystOpen} onToggleAnalyst={toggleAnalyst} />
          <div className="flex min-h-0 flex-1">
            <main className="min-h-0 min-w-0 flex-1 overflow-y-auto">
              <Suspense fallback={<div className="p-6 text-sm text-muted-foreground">Loading…</div>}>
                <Outlet />
              </Suspense>
            </main>
            <ChatDock open={analystOpen} onClose={closeAnalyst} />
          </div>
        </div>
      </AuthBoot>
    </DeepSpaceAuthProvider>
  )
}

/**
 * Waits for auth to resolve, then mounts the data layer. Distinct from the SDK's `AuthGate`.
 *
 * While the initial session check is in flight, renders a fixed full-viewport
 * panel in the theme background — visually identical to the pre-JS page
 * (index.html primes <html> with the same color), so a cold load shows a
 * steady theme-colored screen until the shell appears. No spinner text: the
 * check is one round-trip, and in-flow placeholders read as a layout jump.
 */
function AuthBoot({ children }: { children: ReactNode }) {
  const { isLoaded } = useAuthStatus()
  // Record writes (`create`/`put`/`remove`) are fire-and-forget — they resolve
  // before the server answers, so a denied or invalid write only surfaces
  // through onWriteError. Route rejections to toasts so they're never a
  // silent no-op. Keep this wiring when customizing the layout.
  const { error, warning } = useToast()

  if (!isLoaded) {
    return <div aria-busy="true" className="fixed inset-0 bg-background" />
  }

  return (
    <RecordProvider
      allowAnonymous
      onWriteError={(e) =>
        e.kind === 'permission' ? warning(e.title, e.detail) : error(e.title, e.detail)
      }
    >
      <RecordScope roomId={SCOPE_ID} schemas={schemas}>
        <AgentTools />
        {children}
      </RecordScope>
    </RecordProvider>
  )
}
