export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        obsidian: {
          950: '#040810',
          900: '#08101c',
          850: '#0d1626',
          800: '#121f34',
          700: '#1e2f4b',
        },
        solar: {
          400: '#fbbf24',
          500: '#f59e0b',
          600: '#d97706',
        },
        gridcyan: {
          400: '#22d3ee',
          500: '#06b6d4',
          600: '#0284c7',
        },
        battgreen: {
          400: '#34d399',
          500: '#10b981',
          600: '#059669',
        },
      },
      fontFamily: {
        display: ['"Space Grotesk"', 'Inter', 'Segoe UI', 'system-ui', 'sans-serif'],
        sans: ['Inter', 'Segoe UI', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'Cascadia Code', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      boxShadow: {
        instrument: '0 1px 0 0 rgba(255,255,255,0.08) inset, 0 12px 36px -10px rgba(0,0,0,0.45)',
        daylight: '0 1px 0 0 rgba(255,255,255,0.85) inset, 0 10px 30px -12px rgba(15,23,42,0.14)',
      },
    },
  },
  plugins: [],
};
