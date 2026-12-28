"""
Cognitrag Real-Time Pipecat Voice Agent (adapted from Saanjh/app/backend/pipecat_agent.py).

Primary Stack:
  - Transport : SmallWebRTC (browser / Chrome Extension mic -> Python server)
  - VAD/Turn  : SileroVADAnalyzer + LocalSmartTurnAnalyzerV3 (local CPU, <1ms, barge-in)
  - STT / ASR : Deepgram Nova-3 (language="multi" for Hinglish)  [Fallback: Sarvam AI]
  - Brain/LLM : Cognitrag run_voice_fast_path_stream() (BM25 + Exact ID + Neo4j + Groq)
  - TTS       : Cartesia Sonic-3 (Language.HI / EN, <90ms)        [Fallback: Sarvam AI]

Install optional WebRTC/Pipecat dependencies when running full-duplex SmallWebRTC:
    pip install "pipecat-ai[webrtc,deepgram,cartesia,sarvam,openai,silero]" aiortc
"""

from __future__ import annotations

import os
import sys
import time
from pathlib import Path
from typing import List, Optional

from dotenv import load_dotenv

WORKSPACE_ROOT = Path(__file__).resolve().parent.parent.parent
sys.path.insert(0, str(WORKSPACE_ROOT))
load_dotenv(WORKSPACE_ROOT / ".env", override=True)

from src.retrieval.voice_fast_path import run_voice_fast_path_stream


def _env(name: str, default: str = "") -> str:
    return os.environ.get(name, default).strip().strip('"').strip("'")


def build_cognitrag_pipeline(
    transport,
    tenant_id: str,
    user_id: str = "voice_user",
    user_permissions: Optional[List[str]] = None,
):
    """Assemble the real-time Hinglish Pipecat pipeline backed by Cognitrag voice_fast_path."""
    from pipecat.audio.turn.smart_turn.local_smart_turn_v3 import LocalSmartTurnAnalyzerV3
    from pipecat.audio.vad.silero import SileroVADAnalyzer
    from pipecat.audio.vad.vad_analyzer import VADParams
    from pipecat.frames.frames import Frame, TTSSpeakFrame, TranscriptionFrame
    from pipecat.pipeline.pipeline import Pipeline
    from pipecat.pipeline.runner import PipelineParams, PipelineWorker
    from pipecat.processors.aggregators.llm_context import LLMContext
    from pipecat.processors.aggregators.llm_response_universal import (
        LLMContextAggregatorPair,
        LLMUserAggregatorParams,
    )
    from pipecat.processors.frame_processor import FrameDirection, FrameProcessor
    from pipecat.transcriptions.language import Language
    from pipecat.turns.user_stop import TurnAnalyzerUserTurnStopStrategy
    from pipecat.turns.user_turn_strategies import UserTurnStrategies

    preferred = _env("VOICE_PROVIDER", "deepgram_cartesia")
    perms = user_permissions or ["public"]

    # 1. STT: Deepgram Nova-3 primary -> Sarvam AI fallback
    dg_key = _env("DEEPGRAM_API_KEY")
    sv_key = _env("SARVAM_API_KEY")
    if dg_key and preferred != "sarvam":
        from pipecat.services.deepgram.stt import DeepgramSTTService
        stt = DeepgramSTTService(
            api_key=dg_key,
            settings=DeepgramSTTService.Settings(
                model="nova-3",
                language="multi",
                interim_results=True,
                punctuate=True,
            ),
        )
    elif sv_key:
        from pipecat.services.sarvam.stt import SarvamSTTService
        stt = SarvamSTTService(api_key=sv_key)
    else:
        raise RuntimeError("Configure DEEPGRAM_API_KEY (primary) or SARVAM_API_KEY (fallback) in .env")

    # 2. TTS: Cartesia Sonic-3 primary -> Sarvam AI Bulbul fallback
    ca_key = _env("CARTESIA_API_KEY")
    if ca_key and preferred != "sarvam":
        from pipecat.services.cartesia.tts import CartesiaTTSService
        tts = CartesiaTTSService(
            api_key=ca_key,
            settings=CartesiaTTSService.Settings(
                model="sonic-3",
                voice=_env("CARTESIA_VOICE_ID", "a0e99841-438c-4a64-b679-ae501e7d53b7"),
                language=Language.HI,
            ),
        )
    elif sv_key:
        from pipecat.services.sarvam.tts import SarvamTTSService
        tts = SarvamTTSService(api_key=sv_key)
    else:
        raise RuntimeError("Configure CARTESIA_API_KEY (primary) or SARVAM_API_KEY (fallback) in .env")

    # 3. Local VAD + Smart Turn v3 (matches Saanjh tuning for Hinglish barge-in)
    vad = SileroVADAnalyzer(
        params=VADParams(
            confidence=0.75,
            start_secs=0.25,
            stop_secs=0.25,
            min_volume=0.6,
        )
    )
    user_aggregator, assistant_aggregator = LLMContextAggregatorPair(
        LLMContext(),
        user_params=LLMUserAggregatorParams(
            vad_analyzer=vad,
            user_turn_strategies=UserTurnStrategies(
                stop=[TurnAnalyzerUserTurnStopStrategy(turn_analyzer=LocalSmartTurnAnalyzerV3())]
            ),
        ),
    )

    # 4. Cognitrag Custom FrameProcessor (replaces SaanjhStateRouter)
    class CognitragVoiceRouter(FrameProcessor):
        async def process_frame(self, frame: Frame, direction: FrameDirection):
            await super().process_frame(frame, direction)
            if isinstance(frame, TranscriptionFrame) and frame.text.strip():
                t0 = time.perf_counter()
                spoke_first = False
                try:
                    for evt in run_voice_fast_path_stream(
                        tenant_id=tenant_id,
                        query=frame.text,
                        user_id=user_id,
                        user_permissions=perms,
                    ):
                        if evt["event"] == "first_sentence" and not spoke_first:
                            spoke_first = True
                            await self.push_frame(TTSSpeakFrame(evt["text"], append_to_context=False))
                        elif evt["event"] == "done" and not spoke_first and evt.get("answer"):
                            await self.push_frame(TTSSpeakFrame(evt["answer"], append_to_context=False))
                    _ = (time.perf_counter() - t0) * 1000.0
                except Exception:
                    await self.push_frame(
                        TTSSpeakFrame("Sorry, I hit a temporary issue fetching your workspace records.", append_to_context=False)
                    )
                return

            await self.push_frame(frame, direction)

    pipeline = Pipeline([
        transport.input(),
        stt,
        user_aggregator,
        CognitragVoiceRouter(),
        tts,
        transport.output(),
        assistant_aggregator,
    ])

    return PipelineWorker(
        pipeline,
        params=PipelineParams(
            audio_in_sample_rate=16000,
            audio_out_sample_rate=24000,
            allow_interruptions=True,
        ),
    )


if __name__ == "__main__":
    from src.voice.voice_service import get_voice_provider_status
    print("[Cognitrag Pipecat Agent]", get_voice_provider_status())
