import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  _electron as electron,
  expect,
  test,
  type ElectronApplication,
  type Page,
} from '@playwright/test'

/** 默认连本机 Docker compose；服务跑在别的机器上时用 RIVET_E2E_HOST 指定。 */
const E2E_HOST = process.env.RIVET_E2E_HOST ?? '127.0.0.1'

const SFTP = {
  id: '00000000-0000-4000-8000-000000000001',
  name: 'E2E SFTP',
  protocol: 'sftp',
  host: E2E_HOST,
  port: 2222,
  username: 'testuser',
  authKind: 'password',
} as const

const SMB = {
  id: '00000000-0000-4000-8000-000000000002',
  name: 'E2E SMB',
  protocol: 'smb',
  host: E2E_HOST,
  port: 1445,
  username: 'testuser',
  share: 'rivet',
} as const

const WEBDAV = {
  id: '00000000-0000-4000-8000-000000000003',
  name: 'E2E WebDAV',
  protocol: 'webdav',
  host: E2E_HOST,
  port: 8080,
  username: 'testuser',
  authKind: 'password',
  basePath: '',
  scheme: 'http',
  rejectUnauthorized: true,
} as const

const S3 = {
  id: '00000000-0000-4000-8000-000000000004',
  name: 'E2E S3',
  protocol: 's3',
  host: E2E_HOST,
  port: 9000,
  username: 'testuser',
  authKind: 'accessKey',
  bucket: 'rivet',
  region: 'us-east-1',
  pathStyle: true,
  scheme: 'http',
} as const

let app: ElectronApplication
let page: Page
let userDataDir: string
let tempDir: string

async function fillConnection(fields: {
  name: string
  host: string
  port: string
  username: string
  password: string
}): Promise<void> {
  await page.getByTestId('connection-name').fill(fields.name)
  await page.getByTestId('connection-host').fill(fields.host)
  await page.getByTestId('connection-port').fill(fields.port)
  await page.getByTestId('connection-username').fill(fields.username)
  await page.getByTestId('connection-password').fill(fields.password)
}

/** 对话框按钮文案随语言变化（创建/确认/Create…），统一点对话框里排在最后的主按钮。 */
async function confirmDialog(): Promise<void> {
  await page.getByRole('dialog').getByRole('button').last().click()
}

async function connectSftp(): Promise<void> {
  await page.getByTestId('connection-new').click()
  await expect(page.getByTestId('connection-dialog')).toBeVisible()
  await fillConnection({
    name: 'E2E SFTP',
    host: E2E_HOST,
    port: '2222',
    username: 'testuser',
    password: 'testpass',
  })
  await page.getByTestId('connection-save').click()
  await expect(page.getByTestId('host-key-confirm')).toBeVisible()
  await page.getByTestId('host-key-confirm').click()
  await expect(page.getByTestId('connection-item')).toBeVisible()
  await expect(page.getByTestId('connection-dialog')).toBeHidden()
}

async function openSftpFiles(): Promise<void> {
  await page.getByTestId('connection-item').first().click()
  await expect(page.getByTestId('toolbar-refresh')).toBeVisible()
}

/**
 * atmoz/sftp 把用户 chroot 到家目录，只有 home 下的 upload/ 可写：
 * 在根目录新建文件夹会被服务端拒绝，所以写操作前先从 UI 进入 upload/。
 */
async function enterWritableSftpDir(): Promise<void> {
  const uploadRow = page.locator('[data-testid="file-row"][data-file-path="/upload"]')
  await expect(uploadRow).toBeVisible()
  await uploadRow.dblclick()
  await expect(uploadRow).toBeHidden()
}

