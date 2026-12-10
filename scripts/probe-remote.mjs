#!/usr/bin/env node
/**
 * 在远端 Docker 主机上启动 e2e 测试服务，然后用 Go 探针跑一遍各协议吞吐。
 *
 *   pnpm run probe:remote -- --host 10.1.1.188 --user admin --password '***'
 *
 * 也可以用环境变量（PowerShell 用 `$env:PROBE_HOST='...'`，不要用 bash 前缀写法）：
 *   PROBE_HOST / PROBE_USER / PROBE_PASSWORD
 *   PROBE_SSH_PORT    默认 22
 *   PROBE_SIZE_MB     默认 256（探针载荷）
 *   PROBE_PROTOCOLS   默认 sftp,webdav,s3,smb
 *   PROBE_KEEP=1      跑完保留容器（默认 down -v 清理）
 *   PROBE_SUDO=1|0    默认自动：docker 直连失败时用 sudo -S 提权
 *
 * 只写远端 /tmp/rivet-probe-e2e，只操作这几个容器；不会碰已有服务。
 */
import { spawn } from 'node:child_process'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import net from 'node:net'
import { Client } from 'ssh2'

const ROOT = fileURLToPath(new URL('..', import.meta.url))

const rawArgs = process.argv.slice(2)
// 包一层 pnpm/npm 时会把 `--` 原样传进来，parseArgs 会把它当作选项结束符，先跳过一个前导分隔符。
if (rawArgs[0] === '--') rawArgs.shift()

const { values } = parseArgs({
  args: rawArgs,
  options: {
    host: { type: 'string' },
    'ssh-port': { type: 'string' },
    user: { type: 'string' },
    password: { type: 'string' },
    size: { type: 'string' },
    protocols: { type: 'string' },
    keep: { type: 'boolean' },
    sudo: { type: 'string' },
  },
  strict: true,
})

const HOST = values.host ?? process.env.PROBE_HOST ?? ''
const SSH_PORT = Number(values['ssh-port'] ?? process.env.PROBE_SSH_PORT ?? '22')
const USER = values.user ?? process.env.PROBE_USER ?? ''
const PASSWORD = values.password ?? process.env.PROBE_PASSWORD ?? ''
const SIZE_MB = Number(values.size ?? process.env.PROBE_SIZE_MB ?? '256')
const PROTOCOLS = (values.protocols ?? process.env.PROBE_PROTOCOLS ?? 'sftp,webdav,s3,smb')
  .split(',')
  .map((item) => item.trim())
  .filter(Boolean)
const KEEP = values.keep === true || process.env.PROBE_KEEP === '1'
const SUDO_FLAG = values.sudo ?? process.env.PROBE_SUDO
const FORCE_SUDO = SUDO_FLAG === '1' ? true : SUDO_FLAG === '0' ? false : null

const REMOTE_DIR = '/tmp/rivet-probe-e2e'
const PORTS = { sftp: 12222, webdav: 18080, s3: 19000, smb: 11445 }
const CREDENTIALS = { user: 'testuser', pass: 'testpass', bucket: 'rivet', share: 'rivet' }

if (HOST === '' || USER === '' || PASSWORD === '') {
  console.error('需要 --host / --user / --password（或 PROBE_HOST / PROBE_USER / PROBE_PASSWORD）')
  process.exit(2)
}

if (!Number.isInteger(SSH_PORT) || SSH_PORT <= 0 || SSH_PORT > 65535) {
  console.error(`SSH 端口不合法：${String(values['ssh-port'] ?? process.env.PROBE_SSH_PORT)}`)
  process.exit(2)
}

