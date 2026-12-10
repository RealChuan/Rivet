import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { parseHostPublicKey } from './host-key.js'

// ssh2 的 ed25519 生成器偶发产出 50 字节的截断 blob，parseKey 会随机失败；固定公钥保证测试稳定。
const publicKey = 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAILH+vIAsLHT6rR/MGR3mfOIDeKoYBqQtaUvgyanu2d1E'
const encoded = publicKey.split(' ')[1] ?? ''
const blob = Buffer.from(encoded, 'base64')
const expectedFingerprint = `SHA256:${createHash('sha256')
  .update(blob)
  .digest('base64')
  .replace(/=+$/, '')}`

describe('parseHostPublicKey', () => {
  it('parses an OpenSSH public key string', () => {
    expect(parseHostPublicKey(publicKey)).toEqual({
      algorithm: 'ssh-ed25519',
      fingerprint: expectedFingerprint,
    })
  })

  it('parses the raw Buffer form used by ssh2.hostVerifier', () => {
    expect(parseHostPublicKey(blob)).toEqual({
      algorithm: 'ssh-ed25519',
      fingerprint: expectedFingerprint,
    })
  })

  it('rejects a malformed key', () => {
    expect(() => parseHostPublicKey('not-a-key')).toThrow()
    expect(() => parseHostPublicKey(Buffer.from('garbage'))).toThrow()
  })
})
