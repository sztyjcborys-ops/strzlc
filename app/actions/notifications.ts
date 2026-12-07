'use server'

import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { sendPushToTeam } from '@/lib/push-send'

const VENUE_LABEL: Record<string, string> = { sala: 'Sala', bar: 'Bar' }
const MAX_EVENT_AGE_MS = 5 * 60 * 1000

function formatDate(iso: string) {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString('pl-PL', { day: 'numeric', month: 'long', year: 'numeric' })
}

function formatPLN(value: number) {
  return new Intl.NumberFormat('pl-PL', { style: 'currency', currency: 'PLN', maximumFractionDigits: 0 }).format(value)
}

interface EventRow {
  id: string
  title: string
  event_date: string
  venue: string
  guest_name: string
  status: string
  paid_in_full: boolean
  deposit: number | string | null
  created_by: string | null
  created_at: string
}

async function loadEventForUser(eventId: string) {
  if (typeof eventId !== 'string' || eventId.length > 64) return null
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return null
  // Reading through the user's session enforces RLS: only team members can see events.
  const { data: event } = await supabase
    .from('events')
    .select('id, title, event_date, venue, guest_name, status, paid_in_full, deposit, created_by, created_at')
    .eq('id', eventId)
    .maybeSingle<EventRow>()
  if (!event) return null
  return { user, event }
}

async function sendToTeam(senderId: string, title: string, body: string, data: Record<string, string>) {
  const { data: author } = await createAdminClient().from('profiles').select('display_name').eq('id', senderId).maybeSingle()
  const who = author?.display_name ?? 'Ktoś'
  await sendPushToTeam({ excludeUserId: senderId, title, body: body.replace('{who}', who), data })
}

async function settingEnabled(column: 'notify_new' | 'notify_payment') {
  const { data } = await createAdminClient().from('app_settings').select(column).eq('id', 1).maybeSingle()
  return !data || (data as Record<string, boolean>)[column] !== false
}

export async function notifyNewEventAction(eventId: string): Promise<void> {
  const ctx = await loadEventForUser(eventId)
  if (!ctx) return
  const { user, event } = ctx
  // Only the creator of a freshly inserted event can trigger its notification.
  if (event.created_by !== user.id) return
  if (Date.now() - new Date(event.created_at).getTime() > MAX_EVENT_AGE_MS) return
  if (!(await settingEnabled('notify_new'))) return

  await sendToTeam(
    user.id,
    'Nowa impreza w kalendarzu',
    `${event.title} · ${VENUE_LABEL[event.venue] ?? event.venue} · ${formatDate(event.event_date)}\nDodał(a): {who}`,
    { eventId: event.id, date: event.event_date, type: 'event_created' },
  )
}

export async function notifyDepositPaidAction(eventId: string): Promise<void> {
  const ctx = await loadEventForUser(eventId)
  if (!ctx) return
  const { user, event } = ctx
  // Only send once the booking is actually confirmed in the database.
  if (event.status !== 'approved') return
  if (!(await settingEnabled('notify_payment'))) return

  const deposit = event.deposit == null ? null : Number(event.deposit)
  const what = event.paid_in_full ? 'Opłacone w całości' : deposit ? `Zaliczka ${formatPLN(deposit)}` : 'Zaliczka wpłacona'
  await sendToTeam(
    user.id,
    event.paid_in_full ? 'Impreza opłacona' : 'Wpłacono zaliczkę',
    `${event.guest_name || event.title} · ${VENUE_LABEL[event.venue] ?? event.venue} · ${formatDate(event.event_date)}\n${what} · zaznaczył(a): {who}`,
    { eventId: event.id, date: event.event_date, type: 'deposit_paid' },
  )
}
