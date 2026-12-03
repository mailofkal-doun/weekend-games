import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { readFileSync } from 'node:fs';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));
const BASE = '/weekend-games/';

// index.html의 %APP_NAME%을 package.json displayName으로 바꾼다
const appNameHtml = {
  name: 'app-name-html',
  transformIndexHtml: (html) => html.replaceAll('%APP_NAME%', pkg.displayName),
};

export default defineConfig({
  base: BASE,
  // 묶음 파일은 build/에 둔다. assets/에 두면 PWA가 public/assets 파일까지 해시가 있는 이름으로 보고
  // 갱신 표시(revision)를 빼서, 같은 이름으로 바꾼 모델·소리·그림이 설치된 폰에 가지 않는다
  build: { assetsDir: 'build' },
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __APP_NAME__: JSON.stringify(pkg.displayName),
  },
  test: { environment: 'node' },
  plugins: [
    appNameHtml,
    VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        name: pkg.displayName,
        lang: 'ko',
        short_name: pkg.displayName,
        start_url: BASE,
        scope: BASE,
        display: 'fullscreen',
        orientation: 'landscape',
        background_color: '#1b2340',
        theme_color: '#1b2340',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-512-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // 제목 글꼴(ttf)도 오프라인에서 보이도록 ttf를 추가했다
        globPatterns: ['**/*.{js,css,html,png,glb,gltf,bin,ogg,json,wasm,ttf}'],
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
      },
    }),
  ],
});
