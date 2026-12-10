package bench

import (
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"math/rand"
)

// MakePayload 生成可复现的伪随机数据：全零会被压缩或存储层优化，测出来偏快。
func MakePayload(sizeMB int) []byte {
	data := make([]byte, sizeMB*1024*1024)
	source := rand.New(rand.NewSource(42))
	if _, err := source.Read(data); err != nil {
		Fail(fmt.Errorf("generate payload: %w", err))
	}
	return data
}

func SHA256Hex(data []byte) string {
	sum := sha256.Sum256(data)
	return hex.EncodeToString(sum[:])
}
