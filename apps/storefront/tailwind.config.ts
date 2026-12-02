import type { Config } from "tailwindcss";

export default {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    container: { center: true, padding: { DEFAULT: "1rem", lg: "1.5rem" }, screens: { "2xl": "1280px" } },
    extend: {
      colors: {
        brand: {
          DEFAULT: "#9AC92B", // primary brand green
          hover: "#86B322",
          // Text-safe green for use on white (#9AC92B alone is only ~2:1 against white)
          ink: "#4E7A00",
          soft: "#EEF6D8",
        },
        ink: "#111111",
        surface: "#F5F6F7",
        muted: "#666666",
      },
      fontFamily: {
        // Every script is in one stack; the browser falls through per glyph and, thanks to
        // unicode-range subsetting, only downloads the Noto family a page actually needs.
        sans: ["var(--font-inter)", "var(--font-noto-thai)", "var(--font-noto-myanmar)", "var(--font-noto-khmer)", "var(--font-noto-lao)", "system-ui", "sans-serif"],
        display: ["var(--font-poppins)", "var(--font-inter)", "var(--font-noto-thai)", "var(--font-noto-myanmar)", "var(--font-noto-khmer)", "var(--font-noto-lao)", "system-ui", "sans-serif"],
      },
      boxShadow: {
        card: "0 1px 2px rgba(17,17,17,.06), 0 4px 16px rgba(17,17,17,.06)",
        // white hairline ring + soft brand-green glow (floating action buttons)
        glow: "0 0 0 2px rgba(255,255,255,.9), 0 4px 18px 2px rgba(154,201,43,.65), 0 2px 6px rgba(0,0,0,.35)",
      },
      keyframes: {
        slideIn: { from: { transform: "translateX(100%)" }, to: { transform: "translateX(0)" } },
        slideInLeft: { from: { transform: "translateX(-100%)" }, to: { transform: "translateX(0)" } },
        fadeIn: { from: { opacity: "0" }, to: { opacity: "1" } },
      },
      animation: { slideIn: "slideIn .25s ease-out", slideInLeft: "slideInLeft .25s ease-out", fadeIn: "fadeIn .2s ease-out" },
    },
  },
  plugins: [],
} satisfies Config;