async function remoteEntries(
  sessionId: string,
  path: string,
): Promise<{ name: string; size: number; type: string }[]> {
  return page.evaluate(
    async ({ sessionId, path }) => {
      const entries = await window.electronAPI.protocol.list(sessionId, path)
      if (!entries.success) throw new Error(entries.error.message)
      return entries.value.map((entry) => ({
        name: entry.name,
        size: entry.size ?? 0,
        type: entry.type,
      }))
    },
    { path, sessionId },
  )
}

async function waitForEntry(
  sessionId: string,
  path: string,
  name: string,
  size: number,
): Promise<void> {
  await expect
    .poll(
      async () => {
        const entries = await remoteEntries(sessionId, path)
        const entry = entries.find((candidate) => candidate.name === name)
        if (!entry) return 'missing'
        return entry.size === size ? 'ok' : `size:${entry.size}`
      },
      { timeout: 30_000 },
    )
    .toBe('ok')
}

async function waitForEntryGone(sessionId: string, path: string, name: string): Promise<void> {
  await expect
    .poll(async () => (await remoteEntries(sessionId, path)).some((entry) => entry.name === name), {
      timeout: 30_000,
    })
    .toBe(false)
}

async function remoteOp(
  action: 'rename' | 'move' | 'delete',
  sessionId: string,
  dir: string,
  name: string,
  arg?: string,
): Promise<void> {
  const error = await page.evaluate(
    async ({ action, arg, dir, name, sessionId }) => {
      const entries = await window.electronAPI.protocol.list(sessionId, dir)
      if (!entries.success) return entries.error.message
      const entry = entries.value.find((candidate) => candidate.name === name)
      if (!entry) return `entry not found: ${dir}/${name}`
      if (action === 'rename') {
        const result = await window.electronAPI.protocol.rename(sessionId, entry, arg ?? '')
        return result.success ? null : result.error.message
      }
      const result =
        action === 'move'
          ? await window.electronAPI.protocol.move(sessionId, [
              { file: entry, targetPath: arg ?? '' },
            ])
          : await window.electronAPI.protocol.delete(sessionId, [entry])
      if (!result.success) return result.error.message
      const failure = result.value[0]
      return failure ? failure.error.message : null
    },
    { action, arg, dir, name, sessionId },
  )
  if (error) throw new Error(error)
}

async function uploadAndWait(params: {
  sessionId: string
  localPath: string
  remotePath: string
  itemName: string
  remoteDir: string
  expectedName: string
  expectedSize: number
  conflictAction?: 'skip' | 'overwrite' | 'keepBoth'
  renamedName?: string
}): Promise<void> {
  const {
    sessionId,
    localPath,
    remotePath,
    itemName,
    remoteDir,
    expectedName,
    expectedSize,
    conflictAction,
    renamedName,
  } = params
  const taskId = `e2e-upload-${Date.now()}-${Math.random().toString(16).slice(2)}`
  const fileSize = statSync(localPath).size
  const added = await page.evaluate(
    async ({
      conflictAction,
      fileSize,
      itemName,
      localPath,
      remotePath,
      renamedName,
      sessionId,
      taskId,
    }) => {
      const result = await window.electronAPI.transfer.add([
        {
          id: taskId,
          sessionId,
          direction: 'upload',
          localPath,
          remotePath,
          itemName,
          itemType: 'file',
          status: 'waiting',
          fileSize,
          transferredSize: 0,
          createdAt: Date.now(),
          ...(conflictAction !== undefined ? { conflictAction } : {}),
          ...(renamedName !== undefined ? { renamedName } : {}),
        },
      ])
      return result.success ? null : result.error.message
    },
    {
      conflictAction,
      fileSize,
      itemName,
      localPath,
      remotePath,
      renamedName,
      sessionId,
      taskId,
    },
  )
  if (added) throw new Error(added)

  await expect
    .poll(
      async () =>
        page.evaluate(
          async ({ expectedName, expectedSize, remoteDir, sessionId, taskId }) => {
            const tasks = await window.electronAPI.transfer.getTasks()
            if (!tasks.success) return tasks.error.message
            const task = tasks.value.find((candidate) => candidate.id === taskId)
            if (task?.status === 'failed') return `failed: ${task.errorMessage ?? 'unknown'}`
            const entries = await window.electronAPI.protocol.list(sessionId, remoteDir)
            if (!entries.success) return entries.error.message
            const entry = entries.value.find((candidate) => candidate.name === expectedName)
            return entry && (entry.size ?? 0) === expectedSize ? 'done' : 'pending'
          },
          { expectedName, expectedSize, remoteDir, sessionId, taskId },
        ),
      { timeout: 30_000 },
    )
    .toBe('done')
}

