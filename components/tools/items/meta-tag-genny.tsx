'use client';

import React, { useMemo, useState } from 'react';
import { Check, Copy, Download, Globe, Image as ImageIcon, RotateCcw, Share2 } from 'lucide-react';
import {
  Segmented,
  WorkbenchFrame,
  WorkbenchHeader,
  WorkbenchSection,
  WorkbenchSplit,
} from '@/components/workbench/Workbench';
import { downloadText } from '@/lib/download';
import {
  generateMetaTags,
  META_DESCRIPTION_LIMIT,
  META_TITLE_LIMIT,
  previewHost,
  previewPathSegments,
  type MetaFields,
} from '@/lib/engines/dev';

const INITIAL_FIELDS: MetaFields = {
  title: 'UtilityHub — Fast Local-First Developer Workbench',
  description:
    'Format JSON, decode cron schedules, inspect HTTP status codes, and generate clean SEO & Open Graph tags right in your browser.',
  url: 'https://utilityhub.dev/tools/meta-tag-genny',
  image: '',
  siteName: 'UtilityHub',
  twitterHandle: '@utilityhub',
  twitterCard: 'summary_large_image',
  ogType: 'website',
  robots: 'index, follow',
  themeColor: '#e11d2e',
  locale: 'en_US',
};

export default function MetaTagGennyTool() {
  const [fields, setFields] = useState<MetaFields>(INITIAL_FIELDS);
  const [copied, setCopied] = useState(false);

  const update = <K extends keyof MetaFields>(key: K, value: MetaFields[K]) => {
    setFields((prev) => ({ ...prev, [key]: value }));
  };

  const generatedHtml = useMemo(() => generateMetaTags(fields), [fields]);
  const host = useMemo(() => previewHost(fields.url), [fields.url]);
  const pathDisplay = useMemo(() => previewPathSegments(fields.url), [fields.url]);

  const titleLen = fields.title.length;
  const descLen = fields.description.length;

  const copyTags = () => {
    navigator.clipboard.writeText(generatedHtml);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <WorkbenchFrame>
      <WorkbenchHeader
        title="Meta Tag Generator"
        subtitle="Build SEO, Open Graph & Twitter/X meta tags with live Search & Social Card previews"
        icon="Tag"
        actions={
          <>
            <button
              type="button"
              onClick={() => setFields(INITIAL_FIELDS)}
              className="wb-btn-ghost px-3"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset
            </button>
            <button
              type="button"
              onClick={() =>
                downloadText(generatedHtml, 'meta-tags.html', 'text/html;charset=utf-8')
              }
              className="wb-btn px-3"
            >
              <Download className="w-3.5 h-3.5" />
              .html
            </button>
            <button type="button" onClick={copyTags} className="wb-btn-primary px-4">
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copied HTML' : 'Copy Meta Block'}
            </button>
          </>
        }
      />

      <WorkbenchSplit
        left={
          <div className="space-y-4">
            {/* Title */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="font-mono text-[11px] uppercase tracking-wider text-[var(--muted-fg)]">
                  Page Title
                </label>
                <span
                  className={`font-mono text-[11px] tabular-nums ${
                    titleLen > META_TITLE_LIMIT ? 'text-[var(--warning)] font-bold' : 'text-[var(--muted-fg)]'
                  }`}
                >
                  {titleLen} / {META_TITLE_LIMIT}
                </span>
              </div>
              <input
                type="text"
                value={fields.title}
                onChange={(e) => update('title', e.target.value)}
                placeholder="My Awesome Page Title"
                className="wb-input"
              />
            </div>

            {/* Description */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="font-mono text-[11px] uppercase tracking-wider text-[var(--muted-fg)]">
                  Meta Description
                </label>
                <span
                  className={`font-mono text-[11px] tabular-nums ${
                    descLen > META_DESCRIPTION_LIMIT
                      ? 'text-[var(--warning)] font-bold'
                      : 'text-[var(--muted-fg)]'
                  }`}
                >
                  {descLen} / {META_DESCRIPTION_LIMIT}
                </span>
              </div>
              <textarea
                value={fields.description}
                onChange={(e) => update('description', e.target.value)}
                placeholder="Concise summary of the page for search engines and social shares..."
                className="wb-textarea min-h-[84px] text-sm font-sans"
              />
            </div>

            {/* URL & Image */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="font-mono text-[11px] uppercase tracking-wider text-[var(--muted-fg)] block mb-1.5">
                  Canonical / Page URL
                </label>
                <input
                  type="url"
                  value={fields.url}
                  onChange={(e) => update('url', e.target.value)}
                  placeholder="https://example.com/page"
                  className="wb-input font-mono text-xs"
                />
              </div>
              <div>
                <label className="font-mono text-[11px] uppercase tracking-wider text-[var(--muted-fg)] block mb-1.5">
                  OG / Social Image URL (1200x630)
                </label>
                <input
                  type="url"
                  value={fields.image}
                  onChange={(e) => update('image', e.target.value)}
                  placeholder="https://example.com/og-cover.png"
                  className="wb-input font-mono text-xs"
                />
              </div>
            </div>

            {/* Site name, Twitter handle, Theme color */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="font-mono text-[11px] uppercase tracking-wider text-[var(--muted-fg)] block mb-1.5">
                  Site Name
                </label>
                <input
                  type="text"
                  value={fields.siteName}
                  onChange={(e) => update('siteName', e.target.value)}
                  placeholder="Brand Name"
                  className="wb-input text-xs"
                />
              </div>
              <div>
                <label className="font-mono text-[11px] uppercase tracking-wider text-[var(--muted-fg)] block mb-1.5">
                  Twitter / X Handle
                </label>
                <input
                  type="text"
                  value={fields.twitterHandle}
                  onChange={(e) => update('twitterHandle', e.target.value)}
                  placeholder="@username"
                  className="wb-input font-mono text-xs"
                />
              </div>
              <div>
                <label className="font-mono text-[11px] uppercase tracking-wider text-[var(--muted-fg)] block mb-1.5">
                  Theme Color
                </label>
                <div className="flex gap-1.5">
                  <input
                    type="color"
                    value={fields.themeColor || '#e11d2e'}
                    onChange={(e) => update('themeColor', e.target.value)}
                    className="w-10 h-9 border border-[var(--border)] bg-[var(--bg)] cursor-pointer p-0.5 shrink-0"
                    aria-label="Theme color picker"
                  />
                  <input
                    type="text"
                    value={fields.themeColor}
                    onChange={(e) => update('themeColor', e.target.value)}
                    placeholder="#e11d2e"
                    className="wb-input font-mono text-xs"
                  />
                </div>
              </div>
            </div>

            {/* Selectors */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="font-mono text-[11px] uppercase tracking-wider text-[var(--muted-fg)] block mb-1.5">
                  Twitter Card Style
                </label>
                <Segmented
                  value={fields.twitterCard}
                  onChange={(v) => update('twitterCard', v)}
                  options={[
                    { value: 'summary_large_image', label: 'Large Image' },
                    { value: 'summary', label: 'Summary' },
                  ]}
                  columns={2}
                />
              </div>
              <div>
                <label className="font-mono text-[11px] uppercase tracking-wider text-[var(--muted-fg)] block mb-1.5">
                  Open Graph Type
                </label>
                <Segmented
                  value={fields.ogType}
                  onChange={(v) => update('ogType', v)}
                  options={[
                    { value: 'website', label: 'website' },
                    { value: 'article', label: 'article' },
                    { value: 'product', label: 'product' },
                  ]}
                  columns={3}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="font-mono text-[11px] uppercase tracking-wider text-[var(--muted-fg)] block mb-1.5">
                  Robots Directive
                </label>
                <select
                  value={fields.robots}
                  onChange={(e) =>
                    update('robots', e.target.value as MetaFields['robots'])
                  }
                  className="wb-select font-mono text-xs"
                >
                  <option value="index, follow">index, follow</option>
                  <option value="noindex, follow">noindex, follow</option>
                  <option value="index, nofollow">index, nofollow</option>
                  <option value="noindex, nofollow">noindex, nofollow</option>
                </select>
              </div>
              <div>
                <label className="font-mono text-[11px] uppercase tracking-wider text-[var(--muted-fg)] block mb-1.5">
                  OG Locale
                </label>
                <input
                  type="text"
                  value={fields.locale}
                  onChange={(e) => update('locale', e.target.value)}
                  placeholder="en_US"
                  className="wb-input font-mono text-xs"
                />
              </div>
            </div>

            {/* Generated Code Block */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-fg)]">
                  Generated HTML &lt;head&gt; Block
                </span>
                <button
                  type="button"
                  onClick={copyTags}
                  className="font-mono text-xs text-[var(--primary)] hover:underline cursor-pointer"
                >
                  {copied ? 'Copied' : 'Copy HTML'}
                </button>
              </div>
              <pre className="border border-[var(--border)] bg-[var(--bg)] p-3.5 font-mono text-xs text-[var(--fg)] overflow-x-auto max-h-64 scrollbar-thin">
                {generatedHtml}
              </pre>
            </div>
          </div>
        }
        right={
          <>
            {/* Google Search Preview */}
            <WorkbenchSection
              title="Google Search Snippet Preview"
              right={<Globe className="w-3.5 h-3.5 text-[var(--muted-fg)]" />}
            >
              <div className="border border-[var(--border)] bg-[var(--bg)] p-4 space-y-1.5">
                <div className="flex items-center gap-2">
                  <div className="w-6 h-6 border border-[var(--border)] bg-[var(--muted)] flex items-center justify-center font-mono text-[10px] font-bold text-[var(--primary)] shrink-0">
                    {(fields.siteName || host).slice(0, 2).toUpperCase()}
                  </div>
                  <div className="min-w-0 leading-tight">
                    <div className="text-xs font-medium text-[var(--fg)] truncate">
                      {fields.siteName || host}
                    </div>
                    <div className="text-[11px] text-[var(--muted-fg)] truncate font-mono">
                      https://{pathDisplay}
                    </div>
                  </div>
                </div>
                <div className="text-base font-semibold text-blue-400 hover:underline leading-snug pt-0.5 line-clamp-2">
                  {fields.title || 'Page Title'}
                </div>
                <p className="text-xs text-[var(--muted-fg)] leading-relaxed line-clamp-3">
                  {fields.description || 'Meta description will appear here in search results...'}
                </p>
              </div>
            </WorkbenchSection>

            {/* Social Link Card Preview */}
            <WorkbenchSection
              title="Social Share Card Preview (OG / X)"
              right={<Share2 className="w-3.5 h-3.5 text-[var(--muted-fg)]" />}
            >
              <div
                className="border border-[var(--border-strong)] bg-[var(--bg)] overflow-hidden"
                style={{
                  borderLeftWidth: fields.themeColor ? '4px' : undefined,
                  borderLeftColor: fields.themeColor || undefined,
                }}
              >
                {fields.twitterCard === 'summary_large_image' ? (
                  <>
                    <div className="aspect-[1200/630] bg-[var(--muted)] border-b border-[var(--border)] flex items-center justify-center overflow-hidden">
                      {fields.image ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={fields.image}
                          alt="Social preview"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="text-center p-4 space-y-1">
                          <ImageIcon className="w-7 h-7 mx-auto text-[var(--muted-fg)]" />
                          <p className="font-mono text-[11px] text-[var(--muted-fg)]">
                            1200 x 630 OG Image Preview
                          </p>
                        </div>
                      )}
                    </div>
                    <div className="p-3.5 space-y-1">
                      <div className="font-mono text-[11px] uppercase tracking-wider text-[var(--muted-fg)] truncate">
                        {host} {fields.siteName ? `| ${fields.siteName}` : ''}
                      </div>
                      <div className="text-sm font-bold text-[var(--fg)] line-clamp-2">
                        {fields.title || 'Page Title'}
                      </div>
                      <p className="text-xs text-[var(--muted-fg)] line-clamp-2">
                        {fields.description || 'Social link card description preview...'}
                      </p>
                    </div>
                  </>
                ) : (
                  <div className="flex items-stretch">
                    <div className="w-24 bg-[var(--muted)] border-r border-[var(--border)] flex items-center justify-center shrink-0 overflow-hidden">
                      {fields.image ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={fields.image}
                          alt="Social thumbnail"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <ImageIcon className="w-5 h-5 text-[var(--muted-fg)]" />
                      )}
                    </div>
                    <div className="p-3 space-y-1 min-w-0">
                      <div className="font-mono text-[11px] text-[var(--muted-fg)] truncate">
                        {host}
                      </div>
                      <div className="text-sm font-bold text-[var(--fg)] truncate">
                        {fields.title || 'Page Title'}
                      </div>
                      <p className="text-xs text-[var(--muted-fg)] line-clamp-2">
                        {fields.description || 'Summary card description...'}
                      </p>
                    </div>
                  </div>
                )}
              </div>
            </WorkbenchSection>
          </>
        }
      />
    </WorkbenchFrame>
  );
}
