import { describe, expect, it } from 'vitest'
import {
  connectRequestSchema,
  openTerminalRequestSchema,
  terminalBytesSchema,
  transferTaskSchema,
} from './ipc.js'

const connection = {
  id: 'c1',
  name: 'Server',
  protocol: 'sftp',
  host: 'example.com',
  port: 22,
  username: 'user',
  authKind: 'password',
}

const task = {
  id: 't1',
  sessionId: 's1',
  direction: 'upload',
  localPath: '/local/a.txt',
  remotePath: '/remote/a.txt',
  itemName: 'a.txt',
  itemType: 'file',
  status: 'waiting',
  fileSize: 1,
  transferredSize: 0,
  createdAt: 1,
}

describe('ipc schemas', () => {
  it('connectRequest 校验连接必填字段与端口范围', () => {
    expect(connectRequestSchema.safeParse({ connection }).success).toBe(true)
    expect(
      connectRequestSchema.safeParse({ connection: { ...connection, host: '' } }).success,
    ).toBe(false)
    expect(
      connectRequestSchema.safeParse({ connection: { ...connection, port: 70000 } }).success,
    ).toBe(false)
    expect(
      connectRequestSchema.safeParse({ connection: { ...connection, protocol: 'ftp' } }).success,
    ).toBe(false)
  })

  it('transferTask 校验必填字段与数值范围', () => {
    expect(transferTaskSchema.safeParse(task).success).toBe(true)
    expect(transferTaskSchema.safeParse({ id: '1' }).success).toBe(false)
    expect(transferTaskSchema.safeParse({ ...task, fileSize: -1 }).success).toBe(false)
    expect(transferTaskSchema.safeParse({ ...task, direction: 'sideways' }).success).toBe(false)
  })

  it('terminal 入参拒绝非法尺寸与非字节输入', () => {
    expect(
      openTerminalRequestSchema.safeParse({
        terminalId: 't1',
        sessionId: 's1',
        cols: 80,
        rows: 24,
      }).success,
    ).toBe(true)
    expect(
      openTerminalRequestSchema.safeParse({
        terminalId: 't1',
        sessionId: 's1',
        cols: 0,
        rows: 24,
      }).success,
    ).toBe(false)
    expect(terminalBytesSchema.safeParse(new Uint8Array([1, 2])).success).toBe(true)
    expect(terminalBytesSchema.safeParse('abc').success).toBe(false)
    expect(terminalBytesSchema.safeParse({ length: 1 }).success).toBe(false)
  })
})
