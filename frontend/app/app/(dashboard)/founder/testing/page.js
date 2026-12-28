'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useUser } from '@clerk/nextjs';
import { Activity, RefreshCw, Database, CheckCircle2, Gauge, FlaskConical } from 'lucide-react';
import { getApiUrl } from '@/lib/api';

const FOUNDER_EMAIL = 'niteshkumarvarma5722@gmail.com';
const DEFAULT_TEST_EMAIL = 'varnityakumar5722@gmail.com';

export default function FounderTestingLabPage() {
  const { user } = useUser();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [testEmail, setTestEmail] = useState(DEFAULT_TEST_EMAIL);

  const allEmails = [
    user?.primaryEmailAddress?.emailAddress,
    ...(user?.emailAddresses?.map((e) => e.emailAddress) || []),
  ]
    .filter(Boolean)
    .map((e) => e.toLowerCase().trim());
  const isFounder = allEmails.includes(FOUNDER_EMAIL);

  const loadLab = useCallback(async () => {
    setLoading(true);
    try {
      const apiBase = getApiUrl();
      const res = await fetch(`${apiBase}/api/v1/founder/testing-lab?test_email=${encodeURIComponent(testEmail)}`);
      if (res.ok) {
        setData(await res.json());
      }
    } catch (err) {
      console.warn('Failed to load testing lab', err);
    } finally {
      setLoading(false);
    }
  }, [testEmail]);

  useEffect(() => {
    if (isFounder) loadLab();
  }, [isFounder, loadLab]);

  if (!isFounder) {
    return (
      <div style={{ maxWidth: '560px', margin: '3rem auto', padding: '2rem', textAlign: 'center', background: '#FFFFFF', border: '2px solid #111616', borderRadius: '14px' }}>
        <h1 style={{ fontSize: '1.25rem', fontWeight: 800 }}>Founder Access Only</h1>
        <p style={{ color: '#475569', fontSize: '0.9rem' }}>This testing &amp; latency lab is restricted to {FOUNDER_EMAIL}.</p>
      </div>
    );
  }

  const ws = data?.test_workspace || {};
  const lat = data?.latency_summary || {};
  const sc = data?.scaling || {};
  const recent = data?.recent_events || [];

  const statCard = (label, s, unit = 'ms', highlight = false) => (
    <div style={{
      background: highlight ? '#0d1b22' : '#FFFFFF',
      color: highlight ? '#f8fafc' : '#111616',
      border: '2px solid #111616',
      boxShadow: '4px 4px 0 #111616',
      borderRadius: '12px',
      padding: '14px',
    }}>
      <div style={{ fontSize: '0.72rem', fontWeight: 800, textTransform: 'uppercase', color: highlight ? '#5eead4' : '#048F7D' }}>
        {label}
      </div>
      <div style={{ fontSize: '1.45rem', fontWeight: 800, marginTop: '4px' }}>
        {typeof s === 'number' ? `${s} ${unit}` : `${s?.avg_ms || 0} ${unit}`}
      </div>
      {typeof s === 'object' && s !== null && (
        <div style={{ fontSize: '0.72rem', color: highlight ? '#cbd5e1' : '#475569', marginTop: '4px' }}>
          p50: {s.p50_ms}ms • p95: {s.p95_ms}ms • n={s.count}
        </div>
      )}
    </div>
  );

  return (
    <div style={{ maxWidth: '1100px', margin: '0 auto', padding: '1.5rem', color: '#111616' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '12px', marginBottom: '1.5rem' }}>
        <div>
          <div style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            padding: '3px 10px',
            borderRadius: '999px',
            background: '#A7F3D0',
            border: '1.5px solid #111616',
            fontSize: '0.7rem',
            fontWeight: 800,
            marginBottom: '6px',
          }}>
            <FlaskConical size={12} /> FOUNDER TESTING &amp; LATENCY LAB
          </div>
          <h1 style={{ fontSize: '1.65rem', fontWeight: 800, margin: 0 }}>
            Voice Latency &amp; Test Workspace
          </h1>
          <p style={{ fontSize: '0.88rem', color: '#334155', margin: '4px 0 0' }}>
            Live workflow health for <strong>{testEmail}</strong> and real per-stage Voice AI timings.
          </p>
        </div>

        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          <input
            type="email"
            value={testEmail}
            onChange={(e) => setTestEmail(e.target.value)}
            style={{
              padding: '7px 10px',
              borderRadius: '8px',
              border: '1.5px solid #111616',
              background: '#FFFFFF',
              color: '#111616',
              fontSize: '0.82rem',
              fontWeight: 600,
              width: '230px',
            }}
          />
          <button
            type="button"
            onClick={loadLab}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              background: '#05AD98',
              color: '#FFFFFF',
              border: '1.5px solid #111616',
              boxShadow: '2px 2px 0 #111616',
              borderRadius: '8px',
              padding: '7px 14px',
              fontSize: '0.82rem',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            <RefreshCw size={14} /> Refresh
          </button>
        </div>
      </div>

      {loading ? (
        <div style={{ padding: '2rem', fontWeight: 700 }}>Loading live diagnostics...</div>
      ) : (
        <>
          {/* Test Workspace Overview */}
          <section style={{
            background: '#FFFFFF',
            border: '2px solid #111616',
            boxShadow: '4px 4px 0 #111616',
            borderRadius: '14px',
            padding: '18px',
            marginBottom: '1.5rem',
          }}>
            <h2 style={{ fontSize: '1.02rem', fontWeight: 800, margin: '0 0 12px', display: 'flex', alignItems: 'center', gap: '7px' }}>
              <Database size={16} color="#05AD98" /> Test Account: {ws.email}
            </h2>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '10px', fontSize: '0.84rem' }}>
              <div><strong>Workspace:</strong> {ws.workspace_name || '—'}</div>
              <div><strong>Plan:</strong> {(ws.plan || '—').toUpperCase()}</div>
              <div><strong>Clerk ID:</strong> <code style={{ fontSize: '0.72rem' }}>{ws.clerk_user_id || 'Not found'}</code></div>
              <div><strong>Documents / Chunks:</strong> {ws.doc_count} docs / {ws.chunk_count} chunks</div>
            </div>
            <div style={{ marginTop: '10px', display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
              {(ws.connected_apps || []).map((a, i) => (
                <span key={i} style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                  fontSize: '0.72rem',
                  fontWeight: 700,
                  padding: '3px 9px',
                  borderRadius: '999px',
                  background: '#F0FDF9',
                  border: '1px solid #05AD98',
                  color: '#048F7D',
                }}>
                  <CheckCircle2 size={12} /> {a.integration_type.toUpperCase()}
                </span>
              ))}
            </div>
          </section>

          {/* Phase 2 Scaling Health */}
          <h2 style={{ fontSize: '1.05rem', fontWeight: 800, margin: '0 0 10px', display: 'flex', alignItems: 'center', gap: '7px' }}>
            <Activity size={17} color="#05AD98" /> Phase 2 Scaling Health
          </h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '12px', marginBottom: '1.5rem' }}>
            <div style={{ background: '#0d1b22', color: '#f8fafc', border: '2px solid #111616', boxShadow: '4px 4px 0 #111616', borderRadius: '12px', padding: '14px' }}>
              <div style={{ fontSize: '0.7rem', fontWeight: 800, color: '#5eead4', textTransform: 'uppercase' }}>LLM Primary</div>
              <div style={{ fontSize: '0.98rem', fontWeight: 800, marginTop: '6px' }}>{sc.llm_primary || 'vertex/gemini-2.5-flash'}</div>
              <div style={{ fontSize: '0.72rem', color: '#cbd5e1', marginTop: '4px' }}>Fallback: Groq chain</div>
            </div>
            <div style={{ background: '#FFFFFF', border: '2px solid #111616', boxShadow: '4px 4px 0 #111616', borderRadius: '12px', padding: '14px' }}>
              <div style={{ fontSize: '0.7rem', fontWeight: 800, color: '#048F7D', textTransform: 'uppercase' }}>Query Cache</div>
              <div style={{ fontSize: '1.35rem', fontWeight: 800, marginTop: '4px' }}>{sc.cache?.hit_rate_pct ?? 0}% hit</div>
              <div style={{ fontSize: '0.72rem', color: '#475569', marginTop: '4px' }}>
                {sc.cache?.hits ?? 0} hits &bull; {sc.cache?.misses ?? 0} miss &bull; {sc.cache?.entries ?? 0} keys
              </div>
            </div>
            <div style={{ background: '#FFFFFF', border: '2px solid #111616', boxShadow: '4px 4px 0 #111616', borderRadius: '12px', padding: '14px' }}>
              <div style={{ fontSize: '0.7rem', fontWeight: 800, color: '#048F7D', textTransform: 'uppercase' }}>Rate Limiter</div>
              <div style={{ fontSize: '1.35rem', fontWeight: 800, marginTop: '4px' }}>{sc.rate_limiter?.blocked_requests ?? 0} blocked</div>
              <div style={{ fontSize: '0.72rem', color: '#475569', marginTop: '4px' }}>
                {sc.rate_limiter?.user_limit_per_min ?? 30}/m user &bull; {sc.rate_limiter?.tenant_limit_per_min ?? 120}/m team
              </div>
            </div>
            <div style={{ background: '#FFFFFF', border: '2px solid #111616', boxShadow: '4px 4px 0 #111616', borderRadius: '12px', padding: '14px' }}>
              <div style={{ fontSize: '0.7rem', fontWeight: 800, color: '#048F7D', textTransform: 'uppercase' }}>Async Queue ({sc.queue?.backend || 'local'})</div>
              <div style={{ fontSize: '1.35rem', fontWeight: 800, marginTop: '4px' }}>{sc.queue?.done ?? 0} done</div>
              <div style={{ fontSize: '0.72rem', color: '#475569', marginTop: '4px' }}>
                {sc.queue?.queued ?? 0} queued &bull; {sc.queue?.running ?? 0} run &bull; {sc.queue?.failed ?? 0} fail
              </div>
            </div>
            <div style={{ background: '#FFFFFF', border: '2px solid #111616', boxShadow: '4px 4px 0 #111616', borderRadius: '12px', padding: '14px' }}>
              <div style={{ fontSize: '0.7rem', fontWeight: 800, color: '#048F7D', textTransform: 'uppercase' }}>Delta Hash Sync</div>
              <div style={{ fontSize: '1.35rem', fontWeight: 800, marginTop: '4px' }}>{sc.content_hash?.skipped_unchanged ?? 0} skipped</div>
              <div style={{ fontSize: '0.72rem', color: '#475569', marginTop: '4px' }}>
                {sc.content_hash?.updated_changed ?? 0} updated &bull; {sc.content_hash?.tracked_docs ?? 0} tracked
              </div>
            </div>
          </div>

          {/* Latency Breakdown Grid */}
          <h2 style={{ fontSize: '1.05rem', fontWeight: 800, margin: '0 0 10px', display: 'flex', alignItems: 'center', gap: '7px' }}>
            <Gauge size={17} color="#05AD98" /> Voice Latency Breakdown (Last Word → Audio Reply)
          </h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: '12px', marginBottom: '1.5rem' }}>
            {statCard('Est. End-to-End', lat.estimated_voice_e2e_ms || 0, 'ms', true)}
            {statCard('VAD Endpointing', lat.vad_silence_ms || 250, 'ms')}
            {statCard('STT (Speech→Text)', lat.stt)}
            {statCard('RAG TTFS (1st Sent.)', lat.rag_ttfs)}
            {statCard('RAG Total', lat.rag_total)}
            {statCard('TTS (Text→Speech)', lat.tts)}
          </div>

          {/* Recent Events Table */}
          <section style={{
            background: '#FFFFFF',
            border: '2px solid #111616',
            boxShadow: '4px 4px 0 #111616',
            borderRadius: '14px',
            padding: '18px',
          }}>
            <h2 style={{ fontSize: '1rem', fontWeight: 800, margin: '0 0 12px', display: 'flex', alignItems: 'center', gap: '7px' }}>
              <Activity size={16} color="#05AD98" /> Recent Stage Timings ({recent.length})
            </h2>
            {recent.length === 0 ? (
              <p style={{ color: '#475569', fontSize: '0.86rem', margin: 0 }}>
                No latency events logged yet. Ask 1–2 Voice questions in the Extension and click Refresh!
              </p>
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem' }}>
                  <thead>
                    <tr style={{ borderBottom: '2px solid #111616', textAlign: 'left' }}>
                      <th style={{ padding: '8px' }}>Stage</th>
                      <th style={{ padding: '8px' }}>Duration</th>
                      <th style={{ padding: '8px' }}>Details</th>
                      <th style={{ padding: '8px' }}>Time</th>
                    </tr>
                  </thead>
                  <tbody>
                    {recent.map((e, i) => (
                      <tr key={i} style={{ borderBottom: '1px solid #cbd5e1' }}>
                        <td style={{ padding: '8px', fontWeight: 800, textTransform: 'uppercase', color: '#048F7D' }}>{e.stage}</td>
                        <td style={{ padding: '8px', fontWeight: 700 }}>{e.duration_ms} ms</td>
                        <td style={{ padding: '8px', color: '#334155' }}>
                          {e.meta?.provider ? `Provider: ${e.meta.provider}` : ''}
                          {e.meta?.ttfs_ms ? `TTFT ${e.meta.ttft_ms}ms • TTFS ${e.meta.ttfs_ms}ms` : ''}
                          {e.meta?.query ? ` — "${e.meta.query}"` : ''}
                        </td>
                        <td style={{ padding: '8px', color: '#64748b' }}>{(e.created_at || '').slice(11, 19)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
