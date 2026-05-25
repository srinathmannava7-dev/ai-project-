// Speech-to-text using browser SpeechRecognition API
import { showToast } from './utils.js';

let recognition = null;
let isListening = false;

export function initSpeech() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) { document.getElementById('mic-btn').style.display = 'none'; return; }
  recognition = new SR();
  recognition.continuous = false;
  recognition.interimResults = false;
  recognition.lang = 'en-IN';
  recognition.onresult = e => {
    const transcript = e.results[0][0].transcript;
    document.getElementById('cin').value = transcript;
    stopListening();
    showToast('Heard', transcript.slice(0, 40));
  };
  recognition.onerror = () => stopListening();
  recognition.onend = () => stopListening();
}

export function toggleMic() {
  if (isListening) stopListening();
  else startListening();
}

function startListening() {
  if (!recognition) return;
  try {
    recognition.start();
    isListening = true;
    document.getElementById('mic-btn').classList.add('listening');
  } catch {}
}

function stopListening() {
  isListening = false;
  document.getElementById('mic-btn').classList.remove('listening');
  try { recognition.stop(); } catch {}
}
