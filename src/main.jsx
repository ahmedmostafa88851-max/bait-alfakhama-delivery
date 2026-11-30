import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import './index.css'

// ── Sync theme-color meta with CSS --color-bg (fallback to --color-primary) ──
;(() => {
  function sync() {
    try {
      const style = getComputedStyle(document.documentElement)
      let raw = style.getPropertyValue('--color-bg').trim()
      if (!raw) raw = style.getPropertyValue('--color-primary').trim()
      if (raw) {
        const rgb = raw.split(/\s+/).map(Number)
        if (rgb.length === 3 && rgb.every((n) => !isNaN(n))) {
          const hex = '#' + rgb.map((n) => n.toString(16).padStart(2, '0')).join('')
          const meta = document.querySelector('meta[name="theme-color"]')
          if (meta) meta.setAttribute('content', hex)
        }
      }
    } catch {
      /* ignore */
    }
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => requestAnimationFrame(sync))
  } else {
    requestAnimationFrame(sync)
  }
})()

// ── iOS / mobile keyboard fix: track visualViewport so #root stays within visible area ──
;(() => {
  const vv = window.visualViewport
  const root = document.getElementById('root')
  if (!vv || !root) return

  const doc = document.documentElement

  const sync = () => {
    const kbH = Math.max(0, Math.round(window.innerHeight - vv.height))
    doc.style.setProperty('--keyboard-height', kbH + 'px')
    doc.style.setProperty('--visual-height', vv.height + 'px')

    if (vv.offsetTop === 0 && vv.height >= window.innerHeight - 1) {
      root.style.height = ''
    } else {
      root.style.height = vv.height + 'px'
    }
  }

  vv.addEventListener('resize', sync)
  vv.addEventListener('scroll', sync)

  const pin = () => {
    if (window.scrollY !== 0) window.scrollTo(0, 0)
    if (document.documentElement.scrollTop !== 0) document.documentElement.scrollTop = 0
    if (document.body.scrollTop !== 0) document.body.scrollTop = 0
  }
  window.addEventListener('scroll', pin, { passive: false })

  document.addEventListener(
    'touchend',
    (e) => {
      const el = e.target
      const dominated =
        el &&
        (el.tagName === 'TEXTAREA' ||
          (el.tagName === 'INPUT' &&
            /^(text|search|url|email|password|number|tel)$/.test(el.type)))
      if (!dominated || document.activeElement === el) return
      e.preventDefault()
      el.focus({ preventScroll: true })
    },
    false,
  )

  sync()
})()

class ErrorBoundary extends React.Component {
  state = { error: null }

  static getDerivedStateFromError(error) {
    return { error }
  }

  render() {
    if (this.state.error) {
      return (
        <div
          dir="rtl"
          style={{
            minHeight: '100dvh',
            padding: 24,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            textAlign: 'center',
            fontFamily: "system-ui, -apple-system, 'Noto Sans Arabic', sans-serif",
            background: '#fafafa',
            color: '#18181b',
          }}
        >
          <h2 style={{ margin: '0 0 6px', fontSize: 18, fontWeight: 700 }}>
            حدث خطأ ما
          </h2>
          <button
            type="button"
            onClick={() => window.location.reload()}
            style={{
              marginTop: 16,
              padding: '10px 24px',
              fontSize: 14,
              fontWeight: 600,
              borderRadius: 10,
              border: 'none',
              background: '#18181b',
              color: '#fff',
              cursor: 'pointer',
            }}
          >
            إعادة التحميل
          </button>
          <details
            style={{
              marginTop: 24,
              maxWidth: 480,
              width: '100%',
              fontSize: 12,
              color: '#71717a',
            }}
          >
            <summary style={{ cursor: 'pointer' }}>التفاصيل</summary>
            <pre
              dir="ltr"
              style={{
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-word',
                textAlign: 'left',
                fontSize: 12,
                color: '#52525b',
                background: '#f4f4f5',
                padding: 12,
                borderRadius: 8,
                border: '1px solid #e4e4e7',
                marginTop: 8,
              }}
            >
              {this.state.error?.message || String(this.state.error)}
            </pre>
          </details>
        </div>
      )
    }
    return this.props.children
  }
}

const rootEl = document.getElementById('root')
if (rootEl) {
  ReactDOM.createRoot(rootEl).render(
    <React.StrictMode>
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
    </React.StrictMode>,
  )
}
