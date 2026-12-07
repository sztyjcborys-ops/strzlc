'use client'

import { useEffect } from 'react'
import '@/lib/install-prompt'
import { syncWebPushSubscription } from '@/lib/web-push-client'

export function PwaRegister() {
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return
    navigator.serviceWorker
      .register('/sw.js')
      .then(() => syncWebPushSubscription())
      .catch(() => {})
  }, [])
  return null
}
