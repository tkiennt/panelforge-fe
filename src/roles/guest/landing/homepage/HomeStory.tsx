import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BatteryFull,
  Check,
  ChevronDown,
  ChevronLeft,
  Maximize,
  PenTool,
  SignalHigh,
  Star,
  Wifi,
} from 'lucide-react';
import { InkThreadPart } from './InkThread';
import { BrushButton, InkBrush, InkFrame } from './Ink';
import { useTranslation } from '@/lib/i18n';
import bible from './art/bible-character.webp';
import sketch from './art/page-sketch.webp';
import ink from './art/page-ink.webp';
import orange from './art/page-orange.webp';
import team from './art/team.webp';

/** Mốc tiến độ mà mỗi bước bắt đầu; home.css dùng cùng các mốc này. */
const STEP_AT = [0, 0.14, 0.32, 0.5, 0.64, 0.78];
const STEPS = ['sketch', 'ink', 'color', 'letter', 'review', 'publish'];
const ROLES = [
  'writer',
  'artist',
  'letterer',
  'editor',
  'producer',
  'publisher',
  'reader',
  'admin',
];
const FEATURES = {
  create: ['script', 'bible', 'aiScript', 'desk', 'split', 'aiImage'],
  letter: ['balloons', 'shorten', 'editions', 'machine'],
  manage: ['grid', 'lots', 'parallel', 'live'],
  review: ['gates', 'fourEyes', 'tickets', 'consistency', 'versions', 'provenance'],
  publish: ['price', 'schedule', 'export', 'preview', 'stats'],
  read: ['catalog', 'modes', 'library', 'wallet', 'mobile', 'admin'],
};
/** Lời thoại của truyện mẫu trong tranh, cố ý không đổi theo ngôn ngữ giao diện. */
const LINES = {
  vi: { name: 'Tiếng Việt', text: 'Thư phải đến trước khi trời tối!' },
  en: { name: 'English', text: 'This letter must arrive before dark!' },
  ja: { name: '日本語', text: '日が暮れる前に届けなきゃ！' },
};
const LANDED = 'Đến nơi rồi.';
const COMIC = 'Thư trước hoàng hôn';
const STARS = [0, 1, 2, 3, 4];
type Line = keyof typeof LINES;

/** Điện thoại đang mở trang đọc truyện; trang truyện (.sheet) thu vào đúng ô trống ở giữa. */
function Phone() {
  const { t } = useTranslation('landing');
  return (
    <div className='phone' aria-hidden='true'>
      <i className='keys' />
      <div className='screen'>
        <div className='phone-status'>
          <span>19:30</span>
          <span>
            <SignalHigh /> <Wifi /> <BatteryFull />
          </span>
        </div>
        <div className='phone-bar'>
          <ChevronLeft />
          <span>
            <b lang='vi'>{COMIC}</b>
            <small>
              {t('home.chapter', { count: 1 })} <ChevronDown />
            </small>
          </span>
          <Maximize />
        </div>
        <div className='phone-end'>
          <span>{t('workspace.reader.readerPage.rateTitle')}</span>
          <div className='stars'>
            {STARS.map((i) => (
              <Star key={i} style={{ '--i': i } as CSSProperties} />
            ))}
          </div>
          <span className='phone-next'>
            {t('home.phoneNext')} <ArrowRight />
          </span>
        </div>
      </div>
    </div>
  );
}

