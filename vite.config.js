import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

function lucideSafeImport() {
  return {
    name: 'lucide-safe-import',
    transform(code, id) {
      if (!/\.[jt]sx?$/.test(id) || id.includes('node_modules')) return
      const re = /import\s*\{\s*([^}]+)\s*\}\s*from\s*['"]lucide-react['"]/g
      if (!re.test(code)) return
      re.lastIndex = 0

      const bindings = []
      const cleaned = code.replace(re, (_, nameList) => {
        for (const raw of nameList.split(',')) {
          const trimmed = raw.trim()
          if (!trimmed) continue
          const [orig, alias] = trimmed.split(/\s+as\s+/).map(s => s.trim())
          bindings.push({ orig, alias: alias || orig })
        }
        return ''
      })

      if (!bindings.length) return
      const header = `import * as __lucide from 'lucide-react';\n` +
        bindings.map(b => `const ${b.alias} = __lucide["${b.orig}"] || __lucide.Circle;`).join('\n') + '\n'
      return { code: header + cleaned, map: null }
    },
  }
}

function reactHooksAutoImport() {
  const HOOKS = [
    'useState', 'useEffect', 'useRef', 'useCallback', 'useMemo',
    'useContext', 'useReducer', 'useLayoutEffect', 'useId',
    'useTransition', 'useDeferredValue', 'useImperativeHandle',
    'useInsertionEffect', 'useSyncExternalStore', 'useDebugValue',
    'memo', 'forwardRef', 'createContext', 'lazy', 'Suspense',
  ]
  const HOOK_RE = new RegExp(HOOKS.map(h => `\\b${h}\\b`).join('|'), 'g')

  return {
    name: 'react-hooks-auto-import',
    transform(code, id) {
      if (!/\.[jt]sx?$/.test(id) || id.includes('node_modules')) return

      const used = new Set()
      for (const m of code.matchAll(HOOK_RE)) used.add(m[0])
      if (!used.size) return

      const importRe = /import\s+(?:(\w+)\s*,\s*)?\{\s*([^}]*)\}\s*from\s*['"]react['"]/
      const firstMatch = code.match(importRe)
      const defaultMatch = !firstMatch && code.match(/import\s+(\w+)\s+from\s*['"]react['"]/)

      if (firstMatch) {
        const existing = firstMatch[2].split(',').map(s => s.replace(/\s+as\s+\w+/, '').trim()).filter(Boolean)
        const missing = [...used].filter(h => !existing.includes(h))
        if (!missing.length) return
        const merged = [...new Set([...existing, ...missing])]
        const defaultPart = firstMatch[1] ? `${firstMatch[1]}, ` : ''
        return { code: code.replace(importRe, `import ${defaultPart}{ ${merged.join(', ')} } from 'react'`), map: null }
      }

      if (defaultMatch) {
        return { code: code.replace(/import\s+(\w+)\s+from\s*['"]react['"]/, `import ${defaultMatch[1]}, { ${[...used].join(', ')} } from 'react'`), map: null }
      }

      return { code: `import { ${[...used].join(', ')} } from 'react';\n` + code, map: null }
    },
  }
}

export default defineConfig({
  plugins: [reactHooksAutoImport(), lucideSafeImport(), react()],
})
 
