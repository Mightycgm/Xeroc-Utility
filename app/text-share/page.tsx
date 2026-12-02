import type { Metadata } from 'next';
import ToolRenderer from '@/components/tools/ToolRenderer';

export const metadata: Metadata = {
  title: 'Text Share',
  description: 'Share long text instantly via compressed link or JSONBin.',
};

export default function TextShareRoutePage() {
  return <ToolRenderer id="text-share" />;
}
