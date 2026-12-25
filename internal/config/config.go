package config

import (
	"bufio"
	"encoding/base64"
	"os"
	"strings"
)

// Config holds every runtime setting for the Uniphi server.
type Config struct {
	Port     string
	AppURL   string
	WebDir   string
	DevAuth  bool
	DatabaseURL string

	ClerkSecretKey      string
	ClerkPublishableKey string
	ClerkIssuer         string
	ClerkJWKSURL        string
	ClerkAPIURL         string

	R2AccountID            string
	R2AccessKeyID          string
	R2SecretAccessKey      string
	R2Bucket               string
	R2ProfileImagesPrefix  string
	R2QuestionImagesPrefix string
	R2PublicURL            string

	EmailChangeOTPSecret string
	BrevoAPIKey          string
	BrevoSenderEmail     string
	BrevoSenderName      string
}

// Load reads the environment, then fills gaps from .env.local and .env files.
func Load() *Config {
	loadEnvFile(".env.local")
	loadEnvFile(".env")

	publishable := env("CLERK_PUBLISHABLE_KEY", "NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY")
	issuer := env("CLERK_ISSUER")
	jwks := env("CLERK_JWKS_URL")
	if host := clerkFrontendAPI(publishable); host != "" {
		if issuer == "" {
			issuer = "https://" + host
		}
		if jwks == "" {
			jwks = issuer + "/.well-known/jwks.json"
		}
	}

	return &Config{
		Port:        envDefault("PORT", "8080"),
		AppURL:      env("APP_URL", "NEXT_PUBLIC_APP_URL"),
		WebDir:      env("WEB_DIR"),
		DevAuth:     env("UNIPHI_DEV_AUTH") == "1",
		DatabaseURL: env("DATABASE_URL", "NEON_DATABASE_URL"),

		ClerkSecretKey:      env("CLERK_SECRET_KEY"),
		ClerkPublishableKey: publishable,
		ClerkIssuer:         issuer,
		ClerkJWKSURL:        jwks,
		ClerkAPIURL:         strings.TrimRight(envDefault("CLERK_API_URL", "https://api.clerk.com/v1"), "/"),

		R2AccountID:            env("R2_ACCOUNT_ID"),
		R2AccessKeyID:          env("R2_ACCESS_KEY_ID"),
		R2SecretAccessKey:      env("R2_SECRET_ACCESS_KEY"),
		R2Bucket:               envDefault("R2_BUCKET", "uniphi"),
		R2ProfileImagesPrefix:  strings.Trim(envDefault("R2_PROFILE_IMAGES_PREFIX", "profile-images"), "/"),
		R2QuestionImagesPrefix: strings.Trim(envDefault("R2_QUESTION_IMAGES_PREFIX", "quizzes-images"), "/"),
		R2PublicURL:            env("R2_PUBLIC_URL"),

		EmailChangeOTPSecret: env("EMAIL_CHANGE_OTP_SECRET"),
		BrevoAPIKey:          env("BREVO_API_KEY"),
		BrevoSenderEmail:     env("BREVO_SENDER_EMAIL"),
		BrevoSenderName:      envDefault("BREVO_SENDER_NAME", "Uniphi"),
	}
}

func env(key string, fallbacks ...string) string {
	if value := strings.TrimSpace(os.Getenv(key)); value != "" {
		return value
	}
	for _, fallback := range fallbacks {
		if value := strings.TrimSpace(os.Getenv(fallback)); value != "" {
			return value
		}
	}
	return ""
}

func envDefault(key, fallback string) string {
	if value := strings.TrimSpace(os.Getenv(key)); value != "" {
		return value
	}
	return fallback
}

// clerkFrontendAPI decodes the host name from a Clerk publishable key.
func clerkFrontendAPI(publishableKey string) string {
	parts := strings.SplitN(publishableKey, "_", 3)
	if len(parts) != 3 {
		return ""
	}
	decoded, err := base64.StdEncoding.DecodeString(parts[2])
	if err != nil {
		decoded, err = base64.RawStdEncoding.DecodeString(parts[2])
		if err != nil {
			return ""
		}
	}
	return strings.TrimSuffix(strings.TrimSpace(string(decoded)), "$")
}

func loadEnvFile(name string) {
	file, err := os.Open(name)
	if err != nil {
		return
	}
	defer file.Close()
	scanner := bufio.NewScanner(file)
	for scanner.Scan() {
		line := strings.TrimSpace(scanner.Text())
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		key, value, ok := strings.Cut(line, "=")
		if !ok {
			continue
		}
		key = strings.TrimSpace(key)
		value = strings.TrimSpace(value)
		value = strings.Trim(value, `"'`)
		if key == "" || os.Getenv(key) != "" {
			continue
		}
		_ = os.Setenv(key, value)
	}
}
