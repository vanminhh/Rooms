import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { RouterProvider, createBrowserRouter } from 'react-router'
import { AppProviders } from './app/AppProviders'
import { routes } from './app/routes'
import { AppChatLayout } from './app/AppChatLayout'
import { trackFocusInput } from './shared/focus-input'
import './layouts/functional.css'
import './components/typography.css'

const stopTrackingFocus = trackFocusInput(document)
import.meta.hot?.dispose(stopTrackingFocus)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppProviders>
      <RouterProvider router={createBrowserRouter([{ element: <AppChatLayout />, children: routes }])} />
    </AppProviders>
  </StrictMode>,
)
