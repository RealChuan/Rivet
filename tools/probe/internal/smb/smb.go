package smb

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

	"rivet/tools/probe/internal/bench"
)

func Run(args []string) {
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
		bench.Fail(err)
	}

	dialer := &smb2.Dialer{
		Initiator: &smb2.NTLMInitiator{User: *user, Password: *pass},
	}
	conn, err := dialer.Dial(tcpConn)
	if err != nil {
		_ = tcpConn.Close()
		bench.Fail(err)
	}
	defer func() { _ = conn.Logoff() }()

	remote, err := conn.Mount(*share)
	if err != nil {
		bench.Fail(err)
	}
	defer func() { _ = remote.Umount() }()

	if err := remote.MkdirAll(*dir, 0o755); err != nil {
		bench.Fail(err)
	}

	remotePath := path.Join(*dir, "probe.bin")
	data := bench.MakePayload(*sizeMB)
	var results []bench.Result

	if *op == "up" || *op == "both" {
		meter := bench.NewSpeedMeter()
		started := time.Now()
		file, err := remote.Create(remotePath)
		if err != nil {
			bench.Fail(err)
		}
		written, writeErr := io.Copy(bench.MeterWriter{Target: file, Meter: meter}, bytes.NewReader(data))
		closeErr := file.Close()
		if writeErr != nil {
			bench.Fail(writeErr)
		}
		if closeErr != nil {
			bench.Fail(closeErr)
		}
		if written != int64(len(data)) {
			bench.Fail(io.ErrShortWrite)
		}
		results = append(results, bench.MeterResult("smb", "upload", meter, time.Since(started).Seconds()))
	}

	if *op == "down" || *op == "both" {
		meter := bench.NewSpeedMeter()
		started := time.Now()
		file, err := remote.Open(remotePath)
		if err != nil {
			bench.Fail(err)
		}
		hash := sha256.New()
		_, copyErr := io.Copy(bench.MeterWriter{Target: hash, Meter: meter}, file)
		closeErr := file.Close()
		if copyErr != nil {
			bench.Fail(copyErr)
		}
		if closeErr != nil {
			bench.Fail(closeErr)
		}
		results = append(results, bench.MeterResult("smb", "download", meter, time.Since(started).Seconds()))
		if hex.EncodeToString(hash.Sum(nil)) != bench.SHA256Hex(data) {
			bench.Fail(errors.New("smb: downloaded bytes differ from payload"))
		}
	}

	bench.PrintResults(results, *jsonOut)
}
