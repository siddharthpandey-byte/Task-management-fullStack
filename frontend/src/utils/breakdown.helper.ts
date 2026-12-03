// 2 → "2h", 2.5 → "2.5h", 0.25 → "0.25h"
export const formatHours = (hours: number) =>
  `${Number.isInteger(hours) ? hours : Number(hours.toFixed(2))}h`;
