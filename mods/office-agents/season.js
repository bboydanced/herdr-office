// The holidays, 1 December to 6 January.
/** @param {Date} d */
export const holidays = (d) => d.getMonth() === 11 || (d.getMonth() === 0 && d.getDate() <= 6);
