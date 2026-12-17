import { useEffect, useRef, useState } from 'react'
import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist'
import worker from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

GlobalWorkerOptions.workerSrc = worker

export default function Preview({ url }: { url: string }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [error, setError] = useState('')
  const [loaded, setLoaded] = useState(false)
  useEffect(() => {
    const cancel = new AbortController()
    const element = canvas.current!
    let task: ReturnType<typeof getDocument> | undefined
    async function draw() {
      const response = await fetch(url, { signal: cancel.signal })
      if (!response.ok) throw new Error((await response.json()).message)
      const data = await response.arrayBuffer()
      if (cancel.signal.aborted) return
      task = getDocument({ data, useSystemFonts: true })
      const page = await (await task.promise).getPage(1)
      if (cancel.signal.aborted) return
      const viewport = page.getViewport({ scale: 1.75 })
      element.width = viewport.width
      element.height = viewport.height
      await page.render({ canvas: element, viewport }).promise
      if (!cancel.signal.aborted) setLoaded(true)
    }
    draw().catch((e) => {
      if (!cancel.signal.aborted) setError(e.message || 'Unable to load certificate preview.')
    })
    return () => {
      cancel.abort()
      void task?.destroy()
    }
  }, [url])
  return (
    <>
      {error ? <p role="alert">{error}</p> : !loaded && <p role="status">Preparing PDF preview…</p>}
      <canvas
        ref={canvas}
        hidden={!loaded}
        style={{ width: '100%', height: 'auto' }}
        aria-label="Sample certificate PDF"
      />
      {loaded && (
        <a className="btn ghost small" href={url} download="preview.pdf">
          Download preview
        </a>
      )}
    </>
  )
}
