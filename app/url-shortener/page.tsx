import type { Metadata } from 'next';
import ToolRenderer from '@/components/tools/ToolRenderer';

export const metadata: Metadata = {
  title: 'URL Shortener',
  description: 'Create self-contained or cloud short links with QR export.',
};

export default function UrlShortenerRoutePage() {
  return <ToolRenderer id="url-shortener" />;
}
