// Calculs de dates et de créneaux (sans fuseau : les dates sont des chaînes AAAA-MM-JJ, les heures HH:MM).
// Utilisé par la faisabilité (US4A), les affectations (US7), les indicateurs (US10) et la modification (US6).

const DAY_MS = 86_400_000
const utc = (iso: string): number => Date.parse(`${iso.slice(0, 10)}T00:00:00Z`)

export function addDays(iso: string, n: number): string {
  return new Date(utc(iso) + n * DAY_MS).toISOString().slice(0, 10)
}

// Nombre de jours entre deux dates (positif si `to` est après `from`).
export const daysBetween = (from: string, to: string): number => Math.round((utc(to) - utc(from)) / DAY_MS)

// 0 = lundi … 6 = dimanche.
export const weekdayIndex = (iso: string): number => (new Date(utc(iso)).getUTCDay() + 6) % 7

export const mondayOf = (iso: string): string => addDays(iso, -weekdayIndex(iso))

// US10 : la semaine va du lundi au dimanche.
export const weekDays = (monday: string): string[] => Array.from({ length: 7 }, (_, i) => addDays(monday, i))

export const isWeekend = (iso: string): boolean => weekdayIndex(iso) >= 5

const toMinutes = (hhmm: string): number => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5))

export type Interval = { from: number; to: number } // minutes depuis le 01/01/1970

// US7 : créneau d'un événement. Une heure de fin avant (ou égale à) l'heure de début veut dire « après minuit ».
// Sans horaires (devis non finalisé), on retient la journée entière.
export function eventInterval(date: string, start: string | null, end: string | null): Interval {
  const day = Math.round(utc(date) / DAY_MS) * 1440
  if (!start || !end) return { from: day, to: day + 1440 }
  const from = day + toMinutes(start)
  let to = day + toMinutes(end)
  if (to <= from) to += 1440
  return { from, to }
}

// US7 : deux créneaux se chevauchent s'ils partagent au moins une minute.
export const intervalsOverlap = (a: Interval, b: Interval): boolean => a.from < b.to && b.from < a.to

// US7 / US3 : une absence (début, fin inclus) couvre-t-elle ce créneau ?
export function absenceCoversInterval(abs: { startDate: string; endDate: string }, slot: Interval): boolean {
  const from = Math.round(utc(abs.startDate) / DAY_MS) * 1440
  const to = Math.round(utc(abs.endDate) / DAY_MS) * 1440 + 1440
  return intervalsOverlap({ from, to }, slot)
}
