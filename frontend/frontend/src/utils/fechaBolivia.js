/**
 * Devuelve la fecha en formato YYYY-MM-DD según la hora oficial de Bolivia (America/La_Paz, UTC-4).
 * Evita el salto de día a las 20:00 hora local que provoca toISOString() al usar UTC.
 */
export function getFechaHoyBolivia(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/La_Paz',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(d);
}
