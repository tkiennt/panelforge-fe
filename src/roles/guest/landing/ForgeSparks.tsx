import type { CSSProperties } from 'react';

/** Mỗi loại tia vẽ quanh gốc (0,0), đầu nhọn hướng sang phải để xoay theo chiều bay. */
const SHAPES = {
  streak: <path d='M-70 0 0-8 26 0 0 8Z' />,
  star: <path d='M0-34 7-7 34 0 7 7 0 34-7 7-34 0-7-7Z' />,
  ember: <circle r='9' />,
  bolt: <path d='M-46-6-8-16-14 2 40-8-2 18 4 2Z' />,
  ink: <path d='M-30 0C-12-4-4-13 8-13A13 13 0 0 1 8 13C-4 13-12 4-30 0Z' />,
  panel: (
    <>
      <path d='M-30-36 34-28 28 38-36 30Z' />
      <path d='M-20-24 24-18 21 6-23 0ZM-24 10-4 13-6 24-26 21ZM6 14 20 16 18 28 4 26Z' />
    </>
  ),
};
type Kind = keyof typeof SHAPES;

/** Ba nhịp búa, mỗi nhịp một kiểu bắn: [loại, góc bay (độ, 90 là thẳng lên), quãng bay, cỡ]. */
const BEATS: [Kind, number, number, number][][] = [
  [
    ['streak', 164, 640, 1.5],
    ['streak', 148, 520, 1.1],
    ['streak', 128, 600, 1.4],
    ['streak', 106, 430, 1],
    ['streak', 74, 560, 1.5],
    ['streak', 52, 460, 1.2],
    ['streak', 30, 400, 1.4],
    ['ember', 156, 420, 1],
    ['ember', 118, 520, 1.3],
    ['ember', 62, 620, 1],
    ['ember', 40, 340, 1.4],
  ],
  [
    ['star', 158, 500, 1.1],
    ['star', 122, 380, 0.8],
    ['star', 84, 590, 1.3],
    ['star', 46, 480, 1],
    ['bolt', 140, 600, 1.4],
    ['bolt', 100, 470, 1.1],
    ['bolt', 60, 400, 1.3],
    ['bolt', 24, 380, 1.1],
    ['ember', 170, 560, 1.2],
    ['ember', 72, 380, 1],
    ['ember', 34, 500, 1.2],
  ],
  [
    ['panel', 150, 560, 1.1],
    ['panel', 96, 620, 0.9],
    ['panel', 44, 470, 1],
    ['ink', 166, 460, 1.2],
    ['ink', 132, 420, 0.9],
    ['ink', 80, 440, 1.2],
    ['ink', 28, 410, 1],
    ['streak', 142, 660, 1.4],
    ['streak', 112, 540, 1.2],
    ['streak', 58, 590, 1.5],
    ['star', 124, 640, 0.9],
    ['star', 68, 330, 0.8],
    ['ember', 156, 330, 1.2],
    ['ember', 50, 320, 1],
  ],
];

/** Tia lửa bắn từ chỗ búa chạm đe. Chạy đúng ba nhịp khi mở hộp rồi dừng hẳn, không lặp vô tận. */
export function ForgeSparks() {
  return (
    <svg className='auth-sparks' viewBox='0 0 1199 1312' preserveAspectRatio='none'>
      <g transform='translate(810 1135)'>
        {BEATS.map((beat, b) => (
          <g key={b} style={{ '--beat': `${b * 850}ms` } as CSSProperties}>
            <g className='spark-flash'>{SHAPES.star}</g>
            {beat.map(([kind, angle, reach, size], i) => {
              const rad = (angle * Math.PI) / 180;
              const vars = {
                '--x': `${Math.round(Math.cos(rad) * reach)}px`,
                '--y': `${Math.round(-Math.sin(rad) * reach)}px`,
                '--turn': `${-angle}deg`,
                '--size': size * 1.7,
                '--late': `${(i % 4) * 45}ms`,
              } as CSSProperties;
              return (
                <g key={i} className={`spark spark-${kind}`} style={vars}>
                  {SHAPES[kind]}
                </g>
              );
            })}
          </g>
        ))}
      </g>
    </svg>
  );
}
