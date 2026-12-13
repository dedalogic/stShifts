import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.jsx'
import TeamApp from './equipo/TeamApp.jsx'

const isTeam = window.location.pathname.startsWith('/equipo')

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    {isTeam ? <TeamApp /> : <App />}
  </React.StrictMode>
)
