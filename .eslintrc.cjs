const ROLES = [
  'admin',
  'producer',
  'writer',
  'artist',
  'letterer',
  'editor',
  'publisher',
  'reader',
  'guest',
];

const roleOverrides = ROLES.map((role) => {
  const otherRoles = ROLES.filter((r) => r !== role);
  return {
    files: [`src/roles/${role}/**/*.{ts,tsx}`],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                ...otherRoles.map((r) => `@/roles/${r}/**`),
                ...otherRoles.map((r) => `../${r}/**`),
                ...otherRoles.map((r) => `../../${r}/**`),
                ...otherRoles.map((r) => `../../../${r}/**`),
              ],
              message: `Role "${role}" không được import chéo từ role khác. Hãy chuyển sang shared/ nếu dùng chung.`,
            },
          ],
        },
      ],
    },
  };
});

module.exports = {
  root: true,
  env: { browser: true, es2020: true },
  extends: [
    'eslint:recommended',
    'plugin:@typescript-eslint/recommended',
    'plugin:react-hooks/recommended',
    'plugin:prettier/recommended',
  ],
  ignorePatterns: ['dist', '.eslintrc.cjs', 'public/state-machine'],
  parser: '@typescript-eslint/parser',
  plugins: ['react-refresh'],
  rules: {
    'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
    '@typescript-eslint/no-unused-vars': 'off',
    '@typescript-eslint/no-explicit-any': 'off',
    'react-hooks/set-state-in-effect': 'off',
    // Các rule dưới đây chỉ phục vụ React Compiler; dự án chưa bật compiler (vite dùng plugin react thường).
    'react-hooks/refs': 'off',
    'react-hooks/immutability': 'off',
    'react-hooks/preserve-manual-memoization': 'off',
  },
  overrides: [
    // 1 & 2. Chặn import chéo giữa các role
    ...roleOverrides,

    // 3. Chặn shared/ import từ roles/ (trừ các orchestrator dùng chung TaskEditorView, WorkspaceListView, SpreadWorkbenchModal)
    {
      files: [
        'src/shared/components/**/*.{ts,tsx}',
        'src/shared/features/series-bible/**/*.{ts,tsx}',
        'src/shared/features/ai-agents/**/*.{ts,tsx}',
        'src/shared/features/pipeline-board/**/*.{ts,tsx}',
        'src/shared/features/account/**/*.{ts,tsx}',
        'src/shared/views/NotificationCenterView.tsx',
        'src/shared/views/UserProfileView.tsx',
        'src/shared/modals/AuditLogModal.tsx',
        'src/shared/modals/CommandPaletteModal.tsx',
        'src/shared/modals/ProvenanceModals.tsx',
        'src/shared/modals/VectorStatusModal.tsx',
        'src/shared/modals/ChapterReviewsModal.tsx',
        'src/shared/modals/ChapterReaderModal.tsx',
      ],
      rules: {
        'no-restricted-imports': [
          'error',
          {
            patterns: [
              {
                group: ['@/roles/**', '../roles/**', '../../roles/**', '../../../roles/**'],
                message: 'shared/ không được import từ roles/.',
              },
            ],
          },
        ],
      },
    },

    // 4. Chặn services/ không import component từ roles, shared, app
    {
      files: ['src/services/**/*.service.ts'],
      rules: {
        'no-restricted-imports': [
          'error',
          {
            patterns: [
              {
                group: [
                  '@/roles/**',
                  '@/shared/components/**',
                  '@/shared/features/**',
                  '@/shared/views/**',
                  '@/shared/modals/**',
                  '@/app/**',
                  '../roles/**',
                  '../shared/components/**',
                  '../shared/features/**',
                  '../shared/views/**',
                  '../shared/modals/**',
                  '../app/**',
                ],
                message: 'services/ không được import component.',
              },
            ],
          },
        ],
      },
    },

    // 5. SUI-08: Chặn import bộ primitive cũ shared/components/ui (đã xoá ở SUI-01)
    {
      files: ['src/**/*.{ts,tsx}'],
      rules: {
        'no-restricted-imports': [
          'error',
          {
            patterns: [
              {
                group: ['@/shared/components/ui', '@/shared/components/ui/**', '**/shared/components/ui', '**/shared/components/ui/**'],
                message: 'shared/components/ui đã bị gỡ (SUI-01). Hãy dùng @/shared/ui.',
              },
            ],
          },
        ],
      },
    },

    // 6. SUI-08: Cảnh báo markup tự dựng & màu cứng trong roles/ và shared/ (không chặn build)
    {
      files: ['src/roles/**/*.tsx', 'src/shared/**/*.tsx'],
      excludedFiles: ['**/*.test.tsx', 'src/shared/ui/**', 'src/roles/guest/**'],
      rules: {
        'no-restricted-syntax': [
          'warn',
          {
            selector: 'JSXOpeningElement[name.name="table"]',
            message: 'Dùng DataTable từ @/shared/ui thay cho <table> thô (SUI-08).',
          },
          {
            selector: 'JSXOpeningElement[name.name="h1"]',
            message: 'Dùng PageHeader từ @/shared/ui thay cho <h1> thô trong roles/ (SUI-08).',
          },
          {
            selector: 'JSXOpeningElement[name.name="Loader2"][attributes.0.value.value=/animate-spin/]',
            message: 'Dùng Spinner hoặc Button loading từ @/shared/ui thay cho Loader2 animate-spin (SUI-08).',
          },
          {
            selector: 'Literal[value=/\\bbg-white\\b/]',
            message: 'Tránh bg-white cứng; dùng bg-studio-paper-pure hoặc token --studio-* (trừ vùng canvas trang truyện) (SUI-08).',
          },
          {
            selector: 'Literal[value=/(bg|text|border)-\\[#[0-9a-fA-F]{3,8}\\]/]',
            message: 'Tránh class màu hex cứng; dùng token --studio-* để hỗ trợ light/dark mode (SUI-08).',
          },
        ],
      },
    },

    // 7. VHC-08: Chặn dùng ink-faint làm chữ đọc và bg-studio-paper-warm làm nền trang
    {
      files: ['src/app/**/*.tsx', 'src/roles/**/*.tsx', 'src/shared/**/*.tsx'],
      excludedFiles: ['**/*.test.tsx'],
      rules: {
        'no-restricted-syntax': [
          'error',
          {
            selector:
              'JSXOpeningElement[name.name=/^(p|span|h[1-6]|label|td|th|li|a|button|dt|dd|figcaption)$/] JSXAttribute[name.name="className"] Literal[value=/(?<![:\\w-])text-studio-ink-faint\\b/]',
            message:
              'Không dùng text-studio-ink-faint cho chữ đọc; dùng text-studio-ink-subtle (VHC-08). Chỉ dùng ink-faint cho icon hoặc placeholder:.',
          },
          {
            selector:
              'JSXAttribute[name.name="className"] Literal[value=/(?=.*\\bbg-studio-paper-warm\\b)(?=.*\\bmin-h-(full|screen)\\b)/]',
            message:
              'Không dùng bg-studio-paper-warm làm nền trang; dùng bg-studio-canvas (VHC-08).',
          },
        ],
      },
    },
  ],
};
