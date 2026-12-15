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

  it('解析挂载点容量、文件系统并与 lsblk 硬件信息关联', () => {
    const stdout = [
      '@@mounts',
      'Filesystem     1024-blocks    Used Available Capacity Mounted on',
      '/dev/nvme0n1p2     1024000  400000    600000      40% /',
      '/dev/sdb1          2000000 1900000    100000      95% /data',
      'tmpfs               100000       0    100000       0% /run',
      '/dev/sdc1            50000   10000     40000      20% /mnt/with\\040space',
      '@@mountinfo',
      '/\text4\trw,relatime',
      '/data\txfs\tro,relatime',
      '/run\ttmpfs\trw,nosuid',
      '/mnt/with\\040space\text4\trw',
      '@@disks',
      'NAME="nvme0n1" ROTA="0" TRAN="nvme" MODEL="Samsung SSD 990 PRO 2TB" SERIAL="S6Z1NJ0T"',
      'NAME="sdb" ROTA="1" TRAN="sata" MODEL="WDC WD20EARX" SERIAL="WD-WCAZA123"',
      'NAME="loop0" ROTA="0" TRAN="" MODEL="" SERIAL=""',
    ].join('\n')

    const storages = parseSystemInfo(stdout).storages
    expect(storages?.map((storage) => storage.mounts[0]?.mountPoint)).toEqual([
      '/',
      '/data',
      '/mnt/with space',
    ])
    expect(storages?.[0]).toMatchObject({
      id: 'dev:/dev/nvme0n1p2',
      name: '/dev/nvme0n1p2',
      fsType: 'ext4',
      totalBytes: 1024000 * 1024,
      usedBytes: 400000 * 1024,
      freeBytes: 600000 * 1024,
      kind: 'ssd',
      interface: 'nvme',
      model: 'Samsung SSD 990 PRO 2TB',
      serial: 'S6Z1NJ0T',
      physicalDisks: ['nvme0n1'],
    })
    expect(storages?.[0]?.mounts).toEqual([
      { mountPoint: '/', device: '/dev/nvme0n1p2', usedBytes: 400000 * 1024 },
    ])
    expect(storages?.[1]).toMatchObject({
      id: 'dev:/dev/sdb1',
      fsType: 'xfs',
      kind: 'hdd',
      interface: 'sata',
      physicalDisks: ['sdb'],
    })
    expect(storages?.[1]?.mounts[0]).toMatchObject({
      mountPoint: '/data',
      device: '/dev/sdb1',
      readOnly: true,
    })
    expect(storages?.[2]?.physicalDisks).toBeUndefined()
  })

  it('lsblk 缺失时用 sysfs 的制表符格式', () => {
    const stdout = [
      '@@mounts',
      'Filesystem 1024-blocks Used Available Capacity Mounted on',
      '/dev/sda1 102400 51200 51200 50% /srv',
      '@@disks',
      'sda\t0\tINTEL SSDSC2KB\tPHYF123',
    ].join('\n')

    expect(parseSystemInfo(stdout).storages).toEqual([
      {
        id: 'dev:/dev/sda1',
        name: '/dev/sda1',
        totalBytes: 102400 * 1024,
        usedBytes: 51200 * 1024,
        freeBytes: 51200 * 1024,
        kind: 'ssd',
        model: 'INTEL SSDSC2KB',
        serial: 'PHYF123',
        physicalDisks: ['sda'],
        mounts: [{ mountPoint: '/srv', device: '/dev/sda1', usedBytes: 51200 * 1024 }],
      },
    ])
  })

  it('虚拟总线上的 rotational=1 不标记为 HDD', () => {
    const stdout = [
      '@@mounts',
      'Filesystem 1024-blocks Used Available Capacity Mounted on',
      '/dev/vda1 1024 512 512 50% /',
      '@@disks',
      'NAME="vda" ROTA="1" TRAN="virtio" MODEL="" SERIAL=""',
    ].join('\n')

    const storage = parseSystemInfo(stdout).storages?.[0]
    expect(storage).toMatchObject({
      id: 'dev:/dev/vda1',
      name: '/dev/vda1',
      interface: 'virtio',
      physicalDisks: ['vda'],
    })
    expect(storage?.kind).toBeUndefined()
    expect(storage?.mounts[0]?.mountPoint).toBe('/')
  })

  it('没有 /proc/mounts 时按设备名过滤掉映射与 devfs', () => {
    const stdout = [
      '@@mounts',
      'Filesystem 1024-blocks Used Available Capacity Mounted on',
      'map auto_home 0 0 0 100% /System/Volumes/Data/home',
      'devfs 200 200 0 100% /dev',
      '/dev/disk3s1s1 971350180 12000000 900000000 2% /',
    ].join('\n')

    expect(
      parseSystemInfo(stdout).storages?.flatMap((storage) =>
        storage.mounts.map((mount) => mount.mountPoint),
      ),
    ).toEqual(['/'])
  })

  it('同一 ZFS 池的多个数据集合并为一个存储单元，容量只统计一次', () => {
    const stdout = [
      '@@mounts',
      'Filesystem 1024-blocks Used Available Capacity Mounted on',
      'zroot720c8/home 50100 100 50000 1% /home',
      '/dev/sda2 100000 30000 70000 30% /boot/efi',
      'zroot720c8/ROOT/oss 53000 3000 50000 6% /',
      '@@mountinfo',
      '/home\tzfs\trw',
      '/boot/efi\tvfat\trw',
      '/\tzfs\trw',
      '@@disks',
      'NAME="sda" ROTA="0" TRAN="sata" MODEL="Virtual disk" SERIAL=""',
      '@@zpools',
      '  pool: zroot720c8',
      ' state: ONLINE',
      'config:',
      '',
      '        NAME        STATE     READ WRITE CKSUM',
      '        zroot720c8  ONLINE       0     0     0',
      '          /dev/sda3  ONLINE       0     0     0',
      '',
      'errors: No known data errors',
    ].join('\n')

    expect(parseSystemInfo(stdout).storages).toEqual([
      {
        id: 'zfs:zroot720c8',
        name: 'zroot720c8',
        fsType: 'zfs',
        totalBytes: 53100 * 1024,
        usedBytes: 3100 * 1024,
        freeBytes: 50000 * 1024,
        physicalDisks: ['sda'],
        mounts: [
          {
            mountPoint: '/',
            device: 'zroot720c8/ROOT/oss',
            usedBytes: 3000 * 1024,
          },
          {
            mountPoint: '/home',
            device: 'zroot720c8/home',
            usedBytes: 100 * 1024,
          },
        ],
      },
      {
        id: 'dev:/dev/sda2',
        name: '/dev/sda2',
        fsType: 'vfat',
        totalBytes: 100000 * 1024,
        usedBytes: 30000 * 1024,
        freeBytes: 70000 * 1024,
        kind: 'ssd',
        interface: 'sata',
        model: 'Virtual disk',
        physicalDisks: ['sda'],
        mounts: [
          {
            mountPoint: '/boot/efi',
            device: '/dev/sda2',
            usedBytes: 30000 * 1024,
          },
        ],
      },
    ])
  })

  it('ZFS 池跨多块物理盘时列出全部物理盘并去重', () => {
    const stdout = [
      '@@mounts',
      'Filesystem 1024-blocks Used Available Capacity Mounted on',
      'zpool/data 100000 40000 60000 40% /data',
      '@@mountinfo',
      '/data\tzfs\trw',
      '@@zpools',
      '  pool: zpool',
      ' state: ONLINE',
      'config:',
      '',
      '        NAME        STATE     READ WRITE CKSUM',
      '        zpool       ONLINE       0     0     0',
      '          mirror-0  ONLINE       0     0     0',
      '            /dev/sda3  ONLINE     0     0     0',
      '            /dev/sdb1  ONLINE     0     0     0',
      '          /dev/sda3  ONLINE       0     0     0',
      '',
      'errors: No known data errors',
    ].join('\n')

    expect(parseSystemInfo(stdout).storages?.[0]?.physicalDisks).toEqual(['sda', 'sdb'])
  })

  it('同一物理盘的分区保持相邻，系统盘分区在前，其余按盘名排序', () => {
    const stdout = [
      '@@mounts',
      'Filesystem 1024-blocks Used Available Capacity Mounted on',
      '/dev/mapper/nas-data 4000000 120000 3880000 3% /mnt/nas/data',
      '/dev/sdb1 10000000 250000 9750000 3% /mnt/disk2',
      '/dev/sda2 56000 3600 52400 6% /mnt',
      '/dev/sda1 3350000 650000 2700000 19% /',
      '@@mountinfo',
      '/mnt/nas/data\txfs\trw',
      '/mnt/disk2\text4\trw',
      '/mnt\txfs\trw',
      '/\tbtrfs\trw',
      '@@disks',
      'NAME="sda" ROTA="0" TRAN="sata" MODEL="Virtual disk" SERIAL=""',
      'NAME="sdb" ROTA="0" TRAN="sata" MODEL="Other disk" SERIAL=""',
    ].join('\n')

    const storages = parseSystemInfo(stdout).storages
    expect(storages?.map((storage) => storage.mounts[0]?.mountPoint)).toEqual([
      '/',
      '/mnt',
      '/mnt/disk2',
      '/mnt/nas/data',
    ])
    expect(storages?.map((storage) => storage.physicalDisks)).toEqual([
      ['sda'],
      ['sda'],
      ['sdb'],
      undefined,
    ])
  })

  it('同一块设备的多个挂载路径合并为一个存储单元，不重复累加已用量', () => {
    const stdout = [
      '@@mounts',
      'Filesystem 1024-blocks Used Available Capacity Mounted on',
      '/dev/sdb1 100000 40000 60000 40% /',
      '/dev/sdb1 100000 40000 60000 40% /mnt/bind',
      '@@mountinfo',
      '/\text4\trw',
      '/mnt/bind\text4\tro',
    ].join('\n')

    expect(parseSystemInfo(stdout).storages).toEqual([
      {
        id: 'dev:/dev/sdb1',
        name: '/dev/sdb1',
        fsType: 'ext4',
        totalBytes: 100000 * 1024,
        usedBytes: 40000 * 1024,
        freeBytes: 60000 * 1024,
        mounts: [
          {
            mountPoint: '/',
            device: '/dev/sdb1',
            usedBytes: 40000 * 1024,
          },
          {
            mountPoint: '/mnt/bind',
            device: '/dev/sdb1',
            usedBytes: 40000 * 1024,
            readOnly: true,
          },
        ],
      },
    ])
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
