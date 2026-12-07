'use client'

import { useEffect, useState } from 'react'
import { Bell, BellOff, Check } from 'lucide-react'
import { removeWebPushSubscriptionAction, saveWebPushSubscriptionAction } from '@/app/actions/web-push'
import { ghostButtonClass, primaryButtonClass } from './sheet'
import { IosInstallSteps } from './ios-install-steps'
import { ensureSubscription, getRegistration, getVapidPublicKey } from '@/lib/web-push-client'

type Status = 'loading' | 'unsupported' | 'ios-install' | 'ios-old' | 'denied' | 'off' | 'on'


function isIos() {
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
}

function isStandalone() {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  )
}

function isIosStandaloneSafe() {
  return typeof window !== 'undefined' && isIos() && isStandalone()
}


export function WebPushRow() {
  const [status, setStatus] = useState<Status>('loading')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    async function detect(): Promise<Status> {
      if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
        if (isIos()) return isStandalone() ? 'ios-old' : 'ios-install'
        return 'unsupported'
      }
      if (!(await getVapidPublicKey())) return 'unsupported'
      if (Notification.permission === 'denied') return 'denied'
      const reg = await navigator.serviceWorker.getRegistration('/sw.js')
      if (!reg || Notification.permission !== 'granted') return 'off'
      const sub = await ensureSubscription(reg, false)
      if (!sub) return 'off'
      // Re-save so the server keeps the subscription linked to this account.
      const { ok } = await saveWebPushSubscriptionAction(sub.toJSON())
      return ok ? 'on' : 'off'
    }
    detect()
      .then((s) => !cancelled && setStatus(s))
      .catch(() => !cancelled && setStatus('off'))
    return () => {
      cancelled = true
    }
  }, [])

  async function enable() {
    setBusy(true)
    setError(null)
    try {
      const permission = await Notification.requestPermission()
      if (permission !== 'granted') {
        setStatus(permission === 'denied' ? 'denied' : 'off')
        return
      }
      const reg = await getRegistration()
      await navigator.serviceWorker.ready
      const sub = await ensureSubscription(reg, true)
      if (!sub) throw new Error('subscribe failed')
      const { ok } = await saveWebPushSubscriptionAction(sub.toJSON())
      if (!ok) throw new Error('save failed')
      setStatus('on')
    } catch {
      setError('Nie udało się włączyć powiadomień. Spróbuj ponownie.')
    } finally {
      setBusy(false)
    }
  }

  async function disable() {
    setBusy(true)
    setError(null)
    try {
      const reg = await navigator.serviceWorker.getRegistration('/sw.js')
      const sub = await reg?.pushManager.getSubscription()
      if (sub) {
        await removeWebPushSubscriptionAction(sub.toJSON())
        await sub.unsubscribe()
      }
      setStatus('off')
    } catch {
      setError('Nie udało się wyłączyć powiadomień.')
    } finally {
      setBusy(false)
    }
  }

  const hint: Record<Status, string> = {
    loading: 'Sprawdzanie…',
    unsupported: 'Ta przeglądarka nie obsługuje powiadomień push',
    'ios-install': 'Na iPhonie powiadomienia działają po dodaniu panelu do ekranu początkowego',
    'ios-old': 'Zaktualizuj iPhone’a do iOS 16.4 lub nowszego, żeby dostawać powiadomienia',
    denied: isIosStandaloneSafe()
      ? 'Zablokowane — włącz w Ustawienia iPhone’a → Powiadomienia → Karczma Strzelec'
      : 'Zablokowane — odblokuj powiadomienia w ustawieniach przeglądarki',
    off: 'Powiadomienia na tym urządzeniu, także gdy panel jest zamknięty',
    on: 'To urządzenie dostaje powiadomienia',
  }

  return (
    <div className="flex flex-col gap-2 px-4 py-3.5">
      <div className="flex items-center justify-between gap-4">
        <span className="flex min-w-0 flex-col">
          <span className="text-sm font-medium">Powiadomienia w przeglądarce</span>
          <span className="text-xs text-muted-foreground">{hint[status]}</span>
        </span>
        {status === 'off' && (
          <button type="button" disabled={busy} onClick={enable} className={`${primaryButtonClass} h-9 shrink-0 disabled:opacity-60`}>
            <Bell className="size-4" aria-hidden /> Włącz
          </button>
        )}
        {status === 'on' && (
          <div className="flex shrink-0 items-center gap-1">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-paid-soft px-2.5 py-1 text-xs font-medium text-paid-fg">
              <Check className="size-3.5" aria-hidden /> Włączone
            </span>
            <button type="button" disabled={busy} onClick={disable} className={`${ghostButtonClass} h-9 px-2 disabled:opacity-60`}>
              <BellOff className="size-4" aria-hidden />
              <span className="sr-only">Wyłącz powiadomienia w przeglądarce</span>
            </button>
          </div>
        )}
      </div>
      {status === 'ios-install' && (
        <div className="rounded-lg bg-accent/60 p-3">
          <p className="mb-1.5 text-xs font-medium text-foreground">Jak włączyć powiadomienia na iPhonie</p>
          <IosInstallSteps withPush />
        </div>
      )}
      {error && (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}
