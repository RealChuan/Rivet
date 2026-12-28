import { app } from 'electron'
import path from 'node:path'
import { ImageCache } from '../protocol/image-cache.js'

export const imageCache = new ImageCache(path.join(app.getPath('userData'), 'image-cache'))
