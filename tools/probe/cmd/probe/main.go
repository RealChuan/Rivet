package main

import (
	"fmt"
	"os"

	"rivet/tools/probe/internal/s3"
	"rivet/tools/probe/internal/sftp"
	"rivet/tools/probe/internal/smb"
	"rivet/tools/probe/internal/webdav"
)

func usage() {
	fmt.Fprint(os.Stderr, `rivet probe: 各协议真实链路吞吐探针

用法:
  probe sftp   [flags]
  probe webdav [flags]
  probe s3     [flags]
  probe smb    [flags]

默认值指向 e2e/servers/docker-compose.yml 的测试服务:
  sftp    127.0.0.1:2222  testuser/testpass  /upload/rivet-probe
  webdav  http://127.0.0.1:8080              /rivet-probe
  s3      http://127.0.0.1:9000  bucket=rivet  rivet-probe/
  smb     127.0.0.1:1445  share=rivet         /rivet-probe

通用参数:
  --size MiB (sftp/webdav/smb 默认 256，s3 默认 48)   --op up|down|both (默认 both)   --json
sftp 额外参数:
  --chunk KiB (默认 64)  --concurrency (默认 32，在途请求数)

示例:
  probe sftp --host 10.1.1.188 --port 22 --user admin --pass '***' --dir /tmp/rivet-probe
  probe sftp --size 64 --chunk 64 --concurrency 32 --json
`)
}

func main() {
	args := os.Args[1:]
	// 包一层 pnpm/npm 时可能把 `--` 原样传进来，跳过一个前导分隔符。
	if len(args) > 0 && args[0] == "--" {
		args = args[1:]
	}
	if len(args) == 0 {
		usage()
		os.Exit(2)
	}

	switch args[0] {
	case "help", "-h", "--help":
		usage()
		return
	}

	runners := map[string]func([]string){
		"sftp":   sftp.Run,
		"webdav": webdav.Run,
		"s3":     s3.Run,
		"smb":    smb.Run,
	}

	run, ok := runners[args[0]]
	if !ok {
		usage()
		os.Exit(2)
	}
	run(args[1:])
}
