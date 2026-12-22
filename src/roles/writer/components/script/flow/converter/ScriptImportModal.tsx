// src/roles/writer/components/script/flow/converter/ScriptImportModal.tsx
import React, { useState, useEffect, useRef, useMemo } from 'react';
import type { JSONContent } from '@tiptap/core';
import {
  BookOpenText,
  CornerDownLeft,
  FileText,
  Upload,
  RotateCcw,
  Check,
  Lightbulb,
  FileCode,
  Plus,
  Replace,
  Sparkles,
} from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { Modal } from '@/shared/ui/Modal';
import { Button } from '@/shared/ui/Button';
import { Badge } from '@/shared/ui/Badge';
import { Card, CardBody, CardHeader } from '@/shared/ui/Surface';
import { SegTabs } from '@/shared/ui/dashboard/SegTabs';
import { SeriesBibleContext } from './types';
import {
  parseScriptTextToBlocks,
  convertBlocksToEditorNodes,
  ParsedScriptBlock,
} from './scriptConverterAdapter';
import { convertRawTextHeuristically } from './regexScriptParser';

export interface ScriptImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onApplyScript: (nodes: JSONContent[], mode: 'append' | 'insert' | 'replace') => void;
  initialStartingPageNumber?: number;
  seriesBibleContext?: SeriesBibleContext;
  characters?: { id: string; name: string; code?: string | null }[];
  onShowToast?: (title: string, desc: string) => void;
}

const SAMPLE_NOVEL_PROSE = `Đêm đã về khuya, những hạt mưa phùn lạnh buốt bắt đầu trút xuống ngã tư Shibuya. Dưới ánh đèn neon chập chờn, Minh kéo sụp chiếc mũ lưỡi trai để che đi vết thương trên trán.
"Chúng ta phải rời khỏi đây ngay lập tức!" - Minh quay sang giục Lan, ánh mắt không ngừng liếc nhìn con hẻm tối phía sau.
Lan siết chặt chiếc cặp tài liệu trong tay, thở dốc: "Nhưng còn bản thiết kế... nếu bọn chúng lấy được thì sao?"
Bỗng nhiên, một tiếng nổ chói tai vang lên từ tầng thượng tòa nhà đối diện! (BÙM!)
Khói đen bốc lên cuồn cuộn. Một bóng đen bí ẩn từ từ bước ra khỏi làn khói với lưỡi kiếm sáng loáng.`;

const SAMPLE_COMIC_SCRIPT = `! Trang 01
" Panel 1.1: [Toàn cảnh]
Mưa phùn trút xuống ngã tư Shibuya rực rỡ ánh đèn neon.
Minh kéo sụp chiếc mũ lưỡi trai che đi vết thương trên trán.
@Minh: "Chúng ta phải rời khỏi đây ngay lập tức!"

" Panel 1.2: [Cận cảnh]
Lan ôm chặt chiếc cặp tài liệu trước ngực, ánh mắt đầy căng thẳng.
@Lan: "Nhưng còn bản thiết kế... nếu bọn chúng đoạt được thì sao?"

" Panel 1.3: [Góc cao]
Tòa nhà đối diện bốc cháy dữ dội sau tiếng nổ lớn.
SFX: BÙM!
Caption: Mọi lối thoát dường như đã bị chặn đứng.`;

const SAMPLE_ENGLISH_SCRIPT = `Page 1
Panel 1: [Wide shot]
Location: Neon-lit alleyway, Downtown Tokyo - Midnight.
Rain pours over the empty street. Arthur steps out of the shadow, his trench coat soaked.
NARRATOR: "In a city that never sleeps, some secrets are best left buried."

Panel 2: [Close-up]
Arthur inspects the ancient brass cylinder in his hand.
ARTHUR: "It's still intact."
ARTHUR (THINKING): "They have no idea what they unleashed."

Panel 3: [High angle]
Suddenly, glass shatters from the rooftop above!
SFX: CRASH!
LANCELOT: "Hand it over, Arthur! There is nowhere left to run!"`;

