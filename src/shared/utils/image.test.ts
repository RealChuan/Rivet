import { describe, expect, it } from 'vitest'
import { FILE_TYPE } from '@shared/constants/ui.js'
import {
  buildImageUrl,
  imageMimeTypeOf,
  imageVersionOf,
  imageFormatLabelOf,
  isViewableImageFile,
  isViewableImageName,
} from './image.js'

describe('image utils', () => {
  it('maps viewable image extensions case-insensitively', () => {
    expect(imageMimeTypeOf('photo.PNG')).toBe('image/png')
    expect(imageMimeTypeOf('a.jpeg')).toBe('image/jpeg')
    expect(imageMimeTypeOf('a.jfif')).toBe('image/jpeg')
    expect(imageMimeTypeOf('icon.ico')).toBe('image/x-icon')
    expect(imageMimeTypeOf('logo.SVG')).toBe('image/svg+xml')
    expect(imageMimeTypeOf('anim.gif')).toBe('image/gif')
    expect(imageMimeTypeOf('anim.webp')).toBe('image/webp')
    expect(imageMimeTypeOf('anim.avif')).toBe('image/avif')
    expect(imageMimeTypeOf('anim.APNG')).toBe('image/png')
    expect(imageMimeTypeOf('photo.heic')).toBeUndefined()
    expect(imageMimeTypeOf('archive.tar')).toBeUndefined()
    expect(imageMimeTypeOf('noext')).toBeUndefined()
  })

  it('only treats files with supported image extensions as viewable', () => {
    expect(isViewableImageName('holiday.webp')).toBe(true)
    expect(isViewableImageName('HOLIDAY.AVIF')).toBe(true)
    expect(isViewableImageName('scan.tiff')).toBe(false)
    expect(isViewableImageFile({ name: 'photo.png', type: FILE_TYPE.FILE })).toBe(true)
    expect(isViewableImageFile({ name: 'folder.png', type: FILE_TYPE.DIRECTORY })).toBe(false)
  })

  it('derives display format labels from image MIME types', () => {
    expect(imageFormatLabelOf('photo.PNG')).toBe('PNG')
    expect(imageFormatLabelOf('photo.jfif')).toBe('JPEG')
    expect(imageFormatLabelOf('icon.ico')).toBe('ICO')
    expect(imageFormatLabelOf('notes.txt')).toBeUndefined()
  })

  it('derives cache version from modifyTime and size', () => {
    expect(imageVersionOf({ modifyTime: 1700000000000, size: 2048 })).toBe('1700000000000-2048')
  })

  it('builds encoded protocol urls with optional retry param', () => {
    const file = {
      absolutePath: '/photos/a & b.png',
      modifyTime: 100,
      size: 200,
    }
    const url = new URL(buildImageUrl('s-1', file))
    expect(url.protocol).toBe('rivet-image:')
    expect(url.host).toBe('media')
    expect(url.searchParams.get('session')).toBe('s-1')
    expect(url.searchParams.get('path')).toBe('/photos/a & b.png')
    expect(url.searchParams.get('v')).toBe('100-200')
    expect(url.searchParams.get('r')).toBeNull()

    const retryUrl = new URL(buildImageUrl('s-1', file, 3))
    expect(retryUrl.searchParams.get('r')).toBe('3')
    expect(imageMimeTypeOf('x.jpg')).toBe('image/jpeg')
  })
})
