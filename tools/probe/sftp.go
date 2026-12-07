package main

import (
	"bytes"
	"errors"
	"flag"
	"io"
	"net"
	"path"
	"strconv"
	"time"

	"github.com/pkg/sftp"
	"golang.org/x/crypto/ssh"
)

func runSFTP(args []string) {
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
		fail(err)
	}
	defer conn.Close()

	client, err := sftp.NewClient(conn)
	if err != nil {
		fail(err)
	}
	defer client.Close()

	if err := client.MkdirAll(*dir); err != nil {
		fail(err)
	}

	remotePath := path.Join(*dir, "probe.bin")
	data := makePayload(*sizeMB)
	chunk := *chunkKB * 1024
	var results []result

	if *op == "up" || *op == "both" {
		meter := newSpeedMeter()
		started := time.Now()
		if err := sftpWrite(client, remotePath, data, chunk, *concurrency, meter); err != nil {
			fail(err)
		}
		results = append(results, meterResult("sftp", "upload", meter, time.Since(started).Seconds()))
	}

	if *op == "down" || *op == "both" {
		meter := newSpeedMeter()
		started := time.Now()
		got, err := sftpRead(client, remotePath, int64(len(data)), chunk, *concurrency, meter)
		if err != nil {
			fail(err)
		}
		results = append(results, meterResult("sftp", "download", meter, time.Since(started).Seconds()))
		if !bytes.Equal(got, data) {
			fail(errors.New("sftp: downloaded bytes differ from payload"))
		}
	}

	printResults(results, *jsonOut)
}

func sftpWrite(
	client *sftp.Client,
	remotePath string,
	data []byte,
	chunk, concurrency int,
	meter *speedMeter,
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
		meter.add(written)
		return nil
	})
	if closeErr := file.Close(); err == nil {
		err = closeErr
	}
	return err
}

func sftpRead(
	client *sftp.Client,
	remotePath string,
	size int64,
	chunk, concurrency int,
	meter *speedMeter,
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
		meter.add(read)
		return nil
	})
	if err != nil {
		return nil, err
	}
	return buffer, nil
}
