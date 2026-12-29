'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useUser } from '@clerk/nextjs';
import { History, Users, Calendar, ShieldCheck, RefreshCw, MessageSquare } from 'lucide-react';
import { getApiUrl } from '@/lib/api';

export default function HistoryPage() {
  const { user } = useUser();
  const [planMode, setPlanMode] = useState('solo');
  const [activeTab, setActiveTab] = useState('mine'); // 'mine' | 'team'
  const [sessions, setSessions] = useState([]);
  const [teamSessions, setTeamSessions] = useState([]);
  const [loading, setLoading] = useState(true);

  const userEmail = (user?.primaryEmailAddress?.emailAddress || '').toLowerCase().trim();
  const tenantId = user?.id || '';

  const loadData = useCallback(async () => {
    if (!tenantId || !userEmail) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const apiBase = getApiUrl();
      const myRes = await fetch(
        `${apiBase}/api/v1/history/mine?tenant_id=${encodeURIComponent(tenantId)}&user_id=${encodeURIComponent(userEmail)}`
      );
      if (myRes.ok) {
        const myData = await myRes.json();
        setSessions(myData.sessions || []);
      }

      if (planMode === 'teams') {
        const tRes = await fetch(
          `${apiBase}/api/v1/history/team-conversations?tenant_id=${encodeURIComponent(tenantId)}&user_id=${encodeURIComponent(userEmail)}`
        );
        if (tRes.ok) {
          const tData = await tRes.json();
          setTeamSessions(tData.sessions || []);
        }
      }
    } catch (err) {
      console.warn('Failed to load history', err);
    } finally {
      setLoading(false);
    }
  }, [tenantId, userEmail, planMode]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const p = localStorage.getItem('cognitrag_plan');
      setPlanMode(p === 'teams' ? 'teams' : 'solo');
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const fmtDate = (iso) => {
    if (!iso) return '—';
    try {
      return new Date(iso).toLocaleString();
    } catch {
      return iso;
    }
  };

  return (
    <div style={{ maxWidth: '1040px', margin: '0 auto', padding: '1.5rem', color: '#111616' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '12px', marginBottom: '1.5rem' }}>
        <div>
          <h1 style={{ fontSize: '1.75rem', fontWeight: 800, margin: 0, letterSpacing: '-0.02em' }}>
            Chat History
          </h1>
          <p style={{ fontSize: '0.9rem', color: '#334155', margin: '4px 0 0' }}>
            {planMode === 'teams'
              ? 'View your own conversations and track shared Q&As across your Team workspace.'
              : 'Your private Lead Only Voice & Text conversations saved by date.'}
          </p>
        </div>

        <button
          type="button"
          onClick={loadData}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            background: '#FFFFFF',
            border: '1.5px solid #111616',
            boxShadow: '2px 2px 0 #111616',
            color: '#111616',
            borderRadius: '9px',
            padding: '7px 14px',
            fontSize: '0.82rem',
            fontWeight: 700,
            cursor: 'pointer',
          }}
        >
          <RefreshCw size={14} /> Refresh
        </button>
      </div>

      {/* Tabs (Team Admin gets both My History + Team Activity metadata tab) */}
      {planMode === 'teams' && (
        <div style={{ display: 'inline-flex', gap: '8px', marginBottom: '1.25rem' }}>
          <button
            type="button"
            onClick={() => setActiveTab('mine')}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '8px 16px',
              borderRadius: '10px',
              border: '1.5px solid #111616',
              boxShadow: activeTab === 'mine' ? '3px 3px 0 #111616' : 'none',
              background: activeTab === 'mine' ? '#A7F3D0' : '#FFFFFF',
              color: '#111616',
              fontSize: '0.85rem',
              fontWeight: 800,
              cursor: 'pointer',
            }}
          >
            <History size={15} /> My History
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('team')}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '8px 16px',
              borderRadius: '10px',
              border: '1.5px solid #111616',
              boxShadow: activeTab === 'team' ? '3px 3px 0 #111616' : 'none',
              background: activeTab === 'team' ? '#A7F3D0' : '#FFFFFF',
              color: '#111616',
              fontSize: '0.85rem',
              fontWeight: 800,
              cursor: 'pointer',
            }}
          >
            <Users size={15} /> Shared Team Chats
          </button>
        </div>
      )}

      {loading ? (
        <div style={{ padding: '2rem', color: '#334155', fontWeight: 600 }}>Loading history...</div>
      ) : activeTab === 'mine' ? (
        sessions.length === 0 ? (
          <div style={{
            background: '#FFFFFF',
            border: '2px solid #111616',
            boxShadow: '4px 4px 0 #111616',
            borderRadius: '14px',
            padding: '28px',
            textAlign: 'center',
            color: '#334155',
          }}>
            <MessageSquare size={28} color="#05AD98" style={{ marginBottom: '10px' }} />
            <div style={{ fontWeight: 800, fontSize: '1.05rem', color: '#111616' }}>No saved conversations yet</div>
            <p style={{ margin: '6px 0 0', fontSize: '0.88rem' }}>
              Start a Voice or Text chat in the Cognitrag Chrome Extension and it will appear here grouped by date.
            </p>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            {sessions.map((sess) => (
              <section
                key={sess.date}
                style={{
                  background: '#FFFFFF',
                  border: '2px solid #111616',
                  boxShadow: '4px 4px 0 #111616',
                  borderRadius: '14px',
                  padding: '18px',
                }}
              >
                <div style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginBottom: '12px',
                  paddingBottom: '8px',
                  borderBottom: '1px solid #cbd5e1',
                }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontWeight: 800, color: '#048F7D', fontSize: '0.92rem' }}>
                    <Calendar size={15} /> {sess.date}
                  </span>
                  <span style={{ fontSize: '0.78rem', fontWeight: 700, color: '#475569' }}>
                    {sess.count} {sess.count === 1 ? 'conversation' : 'conversations'}
                  </span>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  {(sess.turns || []).map((t) => (
                    <div
                      key={t.id}
                      style={{
                        background: '#F0FDF9',
                        border: '1.5px solid #111616',
                        borderRadius: '10px',
                        padding: '12px',
                      }}
                    >
                      <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#048F7D', textTransform: 'uppercase', marginBottom: '4px' }}>
                        {t.mode || 'voice'} • {t.created_at ? t.created_at.slice(11, 16) : ''}
                      </div>
                      <div style={{ fontWeight: 800, fontSize: '0.94rem', marginBottom: '4px' }}>
                        Q: {t.query}
                      </div>
                      <div style={{ color: '#0A0A0A', fontSize: '0.9rem', lineHeight: 1.5 }}>
                        A: {t.answer}
                      </div>
                      {(t.citations || []).length > 0 && (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '8px' }}>
                          {t.citations.map((c, idx) => (
                            c.raw_ref_url ? (
                              <a
                                key={idx}
                                href={c.raw_ref_url}
                                target="_blank"
                                rel="noopener noreferrer"
                                style={{
                                  fontSize: '0.72rem',
                                  fontWeight: 700,
                                  padding: '2px 8px',
                                  borderRadius: '999px',
                                  background: '#A7F3D0',
                                  border: '1px solid #111616',
                                  color: '#111616',
                                  textDecoration: 'none',
                                }}
                              >
                                {(c.source_type || 'source').toUpperCase()}
                              </a>
                            ) : (
                              <span
                                key={idx}
                                style={{
                                  fontSize: '0.72rem',
                                  fontWeight: 700,
                                  padding: '2px 8px',
                                  borderRadius: '999px',
                                  background: '#E2E8F0',
                                  color: '#111616',
                                }}
                              >
                                {(c.source_type || 'source').toUpperCase()}
                              </span>
                            )
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            ))}
          </div>
        )
      ) : (
        teamSessions.length === 0 ? (
          <section style={{
            background: '#FFFFFF',
            border: '2px solid #111616',
            boxShadow: '4px 4px 0 #111616',
            borderRadius: '14px',
            padding: '28px',
            textAlign: 'center',
            color: '#334155',
          }}>
            <Users size={28} color="#05AD98" style={{ marginBottom: '10px' }} />
            <div style={{ fontWeight: 800, fontSize: '1.05rem', color: '#111616' }}>No shared team conversations yet</div>
            <p style={{ margin: '6px 0 0', fontSize: '0.88rem' }}>
              Once you and your team members ask questions in the Chrome Extension, shared Q&amp;As appear here.
            </p>
          </section>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div style={{
              width: 'fit-content',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '4px 10px',
              borderRadius: '999px',
              background: '#A7F3D0',
              border: '1.5px solid #111616',
              fontSize: '0.72rem',
              fontWeight: 800,
            }}>
              <ShieldCheck size={13} /> SHARED TEAM HISTORY &bull; PRIVATE CHANNEL ANSWERS REMAIN ACL-PROTECTED
            </div>
            {teamSessions.map((sess) => (
              <section
                key={sess.date}
                style={{
                  background: '#FFFFFF',
                  border: '2px solid #111616',
                  boxShadow: '4px 4px 0 #111616',
                  borderRadius: '14px',
                  padding: '18px',
                }}
              >
                <div style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginBottom: '12px',
                  paddingBottom: '8px',
                  borderBottom: '1px solid #cbd5e1',
                }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontWeight: 800, color: '#048F7D', fontSize: '0.92rem' }}>
                    <Calendar size={15} /> {sess.date}
                  </span>
                  <span style={{ fontSize: '0.78rem', fontWeight: 700, color: '#475569' }}>
                    {sess.count} {sess.count === 1 ? 'conversation' : 'conversations'}
                  </span>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  {(sess.turns || []).map((t) => (
                    <div
                      key={t.id}
                      style={{
                        background: '#F0FDF9',
                        border: '1.5px solid #111616',
                        borderRadius: '10px',
                        padding: '12px',
                      }}
                    >
                      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: '6px', fontSize: '0.72rem', fontWeight: 700, color: '#048F7D', marginBottom: '4px' }}>
                        <span>{(t.user_id || 'member')}</span>
                        <span style={{ textTransform: 'uppercase' }}>{t.mode || 'voice'} &bull; {t.created_at ? t.created_at.slice(11, 16) : ''}</span>
                      </div>
                      <div style={{ fontWeight: 800, fontSize: '0.94rem', marginBottom: '4px' }}>
                        Q: {t.query}
                      </div>
                      <div style={{ color: '#0A0A0A', fontSize: '0.9rem', lineHeight: 1.5 }}>
                        A: {t.answer}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            ))}
          </div>
        )
      )}
    </div>
  );
}
