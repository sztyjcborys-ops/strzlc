import { timingSafeEqual } from 'node:crypto'
import { createAdminClient } from '@/lib/supabase/admin'
import { sendPushToTeam } from '@/lib/push-send'

export const dynamic = 'force-dynamic'

function authorized(request: Request) {
  const secret = process.env.CRON_SECRET
  if (!secret) return false
  const expected = Buffer.from(`Bearer ${secret}`)
  const actual = Buffer.from(request.headers.get('authorization') ?? '')
  return actual.length === expected.length && timingSafeEqual(actual, expected)
}

function todayInWarsaw() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Warsaw' }).format(new Date())
}

function addDaysISO(iso: string, n: number) {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10)
}

function formatDate(iso: string) {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString('pl-PL', { day: 'numeric', month: 'long' })
}

function bookingsLabel(n: number) {
  if (n === 1) return '1 rezerwacja'
  const lastTwo = n % 100
  const last = n % 10
  if (last >= 2 && last <= 4 && (lastTwo < 12 || lastTwo > 14)) return `${n} rezerwacje`
  return `${n} rezerwacji`
}

export async function GET(request: Request) {
  if (!authorized(request)) return new Response('Unauthorized', { status: 401 })

  const admin = createAdminClient()
  const { data: settings } = await admin
    .from('app_settings')
    .select('notify_payment, unpaid_remind_days')
    .eq('id', 1)
    .maybeSingle()
  if (settings?.notify_payment === false) return Response.json({ sent: false, reason: 'disabled' })

  // One reminder per booking: only bookings whose event falls exactly `days` from today.
  const days = settings?.unpaid_remind_days ?? 7
  const target = addDaysISO(todayInWarsaw(), days)
  const { data: events, error } = await admin
    .from('events')
    .select('id, title, guest_name, event_date')
    .eq('status', 'pending')
    .eq('event_date', target)
  if (error) return Response.json({ error: error.message }, { status: 500 })
  if (!events?.length) return Response.json({ sent: 0 })

  const when = `${formatDate(target)} (za ${days} ${days === 1 ? 'dzień' : 'dni'})`
  if (events.length === 1) {
    const e = events[0]
    await sendPushToTeam({
      title: 'Brak zaliczki',
      body: `${e.guest_name || e.title} · ${when}\nRezerwacja wciąż wstępna`,
      data: { type: 'unpaid_reminder', eventId: e.id, date: target },
    })
  } else {
    await sendPushToTeam({
      title: 'Brak zaliczki',
      body: `${bookingsLabel(events.length)} bez zaliczki · ${when}\n${events.map((e) => e.guest_name || e.title).join(', ')}`,
      data: { type: 'unpaid_reminder', date: target },
    })
  }
  return Response.json({ sent: events.length })
}
