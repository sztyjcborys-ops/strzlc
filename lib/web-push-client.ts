import { getVapidPublicKeyAction, saveWebPushSubscriptionAction } from '@/app/actions/web-push'

let publicKeyPromise: Promise<string | null> | null = null
export function getVapidPublicKey() {
  publicKeyPromise ??= getVapidPublicKeyAction().then((key) => {
    if (!key) publicKeyPromise = null
    return key
  })
  return publicKeyPromise
}

export function urlBase64ToUint8Array(base64: string) {
  const padded = (base64 + '='.repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/')
  return Uint8Array.from(atob(padded), (c) => c.charCodeAt(0))
}

function sameKey(a: ArrayBuffer | null | undefined, b: Uint8Array) {
  if (!a) return false
  const left = new Uint8Array(a)
  return left.length === b.length && left.every((v, i) => v === b[i])
}

export function pushSupported() {
  return typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
}

export async function getRegistration() {
  return (await navigator.serviceWorker.getRegistration('/sw.js')) ?? navigator.serviceWorker.register('/sw.js')
}

/**
 * Returns a subscription bound to the current VAPID key. Subscriptions created with an older
 * key are rejected by push services, so they are replaced transparently.
 */
export async function ensureSubscription(reg: ServiceWorkerRegistration, create: boolean) {
  const publicKey = await getVapidPublicKey()
  if (!publicKey) return null
  const key = urlBase64ToUint8Array(publicKey)
  let sub = await reg.pushManager.getSubscription()
  if (sub && !sameKey(sub.options.applicationServerKey, key)) {
    await sub.unsubscribe().catch(() => {})
    sub = null
    create = true
  }
  if (!sub && create) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key })
  return sub
}

/** Runs on every app start so devices that granted permission stay subscribed with the current key. */
export async function syncWebPushSubscription() {
  if (!pushSupported() || Notification.permission !== 'granted') return
  const reg = await getRegistration()
  await navigator.serviceWorker.ready
  // Permission granted means the user opted in; (re)subscribe so the device is linked to the current key and account.
  const sub = await ensureSubscription(reg, true)
  if (sub) await saveWebPushSubscriptionAction(sub.toJSON())
}
