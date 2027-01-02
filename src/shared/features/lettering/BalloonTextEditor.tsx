import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from '@/lib/i18n';
import type { ElementSnapshotDto } from '@/services/element.service';

/**
 * Ô lời thoại của bóng đang chọn. Lưu khi rời ô (không lưu từng phím — BR-11).
 * Ngôn ngữ gốc: bóng gắn kịch bản không sửa tự do (BR-05). Ngôn ngữ dịch: hiện chữ gốc làm tham chiếu (BR-34).
 */
export const BalloonTextEditor: React.FC<{
  element: ElementSnapshotDto;
  isOriginal: boolean;
  langLabel: string;
  readOnly?: boolean;
  onCommit: (text: string) => void;
}> = ({ element, isOriginal, langLabel, readOnly = false, onCommit }) => {
  const { t } = useTranslation('artist');
  const original = element.content || element.renderedText || '';
  const initial = isOriginal ? original : (element.texts?.[langLabel.toLowerCase()] ?? '');
  const scopeKey = `${element.elementId}|${isOriginal ? '1' : '0'}|${langLabel.toLowerCase()}`;
  const [draft, setDraft] = useState(initial);
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const lastScopeRef = useRef(scopeKey);
  const lastSyncedRef = useRef(initial);
  const prevInitialRef = useRef(initial);

  useEffect(() => {
    if (lastScopeRef.current !== scopeKey) {
      lastScopeRef.current = scopeKey;
      prevInitialRef.current = initial;
      lastSyncedRef.current = initial;
      setDraft(initial);
      return;
    }

    if (prevInitialRef.current === initial) return;
    prevInitialRef.current = initial;

    // Chỉ cập nhật từ server khi người dùng chưa sửa; nếu khớp chữ đang gõ (vd tự lưu) thì đồng bộ lại mốc.
    if (draftRef.current === lastSyncedRef.current) {
      lastSyncedRef.current = initial;
      setDraft(initial);
    } else if (initial === draftRef.current || initial.trim() === draftRef.current.trim()) {
      lastSyncedRef.current = initial;
    }
  }, [scopeKey, initial]);

  const lockedByScript = isOriginal && Boolean(element.scriptLineId);
  const isReadOnly = readOnly || lockedByScript;

  const commit = () => {
    if (isReadOnly) return;
    const trimmed = draft.trim();
    if (trimmed !== initial.trim()) {
      onCommit(trimmed);
      if (trimmed !== draft) setDraft(trimmed);
      lastSyncedRef.current = trimmed;
    } else {
      if (draft !== initial) setDraft(initial);
      lastSyncedRef.current = initial;
    }
  };

  return (
    <div data-testid='lettering-text-editor' className='space-y-1.5'>
      <label className='text-xs font-semibold text-studio-ink flex items-center justify-between'>
        <span>{t('lettering.textEditor.displayContent', { lang: langLabel })}</span>
        {lockedByScript && (
          <span className='text-xs font-normal text-studio-ink-subtle'>
            {t('lettering.textEditor.fromScript')}
          </span>
        )}
      </label>
      {!isOriginal && (
        <p
          data-testid='lettering-original-reference'
          className='text-xs text-studio-ink-subtle bg-studio-hover border border-studio-line-soft rounded-none px-2 py-1'
        >
          {t('lettering.textEditor.originalPrefix', {
            text: original || t('lettering.textEditor.empty'),
          })}
        </p>
      )}
      <textarea
        data-testid='lettering-text-input'
        value={draft}
        readOnly={isReadOnly}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        rows={4}
        placeholder={
          isOriginal
            ? t('lettering.textEditor.placeholderOriginal')
            : t('lettering.textEditor.placeholderTranslation', { lang: langLabel })
        }
        className='w-full text-sm rounded-none border border-studio-line-soft px-3 py-2 bg-studio-paper-pure focus:outline-none focus:border-studio-accent read-only:bg-studio-hover read-only:text-studio-ink-subtle'
      />
    </div>
  );
};
