'use client'

import { AlertTriangle, ChevronRight, Phone } from 'lucide-react'
import { VENUE_META, type CalendarEvent } from '@/lib/store'
import { diffDays, formatShort } from '@/lib/date'
import { formatPLN } from '@/lib/money'
import { cn } from '@/lib/utils'

function whenLabel(n: number) {
  if (n === 0) return 'dziś'
  if (n === 1) return 'jutro'
  if (n === 2) return 'pojutrze'
  return `za ${n} dni`
}

export function AttentionPanel({
  events,
  today,
  days,
  onPick,
  onOpenSettings,
}: {
  events: CalendarEvent[]
  today: string
  days: number
  onPick: (iso: string) => void
  onOpenSettings: () => void
}) {
  if (events.length === 0) return null

  return (
    <section
      aria-labelledby="attention-title"
      className="mt-6 overflow-hidden rounded-xl border border-pending/40 bg-card shadow-xs"
    >
      <div className="flex items-center gap-3 border-b border-pending/20 bg-pending-soft px-4 py-3">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-pending text-white">
          <AlertTriangle className="size-4" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <h2 id="attention-title" className="text-sm font-semibold text-pending-fg">
            Wymaga uwagi
            <span className="ml-1.5 tabular-nums">· {events.length}</span>
          </h2>
          <p className="text-xs text-pending-fg/80">
            Brak zaliczki, a impreza w ciągu {days === 1 ? '1 dnia' : `${days} dni`}
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenSettings}
          className="shrink-0 rounded-md px-2 py-1 text-xs font-medium text-pending-fg underline-offset-2 hover:underline"
        >
          Zmień próg
        </button>
      </div>
      <ul className="divide-y divide-border">
        {events.map((e) => {
          const n = diffDays(today, e.date)
          return (
            <li key={e.id} className="flex items-center gap-3 px-4 py-2.5">
              <button type="button" onClick={() => onPick(e.date)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                <span className="flex w-16 shrink-0 flex-col">
                  <span className="text-sm font-medium tabular-nums">{formatShort(e.date)}</span>
                  <span
                    className={cn(
                      'text-xs font-medium',
                      n <= 2 ? 'text-destructive' : 'text-pending-fg',
                    )}
                  >
                    {whenLabel(n)}
                  </span>
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{e.client || e.title}</span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {e.title} · {VENUE_META[e.venue].short}
                    {e.deposit ? ` · zaliczka ${formatPLN(e.deposit)}` : ''}
                  </span>
                </span>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              </button>
              {e.phone && (
                <a
                  href={`tel:${e.phone.replace(/\s/g, '')}`}
                  aria-label={`Zadzwoń do ${e.client || e.title}`}
                  className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-foreground transition hover:bg-accent"
                >
                  <Phone className="size-3.5" aria-hidden />
                </a>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
