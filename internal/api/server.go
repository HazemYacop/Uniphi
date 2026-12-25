package api

import (
	"uniphi/internal/auth"
	"uniphi/internal/config"
	"uniphi/internal/db"
	"uniphi/internal/storage"
)

// Server holds shared dependencies for every HTTP handler.
type Server struct {
	cfg     *config.Config
	db      *db.DB
	auth    *auth.Service
	storage *storage.Storage
	rate    *rateLimiter
}

// New builds the API server.
func New(cfg *config.Config, database *db.DB, authService *auth.Service, store *storage.Storage) *Server {
	return &Server{
		cfg:     cfg,
		db:      database,
		auth:    authService,
		storage: store,
		rate:    newRateLimiter(),
	}
}

