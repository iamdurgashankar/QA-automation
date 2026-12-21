import type { Config } from "tailwindcss";

export default {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: "#172438",
        muted: "#718096",
        accent: "#2563eb",
        surface: "#f5f6f8",
      },
      boxShadow: { card: "0 1px 2px rgba(15, 23, 42, .035)" },
    },
  },
  plugins: [],
} satisfies Config;
