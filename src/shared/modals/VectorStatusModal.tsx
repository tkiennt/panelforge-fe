import React from 'react';
import {
  Cpu,
  Sliders,
  ShieldCheck,
  CheckCircle2,
  RefreshCw,
  Layers,
} from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { Modal } from '@/shared/ui';

interface VectorStatusModalProps {
  isOpen: boolean;
  onClose: () => void;
  onShowToast: (title: string, desc: string) => void;
}

export const VectorStatusModal: React.FC<VectorStatusModalProps> = ({
  isOpen,
  onClose,
  onShowToast,
}) => {
  const { t } = useTranslation();
  if (!isOpen) return null;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      closeLabel={t('common.actions.close')}
      size='lg'
      title='Manga LoRA Engine v4.2 Status'
      footer={
        <div className='flex w-full items-center justify-between'>
          <button
            type='button'
            onClick={() => {
              onShowToast('Vector Re-indexed', 'Refreshed 1,248 LoRA embeddings across Chapter 5.');
              onClose();
            }}
            className='px-4 py-2 bg-[#171717] hover:bg-black text-white text-xs font-semibold rounded-lg shadow-xs transition-colors flex items-center gap-1.5 cursor-pointer'
          >
            <RefreshCw className='w-3.5 h-3.5' />
            <span>Re-calibrate Model Anchors</span>
          </button>
          <button
            type='button'
            onClick={onClose}
            className='px-3 py-2 bg-studio-paper-pure hover:bg-studio-paper border border-studio-line-soft text-studio-ink-muted text-xs font-semibold rounded-lg transition-colors cursor-pointer'
          >
            {t('common.actions.close')}
          </button>
        </div>
      }
    >
      <div className='space-y-4'>
          <div className='p-3.5 bg-[#F3E8FF]/40 rounded-xl border border-[#8B5CF6]/30 flex items-center justify-between'>
            <div>
              <div className='text-xs font-bold text-[#6D28D9] font-mono uppercase'>
                Active Checkpoint
              </div>
              <div className='text-sm font-bold text-studio-ink mt-0.5'>
                V-Rockstar-v4.2-safetensors
              </div>
            </div>
            <span className='px-2.5 py-0.5 rounded bg-[#10B981] text-white text-xs font-mono font-bold'>
              SYNCHRONIZED
            </span>
          </div>

          {/* Telemetry Metrics */}
          <div className='grid grid-cols-2 gap-3 text-xs font-mono'>
            <div className='p-3 bg-studio-paper-warm rounded-xl border border-studio-line-soft'>
              <span className='text-studio-ink-subtle block text-xs uppercase'>
                Continuity Vector Drift
              </span>
              <strong className='text-base text-studio-ink mt-0.5 block'>&lt; 0.04 σ</strong>
              <span className='text-xs text-[#059669] font-semibold'>Zero Anomaly</span>
            </div>

            <div className='p-3 bg-studio-paper-warm rounded-xl border border-studio-line-soft'>
              <span className='text-studio-ink-subtle block text-xs uppercase'>
                Prompt Inversion Latency
              </span>
              <strong className='text-base text-studio-ink mt-0.5 block'>1.18s / cut</strong>
              <span className='text-xs text-[#059669] font-semibold'>Sub-second ready</span>
            </div>

            <div className='p-3 bg-studio-paper-warm rounded-xl border border-studio-line-soft'>
              <span className='text-studio-ink-subtle block text-xs uppercase'>
                Model Anchors Enforced
              </span>
              <strong className='text-base text-studio-ink mt-0.5 block'>14 Characters</strong>
              <span className='text-xs text-studio-ink-muted'>Series Bible Locked</span>
            </div>

            <div className='p-3 bg-studio-paper-warm rounded-xl border border-studio-line-soft'>
              <span className='text-studio-ink-subtle block text-xs uppercase'>
                Screentone Density Spec
              </span>
              <strong className='text-base text-studio-ink mt-0.5 block'>600 DPI Dot Screen</strong>
              <span className='text-xs text-studio-ink-muted'>Moiré-free verified</span>
            </div>
          </div>

          {/* Model Anchors List */}
          <div>
            <div className='text-xs font-mono font-bold uppercase tracking-wider text-studio-ink-subtle mb-2'>
              Primary Character Anchors
            </div>
            <div className='space-y-1.5 text-xs'>
              <div className='p-2.5 bg-studio-paper-warm rounded-lg border border-studio-line-soft flex items-center justify-between font-mono'>
                <span className='text-studio-ink font-semibold'>Zor (Cybernetic Renegade)</span>
                <span className='text-[#6D28D9] font-bold'>Weight: 0.85 (99.4% Match)</span>
              </div>
              <div className='p-2.5 bg-studio-paper-warm rounded-lg border border-studio-line-soft flex items-center justify-between font-mono'>
                <span className='text-studio-ink font-semibold'>
                  Stanley &ldquo;Stan&rdquo; (Netrunner)
                </span>
                <span className='text-[#6D28D9] font-bold'>Weight: 0.75 (98.8% Match)</span>
              </div>
              <div className='p-2.5 bg-studio-paper-warm rounded-lg border border-studio-line-soft flex items-center justify-between font-mono'>
                <span className='text-studio-ink font-semibold'>Militech Titan-X Cyber-arm</span>
                <span className='text-[#6D28D9] font-bold'>Weight: 0.95 (99.7% Match)</span>
              </div>
            </div>
          </div>
      </div>
    </Modal>
  );
};
