import { RefreshCw } from 'lucide-react'
import { Button } from '../../ui'

// Affiché quand l'API ne répond pas (sur l'hébergement gratuit, le serveur se rendort et met environ une minute à redémarrer).
export function ServerStartingScreen({ retrying, onRetry }: { retrying: boolean; onRetry: () => void }) {
  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-10">
      <div className="w-full max-w-md text-center">
        <h1 className="text-5xl">Traiteur Géraldine</h1>
        <span className="mx-auto mt-3 block h-px w-16 bg-rule" aria-hidden />
        <div role="status" className="mt-8 rounded-ui border border-line bg-surface p-6 shadow-soft">
          <h2 className="text-2xl">Le serveur démarre</h2>
          <p className="mt-3 text-muted">Le serveur démarre, réessayez dans une minute.</p>
          <Button variant="primary" onClick={onRetry} loading={retrying} icon={<RefreshCw className="h-5 w-5" aria-hidden />} className="mt-6 w-full">
            {retrying ? 'Nouvelle tentative…' : 'Réessayer'}
          </Button>
        </div>
      </div>
    </main>
  )
}
