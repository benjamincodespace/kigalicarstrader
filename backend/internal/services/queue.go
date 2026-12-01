package services

import (
	"log"
	"sync"
)

// Queue runs background work (notification fan-outs, view counting) on a fixed
// set of workers. Doing that work with `go func()` per request means a traffic
// spike turns into an unbounded number of goroutines all fighting for the same
// MongoDB pool; a bounded queue keeps the database load flat and sheds optional
// work instead of growing without limit.
type Queue struct {
	jobs chan func()
	quit chan struct{}
	wg   sync.WaitGroup
	stop sync.Once
}

// NewQueue starts workers reading from a buffered backlog.
func NewQueue(workers, capacity int) *Queue {
	if workers < 1 {
		workers = 1
	}
	if capacity < 1 {
		capacity = 1
	}
	q := &Queue{jobs: make(chan func(), capacity), quit: make(chan struct{})}
	q.wg.Add(workers)
	for i := 0; i < workers; i++ {
		go q.work()
	}
	return q
}

func (q *Queue) work() {
	defer q.wg.Done()
	for {
		select {
		case job, ok := <-q.jobs:
			if !ok {
				return
			}
			q.run(job)
		case <-q.quit:
			return
		}
	}
}

// run isolates a panic so one bad job cannot take a worker (or the API) down.
func (q *Queue) run(job func()) {
	defer func() {
		if r := recover(); r != nil {
			log.Printf("background task panic: %v", r)
		}
	}()
	job()
}

// Submit queues a task and never blocks the caller. It reports false when the
// backlog is full, which is the signal that optional work was dropped.
func (q *Queue) Submit(job func()) bool {
	if q == nil || job == nil {
		return false
	}
	select {
	case q.jobs <- job:
		return true
	default:
		return false
	}
}

// Stop lets in-flight jobs finish and abandons whatever is still queued.
func (q *Queue) Stop() {
	if q == nil {
		return
	}
	q.stop.Do(func() { close(q.quit) })
	q.wg.Wait()
}
