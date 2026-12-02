'use client';

import React, { useEffect, useState } from 'react';
import { Check, KeyRound, Moon, Scissors, Sun, Trash2 } from 'lucide-react';
import {
  Segmented,
  WorkbenchFrame,
  WorkbenchHeader,
  WorkbenchSection,
} from '@/components/workbench/Workbench';

export default function SettingsPage() {
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [apiKey, setApiKey] = useState('');
  const [withoutBgKey, setWithoutBgKey] = useState('');
  const [withoutBgEndpoint, setWithoutBgEndpoint] = useState('');
  const [savedFlag, setSavedFlag] = useState('');

  useEffect(() => {
    setTheme(document.documentElement.classList.contains('light') ? 'light' : 'dark');
    try {
      setApiKey(localStorage.getItem('jsonbin_api_key') || '');
      setWithoutBgKey(localStorage.getItem('withoutbg_api_key') || '');
      setWithoutBgEndpoint(localStorage.getItem('withoutbg_endpoint') || '');
    } catch {}
  }, []);

  const flash = (msg: string) => {
    setSavedFlag(msg);
    setTimeout(() => setSavedFlag(''), 2000);
  };

  const applyTheme = (next: 'dark' | 'light') => {
    setTheme(next);
    document.documentElement.classList.toggle('light', next === 'light');
    try {
      localStorage.setItem('uh-theme', next);
    } catch {}
    flash('theme');
  };

  const saveJsonBin = () => {
    try {
      localStorage.setItem('jsonbin_api_key', apiKey.trim());
      flash('jsonbin');
    } catch {}
  };

  const clearJsonBin = () => {
    try {
      localStorage.removeItem('jsonbin_api_key');
    } catch {}
    setApiKey('');
  };

  const saveWithoutBg = () => {
    try {
      localStorage.setItem('withoutbg_api_key', withoutBgKey.trim());
      localStorage.setItem('withoutbg_endpoint', withoutBgEndpoint.trim());
      flash('withoutbg');
    } catch {}
  };

  const clearWithoutBg = () => {
    try {
      localStorage.removeItem('withoutbg_api_key');
      localStorage.removeItem('withoutbg_endpoint');
    } catch {}
    setWithoutBgKey('');
    setWithoutBgEndpoint('');
  };

  const clearLocalDrafts = () => {
    try {
      const keys = Object.keys(localStorage).filter(
        (k) =>
          k.startsWith('uh-') ||
          k.includes('scratchpad') ||
          k.includes('shortener') ||
          k.includes('history')
      );
      for (const k of keys) {
        if (k !== 'uh-theme') localStorage.removeItem(k);
      }
      flash('drafts');
    } catch {}
  };

  return (
    <WorkbenchFrame>
      <WorkbenchHeader
        title="Settings"
        subtitle="Theme preferences, optional cloud API keys & local browser storage"
        icon="SlidersHorizontal"
      />

      <div className="divide-y divide-[var(--border)]">
        {/* Theme */}
        <WorkbenchSection
          title="Appearance"
          right={
            savedFlag === 'theme' ? (
              <span className="font-mono text-xs text-[var(--success)] flex items-center gap-1">
                <Check className="w-3.5 h-3.5" /> Applied
              </span>
            ) : null
          }
        >
          <div className="max-w-sm space-y-2">
            <Segmented
              value={theme}
              onChange={applyTheme}
              options={[
                { value: 'dark', label: 'Dark (Obsidian)' },
                { value: 'light', label: 'Light (Paper)' },
              ]}
            />
            <p className="font-mono text-[11px] text-[var(--muted-fg)] flex items-center gap-1.5">
              {theme === 'dark' ? <Moon className="w-3 h-3" /> : <Sun className="w-3 h-3" />}
              Saved locally in browser storage (`uh-theme`).
            </p>
          </div>
        </WorkbenchSection>

        {/* JSONBin Cloud */}
        <WorkbenchSection
          title="JSONBin.io Cloud Key (Optional for Large Text / Log Share)"
          right={
            savedFlag === 'jsonbin' ? (
              <span className="font-mono text-xs text-[var(--success)] flex items-center gap-1">
                <Check className="w-3.5 h-3.5" /> Saved
              </span>
            ) : null
          }
        >
          <div className="max-w-xl space-y-3">
            <p className="text-xs text-[var(--muted-fg)]">
              Text Share and Log Share work immediately without any API key using compressed `#hash` links. Add a free JSONBin Master Key only if you want cloud-hosted bins for very large payloads.
            </p>
            <div className="flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-[var(--primary)] shrink-0" />
              <input
                type="password"
                className="wb-input font-mono text-xs"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder="$2a$10$..."
              />
            </div>
            <div className="flex gap-2">
              <button type="button" className="wb-btn-primary" onClick={saveJsonBin}>
                Save JSONBin Key
              </button>
              {apiKey && (
                <button type="button" className="wb-btn" onClick={clearJsonBin}>
                  Clear
                </button>
              )}
            </div>
          </div>
        </WorkbenchSection>

        {/* withoutBG */}
        <WorkbenchSection
          title="withoutBG Cloud / Custom Inference (Optional)"
          right={
            savedFlag === 'withoutbg' ? (
              <span className="font-mono text-xs text-[var(--success)] flex items-center gap-1">
                <Check className="w-3.5 h-3.5" /> Saved
              </span>
            ) : null
          }
        >
          <div className="max-w-xl space-y-3">
            <p className="text-xs text-[var(--muted-fg)] flex items-center gap-1.5">
              <Scissors className="w-3.5 h-3.5 text-[var(--primary)] shrink-0" />
              Background Remover runs in-browser via ONNX WASM by default. Configure an API key or custom server endpoint below to override it.
            </p>
            <div className="space-y-2">
              <label className="font-mono text-[11px] text-[var(--muted-fg)] block">
                withoutBG API Key
              </label>
              <input
                type="password"
                className="wb-input font-mono text-xs"
                value={withoutBgKey}
                onChange={(e) => setWithoutBgKey(e.target.value)}
                placeholder="sk_withoutbg_..."
              />
            </div>
            <div className="space-y-2">
              <label className="font-mono text-[11px] text-[var(--muted-fg)] block">
                Custom Inference Endpoint
              </label>
              <input
                type="text"
                className="wb-input font-mono text-xs"
                value={withoutBgEndpoint}
                onChange={(e) => setWithoutBgEndpoint(e.target.value)}
                placeholder="http://localhost:8000/v1/removebg"
              />
            </div>
            <div className="flex gap-2">
              <button type="button" className="wb-btn-primary" onClick={saveWithoutBg}>
                Save withoutBG Config
              </button>
              {(withoutBgKey || withoutBgEndpoint) && (
                <button type="button" className="wb-btn" onClick={clearWithoutBg}>
                  Clear
                </button>
              )}
            </div>
          </div>
        </WorkbenchSection>

        {/* Local Storage */}
        <WorkbenchSection
          title="Local Data & Drafts"
          right={
            savedFlag === 'drafts' ? (
              <span className="font-mono text-xs text-[var(--success)] flex items-center gap-1">
                <Check className="w-3.5 h-3.5" /> Cleared
              </span>
            ) : null
          }
        >
          <div className="max-w-xl space-y-3">
            <p className="text-xs text-[var(--muted-fg)]">
              Remove locally saved scratchpad notes, editor drafts, and short-link history from this browser.
            </p>
            <button type="button" className="wb-btn" onClick={clearLocalDrafts}>
              <Trash2 className="w-3.5 h-3.5 text-[var(--primary)]" />
              Clear Local Drafts &amp; History
            </button>
          </div>
        </WorkbenchSection>
      </div>
    </WorkbenchFrame>
  );
}
