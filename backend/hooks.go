package main

import (
	"encoding/json"
	"log"
	"os"
	"time"
)

// Only the host launcher knows which executable to run. Publish complete files
// atomically in the private mount for this invocation.
//
//declscope:shared // Startup wires the hook used for issue updates.
func publishHook(event any) {
	f, err := os.CreateTemp("/hooks", time.Now().UTC().Format("20060102150405.000000000-"))
	if err != nil {
		log.Printf("issue-updated: %v", err)
		return
	}
	defer os.Remove(f.Name())
	err = json.NewEncoder(f).Encode(event)
	if closeErr := f.Close(); err == nil {
		err = closeErr
	}
	if err == nil {
		err = os.Rename(f.Name(), f.Name()+".json")
	}
	if err != nil {
		log.Printf("issue-updated: %v", err)
	}
}
