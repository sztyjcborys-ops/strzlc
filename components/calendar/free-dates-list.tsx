'use client'

import { useMemo, useState } from 'react'
import { Check, ChevronRight, Copy, Plus } from 'lucide-react'
import { VENUE_META, type CalendarEvent, type Closure, type Venue } from '@/lib/store'
import { MONTHS, MONTHS_GENITIVE, addDays, fromISO, weekdayIndex, WEEKDAYS, WEEKDAYS_LONG } from '@/lib/date'
import { cn } from '@/lib/utils'
import { VENUE_ORDER, VENUE_STYLES } from './venue'

export interface FreeDate {
  date: string
  venues: Venue[]
}

export function listFreeDates(
  events: CalendarEvent[],
  closureByDate: Map<string, Closure>,
  from: string,
  days: number,
  venues: Venue[],
  weekendsOnly: boolean,
): FreeDate[] {
  const booked = new Set(events.map((e) => `${e.date}|${e.venue}`))
  const result: FreeDate[] = []
  for (let i = 0; i < days; i++) {
    const date = addDays(from, i)
    if (closureByDate.has(date)) continue
    if (weekendsOnly && weekdayIndex(date) < 4) continue
    const free = venues.filter((v) => !booked.has(`${date}|${v}`))
    if (free.length) result.push({ date, venues: free })
  }
  return result
}

export function freeDatesToText(list: FreeDate[], showVenues: boolean): string {
  const lines = ['Wolne terminy:']
  let month = ''
  for (const f of list) {
    const key = f.date.slice(0, 7)
    const d = fromISO(f.date)
    if (key !== month) {
      month = key
      const name = MONTHS[d.getMonth()]
      lines.push('', `${name.charAt(0).toUpperCase()}${name.slice(1)} ${d.getFullYear()}:`)
    }
    const venues = showVenues ? ` (${f.venues.map((v) => VENUE_META[v].short).join(', ')})` : ''
    lines.push(`- ${WEEKDAYS_LONG[weekdayIndex(f.date)]} ${d.getDate()} ${MONTHS_GENITIVE[d.getMonth()]}${venues}`)
  }
  return lines.join('\n')
}

const RANGES = [
  { months: 1, label: '1 mies.' },
  { months: 3, label: '3 mies.' },
  { months: 6, label: '6 mies.' },
  { months: 12, label: '12 mies.' },
]

interface Props {
  events: CalendarEvent[]
  closureByDate: Map<string, Closure>
  today: string
  venueFilter: 'all' | Venue
  onPick: (iso: string) => void
  onAdd: (iso: string) => void
}

