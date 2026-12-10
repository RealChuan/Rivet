# rivet probe

各协议真实链路的吞吐探针（Go 1.27+）。

它测的是协议、服务器和链路的上限，不是 Rivet 的实现。Rivet 自身的传输链路用
`src/main/providers/integration/*.integration.ts` 里的「上传/下载吞吐」用例测。
仅用于诊断和对比，不参与 `verify`，数字也不要当验收阈值。

## 默认目标

默认值对应 `e2e/servers/docker-compose.yml` 里的测试服务：

| 子命令   | 地址                    | 凭据                                    | 默认目录/前缀         |
| -------- | ----------------------- | --------------------------------------- | --------------------- |
| `sftp`   | `127.0.0.1:2222`        | `testuser` / `testpass`                 | `/upload/rivet-probe` |
| `webdav` | `http://127.0.0.1:8080` | `testuser` / `testpass`                 | `/rivet-probe`        |
| `s3`     | `http://127.0.0.1:9000` | `testuser` / `testpass`，bucket `rivet` | `rivet-probe/`        |
| `smb`    | `127.0.0.1:1445`        | `testuser` / `testpass`，share `rivet`  | `rivet-probe`         |

端口和地址都可以用参数覆盖，指到任意自建服务。

## 用法

```powershell
pnpm run probe -- sftp --size 256
pnpm run probe -- webdav --size 256
pnpm run probe -- s3 --size 48
pnpm run probe -- smb --size 256

# 不经过 pnpm
cd tools/probe; go run ./cmd/probe sftp --host 10.1.1.188 --port 22 --user admin --pass '***' --dir /tmp/rivet-probe
```

| 参数            | 默认     | 说明                                                          |
| --------------- | -------- | ------------------------------------------------------------- |
| `--size`        | 256 / 48 | 载荷 MiB；sftp/webdav/smb 默认 256，s3 默认 48（s3mock 上限） |
| `--op`          | both     | `up` / `down` / `both`                                        |
| `--json`        | false    | 输出 JSON 数组                                                |
| `--chunk`       | 64       | `sftp` 单请求 KiB                                             |
| `--concurrency` | 32       | `sftp` 在途请求数                                             |

`--op both` 和 `--op down` 会校验 SHA-256；只跑 `--op down` 时，远端要已有上次 `up` 的文件。

## 速度口径

`mbps` 是最近 3 秒的滑动窗口，`avg_mbps` 是整个操作的平均；传输不足 3s 时窗口退化为整段。
S3 上传按整次请求计时，两者相同。载荷太小（16MB 量级）时握手和缓存会主导结果，不要用那个量级做对比。

## 远端一键验证

```powershell
pnpm run probe:remote -- --host 10.1.1.188 --user admin --password '***'
```

脚本会 SSH 到目标机，在 `/tmp/rivet-probe-e2e` 起一套独立端口的 e2e 服务（sftp 12222 /
webdav 18080 / s3 19000 / smb 11445），跑完四个协议后 `down -v` 清理；`docker` 直连失败时
自动改用 `sudo -S`。

也可用环境变量：`PROBE_HOST`、`PROBE_USER`、`PROBE_PASSWORD`、`PROBE_SIZE_MB`（默认 256）、
`PROBE_PROTOCOLS`、`PROBE_KEEP=1`、`PROBE_SUDO=1|0`。PowerShell 要写成
`$env:PROBE_HOST='...'`，不能用 bash 的 `NAME=value command` 前缀。

## 备注

- CI 的 e2e job 会用 `--size 8` 跑四个协议做冒烟，不对吞吐做断言。
- 服务端实现会影响结果（例如 e2e 的 s3mock 是测试服务），对比吞吐时尽量用同类真实服务。
