/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ["Inter", "system-ui", "sans-serif"],
      },
      colors: {
        ds: {
          bgFrom: "#0B1E3C",
          bgTo: "#132F5C",
          accentFrom: "#1E88E5",
          accentTo: "#42A5F5",
          text: "#FFFFFF",
          muted: "#A0AEC0",
        },
      },
      boxShadow: {
        "ds-card": "0 25px 50px -12px rgba(0, 0, 0, 0.45), 0 0 0 1px rgba(255,255,255,0.04)",
        "ds-glow": "0 0 0 1px rgba(66, 165, 245, 0.35), 0 12px 40px -8px rgba(30, 136, 229, 0.45)",
        "ds-btn-hover": "0 8px 32px -4px rgba(30, 136, 229, 0.55)",
      },
    },
  },
  plugins: [],
};
