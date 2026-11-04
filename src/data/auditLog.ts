import { supabase } from './supabase'

export type AuditEntry = {
  id: number
  table: string
  field: string
  oldValue: string | null
  newValue: string | null
  changedBy: string | null
  changedAt: string
}

// Historique d'un dossier (lisible par admin_ceo et commercial uniquement, via RLS).
export async function listAuditForEvent(eventId: string): Promise<AuditEntry[]> {
  const { data, error } = await supabase
    .from('audit_log')
    .select('id, table_name, field, old_value, new_value, changed_by, changed_at')
    .eq('event_id', eventId)
    .order('changed_at', { ascending: false })
    .limit(100)
  if (error) throw error
  return data.map((r) => ({
    id: r.id,
    table: r.table_name,
    field: r.field,
    oldValue: r.old_value,
    newValue: r.new_value,
    changedBy: r.changed_by,
    changedAt: r.changed_at,
  }))
}
