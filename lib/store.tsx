'use client'

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import useSWR from 'swr'
import { createClient } from '@/lib/supabase/client'
import { addMemberAction, removeMemberAction, setMemberRoleAction } from '@/app/actions/members'
import { notifyDepositPaidAction, notifyNewEventAction } from '@/app/actions/notifications'

export type EventStatus = 'wstepna' | 'zaliczka' | 'oplacone'

export const STATUS_META: Record<EventStatus, { label: string; short: string; description: string }> = {
  wstepna: {
    label: 'Rezerwacja wstępna',
    short: 'Wstępna',
    description: 'Termin wstępnie zajęty, czeka na wpłatę zaliczki.',
  },
  zaliczka: {
    label: 'Zaliczka wpłacona',
    short: 'Zaliczka',
    description: 'Termin potwierdzony zaliczką. Pozostała kwota do rozliczenia.',
  },
  oplacone: {
    label: 'Opłacone w całości',
    short: 'Opłacone',
    description: 'Impreza w pełni opłacona.',
  },
}

export type Venue = 'sala' | 'bar'

export const VENUE_META: Record<Venue, { label: string; short: string; description: string; free: string; busy: string }> = {
  sala: {
    label: 'Sala bankietowa',
    short: 'Sala',
    description: 'Wesela, komunie, duże przyjęcia',
    free: 'Sala wolna',
    busy: 'Sala jest już zajęta w tym dniu',
  },
  bar: {
    label: 'Bar',
    short: 'Bar',
    description: 'Kameralne spotkania, urodziny',
    free: 'Bar wolny',
    busy: 'Bar jest już zajęty w tym dniu',
  },
}

export interface CalendarEvent {
  id: string
  venue: Venue
  price: number | null
  deposit: number | null
  title: string
  client: string
  phone: string
  guests: number | null
  date: string
  status: EventStatus
  note: string
  createdAt: string
  createdBy: string | null
}

export type EventInput = Omit<CalendarEvent, 'id' | 'createdAt' | 'createdBy'>

export interface Closure {
  id: string
  title: string
  start: string
  end: string
  note: string
}

export type ClosureInput = Omit<Closure, 'id'>

export interface Settings {
  notifyNew: boolean
  notifyUpcoming: boolean
  notifyPayment: boolean
  remindDays: number
  unpaidRemindDays: number
}

export type Role = 'admin' | 'pracownik'

export interface Member {
  id: string
  name: string
  login: string
  role: Role
}

export interface SessionUser {
  id: string
  name: string
  role: Role
}

export type SaveResult = { ok: true } | { ok: false; error: string; conflict?: boolean }

function isUniqueViolation(err: unknown): boolean {
  return typeof err === 'object' && err !== null && 'code' in err && (err as { code?: unknown }).code === '23505'
}

// crypto.randomUUID requires a secure context (HTTPS/localhost); fall back for LAN HTTP dev testing.
function newId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

interface StoreValue {
  user: SessionUser | null
  userLoading: boolean
  error: string | null
  clearError: () => void
  login: (email: string, password: string) => Promise<string | null>
  logout: () => Promise<void>
  events: CalendarEvent[]
  addEvent: (input: EventInput) => Promise<SaveResult>
  updateEvent: (id: string, patch: Partial<EventInput>) => Promise<SaveResult>
  deleteEvent: (id: string) => void
  closures: Closure[]
  addClosure: (input: ClosureInput) => void
  deleteClosure: (id: string) => void
  settings: Settings
  saveSettings: (s: Settings) => void
  members: Member[]
  memberName: (id: string | null) => string | null
  addMember: (name: string, email: string, password: string) => Promise<boolean>
  removeMember: (id: string) => Promise<boolean>
  setMemberRole: (id: string, role: Role) => Promise<boolean>
}

const StoreContext = createContext<StoreValue | null>(null)

const DEFAULT_SETTINGS: Settings = {
  notifyNew: true,
  notifyUpcoming: true,
  notifyPayment: true,
  remindDays: 1,
  unpaidRemindDays: 7,
}

const EVENT_COLUMNS =
  'id, title, event_date, payment_due, guest_name, notes, status, paid_in_full, venue, price, deposit, phone, guests, created_at, created_by'

