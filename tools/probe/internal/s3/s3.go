package s3

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"flag"
	"io"
	"path"
	"time"

	"github.com/aws/aws-sdk-go-v2/aws"
	awsconfig "github.com/aws/aws-sdk-go-v2/config"
	"github.com/aws/aws-sdk-go-v2/credentials"
	awss3 "github.com/aws/aws-sdk-go-v2/service/s3"

	"rivet/tools/probe/internal/bench"
)

func Run(args []string) {
	fs := flag.NewFlagSet("s3", flag.ExitOnError)
	endpoint := fs.String("endpoint", "http://127.0.0.1:9000", "S3 endpoint")
	bucket := fs.String("bucket", "rivet", "bucket name")
	region := fs.String("region", "us-east-1", "region")
	accessKey := fs.String("access-key", "testuser", "access key id")
	secretKey := fs.String("secret-key", "testpass", "secret access key")
	dir := fs.String("dir", "rivet-probe", "key prefix")
	// s3mock（e2e）默认限制单请求 50MB，默认值取 48 保证开箱可跑。
	sizeMB := fs.Int("size", 48, "payload size in MiB")
	op := fs.String("op", "both", "up|down|both")
	jsonOut := fs.Bool("json", false, "JSON output")
	_ = fs.Parse(args)

	ctx := context.Background()
	awsCfg, err := awsconfig.LoadDefaultConfig(
		ctx,
		awsconfig.WithRegion(*region),
		awsconfig.WithCredentialsProvider(
			credentials.NewStaticCredentialsProvider(*accessKey, *secretKey, ""),
		),
		// 只保留重试日志，避免 SDK 的请求/响应 DEBUG 混进探针输出。
		awsconfig.WithClientLogMode(aws.LogRetries),
	)
	if err != nil {
		bench.Fail(err)
	}

	client := awss3.NewFromConfig(awsCfg, func(options *awss3.Options) {
		options.BaseEndpoint = aws.String(*endpoint)
		options.UsePathStyle = true
		// 探针用不可回退的流式 body；关掉默认的输入/输出校验和，避免为算 CRC 要求可 seek。
		options.RequestChecksumCalculation = aws.RequestChecksumCalculationWhenRequired
		options.ResponseChecksumValidation = aws.ResponseChecksumValidationWhenRequired
	})

	key := path.Join(*dir, "probe.bin")
	data := bench.MakePayload(*sizeMB)
	var results []bench.Result

	if *op == "up" || *op == "both" {
		meter := bench.NewSpeedMeter()
		started := time.Now()
		// SigV4 需要先算一次 body hash，非可回退的流会直接失败；这里交给 SDK 处理，
		// 上传按整次请求计时，窗口退化为整段，与一次写入的语义一致。
		_, putErr := client.PutObject(ctx, &awss3.PutObjectInput{
			Bucket:        aws.String(*bucket),
			Key:           aws.String(key),
			Body:          bytes.NewReader(data),
			ContentLength: aws.Int64(int64(len(data))),
		})
		if putErr != nil {
			bench.Fail(putErr)
		}
		meter.Add(len(data))
		results = append(results, bench.MeterResult("s3", "upload", meter, time.Since(started).Seconds()))
	}

	if *op == "down" || *op == "both" {
		meter := bench.NewSpeedMeter()
		started := time.Now()
		object, err := client.GetObject(ctx, &awss3.GetObjectInput{
			Bucket: aws.String(*bucket),
			Key:    aws.String(key),
		})
		if err != nil {
			bench.Fail(err)
		}
		hash := sha256.New()
		_, copyErr := io.Copy(bench.MeterWriter{Target: hash, Meter: meter}, object.Body)
		closeErr := object.Body.Close()
		if copyErr != nil {
			bench.Fail(copyErr)
		}
		if closeErr != nil {
			bench.Fail(closeErr)
		}
		results = append(results, bench.MeterResult("s3", "download", meter, time.Since(started).Seconds()))
		if hex.EncodeToString(hash.Sum(nil)) != bench.SHA256Hex(data) {
			bench.Fail(errors.New("s3: downloaded bytes differ from payload"))
		}
	}

	bench.PrintResults(results, *jsonOut)
}
