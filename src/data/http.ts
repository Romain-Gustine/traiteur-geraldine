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

// Vrai si l'erreur signifie « le serveur n'est pas joignable » (et non une erreur métier).
export const isServerDown = (e: unknown): boolean => e instanceof ApiError && e.status === 0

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
    throw new ApiError(0, 'Le serveur ne répond pas. Réessayez dans une minute.')
  }
  // Serveur en cours de démarrage (proxy 502/503/504) ou réponse qui n'est pas du JSON (page d'attente, index.html) :
  // on le traite comme « serveur indisponible » plutôt que comme une donnée valide.
  const isJson = res.headers.get('content-type')?.includes('application/json') ?? false
  if (res.status >= 502 || (res.ok && !isJson)) throw new ApiError(0, 'Le serveur ne répond pas. Réessayez dans une minute.')
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new ApiError(res.status, (data as { error?: string }).error ?? 'Une erreur est survenue.', data)
  return data as T
}
