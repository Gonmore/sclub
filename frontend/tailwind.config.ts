/** @type {import('tailwindcss').Config} */
export default {
  darkMode: ['class'],
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        primary: { DEFAULT: '#059669', hover: '#047857', foreground: '#FFFFFF' },
        secondary: { DEFAULT: '#0F172A', foreground: '#FFFFFF' },
        accent: { DEFAULT: '#F59E0B', foreground: '#0F172A' },
        background: '#F8FAFC',
        surface: '#FFFFFF',
        border: '#E2E8F0',
        muted: '#64748B',
        danger: '#DC2626',
        success: '#16A34A',
        warning: '#D97706',
        info: '#2563EB',
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        display: ['"Barlow Condensed"', 'Inter', 'sans-serif'],
      },
      borderRadius: { lg: '16px', md: '12px', sm: '8px' },
    },
  },
  plugins: [],
};
