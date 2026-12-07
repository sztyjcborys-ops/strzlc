import * as webpush from 'web-push'
import { createAdminClient } from '@/lib/supabase/admin'
import { getVapidKeys } from '@/lib/vapid'

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send'

interface PushMessage {
  excludeUserId?: string | null
  title: string
  body: string
  data: Record<string, string>
}

interface WebSubscriptionRow {
  endpoint: string
  p256dh: string
  auth: string
}

// Apple's push service rejects "localhost" and other non-public subjects with BadJwtToken.
function vapidSubject() {
  const explicit = process.env.VAPID_SUBJECT?.trim()
  if (explicit && /^(mailto:|https:\/\/)/.test(explicit)) return explicit
  const host = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim()
  if (host && !host.startsWith('localhost')) return `https://${host.replace(/^https?:\/\//, '')}`
  return 'mailto:powiadomienia@karczmastrzelec.pl'
}

let vapidReady = false
async function ensureVapid() {
  if (vapidReady) return true
  const keys = await getVapidKeys()
  if (!keys) {
    console.error('Web push disabled: VAPID keys unavailable')
    return false
  }
  try {
    webpush.setVapidDetails(vapidSubject(), keys.publicKey, keys.privateKey)
    vapidReady = true
  } catch (err) {
    console.error('Web push disabled: invalid VAPID keys:', (err as Error).message)
  }
  return vapidReady
}

async function sendExpo(msg: PushMessage) {
  let query = createAdminClient().from('push_notification_devices').select('expo_push_token').eq('notify_event_created', true)
  if (msg.excludeUserId) query = query.neq('user_id', msg.excludeUserId)
  const { data: devices, error } = await query
  if (error) return console.error('Loading Expo devices failed:', error.message)
  if (!devices?.length) return

  const messages = devices.map((d) => ({ to: d.expo_push_token, sound: 'default', title: msg.title, body: msg.body, data: msg.data }))
  for (let i = 0; i < messages.length; i += 100) {
    const res = await fetch(EXPO_PUSH_URL, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify(messages.slice(i, i + 100)),
    })
    if (!res.ok) console.error('Expo push failed:', res.status, await res.text())
  }
}

async function sendWeb(msg: PushMessage) {
  if (!(await ensureVapid())) return
  const admin = createAdminClient()
  let query = admin.from('web_push_subscriptions').select('endpoint, p256dh, auth')
  if (msg.excludeUserId) query = query.neq('user_id', msg.excludeUserId)
  const { data: subs, error } = await query.returns<WebSubscriptionRow[]>()
  if (error) return console.error('Loading web push subscriptions failed:', error.message)
  if (!subs?.length) return

  const payload = JSON.stringify({ title: msg.title, body: msg.body, data: msg.data })
  const expired: string[] = []
  await Promise.all(
    subs.map(async (s) => {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 60 * 60 * 24 })
      } catch (err) {
        const { statusCode: status, body } = err as { statusCode?: number; body?: string }
        if (status === 404 || status === 410) expired.push(s.endpoint)
        else console.error('Web push failed:', status ?? err, body ?? '', new URL(s.endpoint).host)
      }
    }),
  )
  if (expired.length) await admin.from('web_push_subscriptions').delete().in('endpoint', expired)
}

export async function sendPushToTeam(msg: PushMessage) {
  await Promise.all([sendExpo(msg), sendWeb(msg)])
}
