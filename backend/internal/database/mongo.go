package database

import (
	"context"
	"time"

	"go.mongodb.org/mongo-driver/mongo"
	"go.mongodb.org/mongo-driver/mongo/options"
)

// Connect opens a pooled MongoDB client and verifies the deployment answers.
// maxPool is the ceiling on concurrent database connections. It is sized for a
// small API instance and a free Atlas cluster: every open connection costs
// memory on both sides, and a single 512 MB instance cannot use 200 of them. A
// free cluster also has a hard connection limit, so a small pool that queues a
// little is far cheaper than one that gets refused.
func Connect(ctx context.Context, uri, database string, maxPool uint64) (*mongo.Database, func(context.Context) error, error) {
	if maxPool == 0 {
		maxPool = 25
	}
	opts := options.Client().
		ApplyURI(uri).
		SetServerSelectionTimeout(10 * time.Second).
		SetConnectTimeout(10 * time.Second).
		SetRetryWrites(true).
		SetMaxPoolSize(maxPool).
		// Two warm connections keep the first request fast without holding a
		// dozen idle sockets (and their memory) for a low-traffic site.
		SetMinPoolSize(2).
		SetMaxConnecting(4).
		SetMaxConnIdleTime(5 * time.Minute)

	client, err := mongo.Connect(ctx, opts)
	if err != nil {
		return nil, nil, err
	}

	pingCtx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	if err := client.Ping(pingCtx, nil); err != nil {
		_ = client.Disconnect(context.Background())
		return nil, nil, err
	}

	disconnect := func(ctx context.Context) error { return client.Disconnect(ctx) }
	return client.Database(database), disconnect, nil
}
