/** The marks of the services people sign in to, only ever beside their names. */
export const GOOGLE = (
  <svg width={22} height={22} viewBox="0 0 24 24" aria-hidden>
    <path fill="#4285F4" d="M23.5 12.27c0-.85-.08-1.67-.22-2.45H12v4.64h6.45a5.52 5.52 0 0 1-2.4 3.62v3h3.88c2.27-2.09 3.57-5.17 3.57-8.81z" />
    <path fill="#34A853" d="M12 24c3.24 0 5.96-1.07 7.94-2.9l-3.88-3.01c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.71-4.95H1.28v3.1A12 12 0 0 0 12 24z" />
    <path fill="#FBBC05" d="M5.29 14.29a7.2 7.2 0 0 1 0-4.58v-3.1H1.28a12 12 0 0 0 0 10.78l4.01-3.1z" />
    <path fill="#EA4335" d="M12 4.76c1.76 0 3.34.61 4.59 1.8l3.44-3.44A11.97 11.97 0 0 0 12 0 12 12 0 0 0 1.28 6.61l4.01 3.1C6.23 6.87 8.88 4.76 12 4.76z" />
  </svg>
);
export const MICROSOFT = (
  <svg width={22} height={22} viewBox="0 0 24 24" aria-hidden>
    <path fill="#F25022" d="M1 1h10.5v10.5H1z" />
    <path fill="#7FBA00" d="M12.5 1H23v10.5H12.5z" />
    <path fill="#00A4EF" d="M1 12.5h10.5V23H1z" />
    <path fill="#FFB900" d="M12.5 12.5H23V23H12.5z" />
  </svg>
);

export function EmaylerLogo({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" shapeRendering="crispEdges" aria-hidden>
      <rect width="16" height="16" fill="#191c1d" />
      <path fill="#5c6463" d="M3 7h1v1h-1zM3 9h1v1h-1zM4 8h1v1h-1zM4 10h1v1h-1zM5 9h1v1h-1zM6 10h1v1h-1zM8 10h1v1h-1zM9 9h1v1h-1zM10 8h1v1h-1zM10 10h1v1h-1zM11 7h1v1h-1zM11 9h1v1h-1zM12 6h1v1h-1zM12 8h1v1h-1zM12 10h1v1h-1z" />
      <path fill="#edf0ef" d="M2 4h1v1h-1zM2 5h1v1h-1zM2 6h1v1h-1zM2 7h1v1h-1zM2 8h1v1h-1zM2 9h1v1h-1zM2 10h1v1h-1zM2 11h1v1h-1zM3 4h1v1h-1zM3 5h1v1h-1zM3 11h1v1h-1zM4 4h1v1h-1zM4 6h1v1h-1zM4 11h1v1h-1zM5 4h1v1h-1zM5 7h1v1h-1zM5 11h1v1h-1zM6 4h1v1h-1zM6 8h1v1h-1zM6 11h1v1h-1zM7 4h1v1h-1zM7 9h1v1h-1zM7 11h1v1h-1zM8 4h1v1h-1zM8 9h1v1h-1zM8 11h1v1h-1zM9 4h1v1h-1zM9 8h1v1h-1zM9 11h1v1h-1zM10 4h1v1h-1zM10 7h1v1h-1zM10 11h1v1h-1zM11 4h1v1h-1zM11 6h1v1h-1zM11 11h1v1h-1zM12 4h1v1h-1zM12 5h1v1h-1zM12 11h1v1h-1zM13 4h1v1h-1zM13 5h1v1h-1zM13 6h1v1h-1zM13 7h1v1h-1zM13 8h1v1h-1zM13 9h1v1h-1zM13 10h1v1h-1zM13 11h1v1h-1z" />
    </svg>
  );
}