export function FreeDatesList({ events, closureByDate, today, venueFilter, onPick, onAdd }: Props) {
  const [months, setMonths] = useState(3)
  const [weekendsOnly, setWeekendsOnly] = useState(true)
  const venues = venueFilter === 'all' ? VENUE_ORDER : [venueFilter]

  const groups = useMemo(() => {
    const end = fromISO(today)
    end.setMonth(end.getMonth() + months)
    const days = Math.round((end.getTime() - fromISO(today).getTime()) / 86_400_000)
    const list = listFreeDates(events, closureByDate, today, days, venues, weekendsOnly)
    const byMonth = new Map<string, FreeDate[]>()
    for (const f of list) {
      const key = f.date.slice(0, 7)
      byMonth.set(key, [...(byMonth.get(key) ?? []), f])
    }
    return { list, total: list.length, months: [...byMonth.entries()] }
    // venues is derived from venueFilter
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [events, closureByDate, today, months, venueFilter, weekendsOnly])

  const [copied, setCopied] = useState<'ok' | 'error' | null>(null)
  const copyList = async () => {
    try {
      await navigator.clipboard.writeText(freeDatesToText(groups.list, venueFilter === 'all'))
      setCopied('ok')
    } catch {
      setCopied('error')
    }
    setTimeout(() => setCopied(null), 2000)
  }

  return (
    <section
      id="free-dates-list"
      aria-label="Wolne terminy"
      className="mt-3 overflow-hidden rounded-xl border border-paid/30 bg-card shadow-xs"
    >
      <div className="flex flex-wrap items-center gap-2 border-b border-paid/20 bg-paid-soft px-4 py-2.5">
        <h2 className="mr-auto text-sm font-semibold text-paid-fg">
          Wolne terminy
          {venueFilter !== 'all' && <span className="font-normal"> · {VENUE_META[venueFilter].short}</span>}
          <span className="ml-2 text-xs font-medium tabular-nums">{groups.total}</span>
        </h2>
        <div role="group" aria-label="Dni tygodnia" className="flex rounded-md bg-card/70 p-0.5 ring-1 ring-paid/20">
          {[
            { v: true, label: 'Pt–Nd' },
            { v: false, label: 'Wszystkie dni' },
          ].map((o) => (
            <button
              key={o.label}
              type="button"
              aria-pressed={weekendsOnly === o.v}
              onClick={() => setWeekendsOnly(o.v)}
              className={cn(
                'rounded px-2 py-0.5 text-xs font-medium transition',
                weekendsOnly === o.v ? 'bg-card text-foreground shadow-xs' : 'text-paid-fg/80 hover:text-paid-fg',
              )}
            >
              {o.label}
            </button>
          ))}
        </div>
        <label className="sr-only" htmlFor="free-range">
          Zakres
        </label>
        <select
          id="free-range"
          value={months}
          onChange={(e) => setMonths(Number(e.target.value))}
          className="h-7 rounded-md border-0 bg-card/70 px-2 text-xs font-medium text-foreground ring-1 ring-paid/20"
        >
          {RANGES.map((r) => (
            <option key={r.months} value={r.months}>
              {r.label}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={copyList}
          disabled={groups.total === 0}
          className="inline-flex h-7 items-center gap-1 rounded-md bg-card/70 px-2 text-xs font-medium text-foreground ring-1 ring-paid/20 transition hover:bg-card disabled:opacity-50"
        >
          {copied === 'ok' ? <Check className="size-3.5" aria-hidden /> : <Copy className="size-3.5" aria-hidden />}
          <span aria-live="polite">
            {copied === 'ok' ? 'Skopiowano' : copied === 'error' ? 'Nie udało się' : 'Kopiuj dla klienta'}
          </span>
        </button>
      </div>

      {groups.total === 0 ? (
        <p className="px-4 py-4 text-sm text-muted-foreground">Brak wolnych terminów w wybranym zakresie.</p>
      ) : (
        <div className="max-h-[420px] overflow-y-auto">
          {groups.months.map(([key, list]) => (
            <div key={key}>
              <h3 className="sticky top-0 z-10 bg-muted/95 px-4 py-1.5 text-xs font-semibold capitalize text-muted-foreground backdrop-blur">
                {MONTHS[fromISO(`${key}-01`).getMonth()]} {key.slice(0, 4)}
                <span className="ml-1.5 font-normal tabular-nums">· {list.length}</span>
              </h3>
              <ul className="divide-y divide-border">
                {list.map((f) => {
                  const wd = weekdayIndex(f.date)
                  return (
                    <li key={f.date} className="flex items-center gap-3 px-4 py-2">
                      <button
                        type="button"
                        onClick={() => onPick(f.date)}
                        className="flex min-w-0 flex-1 items-center gap-3 text-left"
                      >
                        <span className="flex w-16 shrink-0 items-baseline gap-1.5">
                          <span className="text-sm font-semibold tabular-nums">{fromISO(f.date).getDate()}</span>
                          <span className={cn('text-xs', wd >= 5 ? 'font-semibold text-primary' : 'text-muted-foreground')}>
                            {WEEKDAYS[wd]}
                          </span>
                        </span>
                        <span className="flex min-w-0 flex-1 flex-wrap gap-1.5">
                          {f.venues.map((v) => {
                            const Icon = VENUE_STYLES[v].icon
                            return (
                              <span
                                key={v}
                                className={cn(
                                  'inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium ring-1 ring-inset',
                                  VENUE_STYLES[v].badge,
                                )}
                              >
                                <Icon className="size-3" aria-hidden />
                                {VENUE_META[v].free}
                              </span>
                            )
                          })}
                        </span>
                        <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                      </button>
                      <button
                        type="button"
                        onClick={() => onAdd(f.date)}
                        aria-label={`Dodaj imprezę ${f.date}`}
                        className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-foreground transition hover:bg-accent"
                      >
                        <Plus className="size-3.5" aria-hidden />
                      </button>
                    </li>
                  )
                })}
              </ul>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}
