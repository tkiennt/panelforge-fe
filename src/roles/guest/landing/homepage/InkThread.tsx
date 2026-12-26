import { useLayoutEffect, useRef } from 'react';
import { useTranslation } from '@/lib/i18n';

/** x, y và hướng đi của nét tại điểm đó (độ): 0 sang phải, 90 xuống, 180 sang trái. */
type Knot = readonly [x: number, y: number, heading: number];
type Drawn = { path: SVGPathElement; length: number; keys: number[] };

const STEPS = 160;
const clamp = (n: number) => Math.min(1, Math.max(0, n));

/** Đường cong mượt qua các điểm: hai tay nắm ở mỗi điểm luôn thẳng hàng nên nét không gãy góc. */
function through(knots: Knot[]) {
  return knots
    .map(([x, y, heading], i) => {
      if (!i) return `M${x} ${y}`;
      const [px, py, before] = knots[i - 1];
      const reach = Math.hypot(x - px, y - py) * 0.42;
      const [a, b] = [(before * Math.PI) / 180, (heading * Math.PI) / 180];
      return `C${px + Math.cos(a) * reach} ${py + Math.sin(a) * reach} ${x - Math.cos(b) * reach} ${y - Math.sin(b) * reach} ${x} ${y}`;
    })
    .join('');
}

/** Khung chữ thật của dòng cuối, vì tiêu đề là khối rộng hết cột và có thể xuống dòng. */
function lastLine(el: Element) {
  const range = document.createRange();
  range.selectNodeContents(el);
  return [...range.getClientRects()].at(-1) ?? el.getBoundingClientRect();
}

/** Đoạn nét nằm trong một cảnh ghim, để đứng yên cùng cảnh đó khi cuộn. */
export function InkThreadPart({ part }: { part: 'tail' | 'forge' }) {
  return (
    <svg className='ink-thread' data-thread={part} fill='none' aria-hidden='true'>
      <path />
      {part === 'forge' && <path />}
    </svg>
  );
}

/**
 * Nét mực nối tiếp nét ở Hero, đi hết trang chủ: qua lề và khe trống, gạch chân tiêu đề,
 * luồn sau tranh, dừng ở nút cuối. Đường đi tính theo vị trí thật nên tự đổi theo màn hình.
 */
