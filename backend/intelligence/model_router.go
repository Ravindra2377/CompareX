package intelligence

import (
	"os"
)

// Supported active Groq models
const (
	ModelPrimary   = "qwen/qwen3.8-27b"
	ModelSecondary = "openai/gpt-oss-20b"
)

var activeChatModels = map[string]bool{
	"qwen/qwen3.8-27b":   true,
	"openai/gpt-oss-20b": true,
}

// GetPrimaryModel returns the configured primary model or default.
func GetPrimaryModel() string {
	if m := os.Getenv("GROQ_CHAT_MODEL"); m != "" && activeChatModels[m] {
		return m
	}
	return ModelPrimary
}

// GetSecondaryModel returns the backup model.
func GetSecondaryModel() string {
	if GetPrimaryModel() == ModelPrimary {
		return ModelSecondary
	}
	return ModelPrimary
}

// IsActiveModel checks if a model name is supported by Groq.
func IsActiveModel(m string) bool {
	return activeChatModels[m]
}
