/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: { 50: '#eef4ff', 100: '#dbe6ff', 400: '#6690ff', 500: '#3b6cf6', 600: '#2754e0', 700: '#1f43b8' },
      },
    },
  },
  plugins: [],
};
