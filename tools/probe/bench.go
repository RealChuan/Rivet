package main

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"math/rand"
	"os"
	"sync"
)

// result 一次上传或下载的测量结果；字段名直接作为 --json 的输出契约。
// mbps 是最近 3s 的滑动窗口，avg_mbps 是整段平均，与 Rivet 的速度口径一致。
type result struct {
	Protocol  string  `json:"protocol"`
	Operation string  `json:"operation"`
	Bytes     int64   `json:"bytes"`
	Seconds   float64 `json:"seconds"`
	MBps      float64 `json:"mbps"`
	AvgMBps   float64 `json:"avg_mbps"`
}

// makePayload 生成可复现的伪随机数据：全零会被压缩或存储层优化，测出来偏快。
func makePayload(sizeMB int) []byte {
	data := make([]byte, sizeMB*1024*1024)
	source := rand.New(rand.NewSource(42))
	if _, err := source.Read(data); err != nil {
		fail(fmt.Errorf("generate payload: %w", err))
	}
	return data
}

func sha256hex(data []byte) string {
	sum := sha256.Sum256(data)
	return hex.EncodeToString(sum[:])
}

func meterResult(protocol, operation string, meter *speedMeter, wallSeconds float64) result {
	bytes, _, _, windowed := meter.result()
	average := 0.0
	if wallSeconds > 0 {
		average = float64(bytes) / 1024 / 1024 / wallSeconds
	}
	return result{
		Protocol:  protocol,
		Operation: operation,
		Bytes:     bytes,
		Seconds:   wallSeconds,
		MBps:      windowed,
		AvgMBps:   average,
	}
}

func printResults(results []result, asJSON bool) {
	if asJSON {
		encoder := json.NewEncoder(os.Stdout)
		encoder.SetIndent("", "  ")
		if err := encoder.Encode(results); err != nil {
			fail(err)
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

// meterReader / meterWriter 让顺序读写也能按块取样，口径与 SFTP 的逐块统计一致。
type meterReader struct {
	source io.Reader
	meter  *speedMeter
}

func (r meterReader) Read(p []byte) (int, error) {
	read, err := r.source.Read(p)
	r.meter.add(read)
	return read, err
}

type meterWriter struct {
	target io.Writer
	meter  *speedMeter
}

func (w meterWriter) Write(p []byte) (int, error) {
	written, err := w.target.Write(p)
	w.meter.add(written)
	return written, err
}

// forEachChunk 把 [0,total) 切成 chunk 大小的区间，最多 concurrency 个并发执行。
func forEachChunk(total, chunk, concurrency int, run func(offset, end int) error) error {
	if chunk <= 0 || concurrency <= 0 {
		return fmt.Errorf("chunk and concurrency must be positive")
	}

	var wg sync.WaitGroup
	sem := make(chan struct{}, concurrency)
	errCh := make(chan error, 1)

	for offset := 0; offset < total; offset += chunk {
		end := min(offset+chunk, total)
		sem <- struct{}{}
		wg.Add(1)
		go func(start, stop int) {
			defer wg.Done()
			defer func() { <-sem }()
			if err := run(start, stop); err != nil {
				select {
				case errCh <- err:
				default:
				}
			}
		}(offset, end)
	}

	wg.Wait()
	select {
	case err := <-errCh:
		return err
	default:
		return nil
	}
}

func fail(err error) {
	fmt.Fprintln(os.Stderr, "probe:", err)
	os.Exit(1)
}
