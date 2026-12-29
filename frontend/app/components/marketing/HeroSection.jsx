'use client';
import React, { useState, useEffect, useRef } from 'react';
import {
  ArrowRight,
  Volume2,
  Square,
  ExternalLink,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Phone,
  Settings,
  Mic,
} from 'lucide-react';

import { getApiUrl } from '@/lib/api';

const DEMOS = [
  {
    key: 'msteams',
    label: 'MS Teams',
    tabUrl: 'teams.microsoft.com/l/channel/platform-eng',
    tabBadge: 'Microsoft Teams • Platform Eng',
    tabTitle: 'Release window moved to October 15',
    tabBody: 'Ananya Nair confirmed staging passed all checks and locked the final production cutover slot.',
    tabHighlight: 'Q3 billing launch approved for October 15 — zero blockers remaining.',
    query: 'Teams mein release window ka kya update tha?',
    spokenQuery: 'टीम्स में रिलीज़ विंडो का क्या अपडेट था?',
    queryLang: 'hi',
    answer: 'In the Platform Eng Teams channel, Ananya confirmed the Q3 billing launch is approved for October 15 with zero blockers.',
    citations: [
      { src: 'MS TEAMS', meta: 'Platform Eng • Ananya Nair', text: 'Release window locked for October 15; staging passed all checks.' },
    ],
    theme: {
      fontFamily: '"Segoe UI", -apple-system, BlinkMacSystemFont, Roboto, sans-serif',
      bg: '#F5F5F5',
      barBg: '#464775',
      barText: '#FFFFFF',
      barLabel: 'Microsoft Teams',
      titleColor: '#242424',
      bodyColor: '#424242',
      badgeBg: '#E8EBFA',
      badgeColor: '#444791',
      badgeBorder: '#C5CBE9',
      accent: '#5B5FC7',
      highlightBg: '#E8EBFA',
      highlightBorder: '#5B5FC7',
      highlightText: '#242424',
    },
  },
  {
    key: 'slack',
    label: 'Slack',
    tabUrl: 'app.slack.com/client/eng-standup',
    tabBadge: 'Slack • #eng-standup',
    tabTitle: 'Staging Checkout Incident Thread',
    tabBody: 'Arjun Mehta confirmed Secrets Manager was rotated and startup guard checks were merged.',
    tabHighlight: 'Staging was using sk_live_ instead of sk_test_.',
    query: 'Bhai, Slack mein staging 401 pe kya update tha?',
    spokenQuery: 'भाई, स्लैक में स्टेजिंग 401 पर क्या अपडेट था?',
    queryLang: 'hi',
    answer: 'In #eng-standup, Arjun confirmed live Stripe keys caused the 401 error and rotated them to test keys.',
    citations: [
      { src: 'SLACK', meta: '#eng-standup • Arjun Mehta', text: 'Rotated sk_live_ to sk_test_ in AWS Secrets Manager.' },
    ],
    theme: {
      fontFamily: '"Lato", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
      bg: '#FFFFFF',
      barBg: '#3F0E40',
      barText: '#FFFFFF',
      barLabel: 'Slack  •  #eng-standup',
      titleColor: '#1D1C1D',
      bodyColor: '#454245',
      badgeBg: '#F4EDE4',
      badgeColor: '#4A154B',
      badgeBorder: '#DFD3DF',
      accent: '#4A154B',
      highlightBg: '#FDF2F8',
      highlightBorder: '#E01E5A',
      highlightText: '#1D1C1D',
    },
  },
  {
    key: 'github',
    label: 'GitHub',
    tabUrl: 'github.com/org/spark-fork/pull/4512',
    tabBadge: 'GitHub • PR #4512',
    tabTitle: 'Fix TaskSchedulerImpl deadlock on executor loss',
    tabBody: 'Resolves simultaneous stage cancellation & executor termination inside the cluster scheduler.',
    tabHighlight: 'Decouples stage-abort notifications from the TaskSchedulerImpl synchronized lock.',
    query: 'Bhai, Spark deadlock wala issue kis PR mein fix hua tha?',
    spokenQuery: 'भाई, स्पार्क डेडलॉक वाला इश्यू किस पीआर में फिक्स हुआ था?',
    queryLang: 'hi',
    answer: 'PR #4512 fixed the deadlock by decoupling stage-abort notifications from the TaskSchedulerImpl lock when Kubernetes executors drop.',
    citations: [
      { src: 'GITHUB', meta: 'PR #4512 • Chen Wei', text: 'Decoupled stage-abort notifications from TaskSchedulerImpl lock...' },
    ],
    theme: {
      fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans", Helvetica, Arial, sans-serif',
      bg: '#FFFFFF',
      barBg: '#24292F',
      barText: '#FFFFFF',
      barLabel: 'GitHub  /  spark-fork  /  PR #4512',
      titleColor: '#1F2328',
      bodyColor: '#59636E',
      badgeBg: '#DAFBE1',
      badgeColor: '#1A7F37',
      badgeBorder: '#ACEEBB',
      accent: '#0969DA',
      highlightBg: '#DDF4FF',
      highlightBorder: '#0969DA',
      highlightText: '#1F2328',
    },
  },
  {
    key: 'jira',
    label: 'Jira',
    tabUrl: 'org.atlassian.net/browse/BILL-101',
    tabBadge: 'Jira • BILL-101',
    tabTitle: 'Staging checkout returns 401 Unauthorized',
    tabBody: 'Linked GitHub PR #45 rotated keys inside AWS Secrets Manager and restored staging checkout.',
    tabHighlight: 'Staging EC2 instance received live Stripe keys instead of sandbox test keys.',
    query: 'Staging pe checkout 401 error kyun aa raha tha?',
    spokenQuery: 'स्टेजिंग पर चेकआउट 401 एरर क्यों आ रहा था?',
    queryLang: 'hi',
    answer: 'Staging was using live Stripe production keys instead of test keys. PR #45 rotated them in Secrets Manager and resolved BILL-101.',
    citations: [
      { src: 'SLACK', meta: '#engineering-alerts • SRE', text: 'AWS EC2 instance injected with live keys instead of sandbox keys.' },
    ],
    theme: {
      fontFamily: '"Atlassian Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
      bg: '#F7F8F9',
      barBg: '#0052CC',
      barText: '#FFFFFF',
      barLabel: 'Jira Software  •  BILL-101',
      titleColor: '#172B4D',
      bodyColor: '#44546F',
      badgeBg: '#E9F2FF',
      badgeColor: '#0C66E4',
      badgeBorder: '#CCE0FF',
      accent: '#0052CC',
      highlightBg: '#E9F2FF',
      highlightBorder: '#0052CC',
      highlightText: '#172B4D',
    },
  },
  {
    key: 'notion',
    label: 'Notion',
    tabUrl: 'notion.so/org/q3-billing-migration-prd',
    tabBadge: 'Notion • PRD',
    tabTitle: 'Q3 Billing Migration — Target Schedule',
    tabBody: 'Staging runs on AWS EC2; production runs on AWS ECS with OAuth 2.0 + PKCE.',
    tabHighlight: 'Target launch date is October 15.',
    query: 'When is the billing migration launch date according to the PRD?',
    spokenQuery: 'When is the billing migration launch date according to the PRD?',
    queryLang: 'en',
    answer: 'According to the Q3 Billing Migration PRD, the committed launch date is October 15.',
    citations: [
      { src: 'NOTION', meta: 'PRD • Priya Sharma', text: 'Target launch delivery date is committed for October 15.' },
    ],
    theme: {
      fontFamily: 'ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif',
      bg: '#FFFFFF',
      barBg: '#F7F6F3',
      barText: '#37352F',
      barLabel: 'Notion  •  Q3 Billing PRD',
      titleColor: '#37352F',
      bodyColor: '#5F5E5B',
      badgeBg: '#F1F1EF',
      badgeColor: '#37352F',
      badgeBorder: '#E3E2E0',
      accent: '#37352F',
      highlightBg: '#FBF3DB',
      highlightBorder: '#DFAB01',
      highlightText: '#37352F',
    },
  },
];

