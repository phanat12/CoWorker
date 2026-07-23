/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: "var(--ink)",
        "ink-soft": "var(--ink-soft)",
        paper: "var(--paper)",
        surface: "var(--surface)",
        line: "var(--line)",
        brand: "var(--brand)",
        "brand-soft": "var(--brand-soft)",
        "wait-pay": "var(--wait-pay)",
        "wait-work": "var(--wait-work)",
        done: "var(--done)",
        cancelled: "var(--cancelled)",
        danger: "var(--danger)",
      },
      fontFamily: {
        display: ["Anuphan", "sans-serif"],
        sans: ['"IBM Plex Sans Thai"', "sans-serif"],
        mono: ['"IBM Plex Mono"', "monospace"],
      },
      fontSize: {
        xs: ["12px", "1.6"],
        sm: ["14px", "1.7"],
        base: ["16px", "1.75"],
        lg: ["20px", "1.5"],
        xl: ["26px", "1.3"],
        "2xl": ["34px", "1.3"],
        "3xl": ["44px", "1.2"],
      },
      borderRadius: {
        card: "12px",
        control: "8px",
        pill: "999px",
      },
      boxShadow: {
        card: "0 1px 2px rgba(22,24,29,.06)",
      },
      maxWidth: {
        page: "1120px",
        form: "680px",
      },
    },
  },
  plugins: [],
};
