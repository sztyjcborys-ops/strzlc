'use client'

import { useState } from 'react'
import useSWR from 'swr'
import { ChevronDown, History } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { STATUS_META, VENUE_META, useStore, type EventStatus, type Venue } from '@/lib/store'
import { formatPLN } from '@/lib/money'
import { formatShort } from '@/lib/date'
import { cn } from '@/lib/utils'

type Pair = [unknown, unknown]

interface HistoryRow {
  id: number
  action: 'insert' | 'update' | 'delete'
  changes: Record<string, Pair>
  changed_by: string | null
  changed_at: string
}

const FIELD_LABELS: Record<string, string> = {
  title: 'Nazwa',
  event_date: 'Data',
  venue: 'Sala',
  guest_name: 'Klient',
  phone: 'Telefon',
  guests: 'Goście',
  price: 'Kwota',
  deposit: 'Zaliczka',
  notes: 'Notatka',
}

const timeFormat = new Intl.DateTimeFormat('pl-PL', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
})

function deriveStatus(status: unknown, paid: unknown): EventStatus | null {
  if (status == null) return null
  if (status === 'pending') return 'wstepna'
  return paid ? 'oplacone' : 'zaliczka'
}

function formatValue(field: string, v: unknown): string {
  if (v == null || v === '') return '—'
  if (field === 'price' || field === 'deposit') return formatPLN(Number(v))
  if (field === 'event_date') return formatShort(String(v))
  if (field === 'venue') return VENUE_META[v as Venue]?.short ?? String(v)
  if (field === 'guests') return `${v} os.`
  return String(v)
}

function describe(row: HistoryRow): string[] {
  if (row.action === 'insert') return ['Dodano rezerwację']
  if (row.action === 'delete') return ['Usunięto rezerwację']
  const lines: string[] = []
  const c = row.changes
  if (c.status || c.paid_in_full) {
    const before = deriveStatus(c.status?.[0], c.paid_in_full?.[0])
    const after = deriveStatus(c.status?.[1], c.paid_in_full?.[1])
    if (before !== after && after) {
      lines.push(`Status: ${before ? STATUS_META[before].short : '—'} → ${STATUS_META[after].short}`)
    }
  }
  for (const [field, label] of Object.entries(FIELD_LABELS)) {
    const pair = c[field]
    if (!pair) continue
    if (field === 'notes') {
      lines.push('Zmieniono notatkę')
      continue
    }
    lines.push(`${label}: ${formatValue(field, pair[0])} → ${formatValue(field, pair[1])}`)
  }
  return lines
}

async function fetchHistory(eventId: string): Promise<HistoryRow[]> {
  const { data, error } = await createClient()
    .from('event_history')
    .select('id, action, changes, changed_by, changed_at')
    .eq('event_id', eventId)
    .order('changed_at', { ascending: false })
    .limit(50)
  if (error) throw error
  return data as HistoryRow[]
}

export function EventHistory({ eventId, updatedKey }: { eventId: string; updatedKey: string }) {
  const [open, setOpen] = useState(false)
  const { memberName } = useStore()
  const { data, error, isLoading } = useSWR(open ? ['event-history', eventId, updatedKey] : null, () =>
    fetchHistory(eventId),
  )
  const panelId = `history-${eventId}`

  return (
    <div className="mt-3">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-controls={panelId}
        className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition hover:text-foreground"
      >
        <History className="size-3.5" aria-hidden />
        Historia zmian
        <ChevronDown className={cn('size-3.5 transition-transform', open && 'rotate-180')} aria-hidden />
      </button>

      {open && (
        <div id={panelId} className="mt-2 rounded-lg border border-border bg-muted/30 px-3 py-2">
          {isLoading ? (
            <p className="py-1 text-xs text-muted-foreground">Ładowanie…</p>
          ) : error ? (
            <p className="py-1 text-xs text-destructive">Nie udało się wczytać historii.</p>
          ) : !data?.length ? (
            <p className="py-1 text-xs leading-relaxed text-muted-foreground">
              Brak zapisanych zmian. Historia jest prowadzona od 7 grudnia 2026.
            </p>
          ) : (
            <ol className="divide-y divide-border">
              {data.map((row) => {
                const lines = describe(row)
                if (!lines.length) return null
                const who = memberName(row.changed_by)
                return (
                  <li key={row.id} className="flex flex-col gap-0.5 py-2 text-xs">
                    <span className="text-muted-foreground">
                      <time dateTime={row.changed_at} className="tabular-nums">
                        {timeFormat.format(new Date(row.changed_at))}
                      </time>
                      {who && (
                        <>
                          {' · '}
                          <span className="font-medium text-foreground">{who}</span>
                        </>
                      )}
                    </span>
                    {lines.map((l) => (
                      <span key={l} className="text-foreground">
                        {l}
                      </span>
                    ))}
                  </li>
                )
              })}
            </ol>
          )}
        </div>
      )}
    </div>
  )
}
