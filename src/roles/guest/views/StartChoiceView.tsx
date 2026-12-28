import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, BookOpen, Building2, PenLine } from 'lucide-react';
import { Button } from '@/shared/ui';
import { useTranslation } from '@/lib/i18n';

/**
 * Plan 40 A+ (COL-20): màn chọn khởi đầu ngay sau khi đăng ký. Chỉ điều hướng, không lưu nghề.
 * Artist và Letterer vào Studio qua lời mời nên chỉ có dòng nhỏ dẫn tới Thông báo.
 */
export const StartChoiceView: React.FC<{ onStartWriting?: () => Promise<void> }> = ({
  onStartWriting,
}) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [starting, setStarting] = useState(false);

  const startWriting = async () => {
    if (!onStartWriting) return;
    setStarting(true);
    try {
      await onStartWriting();
    } finally {
      setStarting(false);
    }
  };

  const choices = [
    {
      key: 'write',
      icon: PenLine,
      action: (
        <Button
          variant='primary'
          trailingIcon={<ArrowRight />}
          loading={starting}
          onClick={startWriting}
        >
          {t('workspace.reader.start.write.action')}
        </Button>
      ),
    },
    {
      key: 'read',
      icon: BookOpen,
      action: (
        <Button onClick={() => navigate('/catalog')}>
          {t('workspace.reader.start.read.action')}
        </Button>
      ),
    },
    {
      key: 'studio',
      icon: Building2,
      action: (
        <Button onClick={() => navigate('/catalog/pricing')}>
          {t('workspace.reader.start.studio.action')}
        </Button>
      ),
    },
  ] as const;

  return (
    <main className='pf-page pf-reader-main pf-reader-frame flex-1'>
      <h1>{t('workspace.reader.start.title')}</h1>
      <p>{t('workspace.reader.start.subtitle')}</p>

      <ul className='mt-8 max-w-[68ch] border-t border-studio-line'>
        {choices.map(({ key, icon: Icon, action }) => (
          <li
            key={key}
            className='flex flex-wrap items-center gap-4 border-b border-studio-line-soft py-5'
          >
            <Icon className='w-4 h-4 shrink-0 text-studio-ink-muted' aria-hidden='true' />
            <div className='min-w-0 flex-1'>
              <h2 className='text-base font-semibold text-studio-ink'>
                {t(`workspace.reader.start.${key}.title`)}
              </h2>
              <p className='text-sm text-studio-ink-muted'>
                {t(`workspace.reader.start.${key}.desc`)}
              </p>
            </div>
            {action}
          </li>
        ))}
      </ul>

      <p className='mt-6 text-sm text-studio-ink-subtle'>
        {t('workspace.reader.start.invited')}{' '}
        <Link to='/catalog/notifications' className='pf-page-link'>
          {t('workspace.reader.start.viewInvitations')}
        </Link>
      </p>
    </main>
  );
};
