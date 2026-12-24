import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.jsx'
import './index.css'

// Show focus rings for keyboard users only: a mouse click shouldn't leave a box around buttons/tabs
const root = document.documentElement
window.addEventListener('mousedown', () => root.classList.add('using-mouse'), true)
window.addEventListener('keydown', e => { if (e.key === 'Tab' || e.key.startsWith('Arrow')) root.classList.remove('using-mouse') }, true)

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
)
