// Reference index set. `internal/database.EnsureIndexes` applies the same
// indexes (and the schema validators) automatically when the API boots, so this
// script is only for manual/production provisioning.

const db = db.getSiblingDB(process.env.MONGODB_DATABASE || "kigalicarstrader");

db.users.createIndex({ phone: 1 }, { unique: true, name: "uniq_phone" });
db.users.createIndex({ createdAt: -1 }, { name: "created_desc" });

db.vehicles.createIndex({ status: 1, createdAt: -1 }, { name: "status_created" });
db.vehicles.createIndex({ sellerId: 1, createdAt: -1 }, { name: "seller_created" });
db.vehicles.createIndex({ priceRwf: 1 }, { name: "price" });
db.vehicles.createIndex({ featured: -1, createdAt: -1 }, { name: "featured_created" });

db.favorites.createIndex({ userId: 1, vehicleId: 1 }, { unique: true, name: "uniq_user_vehicle" });
db.favorites.createIndex({ vehicleId: 1 }, { name: "vehicle" });

db.conversations.createIndex({ participants: 1, lastMessageAt: -1 }, { name: "participants_recent" });
db.messages.createIndex({ conversationId: 1, createdAt: 1 }, { name: "conversation_created" });

db.notifications.createIndex({ userId: 1, read: 1, createdAt: -1 }, { name: "user_read_created" });
db.comments.createIndex({ vehicleId: 1, createdAt: -1 }, { name: "vehicle_created" });

db.reviews.createIndex({ sellerId: 1, createdAt: -1 }, { name: "seller_created" });
db.reviews.createIndex({ reviewerId: 1, sellerId: 1 }, { unique: true, name: "uniq_reviewer_seller" });

db.vehicle_views.createIndex({ vehicleId: 1, createdAt: -1 }, { name: "vehicle_created" });
db.contact_events.createIndex({ vehicleId: 1, createdAt: -1 }, { name: "vehicle_created" });
