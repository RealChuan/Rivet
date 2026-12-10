package bench

import "io"

// MeterReader / MeterWriter 让顺序读写也能按块取样，口径与 SFTP 的逐块统计一致。
type MeterReader struct {
	Source io.Reader
	Meter  *SpeedMeter
}

func (r MeterReader) Read(p []byte) (int, error) {
	read, err := r.Source.Read(p)
	r.Meter.Add(read)
	return read, err
}

type MeterWriter struct {
	Target io.Writer
	Meter  *SpeedMeter
}

func (w MeterWriter) Write(p []byte) (int, error) {
	written, err := w.Target.Write(p)
	w.Meter.Add(written)
	return written, err
}
