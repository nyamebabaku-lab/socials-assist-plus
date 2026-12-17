/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      fontFamily: { sans: ['"Plus Jakarta Sans"', 'system-ui', 'sans-serif'] },
      colors: {
        // Teal brand with a sunshine accent (sun = main actions only); ink = deep teal-slate for text and dark mode.
        brand: { 50: '#f0fdfa', 100: '#ccfbf1', 200: '#99f6e4', 300: '#5eead4', 400: '#2dd4bf', 500: '#14b8a6', 600: '#0d9488', 700: '#0f766e', 800: '#115e59', 900: '#134e4a', 950: '#042f2e' },
        sun: { 100: '#fef3c7', 200: '#fde68a', 300: '#fcd34d', 400: '#fbbf24', 500: '#f59e0b', 600: '#d97706' },
        ink: { 700: '#1f3a40', 800: '#152b30', 900: '#0e1f23', 950: '#081417' },
        paper: '#f8faf9',
      },
      boxShadow: { soft: '0 1px 2px rgba(8,20,23,.04), 0 8px 24px -6px rgba(8,20,23,.08)', sun: '0 8px 20px -6px rgba(245,158,11,.45)', lift: '0 18px 40px -12px rgba(15,118,110,.35)' },
      keyframes: {
        'fade-in': { from: { opacity: 0, transform: 'translateY(6px)' }, to: { opacity: 1, transform: 'none' } },
        'slide-up': { from: { transform: 'translateY(100%)' }, to: { transform: 'none' } },
      },
      animation: { 'fade-in': 'fade-in .25s ease-out', 'slide-up': 'slide-up .25s cubic-bezier(.2,.8,.2,1)' },
    },
  },
  plugins: [],
};
