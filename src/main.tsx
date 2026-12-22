import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
// Polices hébergées avec l'application : la démonstration ne dépend d'aucun service externe.
import '@fontsource-variable/dm-sans'
import '@fontsource/cormorant-garamond/latin-700.css'
import './index.css'
import App from './App.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
