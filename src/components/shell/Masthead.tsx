import { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { AuthOverlay, signOut, useAuthProfileReady } from 'deepspace'
import type { Role } from '../../constants'
import { nav } from '../../nav'
import { cn } from '../../lib/utils'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '../ui'

export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={cn('font-serif text-[19px] font-semibold tracking-tight text-foreground', className)}>
      PQC<span className="text-ink-red">/</span>Guard
    </span>
  )
}

interface MastheadProps {
  analystOpen: boolean
  onToggleAnalyst: () => void
}

export function Masthead({ analystOpen, onToggleAnalyst }: MastheadProps) {
  const { isLoaded, isSignedIn, user, userLoading } = useAuthProfileReady({ requireUser: true })
  const location = useLocation()
  const [showAuth, setShowAuth] = useState(false)
  const profileReady = !isSignedIn || (!userLoading && !!user)
  const role = (user?.role ?? 'anonymous') as Role | 'anonymous'

  const items = nav.filter((item) => {
    if (item.devOnly && !import.meta.env.DEV) return false
    if (!item.roles) return true
    if (!profileReady) return false
    return role === 'admin' || item.roles.includes(role as Role)
  })

  return (
    <header className="flex-none border-b border-foreground bg-background">
      <div className="flex h-14 items-center gap-6 px-4 md:px-6">
        <Link to="/" aria-label="PQC/Guard home" className="shrink-0">
          <Wordmark />
        </Link>

        <nav data-testid="app-navigation" className="flex min-w-0 flex-1 items-center gap-5 overflow-x-auto">
          {items.map((item) => {
            const active = location.pathname.startsWith(item.path)
            return (
              <Link
                key={item.path}
                to={item.path}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'whitespace-nowrap border-b-2 py-1 text-sm transition-colors',
                  active
                    ? 'border-ink-red font-semibold text-foreground'
                    : 'border-transparent text-muted-foreground hover:text-foreground',
                )}
              >
                {item.label}
              </Link>
            )
          })}
        </nav>

        <div className="flex shrink-0 items-center gap-3">
          <button
            type="button"
            onClick={onToggleAnalyst}
            aria-expanded={analystOpen}
            className={cn(
              'border px-3 py-1.5 font-mono text-xs uppercase tracking-wider transition-colors',
              analystOpen
                ? 'border-foreground bg-foreground text-background'
                : 'border-foreground text-foreground hover:bg-foreground hover:text-background',
            )}
          >
            Analyst
          </button>

          {!isLoaded ? null : isSignedIn && user && profileReady ? (
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <button aria-label="Account menu" className="max-w-[10rem] truncate text-sm text-foreground underline-offset-4 hover:underline">
                    <span data-testid="nav-user-name">{user.name || user.email}</span>
                  </button>
                }
              />
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuLabel>
                  <div className="truncate font-medium text-foreground">{user.name || 'Signed in'}</div>
                  <div data-testid="nav-user-email" className="truncate text-xs font-normal text-muted-foreground">
                    {user.email}
                  </div>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => signOut()}>Sign out</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : !isSignedIn ? (
            <button
              type="button"
              data-testid="nav-sign-in-button"
              onClick={() => setShowAuth(true)}
              className="text-sm font-semibold text-foreground underline underline-offset-4"
            >
              Sign in
            </button>
          ) : null}
        </div>
      </div>
      {showAuth && <AuthOverlay onClose={() => setShowAuth(false)} />}
    </header>
  )
}
