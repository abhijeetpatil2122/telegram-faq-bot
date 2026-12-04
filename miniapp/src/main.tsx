import React from 'react'
import ReactDOM from 'react-dom/client'
import { backButton, init, isInitialized, miniApp, mockTelegramEnv, safeInit, themeParams, viewport } from '@tma.js/sdk-react'
import { App } from './App'
import './app.css'
import '@telegram-apps/telegram-ui/dist/styles.css'

function initializeTelegram(): void {
  let result = safeInit()
  if (!result.ok && import.meta.env.DEV) {
    mockTelegramEnv({
      launchParams: {
        tgWebAppPlatform: 'tdesktop',
        tgWebAppVersion: '9.0',
        tgWebAppThemeParams: {
          bg_color: '#ffffff',
          secondary_bg_color: '#f4f4f5',
          text_color: '#17181a',
          hint_color: '#81858d',
          link_color: '#2481cc',
          button_color: '#2481cc',
          button_text_color: '#ffffff',
        },
      } as never,
    })
    result = safeInit()
  }
  if (!result.ok || !isInitialized()) return
  try {
    miniApp.mount()
    miniApp.ready()
    miniApp.setHeaderColor('bg_color')
    miniApp.setBackgroundColor('bg_color')
    if (miniApp.setBottomBarColor.isSupported()) miniApp.setBottomBarColor('secondary_bg_color')
    themeParams.bindCssVars()
  } catch (error) {
    console.warn('Telegram Mini App initialization was partial:', error)
  }
  try {
    if (backButton.isSupported()) backButton.mount()
  } catch (error) {
    console.warn('Telegram Back Button is unavailable:', error)
  }
  void viewport.mount().then(() => {
    viewport.bindCssVars()
    viewport.expand()
    if (viewport.requestFullscreen.isSupported()) {
      void viewport.requestFullscreen().catch((error) => console.warn('Telegram fullscreen was not enabled:', error))
    }
  }).catch((error) => console.warn('Telegram viewport could not be mounted:', error))
}

initializeTelegram()
const root = document.getElementById('root')
if (!root) throw new Error('Mini App root element was not found.')
ReactDOM.createRoot(root).render(<React.StrictMode><App /></React.StrictMode>)
