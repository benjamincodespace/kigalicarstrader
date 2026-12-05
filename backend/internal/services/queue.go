package services

import (
	"log"
	"sync"
	"time"
)

// defaultDrainTimeout bounds how long shutdown waits for queued work. A big
// backlog must never hold the process open indefinitely.
const defaultDrainTimeout = 10 * time.Second

// Queue runs background work (notification fan-outs, view counting) on a fixed
// set of workers. Doing that work with `go func()` per request means a traffic
// spike turns into an unbounded number of goroutines all fighting for the same
// MongoDB pool; a bounded queue keeps the database load flat and sheds optional
// work instead of growing without limit.
type Queue struct {
	jobs chan func()
	mu   sync.RWMutex
	// closed is set just before the channel is closed, so a late Submit
	// reports false instead of panicking on a closed channel.
	closed bool
	wg     sync.WaitGroup
	stop   sync.Once
}

// NewQueue starts workers reading from a buffered backlog.
func NewQueue(workers, capacity int) *Queue {
	if workers < 1 {
		workers = 1
	}
	if capacity < 1 {
		capacity = 1
	}
	q := &Queue{jobs: make(chan func(), capacity)}
	q.wg.Add(workers)
	for i := 0; i < workers; i++ {
		go q.work()
	}
	return q
}

func (q *Queue) work() {
	defer q.wg.Done()
	// Ranging over the channel keeps a worker alive until everything already
	// queued has run, which is what makes Stop drain instead of abandon.
	for job := range q.jobs {
		q.run(job)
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
// backlog is full or the queue is shutting down, which is the signal that
// optional work was dropped.
func (q *Queue) Submit(job func()) bool {
	if q == nil || job == nil {
		return false
	}
	q.mu.RLock()
	defer q.mu.RUnlock()
	if q.closed {
		return false
	}
	select {
	case q.jobs <- job:
		return true
	default:
		return false
	}
}

// Stop drains queued work, but gives up after defaultDrainTimeout so a backlog
// cannot hang the API's exit.
func (q *Queue) Stop() {
	q.StopWithin(defaultDrainTimeout)
}

// StopWithin drains: nothing new is accepted, every job already queued runs,
// and the call returns once the workers finish or the deadline passes. Work
// queued at shutdown (photo deletes, for instance) normally completes first; if
// the deadline wins, what is still queued is abandoned and reported.
func (q *Queue) StopWithin(timeout time.Duration) {
	if q == nil {
		return
	}
	q.stop.Do(func() {
		q.mu.Lock()
		q.closed = true
		close(q.jobs)
		q.mu.Unlock()
	})

	done := make(chan struct{})
	go func() {
		q.wg.Wait()
		close(done)
	}()
	if timeout <= 0 {
		<-done
		return
	}
	timer := time.NewTimer(timeout)
	defer timer.Stop()
	select {
	case <-done:
	case <-timer.C:
		q.mu.RLock()
		left := len(q.jobs)
		q.mu.RUnlock()
		if left > 0 {
			log.Printf("background queue: shutdown deadline reached, %d queued jobs abandoned", left)
		}
	}
}
