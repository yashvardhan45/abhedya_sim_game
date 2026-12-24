/** @type {import('tailwindcss').Config} */
export default {
  // Classes are built inside template strings in src/**, so scan the TS too.
  content: ['./index.html', './src/**/*.{ts,js}'],
  darkMode: 'class',
  theme: { extend: { screens: { xs: '420px' } } },
};
