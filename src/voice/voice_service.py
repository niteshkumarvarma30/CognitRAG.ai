"""
Cognitrag Voice Service — Primary: Deepgram Nova-3 STT + Cartesia Sonic TTS
Fallback: Sarvam AI (Saaras STT + Bulbul TTS)

Used directly by FastAPI /api/v1/voice/stt and /api/v1/voice/tts so the
Chrome Extension and Web App work immediately with zero WebRTC binary setup,
while pipecat_agent.py provides full-duplex SmallWebRTC streaming.
"""

from __future__ import annotations

import base64
import os
import time
from typing import Any, Dict, Tuple

import requests

# Persistent HTTP session for keep-alive connection reuse across STT/TTS calls (Saanjh-style low latency)
_HTTP_SESSION = requests.Session()


def _env(name: str, default: str = "") -> str:
    return os.environ.get(name, default).strip().strip('"').strip("'")


def get_voice_provider_status() -> Dict[str, Any]:
    dg = bool(_env("DEEPGRAM_API_KEY"))
    ca = bool(_env("CARTESIA_API_KEY"))
    sv = bool(_env("SARVAM_API_KEY"))
    gq = bool(_env("GROQ_API_KEY"))
    return {
        "voice_provider": _env("VOICE_PROVIDER", "deepgram_cartesia"),
        "stt_primary": "deepgram/nova-3 (multi)" if dg else "none",
        "stt_fallback": "sarvam/saaras:v3" if sv else "none",
        "tts_primary": "cartesia/sonic-3" if ca else "none",
        "tts_fallback": "sarvam/bulbul" if sv else "none",
        "llm_fast": _env("VOICE_FAST_MODEL", "openai/gpt-oss-20b") if gq else "none",
        "keys_configured": {
            "deepgram": dg,
            "cartesia": ca,
            "sarvam": sv,
            "groq": gq,
        },
    }


def transcribe_audio_with_fallback(
    audio_bytes: bytes,
    content_type: str = "audio/webm",
    filename: str = "audio.webm",
) -> Dict[str, Any]:
    """
    Transcribe English/Hinglish speech:
      1. Primary: Deepgram Nova-3 (language=multi, smart_format=true)
      2. Fallback: Sarvam AI (speech-to-text-translate saaras:v3 -> saarika:v2.5)
    """
    if not audio_bytes:
        return {"transcript": "", "provider": "none", "latency_ms": 0, "status": "empty"}

    t0 = time.time()
    dg_key = _env("DEEPGRAM_API_KEY")
    preferred = _env("VOICE_PROVIDER", "deepgram_cartesia")
    errors = []

    # 1. Primary: Deepgram Nova-3 (code-switched Hinglish via language=multi)
    if dg_key and preferred != "sarvam":
        try:
            resp = _HTTP_SESSION.post(
                "https://api.deepgram.com/v1/listen?model=nova-3&language=multi&smart_format=true&punctuate=true",
                headers={
                    "Authorization": f"Token {dg_key}",
                    "Content-Type": content_type or "audio/webm",
                },
                data=audio_bytes,
                timeout=15,
            )
            if resp.status_code == 200:
                data = resp.json()
                alt = (
                    data.get("results", {})
                    .get("channels", [{}])[0]
                    .get("alternatives", [{}])[0]
                )
                transcript = (alt.get("transcript") or "").strip()
                if transcript:
                    return {
                        "transcript": transcript,
                        "detected_language": data.get("results", {}).get("channels", [{}])[0].get("detected_language", "multi"),
                        "provider": "deepgram/nova-3",
                        "latency_ms": int((time.time() - t0) * 1000),
                        "status": "success",
                    }
                errors.append("deepgram: empty transcript")
            else:
                errors.append(f"deepgram HTTP {resp.status_code}")
        except Exception as e:
            errors.append(f"deepgram: {str(e)[:120]}")

    # 2. Fallback: Sarvam AI (saaras:v3 translate -> saarika:v2.5)
    sv_key = _env("SARVAM_API_KEY")
    if sv_key:
        t1 = time.time()
        try:
            files = {"file": (filename or "audio.webm", audio_bytes, content_type or "audio/webm")}
            resp = requests.post(
                "https://api.sarvam.ai/speech-to-text-translate",
                headers={"api-subscription-key": sv_key},
                files=files,
                data={"model": "saaras:v3"},
                timeout=20,
            )
            if resp.status_code == 200:
                j = resp.json()
                transcript = (j.get("transcript") or "").strip()
                return {
                    "transcript": transcript,
                    "detected_language": j.get("language_code", "hi-IN"),
                    "provider": "sarvam/saaras:v3 (fallback)",
                    "latency_ms": int((time.time() - t1) * 1000),
                    "status": "success" if transcript else "partial",
                    "fallback_reasons": errors,
                }
            errors.append(f"sarvam HTTP {resp.status_code}")
        except Exception as e:
            errors.append(f"sarvam: {str(e)[:120]}")

    return {
        "transcript": "",
        "provider": "none",
        "latency_ms": int((time.time() - t0) * 1000),
        "status": "error",
        "errors": errors,
    }


