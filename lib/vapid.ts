import 'server-only'
import * as webpush from 'web-push'
import { createAdminClient } from '@/lib/supabase/admin'

interface VapidKeys {
  publicKey: string
  privateKey: string
}

let cached: Promise<VapidKeys | null> | null = null

async function loadOrCreate(): Promise<VapidKeys | null> {
  const admin = createAdminClient()
  const read = () => admin.from('web_push_vapid').select('public_key, private_key').eq('id', 1).maybeSingle()

  const { data, error } = await read()
  if (error) {
    console.error('Loading VAPID keys failed:', error.message)
    return null
  }
  if (data) return { publicKey: data.public_key, privateKey: data.private_key }

  // First run: generate a pair once and store it. ignoreDuplicates keeps concurrent first requests consistent.
  const generated = webpush.generateVAPIDKeys()
  await admin
    .from('web_push_vapid')
    .upsert({ id: 1, public_key: generated.publicKey, private_key: generated.privateKey }, { onConflict: 'id', ignoreDuplicates: true })
  const { data: stored } = await read()
  return stored ? { publicKey: stored.public_key, privateKey: stored.private_key } : null
}

/** VAPID keys are managed automatically in the database, so no env configuration is needed. */
export function getVapidKeys() {
  cached ??= loadOrCreate().then((keys) => {
    if (!keys) cached = null
    return keys
  })
  return cached
}
