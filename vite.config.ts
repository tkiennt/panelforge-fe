import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv } from 'vite';

const configDir = fileURLToPath(new URL('.', import.meta.url));

export default defineConfig(({ mode }) => {
  // index.html đọc %VITE_ENABLE_DARK_MODE%; máy chưa khai báo cờ thì đặt 'true' (khớp colorMode.ts,
  // dark mode bật sẵn theo SUI-09) để Vite không cảnh báo biến thiếu.
  if (loadEnv(mode, process.cwd(), 'VITE_').VITE_ENABLE_DARK_MODE === undefined) {
    process.env.VITE_ENABLE_DARK_MODE = 'true';
  }

  return {
    plugins: [react(), tailwindcss()],
    // Cache dep-optimize theo từng checkout: sandbox worktree dùng chung node_modules qua junction, để mặc định
    // (node_modules/.vite) thì dev server của sandbox ghi đè cache của :3000 → hai bản React, lỗi "reading 'useRef'".
    cacheDir: path.resolve(configDir, '.vite'),
    resolve: {
      alias: {
        '@': path.resolve(configDir, './src'),
      },
    },
    build: {
      rollupOptions: {
        output: {
          // Thư viện nặng tách chunk riêng để trình duyệt cache lâu và Landing/Login không phải tải.
          manualChunks: {
            'vendor-react': ['react', 'react-dom', 'react-router-dom'],
          },
        },
      },
    },
    server: {
      headers: {
        'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
      },
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      // Bỏ qua các git worktree lồng trong repo: quét chúng làm dev server treo mọi request.
      watch: process.env.DISABLE_HMR === 'true' ? null : { ignored: ['**/.worktrees/**'] },
    },
    preview: {
      headers: {
        'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
      },
      // `npm run preview:mobile` build với VITE_API_URL=/api: điện thoại trong LAN chỉ gọi một origin,
      // preview chuyển /api (kể cả WebSocket của SignalR) sang API trên máy dev, không cần mở CORS.
      proxy: {
        '/api': { target: process.env.PF_PREVIEW_API ?? 'http://localhost:5044', ws: true },
      },
    },
  };
});
