export interface VoiceLanguageOption {
  code: string;
  label: string;
  shortLabel: string;
  samplePrompt: string;
}

export const VOICE_LANGUAGES: VoiceLanguageOption[] = [
  {
    code: "en-IN",
    label: "English (India)",
    shortLabel: "EN-IN",
    samplePrompt: "What is Artificial Intelligence?",
  },
  {
    code: "te-IN",
    label: "Telugu (తెలుగు)",
    shortLabel: "TE",
    samplePrompt: "కృత్రిమ మేధస్సు అంటే ఏమిటి?",
  },
  {
    code: "hi-IN",
    label: "Hindi (हिन्दी)",
    shortLabel: "HI",
    samplePrompt: "कृत्रिम बुद्धिमत्ता क्या है?",
  },
  {
    code: "en-US",
    label: "English (US)",
    shortLabel: "EN-US",
    samplePrompt: "Explain quantum computing",
  },
  {
    code: "en-GB",
    label: "English (UK)",
    shortLabel: "EN-GB",
    samplePrompt: "What caused the French Revolution?",
  },
  {
    code: "ta-IN",
    label: "Tamil (தமிழ்)",
    shortLabel: "TA",
    samplePrompt: "செயற்கை நுண்ணறிவு என்றால் என்ன?",
  },
  {
    code: "kn-IN",
    label: "Kannada (ಕನ್ನಡ)",
    shortLabel: "KN",
    samplePrompt: "ಕೃತಕ ಬುದ್ಧಿಮತ್ತೆ ಎಂದರೇನು?",
  },
  {
    code: "ml-IN",
    label: "Malayalam (മലയാളം)",
    shortLabel: "ML",
    samplePrompt: "ആർട്ടിഫിഷ്യൽ ഇന്റലിജൻസ് എന്താണ്?",
  },
  {
    code: "mr-IN",
    label: "Marathi (मराठी)",
    shortLabel: "MR",
    samplePrompt: "कृत्रिम बुद्धिमत्ता म्हणजे काय?",
  },
  {
    code: "bn-IN",
    label: "Bengali (বাংলা)",
    shortLabel: "BN",
    samplePrompt: "কৃত্রিম বুদ্ধিমত্তা কী?",
  },
  {
    code: "es-ES",
    label: "Spanish (Español)",
    shortLabel: "ES",
    samplePrompt: "¿Qué es la inteligencia artificial?",
  },
  {
    code: "fr-FR",
    label: "French (Français)",
    shortLabel: "FR",
    samplePrompt: "Qu'est-ce que l'intelligence artificielle ?",
  },
];

export function detectQueryScriptLanguage(text: string): "en" | "te" | "hi" {
  if (/[\u0C00-\u0C7F]/.test(text)) return "te";
  if (/[\u0900-\u097F]/.test(text)) return "hi";
  return "en";
}
