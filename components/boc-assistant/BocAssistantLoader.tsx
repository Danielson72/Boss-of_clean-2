'use client'

import { useEffect, useState } from 'react'
import dynamic from 'next/dynamic'

const BocAssistant = dynamic(() => import('./BocAssistant'), { ssr: false })

// DLD: David renders everywhere, including /dashboard — the API route derives
// the audience (visitor/customer/pro) server-side from the session.
// The chat bubble isn't needed for first paint: load its code only after the
// page has finished loading and the browser is idle.
export default function BocAssistantLoader() {
  const [ready, setReady] = useState(false)

  useEffect(() => {
    let idleId: number | null = null
    let timeoutId: ReturnType<typeof setTimeout> | null = null
    const w = window as unknown as {
      requestIdleCallback?: (fn: () => void, opts?: { timeout: number }) => number
      cancelIdleCallback?: (id: number) => void
    }
    const go = () => {
      if (w.requestIdleCallback) idleId = w.requestIdleCallback(() => setReady(true), { timeout: 3000 })
      else timeoutId = setTimeout(() => setReady(true), 1500)
    }
    if (document.readyState === 'complete') go()
    else window.addEventListener('load', go, { once: true })
    return () => {
      window.removeEventListener('load', go)
      if (idleId !== null) w.cancelIdleCallback?.(idleId)
      if (timeoutId) clearTimeout(timeoutId)
    }
  }, [])

  return ready ? <BocAssistant /> : null
}
