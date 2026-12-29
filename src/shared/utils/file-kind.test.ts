import { describe, expect, it } from 'vitest'
import { FILE_FORMAT_REGISTRY } from '../constants/file-format.js'
import { FILE_KIND, FILE_KIND_ORDER } from '../constants/file-kind.js'
import { FILE_TYPE } from '../constants/ui.js'
import { fileKindOf, fileKindOfName, isFileKind } from './file-kind.js'
import { imageMimeTypeOf } from './image.js'
import { playableMediaKindOf } from './media.js'

describe('file kind utils', () => {
  it('maps extensions to coarse kinds', () => {
    expect(fileKindOfName('photo.JPG')).toBe(FILE_KIND.IMAGE)
    expect(fileKindOfName('movie.mp4')).toBe(FILE_KIND.VIDEO)
    expect(fileKindOfName('song.flac')).toBe(FILE_KIND.AUDIO)
    expect(fileKindOfName('clip.m2ts')).toBe(FILE_KIND.VIDEO)
    expect(fileKindOfName('track.ac3')).toBe(FILE_KIND.AUDIO)
    expect(fileKindOfName('bundle.zip')).toBe(FILE_KIND.ARCHIVE)
    expect(fileKindOfName('report.xlsx')).toBe(FILE_KIND.SPREADSHEET)
    expect(fileKindOfName('deck.pptx')).toBe(FILE_KIND.PRESENTATION)
    expect(fileKindOfName('main.tsx')).toBe(FILE_KIND.CODE)
    expect(fileKindOfName('config.yaml')).toBe(FILE_KIND.DOCUMENT)
    expect(fileKindOfName('dump.sqlite')).toBe(FILE_KIND.OTHER)
    expect(fileKindOfName('id_rsa.pem')).toBe(FILE_KIND.OTHER)
    expect(fileKindOfName('notes.txt')).toBe(FILE_KIND.DOCUMENT)
    expect(fileKindOfName('manual.pdf')).toBe(FILE_KIND.PDF)
    expect(fileKindOfName('setup.exe')).toBe(FILE_KIND.EXECUTABLE)
    expect(fileKindOfName('font.woff2')).toBe(FILE_KIND.FONT)
    expect(fileKindOfName('scan.heic')).toBe(FILE_KIND.IMAGE)
    expect(fileKindOfName('photo.jfif')).toBe(FILE_KIND.IMAGE)
  })

  it('prefers conventional file names over extensions', () => {
    expect(fileKindOfName('.gitignore')).toBe(FILE_KIND.DOCUMENT)
    expect(fileKindOfName('.env')).toBe(FILE_KIND.DOCUMENT)
    expect(fileKindOfName('Dockerfile')).toBe(FILE_KIND.CODE)
    expect(fileKindOfName('README')).toBe(FILE_KIND.DOCUMENT)
  })

  it('classifies unknown, missing or unrecognized-dotfile names as other', () => {
    expect(fileKindOfName('archive.unknownext')).toBe(FILE_KIND.OTHER)
    expect(fileKindOfName('no-extension')).toBe(FILE_KIND.OTHER)
    expect(fileKindOfName('')).toBe(FILE_KIND.OTHER)
    expect(fileKindOfName('.unknownrc')).toBe(FILE_KIND.OTHER)
  })

  it('always classifies directories as directory', () => {
    expect(fileKindOf({ name: 'folder.png', type: FILE_TYPE.DIRECTORY })).toBe(FILE_KIND.DIRECTORY)
    expect(fileKindOf({ name: 'song.mp3', type: FILE_TYPE.FILE })).toBe(FILE_KIND.AUDIO)
  })

  it('keeps kind separate from decoding and playback capabilities', () => {
    expect(fileKindOfName('scan.tiff')).toBe(FILE_KIND.IMAGE)
    expect(imageMimeTypeOf('scan.tiff')).toBeUndefined()
    expect(fileKindOfName('clip.ts')).toBe(FILE_KIND.CODE)
    expect(playableMediaKindOf('clip.ts')).toBe('video')
  })

  it('classifies subtitles separately from playable media', () => {
    expect(fileKindOfName('movie.srt')).toBe(FILE_KIND.SUBTITLE)
    expect(fileKindOfName('movie.ASS')).toBe(FILE_KIND.SUBTITLE)
    expect(playableMediaKindOf('movie.srt')).toBeUndefined()
  })

  it('keeps image extensions owned by the image viewer', () => {
    const imageExtensions = Object.entries(FILE_FORMAT_REGISTRY)
      .filter(([, format]) => format.kind === FILE_KIND.IMAGE)
      .map(([extension, format]) => {
        expect(format.playableMedia).toBeUndefined()
        return extension
      })
    expect(imageExtensions.length).toBeGreaterThan(0)
    for (const extension of imageExtensions) {
      expect(fileKindOfName(`photo.${extension}`)).toBe(FILE_KIND.IMAGE)
    }
    expect(imageExtensions).toContain('png')
  })

  it('splits executables, packages, disk images and shortcuts across platforms', () => {
    expect(fileKindOfName('setup.exe')).toBe(FILE_KIND.EXECUTABLE)
    expect(fileKindOfName('driver.msi')).toBe(FILE_KIND.PACKAGE)
    expect(fileKindOfName('app.deb')).toBe(FILE_KIND.PACKAGE)
    expect(fileKindOfName('app.apk')).toBe(FILE_KIND.PACKAGE)
    expect(fileKindOfName('disk.iso')).toBe(FILE_KIND.DISK_IMAGE)
    expect(fileKindOfName('disk.vmdk')).toBe(FILE_KIND.DISK_IMAGE)
    expect(fileKindOfName('launcher.desktop')).toBe(FILE_KIND.SHORTCUT)
    expect(fileKindOfName('shortcut.lnk')).toBe(FILE_KIND.SHORTCUT)
    expect(fileKindOfName('bookmark.webloc')).toBe(FILE_KIND.SHORTCUT)
  })

  it('covers additional fonts, office files and code extensions', () => {
    expect(fileKindOfName('font.ttc')).toBe(FILE_KIND.FONT)
    expect(fileKindOfName('page.pages')).toBe(FILE_KIND.DOCUMENT)
    expect(fileKindOfName('sheet.numbers')).toBe(FILE_KIND.SPREADSHEET)
    expect(fileKindOfName('main.zig')).toBe(FILE_KIND.CODE)
    expect(fileKindOfName('schema.graphql')).toBe(FILE_KIND.CODE)
  })

  it('orders every kind and puts directory first', () => {
    expect(FILE_KIND_ORDER[0]).toBe(FILE_KIND.DIRECTORY)
    expect(new Set(FILE_KIND_ORDER)).toEqual(new Set(Object.values(FILE_KIND)))
  })

  it('guards kind strings for filter values', () => {
    expect(isFileKind(FILE_KIND.IMAGE)).toBe(true)
    expect(isFileKind('all')).toBe(false)
    expect(isFileKind('unknown')).toBe(false)
  })
})
