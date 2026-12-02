import type { Metadata } from 'next';
import { ALL_TOOLS, getToolById } from '@/lib/tools-registry';
import ToolRenderer from '@/components/tools/ToolRenderer';

export function generateStaticParams() {
  return ALL_TOOLS.map((t) => ({ id: t.id }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const tool = getToolById(id);
  if (!tool) {
    return { title: 'Tool Not Found' };
  }
  return {
    title: tool.name,
    description: tool.description,
  };
}

export default async function ToolRoutePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <ToolRenderer id={id} />;
}
