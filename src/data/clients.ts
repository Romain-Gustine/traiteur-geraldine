import { supabase } from './supabase'

export type Client = {
  id: string
  lastName: string
  firstName: string
  company: string | null
  phone: string | null
  email: string | null
}

export type ClientInput = Omit<Client, 'id'>

type Row = { id: string; last_name: string; first_name: string; company: string | null; phone: string | null; email: string | null }

export const mapClient = (r: Row): Client => ({
  id: r.id,
  lastName: r.last_name,
  firstName: r.first_name,
  company: r.company,
  phone: r.phone,
  email: r.email,
})

const COLUMNS = 'id, last_name, first_name, company, phone, email'

// US12-1 : retrouver un client existant (nom, prénom, société ou e-mail) pour le réutiliser.
export async function searchClients(query: string): Promise<Client[]> {
  // On retire les caractères qui ont un sens dans le filtre PostgREST.
  const q = query.trim().replace(/[,()%*]/g, ' ')
  let req = supabase.from('clients').select(COLUMNS).order('last_name').limit(20)
  if (q) {
    const p = `%${q}%`
    req = req.or(`last_name.ilike.${p},first_name.ilike.${p},company.ilike.${p},email.ilike.${p}`)
  }
  const { data, error } = await req
  if (error) throw error
  return (data as Row[]).map(mapClient)
}

export async function getClient(id: string): Promise<Client | null> {
  const { data, error } = await supabase.from('clients').select(COLUMNS).eq('id', id).maybeSingle()
  if (error) throw error
  return data ? mapClient(data as Row) : null
}

export async function createClientRecord(input: ClientInput): Promise<Client> {
  const { data, error } = await supabase
    .from('clients')
    .insert({
      last_name: input.lastName,
      first_name: input.firstName,
      company: input.company,
      phone: input.phone,
      email: input.email,
    })
    .select(COLUMNS)
    .single()
  if (error) throw error
  return mapClient(data as Row)
}

export async function updateClientRecord(id: string, input: ClientInput): Promise<void> {
  const { error } = await supabase
    .from('clients')
    .update({ last_name: input.lastName, first_name: input.firstName, company: input.company, phone: input.phone, email: input.email })
    .eq('id', id)
  if (error) throw error
}
