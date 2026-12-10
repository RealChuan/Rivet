package bench

import (
	"encoding/json"
	"fmt"
	"os"
)

// Result 一次上传或下载的测量结果；字段名直接作为 --json 的输出契约。
// MBps 是最近 3s 的滑动窗口，AvgMBps 是整段平均，与 Rivet 的速度口径一致。
type Result struct {
	Protocol  string  `json:"protocol"`
	Operation string  `json:"operation"`
	Bytes     int64   `json:"bytes"`
	Seconds   float64 `json:"seconds"`
	MBps      float64 `json:"mbps"`
	AvgMBps   float64 `json:"avg_mbps"`
}

func MeterResult(protocol, operation string, meter *SpeedMeter, wallSeconds float64) Result {
	bytes, _, _, windowed := meter.Result()
	average := 0.0
	if wallSeconds > 0 {
		average = float64(bytes) / 1024 / 1024 / wallSeconds
	}
	return Result{
		Protocol:  protocol,
		Operation: operation,
		Bytes:     bytes,
		Seconds:   wallSeconds,
		MBps:      windowed,
		AvgMBps:   average,
	}
}

func PrintResults(results []Result, asJSON bool) {
	if asJSON {
		encoder := json.NewEncoder(os.Stdout)
		encoder.SetIndent("", "  ")
		if err := encoder.Encode(results); err != nil {
			Fail(err)
		}
		return
	}

	for _, item := range results {
		fmt.Printf(
			"%-7s %-8s %7.1f MB %6.2f s  avg %7.2f MB/s  win3s %7.2f MB/s\n",
			item.Protocol,
			item.Operation,
			float64(item.Bytes)/1024/1024,
			item.Seconds,
			item.AvgMBps,
			item.MBps,
		)
	}
}

// Fail 打印错误并以 1 退出；探针是诊断命令，失败即终止。
func Fail(err error) {
	fmt.Fprintln(os.Stderr, "probe:", err)
	os.Exit(1)
}
