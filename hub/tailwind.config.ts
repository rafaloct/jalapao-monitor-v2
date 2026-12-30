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
          ground: '#FBF9F5',
          surface: '#FFFDF8',
          terra: '#F1ECE2',
          terraSoft: '#FBF9F5',
          primary: '#C85A17',
          primaryDeep: '#9C4A1E',
          secondary: '#0B4F59',
          secondaryDeep: '#073840',
          accent: '#D99B26',
          accentDeep: '#7A5A00',
          text: '#141E22',
          textMuted: '#667069',
          textFaint: '#667069',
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
