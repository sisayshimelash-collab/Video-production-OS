import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'

// Dark "studio" theme (see theme-dark.css)
document.documentElement.classList.add('vp-dark')
import App from './App.jsx'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