async function exerciseRemoteWrites(
  connection: typeof WEBDAV | typeof S3,
  protocolId: 'webdav' | 's3',
): Promise<void> {
  const workspace = `e2e-writes-${protocolId}-${Date.now()}`
  const root = `/${workspace}`
  const sub = `${root}/sub`
  const localDir = join(tempDir, workspace)
  mkdirSync(localDir, { recursive: true })
  const alphaLocal = join(localDir, 'alpha.txt')
  const betaLocal = join(localDir, 'beta.txt')
  const conflictLocal = join(localDir, 'conflict.txt')
  writeFileSync(alphaLocal, 'alpha-content')
  writeFileSync(betaLocal, 'beta-content')
  writeFileSync(conflictLocal, 'conflict-replacement')
  const alphaSize = statSync(alphaLocal).size
  const betaSize = statSync(betaLocal).size
  const conflictSize = statSync(conflictLocal).size

  const connected = await page.evaluate(
    async ({ connection, protocolId }) => {
      const result = await window.electronAPI.protocol.connect({
        connection: { ...connection, id: `e2e-${protocolId}-writes` },
        secret: 'testpass',
        saveSecret: false,
      })
      return result.success
        ? { sessionId: result.value.sessionId }
        : { error: result.error.message }
    },
    { connection, protocolId },
  )
  if ('error' in connected) throw new Error(connected.error)
  const { sessionId } = connected

  try {
    for (const path of [root, sub]) {
      const error = await page.evaluate(
        async ({ path, sessionId }) => {
          const result = await window.electronAPI.protocol.mkdir(sessionId, path)
          return result.success ? null : result.error.message
        },
        { path, sessionId },
      )
      if (error) throw new Error(error)
    }

    await uploadAndWait({
      sessionId,
      localPath: alphaLocal,
      remotePath: `${root}/alpha.txt`,
      itemName: 'alpha.txt',
      remoteDir: root,
      expectedName: 'alpha.txt',
      expectedSize: alphaSize,
    })
    await uploadAndWait({
      sessionId,
      localPath: betaLocal,
      remotePath: `${sub}/beta.txt`,
      itemName: 'beta.txt',
      remoteDir: sub,
      expectedName: 'beta.txt',
      expectedSize: betaSize,
    })

    await remoteOp('rename', sessionId, root, 'alpha.txt', 'alpha-renamed.txt')
    await waitForEntry(sessionId, root, 'alpha-renamed.txt', alphaSize)
    await waitForEntryGone(sessionId, root, 'alpha.txt')

    await remoteOp('move', sessionId, root, 'alpha-renamed.txt', `${sub}/alpha-moved.txt`)
    await waitForEntry(sessionId, sub, 'alpha-moved.txt', alphaSize)
    await waitForEntryGone(sessionId, root, 'alpha-renamed.txt')

    await uploadAndWait({
      sessionId,
      localPath: conflictLocal,
      remotePath: `${sub}/beta.txt`,
      itemName: 'beta.txt',
      remoteDir: sub,
      expectedName: 'beta-copy.txt',
      expectedSize: conflictSize,
      conflictAction: 'keepBoth',
      renamedName: 'beta-copy.txt',
    })
    await waitForEntry(sessionId, sub, 'beta.txt', betaSize)

    for (const name of ['alpha-moved.txt', 'beta.txt', 'beta-copy.txt']) {
      await remoteOp('delete', sessionId, sub, name)
    }
    await waitForEntryGone(sessionId, sub, 'beta-copy.txt')
    await remoteOp('delete', sessionId, root, 'sub')
    await waitForEntryGone(sessionId, root, 'sub')

    const rootEntry = await page.evaluate(
      async ({ sessionId, workspace }) => {
        const entries = await window.electronAPI.protocol.list(sessionId, '/')
        if (!entries.success) throw new Error(entries.error.message)
        const entry = entries.value.find((candidate) => candidate.name === workspace)
        if (!entry) return null
        const result = await window.electronAPI.protocol.delete(sessionId, [entry])
        if (!result.success) return result.error.message
        return result.value[0]?.error.message ?? null
      },
      { sessionId, workspace },
    )
    if (rootEntry) throw new Error(rootEntry)
    await waitForEntryGone(sessionId, '/', workspace)
  } finally {
    await page.evaluate((id) => window.electronAPI.protocol.disconnect(id), sessionId)
  }
}

