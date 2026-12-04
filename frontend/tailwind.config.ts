/** @type {import('tailwindcss').Config} */
export default {
  darkMode: ['class'],
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
colors: {
        primary: { DEFAULT: 'rgb(var(--c-primary) / <alpha-value>)', hover: 'rgb(var(--c-primary-dark) / <alpha-value>)', foreground: 'rgb(var(--c-primary-fg) / <alpha-value>)' },
        secondary: { DEFAULT: 'rgb(var(--c-secondary) / <alpha-value>)', foreground: 'rgb(var(--c-secondary-fg) / <alpha-value>)' },
        accent: { DEFAULT: 'rgb(var(--c-accent) / <alpha-value>)', foreground: '#0F172A' },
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
