package main

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"flag"
	"io"
	"path"
	"time"

	"github.com/studio-b12/gowebdav"
)

func runWebDAV(args []string) {
	fs := flag.NewFlagSet("webdav", flag.ExitOnError)
	baseURL := fs.String("url", "http://127.0.0.1:8080", "WebDAV base URL")
	user := fs.String("user", "testuser", "username")
	pass := fs.String("pass", "testpass", "password")
	dir := fs.String("dir", "/rivet-probe", "remote directory")
	sizeMB := fs.Int("size", 256, "payload size in MiB")
	op := fs.String("op", "both", "up|down|both")
	jsonOut := fs.Bool("json", false, "JSON output")
	_ = fs.Parse(args)

	client := gowebdav.NewClient(*baseURL, *user, *pass)
	if err := client.MkdirAll(*dir, 0o755); err != nil {
		fail(err)
	}

	remotePath := path.Join(*dir, "probe.bin")
	data := makePayload(*sizeMB)
	var results []result

	if *op == "up" || *op == "both" {
		meter := newSpeedMeter()
		started := time.Now()
		body := meterReader{source: bytes.NewReader(data), meter: meter}
		// WriteStream 对不可回退的流会先 ReadAll 到内存，测出来是内存拷贝速度；
		// WriteStreamWithLength 直接按 Content-Length 流式发送，才反映真实写入。
		if err := client.WriteStreamWithLength(remotePath, body, int64(len(data)), 0o644); err != nil {
			fail(err)
		}
		results = append(results, meterResult("webdav", "upload", meter, time.Since(started).Seconds()))
	}

	if *op == "down" || *op == "both" {
		meter := newSpeedMeter()
		started := time.Now()
		stream, err := client.ReadStream(remotePath)
		if err != nil {
			fail(err)
		}
		hash := sha256.New()
		_, copyErr := io.Copy(meterWriter{target: hash, meter: meter}, stream)
		closeErr := stream.Close()
		if copyErr != nil {
			fail(copyErr)
		}
		if closeErr != nil {
			fail(closeErr)
		}
		results = append(results, meterResult("webdav", "download", meter, time.Since(started).Seconds()))
		if hex.EncodeToString(hash.Sum(nil)) != sha256hex(data) {
			fail(errors.New("webdav: downloaded bytes differ from payload"))
		}
	}

	printResults(results, *jsonOut)
}
