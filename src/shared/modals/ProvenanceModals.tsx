import React from 'react';
import { X, History, Sparkles, User, FileDiff, Cpu, Lock } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { Modal } from '@/shared/ui';

interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const VersionHistoryModal: React.FC<ModalProps> = ({ isOpen, onClose }) => {
  if (!isOpen) return null;

  return (
    <Modal isOpen={isOpen} onClose={onClose} closeLabel='Close' size='lg' title='Version History'>
      <div className='w-full max-w-2xl bg-studio-paper-warm rounded-2xl shadow-2xl overflow-hidden animate-in slide-in-from-bottom-4 duration-300'>
        <div className='flex items-center justify-between p-5 border-b border-studio-line-soft bg-studio-paper-pure'>
          <div className='flex items-center gap-3 text-studio-ink'>
            <History className='w-5 h-5 text-studio-ink-subtle' />
            <h2 className='text-lg font-bold'>Version History</h2>
          </div>
          <button
            onClick={onClose}
            className='p-2 text-studio-ink-faint hover:text-studio-ink rounded-full hover:bg-[#F3F3F3] transition-colors'
          >
            <X className='w-5 h-5' />
          </button>
        </div>

        <div className='p-6 max-h-[60vh] overflow-y-auto custom-scrollbar space-y-4'>
          <div className='border-l-2 border-[#D4D4D4] ml-4 pl-6 relative space-y-6'>
            {/* V1.2 */}
            <div className='relative'>
              <div className='absolute w-3 h-3 bg-[#171717] rounded-full -left-[30px] top-1.5 border-2 border-[#FAF8F4]'></div>
              <div className='text-sm font-bold text-studio-ink'>v1.2 (Latest)</div>
              <div className='text-xs text-studio-ink-subtle mb-2'>Today at 10:45 AM</div>
              <div className='p-3 bg-studio-paper-pure border border-studio-line-soft rounded-lg'>
                <div className='flex items-center gap-2 mb-1'>
                  <User className='w-3.5 h-3.5 text-studio-ink-faint' />
                  <span className='text-xs font-semibold'>Tatsuki F. (Artist)</span>
                </div>
                <p className='text-sm text-studio-ink-muted'>
                  Updated the background shading and added screen tones.
                </p>
                <button className='mt-2 text-xs flex items-center gap-1 text-[#8B5CF6] hover:underline'>
                  <FileDiff className='w-3.5 h-3.5' /> View Changes
                </button>
              </div>
            </div>

            {/* V1.1 */}
            <div className='relative'>
              <div className='absolute w-3 h-3 bg-[#D4D4D4] rounded-full -left-[30px] top-1.5 border-2 border-[#FAF8F4]'></div>
              <div className='text-sm font-bold text-studio-ink'>v1.1</div>
              <div className='text-xs text-studio-ink-subtle mb-2'>Yesterday at 15:30 PM</div>
              <div className='p-3 bg-studio-paper-pure border border-studio-line-soft rounded-lg'>
                <div className='flex items-center gap-2 mb-1'>
                  <User className='w-3.5 h-3.5 text-studio-ink-faint' />
                  <span className='text-xs font-semibold'>Tatsuki F. (Artist)</span>
                </div>
                <p className='text-sm text-studio-ink-muted'>Initial rough sketch uploaded.</p>
              </div>
            </div>

            {/* V1.0 */}
            <div className='relative'>
              <div className='absolute w-3 h-3 bg-[#D4D4D4] rounded-full -left-[30px] top-1.5 border-2 border-[#FAF8F4]'></div>
              <div className='text-sm font-bold text-studio-ink'>v1.0 (Script Approved)</div>
              <div className='text-xs text-studio-ink-subtle mb-2'>Sep 18, 2026 at 09:00 AM</div>
              <div className='p-3 bg-studio-paper-pure border border-studio-line-soft rounded-lg'>
                <div className='flex items-center gap-2 mb-1'>
                  <User className='w-3.5 h-3.5 text-studio-ink-faint' />
                  <span className='text-xs font-semibold'>Kien N. (Writer)</span>
                </div>
                <p className='text-sm text-studio-ink-muted'>
                  Script finalization and hand-off to Artist.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </Modal>
  );
};

