import { describe, expect, it } from 'vitest'
import { generateUniqueFilename } from './generate-unique-filename.js'

describe('generateUniqueFilename', () => {
  it('should append timestamp before extension', () => {
    const result = generateUniqueFilename('document.pdf')
    expect(result).toMatch(/^document_\d{8}_\d{6}_\d{3}\.pdf$/)
  })

  it('should handle filename without extension', () => {
    const result = generateUniqueFilename('README')
    expect(result).toMatch(/^README_\d{8}_\d{6}_\d{3}$/)
  })

  it('should handle filename with multiple dots', () => {
    const result = generateUniqueFilename('archive.tar.gz')
    expect(result).toMatch(/^archive\.tar_\d{8}_\d{6}_\d{3}\.gz$/)
  })

  it('should handle hidden file starting with dot', () => {
    const result = generateUniqueFilename('.bashrc')
    expect(result).toMatch(/^\.bashrc_\d{8}_\d{6}_\d{3}$/)
  })

  it('should handle hidden file with extension', () => {
    // .config.txt: lastIndexOf('.') returns 7, extIndex > 0 => name='.config', ext='.txt'
    const result = generateUniqueFilename('.config.txt')
    expect(result).toMatch(/^\.config_\d{8}_\d{6}_\d{3}\.txt$/)
  })

  it('should handle filename ending with dot', () => {
    // 'file.': lastIndexOf('.') returns 4, extIndex > 0 => name='file', ext='.'
    const result = generateUniqueFilename('file.')
    expect(result).toMatch(/^file_\d{8}_\d{6}_\d{3}\.$/)
  })

  it('should handle empty string', () => {
    // '': lastIndexOf('.') returns -1, extIndex > 0 is false => name='', ext=''
    const result = generateUniqueFilename('')
    expect(result).toMatch(/^_\d{8}_\d{6}_\d{3}$/)
  })

  it('should handle filename with spaces', () => {
    const result = generateUniqueFilename('my document.pdf')
    expect(result).toMatch(/^my document_\d{8}_\d{6}_\d{3}\.pdf$/)
  })
})
