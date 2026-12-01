package database

import (
	"context"
	"time"

	"go.mongodb.org/mongo-driver/mongo"
	"go.mongodb.org/mongo-driver/mongo/options"
)

// Connect opens a pooled MongoDB client and verifies the deployment answers.
// maxPool is the ceiling on concurrent database connections: the driver default
// of 100 is smaller than the number of requests a busy API has in flight, so
// the surplus would queue behind the pool and time out.
func Connect(ctx context.Context, uri, database string, maxPool uint64) (*mongo.Database, func(context.Context) error, error) {
	if maxPool == 0 {
		maxPool = 200
	}
	opts := options.Client().
		ApplyURI(uri).
		SetServerSelectionTimeout(10 * time.Second).
		SetConnectTimeout(10 * time.Second).
		SetRetryWrites(true).
		SetMaxPoolSize(maxPool).
		SetMinPoolSize(10).
		SetMaxConnecting(20).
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
