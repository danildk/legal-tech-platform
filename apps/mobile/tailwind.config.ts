import type { Config } from 'tailwindcss';

// Палитра синхронизирована с вебом (Figma-токены из apps/web/src/index.css).
const config: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  presets: [],
  theme: {
    extend: {
      colors: {
        canvas: '#f7f7f2',
        paper: '#fffefa',
        ink: '#252a20',
        muted: '#5e6558',
        line: '#e4e6dc',
        olive: '#3f5137',
        leaf: '#e7eddf',
      },
    },
  },
  plugins: [],
};

export default config;