function Forge() {
  const { t } = useTranslation('landing');
  const act = useRef<HTMLElement>(null);
  const [step, setStep] = useState(STEPS.length - 1);
  useEffect(() => {
    const el = act.current;
    if (!el) return;
    const onAct = (event: Event) => {
      const p = (event as CustomEvent<number>).detail;
      setStep(STEP_AT.filter((at) => p >= at).length - 1);
    };
    el.addEventListener('act', onAct);
    return () => el.removeEventListener('act', onAct);
  }, []);
  const jump = (index: number) => {
    const el = act.current;
    if (!el) return;
    const p = index === 0 ? 0.02 : (STEP_AT[index + 1] ?? 1) - 0.015;
    const top = el.getBoundingClientRect().top + window.scrollY;
    window.scrollTo({ top: top + p * (el.offsetHeight - window.innerHeight), behavior: 'smooth' });
  };
  return (
    <section className='forge' data-act='pin' ref={act}>
      <div className='forge-stage'>
        <InkThreadPart part='forge' />
        <div className='wrap forge-grid'>
          <div className='forge-copy'>
            <h2>{t('home.studioTitle')}</h2>
            <ol>
              {STEPS.map((key, i) => (
                <li key={key} className={i === step ? 'on' : i < step ? 'done' : ''}>
                  <button
                    type='button'
                    aria-current={i === step ? 'step' : undefined}
                    onClick={() => jump(i)}
                  >
                    {t(`home.steps.${key}.name`)}
                    <small>{t(`home.steps.${key}.who`)}</small>
                  </button>
                  <p>{t(`home.steps.${key}.body`)}</p>
                </li>
              ))}
            </ol>
          </div>
          <div className='forge-art'>
            <Phone />
            <div className='sheet'>
              <img src={sketch} alt={t('home.pageAlt')} loading='lazy' />
              <img className='ink' src={ink} alt='' loading='lazy' />
              <img className='tone' src={orange} alt='' loading='lazy' />
              <span className='balloon one' lang='vi'>
                {LINES.vi.text}
              </span>
              <span className='balloon two' lang='vi'>
                {LANDED}
              </span>
              <span className='stamp'>
                <Check /> {t('home.approved')}
              </span>
            </div>
            <div className='glass' aria-hidden='true' />
          </div>
        </div>
      </div>
    </section>
  );
}

function Languages() {
  const { t } = useTranslation('landing');
  const [line, setLine] = useState<Line>('vi');
  return (
    <section className='wrap langs'>
      <div className='langs-copy'>
        <h2>{t('home.langTitle')}</h2>
        <p>{t('home.langBody')}</p>
        <div className='langs-pick' role='group' aria-label={t('home.langTitle')}>
          {(Object.keys(LINES) as Line[]).map((code) => (
            <button
              key={code}
              type='button'
              lang={code}
              aria-pressed={line === code}
              onClick={() => setLine(code)}
            >
              {line === code ? <InkBrush /> : <InkFrame />}
              {LINES[code].name}
            </button>
          ))}
        </div>
      </div>
      <div className='langs-panel'>
        <img src={orange} alt={t('home.panelAlt')} loading='lazy' />
        <span className='balloon' lang={line} aria-live='polite'>
          {LINES[line].text}
        </span>
      </div>
    </section>
  );
}

export function HomeStory({ studioPath }: { studioPath: string }) {
  const { t } = useTranslation('landing');
  return (
    <>
      <section className='wrap world'>
        <figure>
          <img src={bible} alt={t('home.bibleAlt')} width={1500} height={1000} loading='lazy' />
          <figcaption>{t('home.bibleCaption')}</figcaption>
        </figure>
        <div className='world-copy'>
          <h2>{t('home.worldTitle')}</h2>
          <div>
            <h3>{t('home.world.script.name')}</h3>
            <p>{t('home.world.script.body')}</p>
            <blockquote>
              <b>{t('home.scriptHead')}</b>
              {t('home.scriptScene')}
              <q lang='vi'>{LINES.vi.text}</q>
            </blockquote>
          </div>
          <div>
            <h3>{t('home.world.ai.name')}</h3>
            <p>{t('home.world.ai.body')}</p>
          </div>
          <div>
            <h3>{t('home.world.bible.name')}</h3>
            <p>{t('home.world.bible.body')}</p>
          </div>
        </div>
      </section>

      <Forge />

      <section className='team' data-act='flow'>
        <img src={team} alt={t('home.teamAlt')} width={1672} height={941} loading='lazy' />
        <div className='wrap'>
          <h2>{t('home.teamTitle')}</h2>
          <dl>
            {ROLES.map((role) => (
              <div key={role}>
                <dt>{t(`home.roles.${role}.name`)}</dt>
                <dd>{t(`home.roles.${role}.body`)}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <Languages />

      <section className='index'>
        <div className='wrap'>
          <h2>{t('home.indexTitle')}</h2>
          <div className='index-groups'>
            {Object.entries(FEATURES).map(([group, items]) => (
              <div key={group}>
                <h3>{t(`home.features.${group}.title`)}</h3>
                <ul>
                  {items.map((item) => (
                    <li key={item}>{t(`home.features.${group}.${item}`)}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className='wrap close'>
        <h2>{t('home.closeTitle')}</h2>
        <p>{t('home.closeBody')}</p>
        <div className='actions'>
          <BrushButton tone='flame' to={studioPath}>
            <PenTool />
            {t('home.studio')}
          </BrushButton>
          <BrushButton tone='framed' to='/catalog/pricing'>
            {t('home.plans')} <ArrowRight />
          </BrushButton>
        </div>
      </section>
    </>
  );
}
