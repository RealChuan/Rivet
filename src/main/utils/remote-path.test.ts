import { describe, expect, it } from 'vitest'
import { ERROR_CODE } from '@shared/constants/index.js'
import { sanitizeRemotePath } from './remote-path.js'

describe('sanitizeRemotePath', () => {
  it('normalizes safe remote paths', () => {
    expect(sanitizeRemotePath('//home/./user//file.mkv')).toBe('/home/user/file.mkv')
  })

  it('rejects path traversal as PATH_TRAVERSAL', () => {
    expect(() => sanitizeRemotePath('/..%2fsecret')).toThrow(
      expect.objectContaining({ code: ERROR_CODE.PATH_TRAVERSAL }),
    )
    expect(() => sanitizeRemotePath('/home/../etc')).toThrow(
      expect.objectContaining({ code: ERROR_CODE.PATH_TRAVERSAL }),
    )
  })
})
