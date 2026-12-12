// Browser speech synthesis helper (en-US) for English vocabulary and example pronunciation.

function pickEnglishVoice(synth) {
  if (!synth || typeof synth.getVoices !== 'function') return null;
  const voices = synth.getVoices() || [];
  return (
    voices.find((v) => v.lang && v.lang.toLowerCase() === 'en-us') ||
    voices.find((v) => v.lang && v.lang.toLowerCase().startsWith('en')) ||
    null
  );
}

export function isTtsSupported() {
  return (
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof window.SpeechSynthesisUtterance === 'function'
  );
}

export function getTtsAvailability() {
  if (!isTtsSupported()) {
    return { supported: false, voicesLoaded: false, hasEnglishVoice: false };
  }
  try {
    const synth = window.speechSynthesis;
    const voices = typeof synth.getVoices === 'function' ? synth.getVoices() || [] : [];
    const voicesLoaded = voices.length > 0;
    const hasEnglishVoice = Boolean(pickEnglishVoice(synth));
    return { supported: true, voicesLoaded, hasEnglishVoice };
  } catch {
    return { supported: false, voicesLoaded: false, hasEnglishVoice: false };
  }
}

export function stopSpeaking() {
  if (!isTtsSupported()) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // Ignore synthesis cancel failures on restricted environments.
  }
}

export function speak(text, { lang = 'en-US', rate = 0.95, onError = null } = {}) {
  const clean = String(text ?? '').trim();
  if (!clean || !isTtsSupported()) return false;

  try {
    const synth = window.speechSynthesis;
    synth.cancel();

    const utterance = new window.SpeechSynthesisUtterance(clean);
    utterance.lang = lang;
    utterance.rate = rate;

    const voice = pickEnglishVoice(synth);
    if (voice) {
      utterance.voice = voice;
    }
    if (typeof onError === 'function') {
      utterance.onerror = () => {
        try {
          onError();
        } catch {
          // Ignore callback errors.
        }
      };
    }

    synth.speak(utterance);
    return true;
  } catch {
    return false;
  }
}
