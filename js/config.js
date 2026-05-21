// ============================================================
// Application config. NEVER hardcode API keys here.
// User enters their Groq key in the Settings page; it is stored
// in sessionStorage (cleared when the tab closes).
// ============================================================
export const CONFIG = {
  GROQ_API_URL: 'https://api.groq.com/openai/v1/chat/completions',
  GROQ_MODEL: 'llama-3.3-70b-versatile',
  CHAT_RATE_LIMIT_MS: 2000,
  TESSERACT_LANG: 'eng',
  MAX_IMAGE_SIZE_MB: 5,
  SUPPORTED_IMAGE_TYPES: ['image/jpeg', 'image/png', 'image/jpg', 'image/gif', 'image/webp', 'image/bmp']
};
