import { CheckCheck } from 'lucide-react'
import { readNote, type Note } from '../../data/ops'
import { formatDateTime } from '../../domain/format'
import { Alert, Button, useToast } from '../../ui'

// 6.4 : notes libres. Seule la personne désignée peut les marquer « lues » ; une note non lue reste en évidence.
export function NotesList({ notes, onChange, unreadOnly }: { notes: readonly Note[]; onChange: () => void; unreadOnly?: boolean }) {
  const toast = useToast()
  const read = async (n: Note) => {
    try {
      await readNote(n.id)
      toast.success('La note est marquée comme lue.')
      onChange()
    } catch {
      toast.error('La note n’a pas pu être marquée comme lue. Réessayez.')
    }
  }
  const shown = notes.filter((n) => !unreadOnly || !n.readAt)
  if (shown.length === 0) return null
  return (
    <ul className="space-y-3">
      {shown.map((n) => (
        <li key={n.id}>
          <Alert tone={n.readAt ? 'info' : 'warn'} title={n.readAt ? `Note lue par ${n.reader}` : n.mine ? 'Une note vous est adressée' : `Note à lire par ${n.reader}`}>
            <p className="text-lg">{n.text}</p>
            <p className="text-sm">{n.author ?? '—'}, {formatDateTime(n.createdAt)}{n.readAt ? ` · lue le ${formatDateTime(n.readAt)}` : ''}</p>
            {n.mine && !n.readAt && <Button className="mt-2 print:hidden" icon={<CheckCheck className="h-5 w-5" aria-hidden />} onClick={() => void read(n)}>Marquer comme lue</Button>}
          </Alert>
        </li>
      ))}
    </ul>
  )
}
