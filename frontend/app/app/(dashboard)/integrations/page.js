'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useUser } from '@clerk/nextjs';
import {
  MessageSquare,
  GitPullRequest,
  CheckSquare,
  BookOpen,
  FileText,
  Shield,
  Lock,
  Globe,
  RefreshCw,
  Trash2,
  CheckCircle2,
  Settings2,
} from 'lucide-react';
import ResourcePickerModal from '@/components/ResourcePickerModal';
import { getApiUrl } from '@/lib/api';

const CONNECTORS = [
  {
    id: 'msteams',
    title: 'Microsoft Teams',
    description: 'Sync Teams channels & threads via Graph API.',
    icon: MessageSquare,
    accent: '#E0E7FF',
    iconColor: '#4338CA',
    authPath: '/api/v1/integrations/msteams/auth',
  },
  {
    id: 'slack',
    title: 'Slack',
    description: 'Index public & private channels.',
    icon: MessageSquare,
    accent: '#FCE7F3',
    iconColor: '#BE185D',
    authPath: '/api/v1/slack/install',
  },
  {
    id: 'github',
    title: 'GitHub',
    description: 'Sync pull requests, issues & diffs.',
    icon: GitPullRequest,
    accent: '#F1F5F9',
    iconColor: '#0F172A',
    authPath: '/api/v1/integrations/github/auth',
  },
  {
    id: 'jira',
    title: 'Jira',
    description: 'Ingest sprint boards & tickets.',
    icon: CheckSquare,
    accent: '#DBEAFE',
    iconColor: '#1D4ED8',
    authPath: '/api/v1/integrations/jira/auth',
  },
  {
    id: 'notion',
    title: 'Notion',
    description: 'Sync RFCs, PRDs & team wikis.',
    icon: BookOpen,
    accent: '#A7F3D0',
    iconColor: '#065F46',
    authPath: '/api/v1/integrations/notion/auth',
  },
];

const SOURCE_BADGE = {
  slack: { bg: '#FCE7F3', color: '#9D174D' },
  msteams: { bg: '#E0E7FF', color: '#3730A3' },
  github: { bg: '#E2E8F0', color: '#0F172A' },
  jira: { bg: '#DBEAFE', color: '#1E40AF' },
  notion: { bg: '#A7F3D0', color: '#065F46' },
  general: { bg: '#F1F5F9', color: '#334155' },
};

