package bench

import (
	"sync"
	"time"
)

// speedWindow 与主进程 ProgressAggregator 的窗口一致。
const speedWindow = 3 * time.Second

type speedSample struct {
	at    time.Duration
	bytes int64
}

// SpeedMeter 记录每次数据推进的时刻与累计字节，口径与 Rivet 的 3s 滑动窗口一致。
type SpeedMeter struct {
	mu      sync.Mutex
	started time.Time
	total   int64
	samples []speedSample
}

func NewSpeedMeter() *SpeedMeter {
	return &SpeedMeter{
		started: time.Now(),
		// 起点样本让「只有一次写入」的协议也能算出整段速度，与 Rivet 的窗口起点一致。
		samples: []speedSample{{at: 0, bytes: 0}},
	}
}

func (m *SpeedMeter) Add(bytes int) {
	if bytes <= 0 {
		return
	}
	m.mu.Lock()
	m.total += int64(bytes)
	m.samples = append(m.samples, speedSample{at: time.Since(m.started), bytes: m.total})
	m.mu.Unlock()
}

// Result 返回累计字节、数据通路的秒数、整段平均与最近 3s 窗口，单位均为 MB/s。
func (m *SpeedMeter) Result() (bytes int64, seconds float64, average float64, windowed float64) {
	m.mu.Lock()
	defer m.mu.Unlock()

	if len(m.samples) == 0 {
		return 0, 0, 0, 0
	}

	last := m.samples[len(m.samples)-1]
	seconds = last.at.Seconds()
	bytes = last.bytes
	if seconds > 0 {
		average = float64(bytes) / 1024 / 1024 / seconds
	}

	// 与 ProgressAggregator 的 trim 同语义：头部取「再往后一格就短于窗口」的那一帧。
	head := m.samples[0]
	for index := len(m.samples) - 1; index >= 0; index-- {
		if last.at-m.samples[index].at >= speedWindow {
			head = m.samples[index]
			break
		}
	}
	span := (last.at - head.at).Seconds()
	if span > 0 {
		windowed = float64(last.bytes-head.bytes) / 1024 / 1024 / span
	}
	return bytes, seconds, average, windowed
}
