/**
 * The analyst panel: docked to the right on desktop, a full-height sheet on
 * mobile. The panel stays mounted while closed so an in-flight answer is not
 * aborted when someone hides it. Only one ChatPanel is ever mounted.
 */

import { useEffect, useState } from 'react'
import { useAuth, AuthOverlay } from 'deepspace'
import { ChatPanel } from '../chat/ChatPanel'
import { cn } from '../../lib/utils'

const PANEL_WIDTH = 380

function useIsDesktop(): boolean {
  const [isDesktop, setIsDesktop] = useState<boolean>(() =>
    typeof window === 'undefined' ? true : window.matchMedia('(min-width: 900px)').matches,
  )
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 900px)')
    const onChange = (e: MediaQueryListEvent) => setIsDesktop(e.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])
  return isDesktop
}

export function ChatDock({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { isSignedIn, userId } = useAuth()
  const isDesktop = useIsDesktop()
  const [chatId, setChatId] = useState<string | null>(null)
  const [showAuth, setShowAuth] = useState(false)

  // A chat id must not survive an account switch.
  useEffect(() => {
    setChatId(null)
  }, [userId])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isDesktop) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, isDesktop, onClose])

  const panel = (
    <div className="flex h-full min-h-0 flex-col bg-card">
      <div className="flex h-11 flex-none items-center justify-between border-b border-border px-4">
        <span className="font-mono text-xs uppercase tracking-wider text-foreground">Analyst</span>
        <div className="flex items-center gap-4 text-xs">
          {isSignedIn && userId && (
            <button type="button" onClick={() => setChatId(null)} className="text-muted-foreground hover:text-foreground">
              New thread
            </button>
          )}
          <button type="button" onClick={onClose} className="text-muted-foreground hover:text-foreground">
            Close
          </button>
        </div>
      </div>
      {isSignedIn && userId ? (
        <ChatPanel
          chatId={chatId}
          userId={userId}
          onChatCreated={setChatId}
          className="min-h-0 flex-1 !bg-transparent"
          compact
        />
      ) : (
        <div className="flex flex-1 flex-col items-start justify-center gap-3 px-6">
          <p className="text-sm text-muted-foreground">Sign in to ask the analyst about your findings.</p>
          <button type="button" onClick={() => setShowAuth(true)} className="text-sm font-semibold underline underline-offset-4">
            Sign in
          </button>
        </div>
      )}
    </div>
  )

  return (
    <>
      {isDesktop ? (
        <aside
          aria-label="Analyst"
          inert={!open}
          style={{ width: open ? PANEL_WIDTH : 0 }}
          className={cn('relative h-full shrink-0 overflow-hidden transition-[width] duration-150 ease-out', open && 'border-l border-foreground')}
        >
          <div className="absolute inset-y-0 right-0" style={{ width: PANEL_WIDTH }}>
            {panel}
          </div>
        </aside>
      ) : (
        <div
          inert={!open}
          role="dialog"
          aria-modal="true"
          aria-label="Analyst"
          className={cn('fixed inset-0 z-[75]', !open && 'pointer-events-none opacity-0')}
        >
          {open && <div className="absolute inset-0 bg-foreground/30" onClick={onClose} aria-hidden />}
          <div className="absolute inset-y-0 right-0 w-[min(420px,100vw)] border-l border-foreground">{panel}</div>
        </div>
      )}
      {showAuth && <AuthOverlay onClose={() => setShowAuth(false)} />}
    </>
  )
}
