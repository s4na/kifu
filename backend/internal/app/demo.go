package app

import (
	_ "embed"
	demostore "github.com/s4na/kifu/internal/demo/store"
)

//go:embed demo.yaml
//declscope:shared // Demo setup and date refresh use the same fixture.
var demoYAML []byte

// CLI commands start a new process for each operation. Check and seed
// under the same write lock so a second command never replaces edits.
func (s Services) SeedDemoIfEmpty() error {
	now := demoNow()
	if err := s.loadDemo(demoData(now), false); err != nil {
		return err
	}
	return s.refreshDemoDates(now)
}

func (s Services) loadDemo(data []byte, reset bool) error {
	return demostore.Load(s.db, data, reset)
}

func (s Services) ResetDemo() error { return s.loadDemo(demoData(demoNow()), true) }
