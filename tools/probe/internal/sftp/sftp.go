package sftp

import (
	"bytes"
	"errors"
	"flag"
	"io"
	"net"
	"path"
	"strconv"
	"sync"
	"time"

	sftpclient "github.com/pkg/sftp"
	"golang.org/x/crypto/ssh"

	"rivet/tools/probe/internal/bench"
)

func Run(args []string) {
	fs := flag.NewFlagSet("sftp", flag.ExitOnError)
	host := fs.String("host", "127.0.0.1", "server host")
	port := fs.Int("port", 2222, "server port")
	user := fs.String("user", "testuser", "username")
	pass := fs.String("pass", "testpass", "password")
	dir := fs.String("dir", "/upload/rivet-probe", "remote directory")
	sizeMB := fs.Int("size", 256, "payload size in MiB")
	chunkKB := fs.Int("chunk", 64, "chunk size in KiB")
	concurrency := fs.Int("concurrency", 32, "in-flight requests")
	op := fs.String("op", "both", "up|down|both")
	jsonOut := fs.Bool("json", false, "JSON output")
	_ = fs.Parse(args)

	conn, err := ssh.Dial("tcp", net.JoinHostPort(*host, strconv.Itoa(*port)), &ssh.ClientConfig{
		User:            *user,
		Auth:            []ssh.AuthMethod{ssh.Password(*pass)},
		HostKeyCallback: ssh.InsecureIgnoreHostKey(),
		Timeout:         15 * time.Second,
	})
	if err != nil {
		bench.Fail(err)
	}
	defer conn.Close()

	client, err := sftpclient.NewClient(conn)
	if err != nil {
		bench.Fail(err)
	}
	defer client.Close()

	if err := client.MkdirAll(*dir); err != nil {
		bench.Fail(err)
	}

	remotePath := path.Join(*dir, "probe.bin")
	data := bench.MakePayload(*sizeMB)
	chunk := *chunkKB * 1024
	var results []bench.Result

	if *op == "up" || *op == "both" {
		meter := bench.NewSpeedMeter()
		started := time.Now()
		if err := sftpWrite(client, remotePath, data, chunk, *concurrency, meter); err != nil {
			bench.Fail(err)
		}
		results = append(results, bench.MeterResult("sftp", "upload", meter, time.Since(started).Seconds()))
	}

	if *op == "down" || *op == "both" {
		meter := bench.NewSpeedMeter()
		started := time.Now()
		got, err := sftpRead(client, remotePath, int64(len(data)), chunk, *concurrency, meter)
		if err != nil {
			bench.Fail(err)
		}
		results = append(results, bench.MeterResult("sftp", "download", meter, time.Since(started).Seconds()))
		if !bytes.Equal(got, data) {
			bench.Fail(errors.New("sftp: downloaded bytes differ from payload"))
		}
	}

	bench.PrintResults(results, *jsonOut)
}

func sftpWrite(
	client *sftpclient.Client,
	remotePath string,
	data []byte,
	chunk, concurrency int,
	meter *bench.SpeedMeter,
) error {
	file, err := client.Create(remotePath)
	if err != nil {
		return err
	}

	err = forEachChunk(len(data), chunk, concurrency, func(offset, end int) error {
		written, writeErr := file.WriteAt(data[offset:end], int64(offset))
		if writeErr != nil {
			return writeErr
		}
		if written != end-offset {
			return io.ErrShortWrite
		}
		meter.Add(written)
		return nil
	})
	if closeErr := file.Close(); err == nil {
		err = closeErr
	}
	return err
}

func sftpRead(
	client *sftpclient.Client,
	remotePath string,
	size int64,
	chunk, concurrency int,
	meter *bench.SpeedMeter,
) ([]byte, error) {
	file, err := client.Open(remotePath)
	if err != nil {
		return nil, err
	}
	defer file.Close()

	buffer := make([]byte, size)
	err = forEachChunk(int(size), chunk, concurrency, func(offset, end int) error {
		read, readErr := file.ReadAt(buffer[offset:end], int64(offset))
		if readErr != nil && !(errors.Is(readErr, io.EOF) && read == end-offset) {
			return readErr
		}
		if read != end-offset {
			return io.ErrUnexpectedEOF
		}
		meter.Add(read)
		return nil
	})
	if err != nil {
		return nil, err
	}
	return buffer, nil
}

// forEachChunk 把 [0,total) 切成 chunk 大小的区间，最多 concurrency 个并发执行。
func forEachChunk(total, chunk, concurrency int, run func(offset, end int) error) error {
	if chunk <= 0 || concurrency <= 0 {
		return errors.New("chunk and concurrency must be positive")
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
