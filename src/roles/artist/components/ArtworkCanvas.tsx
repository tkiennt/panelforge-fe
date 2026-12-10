import React, { useState } from 'react';
import { useTranslation } from '@/lib/i18n';
import {
  Image as ImageIcon,
  UploadCloud,
  Layers,
  ShieldCheck,
  Download,
  Trash2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';

interface ArtworkCanvasProps {
  isReadOnly?: boolean;
  initialImageUrl?: string;
}

export const ArtworkCanvas: React.FC<ArtworkCanvasProps> = ({ isReadOnly, initialImageUrl }) => {
  const { t } = useTranslation('artist');
  const [fileInfo, setFileInfo] = useState<{
    name: string;
    size: string;
    previewUrl?: string;
  } | null>(
    initialImageUrl
      ? {
          name: initialImageUrl.split('/').pop() || 'Artwork.png',
          size: t('artworkCanvas.serverSize'),
          previewUrl: initialImageUrl,
        }
      : null,
  );
  const [scale, setScale] = useState(1);
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  const handleDragOver = (e: React.DragEvent) => e.preventDefault();
  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    if (!isReadOnly && e.dataTransfer.files.length > 0) {
      const file = e.dataTransfer.files[0];
      setFileInfo({
        name: file.name,
        size: `${(file.size / (1024 * 1024)).toFixed(2)} MB`,
        previewUrl: URL.createObjectURL(file),
      });
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const file = e.target.files[0];
      setFileInfo({
        name: file.name,
        size: `${(file.size / (1024 * 1024)).toFixed(2)} MB`,
        previewUrl: URL.createObjectURL(file),
      });
    }
  };

  return (
    <div className='flex-1 flex flex-col md:flex-row bg-studio-paper-warm overflow-hidden'>
      {/* Left Panel: Canvas Area */}
      <div className='flex-1 flex flex-col p-6 overflow-hidden'>
        <div className='flex items-center justify-between mb-4'>
          <h3 className='font-display font-bold text-xl text-studio-ink flex items-center gap-2'>
            <ImageIcon className='w-5 h-5 text-blue-500' />
            {t('artworkCanvas.title')}
          </h3>
          <div className='flex items-center gap-3'>
            {isReadOnly && (
              <span className='px-2 py-1 bg-studio-hover text-studio-ink-subtle text-xs font-bold rounded uppercase'>
                Read-Only
              </span>
            )}
            <div className='flex bg-studio-paper-pure border border-studio-line-soft rounded p-1'>
              <button
                type='button'
                onClick={() => setScale((s) => Math.max(0.5, s - 0.25))}
                className='p-1 hover:bg-studio-hover rounded'
              >
                <ZoomOut className='w-4 h-4 text-studio-ink-muted' />
              </button>
              <span className='text-xs font-mono px-2 py-1 flex items-center'>
                {Math.round(scale * 100)}%
              </span>
              <button
                type='button'
                onClick={() => setScale((s) => Math.min(3, s + 0.25))}
                className='p-1 hover:bg-studio-hover rounded'
              >
                <ZoomIn className='w-4 h-4 text-studio-ink-muted' />
              </button>
            </div>
          </div>
        </div>

        <input
          ref={fileInputRef}
          type='file'
          accept='image/png,image/jpeg,image/webp'
          className='hidden'
          onChange={handleFileChange}
        />

        <div
          className={`flex-1 relative border-2 border-dashed ${fileInfo ? 'border-transparent bg-studio-track shadow-inner' : 'border-studio-line bg-studio-paper-pure hover:border-blue-500 hover:bg-blue-50 transition-colors cursor-pointer'} rounded-xl overflow-auto flex items-center justify-center`}
          onDragOver={handleDragOver}
          onDrop={handleDrop}
          onClick={() => {
            if (!fileInfo && !isReadOnly) fileInputRef.current?.click();
          }}
        >
          {!fileInfo ? (
            <div className='flex flex-col items-center justify-center text-studio-ink-faint p-6 text-center'>
              <div className='w-16 h-16 bg-studio-hover rounded-full flex items-center justify-center mb-4'>
                <UploadCloud className='w-8 h-8 text-studio-ink-muted' />
              </div>
              <p className='font-bold text-studio-ink text-lg mb-1'>
                {isReadOnly ? t('artworkCanvas.emptyReadOnly') : t('artworkCanvas.dropHere')}
              </p>
              {!isReadOnly && <p className='text-sm'>{t('artworkCanvas.orClickToSelect')}</p>}
              <p className='text-xs font-mono mt-4 border border-studio-line-soft px-2 py-1 rounded bg-studio-paper-pure'>
                {t('artworkCanvas.fileFormatsLimit')}
              </p>
            </div>
          ) : (
            <div
              className='relative'
              style={{ transform: `scale(${scale})`, transition: 'transform 0.2s ease-out' }}
            >
              <div className='pf-paper-light w-[600px] h-[800px] bg-studio-paper-pure shadow-2xl flex flex-col items-center justify-center border border-studio-line-soft overflow-hidden'>
                {fileInfo.previewUrl ? (
                  <img
                    src={fileInfo.previewUrl}
                    alt={fileInfo.name}
                    className='w-full h-full object-contain'
                  />
                ) : (
                  <>
                    <ImageIcon className='w-24 h-24 text-studio-ink-faint mb-4' />
                    <span className='font-mono text-studio-ink-subtle'>{fileInfo.name}</span>
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Right Panel: Tools & Layers */}
      <div className='w-full md:w-[280px] shrink-0 bg-studio-paper-pure border-l border-studio-line-soft flex flex-col'>
        <div className='p-4 border-b border-studio-line-soft flex items-center gap-2'>
          <Layers className='w-4 h-4 text-blue-500' />
          <h4 className='font-bold text-sm uppercase tracking-wider text-studio-ink'>
            {t('artworkCanvas.artworkInfo')}
          </h4>
        </div>

        {fileInfo ? (
          <div className='p-4 space-y-6'>
            <div>
              <h5 className='text-xs font-bold text-studio-ink-subtle uppercase mb-2'>
                {t('artworkCanvas.fileDetails')}
              </h5>
              <div className='bg-studio-paper-warm rounded-lg p-3 space-y-2 text-xs font-mono text-studio-ink-muted'>
                <div className='flex justify-between'>
                  <span className='text-studio-ink-subtle'>{t('artworkCanvas.fileName')}</span>
                  <span className='font-bold text-studio-ink truncate max-w-[140px]'>
                    {fileInfo.name}
                  </span>
                </div>
                <div className='flex justify-between'>
                  <span className='text-studio-ink-subtle'>{t('artworkCanvas.fileSize')}</span>
                  <span className='font-bold text-studio-ink'>{fileInfo.size}</span>
                </div>
              </div>
            </div>

            <div className='pt-4 border-t border-studio-line-soft flex gap-2'>
              {!isReadOnly && (
                <button
                  type='button'
                  onClick={() => setFileInfo(null)}
                  className='w-full py-2 flex items-center justify-center gap-1.5 bg-rose-50 hover:bg-rose-100 text-rose-600 rounded text-xs font-bold transition-colors cursor-pointer'
                  title={t('artworkCanvas.removeTitle')}
                >
                  <Trash2 className='w-3.5 h-3.5' /> {t('artworkCanvas.removeButton')}
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className='p-4 text-center text-sm text-studio-ink-faint'>
            {t('artworkCanvas.noFileUploaded')}
          </div>
        )}
      </div>
    </div>
  );
};
