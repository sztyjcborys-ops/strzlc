'use server'

import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { getVapidKeys } from '@/lib/vapid'

interface SubscriptionInput {
  endpoint?: unknown
  keys?: { p256dh?: unknown; auth?: unknown }
}

const KEY_PATTERN = /^[A-Za-z0-9_-]{8,200}$/

function parse(input: SubscriptionInput) {
  const { endpoint, keys } = input ?? {}
  if (typeof endpoint !== 'string' || endpoint.length > 1000) return null
  try {
    if (new URL(endpoint).protocol !== 'https:') return null
  } catch {
    return null
  }
  if (typeof keys?.p256dh !== 'string' || !KEY_PATTERN.test(keys.p256dh)) return null
  if (typeof keys?.auth !== 'string' || !KEY_PATTERN.test(keys.auth)) return null
  return { endpoint, p256dh: keys.p256dh, auth: keys.auth }
}

async function currentUserId() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  return user?.id ?? null
}

export async function getVapidPublicKeyAction(): Promise<string | null> {
  if (!(await currentUserId())) return null
  return (await getVapidKeys())?.publicKey ?? null
}

export async function saveWebPushSubscriptionAction(input: SubscriptionInput): Promise<{ ok: boolean }> {
  const userId = await currentUserId()
  const sub = parse(input)
  if (!userId || !sub) return { ok: false }
  const { error } = await createAdminClient()
    .from('web_push_subscriptions')
    .upsert({ ...sub, user_id: userId, updated_at: new Date().toISOString() }, { onConflict: 'endpoint' })
  if (error) console.error('Saving web push subscription failed:', error.message)
  return { ok: !error }
}

export async function removeWebPushSubscriptionAction(input: SubscriptionInput): Promise<void> {
  const userId = await currentUserId()
  const sub = parse(input)
  if (!userId || !sub) return
  await createAdminClient().from('web_push_subscriptions').delete().eq('endpoint', sub.endpoint).eq('user_id', userId)
}
