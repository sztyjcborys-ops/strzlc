'use client'

import { useId, useState } from 'react'
import { AlertTriangle, ArrowRight } from 'lucide-react'
import { VENUE_META, useStore, type CalendarEvent, type EventInput } from '@/lib/store'
import { formatPLN } from '@/lib/money'
import { FieldLabel, Sheet, inputClass, primaryButtonClass, secondaryButtonClass } from './sheet'
import { StatusCards } from './status'
import { VenuePicker } from './venue'

interface Props {
  open: boolean
  onClose: () => void
  defaultDate: string
  editing: CalendarEvent | null
}

export function EventFormSheet({ open, onClose, defaultDate, editing }: Props) {
  if (!open) return null
  return (
    <EventForm
      key={editing?.id ?? defaultDate}
      defaultDate={defaultDate}
      editing={editing}
      onDone={onClose}
    />
  )
}

function FormSection({ step, title, children }: { step: number; title: string; children: React.ReactNode }) {
  return (
    <fieldset className="flex flex-col gap-4">
      <legend className="mb-3 flex items-center gap-2.5 text-sm font-semibold">
        <span className="flex size-5 items-center justify-center rounded-full bg-foreground text-[11px] font-semibold text-background tabular-nums">
          {step}
        </span>
        {title}
      </legend>
      {children}
    </fieldset>
  )
}

const parseAmount = (v: string) => (v === '' ? null : Math.max(0, Number(v)))

