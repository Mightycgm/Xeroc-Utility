import type { Metadata } from 'next';
import ToolRenderer from '@/components/tools/ToolRenderer';

export const metadata: Metadata = {
  title: 'Log Share',
  description: 'Share syntax-highlighted code and logs via compressed link or JSONBin.',
};

export default function LogShareRoutePage() {
  return <ToolRenderer id="log-share" />;
}
