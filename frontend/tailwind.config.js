/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        obsidian: {
          950: '#070B11',
          900: '#0B111B',
          850: '#101826',
          800: '#152032',
          700: '#1E2D45',
        },
        solar: {
          400: '#FBBF24',
          500: '#F59E0B',
          600: '#D97706',
        },
        gridcyan: {
          400: '#22D3EE',
          500: '#06B6D4',
        },
        battgreen: {
          400: '#34D399',
          500: '#10B981',
        },
      },
      fontFamily: {
        sans: ['Inter', 'Segoe UI', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['JetBrains Mono', 'Cascadia Code', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
    },
  },
  plugins: [],
};
