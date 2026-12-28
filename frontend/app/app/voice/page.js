'use client';
import React, { useState, useRef } from 'react';
import Link from 'next/link';
import { Mic, MicOff, Phone, PhoneOff, Volume2, ExternalLink, ArrowLeft, Send, ShieldCheck } from 'lucide-react';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000';
const DEFAULT_TENANT = 'b8482901-8fcb-5d31-a7f4-8b7e809990df';

export default function VoiceSimulatorPage() {
  const [tenantId, setTenantId] = useState(DEFAULT_TENANT);
  const [inCall, setInCall] = useState(false);
  const [callState, setCallState] = useState('idle'); // idle | listening | transcribing | thinking | speaking
  const [statusText, setStatusText] = useState('Click "Start Voice Call" to begin talking.');
  const [turns, setTurns] = useState([]);
  const [textInput, setTextInput] = useState('');
  const [autoListen, setAutoListen] = useState(true);

  const mediaRecorderRef = useRef(null);
  const streamRef = useRef(null);
  const audioRef = useRef(null);
  const chunksRef = useRef([]);
  const inCallRef = useRef(false);
  const historyRef = useRef([]);

  const stopAudio = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
      mediaRecorderRef.current.stop();
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  };

  const endCall = () => {
    inCallRef.current = false;
    setInCall(false);
    stopRecording();
    stopAudio();
    setCallState('idle');
    setStatusText('Call ended. All citations stay visible below.');
  };

  const speakAndThenReveal = async (turnId, answerText, citations, metrics, sttMs = 0) => {
    setCallState('speaking');
    setStatusText('Speaking answer...');
    let ttsMs = 0;

    try {
      const t0 = performance.now();
      const resp = await fetch(`${API_BASE}/api/v1/voice/tts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: answerText, language: 'en' }),
      });
      ttsMs = Math.round(performance.now() - t0);
      if (resp.ok) {
        const blob = await resp.blob();
        const url = URL.createObjectURL(blob);
        const audio = new Audio(url);
        audioRef.current = audio;
        await new Promise((resolve) => {
          audio.onended = () => { URL.revokeObjectURL(url); resolve(); };
          audio.onerror = () => { URL.revokeObjectURL(url); resolve(); };
          audio.play().catch(() => resolve());
        });
      }
    } catch (_) {
      // Fallback: silent proceed so citations always show
    }

    // Reveal citations & full latency AFTER voice completes!
    setTurns((prev) =>
      prev.map((t) =>
        t.id === turnId
          ? {
              ...t,
              showCitations: true,
              citations,
              metrics: { ...metrics, sttMs, ttsMs },
            }
          : t
      )
    );

    if (inCallRef.current && autoListen) {
      startRecordingTurn();
    } else {
      setCallState('idle');
      setStatusText(inCallRef.current ? 'Ready — click Speak to talk again.' : 'Done.');
    }
  };

  const runVoiceTurn = async (queryText, sttMs = 0) => {
    const q = (queryText || '').trim();
    if (!q) return;

    const turnId = `turn_${Date.now()}`;
    setTurns((prev) => [
      ...prev,
      { id: turnId, user: q, answer: '', citations: [], showCitations: false, metrics: null },
    ]);
    setCallState('thinking');
    setStatusText('Searching Slack, Jira, Notion & GitHub...');

    let answerBuf = '';
    let finalCitations = [];
    let finalMetrics = {};

    try {
      const resp = await fetch(`${API_BASE}/api/v1/voice/query`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tenant_id: tenantId,
          user_id: 'voice_simulator',
          message: q,
          user_permissions: ['public'],
          chat_history: historyRef.current.slice(-4),
        }),
      });

      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const parts = buffer.split('\n\n');
        buffer = parts.pop() || '';
        for (const block of parts) {
          if (!block.startsWith('data: ')) continue;
          const evt = JSON.parse(block.slice(6));
          if (evt.event === 'token') {
            answerBuf += evt.token;
            setTurns((prev) => prev.map((t) => (t.id === turnId ? { ...t, answer: answerBuf } : t)));
          } else if (evt.event === 'done') {
            answerBuf = answerBuf || evt.answer || '';
            finalCitations = evt.citations || [];
            finalMetrics = evt.metrics || {};
            setTurns((prev) => prev.map((t) => (t.id === turnId ? { ...t, answer: answerBuf } : t)));
          }
        }
      }

      historyRef.current = [
        ...historyRef.current.slice(-4),
        { role: 'user', content: q },
        { role: 'assistant', content: answerBuf },
      ];

      await speakAndThenReveal(turnId, answerBuf, finalCitations, finalMetrics, sttMs);
    } catch (err) {
      setTurns((prev) =>
        prev.map((t) => (t.id === turnId ? { ...t, answer: `Error: ${err.message}`, showCitations: true } : t))
      );
      setCallState('idle');
      setStatusText(`Error: ${err.message}`);
    }
  };

  const startRecordingTurn = async () => {
    stopAudio();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];
      const mr = new MediaRecorder(stream, { mimeType: 'audio/webm' });
      mediaRecorderRef.current = mr;

      mr.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) chunksRef.current.push(e.data);
      };
      mr.onstop = async () => {
        if (!inCallRef.current) return;
        const blob = new Blob(chunksRef.current, { type: 'audio/webm' });
        if (!blob.size) {
          setCallState('idle');
          setStatusText('No audio captured. Click Send Turn.');
          return;
        }
        setCallState('transcribing');
        setStatusText('Transcribing speech...');
        const t0 = performance.now();
        const fd = new FormData();
        fd.append('file', blob, 'sim_turn.webm');
        try {
          const resp = await fetch(`${API_BASE}/api/v1/voice/stt`, { method: 'POST', body: fd });
          const data = await resp.json();
          const sttMs = Math.round(performance.now() - t0);
          if (data.transcript) {
            await runVoiceTurn(data.transcript, sttMs);
          } else {
            setCallState('idle');
            setStatusText('No clear speech detected — click Speak to try again.');
          }
        } catch (err) {
          setCallState('idle');
          setStatusText(`STT error: ${err.message}`);
        }
      };

      mr.start();
      setCallState('listening');
      setStatusText('Listening... speak in English or Hinglish, then click "Send Speech".');
    } catch (err) {
      setCallState('idle');
      setStatusText(`Microphone blocked: ${err.message}`);
    }
  };

  const startCall = async () => {
    inCallRef.current = true;
    setInCall(true);
    await startRecordingTurn();
  };

  const sendSpeechNow = () => {
    stopRecording();
  };

  const stateColor = {
    idle: '#878787',
    listening: '#05AD98',
    transcribing: '#048F7D',
    thinking: '#05AD98',
    speaking: '#05AD98',
  }[callState];

  return (
    <div style={{ minHeight: '100vh', background: '#F4F6F6', color: '#111616', fontFamily: 'var(--font-sans)' }}>
      {/* Top Bar */}
      <header style={{
        background: '#FFFFFF',
        borderBottom: '1px solid #BBBFBF',
        padding: '12px 24px',
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <Link href="/" style={{ color: '#878787', display: 'inline-flex', alignItems: 'center', gap: '4px', textDecoration: 'none', fontSize: '0.85rem' }}>
            <ArrowLeft size={16} /> Back
          </Link>
          <span style={{ width: 1, height: 18, background: '#BBBFBF' }} />
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 700, fontSize: '1rem' }}>
            <ShieldCheck size={18} color="#05AD98" />
            Cognitrag <span style={{ color: '#05AD98' }}>Voice Simulator</span>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <input
            value={tenantId}
            onChange={(e) => setTenantId(e.target.value)}
            title="Workspace Tenant ID"
            style={{
              width: 260,
              padding: '6px 10px',
              borderRadius: '7px',
              border: '1px solid #BBBFBF',
              fontSize: '0.75rem',
              background: '#F7F9F9',
              color: '#111616'
            }}
          />
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: '0.78rem', color: '#555A5A', cursor: 'pointer' }}>
            <input type="checkbox" checked={autoListen} onChange={(e) => setAutoListen(e.target.checked)} style={{ accentColor: '#05AD98' }} />
            Auto next turn
          </label>
        </div>
      </header>

      <main style={{ maxWidth: '880px', margin: '0 auto', padding: '24px 16px', display: 'flex', flexDirection: 'column', gap: '18px' }}>
        {/* Live Call Orb Card */}
        <section style={{
          background: '#FFFFFF',
          border: '1px solid #BBBFBF',
          borderRadius: '16px',
          padding: '24px',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: '14px',
          boxShadow: '0 8px 28px rgba(17,22,22,0.05)'
        }}>
          <div style={{ position: 'relative', width: 76, height: 76, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            {(callState === 'listening' || callState === 'speaking' || callState === 'thinking') && (
              <span className="vichy-pulse-ring" style={{ position: 'absolute', inset: 0, borderRadius: '50%', border: '2px solid #05AD98' }} />
            )}
            <div style={{
              width: 68,
              height: 68,
              borderRadius: '50%',
              background: stateColor,
              color: '#FFFFFF',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}>
              {callState === 'speaking' ? <Volume2 size={28} /> : callState === 'listening' ? <Mic size={28} /> : <Phone size={26} />}
            </div>
          </div>

          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '3px', height: 18 }}>
            {[0.45, 0.9, 0.65, 1, 0.55].map((h, i) => (
              <span
                key={i}
                className={callState === 'listening' || callState === 'speaking' || callState === 'thinking' ? 'vichy-wave-bar' : ''}
                style={{
                  width: 3,
                  borderRadius: 999,
                  background: '#05AD98',
                  height: `${Math.round(18 * h)}px`,
                  opacity: callState === 'idle' ? 0.35 : 1
                }}
              />
            ))}
          </div>

          <div style={{ fontSize: '0.88rem', fontWeight: 600, color: '#111616' }}>{statusText}</div>

          {/* Call Controls */}
          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', justifyContent: 'center' }}>
            {!inCall ? (
              <button
                onClick={startCall}
                style={{
                  background: '#05AD98',
                  color: '#FFFFFF',
                  border: 'none',
                  borderRadius: '999px',
                  padding: '10px 22px',
                  fontSize: '0.88rem',
                  fontWeight: 700,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '7px',
                  cursor: 'pointer'
                }}
              >
                <Phone size={15} /> Start Voice Call
              </button>
            ) : (
              <>
                {callState === 'listening' ? (
                  <button
                    onClick={sendSpeechNow}
                    style={{
                      background: '#05AD98',
                      color: '#FFFFFF',
                      border: 'none',
                      borderRadius: '999px',
                      padding: '10px 20px',
                      fontSize: '0.86rem',
                      fontWeight: 700,
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '7px',
                      cursor: 'pointer'
                    }}
                  >
                    <Send size={14} /> Send Speech
                  </button>
                ) : (
                  <button
                    onClick={startRecordingTurn}
                    style={{
                      background: '#E6F7F5',
                      color: '#048F7D',
                      border: '1px solid #05AD98',
                      borderRadius: '999px',
                      padding: '10px 20px',
                      fontSize: '0.86rem',
                      fontWeight: 700,
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '7px',
                      cursor: 'pointer'
                    }}
                  >
                    <Mic size={14} /> Speak Next Turn
                  </button>
                )}
                <button
                  onClick={endCall}
                  style={{
                    background: '#FFFFFF',
                    color: '#DC2626',
                    border: '1px solid #DC2626',
                    borderRadius: '999px',
                    padding: '10px 20px',
                    fontSize: '0.86rem',
                    fontWeight: 700,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '7px',
                    cursor: 'pointer'
                  }}
                >
                  <PhoneOff size={14} /> End Call
                </button>
              </>
            )}
          </div>

          {/* Text fallback in same conversation */}
          <div style={{ display: 'flex', gap: '8px', width: '100%', maxWidth: '560px', marginTop: '4px' }}>
            <input
              value={textInput}
              onChange={(e) => setTextInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && textInput.trim()) {
                  const v = textInput;
                  setTextInput('');
                  runVoiceTurn(v, 0);
                }
              }}
              placeholder="Or type a turn in English / Hinglish (keeps voice memory)..."
              style={{
                flex: 1,
                padding: '9px 12px',
                borderRadius: '8px',
                border: '1px solid #BBBFBF',
                fontSize: '0.84rem',
                background: '#FFFFFF',
                color: '#111616'
              }}
            />
            <button
              onClick={() => {
                if (!textInput.trim()) return;
                const v = textInput;
                setTextInput('');
                runVoiceTurn(v, 0);
              }}
              style={{
                background: '#111616',
                color: '#FFFFFF',
                border: 'none',
                borderRadius: '8px',
                padding: '9px 16px',
                fontSize: '0.84rem',
                fontWeight: 600,
                cursor: 'pointer'
              }}
            >
              Send
            </button>
          </div>
        </section>

        {/* Conversation Transcript + Post-Speech Citations */}
        <section style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          {turns.length === 0 && (
            <div style={{ textAlign: 'center', color: '#878787', fontSize: '0.86rem', padding: '24px' }}>
              Each voice turn speaks first — then displays verified Slack, Jira, Notion &amp; GitHub citations right below the reply.
            </div>
          )}
          {turns.map((t) => (
            <div key={t.id} style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {/* User bubble */}
              <div style={{
                alignSelf: 'flex-end',
                background: '#05AD98',
                color: '#FFFFFF',
                padding: '10px 14px',
                borderRadius: '12px',
                maxWidth: '80%',
                fontSize: '0.9rem'
              }}>
                {t.user}
              </div>

              {/* Assistant bubble + post-voice citations */}
              <div style={{
                background: '#FFFFFF',
                border: '1px solid #BBBFBF',
                borderRadius: '12px',
                padding: '14px 16px',
                display: 'flex',
                flexDirection: 'column',
                gap: '10px'
              }}>
                <div style={{ fontSize: '0.92rem', lineHeight: 1.5, color: '#111616' }}>
                  {t.answer || 'Thinking...'}
                </div>

                {!t.showCitations && t.answer && (
                  <div style={{ fontSize: '0.75rem', color: '#048F7D', fontWeight: 600 }}>
                    Speaking reply... citations will appear when audio finishes.
                  </div>
                )}

                {t.showCitations && t.metrics && (
                  <div style={{ fontSize: '0.72rem', fontWeight: 600, color: '#048F7D' }}>
                    {t.metrics.sttMs ? `STT ${t.metrics.sttMs}ms • ` : ''}
                    TTFT {t.metrics.ttft_ms}ms • TTS {t.metrics.ttsMs || 0}ms • Total {t.metrics.total_ms}ms
                  </div>
                )}

                {t.showCitations && t.citations?.length > 0 && (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '8px' }}>
                    {t.citations.map((c, idx) => (
                      <div key={idx} style={{
                        background: '#F7F9F9',
                        border: '1px solid #DCE0E0',
                        borderRadius: '8px',
                        padding: '8px 10px',
                        fontSize: '0.76rem'
                      }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', color: '#048F7D', fontWeight: 700, marginBottom: '3px' }}>
                          <span>{(c.source_type || 'SOURCE').toUpperCase()}</span>
                          {c.raw_ref_url && (
                            <a href={c.raw_ref_url} target="_blank" rel="noopener noreferrer" style={{ color: '#05AD98' }}>
                              <ExternalLink size={12} />
                            </a>
                          )}
                        </div>
                        <div style={{ color: '#555A5A', lineHeight: 1.4 }}>{(c.snippet || '').slice(0, 140)}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ))}
        </section>
      </main>
    </div>
  );
}
