import React from 'react'
import ReactDOM from 'react-dom/client'
import {
  backButton,
  settingsButton,
  init,
  isInitialized,
  miniApp,
  mockTelegramEnv,
  safeInit,
  themeParams,
  viewport,
} from '@tma.js/sdk-react'
import '@fontsource/inter/latin-400.css'
import '@fontsource/inter/latin-500.css'
import '@fontsource/inter/latin-600.css'
import '@fontsource/inter/latin-700.css'
import '@fontsource/inter/latin-800.css'
import { App } from './App'
import './app.css'

function initializeTelegram(): void {
  if (!isInitialized()) {
    const result = safeInit()
    if (!result.ok && import.meta.env.DEV) {
      mockTelegramEnv({
        launchParams: {
          tgWebAppPlatform: 'tdesktop',
          tgWebAppVersion: '9.0',
          tgWebAppThemeParams: {
            bg_color: '#ffffff',
            secondary_bg_color: '#f3f4f6',
            text_color: '#191a1c',
            hint_color: '#858b93',
            link_color: '#2481cc',
            button_color: '#2481cc',
            button_text_color: '#ffffff',
          },
        } as never,
      })
      init()
    } else if (!result.ok) {
      console.warn('Telegram launch context is unavailable:', result.error)
    }
  }

  if (!isInitialized()) return

  try {
    miniApp.mount()
    miniApp.setBgColor('secondary_bg_color')
    miniApp.setHeaderColor('secondary_bg_color')
    if (miniApp.setBottomBarColor.isSupported()) {
      miniApp.setBottomBarColor('secondary_bg_color')
    }
    miniApp.bindCssVars()
    themeParams.bindCssVars()
  } catch (error) {
    console.warn('Telegram theme setup was incomplete:', error)
  }

  try {
    if (backButton.isSupported() && !backButton.isMounted()) backButton.mount()
  } catch (error) {
    console.warn('Telegram Back Button could not be mounted:', error)
  }

  try {
    if (settingsButton.isSupported()) {
      if (!settingsButton.isMounted()) settingsButton.mount()
      settingsButton.show()
    }
  } catch (error) {
    console.warn('Telegram Settings Button could not be mounted:', error)
  }
}

initializeTelegram()

const root = document.getElementById('root')
if (!root) throw new Error('Mini App root element was not found.')

ReactDOM.createRoot(root).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)

void (async () => {
  try {
    const mounted = await viewport.safeMount({ timeout: 5000 })
    if (mounted.ok) {
      viewport.bindCssVars()
      viewport.expand()
      if (viewport.requestFullscreen.isSupported()) {
        const fullscreen = await viewport.safeRequestFullscreen({ timeout: 5000 })
        if (!fullscreen.ok) console.info('Fullscreen is not available in this Telegram client.')
      }
    } else {
      console.info('Telegram viewport state was not available in time.')
    }
  } catch (error) {
    console.warn('Telegram viewport setup was incomplete:', error)
  } finally {
    if (isInitialized()) {
      try { miniApp.ready() } catch (error) { console.warn('Telegram ready signal failed:', error) }
    }
  }
})()