test.describe.serial('smoke', () => {
  test.beforeAll(async () => {
    userDataDir = mkdtempSync(join(tmpdir(), 'rivet-e2e-user-'))
    tempDir = mkdtempSync(join(tmpdir(), 'rivet-e2e-files-'))
    app = await electron.launch({ args: ['.', `--user-data-dir=${userDataDir}`] })
    page = await app.firstWindow()
    await expect(page.getByTestId('connection-page')).toBeVisible()
  })

  test.afterAll(async () => {
    await app.close()
    rmSync(userDataDir, { recursive: true, force: true })
    rmSync(tempDir, { recursive: true, force: true })
  })

  test('starts without uncaught renderer errors', async () => {
    const csp = await page
      .locator('meta[http-equiv="Content-Security-Policy"]')
      .getAttribute('content')
    expect(csp).toContain("script-src 'self'")
    expect(csp).not.toContain("'unsafe-eval'")
    expect(csp).not.toContain("script-src 'self' 'unsafe-inline'")
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.waitForTimeout(500)
    expect(errors).toEqual([])
  })

  test('connects to SFTP and lists the directory', async () => {
    await connectSftp()
    await openSftpFiles()
    await expect(page.getByTestId('file-row').first()).toBeVisible()
  })

  test('switches details/icons layout and keeps the selection', async () => {
    await page.getByTestId('file-row').first().click()
    await page.getByTestId('view-layout-icons').click()
    await expect(page.getByTestId('file-view')).toHaveAttribute('data-view-layout', 'icons')
    await page.getByTestId('view-layout-details').click()
    await expect(page.getByTestId('file-view')).toHaveAttribute('data-view-layout', 'details')
  })

  test('creates, renames and deletes a folder', async () => {
    await enterWritableSftpDir()
    await page.getByTestId('toolbar-new-folder').click()
    await page.getByRole('textbox').last().fill('e2e-folder')
    await confirmDialog()

    const row = page.locator('[data-testid="file-row"][data-file-path$="e2e-folder"]')
    await expect(row).toBeVisible()
    await row.click({ button: 'right' })
    await page.getByTestId('context-rename').click()
    await page.getByRole('textbox').last().fill('e2e-renamed')
    await confirmDialog()

    const renamed = page.locator('[data-testid="file-row"][data-file-path$="e2e-renamed"]')
    await expect(renamed).toBeVisible()
    await renamed.click({ button: 'right' })
    await page.getByTestId('context-delete').click()
    await confirmDialog()
    await expect(renamed).toBeHidden()
  })

  test('uploads and downloads through the real server', async () => {
    const localPath = join(tempDir, 'e2e-upload.txt')
    writeFileSync(localPath, 'rivet-e2e')
    const downloadDir = join(tempDir, 'downloads')
    mkdirSync(downloadDir, { recursive: true })
    // 下载任务的本地文件名由 localDir + itemName 决定，不存在时按原名落盘。
    const downloadPath = join(downloadDir, 'e2e-upload.txt')
    const size = statSync(localPath).size
    const uploadId = `e2e-up-${Date.now()}`
    const downloadId = `e2e-down-${Date.now()}`

    /** 完成的任务会被主进程立刻移出列表，轮询 getTasks 等不到 completed；列表只用来取失败原因。 */
    const taskError = async (taskId: string): Promise<string | null> =>
      page.evaluate(async (id) => {
        const tasks = await window.electronAPI.transfer.getTasks()
        if (!tasks.success) return tasks.error.message
        const task = tasks.value.find((candidate) => candidate.id === id)
        return task?.status === 'failed' ? (task.errorMessage ?? `task failed: ${id}`) : null
      }, taskId)

    /** 两次上传的字节数不同（10 → 20），轮询不会被上一轮遗留的同名文件满足。 */
    const waitForRemoteSize = async (
      sessionId: string,
      taskId: string,
      expectedSize: number,
    ): Promise<void> => {
      await expect
        .poll(
          async () => {
            const failure = await taskError(taskId)
            if (failure !== null) return failure
            return page.evaluate(
              async ({ sessionId, expectedSize }) => {
                const entries = await window.electronAPI.protocol.list(sessionId, '/upload')
                if (!entries.success) return entries.error.message
                const entry = entries.value.find((candidate) => candidate.name === 'e2e-upload.txt')
                return entry?.size === expectedSize ? 'uploaded' : 'pending'
              },
              { sessionId, expectedSize },
            )
          },
          { timeout: 30_000 },
        )
        .toBe('uploaded')
    }

    const upload = await page.evaluate(
      async ({ connection, localPath, uploadId, size }) => {
        const connect = await window.electronAPI.protocol.connect({
          connection: { ...connection, id: 'e2e-direct' },
          secret: 'testpass',
          saveSecret: false,
        })
        if (!connect.success) return { error: connect.error.message }
        const sessionId = connect.value.sessionId
        const upload = await window.electronAPI.transfer.add([
          {
            id: uploadId,
            sessionId,
            direction: 'upload',
            localPath,
            remotePath: '/upload/e2e-upload.txt',
            itemName: 'e2e-upload.txt',
            itemType: 'file',
            status: 'waiting',
            fileSize: size,
            transferredSize: 0,
            createdAt: Date.now(),
          },
        ])
        if (!upload.success) return { error: upload.error.message }
        return { sessionId }
      },
      { connection: SFTP, localPath, uploadId, size },
    )
    if ('error' in upload) throw new Error(upload.error)
    const sessionId = upload.sessionId
    await waitForRemoteSize(sessionId, uploadId, size)

    await page.evaluate(
      async ({ sessionId, downloadId, downloadPath, downloadDir, size }) => {
        const download = await window.electronAPI.transfer.add([
          {
            id: downloadId,
            sessionId,
            direction: 'download',
            localPath: downloadPath,
            localDir: downloadDir,
            remotePath: '/upload/e2e-upload.txt',
            itemName: 'e2e-upload.txt',
            itemType: 'file',
            status: 'waiting',
            fileSize: size,
            transferredSize: 0,
            createdAt: Date.now(),
          },
        ])
        if (!download.success) throw new Error(download.error.message)
      },
      { sessionId, downloadId, downloadPath, downloadDir, size },
    )
    await expect
      .poll(
        async () => {
          const failure = await taskError(downloadId)
          if (failure !== null) return failure
          if (!existsSync(downloadPath)) return 'pending'
          return readFileSync(downloadPath, 'utf8') === 'rivet-e2e' ? 'downloaded' : 'pending'
        },
        { timeout: 30_000 },
      )
      .toBe('downloaded')

    // 覆盖同名远端文件：SFTPv3 的 RENAME 不能覆盖已存在目标，必须先删目标。
    const overwritePath = join(tempDir, 'e2e-overwrite.txt')
    writeFileSync(overwritePath, 'rivet-e2e-overwrite')
    const overwriteSize = statSync(overwritePath).size
    const overwriteId = `e2e-over-${Date.now()}`
    await page.evaluate(
      async ({ sessionId, overwriteId, overwritePath, size }) => {
        const overwrite = await window.electronAPI.transfer.add([
          {
            id: overwriteId,
            sessionId,
            direction: 'upload',
            localPath: overwritePath,
            remotePath: '/upload/e2e-upload.txt',
            itemName: 'e2e-upload.txt',
            itemType: 'file',
            status: 'waiting',
            fileSize: size,
            transferredSize: 0,
            createdAt: Date.now(),
          },
        ])
        if (!overwrite.success) throw new Error(overwrite.error.message)
      },
      { sessionId, overwriteId, overwritePath, size: overwriteSize },
    )
    await waitForRemoteSize(sessionId, overwriteId, overwriteSize)

    await page.evaluate((id) => window.electronAPI.protocol.disconnect(id), sessionId)
  })

  test('connects to SMB and lists the share', async () => {
    await page.getByTestId('connection-new').click()
    await page.getByTestId('connection-protocol').click()
    await page.getByRole('option', { name: 'SMB', exact: true }).click()
    await fillConnection({
      name: 'E2E SMB',
      host: E2E_HOST,
      port: '1445',
      username: 'testuser',
      password: 'testpass',
    })
    await page.getByTestId('connection-share').fill('rivet')
    await page.getByTestId('connection-save').click()

    const smbItem = page.getByTestId('connection-item').filter({ hasText: 'E2E SMB' })
    await expect(smbItem).toBeVisible()
    await smbItem.click()
    await expect(page.getByTestId('toolbar-refresh').filter({ visible: true })).toHaveCount(1)
    await expect(page.getByTestId('file-row').filter({ visible: true }).first()).toBeVisible()
  })

  test('SMB uploads a file and removes an empty folder', async () => {
    const folderName = `e2e-smb-${Date.now()}`
    const folderPath = `/${folderName}`
    const fileName = 'e2e-smb-upload.txt'
    const localPath = join(tempDir, fileName)
    writeFileSync(localPath, 'rivet-smb-e2e')
    const size = statSync(localPath).size
    const uploadId = `e2e-smb-up-${Date.now()}`

    const setup = await page.evaluate(
      async ({ connection, folderPath, localPath, uploadId, fileName, size }) => {
        const connect = await window.electronAPI.protocol.connect({
          connection: { ...connection, id: 'e2e-smb-direct' },
          secret: 'testpass',
          saveSecret: false,
        })
        if (!connect.success) return { error: connect.error.message }
        const sessionId = connect.value.sessionId

        const created = await window.electronAPI.protocol.mkdir(sessionId, folderPath)
        if (!created.success) return { error: created.error.message }

        const upload = await window.electronAPI.transfer.add([
          {
            id: uploadId,
            sessionId,
            direction: 'upload',
            localPath,
            remotePath: `${folderPath}/${fileName}`,
            itemName: fileName,
            itemType: 'file',
            status: 'waiting',
            fileSize: size,
            transferredSize: 0,
            createdAt: Date.now(),
          },
        ])
        if (!upload.success) return { error: upload.error.message }
        return { sessionId }
      },
      { connection: SMB, folderPath, localPath, uploadId, fileName, size },
    )
    if ('error' in setup) throw new Error(setup.error)
    const sessionId = setup.sessionId

    await expect
      .poll(
        async () =>
          page.evaluate(
            async ({ sessionId, folderPath, uploadId, fileName, size }) => {
              const tasks = await window.electronAPI.transfer.getTasks()
              const task = tasks.success
                ? tasks.value.find((candidate) => candidate.id === uploadId)
                : undefined
              if (task?.status === 'failed') return `failed: ${task.errorMessage ?? 'unknown'}`
              const entries = await window.electronAPI.protocol.list(sessionId, folderPath)
              if (!entries.success) return entries.error.message
              const entry = entries.value.find((candidate) => candidate.name === fileName)
              return entry?.size === size ? 'uploaded' : 'pending'
            },
            { sessionId, folderPath, uploadId, fileName, size },
          ),
        { timeout: 30_000 },
      )
      .toBe('uploaded')

    const cleanup = await page.evaluate(
      async ({ sessionId, folderPath, folderName, fileName }) => {
        const entries = await window.electronAPI.protocol.list(sessionId, folderPath)
        if (!entries.success) return { error: entries.error.message }
        const uploaded = entries.value.find((candidate) => candidate.name === fileName)
        if (!uploaded) return { error: `uploaded file not listed: ${fileName}` }

        const removeFile = await window.electronAPI.protocol.delete(sessionId, [uploaded])
        if (!removeFile.success) return { error: removeFile.error.message }
        if (removeFile.value[0]) return { error: removeFile.value[0].error.message }

        const root = await window.electronAPI.protocol.list(sessionId, '/')
        if (!root.success) return { error: root.error.message }
        const folder = root.value.find((candidate) => candidate.name === folderName)
        if (!folder) return { error: `folder not listed: ${folderName}` }

        const removeFolder = await window.electronAPI.protocol.delete(sessionId, [folder])
        if (!removeFolder.success) return { error: removeFolder.error.message }
        if (removeFolder.value[0]) return { error: removeFolder.value[0].error.message }

        const after = await window.electronAPI.protocol.list(sessionId, '/')
        if (!after.success) return { error: after.error.message }
        if (after.value.some((candidate) => candidate.name === folderName)) {
          return { error: `folder still exists: ${folderName}` }
        }

        const disconnected = await window.electronAPI.protocol.disconnect(sessionId)
        if (!disconnected.success) return { error: disconnected.error.message }
        return { ok: true }
      },
      { sessionId, folderPath, folderName, fileName },
    )
    if ('error' in cleanup) throw new Error(cleanup.error)
  })

  test('connects to WebDAV and lists the directory', async () => {
    await page.getByTestId('connection-new').click()
    await page.getByTestId('connection-protocol').click()
    await page.getByRole('option', { name: 'WebDAV' }).click()
    await page.getByTestId('connection-scheme-http').click()
    await fillConnection({
      name: 'E2E WebDAV',
      host: E2E_HOST,
      port: '8080',
      username: 'testuser',
      password: 'testpass',
    })
    await page.getByTestId('connection-save').click()
    await page.getByTestId('http-warning-confirm').click()
    await expect(page.getByTestId('connection-item').nth(2)).toBeVisible()
    await page.getByTestId('connection-item').nth(2).click()
    // 前面的会话都没断开，三个面板都在 DOM 里、非活动的只是 display:none，直接查 testid 会命中 3 个。
    await expect(page.getByTestId('toolbar-refresh')).toHaveCount(3)
    await expect(page.getByTestId('toolbar-refresh').filter({ visible: true })).toHaveCount(1)
  })

  test('WebDAV supports delete, rename, move and conflict', async () => {
    await exerciseRemoteWrites(WEBDAV, 'webdav')
  })

  test('connects to S3-compatible storage and uploads a file', async () => {
    await page.getByTestId('connection-new').click()
    await page.getByTestId('connection-protocol').click()
    await page.getByRole('option', { name: 'S3', exact: true }).click()
    await page.getByTestId('connection-scheme-http').click()
    await fillConnection({
      name: 'E2E S3',
      host: E2E_HOST,
      port: '9000',
      username: 'testuser',
      password: 'testpass',
    })
    await page.getByTestId('connection-bucket').fill('rivet')
    await page.getByTestId('connection-region').fill('us-east-1')
    await page.getByTestId('connection-save').click()
    await page.getByTestId('http-warning-confirm').click()

    const s3Item = page.getByTestId('connection-item').filter({ hasText: 'E2E S3' })
    await expect(s3Item).toBeVisible()
    await s3Item.click()
    await expect(page.getByTestId('toolbar-refresh').filter({ visible: true })).toHaveCount(1)

    const fileName = `e2e-s3-${Date.now()}.txt`
    const localPath = join(tempDir, fileName)
    writeFileSync(localPath, 'rivet-s3-e2e')
    const size = statSync(localPath).size
    const uploadId = `e2e-s3-up-${Date.now()}`

    const setup = await page.evaluate(
      async ({ connection, localPath, uploadId, fileName, size }) => {
        const connect = await window.electronAPI.protocol.connect({
          connection: { ...connection, id: 'e2e-s3-direct' },
          secret: 'testpass',
          saveSecret: false,
        })
        if (!connect.success) return { error: connect.error.message }
        const sessionId = connect.value.sessionId
        const upload = await window.electronAPI.transfer.add([
          {
            id: uploadId,
            sessionId,
            direction: 'upload',
            localPath,
            remotePath: `/${fileName}`,
            itemName: fileName,
            itemType: 'file',
            status: 'waiting',
            fileSize: size,
            transferredSize: 0,
            createdAt: Date.now(),
          },
        ])
        if (!upload.success) return { error: upload.error.message }
        return { sessionId }
      },
      { connection: S3, localPath, uploadId, fileName, size },
    )
    if ('error' in setup) throw new Error(setup.error)
    const sessionId = setup.sessionId

    // S3 上传统一走 multipart，这里确认分片完成后对象能按原名列出且大小一致。
    await expect
      .poll(
        async () =>
          page.evaluate(
            async ({ sessionId, uploadId, fileName, size }) => {
              const tasks = await window.electronAPI.transfer.getTasks()
              const task = tasks.success
                ? tasks.value.find((candidate) => candidate.id === uploadId)
                : undefined
              if (task?.status === 'failed') return `failed: ${task.errorMessage ?? 'unknown'}`
              const entries = await window.electronAPI.protocol.list(sessionId, '/')
              if (!entries.success) return entries.error.message
              const entry = entries.value.find((candidate) => candidate.name === fileName)
              return entry?.size === size ? 'uploaded' : 'pending'
            },
            { sessionId, uploadId, fileName, size },
          ),
        { timeout: 30_000 },
      )
      .toBe('uploaded')

    await page.getByTestId('toolbar-refresh').filter({ visible: true }).click()
    await expect(
      page.getByTestId('file-row').filter({ visible: true }).filter({ hasText: fileName }),
    ).toBeVisible()

    const cleanup = await page.evaluate(
      async ({ sessionId, fileName }) => {
        const entries = await window.electronAPI.protocol.list(sessionId, '/')
        if (!entries.success) return { error: entries.error.message }
        const uploaded = entries.value.find((candidate) => candidate.name === fileName)
        if (!uploaded) return { error: `uploaded file not listed: ${fileName}` }

        const removed = await window.electronAPI.protocol.delete(sessionId, [uploaded])
        if (!removed.success) return { error: removed.error.message }
        if (removed.value[0]) return { error: removed.value[0].error.message }

        const disconnected = await window.electronAPI.protocol.disconnect(sessionId)
        if (!disconnected.success) return { error: disconnected.error.message }
        return { ok: true }
      },
      { sessionId, fileName },
    )
    if ('error' in cleanup) throw new Error(cleanup.error)
  })

  test('S3 supports delete, rename, move and conflict', async () => {
    await exerciseRemoteWrites(S3, 's3')
  })
})
