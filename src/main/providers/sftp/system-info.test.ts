import { describe, expect, it } from 'vitest'
import { parseSystemInfo, toDiskUsage } from './system-info.js'

describe('parseSystemInfo', () => {
  it('解析 Linux 的 os-release 与 /proc 字段', () => {
    const stdout = [
      '@@os',
      '"Ubuntu 24.04.1 LTS"',
      '@@uname',
      'Linux',
      '6.8.0-45-generic',
      'x86_64',
      'web-01',
      '@@virt',
      'kvm',
      '@@ips',
      '10.1.1.127',
      '172.17.0.1',
      '127.0.0.1',
      '::1',
      'fe80::1%eth0',
      '10.1.1.127',
      '@@uptime',
      '372300.5',
      '@@now',
      '1717000000',
      '@@load',
      '0.42 0.38 0.31',
      '@@cpu',
      '8',
      '@@cpumodel',
      'Intel(R) Xeon(R) CPU E5-2680 v3 @ 2.50GHz',
      '@@mem',
      'MemTotal: 8192000 kB',
      'MemAvailable: 4096000 kB',
      'SwapTotal: 2097152 kB',
      'SwapFree: 1048576 kB',
      '@@cpustat',
      'cpu  100 0 50 850 10 0 0 0 0 0',
      'cpu  120 0 60 900 10 0 0 0 0 0',
    ].join('\n')

    expect(parseSystemInfo(stdout)).toEqual({
      os: 'Ubuntu 24.04.1 LTS',
      hostname: 'web-01',
      kernel: '6.8.0-45-generic',
      arch: 'x86_64',
      virtualization: 'KVM',
      ips: ['10.1.1.127', '172.17.0.1', 'fe80::1'],
      cpuModel: 'Intel(R) Xeon(R) CPU E5-2680 v3 @ 2.50GHz',
      cpuUsagePercent: 37.5,
      uptimeSeconds: 372301,
      cpuCount: 8,
      load: { one: 0.42, five: 0.38, fifteen: 0.31 },
      memory: { totalBytes: 8192000 * 1024, availableBytes: 4096000 * 1024 },
      swap: { totalBytes: 2097152 * 1024, freeBytes: 1048576 * 1024 },
    })
  })

  it('macOS 用 sysctl 开机时间换算 uptime', () => {
    const stdout = [
      '@@os',
      '',
      '@@uname',
      'Darwin',
      '23.5.0',
      'arm64',
      'mac',
      '@@uptime',
      '{ sec = 1717000000, usec = 0 }',
      '@@now',
      '1717003600',
      '@@load',
      '{ 0.42 0.38 0.31 }',
      '@@cpu',
      '10',
      '@@mem',
      '',
    ].join('\n')

    expect(parseSystemInfo(stdout)).toEqual({
      os: 'Darwin',
      hostname: 'mac',
      kernel: '23.5.0',
      arch: 'arm64',
      uptimeSeconds: 3600,
      cpuCount: 10,
      load: { one: 0.42, five: 0.38, fifteen: 0.31 },
    })
  })

  it('命令没有输出时返回空对象', () => {
    expect(parseSystemInfo('')).toEqual({})
  })

  it('MemAvailable 缺失时退回 MemFree', () => {
    const stdout = ['@@mem', 'MemTotal: 2048 kB', 'MemFree: 512 kB'].join('\n')

    expect(parseSystemInfo(stdout).memory).toEqual({
      totalBytes: 2048 * 1024,
      availableBytes: 512 * 1024,
    })
  })

  it('cpustat 不足两行时不推算 CPU 使用率', () => {
    expect(
      parseSystemInfo(['@@cpustat', 'cpu  1 2 3 4'].join('\n')).cpuUsagePercent,
    ).toBeUndefined()
  })

  it('物理机与未启用 swap 时不返回虚拟化和交换字段', () => {
    const stdout = [
      '@@virt',
      'none',
      '@@mem',
      'MemTotal: 2048 kB',
      'MemAvailable: 1024 kB',
      'SwapTotal: 0 kB',
      'SwapFree: 0 kB',
    ].join('\n')

    const info = parseSystemInfo(stdout)
    expect(info.virtualization).toBeUndefined()
    expect(info.swap).toBeUndefined()
  })
})

describe('toDiskUsage', () => {
  it('把 statvfs 块换算成字节', () => {
    expect(
      toDiskUsage({
        blockSize: 4096,
        fragmentSize: 4096,
        blocks: 1000,
        freeBlocks: 400,
        availableBlocks: 300,
      }),
    ).toEqual({ usedBytes: 4096 * 600, freeBytes: 4096 * 300 })
  })

  it('fragmentSize 为 0 时退回 blockSize', () => {
    expect(
      toDiskUsage({
        blockSize: 1024,
        fragmentSize: 0,
        blocks: 10,
        freeBlocks: 4,
        availableBlocks: 3,
      }),
    ).toEqual({ usedBytes: 1024 * 6, freeBytes: 1024 * 3 })
  })

  it('扩展不可用或数据不可信时返回 undefined', () => {
    expect(toDiskUsage(null)).toBeUndefined()
    expect(
      toDiskUsage({
        blockSize: 4096,
        fragmentSize: 4096,
        blocks: 0,
        freeBlocks: 0,
        availableBlocks: 0,
      }),
    ).toBeUndefined()
  })
})
