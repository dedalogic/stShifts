import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.jsx'
import TeamApp from './equipo/TeamApp.jsx'
import MobileApp from './MobileApp.jsx'
import SyncBadge from './SyncBadge.jsx'
import { startSync } from './sync.js'

const root = ReactDOM.createRoot(document.getElementById('root'))
const isTeam = window.location.pathname.startsWith('/equipo')

if (isTeam) {
  root.render(<React.StrictMode><TeamApp /></React.StrictMode>)
} else {
  const narrow = window.matchMedia('(max-width: 759px)').matches
  const phone = narrow && localStorage.getItem('so_view') !== 'full'
  // Solo un computador puede quedar como dueño la primera vez; el teléfono se vincula con el código
  startSync({ canClaim: !narrow }).finally(() => {
    root.render(
      <React.StrictMode>
        {phone ? <MobileApp /> : <><App /><SyncBadge /></>}
      </React.StrictMode>
    )
  })
}
