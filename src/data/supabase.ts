import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

// Vrai si .env.local est rempli. Sinon l'application affiche un écran d'aide au lieu de planter.
export const isSupabaseConfigured = Boolean(url && anonKey)

// Seule la clé anon (publique) est utilisée ici. La clé service_role n'existe jamais côté client.
export const supabase = createClient(url ?? 'http://localhost', anonKey ?? 'missing')