export const AIProvenanceModal: React.FC<ModalProps> = ({ isOpen, onClose }) => {
  const { t } = useTranslation();
  if (!isOpen) return null;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      closeLabel='Close'
      size='lg'
      title='AI Provenance & Accountability'
    >
      <div className='w-full max-w-2xl bg-studio-paper-warm rounded-2xl shadow-2xl overflow-hidden animate-in slide-in-from-bottom-4 duration-300'>
        <div className='flex items-center justify-between p-5 border-b border-studio-line-soft bg-studio-paper-pure'>
          <div className='flex items-center gap-3 text-studio-ink'>
            <Sparkles className='w-5 h-5 text-[#8B5CF6]' />
            <h2 className='text-lg font-bold'>AI Provenance & Accountability</h2>
          </div>
          <button
            onClick={onClose}
            className='p-2 text-studio-ink-faint hover:text-studio-ink rounded-full hover:bg-[#F3F3F3] transition-colors'
          >
            <X className='w-5 h-5' />
          </button>
        </div>

        <div className='p-6 max-h-[70vh] overflow-y-auto custom-scrollbar space-y-6'>
          <div className='bg-[#F5F3FF] border border-[#DDD6FE] rounded-xl p-4 flex gap-4'>
            <Cpu className='w-8 h-8 text-[#8B5CF6] shrink-0' />
            <div>
              <h3 className='font-bold text-studio-ink mb-1'>Google Gemini 1.5 Pro (Vertex AI)</h3>
              <p className='text-sm text-studio-ink-muted'>
                {t('common.modals.provenance.aiAssistedDesc')}
              </p>
              <div className='mt-3 flex gap-2'>
                <span className='px-2.5 py-1 bg-studio-paper-pure border border-[#DDD6FE] text-[#8B5CF6] text-xs font-semibold rounded'>
                  {t('common.modals.provenance.securityBadge')}
                </span>
                <span className='px-2.5 py-1 bg-studio-paper-pure border border-[#DDD6FE] text-[#8B5CF6] text-xs font-semibold rounded'>
                  {t('common.modals.provenance.trainingBadge')}
                </span>
              </div>
            </div>
          </div>

          <div className='space-y-4'>
            <h4 className='text-sm font-bold text-studio-ink border-b border-studio-line-soft pb-2'>
              AI Interactions on this Task
            </h4>

            <div className='bg-studio-paper-pure border border-studio-line-soft rounded-lg p-4'>
              <div className='flex items-center justify-between mb-3'>
                <span className='text-xs font-bold uppercase tracking-wider text-studio-ink-subtle'>
                  Interaction #1
                </span>
                <span className='text-xs text-studio-ink-faint'>Sep 18, 2026 - 09:12 AM</span>
              </div>
              <div className='space-y-3'>
                <div>
                  <div className='text-xs font-bold text-studio-ink-subtle uppercase mb-1'>
                    Input Prompt
                  </div>
                  <div className='text-sm font-mono bg-[#F3F3F3] p-2 rounded text-studio-ink'>
                    "Break down this script paragraph into 4 manga panels."
                  </div>
                </div>
                <div>
                  <div className='text-xs font-bold text-[#8B5CF6] uppercase mb-1'>
                    AI Output (Suggestion)
                  </div>
                  <div className='text-sm font-mono bg-[#F5F3FF] border border-[#DDD6FE] p-2 rounded text-[#555555]'>
                    Generated JSON structure with 4 panels, dialogue mapping, and character
                    positioning...
                  </div>
                </div>
                <div>
                  <div className='text-xs font-bold text-[#10B981] uppercase mb-1'>
                    Human Modification
                  </div>
                  <div className='text-sm font-mono bg-[#ECFCCB] border border-[#BEF264] p-2 rounded text-[#4D7C0F]'>
                    The writer accepted the suggestion but manually adjusted the camera angle on
                    Panel 3.
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className='flex items-center gap-2 p-3 bg-studio-paper-warm rounded-lg text-studio-ink-subtle text-xs'>
            <Lock className='w-4 h-4 shrink-0' />
            <p>{t('common.modals.provenance.auditFootnote')}</p>
          </div>
        </div>
      </div>
    </Modal>
  );
};
