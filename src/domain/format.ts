// Formats belges : dates JJ/MM/AAAA, heures 24 h, euros avec virgule, fuseau Europe/Brussels.

export const TIME_ZONE = 'Europe/Brussels'

// Date AAAA-MM-JJ (sans fuseau) → JJ/MM/AAAA. Pas de conversion Date : évite les décalages de fuseau.
export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—'
  const [y, m, d] = iso.slice(0, 10).split('-')
  return `${d}/${m}/${y}`
}

// Heure HH:MM[:SS] → HH:MM (24 h).
export function formatTime(value: string | null | undefined): string {
  return value ? value.slice(0, 5) : '—'
}

// Horodatage ISO → « JJ/MM/AAAA HH:MM » en heure de Bruxelles.
export function formatDateTime(iso: string): string {
  const parts = new Intl.DateTimeFormat('fr-BE', {
    timeZone: TIME_ZONE,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(iso))
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? ''
  return `${get('day')}/${get('month')}/${get('year')} ${get('hour')}:${get('minute')}`
}

// 1234.5 → « 1 234,50 € »
export function formatEuro(amount: number): string {
  return new Intl.NumberFormat('fr-BE', { style: 'currency', currency: 'EUR' }).format(amount)
}

// Date du jour (AAAA-MM-JJ) à Bruxelles.
export function todayIso(now: Date = new Date()): string {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE }).format(now)
  return p
}

// Saisie décimale belge : « 12,5 » ou « 12.5 » → 12.5 ; texte invalide → NaN.
export function parseDecimal(value: string): number {
  const v = value.trim().replace(/\s/g, '').replace(',', '.')
  return v === '' ? NaN : Number(v)
}

// 2026-11-14 → « 14/11 » (messages courts).
export function formatDayMonth(iso: string): string {
  const [, m, d] = iso.slice(0, 10).split('-')
  return `${d}/${m}`
}

// 2026-11-14 → « sam. 14/11 » (listes de planning).
export function formatWeekdayShort(iso: string): string {
  const day = new Intl.DateTimeFormat('fr-BE', { weekday: 'short', timeZone: 'UTC' }).format(new Date(`${iso.slice(0, 10)}T12:00:00Z`))
  return `${day} ${formatDayMonth(iso)}`
}

// Quantité lisible : 12 → « 12 », 2.5 → « 2,5 ».
export function formatQuantity(n: number): string {
  return new Intl.NumberFormat('fr-BE', { maximumFractionDigits: 2 }).format(n)
}

// Date et heure locales à Bruxelles : « AAAA-MM-JJTHH:MM » (délai de modification en heures, 6.3).
export function nowLocal(now: Date = new Date()): string {
  const time = new Intl.DateTimeFormat('fr-BE', { timeZone: TIME_ZONE, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(now)
  return `${todayIso(now)}T${time}`
}

// « 16:42 » : heure locale d'un instant enregistré par le serveur (UTC).
export const formatClock = (iso: string): string => new Intl.DateTimeFormat('fr-BE', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: TIME_ZONE }).format(new Date(iso))