def synthesize_speech_with_fallback(
    text: str,
    language: str = "en",
) -> Tuple[bytes, str, str, int]:
    """
    Convert short spoken answer text to audio bytes:
      1. Primary: Cartesia Sonic-3 (WAV 24kHz)
      2. Fallback: Sarvam AI Bulbul TTS (WAV)
    Returns: (audio_bytes, media_type, provider_used, latency_ms)
    """
    clean_text = (text or "").strip()
    if not clean_text:
        return b"", "audio/wav", "none", 0

    t0 = time.time()
    ca_key = _env("CARTESIA_API_KEY")
    ca_voice = _env("CARTESIA_VOICE_ID", "a0e99841-438c-4a64-b679-ae501e7d53b7")
    preferred = _env("VOICE_PROVIDER", "deepgram_cartesia")
    errors = []

    # 1. Primary: Cartesia Sonic-3
    if ca_key and preferred != "sarvam":
        try:
            lang_code = "hi" if language in ("hi", "hi-latn", "mixed") else "en"
            resp = _HTTP_SESSION.post(
                "https://api.cartesia.ai/tts/bytes",
                headers={
                    "X-API-Key": ca_key,
                    "Cartesia-Version": "2024-06-10",
                    "Content-Type": "application/json",
                },
                json={
                    "model_id": "sonic-3",
                    "transcript": clean_text,
                    "voice": {"mode": "id", "id": ca_voice},
                    "language": lang_code,
                    "output_format": {
                        "container": "wav",
                        "encoding": "pcm_s16le",
                        "sample_rate": 24000,
                    },
                },
                timeout=15,
            )
            if resp.status_code == 200 and resp.content:
                return resp.content, "audio/wav", "cartesia/sonic-3", int((time.time() - t0) * 1000)
            errors.append(f"cartesia HTTP {resp.status_code}: {resp.text[:100]}")
        except Exception as e:
            errors.append(f"cartesia: {str(e)[:120]}")

    # 2. Fallback: Sarvam AI Bulbul TTS
    sv_key = _env("SARVAM_API_KEY")
    if sv_key:
        t1 = time.time()
        try:
            resp = requests.post(
                "https://api.sarvam.ai/text-to-speech",
                headers={
                    "api-subscription-key": sv_key,
                    "Content-Type": "application/json",
                },
                json={
                    "inputs": [clean_text[:500]],
                    "target_language_code": "hi-IN" if language in ("hi", "hi-latn", "mixed") else "en-IN",
                    "speaker": "meera",
                    "model": "bulbul:v1",
                },
                timeout=15,
            )
            if resp.status_code == 200:
                audios = resp.json().get("audios") or []
                if audios:
                    wav_bytes = base64.b64decode(audios[0])
                    return wav_bytes, "audio/wav", "sarvam/bulbul (fallback)", int((time.time() - t1) * 1000)
            errors.append(f"sarvam TTS HTTP {resp.status_code}")
        except Exception as e:
            errors.append(f"sarvam TTS: {str(e)[:120]}")

    raise RuntimeError(f"All TTS providers failed: {'; '.join(errors)}")
