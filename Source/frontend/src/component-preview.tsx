import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import ComponentPreview from './pages/ComponentPreview'
import { trackFocusInput } from './shared/focus-input'
import './component-preview.css'

const stopTrackingFocus = trackFocusInput(document)
import.meta.hot?.dispose(stopTrackingFocus)

createRoot(document.getElementById('root')!).render(<StrictMode><ComponentPreview /></StrictMode>)
