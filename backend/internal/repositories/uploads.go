package repositories

import (
	"context"

	"go.mongodb.org/mongo-driver/bson"
)

// ReferencedUploadIDs returns every stored image id a document still points at:
// listing photos and profile avatars. The orphan audit compares the bucket with
// this set, so both collections must be read.
func (s *Store) ReferencedUploadIDs(ctx context.Context) (map[string]struct{}, error) {
	refs := map[string]struct{}{}

	images, err := s.vehicles().Distinct(ctx, "images.publicId", bson.M{})
	if err != nil {
		return nil, err
	}
	for _, value := range images {
		if id, ok := value.(string); ok && id != "" {
			refs[id] = struct{}{}
		}
	}

	avatars, err := s.users().Distinct(ctx, "avatarPublicId", bson.M{})
	if err != nil {
		return nil, err
	}
	for _, value := range avatars {
		if id, ok := value.(string); ok && id != "" {
			refs[id] = struct{}{}
		}
	}

	return refs, nil
}
