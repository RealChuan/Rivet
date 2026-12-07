package main

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"flag"
	"io"
	"net"
	"path"
	"strconv"
	"time"

	"github.com/hirochachacha/go-smb2"
)

func runSMB(args []string) {
	fs := flag.NewFlagSet("smb", flag.ExitOnError)
	host := fs.String("host", "127.0.0.1", "server host")
	port := fs.Int("port", 1445, "server port")
	user := fs.String("user", "testuser", "username")
	pass := fs.String("pass", "testpass", "password")
	share := fs.String("share", "rivet", "share name")
	dir := fs.String("dir", "rivet-probe", "share-relative directory")
	sizeMB := fs.Int("size", 256, "payload size in MiB")
	op := fs.String("op", "both", "up|down|both")
	jsonOut := fs.Bool("json", false, "JSON output")
	_ = fs.Parse(args)

	tcpConn, err := net.DialTimeout(
		"tcp",
		net.JoinHostPort(*host, strconv.Itoa(*port)),
		15*time.Second,
	)
	if err != nil {
		fail(err)
	}

	dialer := &smb2.Dialer{
		Initiator: &smb2.NTLMInitiator{User: *user, Password: *pass},
	}
	conn, err := dialer.Dial(tcpConn)
	if err != nil {
		_ = tcpConn.Close()
		fail(err)
	}
	defer func() { _ = conn.Logoff() }()

	remote, err := conn.Mount(*share)
	if err != nil {
		fail(err)
	}
	defer func() { _ = remote.Umount() }()

	if err := remote.MkdirAll(*dir, 0o755); err != nil {
		fail(err)
	}

	remotePath := path.Join(*dir, "probe.bin")
	data := makePayload(*sizeMB)
	var results []result

	if *op == "up" || *op == "both" {
		meter := newSpeedMeter()
		started := time.Now()
		file, err := remote.Create(remotePath)
		if err != nil {
			fail(err)
		}
		written, writeErr := io.Copy(meterWriter{target: file, meter: meter}, bytes.NewReader(data))
		closeErr := file.Close()
		if writeErr != nil {
			fail(writeErr)
		}
		if closeErr != nil {
			fail(closeErr)
		}
		if written != int64(len(data)) {
			fail(io.ErrShortWrite)
		}
		results = append(results, meterResult("smb", "upload", meter, time.Since(started).Seconds()))
	}

	if *op == "down" || *op == "both" {
		meter := newSpeedMeter()
		started := time.Now()
		file, err := remote.Open(remotePath)
		if err != nil {
			fail(err)
		}
		hash := sha256.New()
		_, copyErr := io.Copy(meterWriter{target: hash, meter: meter}, file)
		closeErr := file.Close()
		if copyErr != nil {
			fail(copyErr)
		}
		if closeErr != nil {
			fail(closeErr)
		}
		results = append(results, meterResult("smb", "download", meter, time.Since(started).Seconds()))
		if hex.EncodeToString(hash.Sum(nil)) != sha256hex(data) {
			fail(errors.New("smb: downloaded bytes differ from payload"))
		}
	}

	printResults(results, *jsonOut)
}
