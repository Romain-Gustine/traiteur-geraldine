import { useCallback, useEffect, useState } from 'react'
import { getOps, type EventOps } from '../../data/ops'

// Suivi opérationnel d'un événement ; null = pas encore chargé ou non accessible (dossier au stade « Demande », par exemple).
export function useOps(eventId: string | undefined, refreshKey: number | string = 0) {
  const [ops, setOps] = useState<EventOps | null>(null)
  const reload = useCallback(async () => {
    if (eventId) setOps(await getOps(eventId).catch(() => null))
  }, [eventId])
  useEffect(() => {
    void reload()
  }, [reload, refreshKey])
  return { ops, setOps, reload }
}