interface EventRow {
  id: string
  title: string
  event_date: string
  payment_due: string
  guest_name: string
  notes: string
  status: 'pending' | 'approved'
  paid_in_full: boolean
  venue: Venue
  price: number | string | null
  deposit: number | string | null
  phone: string
  guests: number | null
  created_at: string
  created_by: string | null
}

const num = (v: number | string | null) => (v == null ? null : Number(v))

function fromRow(r: EventRow): CalendarEvent {
  return {
    id: r.id,
    venue: r.venue,
    price: num(r.price),
    deposit: num(r.deposit),
    title: r.title,
    client: r.guest_name,
    phone: r.phone,
    guests: r.guests,
    date: r.event_date,
    status: r.status === 'pending' ? 'wstepna' : r.paid_in_full ? 'oplacone' : 'zaliczka',
    note: r.notes,
    createdAt: r.created_at,
    createdBy: r.created_by,
  }
}

function toRow(p: Partial<EventInput>) {
  const row: Record<string, unknown> = {}
  if (p.venue !== undefined) row.venue = p.venue
  if (p.price !== undefined) row.price = p.price
  if (p.deposit !== undefined) row.deposit = p.deposit
  if (p.title !== undefined) row.title = p.title
  if (p.client !== undefined) row.guest_name = p.client
  if (p.phone !== undefined) row.phone = p.phone
  if (p.guests !== undefined) row.guests = p.guests
  if (p.date !== undefined) {
    row.event_date = p.date
    // Payment deadlines are no longer used; the column is still required and must be <= event_date.
    row.payment_due = p.date
  }
  if (p.note !== undefined) row.notes = p.note
  if (p.status !== undefined) {
    row.status = p.status === 'wstepna' ? 'pending' : 'approved'
    row.paid_in_full = p.status === 'oplacone'
  }
  return row
}

const ADMIN_ROLES = ['admin', 'administratorka']

async function fetchEvents(): Promise<CalendarEvent[]> {
  const { data, error } = await createClient().from('events').select(EVENT_COLUMNS).order('event_date')
  if (error) throw error
  return (data as EventRow[]).map(fromRow)
}

async function fetchClosures(): Promise<Closure[]> {
  const { data, error } = await createClient()
    .from('closures')
    .select('id, title, start_date, end_date, note')
    .order('start_date')
  if (error) throw error
  return data.map((r) => ({ id: r.id, title: r.title, start: r.start_date, end: r.end_date, note: r.note }))
}

async function fetchSettings(): Promise<Settings> {
  const { data, error } = await createClient()
    .from('app_settings')
    .select('notify_new, notify_upcoming, notify_payment, remind_days, unpaid_remind_days')
    .eq('id', 1)
    .maybeSingle()
  if (error) throw error
  if (!data) return DEFAULT_SETTINGS
  return {
    notifyNew: data.notify_new,
    notifyUpcoming: data.notify_upcoming,
    notifyPayment: data.notify_payment,
    remindDays: data.remind_days,
    unpaidRemindDays: data.unpaid_remind_days ?? DEFAULT_SETTINGS.unpaidRemindDays,
  }
}

// Service admin account (wscieklydywan@gmail.com), kept out of the team list.
const HIDDEN_MEMBER_IDS = ['1ac597e4-7b05-44b1-8176-ecdd4ac1c63a']

async function fetchMembers(): Promise<Member[]> {
  const { data, error } = await createClient().from('profiles').select('id, display_name, role').order('created_at')
  if (error) throw error
  return data.map((p) => ({
    id: p.id,
    name: p.display_name,
    login: '',
    role: ADMIN_ROLES.includes(p.role) ? 'admin' : 'pracownik',
  }))
}

