import type { ReactNode } from 'react';

import './reader-redesign.css';

interface ReaderStageProps {
  title: ReactNode;
  eyebrow?: ReactNode;
  description?: ReactNode;
  /** Nội dung bên phải dải navy (số dư, nút hành động). */
  actions?: ReactNode;
  /** Card trắng đè lên mép dưới dải navy. */
  children: ReactNode;
  className?: string;
}

/** Bố cục trang con của khu độc giả theo Redesign: dải navy có tiêu đề, card trắng đè lên. */
export const ReaderStage = ({
  title,
  eyebrow,
  description,
  actions,
  children,
  className,
}: ReaderStageProps) => (
  <main className={`pf-rd-subpage ${className ?? ''}`.trim()}>
    <div className='pf-rd-page'>
      <section className='pf-rd-stage pf-rd-stage-split'>
        <div className='pf-rd-stage-copy'>
          {eyebrow && <p className='pf-rd-stage-eyebrow'>{eyebrow}</p>}
          <h1 className='pf-rd-stage-title'>{title}</h1>
          {description && <p className='pf-rd-stage-sub'>{description}</p>}
        </div>
        {actions && <div className='pf-rd-stage-actions'>{actions}</div>}
      </section>
      <div className='pf-rd-card pf-rd-overlap pf-rd-stack'>{children}</div>
    </div>
  </main>
);
