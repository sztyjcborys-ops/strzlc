'use client'

import { ChevronRight, Phone } from 'lucide-react'
import { VENUE_META, type CalendarEvent } from '@/lib/store'
import { formatShort } from '@/lib/date'
import { formatPLN } from '@/lib/money'

export function PendingList({ events, onPick }: { events: CalendarEvent[]; onPick: (iso: string) => void }) {
  return (
    <section
      id="pending-list"
      aria-label="Rezerwacje wstępne bez zaliczki"
      className="mt-3 overflow-hidden rounded-xl border border-pending/30 bg-card shadow-xs"
    >
      <div className="flex items-center justify-between gap-2 border-b border-pending/20 bg-pending-soft px-4 py-2.5">
        <h2 className="text-sm font-semibold text-pending-fg">Nie wpłacili jeszcze zaliczki</h2>
        <span className="text-xs font-medium tabular-nums text-pending-fg">{events.length}</span>
      </div>
      {events.length === 0 ? (
        <p className="px-4 py-4 text-sm text-muted-foreground">Wszyscy klienci wpłacili zaliczkę.</p>
      ) : (
        <ul className="divide-y divide-border">
          {events.map((e) => (
            <li key={e.id} className="flex items-center gap-3 px-4 py-2.5">
              <button
                type="button"
                onClick={() => onPick(e.date)}
                className="flex min-w-0 flex-1 items-center gap-3 text-left"
              >
                <span className="w-16 shrink-0 text-sm font-medium tabular-nums">{formatShort(e.date)}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{e.client}</span>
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
                  aria-label={`Zadzwoń do ${e.client}`}
                  className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-foreground transition hover:bg-accent"
                >
                  <Phone className="size-3.5" aria-hidden />
                </a>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
