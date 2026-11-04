// Seul point d'accès réseau du front : appelle l'API locale (/api). Le cookie de session httpOnly part automatiquement.
// Pour brancher un autre serveur plus tard, il suffit de changer BASE (et de garder les mêmes routes).

const BASE = '/api'

export class ApiError extends Error {
  status: number
  body: unknown // corps complet de la réponse d'erreur (ex. liste des motifs bloquants de la validation)
  constructor(status: number, message: string, body: unknown = null) {
    super(message)
    this.status = status
    this.body = body
  }
}

export async function api<T>(method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown): Promise<T> {
  let res: Response
  try {
    res = await fetch(`${BASE}${path}`, {
      method,
      credentials: 'same-origin',
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    })
  } catch {
    throw new ApiError(0, 'Le serveur local ne répond pas. Vérifiez que « npm run dev » est lancé.')
  }
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new ApiError(res.status, (data as { error?: string }).error ?? 'Une erreur est survenue.', data)
  return data as T
}
