package services

import (
	"sync"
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

// Shutdown must run everything already queued, not just what is in flight.
func TestQueueDrainsPendingJobsOnStop(t *testing.T) {
	q := NewQueue(1, 4)
	block := make(chan struct{})
	started := make(chan struct{}, 4)
	var done int
	var mu sync.Mutex

	q.Submit(func() { started <- struct{}{}; <-block })
	<-started
	for i := 0; i < 4; i++ {
		q.Submit(func() {
			mu.Lock()
			done++
			mu.Unlock()
		})
	}
	if q.Submit(func() {}) {
		t.Fatal("the backlog of 4 should be full")
	}

	stopped := make(chan struct{})
	go func() { close(block); q.Stop(); close(stopped) }()
	select {
	case <-stopped:
	case <-time.After(2 * time.Second):
		t.Fatal("Stop did not return")
	}
	mu.Lock()
	defer mu.Unlock()
	if done != 4 {
		t.Fatalf("ran %d queued jobs, want 4", done)
	}
}

func TestQueueRejectsWorkWhileStopping(t *testing.T) {
	q := NewQueue(1, 2)
	q.Stop()
	if q.Submit(func() {}) {
		t.Fatal("Submit after Stop = true, want false")
	}
	q.Stop() // a second Stop must not panic
}

// A blocked worker must not hold shutdown open past the deadline.
func TestQueueStopGivesUpAtTheDeadline(t *testing.T) {
	q := NewQueue(1, 4)
	block := make(chan struct{})
	started := make(chan struct{}, 4)
	defer close(block)

	q.Submit(func() { started <- struct{}{}; <-block })
	<-started
	for i := 0; i < 3; i++ {
		q.Submit(func() {})
	}

	begin := time.Now()
	q.StopWithin(60 * time.Millisecond)
	if elapsed := time.Since(begin); elapsed > time.Second {
		t.Fatalf("StopWithin took %v, want it to give up near the deadline", elapsed)
	}
}
