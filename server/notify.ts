// Notifications dans l'application (pas d'e-mail). Écrites par le serveur, dans la même transaction que la modification.
import type { Db } from './db.ts'
import { newId, nowIso } from './db.ts'

export function notify(db: Db, userIds: readonly string[], eventId: string | null, kind: string, title: string, lines: readonly string[]): void {
  const insert = db.prepare('INSERT INTO notifications (id, user_id, event_id, kind, title, body, created_at) VALUES (?,?,?,?,?,?,?)')
  const at = nowIso()
  for (const userId of new Set(userIds)) insert.run(newId(), userId, eventId, kind, title, lines.join('\n'), at)
}

// Identifiants des utilisateurs d'un ou plusieurs rôles.
export function usersWithRole(db: Db, ...roles: string[]): string[] {
  const marks = roles.map(() => '?').join(',')
  return (db.prepare(`SELECT id FROM users WHERE role IN (${marks})`).all(...roles) as { id: string }[]).map((r) => r.id)
}
