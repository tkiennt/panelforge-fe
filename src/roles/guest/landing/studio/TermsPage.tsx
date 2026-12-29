import { useEffect, useMemo, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import './terms-page.css';

/** Thứ tự mục và số đoạn của từng mục; nội dung ở landing.portal.terms.sections.* (vi/en). */
const SECTIONS = [
  ['service', 2],
  ['account', 2],
  ['chapters', 3],
  ['wallet', 3],
  ['unlock', 2],
  ['studio', 4],
  ['content', 4],
  ['refund', 2],
  ['copyright', 3],
  ['deletion', 2],
  ['changes', 1],
] as const;

const UPDATED_AT = new Date(2026, 10, 30);

/** Mục đang đọc: mục cuối cùng có tiêu đề đã lên tới 1/3 trên của màn hình. */
function useActiveSection() {
  const [active, setActive] = useState<string>(SECTIONS[0][0]);
  useEffect(() => {
    const update = () => {
      const line = window.innerHeight / 3;
      const atEnd =
        window.scrollY > 0 &&
        window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
      const passed = SECTIONS.filter(([key]) => {
        const el = document.getElementById(`terms-${key}`);
        return el && el.getBoundingClientRect().top <= line;
      });
      setActive((atEnd ? SECTIONS : passed).at(-1)?.[0] ?? SECTIONS[0][0]);
    };
    update();
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, []);
  return active;
}

/** Trang Điều khoản sử dụng công khai (/terms), soạn theo đúng những gì Ví, mở khóa chương và gói Studio đang làm. */
export function TermsPage() {
  const { t, lang } = useTranslation('landing');
  const active = useActiveSection();
  const updated = useMemo(
    () => new Intl.DateTimeFormat(lang, { dateStyle: 'long' }).format(UPDATED_AT),
    [lang],
  );

  useEffect(() => {
    const previous = document.title;
    document.title = t('portal.terms.metaTitle');
    return () => {
      document.title = previous;
    };
  }, [t]);

  // Vào từ chân trang khác thì về đầu trang; mở thẳng /terms#terms-… thì tới đúng mục (trang tải lười nên trình duyệt không tự cuộn).
  useEffect(() => {
    const section = document.getElementById(window.location.hash.slice(1));
    if (section) section.scrollIntoView();
    else window.scrollTo(0, 0);
  }, []);

  const contents = (
    <ol>
      {SECTIONS.map(([key], i) => (
        <li key={key}>
          <a
            href={`#terms-${key}`}
            aria-current={active === key ? 'location' : undefined}
            onClick={(e) => e.currentTarget.closest('details')?.removeAttribute('open')}
          >
            <span aria-hidden='true'>{i + 1}</span>
            {t(`portal.terms.sections.${key}.title`)}
          </a>
        </li>
      ))}
    </ol>
  );

  return (
    <main className='pf-terms pf-reader-frame'>
      <header>
        <h1>
          <span>{t('portal.terms.title')}</span>
        </h1>
        <p className='terms-intro'>{t('portal.terms.intro')}</p>
        <p className='terms-date'>{t('portal.terms.updated', { date: updated })}</p>
      </header>

      <div className='terms-body'>
        <nav className='terms-side' aria-label={t('portal.terms.tocTitle')}>
          <h2>{t('portal.terms.tocTitle')}</h2>
          {contents}
        </nav>
        <details className='terms-fold'>
          <summary>
            {t('portal.terms.tocTitle')}
            <ChevronDown aria-hidden='true' />
          </summary>
          <nav aria-label={t('portal.terms.tocTitle')}>{contents}</nav>
        </details>

        <article>
          {SECTIONS.map(([key, count], i) => (
            <section key={key} id={`terms-${key}`} aria-labelledby={`terms-${key}-title`}>
              <span className='terms-number' aria-hidden='true'>
                {i + 1}
              </span>
              <div>
                <h2 id={`terms-${key}-title`}>{t(`portal.terms.sections.${key}.title`)}</h2>
                {Array.from({ length: count }, (_, p) => (
                  <p key={p}>{t(`portal.terms.sections.${key}.p${p + 1}`)}</p>
                ))}
              </div>
            </section>
          ))}
        </article>
      </div>
    </main>
  );
}