function EventForm({
  defaultDate,
  editing,
  onDone,
}: {
  defaultDate: string
  editing: CalendarEvent | null
  onDone: () => void
}) {
  const formId = useId()
  const { addEvent, updateEvent, events } = useStore()
  const [saving, setSaving] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [form, setForm] = useState<EventInput>(() =>
    editing
      ? {
          venue: editing.venue,
          price: editing.price,
          deposit: editing.deposit,
          title: editing.title,
          client: editing.client,
          phone: editing.phone,
          guests: editing.guests,
          date: editing.date,
          status: editing.status,
          note: editing.note,
        }
      : {
          venue: 'sala',
          price: null,
          deposit: null,
          title: '',
          client: '',
          phone: '',
          guests: null,
          date: defaultDate,
          status: 'wstepna',
          note: '',
        },
  )

  const set = <K extends keyof EventInput>(key: K, value: EventInput[K]) => {
    if (key === 'date' || key === 'venue') setSubmitError(null)
    setForm((f) => ({ ...f, [key]: value }))
  }

  const conflicts = events.filter((e) => e.date === form.date && e.venue === form.venue && e.id !== editing?.id)

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (saving || conflicts.length > 0) return
    setSaving(true)
    setSubmitError(null)
    const payload = { ...form, title: form.title.trim(), client: form.client.trim() }
    const res = editing ? await updateEvent(editing.id, payload) : await addEvent(payload)
    setSaving(false)
    if (res.ok) {
      onDone()
    } else {
      setSubmitError(res.error)
    }
  }

  const remaining =
    form.price != null
      ? Math.max(0, form.price - (form.status === 'oplacone' ? form.price : form.status === 'zaliczka' ? (form.deposit ?? 0) : 0))
      : null

  return (
    <Sheet
      open
      onClose={onDone}
      eyebrow={editing ? 'Edycja rezerwacji' : 'Nowa rezerwacja'}
      title={editing ? 'Edytuj imprezę' : 'Dodaj imprezę'}
      footer={
        <div className="flex flex-col gap-2">
          {submitError && (
            <p className="text-xs font-medium text-destructive">{submitError}</p>
          )}
          <div className="grid grid-cols-[auto_1fr] gap-2.5 sm:flex sm:justify-end">
            <button type="button" onClick={onDone} disabled={saving} className={`${secondaryButtonClass} h-12 px-5 text-base sm:h-10 sm:px-4 sm:text-sm`}>
              Anuluj
            </button>
            <button
              type="submit"
              form={formId}
              disabled={saving || conflicts.length > 0}
              className={`${primaryButtonClass} h-12 text-base sm:h-10 sm:text-sm`}
            >
              {saving ? 'Zapisywanie…' : editing ? 'Zapisz zmiany' : 'Zapisz imprezę'}
              {!saving && <ArrowRight className="size-4" aria-hidden />}
            </button>
          </div>
        </div>
      }
    >
      <form id={formId} onSubmit={onSubmit} className="flex flex-col gap-8">
      <FormSection step={1} title="Miejsce i termin">
        <VenuePicker value={form.venue} onChange={(v) => set('venue', v)} />

        <div className="grid grid-cols-2 gap-3">
          <div className="col-span-2 sm:col-span-1">
            <FieldLabel htmlFor="ev-date">Data imprezy</FieldLabel>
            <input
              id="ev-date"
              type="date"
              required
              value={form.date}
              onChange={(e) => set('date', e.target.value)}
              className={inputClass}
            />
          </div>
          <div className="col-span-2 sm:col-span-1">
            <div>
              <FieldLabel htmlFor="ev-guests">Goście</FieldLabel>
              <input
                id="ev-guests"
                type="number"
                min={1}
                inputMode="numeric"
                value={form.guests ?? ''}
                onChange={(e) => set('guests', e.target.value ? Number(e.target.value) : null)}
                placeholder="0"
                className={inputClass}
              />
            </div>
          </div>
        </div>

        {conflicts.length > 0 && (
          <p className="flex items-start gap-2.5 rounded-lg border border-destructive/25 bg-destructive/5 px-3 py-2.5 text-sm leading-relaxed text-destructive">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span>
              {VENUE_META[form.venue].busy}:{' '}
              <strong className="font-semibold">{conflicts.map((c) => c.title).join(', ')}</strong>
            </span>
          </p>
        )}
      </FormSection>

      <FormSection step={2} title="Szczegóły imprezy">
        <div>
          <FieldLabel htmlFor="ev-title">Nazwa imprezy</FieldLabel>
          <input
            id="ev-title"
            required
            value={form.title}
            onChange={(e) => set('title', e.target.value)}
            placeholder="np. Wesele, Komunia, Urodziny"
            className={inputClass}
          />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <FieldLabel htmlFor="ev-client">Klient</FieldLabel>
            <input
              id="ev-client"
              required
              value={form.client}
              onChange={(e) => set('client', e.target.value)}
              placeholder="Imię i nazwisko"
              className={inputClass}
            />
          </div>
          <div>
            <FieldLabel htmlFor="ev-phone">
              Telefon <span className="font-normal text-muted-foreground">· opcjonalnie</span>
            </FieldLabel>
            <input
              id="ev-phone"
              type="tel"
              value={form.phone}
              onChange={(e) => set('phone', e.target.value)}
              placeholder="600 000 000"
              className={inputClass}
            />
          </div>
        </div>
        <div>
          <FieldLabel htmlFor="ev-note">
            Notatka <span className="font-normal text-muted-foreground">· opcjonalnie</span>
          </FieldLabel>
          <textarea
            id="ev-note"
            rows={3}
            value={form.note}
            onChange={(e) => set('note', e.target.value)}
            placeholder="Menu, dekoracje, dodatkowe ustalenia…"
            className={`${inputClass} resize-none`}
          />
        </div>
      </FormSection>

      <FormSection step={3} title="Płatność">
        <StatusCards value={form.status} onChange={(s) => set('status', s)} />

        <div className="grid grid-cols-2 gap-3">
          <div>
            <FieldLabel htmlFor="ev-price">Wartość imprezy</FieldLabel>
            <div className="relative">
              <input
                id="ev-price"
                type="number"
                min={0}
                step={50}
                inputMode="numeric"
                value={form.price ?? ''}
                onChange={(e) => set('price', parseAmount(e.target.value))}
                placeholder="0"
                className={`${inputClass} pr-9 tabular-nums`}
              />
              <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-muted-foreground">
                zł
              </span>
            </div>
          </div>
          <div>
            <FieldLabel htmlFor="ev-deposit">Kwota zaliczki</FieldLabel>
            <div className="relative">
              <input
                id="ev-deposit"
                type="number"
                min={0}
                step={50}
                inputMode="numeric"
                value={form.deposit ?? ''}
                onChange={(e) => set('deposit', parseAmount(e.target.value))}
                placeholder="0"
                className={`${inputClass} pr-9 tabular-nums`}
              />
              <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-muted-foreground">
                zł
              </span>
            </div>
          </div>
        </div>

        {remaining !== null && (
          <div className="flex items-center justify-between rounded-lg bg-muted/60 px-3 py-2.5 text-sm">
            <span className="text-muted-foreground">Pozostało do zapłaty</span>
            <span className="font-semibold tabular-nums">{formatPLN(remaining)}</span>
          </div>
        )}

      </FormSection>
      </form>
    </Sheet>
  )
}