export default function HeroSection() {
  const [activeIdx, setActiveIdx] = useState(0);
  const [paused, setPaused] = useState(false);
  const [speakingKey, setSpeakingKey] = useState(null);
  const [demoPhase, setDemoPhase] = useState('idle'); // 'idle' | 'asking' | 'thinking' | 'speaking' | 'cited'
  const [extView, setExtView] = useState('voice'); // 'voice' | 'chat'
  const phaseTimerRef = useRef([]);
  const activeAudioRef = useRef(null);

  const clearPhaseTimers = () => {
    phaseTimerRef.current.forEach((t) => clearTimeout(t));
    phaseTimerRef.current = [];
  };

  const stopVoiceDemo = () => {
    clearPhaseTimers();
    if (activeAudioRef.current) {
      activeAudioRef.current.pause();
      activeAudioRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setSpeakingKey(null);
    setDemoPhase('idle');
    setPaused(false);
  };

  const pickBestVoice = (lang) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
    const voices = window.speechSynthesis.getVoices() || [];
    if (lang === 'hi') {
      return (
        voices.find((v) => /hi-IN/i.test(v.lang) && /natural|neural|google|microsoft/i.test(v.name)) ||
        voices.find((v) => /hi-IN/i.test(v.lang)) ||
        voices.find((v) => /en-IN/i.test(v.lang)) ||
        voices.find((v) => /en/i.test(v.lang)) ||
        null
      );
    }
    return (
      voices.find((v) => /en-IN|en-US|en-GB/i.test(v.lang) && /natural|neural|google|microsoft/i.test(v.name)) ||
      voices.find((v) => /en/i.test(v.lang)) ||
      null
    );
  };

  const speakUtterance = async (text, lang = 'en', rate = 0.96, pitch = 1.0) => {
    // 1. Try real backend neural TTS (Cartesia Sonic-3 / Sarvam natural Hinglish voice) first
    try {
      const apiBase = getApiUrl();
      const resp = await fetch(`${apiBase}/api/v1/voice/tts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, language: lang }),
      });
      if (resp.ok) {
        const blob = await resp.blob();
        if (blob && blob.size > 500) {
          const audioUrl = URL.createObjectURL(blob);
          await new Promise((resolve) => {
            const audio = new Audio(audioUrl);
            activeAudioRef.current = audio;
            audio.onended = () => {
              URL.revokeObjectURL(audioUrl);
              activeAudioRef.current = null;
              resolve();
            };
            audio.onerror = () => {
              URL.revokeObjectURL(audioUrl);
              activeAudioRef.current = null;
              resolve();
            };
            audio.play().catch(() => resolve());
          });
          return;
        }
      }
    } catch (_) {
      // Fall back to browser SpeechSynthesis cleanly
    }

    // 2. Fallback: natural local SpeechSynthesis using Devanagari for Hinglish so words like "hua" never spell out
    await new Promise((resolve) => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
        const t = setTimeout(resolve, 1400);
        phaseTimerRef.current.push(t);
        return;
      }
      const utter = new SpeechSynthesisUtterance(text);
      const voice = pickBestVoice(lang);
      if (voice) utter.voice = voice;
      utter.lang = lang === 'hi' ? 'hi-IN' : 'en-IN';
      utter.rate = rate;
      utter.pitch = pitch;
      utter.onend = () => resolve();
      utter.onerror = () => resolve();
      window.speechSynthesis.speak(utter);
    });
  };

  const playStoredVoice = async (item) => {
    if (speakingKey === item.key) {
      stopVoiceDemo();
      return;
    }
    stopVoiceDemo();
    setPaused(true);
    setSpeakingKey(item.key);

    setDemoPhase('asking');
    await speakUtterance(item.spokenQuery || item.query, item.queryLang || 'en', 0.96, 1.0);

    setDemoPhase('thinking');
    await new Promise((r) => {
      const t = setTimeout(r, 600);
      phaseTimerRef.current.push(t);
    });

    setDemoPhase('speaking');
    await speakUtterance(item.answer, 'en', 0.98, 1.0);

    setDemoPhase('cited');
    const endTimer = setTimeout(() => {
      setSpeakingKey(null);
      setDemoPhase('idle');
      setPaused(false);
    }, 1800);
    phaseTimerRef.current.push(endTimer);
  };

  useEffect(() => {
    return () => {
      clearPhaseTimers();
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  useEffect(() => {
    if (paused) return;
    const id = setInterval(() => {
      setActiveIdx((prev) => (prev + 1) % DEMOS.length);
    }, 4200);
    return () => clearInterval(id);
  }, [paused]);

  const current = DEMOS[activeIdx];

  return (
    <section className="hero-section" style={{
      display: 'flex',
      alignItems: 'center',
      padding: 'clamp(28px, 5vw, 56px) 0 clamp(36px, 6vw, 64px)',
      background: 'radial-gradient(circle at 80% 25%, rgba(5, 173, 152, 0.11) 0%, rgba(240, 253, 249, 0) 58%)'
    }}>
      <div className="landing-container hero-grid" style={{
        width: '100%',
        display: 'grid',
        gridTemplateColumns: 'minmax(0, 0.92fr) minmax(0, 1.25fr)',
        gap: '44px',
        alignItems: 'stretch'
      }}>
        {/* LEFT COLUMN */}
        <div style={{ minWidth: 0, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '20px', paddingBottom: '2px' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
            <h1 style={{
              fontSize: 'clamp(2rem, 4.4vw, 3.8rem)',
              lineHeight: 1.06,
              letterSpacing: '-0.04em',
              color: '#111616',
              margin: 0,
              fontWeight: 780
            }}>
              Your team&apos;s knowledge.<br />
              <span style={{ color: '#05AD98' }}>Spoken inside every tab.</span>
            </h1>

            <p style={{
              fontSize: '1.22rem',
              lineHeight: 1.68,
              color: '#0A0A0A',
              margin: '6px 0 0',
              maxWidth: '540px'
            }}>
              Sign up, get your Chrome Extension, and install it. Connect{' '}
              <strong style={{ color: '#5B5FC7', fontWeight: 800 }}>Microsoft Teams</strong>,{' '}
              <strong style={{ color: '#4A154B', fontWeight: 800 }}>Slack</strong>,{' '}
              <strong style={{ color: '#24292F', fontWeight: 800 }}>GitHub</strong>,{' '}
              <strong style={{ color: '#0052CC', fontWeight: 800 }}>Jira</strong>, and{' '}
              <strong style={{ color: '#37352F', fontWeight: 800, borderBottom: '2px solid #DFAB01' }}>Notion</strong>{' '}
              once. Open the Chrome Side Panel, speak in{' '}
              <strong style={{ color: '#000000', fontWeight: 800, fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif', fontStyle: 'italic', fontSize: '1.04em' }}>English or Hinglish</strong>, and get instant answers backed by clickable source proof.
            </p>
          </div>

          {/* Compact Single-Line Solo & Teams Buttons (Bottom-aligned with right mockup) */}
          <div className="hero-cta-row" style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', maxWidth: '500px', width: '100%' }}>
            <a
              href="/sign-up?plan=solo"
              onClick={() => { if (typeof window !== 'undefined') localStorage.setItem('cognitrag_plan', 'solo'); }}
              style={{
                flex: '1 1 180px',
                backgroundColor: '#FFFFFF',
                color: '#111616',
                border: '1.5px solid #111616',
                boxShadow: '3px 3px 0 #111616',
                textDecoration: 'none',
                borderRadius: '9px',
                padding: '10px 14px',
                fontSize: '0.83rem',
                fontWeight: 700,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '5px',
                whiteSpace: 'nowrap'
              }}
            >
              Lead Only &bull; $4/mo <ArrowRight size={13} />
            </a>
            <a
              href="/sign-up?plan=teams"
              onClick={() => { if (typeof window !== 'undefined') localStorage.setItem('cognitrag_plan', 'teams'); }}
              style={{
                flex: '1 1 200px',
                backgroundColor: '#05AD98',
                color: '#FFFFFF',
                border: '1.5px solid #111616',
                boxShadow: '3px 3px 0 #111616',
                textDecoration: 'none',
                borderRadius: '9px',
                padding: '10px 14px',
                fontSize: '0.83rem',
                fontWeight: 700,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '5px',
                whiteSpace: 'nowrap'
              }}
            >
              Team &bull; $19/mo (10 Seats) <ArrowRight size={13} />
            </a>
          </div>
        </div>

        {/* RIGHT COLUMN — Bold Browser Frame + Floating Cognitrag Voice Overlay */}
        <div
          className="hero-browser-wrap"
          onMouseEnter={() => setPaused(true)}
          onMouseLeave={() => setPaused(false)}
          style={{ position: 'relative', minWidth: 0, display: 'flex', flexDirection: 'column', padding: '0 14px' }}
        >
          {/* Left / Right Arrow Buttons */}
          <button
            type="button"
            className="hero-arrow-btn hero-arrow-left"
            aria-label="Previous app"
            onClick={() => setActiveIdx((prev) => (prev - 1 + DEMOS.length) % DEMOS.length)}
            style={{
              position: 'absolute',
              left: '-6px',
              top: '50%',
              transform: 'translateY(-50%)',
              zIndex: 5,
              width: '32px',
              height: '32px',
              borderRadius: '50%',
              background: '#FFFFFF',
              border: '1.5px solid #111616',
              color: '#111616',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              boxShadow: '0 4px 12px rgba(17, 22, 22, 0.14)'
            }}
          >
            <ChevronLeft size={16} />
          </button>
          <button
            type="button"
            className="hero-arrow-btn hero-arrow-right"
            aria-label="Next app"
            onClick={() => setActiveIdx((prev) => (prev + 1) % DEMOS.length)}
            style={{
              position: 'absolute',
              right: '-6px',
              top: '50%',
              transform: 'translateY(-50%)',
              zIndex: 5,
              width: '32px',
              height: '32px',
              borderRadius: '50%',
              background: '#FFFFFF',
              border: '1.5px solid #111616',
              color: '#111616',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              boxShadow: '0 4px 12px rgba(17, 22, 22, 0.14)'
            }}
          >
            <ChevronRight size={16} />
          </button>

          {/* Bold Editorial Browser Window */}
          <div style={{
            position: 'relative',
            backgroundColor: '#EEF2F2',
            border: '2px solid #111616',
            borderRadius: '18px',
            overflow: 'hidden',
            boxShadow: '0 24px 52px rgba(17, 22, 22, 0.15)',
            display: 'flex',
            flexDirection: 'column',
            flex: 1
          }}>
            {/* Top Chrome Bar */}
            <div style={{
              backgroundColor: '#E5E9E9',
              borderBottom: '1.5px solid #111616',
              padding: '9px 14px',
              display: 'flex',
              alignItems: 'center',
              gap: '10px'
            }}>
              <div style={{ display: 'flex', gap: '6px' }}>
                <span style={{ width: 10, height: 10, borderRadius: '50%', background: '#EF4444' }} />
                <span style={{ width: 10, height: 10, borderRadius: '50%', background: '#F59E0B' }} />
                <span style={{ width: 10, height: 10, borderRadius: '50%', background: '#05AD98' }} />
              </div>
              <div style={{
                flex: 1,
                backgroundColor: '#FFFFFF',
                border: '1px solid #BBBFBF',
                borderRadius: '6px',
                padding: '3px 10px',
                fontSize: '0.72rem',
                color: '#555A5A',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis'
              }}>
                https://{current.tabUrl}
              </div>
              <div className="hero-browser-tabs" style={{ display: 'flex', gap: '4px', flexShrink: 0 }}>
                {DEMOS.map((d, i) => (
                  <button
                    key={d.key}
                    type="button"
                    onClick={() => setActiveIdx(i)}
                    style={{
                      border: i === activeIdx ? '1.5px solid #05AD98' : '1px solid #BBBFBF',
                      backgroundColor: i === activeIdx ? '#E6F7F5' : '#FFFFFF',
                      color: i === activeIdx ? '#048F7D' : '#555A5A',
                      fontSize: '0.66rem',
                      fontWeight: 700,
                      padding: '3px 8px',
                      borderRadius: '6px',
                      cursor: 'pointer'
                    }}
                  >
                    {d.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Layered Workspace: Authentic App Tab + Overlaid Cognitrag Chrome Extension Side Panel */}
            <div className="hero-browser-grid" style={{ position: 'relative', flex: 1, display: 'grid', gridTemplateColumns: '0.94fr 1.06fr', minHeight: '425px', backgroundColor: current.theme.bg, transition: 'background-color 0.25s ease' }}>
              {/* Background App Tab (Authentic colors & font for all 5 apps) */}
              <div style={{
                padding: '0 0 18px 0',
                backgroundColor: current.theme.bg,
                fontFamily: current.theme.fontFamily,
                display: 'flex',
                flexDirection: 'column',
                borderRight: '1px solid #DCE0E0',
                transition: 'all 0.25s ease'
              }}>
                {/* Authentic App Mini Header Strip */}
                <div style={{
                  backgroundColor: current.theme.barBg,
                  color: current.theme.barText,
                  padding: '8px 16px',
                  fontSize: '0.73rem',
                  fontWeight: 700,
                  letterSpacing: '0.01em',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  borderBottom: '1px solid rgba(0,0,0,0.08)'
                }}>
                  <span>{current.theme.barLabel}</span>
                  <span style={{ fontSize: '0.62rem', opacity: 0.85, fontWeight: 600 }}>Live Tab</span>
                </div>

                <div style={{ padding: '16px 18px 0', display: 'flex', flexDirection: 'column', gap: '12px', flex: 1 }}>
                  <span style={{
                    width: 'fit-content',
                    fontSize: '0.69rem',
                    fontWeight: 700,
                    padding: '3px 10px',
                    borderRadius: '999px',
                    backgroundColor: current.theme.badgeBg,
                    border: `1px solid ${current.theme.badgeBorder}`,
                    color: current.theme.badgeColor
                  }}>
                    {current.tabBadge}
                  </span>

                  <div style={{ fontSize: '1.02rem', fontWeight: 700, color: current.theme.titleColor, lineHeight: 1.32 }}>
                    {current.tabTitle}
                  </div>

                  <p style={{ margin: 0, fontSize: '0.82rem', color: current.theme.bodyColor, lineHeight: 1.55 }}>
                    {current.tabBody}
                  </p>

                  {/* Authentic App Highlight Callout */}
                  <div style={{
                    backgroundColor: current.theme.highlightBg,
                    color: current.theme.highlightText,
                    borderLeft: `3.5px solid ${current.theme.highlightBorder}`,
                    padding: '9px 11px',
                    borderRadius: '4px 7px 7px 4px',
                    fontSize: '0.79rem',
                    fontWeight: 600,
                    lineHeight: 1.45,
                    boxShadow: '0 2px 6px rgba(17, 22, 22, 0.06)'
                  }}>
                    {current.tabHighlight}
                  </div>

                  <div style={{ marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    <div style={{ fontSize: '0.64rem', fontWeight: 700, color: '#878787', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                      Background App (5 Connected)
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px' }}>
                      {DEMOS.map((d, i) => (
                        <button
                          key={d.key}
                          type="button"
                          onClick={() => setActiveIdx(i)}
                          style={{
                            fontSize: '0.66rem',
                            fontWeight: 700,
                            padding: '3px 8px',
                            borderRadius: '999px',
                            border: i === activeIdx ? `1.5px solid ${d.theme.accent}` : '1px solid #BBBFBF',
                            backgroundColor: i === activeIdx ? d.theme.badgeBg : '#FFFFFF',
                            color: i === activeIdx ? d.theme.badgeColor : '#6B7070',
                            cursor: 'pointer'
                          }}
                        >
                          {d.label}
                        </button>
                      ))}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '0.71rem', color: '#05AD98', fontWeight: 650 }}>
                      <CheckCircle2 size={13} />
                      Context auto-detected
                    </div>
                  </div>
                </div>
              </div>

              {/* OVERLAY: Actual Cognitrag Chrome Extension Side Panel floating over the live app */}
              <div style={{
                position: 'relative',
                backgroundColor: '#FFFFFF',
                display: 'flex',
                flexDirection: 'column',
                borderLeft: '2px solid #111616',
                boxShadow: '-14px 0 34px rgba(17, 22, 22, 0.22)',
                zIndex: 2
              }}>
                {/* Extension Header */}
                <div style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '10px 13px',
                  background: 'linear-gradient(180deg, #FFFFFF 0%, #F1F4F4 100%)',
                  borderBottom: '1px solid #DCE0E0'
                }}>
                  <div>
                    <div style={{ fontSize: '0.88rem', fontWeight: 800, color: '#111616', lineHeight: 1.1 }}>Cognitrag</div>
                    <div style={{ fontSize: '0.62rem', color: '#878787', marginTop: '1px' }}>Voice AI Copilot &amp; Fast-Path</div>
                  </div>
                  <div style={{ display: 'flex', gap: '5px' }}>
                    <button
                      type="button"
                      onClick={() => { setExtView('voice'); playStoredVoice(current); }}
                      title="Start Voice Demo"
                      style={{
                        width: 27,
                        height: 27,
                        borderRadius: '7px',
                        background: '#FFFFFF',
                        border: '1px solid #BBBFBF',
                        color: '#e11d48',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        cursor: 'pointer'
                      }}
                    >
                      <Phone size={12} />
                    </button>
                    <span style={{
                      width: 27,
                      height: 27,
                      borderRadius: '7px',
                      background: '#FFFFFF',
                      border: '1px solid #BBBFBF',
                      color: '#878787',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center'
                    }}>
                      <Settings size={12} />
                    </span>
                  </div>
                </div>

                {/* Body: Voice Call Orb (Default) or Chat View */}
                <div style={{ padding: '12px', display: 'flex', flexDirection: 'column', gap: '10px', flex: 1 }}>
                  {extView === 'voice' ? (
                    <div style={{
                      borderRadius: '14px',
                      padding: '15px 12px',
                      background: 'radial-gradient(circle at 50% 35%, #0c3530 0%, #0a141c 75%)',
                      border: '1px solid #1e3b40',
                      color: '#F8FAFC',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      gap: '10px',
                      boxShadow: '0 12px 28px rgba(0, 0, 0, 0.22)'
                    }}>
                      <div style={{ width: '100%', display: 'flex', justifyContent: 'space-between', fontSize: '0.62rem' }}>
                        <span style={{ color: speakingKey ? '#2dd4bf' : '#94A3B8', fontWeight: 700 }}>
                          ● {speakingKey
                            ? demoPhase === 'asking'
                              ? 'Listening'
                              : demoPhase === 'thinking'
                                ? 'Searching'
                                : demoPhase === 'cited'
                                  ? 'Verified'
                                  : 'Speaking'
                            : 'Voice ready'}
                        </span>
                        <span style={{ fontFamily: 'monospace', color: '#94A3B8' }}>00:0{speakingKey ? '3' : '0'}</span>
                      </div>

                      {/* Pulsing Voice Orb */}
                      <div style={{ position: 'relative', width: 84, height: 84, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        <span
                          className={speakingKey ? 'vichy-pulse-ring' : ''}
                          style={{
                            position: 'absolute',
                            inset: 0,
                            borderRadius: '50%',
                            border: speakingKey ? '2px solid #05AD98' : '2px solid #3b82f6'
                          }}
                        />
                        <div style={{
                          width: 68,
                          height: 68,
                          borderRadius: '50%',
                          background: 'radial-gradient(circle, #0d5a4f 0%, #0b2c2a 100%)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '3px'
                        }}>
                          {[0.45, 0.85, 1, 0.7, 0.95, 0.6, 0.45].map((h, i) => (
                            <span
                              key={i}
                              className={speakingKey ? 'vichy-wave-bar' : ''}
                              style={{
                                width: '3px',
                                borderRadius: '999px',
                                backgroundColor: '#2dd4bf',
                                height: `${Math.round(24 * h)}px`
                              }}
                            />
                          ))}
                        </div>
                      </div>

                      <div style={{ fontSize: '0.59rem', letterSpacing: '0.14em', color: '#94A3B8', fontWeight: 700 }}>
                        COGNITRAG &bull; {speakingKey ? demoPhase.toUpperCase() : 'STANDING BY'}
                      </div>
                      <div style={{ fontSize: '0.7rem', textAlign: 'center', color: '#CBD5E1', lineHeight: 1.4, maxWidth: '220px' }}>
                        {speakingKey
                          ? `"${current.answer.slice(0, 78)}..."`
                          : <>Tap <strong style={{ color: '#2dd4bf' }}>Start Voice</strong> for a hands-free English &amp; Hinglish conversation.</>}
                      </div>

                      <div style={{ display: 'flex', gap: '7px' }}>
                        <button
                          type="button"
                          onClick={() => playStoredVoice(current)}
                          style={{
                            backgroundColor: '#05AD98',
                            color: '#FFFFFF',
                            border: 'none',
                            borderRadius: '7px',
                            padding: '6px 12px',
                            fontSize: '0.7rem',
                            fontWeight: 700,
                            cursor: 'pointer'
                          }}
                        >
                          {speakingKey ? 'Stop Voice' : 'Start Voice'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setExtView('chat')}
                          style={{
                            backgroundColor: '#FFFFFF',
                            color: '#111616',
                            border: '1px solid #BBBFBF',
                            borderRadius: '7px',
                            padding: '6px 12px',
                            fontSize: '0.7rem',
                            fontWeight: 700,
                            cursor: 'pointer'
                          }}
                        >
                          Chat View
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span style={{ fontSize: '0.64rem', fontWeight: 700, color: '#048F7D', background: '#E6F7F5', padding: '2px 8px', borderRadius: '999px' }}>
                          Workspace Mode
                        </span>
                        <button
                          type="button"
                          onClick={() => setExtView('voice')}
                          style={{ fontSize: '0.65rem', fontWeight: 700, color: '#05AD98', background: 'none', border: 'none', cursor: 'pointer' }}
                        >
                          ← Voice Orb
                        </button>
                      </div>
                      <div style={{ alignSelf: 'flex-end', maxWidth: '94%', backgroundColor: '#05AD98', color: '#FFFFFF', padding: '7px 10px', borderRadius: '9px', fontSize: '0.74rem', lineHeight: 1.38 }}>
                        {current.query}
                      </div>
                      <div style={{ backgroundColor: '#F7F9F9', border: '1px solid #DCE0E0', borderRadius: '9px', padding: '9px 10px', fontSize: '0.74rem', color: '#111616', lineHeight: 1.42 }}>
                        {current.answer}
                        <div style={{ marginTop: '6px' }}>
                          <button
                            type="button"
                            onClick={() => playStoredVoice(current)}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '5px',
                              background: '#E6F7F5',
                              color: '#048F7D',
                              border: '1px solid rgba(5, 173, 152, 0.35)',
                              borderRadius: '999px',
                              padding: '3px 9px',
                              fontSize: '0.65rem',
                              fontWeight: 700,
                              cursor: 'pointer'
                            }}
                          >
                            {speakingKey ? <Square size={8} fill="currentColor" /> : <Volume2 size={11} />}
                            {speakingKey ? 'Stop' : 'Play voice reply'}
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Verified Citation Card */}
                  <div style={{
                    backgroundColor: speakingKey && demoPhase === 'cited' ? '#E6F7F5' : '#F7F9F9',
                    border: speakingKey && demoPhase === 'cited' ? '1px solid #05AD98' : '1px solid #DCE0E0',
                    borderRadius: '8px',
                    padding: '7px 9px',
                    fontSize: '0.68rem',
                    transition: 'all 0.25s ease'
                  }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', color: '#048F7D', fontWeight: 700, marginBottom: '2px' }}>
                      <span>{current.citations[0].src} &bull; {current.citations[0].meta}</span>
                      <ExternalLink size={10} />
                    </div>
                    <div style={{ color: '#0A0A0A' }}>{current.citations[0].text}</div>
                  </div>
                </div>

                {/* Real Extension Bottom Composer */}
                <div style={{
                  marginTop: 'auto',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '8px 10px',
                  backgroundColor: '#FFFFFF',
                  borderTop: '1px solid #DCE0E0'
                }}>
                  <button
                    type="button"
                    onClick={() => { setExtView('voice'); playStoredVoice(current); }}
                    title="Start voice demo"
                    style={{
                      width: 28,
                      height: 28,
                      borderRadius: '7px',
                      border: '1px solid #BBBFBF',
                      backgroundColor: '#F7F9F9',
                      color: '#555A5A',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      cursor: 'pointer'
                    }}
                  >
                    <Mic size={13} />
                  </button>
                  <div style={{
                    flex: 1,
                    border: '1px solid #BBBFBF',
                    borderRadius: '7px',
                    padding: '5px 9px',
                    fontSize: '0.68rem',
                    color: '#878787',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis'
                  }}>
                    Ask about this ticket, PR, or topic...
                  </div>
                  <button
                    type="button"
                    onClick={() => { setExtView('chat'); playStoredVoice(current); }}
                    style={{
                      backgroundColor: '#05AD98',
                      color: '#FFFFFF',
                      border: 'none',
                      borderRadius: '7px',
                      padding: '5px 11px',
                      fontSize: '0.7rem',
                      fontWeight: 700,
                      cursor: 'pointer'
                    }}
                  >
                    Ask
                  </button>
                </div>
              </div>
            </div>

            {/* Bottom Dots */}
            <div style={{
              display: 'flex',
              justifyContent: 'center',
              gap: '6px',
              padding: '7px 0',
              backgroundColor: '#E5E9E9',
              borderTop: '1px solid #DCE0E0'
            }}>
              {DEMOS.map((d, i) => (
                <button
                  key={d.key}
                  type="button"
                  onClick={() => setActiveIdx(i)}
                  aria-label={`Show ${d.label}`}
                  style={{
                    width: i === activeIdx ? '22px' : '7px',
                    height: '7px',
                    borderRadius: '999px',
                    border: 'none',
                    cursor: 'pointer',
                    backgroundColor: i === activeIdx ? '#05AD98' : '#878787',
                    transition: 'all 0.25s ease'
                  }}
                />
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
