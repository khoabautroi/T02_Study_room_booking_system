// Shared visual tokens. No business logic or external dependencies.
export const theme = {
  ink: "#172B4D",
  primary: "#2854BE",
  primaryDark: "#1D419B",
  muted: "#51627A",
  canvas: "#F3F6FB",
  surface: "#FFFFFF",
  line: "#DBE4F0",
  soft: "#EAF0FF",
  success: "#17633D",
  successSoft: "#E5F5EC",
  danger: "#A33238",
  dangerSoft: "#FDEBED",
  shadow: {
    shadowColor: "#203659",
    shadowOpacity: 0.08,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
} as const;
