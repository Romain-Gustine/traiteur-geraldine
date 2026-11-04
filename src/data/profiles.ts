import type { FieldSubtype, Role } from '../domain/roles'
import { supabase } from './supabase'

export type Profile = {
  id: string
  firstName: string
  lastName: string
  role: Role
  fieldSubtype: FieldSubtype | null
}

export async function fetchProfile(userId: string): Promise<Profile | null> {
  const { data, error } = await supabase
    .from('profiles')
    .select('id, first_name, last_name, role, field_subtype')
    .eq('id', userId)
    .maybeSingle()
  if (error) throw error
  if (!data) return null
  return {
    id: data.id,
    firstName: data.first_name,
    lastName: data.last_name,
    role: data.role as Role,
    fieldSubtype: data.field_subtype as FieldSubtype | null,
  }
}
