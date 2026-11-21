import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ['var(--font-sans)', 'system-ui', '-apple-system', 'sans-serif'],
        display: ['var(--font-display)', 'var(--font-sans)', 'system-ui', 'sans-serif'],
      },
      colors: {
        jalapao: {
          ground: '#FAF6F3',
          surface: '#FFFFFF',
          terra: '#F3E6E0',
          terraSoft: '#FBE9E7',
          primary: '#D87D4A',
          primaryDeep: '#9C4A1E',
          secondary: '#00ACC1',
          secondaryDeep: '#006064',
          accent: '#FBC02D',
          accentDeep: '#7A5A00',
          text: '#2C1B17',
          textMuted: '#5D4037',
          textFaint: '#6D4C41',
          border: '#DDD1CB',
          borderStrong: '#B5A197',
          ok: '#1B5E20',
          okBg: '#EBF5EC',
          warn: '#8D4E00',
          warnBg: '#FFF4E5',
          danger: '#B71C1C',
          dangerBg: '#FDEDED',
          info: '#0D47A1',
          infoBg: '#EBF3FE',
          cardQueue: '#FFF3E8',
          cardWater: '#E4F6F8',
        },
      },
    },
  },
  plugins: [require('@tailwindcss/typography')],
};
export default config;
