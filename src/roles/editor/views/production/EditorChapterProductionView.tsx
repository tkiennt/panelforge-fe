import React from 'react';
import { useSearchParams, useParams } from 'react-router-dom';

export interface EditorChapterProductionViewProps {
  className?: string;
}

export const EditorChapterProductionView: React.FC<EditorChapterProductionViewProps> = () => {
  const { workspaceId, seriesId } = useParams<{ workspaceId: string; seriesId: string }>();
  const [searchParams, setSearchParams] = useSearchParams();

  const chapterId = searchParams.get('chapter') || '';
  const tab = searchParams.get('tab') || 'review';
  const page = searchParams.get('page') || '1';
  const lang = searchParams.get('lang') || '';
  const sub = searchParams.get('sub') || '';

  return (
    <div
      data-testid='editor-chapter-production-view'
      className='flex flex-col min-h-screen bg-[#FAF9F5] p-6'
    >
      <div data-testid='production-debug-info' className='hidden'>
        <span>ws:{workspaceId}</span>
        <span>sid:{seriesId}</span>
        <span>ch:{chapterId}</span>
        <span>tab:{tab}</span>
        <span>page:{page}</span>
        <span>lang:{lang}</span>
        <span>sub:{sub}</span>
      </div>
    </div>
  );
};
