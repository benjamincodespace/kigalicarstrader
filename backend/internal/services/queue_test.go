package services

import (
	"testing"
	"time"
)

// A full backlog must shed work instead of blocking or growing without limit.
func TestQueueShedsWorkWhenFull(t *testing.T) {
	release := make(chan struct{})
	started := make(chan struct{})
	q := NewQueue(1, 1)
	defer q.Stop()

	if !q.Submit(func() { close(started); <-release }) {
		t.Fatal("Submit on an empty queue = false, want true")
	}
	<-started

	if !q.Submit(func() {}) {
		t.Fatal("Submit of the last free slot = false, want true")
	}
	if q.Submit(func() {}) {
		t.Fatal("Submit with a full backlog = true, want false")
	}
	close(release)
}

func TestQueueRunsJobs(t *testing.T) {
	q := NewQueue(2, 4)
	defer q.Stop()

	ran := make(chan struct{}, 1)
	q.Submit(func() { ran <- struct{}{} })
	select {
	case <-ran:
	case <-time.After(2 * time.Second):
		t.Fatal("queued job never ran")
	}
}

// One panicking job must not take the whole queue down with it.
func TestQueueSurvivesPanickingJob(t *testing.T) {
	q := NewQueue(1, 4)
	defer q.Stop()

	q.Submit(func() { panic("boom") })
	ran := make(chan struct{}, 1)
	q.Submit(func() { ran <- struct{}{} })
	select {
	case <-ran:
	case <-time.After(2 * time.Second):
		t.Fatal("worker stopped after a panicking job")
	}
}
