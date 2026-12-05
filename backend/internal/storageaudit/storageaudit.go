// Package storageaudit finds bucket objects that nothing references any more.
//
// It is deliberately pure: the caller lists the bucket and loads the referenced
// ids, and this package only decides what counts as an orphan, so the rule can be
// tested without a bucket or a database.
package storageaudit

import (
	"sort"
	"time"

	"github.com/kigalicarstrader/backend/internal/b2"
)

// Orphan is a stored object that no listing or profile points at.
type Orphan struct {
	Key          string
	Size         int64
	LastModified time.Time
}

// Find returns the objects that are not in referenced and are older than
// minAge. The age guard matters: a photo is uploaded before the listing that
// uses it is saved, so a fresh object can be unreferenced for a few minutes and
// must never be reported as garbage. An object with no usable timestamp is left
// alone for the same reason.
func Find(objects []b2.Object, referenced map[string]struct{}, now time.Time, minAge time.Duration) []Orphan {
	orphans := make([]Orphan, 0, len(objects))
	for _, object := range objects {
		if object.Key == "" {
			continue
		}
		if _, ok := referenced[object.Key]; ok {
			continue
		}
		if minAge > 0 {
			if object.LastModified.IsZero() || now.Sub(object.LastModified) < minAge {
				continue
			}
		}
		orphans = append(orphans, Orphan{
			Key:          object.Key,
			Size:         object.Size,
			LastModified: object.LastModified,
		})
	}
	sort.Slice(orphans, func(i, j int) bool { return orphans[i].Key < orphans[j].Key })
	return orphans
}

// TotalBytes is the storage the given orphans still occupy.
func TotalBytes(orphans []Orphan) int64 {
	var total int64
	for _, orphan := range orphans {
		total += orphan.Size
	}
	return total
}
