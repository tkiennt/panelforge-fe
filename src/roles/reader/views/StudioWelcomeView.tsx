import React from 'react';
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { Button } from '@/shared/ui';
import { useTranslation } from '@/lib/i18n';
import teamArt from '@/roles/guest/landing/homepage/art/team.webp';
import { toStudioRoleId } from '../components/studioRoles';

/** Dữ liệu lời mời vừa nhận, truyền qua `location.state` từ trang Thông báo. */
export interface StudioWelcomeState {
  workspaceName: string;
  role: string;
  ownerName?: string;
}

const FIRST_STEP_KEYS = ['firstStep1', 'firstStep2', 'firstStep3'] as const;

/**
 * Màn chào sau khi độc giả nhận lời mời vào Studio: nói rõ vai trò và việc đầu tiên cần làm,
 * rồi mới mở khu Studio. Mở trực tiếp (không có state) thì sang danh sách Studio.
 */
export const StudioWelcomeView: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { workspaceId } = useParams<{ workspaceId: string }>();
  const state = useLocation().state as StudioWelcomeState | null;

  if (!workspaceId || !state?.workspaceName) return <Navigate to='/workspaces' replace />;

  const roleId = toStudioRoleId(state.role);
  const roleName = roleId ? t(`workspace.shelf.role.${roleId}`) : state.role;

  return (
    <main className='pf-page pf-reader-main pf-reader-frame flex-1'>
      <h1>{t('workspace.reader.welcome.title', { studio: state.workspaceName })}</h1>
      <p>
        {state.ownerName
          ? t('workspace.reader.welcome.subtitleWithOwner', {
              owner: state.ownerName,
              role: roleName,
            })
          : t('workspace.reader.welcome.subtitle', { role: roleName })}
      </p>

      <div className='pf-welcome'>
        <img src={teamArt} alt='' />
        <section aria-labelledby='welcome-steps'>
          <h2 id='welcome-steps'>{t('workspace.reader.welcome.stepsTitle')}</h2>
          {roleId ? (
            <ol className='pf-welcome-steps'>
              {FIRST_STEP_KEYS.map((key, i) => (
                <li key={key}>
                  <b aria-hidden='true'>{i + 1}</b>
                  {t(`workspace.reader.studioRoles.${roleId}.${key}`)}
                </li>
              ))}
            </ol>
          ) : (
            <p className='my-5'>{t('workspace.reader.welcome.genericStep')}</p>
          )}
          <Button
            variant='primary'
            trailingIcon={<ArrowRight />}
            onClick={() => navigate(`/workspaces/${workspaceId}`)}
          >
            {t('workspace.reader.welcome.enterStudio')}
          </Button>
        </section>
        <aside>
          <p>{t('workspace.reader.welcome.stillReaderDesc')}</p>
          <Link to='/catalog' className='pf-page-link'>
            {t('workspace.reader.welcome.backToCatalog')}
            <ArrowRight size={16} aria-hidden='true' />
          </Link>
        </aside>
      </div>
    </main>
  );
};
