type Translate = (key: string) => string;

/** Tên công đoạn do hệ thống tạo sẵn (SeriesPipelineFactory / MasterDataSeeder). */
const DEFAULT_STAGE_KEYS: Record<string, string> = {
  script: 'script',
  thumbnail: 'thumbnail',
  pencil: 'pencil',
  ink: 'ink',
  color: 'color',
  colour: 'color',
  letter: 'letter',
  lettering: 'letter',
  review: 'review',
  approved: 'approved',
};

/**
 * Hiển thị tên công đoạn theo ngôn ngữ giao diện: chỉ dịch đúng các tên mặc định của hệ thống,
 * tên Producer tự đặt giữ nguyên. Không dùng kết quả này để gửi lại API.
 */
export function displayStageName(name: string | null | undefined, t: Translate): string {
  const raw = (name ?? '').trim();
  const key = DEFAULT_STAGE_KEYS[raw.toLowerCase()];
  return key ? t(`common.stageNames.${key}`) : raw;
}
