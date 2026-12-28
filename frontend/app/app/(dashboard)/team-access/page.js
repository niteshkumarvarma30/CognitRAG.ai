'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useUser } from '@clerk/nextjs';
import { Users, UserPlus, Shield, Mail, RefreshCw, Lock } from 'lucide-react';
import { getApiUrl } from '@/lib/api';

export default function TeamAccessPage() {
  const { user } = useUser();
  const [planMode, setPlanMode] = useState('solo');
  const [members, setMembers] = useState([]);
  const [requests, setRequests] = useState([]);
  const [workspaceName, setWorkspaceName] = useState('');
  const [emailInput, setEmailInput] = useState('');
  const [roleInput, setRoleInput] = useState('member');
  const [statusMsg, setStatusMsg] = useState('');
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);

  const getEffectiveTenantId = useCallback(() => {
    return (
      user?.id ||
      (typeof window !== 'undefined' ? localStorage.getItem('cognitrag_tenant_id') : '') ||
      ''
    );
  }, [user]);

  const loadMembers = useCallback(async () => {
    const tid = getEffectiveTenantId();
    if (!tid) {
      setLoading(false);
      return;
    }
    try {
      const apiBase = getApiUrl();
      const [mRes, rRes] = await Promise.all([
        fetch(`${apiBase}/api/v1/workspace/members?tenant_id=${encodeURIComponent(tid)}`),
        fetch(`${apiBase}/api/v1/workspace/access-requests?tenant_id=${encodeURIComponent(tid)}`),
      ]);
      if (mRes.ok) {
        const data = await mRes.json();
        setMembers(data.members || []);
        if (data.workspace_name) setWorkspaceName(data.workspace_name);
      }
      if (rRes.ok) {
        const rData = await rRes.json();
        setRequests(rData.requests || []);
      }
    } catch (err) {
      console.warn('Failed to fetch team members', err);
    } finally {
      setLoading(false);
    }
  }, [getEffectiveTenantId]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const p = localStorage.getItem('cognitrag_plan');
      setPlanMode(p === 'teams' ? 'teams' : 'solo');
    }
    loadMembers();
  }, [loadMembers]);

  const handleGrantAccess = async (targetEmailOrId, role) => {
    const tid = getEffectiveTenantId();
    const cleaned = (targetEmailOrId || '').trim().toLowerCase();
    if (!tid || !cleaned) return;
    setSaving(true);
    setStatusMsg('');
    try {
      const apiBase = getApiUrl();
      const res = await fetch(`${apiBase}/api/v1/workspace/members/access`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tenant_id: tid,
          user_id: cleaned,
          role,
          added_by: user?.primaryEmailAddress?.emailAddress || user?.id || 'team_admin',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setStatusMsg(`Error: ${data.detail || res.status}`);
        return;
      }
      setStatusMsg(
        data.status === 'updated'
          ? `Updated ${cleaned} to ${role}.`
          : `Access granted to ${cleaned} (${role}). They can now sign up / log in to the Extension with this email.`
      );
      setEmailInput('');
      await loadMembers();
    } catch (err) {
      setStatusMsg(`Request failed: ${err.message}`);
    } finally {
      setSaving(false);
    }
  };

  // Strict guard: Solo users never see Team Access settings
  if (planMode !== 'teams') {
    return (
      <div style={{ maxWidth: '640px', margin: '3rem auto', padding: '2rem', textAlign: 'center', color: '#F8FAFC', background: '#111827', border: '1px solid #334155', borderRadius: '14px' }}>
        <Lock size={30} color="#05AD98" style={{ marginBottom: '12px' }} />
        <h1 style={{ fontSize: '1.35rem', fontWeight: 700, margin: '0 0 8px' }}>Teams Plan Feature</h1>
        <p style={{ color: '#94A3B8', fontSize: '0.92rem', margin: 0, lineHeight: 1.55 }}>
          Team member access &amp; email invites are only available for <strong>Teams Admin</strong> workspaces. On Solo, only your account accesses your connected apps.
        </p>
      </div>
    );
  }

  return (
    <div style={{ maxWidth: '980px', margin: '0 auto', padding: '1.5rem', color: '#F8FAFC' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '12px', marginBottom: '1.5rem' }}>
        <div>
          <div style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            padding: '3px 10px',
            borderRadius: '999px',
            fontSize: '0.7rem',
            fontWeight: 700,
            background: 'rgba(5, 173, 152, 0.2)',
            border: '1px solid rgba(5, 173, 152, 0.45)',
            color: '#5eead4',
            marginBottom: '6px',
          }}>
            <Shield size={12} /> TEAMS ADMIN ONLY{workspaceName ? ` • ${workspaceName}` : ''}
          </div>
          <h1 style={{ fontSize: '1.65rem', fontWeight: 800, margin: 0, letterSpacing: '-0.02em' }}>
            Team Access Settings
          </h1>
          <p style={{ fontSize: '0.9rem', color: '#94A3B8', marginTop: '4px' }}>
            Add team member emails to grant Cognitrag Extension access and track who is actively using it.
          </p>
        </div>

        <button
          type="button"
          onClick={loadMembers}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            background: '#1e293b',
            border: '1px solid #334155',
            color: '#e2e8f0',
            borderRadius: '8px',
            padding: '7px 12px',
            fontSize: '0.8rem',
            cursor: 'pointer',
          }}
        >
          <RefreshCw size={13} /> Refresh
        </button>
      </div>

      {/* Add Member Email Form */}
      <section style={{
        background: 'linear-gradient(160deg, #0d1b22 0%, #102a2a 100%)',
        border: '1px solid #234b4a',
        borderRadius: '14px',
        padding: '20px',
        marginBottom: '1.5rem',
      }}>
        <h2 style={{ fontSize: '1rem', fontWeight: 700, margin: '0 0 12px', display: 'flex', alignItems: 'center', gap: '8px' }}>
          <Mail size={16} color="#2dd4bf" /> Grant Access by Email ID
        </h2>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
          <input
            type="email"
            value={emailInput}
            onChange={(e) => setEmailInput(e.target.value)}
            placeholder="teammate@company.com"
            style={{
              flex: '1 1 260px',
              padding: '9px 12px',
              borderRadius: '8px',
              border: '1px solid #285250',
              background: '#0f172a',
              color: '#f8fafc',
              fontSize: '0.88rem',
            }}
          />
          <select
            value={roleInput}
            onChange={(e) => setRoleInput(e.target.value)}
            style={{
              padding: '9px 12px',
              borderRadius: '8px',
              border: '1px solid #285250',
              background: '#0f172a',
              color: '#f8fafc',
              fontSize: '0.86rem',
            }}
          >
            <option value="member">Team Member (shared data only)</option>
            <option value="admin">Admin / Exec (shared + private channels)</option>
          </select>
          <button
            type="button"
            disabled={saving || !emailInput.trim()}
            onClick={() => handleGrantAccess(emailInput, roleInput)}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              background: '#05AD98',
              color: '#FFFFFF',
              border: 'none',
              borderRadius: '8px',
              padding: '9px 16px',
              fontSize: '0.86rem',
              fontWeight: 700,
              cursor: saving || !emailInput.trim() ? 'not-allowed' : 'pointer',
              opacity: saving || !emailInput.trim() ? 0.6 : 1,
            }}
          >
            <UserPlus size={15} /> {saving ? 'Saving...' : 'Grant Access'}
          </button>
        </div>
        {statusMsg && (
          <p style={{ margin: '10px 0 0', fontSize: '0.82rem', color: statusMsg.startsWith('Error') ? '#fda4af' : '#5eead4' }}>
            {statusMsg}
          </p>
        )}
      </section>

      {/* Pending Access Requests from Extension UI */}
      {requests.length > 0 && (
        <section style={{
          background: 'linear-gradient(160deg, #1b281e 0%, #102a2a 100%)',
          border: '1.5px solid #05AD98',
          borderRadius: '14px',
          padding: '20px',
          marginBottom: '1.5rem',
        }}>
          <h2 style={{ fontSize: '1rem', fontWeight: 700, margin: '0 0 12px', color: '#5eead4' }}>
            Pending Access Requests ({requests.length})
          </h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {requests.map((req) => (
              <div
                key={req.email}
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '10px',
                  padding: '11px 14px',
                  background: '#0f172a',
                  border: '1px solid #285250',
                  borderRadius: '10px',
                }}
              >
                <div>
                  <div style={{ fontWeight: 700, color: '#f8fafc', fontSize: '0.88rem' }}>{req.email}</div>
                  <div style={{ fontSize: '0.75rem', color: '#94a3b8' }}>
                    {req.target ? `Requested: ${req.target}` : 'Requested access via Chrome Extension'}
                    {req.note ? ` — "${req.note}"` : ''}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleGrantAccess(req.email, 'member')}
                    style={{
                      background: '#05AD98',
                      color: '#FFFFFF',
                      border: 'none',
                      borderRadius: '7px',
                      padding: '6px 12px',
                      fontSize: '0.76rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    Approve Member
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleGrantAccess(req.email, 'admin')}
                    style={{
                      background: 'rgba(255,255,255,0.08)',
                      color: '#e2e8f0',
                      border: '1px solid #2c5b58',
                      borderRadius: '7px',
                      padding: '6px 12px',
                      fontSize: '0.76rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    Approve Admin
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Active Members & Extension Usage */}
      <section style={{
        background: '#111827',
        border: '1px solid #334155',
        borderRadius: '14px',
        padding: '20px',
      }}>
        <h2 style={{ fontSize: '1.05rem', fontWeight: 700, margin: '0 0 14px', display: 'flex', alignItems: 'center', gap: '8px' }}>
          <Users size={17} color="#05AD98" /> Members Using Extension ({members.length})
        </h2>

        {loading ? (
          <p style={{ color: '#94A3B8', fontSize: '0.86rem' }}>Loading members...</p>
        ) : members.length === 0 ? (
          <p style={{ color: '#94A3B8', fontSize: '0.86rem', margin: 0 }}>
            No team members added yet. Add a teammate&apos;s email above to grant access to your Cognitrag workspace.
          </p>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid #334155', color: '#94A3B8', textAlign: 'left' }}>
                  <th style={{ padding: '8px 10px' }}>Email / User ID</th>
                  <th style={{ padding: '8px 10px' }}>Role</th>
                  <th style={{ padding: '8px 10px' }}>Queries</th>
                  <th style={{ padding: '8px 10px' }}>Status</th>
                  <th style={{ padding: '8px 10px' }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {members.map((m) => (
                  <tr key={m.user_id} style={{ borderBottom: '1px solid #1e293b' }}>
                    <td style={{ padding: '10px', color: '#f8fafc', fontWeight: 500 }}>{m.user_id}</td>
                    <td style={{ padding: '10px' }}>
                      <span style={{
                        padding: '2px 8px',
                        borderRadius: '999px',
                        fontSize: '0.7rem',
                        fontWeight: 700,
                        textTransform: 'uppercase',
                        background: m.role === 'admin' ? 'rgba(5, 173, 152, 0.22)' : 'rgba(148, 163, 184, 0.16)',
                        color: m.role === 'admin' ? '#5eead4' : '#cbd5e1',
                      }}>
                        {m.role}
                      </span>
                    </td>
                    <td style={{ padding: '10px', color: '#cbd5e1' }}>{m.query_count || 0}</td>
                    <td style={{ padding: '10px', color: '#94A3B8', fontSize: '0.78rem' }}>
                      {m.status === 'seen_in_extension' ? 'Using Extension' : 'Granted'}
                    </td>
                    <td style={{ padding: '10px' }}>
                      <button
                        type="button"
                        onClick={() => handleGrantAccess(m.user_id, m.role === 'admin' ? 'member' : 'admin')}
                        style={{
                          background: 'rgba(255,255,255,0.08)',
                          border: '1px solid #2c5b58',
                          color: '#e2e8f0',
                          borderRadius: '6px',
                          padding: '4px 10px',
                          fontSize: '0.74rem',
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        {m.role === 'admin' ? 'Set Member' : 'Make Admin'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
