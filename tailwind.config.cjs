/** Configuración Tailwind original de la app (antes inline en index.html vía CDN). */
module.exports = {
  darkMode: 'class',
  content: ['./index.html', './App.tsx', './components/**/*.tsx'],
  theme: {
    extend: {
      colors: {
        pickBlack: '#000000',
        pickGray: '#121212',
        pickBorder: '#232323',
        pickRed: '#FF3B30',
        pickGreen: '#00FF00',
        pickTextPrimary: 'rgba(255, 255, 255, 0.92)',
        pickTextSecondary: '#C8C8C8',
        pickTextDisabled: '#6E6E6E',
      },
    },
  },
  plugins: [],
};
