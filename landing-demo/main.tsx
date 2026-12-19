import React, { useState, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Search,
  BookOpen,
  PenTool,
  ArrowRight,
  Bookmark,
  X,
  ChevronDown,
  ChevronRight,
  Trophy,
  Flame,
  Library,
  Wallet,
  User,
  Compass,
  Check,
} from 'lucide-react';
import './style.css';

const covers = '/presets/covers/cover-B';
const feature = {
  title: 'Đốm Lửa Trường Sinh',
  genre: 'Tu tiên',
  chapter: 3,
  art: '/landing-demo/chapter-1.jpg',
  summary:
    'Lâm Dư tìm thấy ngọn lửa có thể cứu cả làng. Nhưng mỗi lần thắp đèn, cậu lại mất đi một ký ức mãi mãi.',
  reads: 18920,
};
const stories = [
  {
    title: 'Thám Tử Mèo Đen',
    genre: 'Bí ẩn',
    chapter: 12,
    art: covers + '2.png',
    summary:
      'Mỗi đêm, một lá thư không người gửi xuất hiện trước cửa nhà Minh. Dấu chân mèo trên phong bì dẫn cậu đến một căn nhà đã biến mất.',
    reads: 15430,
  },
  {
    title: 'Lá Thư Mùa Hạ',
    genre: 'Đời thường',
    chapter: 8,
    art: '/images/landing/journey-color.webp',
    summary:
      'Trở về thị trấn bên đường tàu, Hạ đi tìm người đã viết những lá thư chưa bao giờ được gửi cho mẹ mình.',
    reads: 13210,
  },
  {
    title: 'Điểm Quyết Định',
    genre: 'Thể thao',
    chapter: 24,
    art: covers + '3.png',
    summary:
      'Một trận đấu nữa là đội cầu lông của An sẽ bị giải tán. Để thắng, cô phải đánh đôi với đối thủ lớn nhất của mình.',
    reads: 12380,
  },
  {
    title: 'Bến Cảng Mù Sương',
    genre: 'Bí ẩn',
    chapter: 6,
    art: '/images/admin-profile-harbor.webp',
    summary:
      'Sau mười năm mất tích, con tàu của cha bất ngờ trở về bến. Trên boong chỉ còn chiếc đồng hồ đang chạy ngược.',
    reads: 14520,
  },
  {
    title: 'Robot Nhà Bên',
    genre: 'Viễn tưởng',
    chapter: 15,
    art: covers + '4.png',
    summary:
      'Cỗ máy nhỏ từ tương lai biết mọi điều về Linh, trừ lý do vì sao cô bé sẽ biến mất vào thứ Hai tuần tới.',
    reads: 9320,
  },
  {
    title: 'Hạn Chót Là Hôm Nay',
    genre: 'Đời thường',
    chapter: 9,
    art: covers + '1.png',
    summary:
      'Còn ba tiếng để nộp bản thảo đầu tay. Đúng lúc ấy, nhân vật chính nhảy khỏi trang giấy và đòi đổi kết truyện.',
    reads: 8240,
  },
  feature,
];
const preview = [
  [
    'Tro Tàn Thức Giấc',
    'Dưới rễ cây khô bên suối Vân Khê, Lâm Dư nhặt được một chiếc đèn đồng. Lửa vừa bén, một mạch nước đã rỉ ra giữa khe đá. Cậu cắn miếng bánh mận mẹ gói theo. Lạ thật, cậu chẳng còn nhớ vị bánh mận là thế nào.',
  ],
  [
    'Cánh Cửa Thanh Vân',
    '“Viết xuống đi, trước khi cậu quên.” A Dược đặt cuốn Sổ Tro vào tay Dư. Trước cửa bí cảnh, cả nhóm ngồi lại để ghi từng điều họ sợ mất nhất.',
  ],
  [
    'Một Người Phải Nhớ',
    'Đứng trước cửa đá, Dư nghe tiếng mẹ ru. Cậu biết lần thắp đèn này sẽ lấy đi điều gì. Cậu mở sổ, chép câu hát đầu tiên, rồi đưa cuốn sổ cho bạn.',
  ],
];
type Story = typeof feature;
const fold = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replaceAll('đ', 'd');
function App() {
  const [query, setQuery] = useState(''),
    [genre, setGenre] = useState(''),
    [mode, setMode] = useState('Mới cập nhật');
  const [saved, save] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('pf.preview.list') || '[]');
    } catch {
      return [];
    }
  });
  const [story, select] = useState(feature),
    [chapter, setChapter] = useState(-1);
  const modal = useRef<HTMLDialogElement>(null);
  function open(s: Story, index = -1) {
    select(s);
    setChapter(index);
    modal.current?.showModal();
    modal.current?.scrollTo(0, 0);
  }
  function toggle(s: Story) {
    const next = saved.includes(s.title) ? saved.filter((x) => x !== s.title) : [...saved, s.title];
    save(next);
    localStorage.setItem('pf.preview.list', JSON.stringify(next));
  }
  function jump(next: string) {
    setQuery('');
    setGenre('');
    setMode(next);
    document.getElementById('discover')?.scrollIntoView();
  }
  const genres = [...new Set(stories.map((s) => s.genre))];
  const ranking = mode === 'Xếp hạng';
  const results = stories.filter(
    (s) =>
      (mode !== 'Đọc sau' || saved.includes(s.title)) &&
      (!genre || genre === s.genre) &&
      fold(s.title + ' ' + s.summary).includes(fold(query.trim())),
  );
  if (ranking) results.sort((a, b) => b.reads - a.reads);
  const marked = saved.includes(story.title);
  return (
    <>
      <header>
        <div className='wrap bar'>
          <a className='brand' href='./landing-demo.html'>
            <svg width='32' height='32' viewBox='0 0 256 256' fill='currentColor'>
              <path d='M32 32H96V224H32Z M112 32H168A56 56 0 0 1 168 144H112Z' />
              <path fill='#ff742e' d='M112 160H224V224H112Z' />
            </svg>
            PanelForge
          </a>
          <nav>
            <button
              onClick={() => jump('Mới cập nhật')}
              className={!ranking && mode !== 'Đọc sau' ? 'active' : ''}
            >
              Khám phá
            </button>
            <button className={ranking ? 'active' : ''} onClick={() => jump('Xếp hạng')}>
              Xếp hạng
            </button>
            <a href='/catalog/pricing'>Bảng giá</a>
          </nav>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              document.getElementById('discover')?.scrollIntoView();
            }}
          >
            <Search />
            <input
              type='search'
              placeholder='Tìm truyện...'
              aria-label='Tìm truyện'
              value={query}
              onChange={(e) => {
                setMode('Mới cập nhật');
                setGenre('');
                setQuery(e.target.value);
              }}
            />
            {query && (
              <div className='matches'>
                {results.slice(0, 4).map((s) => (
                  <button
                    key={s.title}
                    onClick={() => {
                      setQuery('');
                      open(s);
                    }}
                    type='button'
                  >
                    {s.title}
                  </button>
                ))}
                {!results.length && 'Không tìm thấy truyện'}
              </div>
            )}
          </form>
          <button
            className={mode === 'Đọc sau' ? 'later active' : 'later'}
            aria-label='Đọc sau'
            onClick={() => jump('Đọc sau')}
          >
            <Bookmark fill={saved.length ? 'currentColor' : 'none'} />
          </button>
          <a href='/login'>Đăng nhập</a>
          <a className='btn primary small' href='/catalog/open-studio'>
            <PenTool />
            Mở Studio
          </a>
        </div>
      </header>
      <main>
        <section className='hero'>
          <img src='/landing-demo/hero.jpg' alt='Lâm Dư cầm đèn đồng giữa thung lũng Vân Khê' />
          <div className='wrap stage'>
            <div className='intro'>
              <div className='kicker'>Nền tảng truyện tranh Việt</div>
              <h1>
                Đọc truyện tranh.
                <br />
                <em>Làm truyện tranh.</em>
              </h1>
              <p>
                Khám phá truyện từ các tác giả Việt hoặc cùng nhóm của bạn sáng tác và xuất bản ngay
                trên PanelForge.
              </p>
              <div className='actions'>
                <button className='btn primary' onClick={() => jump('Mới cập nhật')}>
                  <BookOpen />
                  Khám phá truyện
                </button>
                <a className='btn' href='/catalog/open-studio'>
                  <PenTool />
                  Mở Studio
                </a>
              </div>
            </div>
            <div className='spot'>
              <button onClick={() => open(feature)}>
                <span>
                  <Flame />
                  Truyện tiêu điểm
                </span>
                <strong>{feature.title}</strong>
              </button>
              <button className='read' onClick={() => open(feature, 0)}>
                Đọc thử <ArrowRight />
              </button>
            </div>
          </div>
        </section>
        <section className='wrap shelf' id='discover'>
          <div className='toolbar'>
            <h2>{query ? 'Kết quả tìm kiếm' : mode}</h2>
            <div className='filters'>
              {genres.length > 1 && (
                <label>
                  <select
                    aria-label='Thể loại'
                    value={genre}
                    onChange={(e) => setGenre(e.target.value)}
                  >
                    <option value=''>Tất cả thể loại</option>
                    {genres.map((g) => (
                      <option key={g}>{g}</option>
                    ))}
                  </select>
                  <ChevronDown />
                </label>
              )}
              <button
                onClick={() =>
                  jump(mode === 'Mới cập nhật' && !query ? 'Tất cả truyện' : 'Mới cập nhật')
                }
              >
                {mode === 'Mới cập nhật' && !query ? 'Xem tất cả' : 'Mới cập nhật'}
                <ArrowRight />
              </button>
            </div>
          </div>
          <div className='grid'>
            {results
              .slice(0, mode === 'Mới cập nhật' && !query && !genre ? 6 : undefined)
              .map((s, i) => (
                <article key={s.title}>
                  <button onClick={() => open(s)}>
                    <div className='cover'>
                      <img src={s.art} alt={'Bìa ' + s.title} />
                      <span>{ranking ? '#' + (i + 1) : 'Ch. ' + s.chapter}</span>
                    </div>
                    <strong>{s.title}</strong>
                    <small>
                      {s.genre}
                      {ranking && ' · ' + s.reads.toLocaleString('vi-VN') + ' lượt đọc'}
                    </small>
                  </button>
                  <button
                    className='save'
                    aria-label={'Đọc sau · ' + s.title}
                    aria-pressed={saved.includes(s.title)}
                    onClick={() => toggle(s)}
                  >
                    <Bookmark fill={saved.includes(s.title) ? 'currentColor' : 'none'} />
                  </button>
                </article>
              ))}
          </div>
          {!results.length && (
            <p>
              {mode === 'Đọc sau' && !genre
                ? 'Bạn chưa lưu truyện nào. Chọn biểu tượng đánh dấu trên bìa để đọc sau.'
                : 'Không có truyện phù hợp.'}{' '}
              <button
                className={!ranking && mode !== 'Đọc sau' ? 'active' : ''}
                onClick={() => jump('Mới cập nhật')}
              >
                Xem truyện mới
              </button>
            </p>
          )}
        </section>
        <section className='wrap studio'>
          <div>
            <div className='kicker'>PanelForge Studio</div>
            <h2>Từ nét phác đến trang truyện</h2>
            <p>
              Viết kịch bản, phân công vẽ từng khung và duyệt bản thảo cùng nhóm trước khi đăng
              chương mới.
            </p>
            <a className='btn primary' href='/catalog/pricing'>
              Xem các gói Studio <ArrowRight />
            </a>
          </div>
          <div className='art'>
            {['sketch', 'ink', 'color'].map((x, i) => (
              <img
                key={x}
                alt={['Bản phác thảo', 'Bản đi nét', 'Tranh hoàn thiện'][i]}
                src={'/images/landing/journey-' + x + '.webp'}
              />
            ))}
          </div>
        </section>
      </main>
      <footer className='wrap'>
        PanelForge · Bản tham khảo với dữ liệu mẫu
        <a href='/'>
          Danh mục hiện tại <ArrowRight />
        </a>
      </footer>
      <div className='mobile'>
        <button
          className={!ranking && mode !== 'Đọc sau' ? 'active' : ''}
          onClick={() => jump('Mới cập nhật')}
        >
          <Compass />
          Truyện
        </button>
        <button className={ranking ? 'active' : ''} onClick={() => jump('Xếp hạng')}>
          <Trophy />
          Xếp hạng
        </button>
        <button className={mode === 'Đọc sau' ? 'active' : ''} onClick={() => jump('Đọc sau')}>
          <Library />
          Đọc sau
        </button>
        <a href='/catalog/wallet'>
          <Wallet />
          Ví
        </a>
        <a href='/catalog/profile'>
          <User />
          Hồ sơ
        </a>
      </div>
      <dialog
        ref={modal}
        aria-labelledby='story'
        onClick={(e) => {
          if (e.target === e.currentTarget) modal.current.close();
        }}
      >
        <div className='detail'>
          <button aria-label='Đóng' className='close' onClick={() => modal.current?.close()}>
            <X />
          </button>
          <img
            src={chapter < 0 ? story.art : '/landing-demo/chapter-' + (chapter + 1) + '.jpg'}
            alt={chapter < 0 ? story.title : preview[chapter][0]}
          />
          <small>
            {chapter < 0
              ? story.genre + ' · ' + story.chapter + ' chương'
              : 'Đọc thử · Chương ' + (chapter + 1)}
          </small>
          <h2 id='story'>{chapter < 0 ? story.title : preview[chapter][0]}</h2>
          <p>{chapter < 0 ? story.summary : preview[chapter][1]}</p>
          <div className='actions'>
            {story === feature && (
              <button
                className='btn primary'
                onClick={() =>
                  chapter === 2 ? modal.current?.close() : open(feature, chapter + 1)
                }
              >
                {chapter < 0 ? 'Đọc thử' : chapter === 2 ? 'Hoàn tất' : 'Chương tiếp'}
                <ChevronRight />
              </button>
            )}
            <button className='btn' onClick={() => toggle(story)}>
              {marked ? <Check /> : <Bookmark />}
              {marked ? 'Đã lưu' : 'Đọc sau'}
            </button>
          </div>
        </div>
      </dialog>
    </>
  );
}
createRoot(document.getElementById('root')!).render(<App />);
