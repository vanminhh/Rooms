import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { RouterProvider, createBrowserRouter } from 'react-router'
import { AppProviders } from './app/AppProviders'
import { routes } from './app/routes'
import { AppChatLayout } from './app/AppChatLayout'
import './layouts/functional.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppProviders>
      <RouterProvider router={createBrowserRouter([{ element: <AppChatLayout />, children: routes }])} />
    </AppProviders>
  </StrictMode>,
)
