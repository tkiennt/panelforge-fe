/**
 * Luồng kiểm tra phụ thuộc FE (chạy trong CI: `npm run security:deps`).
 *
 * Chạy `npm audit --omit=dev` và báo lỗi khi gói chạy thật (không tính devDependencies) có lỗ hổng mức high/critical
 * mà advisory chưa nằm trong REVIEWED_ADVISORIES. Mỗi ngoại lệ phải ghi lý do và ngày rà lại.
 * Sửa trước bằng `npm audit fix` (không đổi bản chính); chỉ thêm ngoại lệ khi bản sửa phá vỡ hoặc lỗ hổng không chạm tới trình duyệt.
 */
import { execSync } from 'node:child_process';
import process from 'node:process';

const FAIL_LEVELS = new Set(['high', 'critical']);

/** Advisory đã rà: GHSA → lý do. */
const REVIEWED_ADVISORIES = {
  // @grpc/grpc-js qua firebase/firestore: thư viện gRPC phía Node, bundle trình duyệt dùng WebChannel nên không chạy tới.
  // Bản sửa duy nhất npm đề xuất là hạ firebase xuống 9.14 (đổi bản chính). Rà lại khi nâng firebase (2026-12-07).
  'GHSA-m9gg-hp2v-232j': 'grpc-js không có trong bundle trình duyệt',
};

let raw;
try {
  raw = execSync('npm audit --omit=dev --json', { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
} catch (e) {
  raw = e.stdout; // npm audit thoát mã khác 0 khi có lỗ hổng
}
const report = JSON.parse(raw);
if (report.error) {
  console.error(`✖ npm audit lỗi: ${report.error.summary ?? JSON.stringify(report.error)}`);
  process.exit(2);
}

const blocking = [];
const accepted = new Set();
for (const [name, v] of Object.entries(report.vulnerabilities ?? {})) {
  for (const via of v.via) {
    if (typeof via === 'string' || !FAIL_LEVELS.has(via.severity)) continue;
    const id = via.url?.split('/').pop();
    if (id && REVIEWED_ADVISORIES[id]) accepted.add(`${id} (${via.name})`);
    else blocking.push(`${via.severity.padEnd(8)} ${name} ← ${via.name}: ${via.title} ${via.url}`);
  }
}

const stale = Object.keys(REVIEWED_ADVISORIES).filter(
  (id) => ![...accepted].some((a) => a.startsWith(id)),
);
if (stale.length) {
  console.warn(`! Ngoại lệ không còn cần, xoá khỏi REVIEWED_ADVISORIES: ${stale.join(', ')}`);
}
if (blocking.length) {
  console.error(
    `✖ Kiểm phụ thuộc: ${blocking.length} lỗ hổng high/critical chưa xử lý\n  ${[...new Set(blocking)].join('\n  ')}\n\n` +
      'Chạy `npm audit fix`; nếu bản sửa phá vỡ, rà rồi ghi ngoại lệ có lý do vào scripts/check-deps.mjs.',
  );
  process.exit(1);
}
console.log(
  `✔ Kiểm phụ thuộc: không có lỗ hổng high/critical chưa duyệt (${accepted.size} ngoại lệ đã rà: ${[...accepted].join(', ') || 'không'}).`,
);
