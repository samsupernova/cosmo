export function formatTimeOffsetLabel(offsetHours: number): string {
  if (offsetHours === 0) return "Live";
  return offsetHours > 0 ? `+${offsetHours}h` : `${offsetHours}h`;
}