export default function IntegrationsPage() {
  const { user } = useUser();
  const [tenantIntegrations, setTenantIntegrations] = useState({});
  const [documents, setDocuments] = useState([]);
  const [memberCount, setMemberCount] = useState(0);
  const [planMode, setPlanMode] = useState('solo');
  const [loading, setLoading] = useState(true);
  const [manageModal, setManageModal] = useState(null);
  const [deletingId, setDeletingId] = useState(null);

  const getEffectiveTenantId = useCallback(() => {
    return (
      user?.id ||
      (typeof window !== 'undefined' ? localStorage.getItem('cognitrag_tenant_id') : '') ||
      ''
    );
  }, [user]);

  const loadAll = useCallback(async () => {
    const tid = getEffectiveTenantId();
    if (!tid) {
      setLoading(false);
      return;
    }
    const apiBase = getApiUrl();
    try {
      const [intRes, docRes, memRes] = await Promise.all([
        fetch(`${apiBase}/api/v1/integrations?tenant_id=${encodeURIComponent(tid)}`),
        fetch(`${apiBase}/api/v1/workspace/documents?tenant_id=${encodeURIComponent(tid)}`),
        fetch(`${apiBase}/api/v1/workspace/members?tenant_id=${encodeURIComponent(tid)}`),
      ]);
      if (intRes.ok) {
        const data = await intRes.json();
        const mapped = {};
        (data.integrations || []).forEach((item) => {
          mapped[item.integration_type] = item;
        });
        setTenantIntegrations(mapped);
      }
      if (docRes.ok) {
        const docData = await docRes.json();
        setDocuments(docData.documents || []);
      }
      if (memRes.ok) {
        const memData = await memRes.json();
        setMemberCount((memData.members || []).length);
      }
    } catch (e) {
      console.warn('Failed to fetch workspace integrations status', e);
    } finally {
      setLoading(false);
    }
  }, [getEffectiveTenantId]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const urlPlan = params.get('plan');
      if (urlPlan === 'solo' || urlPlan === 'teams') {
        localStorage.setItem('cognitrag_plan', urlPlan);
        setPlanMode(urlPlan);
      } else {
        const savedPlan = localStorage.getItem('cognitrag_plan');
        setPlanMode(savedPlan === 'teams' ? 'teams' : 'solo');
      }
      if (params.get('slack') === 'connected') localStorage.setItem('cognitrag_integration_slack', 'connected');
      if (params.get('msteams') === 'connected') localStorage.setItem('cognitrag_integration_msteams', 'connected');
      if (params.get('github') === 'connected' || params.get('status') === 'success') {
        localStorage.setItem('cognitrag_integration_github', 'connected');
      }
    }
    loadAll();
  }, [user, loadAll]);

  const handleConnect = (providerId) => {
    const conn = CONNECTORS.find((c) => c.id === providerId);
    if (!conn) return;
    const tid = getEffectiveTenantId();
    window.location.href = `${getApiUrl()}${conn.authPath}?tenant_id=${tid}`;
  };

  const handleSync = async (providerId) => {
    const tid = getEffectiveTenantId();
    await fetch(`${getApiUrl()}/api/v1/integrations/${providerId}/sync`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tenant_id: tid }),
    });
    await loadAll();
  };

  const handleManage = (providerId) => {
    const conn = CONNECTORS.find((c) => c.id === providerId);
    const status = tenantIntegrations[providerId];
    setManageModal({
      provider: providerId,
      title: conn ? conn.title : providerId,
      workspaceName: status?.workspace_name || null,
    });
  };

  const handleDeleteDocument = async (doc) => {
    if (!doc?.id) return;
    const confirmed = window.confirm(
      `Permanently delete "${doc.filename}"?\n\nThis removes the document, its Supabase chunks, and linked Knowledge Graph nodes.`
    );
    if (!confirmed) return;
    setDeletingId(doc.id);
    try {
      const tid = getEffectiveTenantId();
      const res = await fetch(`${getApiUrl()}/api/v1/documents/${encodeURIComponent(tid)}/${doc.id}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        setDocuments((prev) => prev.filter((d) => d.id !== doc.id));
      } else {
        const err = await res.json().catch(() => ({}));
        alert(`Delete failed: ${err.detail || 'Server error'}`);
      }
    } catch (e) {
      alert(`Network error: ${e.message}`);
    } finally {
      setDeletingId(null);
    }
  };

  const docCountByProvider = documents.reduce((acc, d) => {
    const key = d.source_type || 'general';
    acc[key] = (acc[key] || 0) + 1;
    return acc;
  }, {});

  const connectedCount = CONNECTORS.filter((c) => {
    const st = tenantIntegrations[c.id];
    return !!st && (st.status === 'connected' || st.is_active);
  }).length;

  return (
    <div style={{
      minHeight: '100%',
      padding: '1.5rem 2rem',
      background: 'linear-gradient(180deg, #F0FDF9 0%, #F7FEFB 55%, #ECFDF5 100%)',
      color: '#111616',
    }}>
      <div style={{ maxWidth: '1220px', margin: '0 auto' }}>
        {/* Header */}
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '12px', marginBottom: '1.25rem' }}>
          <div>
            <span style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '3px 10px',
              borderRadius: '999px',
              fontSize: '0.7rem',
              fontWeight: 800,
              letterSpacing: '0.03em',
              background: '#A7F3D0',
              border: '1.5px solid #111616',
              color: '#111616',
              marginBottom: '6px',
            }}>
              {planMode === 'teams' ? <Shield size={12} /> : <BookOpen size={12} />}
              {planMode === 'teams' ? 'TEAM WORKSPACE' : 'LEAD ONLY WORKSPACE'}
            </span>
            <h1 style={{ fontSize: '1.75rem', fontWeight: 800, letterSpacing: '-0.03em', color: '#111616', margin: 0 }}>
              {planMode === 'teams' ? 'Workspace Integrations & Documents' : 'My Connected Apps & Documents'}
            </h1>
            <p style={{ fontSize: '0.9rem', color: '#0A0A0A', margin: '4px 0 0' }}>
              Connect Microsoft Teams, Slack, GitHub, Jira &amp; Notion once and manage every indexed source from one place.
            </p>
          </div>

          <button
            type="button"
            onClick={loadAll}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              background: '#FFFFFF',
              border: '2px solid #111616',
              boxShadow: '3px 3px 0 #111616',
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

        {/* KPI Strip */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: planMode === 'teams' ? 'repeat(3, minmax(160px, 1fr))' : 'repeat(2, minmax(180px, 1fr))',
          gap: '14px',
          marginBottom: '1.5rem',
        }}>
          <div style={{ background: '#FFFFFF', border: '2px solid #111616', boxShadow: '4px 4px 0 #111616', borderRadius: '12px', padding: '14px 18px' }}>
            <div style={{ fontSize: '0.72rem', color: '#0A0A0A', fontWeight: 800 }}>CONNECTED APPS</div>
            <div style={{ fontSize: '1.6rem', fontWeight: 800, color: '#05AD98', marginTop: '2px' }}>{connectedCount} / 5</div>
          </div>
          <div style={{ background: '#FFFFFF', border: '2px solid #111616', boxShadow: '4px 4px 0 #111616', borderRadius: '12px', padding: '14px 18px' }}>
            <div style={{ fontSize: '0.72rem', color: '#0A0A0A', fontWeight: 800 }}>INDEXED DOCUMENTS</div>
            <div style={{ fontSize: '1.6rem', fontWeight: 800, color: '#111616', marginTop: '2px' }}>{documents.length}</div>
          </div>
          {planMode === 'teams' && (
            <div style={{ background: '#A7F3D0', border: '2px solid #111616', boxShadow: '4px 4px 0 #111616', borderRadius: '12px', padding: '14px 18px' }}>
              <div style={{ fontSize: '0.72rem', color: '#111616', fontWeight: 800 }}>TEAM SEATS</div>
              <div style={{ fontSize: '1.6rem', fontWeight: 800, color: '#111616', marginTop: '2px' }}>{memberCount} / 10</div>
            </div>
          )}
        </div>

        {/* 5-App Grid (Microsoft Teams, Slack, GitHub, Jira, Notion) */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(205px, 1fr))',
          gap: '16px',
          marginBottom: '1.75rem',
        }}>
          {CONNECTORS.map((c) => {
            const Icon = c.icon;
            const status = tenantIntegrations[c.id];
            const isConnected = !!status && (status.status === 'connected' || status.is_active);
            const count = Math.max(status?.items_indexed || 0, docCountByProvider[c.id] || 0);

            return (
              <div
                key={c.id}
                style={{
                  background: '#FFFFFF',
                  border: '2px solid #111616',
                  boxShadow: '4px 4px 0 #111616',
                  borderRadius: '14px',
                  padding: '16px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '10px',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div style={{
                    width: 36,
                    height: 36,
                    borderRadius: '9px',
                    background: c.accent,
                    border: '1.5px solid #111616',
                    color: c.iconColor,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}>
                    <Icon size={18} />
                  </div>
                  <span style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                    fontSize: '0.68rem',
                    fontWeight: 700,
                    padding: '2px 8px',
                    borderRadius: '999px',
                    border: '1.5px solid #111616',
                    background: isConnected ? '#A7F3D0' : '#F1F5F9',
                    color: '#111616',
                  }}>
                    {isConnected && <CheckCircle2 size={11} />}
                    {isConnected ? 'Connected' : 'Not Connected'}
                  </span>
                </div>

                <div>
                  <div style={{ fontSize: '1.05rem', fontWeight: 800, color: '#111616' }}>{c.title}</div>
                  <div style={{ fontSize: '0.78rem', color: '#0A0A0A', marginTop: '2px' }}>{c.description}</div>
                </div>

                {isConnected && (
                  <div style={{
                    background: '#F4F6F6',
                    border: '1px solid #BBBFBF',
                    borderRadius: '8px',
                    padding: '7px 10px',
                    fontSize: '0.74rem',
                    display: 'flex',
                    justifyContent: 'space-between',
                    color: '#0A0A0A',
                  }}>
                    <span style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '130px' }}>
                      {status?.workspace_name || 'Connected'}
                    </span>
                    <strong style={{ color: '#048F7D' }}>{count} docs</strong>
                  </div>
                )}

                <div style={{ display: 'flex', gap: '6px', marginTop: 'auto' }}>
                  {isConnected ? (
                    <>
                      <button
                        type="button"
                        onClick={() => handleSync(c.id)}
                        style={{
                          flex: 1,
                          background: '#05AD98',
                          color: '#FFFFFF',
                          border: '1.5px solid #111616',
                          borderRadius: '8px',
                          padding: '6px 8px',
                          fontSize: '0.74rem',
                          fontWeight: 700,
                          cursor: 'pointer',
                        }}
                      >
                        Sync
                      </button>
                      <button
                        type="button"
                        onClick={() => handleManage(c.id)}
                        style={{
                          flex: 1,
                          background: '#FFFFFF',
                          color: '#111616',
                          border: '1.5px solid #111616',
                          borderRadius: '8px',
                          padding: '6px 8px',
                          fontSize: '0.74rem',
                          fontWeight: 700,
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '4px',
                        }}
                      >
                        <Settings2 size={12} /> Manage
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleConnect(c.id)}
                      style={{
                        width: '100%',
                        background: '#0d1b22',
                        color: '#FFFFFF',
                        border: '1.5px solid #111616',
                        borderRadius: '8px',
                        padding: '7px 10px',
                        fontSize: '0.78rem',
                        fontWeight: 700,
                        cursor: 'pointer',
                      }}
                    >
                      Connect {c.title} →
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Indexed Documents Tracker WITH DELETE ACTION */}
        <section style={{
          background: '#FFFFFF',
          border: '2px solid #111616',
          boxShadow: '5px 5px 0 #111616',
          borderRadius: '14px',
          padding: '18px 20px',
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
            <h2 style={{ fontSize: '1.08rem', fontWeight: 800, margin: 0, display: 'flex', alignItems: 'center', gap: '8px', color: '#111616' }}>
              <FileText size={18} color="#05AD98" /> Indexed Documents ({documents.length})
            </h2>
            <span style={{ fontSize: '0.76rem', color: '#0A0A0A', fontWeight: 600 }}>Manage or delete synced files</span>
          </div>

          {loading ? (
            <p style={{ color: '#0A0A0A', fontSize: '0.86rem' }}>Loading documents...</p>
          ) : documents.length === 0 ? (
            <p style={{ color: '#0A0A0A', fontSize: '0.86rem', margin: 0 }}>
              No documents indexed yet. Connect an app above and click <strong>Manage</strong> to sync channels, repos, projects, or pages.
            </p>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.84rem' }}>
                <thead>
                  <tr style={{ borderBottom: '2px solid #111616', color: '#111616', textAlign: 'left' }}>
                    <th style={{ padding: '8px 10px' }}>App</th>
                    <th style={{ padding: '8px 10px' }}>Document</th>
                    <th style={{ padding: '8px 10px' }}>Chunks</th>
                    <th style={{ padding: '8px 10px' }}>Visibility</th>
                    <th style={{ padding: '8px 10px', textAlign: 'right' }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {documents.map((doc) => {
                    const st = SOURCE_BADGE[doc.source_type] || SOURCE_BADGE.general;
                    return (
                      <tr key={doc.id} style={{ borderBottom: '1px solid #DCE0E0' }}>
                        <td style={{ padding: '10px' }}>
                          <span style={{
                            padding: '2px 8px',
                            borderRadius: '999px',
                            fontSize: '0.7rem',
                            fontWeight: 800,
                            textTransform: 'uppercase',
                            background: st.bg,
                            color: st.color,
                            border: '1px solid #111616',
                          }}>
                            {doc.source_type}
                          </span>
                        </td>
                        <td style={{ padding: '10px', color: '#111616', fontWeight: 600, wordBreak: 'break-word' }}>
                          {doc.filename}
                        </td>
                        <td style={{ padding: '10px', color: '#0A0A0A', fontWeight: 600 }}>{doc.chunk_count}</td>
                        <td style={{ padding: '10px' }}>
                          <span style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                            padding: '2px 8px',
                            borderRadius: '999px',
                            fontSize: '0.7rem',
                            fontWeight: 700,
                            border: '1px solid #111616',
                            background: doc.visibility === 'private' ? '#FEF08A' : '#A7F3D0',
                            color: '#111616',
                          }}>
                            {doc.visibility === 'private' ? <Lock size={11} /> : <Globe size={11} />}
                            {doc.visibility === 'private' ? 'Private (Admin)' : 'Shared (Team)'}
                          </span>
                        </td>
                        <td style={{ padding: '10px', textAlign: 'right' }}>
                          <button
                            type="button"
                            disabled={deletingId === doc.id}
                            onClick={() => handleDeleteDocument(doc)}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                              padding: '4px 10px',
                              borderRadius: '7px',
                              border: '1.5px solid #dc2626',
                              background: '#FEF2F2',
                              color: '#dc2626',
                              fontSize: '0.74rem',
                              fontWeight: 700,
                              cursor: deletingId === doc.id ? 'not-allowed' : 'pointer',
                              opacity: deletingId === doc.id ? 0.6 : 1,
                            }}
                          >
                            <Trash2 size={12} /> {deletingId === doc.id ? 'Deleting...' : 'Delete'}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {manageModal && (
          <ResourcePickerModal
            isOpen={!!manageModal}
            onClose={() => setManageModal(null)}
            provider={manageModal.provider}
            title={manageModal.title}
            tenantId={getEffectiveTenantId()}
            workspaceName={manageModal.workspaceName}
            onSyncSuccess={loadAll}
          />
        )}
      </div>
    </div>
  );
}
