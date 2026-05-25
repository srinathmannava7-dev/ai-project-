// Configuration constants - NEVER hardcode API keys here
export const CONFIG = {
  GROQ_API_URL: 'https://api.groq.com/openai/v1/chat/completions',
  GROQ_MODEL: 'llama-3.3-70b-versatile',
  CHAT_RATE_LIMIT_MS: 2000,
  TESSERACT_LANG: 'eng',
  MAX_IMAGE_SIZE_MB: 5,
  SUPPORTED_IMAGES: ['image/jpeg', 'image/png', 'image/jpg', 'image/webp']
};
