import { randomBytes } from 'node:crypto'
import { PassThrough } from 'node:stream'
import { describe, expect, it, vi } from 'vitest'
import { v2 as cloudinary } from 'cloudinary'
import { cloudinaryCovers } from '../server/storage/cloudinary.js'
import type { Config } from '../server/config.js'

const config: Config = {
  NODE_ENV: 'test',
  APP_ORIGIN: 'http://localhost:5173',
  PORT: 4000,
  MONGODB_URI: 'mongodb://example.invalid/test',
  JWT_SECRET: randomBytes(32).toString('hex'),
  CLOUDINARY_CLOUD_NAME: 'example',
  CLOUDINARY_API_KEY: randomBytes(12).toString('hex'),
  CLOUDINARY_API_SECRET: randomBytes(32).toString('hex'),
}

describe('Cloudinary backend', () => {
  it('requires all credentials and uses the signed image stream with a unique event-scoped ID', async () => {
    expect(cloudinaryCovers({ ...config, CLOUDINARY_API_SECRET: undefined })).toBeUndefined()
    const store = cloudinaryCovers(config)!
    const stream = new PassThrough()
    const send = vi.spyOn(cloudinary.uploader, 'upload_stream').mockReturnValue(stream)
    try {
      const bytes = Buffer.from('test input')
      const pending = store.upload('event-42', bytes)
      expect(send).toHaveBeenCalledWith(
        expect.objectContaining({
          cloud_name: config.CLOUDINARY_CLOUD_NAME,
          api_key: config.CLOUDINARY_API_KEY,
          api_secret: config.CLOUDINARY_API_SECRET,
          overwrite: false,
          resource_type: 'image',
          public_id: expect.stringMatching(/^credence\/covers\/event-42\/[0-9a-f-]+$/),
          allowed_formats: ['png', 'jpg', 'webp'],
        }),
        expect.any(Function),
      )
      expect(stream.read()).toEqual(bytes)
      // Only the provider's metadata should survive the callback.
      const argumentsUsed: unknown[] = send.mock.calls[0]!
      const callback = argumentsUsed[1]
      if (typeof callback !== 'function') throw new Error('Missing upload callback')
      callback(null, {
        public_id: 'covers/sample',
        version: 10,
        format: 'jpg',
        width: 240,
        height: 150,
        signature: 'discarded',
        bytes: bytes.length,
        secure_url: 'discarded',
      })
      const cover = await pending
      expect(cover).toEqual({
        publicId: 'covers/sample',
        version: 10,
        format: 'jpg',
        width: 240,
        height: 150,
      })
      expect(store.url(cover)).toBe(
        'https://res.cloudinary.com/example/image/upload/v10/covers/sample.jpg',
      )
    } finally {
      send.mockRestore()
    }
  })
})
