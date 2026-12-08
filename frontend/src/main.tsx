import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { cacheBus } from './lib/cache'
import { installPluginHostModules } from './plugins/host-modules'

// What a plugin page bundle imports as react / react-router-dom / @arra/ui is this build's own copy (index.html import map).
installPluginHostModules()

// Listen for cache-invalidation events from other tabs (e.g. menu edit in tab A
// should bust the menu cache in tab B).
cacheBus.attachCrossTab()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