const MAX_IMPORT_FILE_BYTES = 2 * 1024 * 1024;
const ALLOWED_IMPORT_EXTENSIONS = /\.(txt|md|fountain)$/i;

export const ScriptImportModal: React.FC<ScriptImportModalProps> = ({
  isOpen,
  onClose,
  onApplyScript,
  initialStartingPageNumber = 1,
  seriesBibleContext,
  characters,
  onShowToast,
}) => {
  const { t } = useTranslation('writer');
  const [inputContent, setInputContent] = useState('');
  const [startingPage, setStartingPage] = useState<number>(initialStartingPageNumber);
  const [previewTab, setPreviewTab] = useState<'visual' | 'text'>('visual');
  const [confirmReplace, setConfirmReplace] = useState<boolean>(false);
  const [fileName, setFileName] = useState<string | null>(null);
  const [isDraggingFile, setIsDraggingFile] = useState<boolean>(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setStartingPage(initialStartingPageNumber);
      setConfirmReplace(false);
    }
  }, [isOpen, initialStartingPageNumber]);

  useEffect(() => {
    if (!confirmReplace) return;
    const timer = window.setTimeout(() => setConfirmReplace(false), 5000);
    return () => window.clearTimeout(timer);
  }, [confirmReplace]);

  // Phân tích văn bản thô theo thời gian thực (Live Parser)
  const parsedResult = useMemo(() => {
    const trimmed = inputContent.trim();
    if (!trimmed) {
      return {
        formattedScript: '',
        blocks: [] as ParsedScriptBlock[],
        pagesCount: 0,
        panelsCount: 0,
        dialoguesCount: 0,
        sfxCount: 0,
        editorNodes: [] as JSONContent[],
      };
    }

    // Kiểm tra xem văn bản đã có cấu trúc Trang/Panel rõ ràng chưa
    const hasExplicitMarkers =
      /^(?:[!#\u{1F4C4}]?\s*(?:Trang|Page)\s*\d+|(?:[-"”]\s*)?(?:Panel|Khung)\s*[\d.]+)/imu.test(
        trimmed,
      );

    let bibleCtx = seriesBibleContext;
    if (!bibleCtx && characters && characters.length > 0) {
      bibleCtx = {
        characters: characters.map((c) => ({ name: c.name })),
      };
    }

    let scriptText = trimmed;
    // Nếu là văn xuôi tự nhiên và người dùng bật tự động chia khung/trang từ văn xuôi
    if (!hasExplicitMarkers) {
      const converted = convertRawTextHeuristically({
        mode: 'convert_raw_text',
        inputContent: trimmed,
        startingPageNumber: startingPage,
        seriesBibleContext: bibleCtx,
      });
      scriptText = converted.scriptText;
    }

    const blocks = parseScriptTextToBlocks(scriptText, {
      startingPageNumber: startingPage,
      characters,
    });

    const pagesCount =
      blocks.filter((b) => b.type === 'page').length || (blocks.length > 0 ? 1 : 0);
    const panelsCount = blocks.filter((b) => b.type === 'panel').length;
    const dialoguesCount = blocks.filter((b) => b.type === 'dialogue').length;
    const sfxCount = blocks.filter((b) => b.type === 'sfx').length;

    const editorNodes = convertBlocksToEditorNodes(blocks, {
      startingPageNumber: startingPage,
      characters,
    });

    return {
      formattedScript: scriptText,
      blocks,
      pagesCount,
      panelsCount,
      dialoguesCount,
      sfxCount,
      editorNodes,
    };
  }, [inputContent, startingPage, seriesBibleContext, characters]);

  if (!isOpen) return null;

  const loadScriptFile = (file: File) => {
    if (!ALLOWED_IMPORT_EXTENSIONS.test(file.name)) {
      onShowToast?.(t('scriptImport.fileInvalidTypeTitle'), t('scriptImport.fileInvalidTypeDesc'));
      return;
    }

    if (file.size > MAX_IMPORT_FILE_BYTES) {
      onShowToast?.(t('scriptImport.fileTooLargeTitle'), t('scriptImport.fileTooLargeDesc'));
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      const text = typeof event.target?.result === 'string' ? event.target.result : '';
      setInputContent(text);
      setFileName(file.name);
      setConfirmReplace(false);
      onShowToast?.(
        t('scriptImport.fileLoadedTitle'),
        t('scriptImport.fileLoadedDesc', {
          name: file.name,
          size: (file.size / 1024).toFixed(1),
        }),
      );
    };
    reader.onerror = () => {
      onShowToast?.(t('scriptImport.fileErrorTitle'), t('scriptImport.fileErrorDesc'));
    };
    reader.readAsText(file);
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) loadScriptFile(file);
    e.target.value = '';
  };

  const handleDropFile = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDraggingFile(false);
    const file = e.dataTransfer.files?.[0];
    if (file) loadScriptFile(file);
  };

  const applySample = (sample: string) => {
    setInputContent(sample);
    setFileName(null);
    setConfirmReplace(false);
  };

  const handleApply = (mode: 'append' | 'insert' | 'replace') => {
    if (parsedResult.editorNodes.length === 0) return;

    if (mode === 'replace' && !confirmReplace) {
      setConfirmReplace(true);
      return;
    }

    onApplyScript(parsedResult.editorNodes, mode);
    onClose();
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      closeLabel={t('scriptImport.close')}
      title={
        <span className='flex items-center gap-2.5'>
          <span className='grid size-8 shrink-0 place-items-center rounded-lg bg-studio-accent-soft text-studio-accent-text'>
            <FileText className='size-4' aria-hidden='true' />
          </span>
          <span>{t('scriptImport.title')}</span>
        </span>
      }
      description={t('scriptImport.description')}
      size='xl'
      className='max-w-[min(1180px,calc(100vw-32px))]'
      footer={
        <div className='flex w-full flex-col gap-3 lg:flex-row lg:items-center lg:justify-between'>
          <div
            className='flex min-w-0 items-center gap-2 text-xs text-studio-ink-muted'
            aria-live='polite'
          >
            {parsedResult.pagesCount > 0 ? (
              <span
                className={`inline-flex items-center gap-1.5 font-medium ${
                  confirmReplace ? 'text-studio-warning' : 'text-studio-success'
                }`}
              >
                {confirmReplace ? (
                  <Replace className='h-3.5 w-3.5 shrink-0' aria-hidden='true' />
                ) : (
                  <Check className='h-3.5 w-3.5 shrink-0' aria-hidden='true' />
                )}
                <span>
                  {confirmReplace
                    ? t('scriptImport.replaceWarning')
                    : t('scriptImport.readySummary', {
                        pages: parsedResult.pagesCount,
                        panels: parsedResult.panelsCount,
                        dialogues: parsedResult.dialoguesCount,
                      })}
                </span>
              </span>
            ) : (
              <span className='text-studio-ink-subtle'>{t('scriptImport.emptyFooter')}</span>
            )}
          </div>

          <div className='flex flex-wrap items-center justify-end gap-2'>
            <Button variant='ghost' size='sm' onClick={onClose}>
              {t('scriptImport.close')}
            </Button>

            <Button
              variant='danger'
              size='sm'
              disabled={parsedResult.editorNodes.length === 0}
              onClick={() => handleApply('replace')}
              onBlur={() => setConfirmReplace(false)}
              title={t('scriptImport.replaceTitle')}
              className={`min-w-32 ${
                confirmReplace
                  ? 'border-studio-danger bg-studio-danger text-studio-paper-pure hover:opacity-90'
                  : ''
              }`}
              leadingIcon={<Replace aria-hidden='true' />}
            >
              {confirmReplace ? t('scriptImport.confirmReplace') : t('scriptImport.replaceAll')}
            </Button>

            <Button
              variant='secondary'
              size='sm'
              disabled={parsedResult.editorNodes.length === 0}
              onClick={() => handleApply('append')}
              title={t('scriptImport.appendTitle')}
              leadingIcon={<Plus aria-hidden='true' />}
            >
              {t('scriptImport.append')}
            </Button>

            <Button
              variant='primary'
              size='sm'
              disabled={parsedResult.editorNodes.length === 0}
              onClick={() => handleApply('insert')}
              title={t('scriptImport.insertTitle')}
              leadingIcon={<CornerDownLeft aria-hidden='true' />}
            >
              {t('scriptImport.insertAtCursor')}
            </Button>
          </div>
        </div>
      }
    >
      <div className='space-y-3.5'>
        <div className='flex flex-wrap items-center justify-between gap-3 rounded-lg border border-studio-line-soft bg-studio-hover px-3.5 py-2.5'>
          <label className='flex items-center gap-2.5 text-xs font-semibold text-studio-ink-muted'>
            <span>{t('scriptImport.startingPage')}</span>
            <input
              type='number'
              min={1}
              value={startingPage}
              onChange={(e) => setStartingPage(Math.max(1, parseInt(e.target.value, 10) || 1))}
              className='h-8 w-20 rounded-md border border-studio-line bg-studio-paper-pure px-2.5 text-center text-sm font-bold tabular-nums text-studio-ink outline-none transition-colors focus:border-studio-accent focus:ring-2 focus:ring-studio-accent-border'
            />
          </label>

          <div className='flex flex-wrap items-center gap-1.5'>
            <Button
              variant='secondary'
              size='sm'
              onClick={() => applySample(SAMPLE_NOVEL_PROSE)}
              title={t('scriptImport.proseSampleTitle')}
              leadingIcon={<Lightbulb className='text-studio-warning' aria-hidden='true' />}
            >
              {t('scriptImport.proseSample')}
            </Button>
            <Button
              variant='secondary'
              size='sm'
              onClick={() => applySample(SAMPLE_COMIC_SCRIPT)}
              title={t('scriptImport.scriptSampleTitle')}
              leadingIcon={<FileCode className='text-studio-info' aria-hidden='true' />}
            >
              {t('scriptImport.scriptSample')}
            </Button>
            <Button
              variant='secondary'
              size='sm'
              onClick={() => applySample(SAMPLE_ENGLISH_SCRIPT)}
              title={t('scriptImport.englishSampleTitle')}
              leadingIcon={<FileText className='text-violet-600' aria-hidden='true' />}
            >
              {t('scriptImport.englishSample')}
            </Button>
            {inputContent && (
              <Button
                variant='ghost'
                size='sm'
                onClick={() => {
                  setInputContent('');
                  setFileName(null);
                  setConfirmReplace(false);
                }}
                aria-label={t('scriptImport.clearContent')}
                title={t('scriptImport.clearContent')}
                className='size-8 min-h-8 px-0 text-studio-ink-muted hover:text-studio-ink'
              >
                <RotateCcw className='size-3.5' aria-hidden='true' />
              </Button>
            )}
          </div>
        </div>

        <div className='grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)]'>
          <Card
            as='section'
            className='flex min-h-[28rem] flex-col xl:h-[clamp(31rem,58dvh,38rem)]'
          >
            <CardHeader
              icon={<BookOpenText aria-hidden='true' />}
              title={t('scriptImport.sourceTitle')}
              subtitle={
                fileName
                  ? t('scriptImport.loadedFile', { name: fileName })
                  : t('scriptImport.sourceSubtitle')
              }
              actions={
                <Button
                  variant='secondary'
                  size='sm'
                  onClick={() => fileInputRef.current?.click()}
                  leadingIcon={<Upload className='size-3.5' aria-hidden='true' />}
                >
                  {t('scriptImport.uploadFile')}
                </Button>
              }
            />
            <CardBody
              className={`relative flex min-h-0 flex-1 flex-col p-0 transition-colors ${
                isDraggingFile ? 'bg-studio-accent-soft ring-2 ring-inset ring-studio-accent' : ''
              }`}
              onDragOver={(e) => {
                e.preventDefault();
                setIsDraggingFile(true);
              }}
              onDragLeave={() => setIsDraggingFile(false)}
              onDrop={handleDropFile}
            >
              <input
                ref={fileInputRef}
                type='file'
                accept='.txt,.md,.fountain'
                className='hidden'
                onChange={handleFileUpload}
              />
              <label htmlFor='script-import-source' className='sr-only'>
                {t('scriptImport.sourceLabel')}
              </label>
              <textarea
                id='script-import-source'
                value={inputContent}
                onChange={(e) => {
                  setInputContent(e.target.value);
                  setConfirmReplace(false);
                }}
                placeholder={t('scriptImport.placeholder')}
                className='min-h-[22rem] w-full flex-1 resize-none border-0 bg-transparent p-4 font-mono text-xs leading-relaxed text-studio-ink outline-none placeholder:text-studio-ink-faint focus:ring-2 focus:ring-inset focus:ring-studio-accent-border'
              />

              {isDraggingFile && (
                <div className='pointer-events-none absolute inset-2 flex items-center justify-center rounded-md border-2 border-dashed border-studio-accent-border bg-studio-paper-pure/90 text-xs font-semibold text-studio-accent-text'>
                  {t('scriptImport.dropFileHint')}
                </div>
              )}

              <div className='flex flex-wrap items-center justify-between gap-2 border-t border-studio-line-soft bg-studio-hover px-4 py-2 text-xs text-studio-ink-subtle tabular-nums'>
                <span>
                  {inputContent
                    ? t('scriptImport.inputStats', {
                        characters: inputContent.length,
                        lines: inputContent.split(/\r?\n/).length,
                      })
                    : t('scriptImport.noContent')}
                </span>
                <span>{t('scriptImport.supportedFiles')}</span>
              </div>
            </CardBody>
          </Card>

          <Card
            as='section'
            className='flex min-h-[28rem] flex-col xl:h-[clamp(31rem,58dvh,38rem)]'
          >
            <CardHeader
              icon={<Sparkles aria-hidden='true' />}
              title={t('scriptImport.previewTitle')}
              subtitle={t('scriptImport.previewSubtitle')}
              actions={
                <SegTabs
                  aria-label={t('scriptImport.previewTabsLabel')}
                  value={previewTab}
                  onChange={(id) => setPreviewTab(id as 'visual' | 'text')}
                  items={[
                    { id: 'visual', label: t('scriptImport.visual') },
                    { id: 'text', label: t('scriptImport.script') },
                  ]}
                />
              }
            />

            <CardBody className='flex min-h-0 flex-1 flex-col gap-2.5 bg-studio-hover p-3'>
              {parsedResult.pagesCount > 0 && (
                <div
                  className='flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border border-studio-line-soft bg-studio-paper-pure px-3 py-1.5 text-xs font-medium text-studio-ink-muted tabular-nums'
                  aria-label={t('scriptImport.parseSummaryLabel')}
                >
                  <span className='font-semibold text-studio-ink'>
                    {t('scriptImport.pagesCount', { count: parsedResult.pagesCount })}
                  </span>
                  <span aria-hidden='true' className='text-studio-line'>
                    ·
                  </span>
                  <span>{t('scriptImport.panelsCount', { count: parsedResult.panelsCount })}</span>
                  <span aria-hidden='true' className='text-studio-line'>
                    ·
                  </span>
                  <span>
                    {t('scriptImport.dialoguesCount', { count: parsedResult.dialoguesCount })}
                  </span>
                  {parsedResult.sfxCount > 0 && (
                    <>
                      <span aria-hidden='true' className='text-studio-line'>
                        ·
                      </span>
                      <span className='text-studio-warning'>
                        {t('scriptImport.sfxCount', { count: parsedResult.sfxCount })}
                      </span>
                    </>
                  )}
                </div>
              )}

              <div className='min-h-[20rem] flex-1 overflow-y-auto rounded-lg border border-studio-line-soft bg-studio-paper-pure p-3.5 [scrollbar-gutter:stable]'>
                {parsedResult.blocks.length === 0 ? (
                  <div className='flex h-full flex-col items-center justify-center gap-2 px-6 text-center text-studio-ink-subtle'>
                    <span className='grid size-10 place-items-center rounded-lg bg-studio-hover text-studio-ink-subtle'>
                      <FileText className='size-5' aria-hidden='true' />
                    </span>
                    <p className='text-sm font-semibold text-studio-ink-muted'>
                      {t('scriptImport.emptyPreviewTitle')}
                    </p>
                  </div>
                ) : previewTab === 'visual' ? (
                  <div className='space-y-2.5'>
                    {parsedResult.blocks.map((block, idx) => {
                      if (block.type === 'page') {
                        return (
                          <div
                            key={idx}
                            className='flex items-center justify-between rounded-md bg-studio-ink px-3 py-1.5 text-xs font-bold tracking-wide text-studio-paper-pure'
                          >
                            <span>
                              {t('scriptImport.pageHeading', { number: block.pageNumber || '01' })}
                            </span>
                            <span className='font-normal text-studio-ink-subtle'>
                              {t('scriptImport.pageBreak')}
                            </span>
                          </div>
                        );
                      }

                      if (block.type === 'panel') {
                        return (
                          <div
                            key={idx}
                            className='rounded-r-md border-l-4 border-studio-accent bg-studio-accent-soft/70 px-3 py-2 text-xs'
                          >
                            <div className='flex flex-wrap items-center gap-2'>
                              <span className='font-bold text-studio-accent-text'>
                                {t('scriptImport.panelHeading', {
                                  number: block.panelNumber || '1.1',
                                })}
                              </span>
                              {block.cameraAngle && (
                                <span className='rounded bg-studio-accent-soft px-2 py-0.5 text-xs font-semibold text-studio-accent-text'>
                                  {block.cameraAngle}
                                </span>
                              )}
                            </div>
                            {block.description && (
                              <p className='mt-1 text-xs leading-relaxed text-studio-ink-muted'>
                                {block.description}
                              </p>
                            )}
                          </div>
                        );
                      }

                      if (block.type === 'dialogue') {
                        return (
                          <div
                            key={idx}
                            className='ml-3.5 space-y-1 rounded-md border border-studio-line-soft bg-studio-paper-pure px-3 py-2 text-xs'
                          >
                            <div className='flex flex-wrap items-center gap-1.5'>
                              <span
                                data-testid='dialogue-speaker'
                                className='inline-flex items-center gap-1.5 font-bold uppercase tracking-wide text-studio-ink'
                              >
                                <span className='size-1.5 rounded-full bg-studio-info' />
                                <span>
                                  {block.character || t('scriptImport.characterFallback')}
                                </span>
                              </span>
                              {block.parens && (
                                <span className='text-xs italic text-studio-ink-subtle'>
                                  ({block.parens})
                                </span>
                              )}
                            </div>
                            <p className='pl-3 leading-relaxed text-studio-ink'>
                              &ldquo;{block.content}&rdquo;
                            </p>
                          </div>
                        );
                      }

                      if (block.type === 'sfx') {
                        return (
                          <div
                            key={idx}
                            className='ml-3.5 inline-block rounded border border-studio-warning-line bg-studio-warning-soft px-2.5 py-1 text-xs font-bold tracking-wider text-studio-warning'
                          >
                            {t('scriptImport.sfxPrefix')}: {block.content}
                          </div>
                        );
                      }

                      if (block.type === 'caption') {
                        return (
                          <div
                            key={idx}
                            className='ml-3.5 rounded border border-studio-line bg-studio-hover/70 px-3 py-2 text-xs italic text-studio-ink-muted'
                          >
                            <strong className='font-bold not-italic text-studio-ink'>
                              {t('scriptImport.captionPrefix')}:
                            </strong>{' '}
                            {block.content}
                          </div>
                        );
                      }

                      return (
                        <div
                          key={idx}
                          className='ml-3.5 border-l-2 border-studio-line pl-2.5 text-xs leading-relaxed text-studio-ink-muted'
                        >
                          {block.content}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <pre className='whitespace-pre-wrap font-mono text-xs leading-relaxed text-studio-ink'>
                    {parsedResult.formattedScript}
                  </pre>
                )}
              </div>
            </CardBody>
          </Card>
        </div>
      </div>
    </Modal>
  );
};
