import React from 'react'
import { createRoot } from 'react-dom/client'
import ViolationsDashboard from './ViolationsDashboard.jsx'

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ViolationsDashboard />
  </React.StrictMode>
)
