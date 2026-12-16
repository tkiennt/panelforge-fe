import { useState } from 'react';
import { SubmittedScriptReview } from '@/shared/features/script-review/SubmittedScriptReview';
import type { ProducerChapterInfo } from '../../lib/chapterProduction';
import { extractScriptCharacters } from '../../lib/chapterScript';
import { ScriptBibleSubTab } from './ScriptBibleSubTab';

export interface ScriptTabProps {
  chapterInfo: ProducerChapterInfo;
  workspaceId?: string;
  seriesId?: string;
  currentUserId?: string;
  onNavigateTab: (tab: string) => void;
}

export function ScriptTab({
  chapterInfo: { chapter },
  workspaceId = '',
  seriesId = '',
  currentUserId,
}: ScriptTabProps) {
  const [selected, setSelected] = useState<string | null>(null);
  return (
    <SubmittedScriptReview
      key={chapter.id}
      chapter={chapter}
      workspaceId={workspaceId}
      seriesId={seriesId}
      currentUserId={currentUserId}
      isEditor={false}
      isProducer
      renderBible={({ rows, cast, bible, focusEntryId, loading, error, retry }) => (
        <ScriptBibleSubTab
          chapterNumber={chapter.chapterNumber}
          workspaceId={workspaceId}
          seriesId={seriesId}
          characters={extractScriptCharacters(rows, cast?.entities, bible?.entries)}
          selectedCharacterName={
            selected ?? bible?.entries.find((e) => e.id === focusEntryId)?.name
          }
          onSelectCharacterName={setSelected}
          castData={cast}
          bibleEntries={bible?.entries}
          scriptRows={rows}
          isLoading={loading}
          isError={!!error}
          errorMessage={error?.message}
          onRetry={retry}
        />
      )}
    />
  );
}
