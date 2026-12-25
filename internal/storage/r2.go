package storage

import (
	"bytes"
	"context"
	"fmt"
	"strings"
	"time"

	"github.com/aws/aws-sdk-go-v2/aws"
	"github.com/aws/aws-sdk-go-v2/credentials"
	"github.com/aws/aws-sdk-go-v2/service/s3"
	"github.com/aws/aws-sdk-go-v2/service/s3/types"

	"uniphi/internal/config"
)

// Bucket names used by the app.
const (
	BucketQuestionImages = "question-images"
	BucketProfileImages  = "profile-images"
)

// Storage wraps the Cloudflare R2 (S3 compatible) client.
type Storage struct {
	cfg     *config.Config
	client  *s3.Client
	presign *s3.PresignClient
}

// New builds the R2 client when credentials are present.
func New(cfg *config.Config) *Storage {
	if cfg.R2AccountID == "" || cfg.R2AccessKeyID == "" || cfg.R2SecretAccessKey == "" {
		return &Storage{cfg: cfg}
	}
	endpoint := fmt.Sprintf("https://%s.r2.cloudflarestorage.com", cfg.R2AccountID)
	awsCfg := aws.Config{
		Region:      "auto",
		Credentials: credentials.NewStaticCredentialsProvider(cfg.R2AccessKeyID, cfg.R2SecretAccessKey, ""),
	}
	client := s3.NewFromConfig(awsCfg, func(options *s3.Options) {
		options.BaseEndpoint = aws.String(endpoint)
		options.UsePathStyle = true
	})
	return &Storage{
		cfg:     cfg,
		client:  client,
		presign: s3.NewPresignClient(client),
	}
}

// Enabled reports whether R2 credentials are configured.
func (s *Storage) Enabled() bool {
	return s != nil && s.client != nil
}

// Bucket returns the configured R2 bucket name.
func (s *Storage) Bucket(_ string) string {
	return s.cfg.R2Bucket
}

func (s *Storage) objectKey(kind, key string) string {
	prefix := s.cfg.R2ProfileImagesPrefix
	if kind == BucketQuestionImages {
		prefix = s.cfg.R2QuestionImagesPrefix
	}
	clean := strings.TrimLeft(key, "/")
	if prefix == "" || strings.HasPrefix(clean, prefix+"/") {
		return clean
	}
	return prefix + "/" + clean
}

// Upload writes one object.
func (s *Storage) Upload(ctx context.Context, bucket, key string, data []byte, contentType string) error {
	if !s.Enabled() {
		return fmt.Errorf("r2 storage is not configured")
	}
	_, err := s.client.PutObject(ctx, &s3.PutObjectInput{
		Bucket:       aws.String(s.Bucket(bucket)),
		Key:          aws.String(s.objectKey(bucket, key)),
		Body:         bytes.NewReader(data),
		ContentType:  aws.String(contentType),
		CacheControl: aws.String("3600"),
	})
	return err
}

// Delete removes one object.
func (s *Storage) Delete(ctx context.Context, bucket, key string) error {
	if !s.Enabled() {
		return fmt.Errorf("r2 storage is not configured")
	}
	_, err := s.client.DeleteObject(ctx, &s3.DeleteObjectInput{
		Bucket: aws.String(s.Bucket(bucket)),
		Key:    aws.String(s.objectKey(bucket, key)),
	})
	return err
}

// DeleteMany removes several objects in one request.
func (s *Storage) DeleteMany(ctx context.Context, bucket string, keys []string) error {
	if len(keys) == 0 {
		return nil
	}
	if !s.Enabled() {
		return fmt.Errorf("r2 storage is not configured")
	}
	objects := make([]types.ObjectIdentifier, 0, len(keys))
	for _, key := range keys {
		objects = append(objects, types.ObjectIdentifier{Key: aws.String(s.objectKey(bucket, key))})
	}
	_, err := s.client.DeleteObjects(ctx, &s3.DeleteObjectsInput{
		Bucket: aws.String(s.Bucket(bucket)),
		Delete: &types.Delete{Objects: objects, Quiet: aws.Bool(true)},
	})
	return err
}

// SignedURL creates a time-limited GET URL for a private object.
func (s *Storage) SignedURL(ctx context.Context, bucket, key string, ttl time.Duration) (string, error) {
	if !s.Enabled() {
		return "", fmt.Errorf("r2 storage is not configured")
	}
	request, err := s.presign.PresignGetObject(ctx, &s3.GetObjectInput{
		Bucket: aws.String(s.Bucket(bucket)),
		Key:    aws.String(s.objectKey(bucket, key)),
	}, s3.WithPresignExpires(ttl))
	if err != nil {
		return "", err
	}
	return request.URL, nil
}
