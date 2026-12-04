'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  ChevronDown,
  ChevronRight,
  Command,
  GitBranch,
  Home,
  Menu,
  Moon,
  Search,
  Settings,
  Star,
  Sun,
  X,
} from 'lucide-react';
import { ALL_TOOLS, TOOL_CATEGORIES, getCategoryForTool, getToolById, type ToolItem } from '@/lib/tools-registry';
import { ToolIcon } from '@/components/workbench/ToolIcon';
import { matchToolsForQuery } from '@/lib/omni-reader';

export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [sidebarFilter, setSidebarFilter] = useState('');
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [paletteQuery, setPaletteQuery] = useState('');
  const [isLight, setIsLight] = useState(false);
  const [pinnedIds, setPinnedIds] = useState<string[]>([]);

  useEffect(() => {
    setIsLight(document.documentElement.classList.contains('light'));
    try {
      const raw = localStorage.getItem('uh-pinned-tools');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          setPinnedIds(parsed.filter((id): id is string => typeof id === 'string' && Boolean(getToolById(id))));
        }
      }
    } catch {}
  }, []);

  const togglePin = (toolId: string, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setPinnedIds((prev) => {
      const next = prev.includes(toolId)
        ? prev.filter((id) => id !== toolId)
        : [toolId, ...prev];
      try {
        localStorage.setItem('uh-pinned-tools', JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((v) => !v);
        setPaletteQuery('');
      } else if (e.key === 'Escape') {
        setPaletteOpen(false);
        setMobileOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const toggleTheme = () => {
    const nextLight = !isLight;
    document.documentElement.classList.toggle('light', nextLight);
    try {
      localStorage.setItem('uh-theme', nextLight ? 'light' : 'dark');
    } catch {}
    setIsLight(nextLight);
  };

  const currentTool = useMemo(() => {
    const clean = pathname.replace(/\/$/, '') || '/';
    if (clean.startsWith('/tools/')) {
      const id = clean.slice('/tools/'.length);
      return getToolById(id);
    }
    return ALL_TOOLS.find((t) => t.href === clean);
  }, [pathname]);

  const currentCat = currentTool ? getCategoryForTool(currentTool.id) : undefined;

  const paletteMatches = useMemo(() => {
    if (!paletteQuery.trim()) return ALL_TOOLS.slice(0, 14);
    return matchToolsForQuery(paletteQuery).slice(0, 18);
  }, [paletteQuery]);

  const pinnedSet = useMemo(() => new Set(pinnedIds), [pinnedIds]);

  const pinnedTools = useMemo(() => {
    const q = sidebarFilter.trim().toLowerCase();
    const list = pinnedIds
      .map((id) => getToolById(id))
      .filter((t): t is ToolItem => Boolean(t));
    if (!q) return list;
    return list.filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        t.id.toLowerCase().includes(q) ||
        (t.keywords || []).some((k) => k.toLowerCase().includes(q))
    );
  }, [pinnedIds, sidebarFilter]);

  const filteredCategories = useMemo(() => {
    const q = sidebarFilter.trim().toLowerCase();
    if (!q) return TOOL_CATEGORIES;
    return TOOL_CATEGORIES.map((c) => ({
      ...c,
      tools: c.tools.filter(
        (t) =>
          t.name.toLowerCase().includes(q) ||
          t.id.toLowerCase().includes(q) ||
          (t.keywords || []).some((k) => k.toLowerCase().includes(q))
      ),
    })).filter((c) => c.tools.length > 0);
  }, [sidebarFilter]);

  return (
    <div className="flex h-screen overflow-hidden bg-[var(--bg)] text-[var(--fg)]">
      {/* Sidebar */}
      <aside
        className={`fixed md:static inset-y-0 left-0 z-40 w-64 shrink-0 bg-[var(--card)] border-r-2 border-[var(--border-strong)] flex flex-col transition-transform duration-150 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'
        }`}
      >
        <div className="h-12 px-4 border-b-2 border-[var(--border-strong)] flex items-center justify-between shrink-0">
          <Link
            href="/"
            prefetch={false}
            onClick={() => setMobileOpen(false)}
            className="font-mono text-sm font-bold tracking-tight flex items-center gap-2"
          >
            <span className="inline-block w-2.5 h-2.5 bg-[var(--primary)]" />
            <span>UtilityHub</span>
          </Link>
          <span className="font-mono text-[10px] text-[var(--muted-fg)] border border-[var(--border)] px-1.5 py-0.5 tabular-nums">
            {ALL_TOOLS.length}
          </span>
        </div>

        <div className="p-2 border-b border-[var(--border)] shrink-0">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[var(--muted-fg)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={sidebarFilter}
              onChange={(e) => setSidebarFilter(e.target.value)}
              placeholder="Filter tools..."
              className="wb-input pl-8 py-1.5 text-xs font-mono"
            />
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto scrollbar-thin divide-y divide-[var(--border)]">
          <Link
            href="/"
            prefetch={false}
            onClick={() => setMobileOpen(false)}
            className={`flex items-center gap-2.5 px-3.5 py-2.5 font-mono text-xs font-semibold transition-colors ${
              pathname === '/'
                ? 'bg-[var(--primary)] text-[var(--primary-fg)]'
                : 'text-[var(--fg)] hover:bg-[var(--muted)]'
            }`}
          >
            <Home className="w-3.5 h-3.5" />
            <span>Omnibox &amp; Index</span>
          </Link>

          {/* Pinned Tools Section */}
          {pinnedTools.length > 0 && (
            <div>
              <button
                type="button"
                onClick={() => setCollapsed((prev) => ({ ...prev, __pinned: !prev.__pinned }))}
                className="w-full flex items-center justify-between px-3.5 py-2 text-left font-mono text-[11px] font-semibold uppercase tracking-wider text-amber-400 bg-[var(--bg)] hover:text-amber-300 cursor-pointer"
              >
                <span className="flex items-center gap-1.5">
                  <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                  Pinned ({pinnedTools.length})
                </span>
                {!sidebarFilter.trim() && collapsed.__pinned ? (
                  <ChevronRight className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>
              {(Boolean(sidebarFilter.trim()) || !collapsed.__pinned) && (
                <div className="divide-y divide-[var(--border)] border-t border-[var(--border)]">
                  {pinnedTools.map((tool) => {
                    const active = pathname.replace(/\/$/, '') === tool.href;
                    return (
                      <div
                        key={`pin-${tool.id}`}
                        className={`group flex items-center transition-colors ${
                          active
                            ? 'bg-[var(--primary)] text-[var(--primary-fg)] font-semibold'
                            : 'text-[var(--muted-fg)] hover:bg-[var(--muted)] hover:text-[var(--fg)]'
                        }`}
                      >
                        <Link
                          href={tool.href}
                          prefetch={false}
                          onClick={() => setMobileOpen(false)}
                          className="flex-1 min-w-0 flex items-center gap-2.5 pl-3.5 pr-1 py-2 text-xs"
                        >
                          <ToolIcon name={tool.icon} className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">{tool.name}</span>
                        </Link>
                        <button
                          type="button"
                          onClick={(e) => togglePin(tool.id, e)}
                          title="Unpin tool"
                          aria-label={`Unpin ${tool.name}`}
                          className={`px-2.5 py-2 shrink-0 cursor-pointer transition-colors ${
                            active
                              ? 'text-amber-300 hover:text-white'
                              : 'text-amber-400 hover:text-amber-300'
                          }`}
                        >
                          <Star className="w-3.5 h-3.5 fill-current" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {filteredCategories.map((cat) => {
            const isCollapsed = !sidebarFilter.trim() && Boolean(collapsed[cat.id]);
            return (
              <div key={cat.id}>
                <button
                  type="button"
                  onClick={() => setCollapsed((prev) => ({ ...prev, [cat.id]: !prev[cat.id] }))}
                  className="w-full flex items-center justify-between px-3.5 py-2 text-left font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-fg)] bg-[var(--bg)] hover:text-[var(--fg)] cursor-pointer"
                >
                  <span>
                    {cat.name} ({cat.tools.length})
                  </span>
                  {isCollapsed ? <ChevronRight className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                </button>
                {!isCollapsed && (
                  <div className="divide-y divide-[var(--border)] border-t border-[var(--border)]">
                    {cat.tools.map((tool) => {
                      const active = pathname.replace(/\/$/, '') === tool.href;
                      const isPinned = pinnedSet.has(tool.id);
                      return (
                        <div
                          key={tool.id}
                          className={`group flex items-center transition-colors ${
                            active
                              ? 'bg-[var(--primary)] text-[var(--primary-fg)] font-semibold'
                              : 'text-[var(--muted-fg)] hover:bg-[var(--muted)] hover:text-[var(--fg)]'
                          }`}
                        >
                          <Link
                            href={tool.href}
                            prefetch={false}
                            onClick={() => setMobileOpen(false)}
                            className="flex-1 min-w-0 flex items-center gap-2.5 pl-3.5 pr-1 py-2 text-xs"
                          >
                            <ToolIcon name={tool.icon} className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">{tool.name}</span>
                          </Link>
                          <button
                            type="button"
                            onClick={(e) => togglePin(tool.id, e)}
                            title={isPinned ? 'Unpin tool' : 'Pin tool to top'}
                            aria-label={isPinned ? `Unpin ${tool.name}` : `Pin ${tool.name}`}
                            className={`px-2.5 py-2 shrink-0 cursor-pointer transition-opacity ${
                              isPinned
                                ? active
                                  ? 'text-amber-300 opacity-100'
                                  : 'text-amber-400 opacity-100'
                                : active
                                ? 'text-white/60 hover:text-amber-200 opacity-70 group-hover:opacity-100'
                                : 'text-[var(--muted-fg)] hover:text-amber-400 opacity-35 group-hover:opacity-100'
                            }`}
                          >
                            <Star className={`w-3.5 h-3.5 ${isPinned ? 'fill-current' : ''}`} />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </nav>

        <div className="border-t-2 border-[var(--border-strong)] grid grid-cols-2 divide-x divide-[var(--border)] shrink-0">
          <Link
            href="/settings"
            prefetch={false}
            onClick={() => setMobileOpen(false)}
            className={`flex items-center justify-center gap-1.5 py-2.5 font-mono text-xs transition-colors ${
              pathname.startsWith('/settings')
                ? 'bg-[var(--primary)] text-[var(--primary-fg)]'
                : 'text-[var(--muted-fg)] hover:bg-[var(--muted)] hover:text-[var(--fg)]'
            }`}
          >
            <Settings className="w-3.5 h-3.5" />
            <span>Settings</span>
          </Link>
          <a
            href="https://github.com/Mightycgm/Xeroc-Utility"
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-center gap-1.5 py-2.5 font-mono text-xs text-[var(--muted-fg)] hover:bg-[var(--muted)] hover:text-[var(--fg)] transition-colors"
          >
            <GitBranch className="w-3.5 h-3.5" />
            <span>GitHub</span>
          </a>
        </div>
      </aside>

      {/* Mobile backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 bg-black/60 z-30 md:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0 h-screen overflow-hidden">
        {/* Flush Top Header */}
        <header className="h-12 shrink-0 bg-[var(--card)] border-b-2 border-[var(--border-strong)] flex items-center justify-between">
          <div className="flex items-center min-w-0 h-full">
            <button
              type="button"
              onClick={() => setMobileOpen((v) => !v)}
              aria-label="Toggle navigation"
              className="md:hidden h-full px-3.5 border-r border-[var(--border)] text-[var(--fg)] hover:bg-[var(--muted)] cursor-pointer"
            >
              {mobileOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>

            <div className="px-4 flex items-center gap-2 font-mono text-xs min-w-0 truncate">
              <Link href="/" prefetch={false} className="text-[var(--muted-fg)] hover:text-[var(--fg)]">
                UtilityHub
              </Link>
              {currentCat && (
                <>
                  <span className="text-[var(--muted-fg)]">/</span>
                  <span className="text-[var(--muted-fg)] hidden sm:inline">{currentCat.name}</span>
                </>
              )}
              {currentTool && (
                <>
                  <span className="text-[var(--muted-fg)]">/</span>
                  <span className="text-[var(--fg)] font-semibold truncate">{currentTool.name}</span>
                </>
              )}
              {pathname.startsWith('/settings') && (
                <>
                  <span className="text-[var(--muted-fg)]">/</span>
                  <span className="text-[var(--fg)] font-semibold">Settings</span>
                </>
              )}
            </div>
          </div>

          <div className="flex items-stretch h-full border-l border-[var(--border)] divide-x divide-[var(--border)]">
            <button
              type="button"
              onClick={() => {
                setPaletteOpen(true);
                setPaletteQuery('');
              }}
              className="px-3.5 flex items-center gap-2 font-mono text-xs text-[var(--muted-fg)] hover:bg-[var(--muted)] hover:text-[var(--fg)] cursor-pointer"
              title="Search tools (Ctrl+K)"
            >
              <Command className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Search</span>
              <kbd className="hidden sm:inline border border-[var(--border)] px-1 text-[10px]">
                Ctrl+K
              </kbd>
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle theme"
              className="px-3.5 flex items-center gap-1.5 font-mono text-xs text-[var(--muted-fg)] hover:bg-[var(--muted)] hover:text-[var(--fg)] cursor-pointer"
            >
              {isLight ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">{isLight ? 'Dark' : 'Light'}</span>
            </button>
          </div>
        </header>

        {/* Scrollable Workspace */}
        <main className="flex-1 overflow-y-auto scrollbar-thin">{children}</main>
      </div>

      {/* Command Palette (Ctrl+K) */}
      {paletteOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/70 flex items-start justify-center pt-[12vh] px-4"
          onClick={() => setPaletteOpen(false)}
        >
          <div
            className="w-full max-w-xl wb-frame shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center border-b-2 border-[var(--border-strong)] px-3">
              <Search className="w-4 h-4 text-[var(--primary)] shrink-0" />
              <input
                autoFocus
                type="text"
                value={paletteQuery}
                onChange={(e) => setPaletteQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && paletteMatches.length > 0) {
                    router.push(paletteMatches[0].href);
                    setPaletteOpen(false);
                  }
                }}
                placeholder="Jump to any of 56 tools..."
                className="w-full bg-transparent px-3 py-3 font-mono text-sm text-[var(--fg)] outline-none"
              />
              <button
                type="button"
                onClick={() => setPaletteOpen(false)}
                className="font-mono text-xs text-[var(--muted-fg)] hover:text-[var(--fg)] px-2 py-1 cursor-pointer"
              >
                ESC
              </button>
            </div>
            <div className="max-h-80 overflow-y-auto scrollbar-thin divide-y divide-[var(--border)]">
              {paletteMatches.length === 0 ? (
                <div className="p-6 text-center font-mono text-xs text-[var(--muted-fg)]">
                  No matching tools found
                </div>
              ) : (
                paletteMatches.map((tool) => (
                  <button
                    key={tool.id}
                    type="button"
                    onClick={() => {
                      router.push(tool.href);
                      setPaletteOpen(false);
                    }}
                    className="w-full flex items-center justify-between gap-3 px-4 py-2.5 text-left hover:bg-[var(--muted)] cursor-pointer"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <ToolIcon name={tool.icon} className="w-4 h-4 text-[var(--primary)] shrink-0" />
                      <div className="min-w-0">
                        <div className="font-mono text-xs font-semibold text-[var(--fg)] truncate">
                          {tool.name}
                        </div>
                        <div className="text-[11px] text-[var(--muted-fg)] truncate">
                          {tool.description}
                        </div>
                      </div>
                    </div>
                    <span className="font-mono text-[10px] text-[var(--muted-fg)] shrink-0">
                      {tool.categoryId}
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
