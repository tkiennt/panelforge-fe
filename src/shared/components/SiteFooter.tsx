import { Link } from 'react-router-dom';
import { useTranslation } from '@/lib/i18n';
import './site-footer.css';

export const Brand = ({ label }: { label?: string }) => (
  <Link className='brand' aria-label={label} to='/'>
    <svg viewBox='0 0 256 256' fill='currentColor' aria-hidden='true'>
      <path d='M32 32H96V224H32Z M112 32H168A56 56 0 0 1 168 144H112Z' />
      <path className='brand-mark' d='M112 160H224V224H112Z' />
    </svg>
    PanelForge
  </Link>
);

interface FooterProps {
  signedIn: boolean;
  studioPath: string;
  onBackToStudio?: () => void;
}
export function SiteFooter({ signedIn, studioPath, onBackToStudio }: FooterProps) {
  const { t } = useTranslation('landing');
  return (
    <footer className='pf-site-footer'>
      <div className='wrap foot-top'>
        <div>
          <Brand />
          <p>{t('home.intro')}</p>
        </div>
        <div>
          <h3>{t('home.footRead')}</h3>
          <ul>
            <li>
              <Link to='/catalog'>{t('home.catalog')}</Link>
            </li>
            <li>
              <Link to='/catalog?tab=ranking'>{t('home.rank')}</Link>
            </li>
            <li>
              <Link to='/catalog/library'>{t('home.library')}</Link>
            </li>
          </ul>
        </div>
        <div>
          <h3>{t('home.footCreate')}</h3>
          <ul>
            <li>
              {onBackToStudio ? (
                <button type='button' onClick={onBackToStudio}>
                  {t('workspace.reader.layout.backToStudio')}
                </button>
              ) : (
                <Link to={studioPath}>{t('home.studio')}</Link>
              )}
            </li>
            <li>
              <Link to='/catalog/pricing'>{t('home.pricing')}</Link>
            </li>
          </ul>
        </div>
        <div>
          <h3>{t('home.footAccount')}</h3>
          <ul>
            {signedIn ? (
              <>
                <li>
                  <Link to='/catalog/profile'>{t('home.profile')}</Link>
                </li>
                <li>
                  <Link to='/catalog/wallet'>{t('home.wallet')}</Link>
                </li>
                <li>
                  <Link to='/catalog/notifications'>{t('home.notifications')}</Link>
                </li>
              </>
            ) : (
              <>
                <li>
                  <Link to='/login'>{t('nav.login')}</Link>
                </li>
                <li>
                  <Link to='/register'>{t('nav.register')}</Link>
                </li>
              </>
            )}
          </ul>
        </div>
      </div>
      <div className='wrap foot-end'>
        <span>© PanelForge {new Date().getFullYear()}</span>
        <Link to='/terms'>{t('home.terms')}</Link>
      </div>
      <div className='giant' data-act='rise' aria-hidden='true'>
        {[...'Panel'].map((letter) => (
          <span key={letter}>{letter}</span>
        ))}
      </div>
    </footer>
  );
}
