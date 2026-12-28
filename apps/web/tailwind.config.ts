import type { Config } from 'tailwindcss';

const config: Config = {
  darkMode: 'class',
  content: [
    './app/**/*.{js,ts,jsx,tsx,mdx}',
    './components/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        arcade: {
          bg: '#101014',
          'bg-secondary': '#15151B',
          surface: '#19191F',
          'surface-secondary': '#22212A',
          'surface-hover': '#292733',
          orange: '#FF6548',
          'orange-hover': '#FF795F',
          purple: '#9B72FF',
          lime: '#C5F36A',
          text: '#F5F0E8',
          'text-secondary': '#A4A1AA',
          'text-muted': '#94919F',
          border: 'rgba(255, 255, 255, 0.14)',
          divider: 'rgba(255, 255, 255, 0.09)',
          success: '#A9E86B',
          warning: '#F4BD68',
          error: '#FF626A',
        },
      },
      fontFamily: {
        display: ['var(--font-space-grotesk)', 'Space Grotesk', 'system-ui', 'sans-serif'],
        sans: ['var(--font-inter)', 'Inter', 'system-ui', 'sans-serif'],
        mono: ['var(--font-jetbrains-mono)', 'JetBrains Mono', 'monospace'],
      },
      borderRadius: {
        btn: '11px',
        card: '16px',
        container: '22px',
      },
      boxShadow: {
        chaos: '0 10px 30px rgba(0, 0, 0, 0.45)',
        'chaos-dark': '0 14px 40px rgba(0, 0, 0, 0.55)',
        glow: '0 8px 24px rgba(255, 101, 72, 0.25)',
        'glow-purple': '0 8px 24px rgba(155, 114, 255, 0.22)',
      },
    },
  },
  plugins: [],
};

export default config;
