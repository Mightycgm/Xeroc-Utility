'use client';

import React, { ComponentType } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { getToolById } from '@/lib/tools-registry';

function ToolLoadingFallback() {
  return (
    <div className="max-w-[1320px] mx-auto px-4 md:px-6 py-5 md:py-7">
      <div className="wb-frame p-8 font-mono text-xs text-[var(--muted-fg)]">
        Loading workbench...
      </div>
    </div>
  );
}

const TOOL_COMPONENTS: Record<string, ComponentType> = {
  'colour-atlas': dynamic(() => import('./items/colour-atlas'), { ssr: false, loading: ToolLoadingFallback }),
  'colour-converter': dynamic(() => import('./items/colour-converter'), { ssr: false, loading: ToolLoadingFallback }),
  'contrast-checker': dynamic(() => import('./items/contrast-checker'), { ssr: false, loading: ToolLoadingFallback }),
  'gradient-genny': dynamic(() => import('./items/gradient-genny'), { ssr: false, loading: ToolLoadingFallback }),
  'harmony-genny': dynamic(() => import('./items/harmony-genny'), { ssr: false, loading: ToolLoadingFallback }),
  'palette-collection': dynamic(() => import('./items/palette-collection'), { ssr: false, loading: ToolLoadingFallback }),
  'palette-extractor': dynamic(() => import('./items/palette-extractor'), { ssr: false, loading: ToolLoadingFallback }),
  'palette-genny': dynamic(() => import('./items/palette-genny'), { ssr: false, loading: ToolLoadingFallback }),
  'tailwind-shades': dynamic(() => import('./items/tailwind-shades'), { ssr: false, loading: ToolLoadingFallback }),

  'background-remover': dynamic(() => import('./items/background-remover'), { ssr: false, loading: ToolLoadingFallback }),
  'favicon-genny': dynamic(() => import('./items/favicon-genny'), { ssr: false, loading: ToolLoadingFallback }),
  'image-converter': dynamic(() => import('./items/image-converter'), { ssr: false, loading: ToolLoadingFallback }),
  'image-deskewer': dynamic(() => import('./items/image-deskewer'), { ssr: false, loading: ToolLoadingFallback }),
  'metadata-stripper': dynamic(() => import('./items/metadata-stripper'), { ssr: false, loading: ToolLoadingFallback }),
  'paste-image': dynamic(() => import('./items/paste-image'), { ssr: false, loading: ToolLoadingFallback }),
  'placeholder-genny': dynamic(() => import('./items/placeholder-genny'), { ssr: false, loading: ToolLoadingFallback }),
  'svg-optimiser': dynamic(() => import('./items/svg-optimiser'), { ssr: false, loading: ToolLoadingFallback }),
  'base64-image-encoder': dynamic(() => import('./items/base64-image-encoder'), { ssr: false, loading: ToolLoadingFallback }),
  'watermarker': dynamic(() => import('./items/watermarker'), { ssr: false, loading: ToolLoadingFallback }),

  'audio-extractor': dynamic(() => import('./items/audio-extractor'), { ssr: false, loading: ToolLoadingFallback }),
  'audio-normaliser': dynamic(() => import('./items/audio-normaliser'), { ssr: false, loading: ToolLoadingFallback }),
  'video-muter': dynamic(() => import('./items/video-muter'), { ssr: false, loading: ToolLoadingFallback }),
  'video-to-gif': dynamic(() => import('./items/video-to-gif'), { ssr: false, loading: ToolLoadingFallback }),
  'video-trimmer': dynamic(() => import('./items/video-trimmer'), { ssr: false, loading: ToolLoadingFallback }),

  'doc-converter': dynamic(() => import('./items/doc-converter'), { ssr: false, loading: ToolLoadingFallback }),
  'text-editor': dynamic(() => import('./items/text-editor'), { ssr: false, loading: ToolLoadingFallback }),
  'glyph-browser': dynamic(() => import('./items/glyph-browser'), { ssr: false, loading: ToolLoadingFallback }),
  'px-to-rem': dynamic(() => import('./items/px-to-rem'), { ssr: false, loading: ToolLoadingFallback }),
  'text-diff': dynamic(() => import('./items/text-diff'), { ssr: false, loading: ToolLoadingFallback }),
  'typo-calc': dynamic(() => import('./items/typo-calc'), { ssr: false, loading: ToolLoadingFallback }),
  'word-counter': dynamic(() => import('./items/word-counter'), { ssr: false, loading: ToolLoadingFallback }),
  'text-share': dynamic(() => import('./items/text-share'), { ssr: false, loading: ToolLoadingFallback }),

  'pdf-to-markdown': dynamic(() => import('./items/pdf-to-markdown'), { ssr: false, loading: ToolLoadingFallback }),
  'pdf-organiser': dynamic(() => import('./items/pdf-organiser'), { ssr: false, loading: ToolLoadingFallback }),
  'image-to-pdf': dynamic(() => import('./items/image-to-pdf'), { ssr: false, loading: ToolLoadingFallback }),
  'pdf-rotate-crop': dynamic(() => import('./items/pdf-rotate-crop'), { ssr: false, loading: ToolLoadingFallback }),
  'pdf-page-numberer': dynamic(() => import('./items/pdf-page-numberer'), { ssr: false, loading: ToolLoadingFallback }),
  'pdf-compressor': dynamic(() => import('./items/pdf-compressor'), { ssr: false, loading: ToolLoadingFallback }),
  'pdf-security': dynamic(() => import('./items/pdf-security'), { ssr: false, loading: ToolLoadingFallback }),

  'cron-builder': dynamic(() => import('./items/cron-builder'), { ssr: false, loading: ToolLoadingFallback }),
  'http-status': dynamic(() => import('./items/http-status'), { ssr: false, loading: ToolLoadingFallback }),
  'json-formatter': dynamic(() => import('./items/json-formatter'), { ssr: false, loading: ToolLoadingFallback }),
  'meta-tag-genny': dynamic(() => import('./items/meta-tag-genny'), { ssr: false, loading: ToolLoadingFallback }),
  'tailwind-cheatsheet': dynamic(() => import('./items/tailwind-cheatsheet'), { ssr: false, loading: ToolLoadingFallback }),
  'uuid-genny': dynamic(() => import('./items/uuid-genny'), { ssr: false, loading: ToolLoadingFallback }),
  'log-share': dynamic(() => import('./items/log-share'), { ssr: false, loading: ToolLoadingFallback }),
  'regex-tester': dynamic(() => import('./items/regex-tester'), { ssr: false, loading: ToolLoadingFallback }),
  'data-converter': dynamic(() => import('./items/data-converter'), { ssr: false, loading: ToolLoadingFallback }),

  'qr-genny': dynamic(() => import('./items/qr-genny'), { ssr: false, loading: ToolLoadingFallback }),
  'code-genny': dynamic(() => import('./items/code-genny'), { ssr: false, loading: ToolLoadingFallback }),
  'password-genny': dynamic(() => import('./items/password-genny'), { ssr: false, loading: ToolLoadingFallback }),
  'decoder': dynamic(() => import('./items/decoder'), { ssr: false, loading: ToolLoadingFallback }),
  'markdown-writer': dynamic(() => import('./items/markdown-writer'), { ssr: false, loading: ToolLoadingFallback }),
  'url-shortener': dynamic(() => import('./items/url-shortener'), { ssr: false, loading: ToolLoadingFallback }),
  'link-checker': dynamic(() => import('./items/link-checker'), { ssr: false, loading: ToolLoadingFallback }),
  'security-workbench': dynamic(() => import('./items/security-workbench'), { ssr: false, loading: ToolLoadingFallback }),
  'zip-inspector': dynamic(() => import('./items/zip-inspector'), { ssr: false, loading: ToolLoadingFallback }),

  'algebra-calc': dynamic(() => import('./items/algebra-calc'), { ssr: false, loading: ToolLoadingFallback }),
  'base-converter': dynamic(() => import('./items/base-converter'), { ssr: false, loading: ToolLoadingFallback }),
  'encoder': dynamic(() => import('./items/encoder'), { ssr: false, loading: ToolLoadingFallback }),
  'time-calc': dynamic(() => import('./items/time-calc'), { ssr: false, loading: ToolLoadingFallback }),
  'unit-converter': dynamic(() => import('./items/unit-converter'), { ssr: false, loading: ToolLoadingFallback }),
};

export default function ToolRenderer({ id }: { id: string }) {
  const tool = getToolById(id);
  const Comp = TOOL_COMPONENTS[id];

  if (!tool || !Comp) {
    return (
      <div className="max-w-[1320px] mx-auto px-4 md:px-6 py-8">
        <div className="wb-frame p-6 space-y-4">
          <h1 className="font-mono text-base font-bold">Tool not found</h1>
          <p className="text-xs text-[var(--muted-fg)]">
            The requested tool &quot;{id}&quot; is not registered in UtilityHub.
          </p>
          <Link href="/" className="wb-btn-primary inline-flex">
            Back to Omnibox
          </Link>
        </div>
      </div>
    );
  }

  return <Comp />;
}