export function InkThread({ ready }: { ready: unknown }) {
  const { lang } = useTranslation('landing');
  const svg = useRef<SVGSVGElement>(null);

  useLayoutEffect(() => {
    const main = svg.current!.parentElement!;
    const find = <T extends Element = HTMLElement>(css: string) => main.querySelector<T>(css)!;
    const [first, second, third] = svg.current!.querySelectorAll('path');
    const tail = find<SVGPathElement>('[data-thread=tail] path');
    const [feed, exit] = main.querySelectorAll<SVGPathElement>('[data-thread=forge] path');
    // jsdom và trình duyệt không đo được đường thì bỏ nét trang trí này.
    if (!tail.getTotalLength || typeof ResizeObserver === 'undefined') return;
    const motion = window.matchMedia('(prefers-reduced-motion: no-preference)');
    let drawn: Record<'tail' | 'first' | 'feed' | 'exit' | 'second' | 'third', Drawn>;
    let heroEnd = 0;
    let forgeEnd = 0;
    let frame = 0;

    const draw = (path: SVGPathElement, knots: Knot[], offset = 0): Drawn => {
      path.setAttribute('d', through(knots));
      const length = path.getTotalLength();
      path.style.strokeDasharray = `${length} ${length}`;
      // Mốc cuộn của từng đoạn: theo chiều dọc, riêng đoạn đi ngang cũng tốn một quãng cuộn.
      const keys: number[] = [];
      for (let i = 0; i <= STEPS; i++) {
        const y = path.getPointAtLength((length * i) / STEPS).y + offset;
        keys.push(i ? Math.max(y, keys[i - 1] + (length / STEPS) * 0.3) : y);
      }
      return { path, length, keys };
    };
    const show = ({ path, length }: Drawn, done: number) => {
      path.style.strokeDashoffset = String(length * (1 - done));
      path.style.visibility = done > 0 ? 'visible' : 'hidden';
    };
    const showTo = (line: Drawn, tip: number) => {
      const { keys } = line;
      const i = keys.findIndex((key) => key > tip);
      if (i <= 0) return show(line, i < 0 ? 1 : 0);
      show(line, (i - 1 + (tip - keys[i - 1]) / (keys[i] - keys[i - 1])) / STEPS);
    };

    const paint = () => {
      frame = 0;
      if (!motion.matches) {
        for (const line of Object.values(drawn)) show(line, line === drawn.tail ? 0 : 1);
        return;
      }
      const vh = window.innerHeight;
      const bottom = vh - main.getBoundingClientRect().top;
      // Đầu nét ở mép dưới màn hình lúc rời cảnh ghim, rồi dâng dần lên 72% chiều cao.
      const tipFrom = (start: number) => bottom - vh * 0.28 * clamp((bottom - start) / (vh * 0.8));
      const pinned = (el: HTMLElement) =>
        (bottom - vh - el.offsetTop) / Math.max(el.offsetHeight - vh, 1);
      show(drawn.tail, clamp((pinned(find('.hero')) - 0.62) / 0.38));
      showTo(drawn.first, tipFrom(heroEnd));
      showTo(drawn.feed, tipFrom(heroEnd));
      show(drawn.exit, clamp((pinned(find('.forge')) - 0.84) / 0.16));
      showTo(drawn.second, tipFrom(forgeEnd));
      showTo(drawn.third, tipFrom(forgeEnd));
    };

    const layout = () => {
      const origin = main.getBoundingClientRect();
      const box = (target: Element | DOMRect) => {
        const r = target instanceof Element ? target.getBoundingClientRect() : target;
        const [left, top] = [r.left - origin.left, r.top - origin.top];
        const [right, bottom] = [left + r.width, top + r.height];
        return { left, top, right, bottom, x: left + r.width / 2, y: top + r.height / 2 };
      };
      const W = origin.width;
      const hero = box(find('.hero'));
      const shelf = box(find('.shelf'));
      const world = box(find('.world'));
      const forge = box(find('.forge'));
      const team = box(find('.team > img'));
      const crew = box(find('.team'));
      const langs = box(find('.langs'));
      const panel = box(find('.langs-panel'));
      const index = box(find('.index'));
      const action = box(find('.close .actions > *'));
      const latest = box(lastLine(find('.shelf h2 span')));
      const people = box(lastLine(find('.team h2')));
      const next = box(lastLine(find('.close h2')));
      heroEnd = hero.bottom;
      forgeEnd = forge.bottom;

      const edge = shelf.left;
      const gutter = edge * 0.48;
      const stroke = W < 700 ? 5 : 7;
      // Lề hẹp thì đi gần thẳng để nét không chạm chữ.
      const sway = Math.min(6, edge / 12);
      const phone = W <= 860;
      // Gạch chân một tiêu đề từ phải sang trái rồi vòng xuống lề trái.
      const underline = (line: typeof latest, y: number): Knot[] => [
        [line.right + edge * 0.15, y - 3, 176],
        [line.left, y + 3, 180],
        [gutter, y + edge * 0.75, 90 + sway],
      ];

      // Trong Hero: từ mép trái luồn sau trang truyện, vòng sang phải rồi xuống đáy cảnh.
      const heroStage = find('.hero-stage');
      const heroFrame = find('.hero-frame');
      const pageHalf = Math.min(W * 0.82, heroFrame.clientHeight * 0.56) / 2;
      const middle = heroFrame.offsetTop + heroFrame.clientHeight / 2;
      const stageH = heroStage.offsetHeight;
      const turn = W / 2 + pageHalf + Math.min(W * 0.13, (W / 2 - pageHalf) * 0.55);
      // Rơi xuống bên phải tiêu đề "Mới cập nhật" để không cắt ngang chữ.
      const drop = Math.min(W - gutter * 2, Math.max(W * 0.57, latest.right + W * 0.1));
      const fall = phone ? 95 : 115;

      // Trong cảnh ghim: nét chảy vào trang truyện, cuối cảnh chui ra sau điện thoại.
      const art = find('.forge-art');
      const forgeStage = find('.forge-stage');
      const artX = art.offsetLeft + art.offsetWidth / 2;
      const artY = art.offsetTop + art.offsetHeight / 2;
      const sheetHalf = art.offsetHeight * 0.4;
      const feedX = phone
        ? gutter
        : (find('.forge-copy').offsetLeft +
            find('.forge-copy').offsetWidth +
            Math.max(art.offsetLeft, artX - sheetHalf)) /
          2;
      const room = W - artX - art.offsetHeight * 0.25;
      const balloon = team.left + (team.right - team.left) * 0.54;

      const figure = box(find('.world figure'));
      const copy = box(find('.world-copy'));
      const lane = (figure.right + copy.left) / 2;
      const band = (shelf.bottom + Math.min(figure.top, world.top)) / 2 - (phone ? 0 : 45);
      const toForge: Knot[] = phone
        ? [[gutter, (shelf.bottom + forge.top) / 2, 90 - sway]]
        : [
            [gutter, band - 60, 90],
            [(gutter + lane) / 2, band, 2],
            [lane, band + 90, 90],
            [lane, world.bottom - (world.bottom - copy.bottom) / 2 - 90, 90],
          ];
      // Tắt chuyển động: Hero đứng yên, nét chui ra từ tờ truyện ở góc phải.
      const start: Knot = motion.matches ? [drop, hero.bottom, fall] : [W * 0.94, hero.bottom, 175];

      const far = W - gutter;
      const fromPanel: Knot[] = phone
        ? [
            [gutter, langs.top, 90],
            [panel.left + 30, panel.y, 40],
            [far, panel.bottom + 40, 90],
          ]
        : [
            [gutter, langs.top - 20, 90],
            [(gutter + panel.x) / 2, (langs.top + panel.top) / 2, 4],
            [panel.x, panel.top + 60, 70],
            [panel.x + 80, panel.bottom - 40, 70],
            [far, index.top + 60, 90],
          ];

      drawn = {
        tail: draw(tail, [
          [-20, middle + stageH * 0.16, -28],
          [W / 2, middle - stageH * 0.08, 0],
          [turn, middle + stageH * 0.1, 92],
          [drop, stageH, fall],
        ]),
        first: draw(first, [
          start,
          ...underline(latest, latest.bottom + 4),
          ...toForge,
          [feedX, forge.top, 90],
        ]),
        feed: draw(
          feed,
          [
            [feedX, 0, 90],
            [phone ? feedX : feedX - 14, artY - sheetHalf * 0.5, 90],
            [artX, artY + 40, 20],
          ],
          forge.top,
        ),
        exit: draw(exit, [
          [artX, artY, 0],
          [artX + art.offsetHeight * 0.25 + room * 0.5, artY + art.offsetHeight * 0.2, 90],
          [balloon, forgeStage.offsetHeight, 120],
        ]),
        second: draw(second, [
          [balloon, forge.bottom, 120],
          [balloon, team.top + (team.bottom - team.top) * 0.008, 80],
        ]),
        third: draw(third, [
          // Bắt đầu bên phải tiêu đề để không cắt ngang chữ.
          [Math.min(far, people.right + W * 0.08), team.bottom - 6, 80],
          ...underline(people, people.bottom + 4),
          [gutter, (people.bottom + crew.bottom) / 2, 90 - sway],
          ...fromPanel,
          [far, (index.top + index.bottom) / 2, 90 + sway],
          [far, (index.bottom + next.top) / 2, 90],
          ...underline(next, next.bottom + 6),
          // Lề điện thoại hẹp: xuống sát nút mới rẽ để nét không lọt khỏi màn hình.
          ...(phone ? [[gutter, action.y - edge * 0.5, 90] as const] : []),
          [action.left - 2, action.y, 0],
        ]),
      };
      for (const { path } of Object.values(drawn))
        path.setAttribute('stroke-width', String(stroke));
      paint();
    };

    const queue = () => {
      frame ||= requestAnimationFrame(paint);
    };
    layout();
    const size = new ResizeObserver(layout);
    size.observe(main);
    window.addEventListener('scroll', queue, { passive: true });
    window.addEventListener('resize', layout);
    motion.addEventListener('change', layout);
    document.fonts?.addEventListener('loadingdone', layout);
    return () => {
      cancelAnimationFrame(frame);
      size.disconnect();
      window.removeEventListener('scroll', queue);
      window.removeEventListener('resize', layout);
      motion.removeEventListener('change', layout);
      document.fonts?.removeEventListener('loadingdone', layout);
    };
  }, [lang, ready]);

  return (
    <svg className='ink-thread' ref={svg} fill='none' aria-hidden='true'>
      <path />
      <path />
      <path />
    </svg>
  );
}
