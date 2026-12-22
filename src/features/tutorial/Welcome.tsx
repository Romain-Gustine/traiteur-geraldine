import { useState } from 'react'
import { Button, Modal } from '../../ui'
import { WELCOME } from './texts'

// Proposé une seule fois par navigateur, à la première arrivée (jamais au changement de rôle).
export function Welcome({ onYes, onNo }: { onYes: () => void; onNo: () => void }) {
  const [refused, setRefused] = useState(false)
  return (
    <Modal open title={refused ? 'D’accord' : WELCOME.title} onClose={refused ? onNo : () => setRefused(true)} closable={false}>
      {refused ? (
        <>
          <p>{WELCOME.refused}</p>
          <Button variant="primary" className="mt-6 w-full" onClick={onNo}>Commencer</Button>
        </>
      ) : (
        <>
          <p>{WELCOME.text}</p>
          <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <Button onClick={() => setRefused(true)}>{WELCOME.no}</Button>
            <Button variant="primary" onClick={onYes}>{WELCOME.yes}</Button>
          </div>
        </>
      )}
    </Modal>
  )
}
