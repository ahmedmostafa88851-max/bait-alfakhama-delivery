import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import './index.css'

// ضبط ارتفاع الجذر مع لوحة المفاتيح على الموبايل
;(() => {
  const vv = window.visualViewport
  const root = document.getElementById('root')
  if (!vv || !root) return

  const doc = document.documentElement
  const sync = () => {
    const kbH = Math.max(0, Math.round(window.innerHeight - vv.height))
    doc.style.setProperty('--keyboard-height', kbH + 'px')
    doc.style.setProperty('--visual-height', vv.height + 'px')
    root.style.height = vv.height >= window.innerHeight - 1 ? '' : vv.height + 'px'
  }

  vv.addEventListener('resize', sync)
  vv.addEventListener('scroll', sync)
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
          }}
        >
          <h2 style={{ margin: '0 0 8px', fontSize: 18 }}>حدث خطأ أثناء تشغيل التطبيق</h2>
          <button
            type="button"
            onClick={() => window.location.reload()}
            style={{
              marginTop: 12,
              padding: '10px 20px',
              borderRadius: 10,
              border: 'none',
              background: '#18181b',
              color: '#fff',
              cursor: 'pointer',
            }}
          >
            إعادة التحميل
          </button>
        </div>
      )
    }
    return this.props.children
  }
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>
)
 
