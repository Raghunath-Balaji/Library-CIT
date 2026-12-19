/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./App.{js,jsx,ts,tsx}",
    "./src/**/*.{js,jsx,ts,tsx}"
  ],
  presets: [require("nativewind/preset")],
  theme: {
    extend: {
      colors: {
        libraryDark: "#09090b",
        libraryCard: "#18181b",
        libraryAccent: "#18181b",
        appBg: "#f4f4f5"
      }
    },
  },
  plugins: [],
};
