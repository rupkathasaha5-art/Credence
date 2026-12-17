import { expect, it, vi } from 'vitest'
import { gemini } from '../server/feedback/analysis.js'

it('uses the Gemini structured output adapter with a simulated HTTP response', async () => {
  const data = [{ id: 'Fabcd01234567', text: 'Great practice sessions' }]
  const themes = [{ title: 'Practice sessions were helpful', ids: [data[0]!.id] }]
  const http = vi.fn(async (_url: unknown, options: RequestInit) => {
    const body = JSON.parse(String(options.body))
    expect(body.contents[0].parts[0].text).toEqual(JSON.stringify(data))
    expect(body.generationConfig.responseMimeType).toEqual('application/json')
    return Response.json({
      candidates: [
        {
          content: { role: 'model', parts: [{ text: JSON.stringify({ themes }) }] },
          finishReason: 'STOP',
        },
      ],
    })
  })
  vi.stubGlobal('fetch', http)
  try {
    const analyze = gemini({ AI_MODEL: 'gemini-3.1-flash-lite', AI_API_KEY: 'test-only' })
    expect(await analyze!(data)).toEqual({ themes })
    expect(http).toHaveBeenCalledOnce()
  } finally {
    vi.unstubAllGlobals()
  }
})
