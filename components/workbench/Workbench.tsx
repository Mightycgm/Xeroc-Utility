'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Upload } from 'lucide-react';
import { ToolIcon } from './ToolIcon';
import { useCarryStore } from '@/lib/carry-store';

export function WorkbenchFrame({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={`max-w-[1320px] mx-auto px-4 md:px-6 py-5 md:py-7 ${className}`}>
      <div className="wb-frame">{children}</div>
    </div>
  );
}

export function WorkbenchHeader({
  title,
  subtitle,
  icon,
  meta,
  actions,
}: {
  title: string;
  subtitle?: string;
  icon?: string;
  meta?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-stretch justify-between min-h-12 border-b-2 border-[var(--border-strong)] bg-[var(--card)]">
      <div className="flex items-center gap-3 px-4 py-2.5 min-w-0">
        {icon && (
          <span className="text-[var(--primary)] shrink-0">
            <ToolIcon name={icon} className="w-4 h-4" />
          </span>
        )}
        <div className="min-w-0">
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="font-mono text-sm md:text-base font-bold tracking-tight text-[var(--fg)]">
              {title}
            </h1>
            {meta && (
              <span className="font-mono text-xs text-[var(--muted-fg)] tabular-nums border border-[var(--border)] px-1.5 py-0.5 bg-[var(--bg)]">
                {meta}
              </span>
            )}
          </div>
          {subtitle && (
            <p className="text-xs text-[var(--muted-fg)] mt-0.5 truncate">{subtitle}</p>
          )}
        </div>
      </div>

      {actions && (
        <div className="flex items-stretch border-t sm:border-t-0 sm:border-l border-[var(--border)] divide-x divide-[var(--border)]">
          {actions}
        </div>
      )}
    </div>
  );
}

export function WorkbenchSplit({
  left,
  right,
  leftClassName = '',
  rightClassName = '',
}: {
  left: React.ReactNode;
  right: React.ReactNode;
  leftClassName?: string;
  rightClassName?: string;
}) {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-12">
      <div
        className={`lg:col-span-7 p-4 md:p-5 border-b-2 lg:border-b-0 lg:border-r-2 border-[var(--border-strong)] min-w-0 ${leftClassName}`}
      >
        {left}
      </div>
      <div className={`lg:col-span-5 divide-y divide-[var(--border)] min-w-0 ${rightClassName}`}>
        {right}
      </div>
    </div>
  );
}

export function WorkbenchSection({
  title,
  right,
  children,
  className = '',
}: {
  title?: string;
  right?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={`p-4 ${className}`}>
      {(title || right) && (
        <div className="flex items-center justify-between gap-2 mb-3">
          {title && (
            <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-fg)]">
              {title}
            </span>
          )}
          {right}
        </div>
      )}
      {children}
    </div>
  );
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  columns,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  columns?: number;
}) {
  const cols = columns || Math.min(options.length, 4);
  return (
    <div
      className="segmented"
      style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            onClick={() => onChange(opt.value)}
            className={`px-3 py-2 font-mono text-xs font-semibold truncate transition-colors cursor-pointer ${
              active
                ? 'bg-[var(--primary)] text-[var(--primary-fg)]'
                : 'bg-[var(--bg)] text-[var(--muted-fg)] hover:bg-[var(--muted)] hover:text-[var(--fg)]'
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

export function DropZone({
  accept,
  multiple = false,
  onFiles,
  label = 'Drop file here, click to browse, or paste (Ctrl+V)',
  hint,
  className = '',
  enablePaste = true,
  consumeCarry = true,
}: {
  accept?: string;
  multiple?: boolean;
  onFiles: (files: File[]) => void;
  label?: string;
  hint?: string;
  className?: string;
  enablePaste?: boolean;
  consumeCarry?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const consumeFile = useCarryStore((s) => s.consumeFile);

  useEffect(() => {
    if (!consumeCarry) return;
    const carried = consumeFile();
    if (carried) {
      onFiles([carried]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!enablePaste) return;
    const onPaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return;
      }
      const files = Array.from(e.clipboardData?.files || []);
      if (files.length > 0) {
        e.preventDefault();
        onFiles(multiple ? files : [files[0]]);
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [enablePaste, multiple, onFiles]);

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => inputRef.current?.click()}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          inputRef.current?.click();
        }
      }}
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        const files = Array.from(e.dataTransfer.files || []);
        if (files.length > 0) onFiles(multiple ? files : [files[0]]);
      }}
      className={`border-2 border-dashed p-6 md:p-8 text-center cursor-pointer transition-colors ${
        dragging
          ? 'border-[var(--primary)] bg-[var(--muted)]'
          : 'border-[var(--border-strong)] bg-[var(--bg)] hover:border-[var(--muted-fg)]'
      } ${className}`}
    >
      <Upload className="w-6 h-6 mx-auto mb-2.5 text-[var(--primary)]" strokeWidth={1.75} />
      <p className="font-mono text-xs md:text-sm font-medium text-[var(--fg)]">{label}</p>
      {hint && <p className="font-mono text-[11px] text-[var(--muted-fg)] mt-1">{hint}</p>}
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        multiple={multiple}
        className="hidden"
        onChange={(e) => {
          const files = Array.from(e.target.files || []);
          if (files.length > 0) onFiles(multiple ? files : [files[0]]);
          e.target.value = '';
        }}
      />
    </div>
  );
}