const COMPOSE = `services:
  sftp:
    image: atmoz/sftp:alpine
    command: "${CREDENTIALS.user}:${CREDENTIALS.pass}:1001::upload"
    ports: ["${PORTS.sftp}:22"]
  webdav:
    image: bytemark/webdav
    environment:
      AUTH_TYPE: Basic
      USERNAME: "${CREDENTIALS.user}"
      PASSWORD: "${CREDENTIALS.pass}"
    ports: ["${PORTS.webdav}:80"]
  s3:
    image: adobe/s3mock:latest
    environment:
      COM_ADOBE_TESTING_S3MOCK_STORE_INITIALBUCKETS: "${CREDENTIALS.bucket}"
      COM_ADOBE_TESTING_S3MOCK_MAX_PAYLOAD_SIZE: 512MB
    ports: ["${PORTS.s3}:9090"]
  smb:
    image: dperson/samba:latest
    command: >
      -u "${CREDENTIALS.user};${CREDENTIALS.pass}"
      -s "${CREDENTIALS.share};/share;yes;no;no;${CREDENTIALS.user}"
      -w "WORKGROUP"
      -g "server min protocol = SMB2"
      -g "server max protocol = SMB2"
      -g "ntlm auth = yes"
      -g "vfs objects ="
      -p
    ports: ["${PORTS.smb}:445"]
`

function connect() {
  return new Promise((resolve, reject) => {
    const client = new Client()
    client.on('ready', () => resolve(client))
    client.on('error', reject)
    client.connect({
      host: HOST,
      port: SSH_PORT,
      username: USER,
      password: PASSWORD,
      readyTimeout: 15000,
    })
  })
}

function exec(client, command, { stdin, timeoutMs = 600_000 } = {}) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`timeout: ${command}`)), timeoutMs)
    client.exec(command, (error, stream) => {
      if (error) {
        clearTimeout(timer)
        reject(error)
        return
      }
      let stdout = ''
      let stderr = ''
      stream.on('data', (chunk) => {
        stdout += chunk
      })
      stream.stderr.on('data', (chunk) => {
        stderr += chunk
      })
      stream.on('close', (code) => {
        clearTimeout(timer)
        resolve({ code, stdout, stderr })
      })
      if (stdin !== undefined) {
        stream.write(stdin)
        stream.end()
      }
    })
  })
}

function waitForPort(port, timeoutMs) {
  const deadline = Date.now() + timeoutMs
  return new Promise((resolve, reject) => {
    const attempt = () => {
      const socket = net.connect({ host: HOST, port })
      socket.setTimeout(3000)
      socket.once('connect', () => {
        socket.destroy()
        resolve()
      })
      const retry = () => {
        socket.destroy()
        if (Date.now() > deadline) {
          reject(new Error(`端口 ${port} 在 ${timeoutMs}ms 内没有就绪`))
          return
        }
        setTimeout(attempt, 1000)
      }
      socket.once('error', retry)
      socket.once('timeout', retry)
    }
    attempt()
  })
}