async function fetchSessionUser(): Promise<SessionUser | null> {
  const supabase = createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return null
  const { data } = await supabase.from('profiles').select('display_name, role').eq('id', user.id).maybeSingle()
  return {
    id: user.id,
    name: data?.display_name ?? user.email?.split('@')[0] ?? 'Użytkownik',
    role: data && ADMIN_ROLES.includes(data.role) ? 'admin' : 'pracownik',
  }
}

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const { data: user = null, isLoading: userLoading, mutate: mutateUser } = useSWR('session-user', fetchSessionUser)
  const { data: events = [], mutate: mutateEvents } = useSWR(user ? 'events' : null, fetchEvents)
  const { data: closures = [], mutate: mutateClosures } = useSWR(user ? 'closures' : null, fetchClosures)
  const { data: settings = DEFAULT_SETTINGS, mutate: mutateSettings } = useSWR(user ? 'settings' : null, fetchSettings)
  const { data: allMembers = [], mutate: mutateMembers } = useSWR(user ? 'members' : null, fetchMembers)
  const members = useMemo(() => allMembers.filter((m) => !HIDDEN_MEMBER_IDS.includes(m.id)), [allMembers])
  const memberName = useCallback(
    (id: string | null) => (id ? (allMembers.find((m) => m.id === id)?.name ?? null) : null),
    [allMembers],
  )
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const { data } = createClient().auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_IN' || event === 'SIGNED_OUT' || event === 'USER_UPDATED') mutateUser()
    })
    return () => data.subscription.unsubscribe()
  }, [mutateUser])

  useEffect(() => {
    if (!user?.id) return
    const supabase = createClient()
    const channel = supabase
      .channel('calendar-live')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'events' }, (payload) => {
        if (payload.eventType === 'DELETE') {
          const oldId = (payload.old as { id?: string } | null)?.id
          if (!oldId) return
          void mutateEvents((prev = []) => prev.filter((e) => e.id !== oldId), { revalidate: false })
          return
        }
        const row = payload.new as EventRow | null
        if (!row?.id) return
        const mapped = fromRow(row)
        void mutateEvents(
          (prev = []) => {
            const idx = prev.findIndex((e) => e.id === mapped.id)
            const next = idx === -1 ? [...prev, mapped] : prev.map((e, i) => (i === idx ? mapped : e))
            return next.sort((a, b) => a.date.localeCompare(b.date))
          },
          { revalidate: false },
        )
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'closures' }, () => {
        void mutateClosures()
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'app_settings' }, () => {
        void mutateSettings()
      })
      .subscribe()

    return () => {
      void supabase.removeChannel(channel)
    }
  }, [user?.id, mutateEvents, mutateClosures, mutateSettings])

  const fail = useCallback((message: string, err: unknown) => {
    console.error(message, err)
    setError(message)
  }, [])

  const runMember = useCallback(
    async (action: () => Promise<{ ok: true } | { ok: false; error: string }>) => {
      const res = await action()
      if (!res.ok) setError(res.error)
      await mutateMembers()
      return res.ok
    },
    [mutateMembers],
  )

  const value = useMemo<StoreValue>(
    () => ({
      user,
      userLoading,
      error,
      clearError: () => setError(null),
      login: async (email, password) => {
        const { error } = await createClient().auth.signInWithPassword({ email: email.trim().toLowerCase(), password })
        if (error) {
          if (error.code === 'email_not_confirmed') return 'Adres e-mail nie został jeszcze potwierdzony.'
          if (error.status === 429) return 'Zbyt wiele prób. Spróbuj ponownie za chwilę.'
          if (error.code === 'invalid_credentials') return 'Nieprawidłowy e-mail lub hasło.'
          console.error('signIn failed:', error.message)
          return 'Nie udało się zalogować. Spróbuj ponownie.'
        }
        await mutateUser()
        return null
      },
      logout: async () => {
        await createClient().auth.signOut()
        await mutateUser(null, { revalidate: false })
      },
      events,
      addEvent: async (input) => {
        const id = newId()
        const optimistic: CalendarEvent = { ...input, id, createdAt: new Date().toISOString(), createdBy: user?.id ?? null }
        try {
          await mutateEvents(
            async (prev = []) => {
              const { error } = await createClient()
                .from('events')
                .insert({ id, created_by: user?.id ?? null, ...toRow(input) })
              if (error) throw error
              notifyNewEventAction(id).catch((err) => console.error('notifyNewEvent failed:', err))
              return [...prev, optimistic]
            },
            { optimisticData: (prev = []) => [...prev, optimistic], rollbackOnError: true },
          )
          return { ok: true }
        } catch (err) {
          if (isUniqueViolation(err)) {
            void mutateEvents()
            return {
              ok: false,
              conflict: true,
              error: 'Ten termin dla wybranego miejsca został właśnie zajęty przez inną osobę.',
            }
          }
          fail('Nie udało się zapisać imprezy.', err)
          return { ok: false, error: 'Nie udało się zapisać imprezy.' }
        }
      },
      updateEvent: async (id, patch) => {
        const apply = (prev: CalendarEvent[] = []) => prev.map((e) => (e.id === id ? { ...e, ...patch } : e))
        const before = events.find((e) => e.id === id)
        const depositJustPaid = before?.status === 'wstepna' && patch.status !== undefined && patch.status !== 'wstepna'
        try {
          await mutateEvents(
            async (prev) => {
              const { error } = await createClient().from('events').update(toRow(patch)).eq('id', id)
              if (error) throw error
              if (depositJustPaid) notifyDepositPaidAction(id).catch((err) => console.error('notifyDepositPaid failed:', err))
              return apply(prev)
            },
            { optimisticData: apply, rollbackOnError: true },
          )
          return { ok: true }
        } catch (err) {
          if (isUniqueViolation(err)) {
            void mutateEvents()
            return {
              ok: false,
              conflict: true,
              error: 'Ten termin dla wybranego miejsca został właśnie zajęty przez inną osobę.',
            }
          }
          fail('Nie udało się zaktualizować imprezy.', err)
          return { ok: false, error: 'Nie udało się zaktualizować imprezy.' }
        }
      },
      deleteEvent: (id) => {
        const apply = (prev: CalendarEvent[] = []) => prev.filter((e) => e.id !== id)
        mutateEvents(
          async (prev) => {
            const { error } = await createClient().from('events').delete().eq('id', id)
            if (error) throw error
            return apply(prev)
          },
          { optimisticData: apply, rollbackOnError: true },
        ).catch((err) => fail('Nie udało się usunąć imprezy.', err))
      },
      closures,
      addClosure: (input) => {
        const id = newId()
        const closure: Closure = { ...input, id }
        const apply = (prev: Closure[] = []) => [...prev, closure].sort((a, b) => a.start.localeCompare(b.start))
        mutateClosures(
          async (prev) => {
            const { error } = await createClient().from('closures').insert({
              id,
              title: input.title,
              start_date: input.start,
              end_date: input.end,
              note: input.note,
              created_by: user?.id ?? null,
            })
            if (error) throw error
            return apply(prev)
          },
          { optimisticData: apply, rollbackOnError: true },
        ).catch((err) => fail('Nie udało się zapisać dni wolnych.', err))
      },
      deleteClosure: (id) => {
        const apply = (prev: Closure[] = []) => prev.filter((c) => c.id !== id)
        mutateClosures(
          async (prev) => {
            const { error } = await createClient().from('closures').delete().eq('id', id)
            if (error) throw error
            return apply(prev)
          },
          { optimisticData: apply, rollbackOnError: true },
        ).catch((err) => fail('Nie udało się usunąć dni wolnych.', err))
      },
      settings,
      saveSettings: (s) => {
        mutateSettings(
          async () => {
            const { error } = await createClient()
              .from('app_settings')
              .upsert({
                id: 1,
                notify_new: s.notifyNew,
                notify_upcoming: s.notifyUpcoming,
                notify_payment: s.notifyPayment,
                remind_days: s.remindDays,
                unpaid_remind_days: s.unpaidRemindDays,
                auto_delete: false,
                updated_at: new Date().toISOString(),
              })
            if (error) throw error
            return s
          },
          { optimisticData: s, rollbackOnError: true },
        ).catch((err) => fail('Nie udało się zapisać ustawień.', err))
      },
      members,
      memberName,
      addMember: (name, email, password) => runMember(() => addMemberAction(name, email, password)),
      removeMember: (id) => runMember(() => removeMemberAction(id)),
      setMemberRole: (id, role) => runMember(() => setMemberRoleAction(id, role)),
    }),
    [user, userLoading, error, events, closures, settings, members, memberName, mutateUser, mutateEvents, mutateClosures, mutateSettings, runMember, fail],
  )

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>
}

export function useStore() {
  const ctx = useContext(StoreContext)
  if (!ctx) throw new Error('useStore must be used within StoreProvider')
  return ctx
}
