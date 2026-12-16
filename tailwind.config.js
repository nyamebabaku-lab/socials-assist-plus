/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      fontFamily: { sans: ['"Plus Jakarta Sans"', 'system-ui', 'sans-serif'] },
      colors: {
        // Violet brand with a coral-pink accent; ink = deep night purple.
        brand: { 50: '#f5f3ff', 100: '#ede9fe', 200: '#ddd6fe', 300: '#c4b5fd', 400: '#a78bfa', 500: '#8b5cf6', 600: '#7c3aed', 700: '#6d28d9', 800: '#5b21b6', 900: '#4c1d95', 950: '#2e1065' },
        coral: { 400: '#fb7185', 500: '#f43f5e', 600: '#e11d48' },
        ink: { 700: '#2d2550', 800: '#231c42', 900: '#1a1433', 950: '#110c24' },
      },
      boxShadow: { soft: '0 1px 2px rgba(17,12,36,.05), 0 6px 20px rgba(17,12,36,.06)' },
      keyframes: {
        'fade-in': { from: { opacity: 0, transform: 'translateY(6px)' }, to: { opacity: 1, transform: 'none' } },
        'slide-up': { from: { transform: 'translateY(100%)' }, to: { transform: 'none' } },
      },
      animation: { 'fade-in': 'fade-in .25s ease-out', 'slide-up': 'slide-up .25s cubic-bezier(.2,.8,.2,1)' },
    },
  },
  plugins: [],
};
