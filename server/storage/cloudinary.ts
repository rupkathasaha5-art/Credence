import { randomUUID } from 'node:crypto'
import { v2 as cloudinary } from 'cloudinary'
import type { Config } from '../config.js'

export type Cover = {
  publicId: string
  version: number
  format: string
  width: number
  height: number
}

export interface CoverStore {
  upload: (eventId: string, bytes: Buffer) => Promise<Cover>
  url: (cover: Cover) => string
  remove: (publicId: string) => Promise<void>
}

export function cloudinaryCovers(config: Config): CoverStore | undefined {
  const { CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET } = config
  if (!CLOUDINARY_CLOUD_NAME || !CLOUDINARY_API_KEY || !CLOUDINARY_API_SECRET) return
  const credentials = {
    cloud_name: CLOUDINARY_CLOUD_NAME,
    api_key: CLOUDINARY_API_KEY,
    api_secret: CLOUDINARY_API_SECRET,
  }
  return {
    upload(eventId, bytes) {
      return new Promise((resolve, reject) => {
        const stream = cloudinary.uploader.upload_stream(
          {
            ...credentials,
            resource_type: 'image',
            public_id: 'credence/covers/' + eventId + '/' + randomUUID(),
            allowed_formats: ['png', 'jpg', 'webp'],
            overwrite: false,
            timeout: 30_000,
          },
          (error, result) => {
            if (error || !result) return reject(new Error('Upload failed'))
            const { public_id, version, format, width, height } = result
            resolve({ publicId: public_id, version, format, width, height })
          },
        )
        stream.once('error', reject)
        stream.end(bytes)
      })
    },
    url(cover) {
      return cloudinary.url(cover.publicId, {
        cloud_name: CLOUDINARY_CLOUD_NAME,
        secure: true,
        resource_type: 'image',
        analytics: false,
        version: cover.version,
        format: cover.format,
      })
    },
    async remove(publicId) {
      await cloudinary.uploader.destroy(publicId, {
        ...credentials,
        resource_type: 'image',
        invalidate: true,
      })
    },
  }
}