function runProbe(protocol) {
  const args = ['run', './cmd/probe']
  if (protocol === 'sftp') {
    args.push(
      'sftp',
      '--host',
      HOST,
      '--port',
      String(PORTS.sftp),
      '--user',
      CREDENTIALS.user,
      '--pass',
      CREDENTIALS.pass,
      '--dir',
      '/upload/rivet-probe',
    )
  } else if (protocol === 'webdav') {
    args.push(
      'webdav',
      '--url',
      `http://${HOST}:${PORTS.webdav}`,
      '--user',
      CREDENTIALS.user,
      '--pass',
      CREDENTIALS.pass,
      '--dir',
      '/rivet-probe',
    )
  } else if (protocol === 's3') {
    args.push(
      's3',
      '--endpoint',
      `http://${HOST}:${PORTS.s3}`,
      '--bucket',
      CREDENTIALS.bucket,
      '--access-key',
      CREDENTIALS.user,
      '--secret-key',
      CREDENTIALS.pass,
      '--dir',
      'rivet-probe',
    )
  } else {
    args.push(
      'smb',
      '--host',
      HOST,
      '--port',
      String(PORTS.smb),
      '--user',
      CREDENTIALS.user,
      '--pass',
      CREDENTIALS.pass,
      '--share',
      CREDENTIALS.share,
      '--dir',
      'rivet-probe',
    )
  }
  args.push('--size', String(SIZE_MB))

  return new Promise((resolve) => {
    const goBinary = process.platform === 'win32' ? 'go.exe' : 'go'
    const child = spawn(goBinary, args, {
      cwd: join(ROOT, 'tools/probe'),
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let output = ''
    child.stdout.on('data', (chunk) => {
      output += chunk
      process.stdout.write(chunk)
    })
    child.stderr.on('data', (chunk) => {
      process.stderr.write(chunk)
    })
    child.on('close', (code) => resolve({ protocol, code, output }))
  })
}

const client = await connect()
let composeUp = false
let useSudo = FORCE_SUDO === true

/** sudo 不能直接包 cd（shell 内建），整条命令交给 sh -c。 */
function runDocker(command, options = {}) {
  if (!useSudo) return exec(client, command, options)
  const quoted = command.replaceAll("'", "'\\''")
  return exec(client, `sudo -S -p '' sh -c '${quoted}'`, {
    ...options,
    stdin: `${PASSWORD}\n`,
  })
}

try {
  const direct = await exec(client, 'docker version --format "{{.Server.Version}}"')
  if (direct.code === 0) {
    console.log(`docker ${direct.stdout.trim()} @ ${HOST}`)
  } else {
    if (FORCE_SUDO === false) throw new Error(`docker 不可用: ${direct.stderr.trim()}`)
    const elevated = await exec(
      client,
      `sudo -S -p '' docker version --format "{{.Server.Version}}"`,
      {
        stdin: `${PASSWORD}\n`,
        timeoutMs: 30_000,
      },
    )
    if (elevated.code !== 0)
      throw new Error(`docker 需要 sudo，但提权失败: ${elevated.stderr.trim()}`)
    useSudo = true
    console.log(`docker ${elevated.stdout.trim()} @ ${HOST} (sudo)`)
  }

  const written = await exec(
    client,
    `mkdir -p ${REMOTE_DIR} && cat > ${REMOTE_DIR}/docker-compose.yml <<'RIVET_PROBE_EOF'\n${COMPOSE}RIVET_PROBE_EOF`,
  )
  if (written.code !== 0) throw new Error(`写 compose 失败: ${written.stderr.trim()}`)

  const up = await runDocker(
    `cd ${REMOTE_DIR} && docker compose up -d 2>&1 || docker-compose up -d 2>&1`,
  )
  composeUp = true
  if (up.code !== 0) throw new Error(`启动服务失败:\n${up.stdout}\n${up.stderr}`)
  console.log(up.stdout.trim().split('\n').slice(-8).join('\n'))

  await Promise.all(PROTOCOLS.map((protocol) => waitForPort(PORTS[protocol], 180_000)))
  console.log(`服务就绪: ${PROTOCOLS.map((p) => `${p}:${PORTS[p]}`).join(' ')}`)

  const results = []
  for (const protocol of PROTOCOLS) {
    results.push(await runProbe(protocol))
  }

  const failed = results.filter((item) => item.code !== 0)
  console.log('')
  console.log(`结果: ${results.length - failed.length}/${results.length} 成功`)
  for (const item of failed) {
    console.error(`  ${item.protocol} 失败 (exit ${item.code})`)
  }
  if (failed.length > 0) process.exitCode = 1
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error))
  process.exitCode = 1
} finally {
  if (composeUp && !KEEP) {
    const down = await runDocker(
      `cd ${REMOTE_DIR} && docker compose down -v 2>&1 || docker-compose down -v 2>&1`,
    )
    if (down.code !== 0) console.error(`清理容器失败:\n${down.stdout}${down.stderr}`)
    const removed = await exec(client, `rm -rf ${REMOTE_DIR}`)
    if (removed.code !== 0) console.error(`清理目录失败: ${removed.stderr.trim()}`)
  }
  client.end()
}
