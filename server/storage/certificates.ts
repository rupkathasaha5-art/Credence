import { v2 as cloudinary } from 'cloudinary'
import type { Config } from '../config.js'

export interface CertificateStore {
  put: (id: string, bytes: Buffer) => Promise<void>
  read: (id: string) => Promise<Buffer>
  remove: (id: string) => Promise<void>
}

// Raw authenticated assets retain the original bytes and extension. Signed URLs
// are resolved only by the server, never returned to participants or stored.
export function cloudinaryCertificates(config: Config): CertificateStore | undefined {
  const {
    CLOUDINARY_CLOUD_NAME: cloud_name,
    CLOUDINARY_API_KEY: api_key,
    CLOUDINARY_API_SECRET: api_secret,
  } = config
  if (!cloud_name || !api_key || !api_secret) return
  const options = {
    cloud_name,
    api_key,
    api_secret,
    resource_type: 'raw' as const,
    type: 'authenticated' as const,
  }
  return {
    put(id, bytes) {
      return new Promise((resolve, reject) => {
        const stream = cloudinary.uploader.upload_stream(
          { ...options, public_id: id, overwrite: false, timeout: 30000 },
          (error, result) => {
            if (error || !result || result.public_id !== id)
              return reject(new Error('Certificate upload failed'))
            resolve()
          },
        )
        stream.once('error', reject)
        stream.end(bytes)
      })
    },
    async read(id) {
      const url = cloudinary.url(id, { ...options, secure: true, sign_url: true, analytics: false })
      const response = await fetch(url, { signal: AbortSignal.timeout(30000) })
      if (!response.ok) throw new Error('Asset unavailable')
      return Buffer.from(await response.arrayBuffer())
    },
    async remove(id) {
      await cloudinary.uploader.destroy(id, { ...options, invalidate: true })
    },
  }
}
