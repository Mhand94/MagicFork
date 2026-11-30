import type { ReactNode, SVGProps } from "react";

/*
 * Icônes du tableau de bord (tracés simples, dessinés pour la maquette).
 * Elles prennent la taille de leur conteneur (width/height via CSS) et la couleur du texte.
 */
type IconProps = SVGProps<SVGSVGElement>;

function Stroke({ children, ...props }: IconProps & { children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      {...props}
    >
      {children}
    </svg>
  );
}

function Fill({ children, ...props }: IconProps & { children: ReactNode }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden {...props}>
      {children}
    </svg>
  );
}

export const LogoIcon = (props: IconProps) => (
  <svg viewBox="0 0 20 28" fill="currentColor" aria-hidden {...props}>
    <path d="M1 1.2a1 1 0 0 1 2 0V8h1.3V1.2a1 1 0 0 1 2 0V8h1.3V1.2a1 1 0 0 1 2 0V9a3.6 3.6 0 0 1-2.3 3.4V26a1.7 1.7 0 0 1-3.4 0V12.4A3.6 3.6 0 0 1 1 9z" />
    <path d="M18.9 1.4v24.7a1.6 1.6 0 0 1-3.2 0v-8.4h-1.5a1.2 1.2 0 0 1-1.2-1.2V8.3c0-3.6 1.6-6.4 4.3-7.9a1.1 1.1 0 0 1 1.6 1z" />
  </svg>
);

export const HomeIcon = (props: IconProps) => (
  <Stroke {...props}>
    <path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8" />
    <path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
  </Stroke>
);

export const CalendarIcon = (props: IconProps) => (
  <Stroke {...props}>
    <rect x="3" y="4" width="18" height="17" rx="2.5" />
    <path d="M8 2v4M16 2v4M3 9.5h18" />
    <path d="M15.5 16.5h.01M11.5 16.5h.01" strokeWidth={2.2} />
  </Stroke>
);

export const UsersIcon = (props: IconProps) => (
  <Stroke {...props}>
    <circle cx="12" cy="8" r="3.4" />
    <path d="M5.5 20v-1.2a4.3 4.3 0 0 1 4.3-4.3h4.4a4.3 4.3 0 0 1 4.3 4.3V20" />
    <path d="M4.6 5.4a2.6 2.6 0 0 0 .2 5M1.6 16.6V16a3.2 3.2 0 0 1 2.2-3" />
    <path d="M19.4 5.4a2.6 2.6 0 0 1-.2 5M22.4 16.6V16a3.2 3.2 0 0 0-2.2-3" />
  </Stroke>
);

export const StarIcon = (props: IconProps) => (
  <Stroke {...props}>
    <path d="M12 2.5l2.95 5.98 6.6.96-4.78 4.65 1.13 6.57L12 17.56l-5.9 3.1 1.13-6.57L2.45 9.44l6.6-.96z" />
  </Stroke>
);

export const ChartIcon = (props: IconProps) => (
  <Stroke {...props} strokeWidth={2}>
    <path d="M4.5 21v-6M9.5 21V9M14.5 21V4M19.5 21v-9" />
  </Stroke>
);

export const SettingsIcon = (props: IconProps) => (
  <Stroke {...props}>
    <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
    <circle cx="12" cy="12" r="3" />
  </Stroke>
);

export const UserIcon = (props: IconProps) => (
  <Fill {...props}>
    <circle cx="12" cy="7.6" r="4.3" />
    <path d="M3.6 20.4c0-4.3 3.7-6.6 8.4-6.6s8.4 2.3 8.4 6.6a.6.6 0 0 1-.6.6H4.2a.6.6 0 0 1-.6-.6z" />
  </Fill>
);

export const ServeIcon = (props: IconProps) => (
  <Stroke {...props}>
    <path d="M3 18.5h18" />
    <path d="M4.5 15.5a7.5 7.5 0 0 1 15 0z" />
    <path d="M12 8V5.5" />
    <path d="M10.5 5.5h3" />
  </Stroke>
);

export const ChevronDownIcon = (props: IconProps) => (
  <Stroke {...props} strokeWidth={2}>
    <path d="m6 9 6 6 6-6" />
  </Stroke>
);

export const CameraIcon = (props: IconProps) => (
  <Fill {...props}>
    <rect x="1.5" y="5.5" width="15" height="13" rx="3.2" />
    <path d="M17.8 10.4l3.5-2.3a.8.8 0 0 1 1.2.7v6.4a.8.8 0 0 1-1.2.7l-3.5-2.3z" />
  </Fill>
);

export const VideoIcon = (props: IconProps) => (
  <Stroke {...props}>
    <rect x="2" y="6" width="13.5" height="12" rx="2.5" />
    <path d="m15.5 10.6 5.3-3.1a.8.8 0 0 1 1.2.7v7.6a.8.8 0 0 1-1.2.7l-5.3-3.1" />
  </Stroke>
);

export const WaveIcon = (props: IconProps) => (
  <Stroke {...props} strokeWidth={2}>
    <path d="M2.5 10.5v3M7.2 7v10M12 3v18M16.8 7v10M21.5 10.5v3" />
  </Stroke>
);

export const BellIcon = (props: IconProps) => (
  <Stroke {...props}>
    <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
    <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
  </Stroke>
);

export const TableIcon = (props: IconProps) => (
  <Stroke {...props}>
    <rect x="2.5" y="5" width="19" height="4.5" rx="1" />
    <path d="M5.5 9.5V19M18.5 9.5V19M5.5 14h13" />
  </Stroke>
);

export const BoxIcon = (props: IconProps) => (
  <Stroke {...props}>
    <path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
    <path d="m3.3 7 8.7 5 8.7-5M12 22V12" />
  </Stroke>
);

export const ZoomInIcon = (props: IconProps) => (
  <Stroke {...props} strokeWidth={1.9}>
    <circle cx="10.5" cy="10.5" r="6.8" />
    <path d="m20.5 20.5-5-5M10.5 7.6v5.8M7.6 10.5h5.8" />
  </Stroke>
);

export const ZoomOutIcon = (props: IconProps) => (
  <Stroke {...props} strokeWidth={1.9}>
    <circle cx="10.5" cy="10.5" r="6.8" />
    <path d="m20.5 20.5-5-5M7.6 10.5h5.8" />
  </Stroke>
);

export const ExpandIcon = (props: IconProps) => (
  <Stroke {...props} strokeWidth={1.9}>
    <path d="M3.5 9V3.5H9M3.5 3.5 9.5 9.5M20.5 9V3.5H15M20.5 3.5 14.5 9.5M3.5 15v5.5H9M3.5 20.5l6-6M20.5 15v5.5H15M20.5 20.5l-6-6" />
  </Stroke>
);

export const PhoneIcon = (props: IconProps) => (
  <Fill {...props}>
    <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" />
  </Fill>
);

export const BoltIcon = (props: IconProps) => (
  <Stroke {...props}>
    <path d="M13.5 2 4 13.5h7.5L10.5 22 20 10.5h-7.5z" />
  </Stroke>
);

export const CrownIcon = (props: IconProps) => (
  <svg
    viewBox="0 0 36 30"
    fill="none"
    stroke="currentColor"
    strokeWidth={2.6}
    strokeLinejoin="round"
    strokeLinecap="round"
    aria-hidden
    {...props}
  >
    <path d="M5 27 2.5 8.5l8.6 6.2L18 2.5l6.9 12.2 8.6-6.2L31 27z" />
    <path d="M12.5 22.5l1-4.2 2.6 1.9L18 16.6l1.9 3.6 2.6-1.9 1 4.2z" fill="currentColor" strokeWidth={1} />
  </svg>
);

export const CakeIcon = (props: IconProps) => (
  <Stroke {...props} strokeWidth={1.9}>
    <path d="M3 21h18M4.5 21v-7.5a1.5 1.5 0 0 1 1.5-1.5h12a1.5 1.5 0 0 1 1.5 1.5V21" />
    <path d="M4.5 16.2c1.3 0 1.3 1 2.5 1s1.3-1 2.5-1 1.3 1 2.5 1 1.3-1 2.5-1 1.3 1 2.5 1 1.2-1 2.5-1" />
    <path d="M8 12V9.2M12 12V9.2M16 12V9.2M8 6.4v.2M12 6.4v.2M16 6.4v.2" />
  </Stroke>
);

export const LogoutIcon = (props: IconProps) => (
  <Stroke {...props}>
    <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" />
  </Stroke>
);

export const PlusIcon = (props: IconProps) => (
  <Stroke {...props} strokeWidth={2}>
    <path d="M12 5v14M5 12h14" />
  </Stroke>
);

export const MinusIcon = (props: IconProps) => (
  <Stroke {...props} strokeWidth={2}>
    <path d="M5 12h14" />
  </Stroke>
);

export const LocateIcon = (props: IconProps) => (
  <Stroke {...props} strokeWidth={1.9}>
    <circle cx="12" cy="12" r="6.5" />
    <circle cx="12" cy="12" r="1.6" fill="currentColor" />
    <path d="M12 2v3.5M12 18.5V22M2 12h3.5M18.5 12H22" />
  </Stroke>
);

export const MoveIcon = (props: IconProps) => (
  <Stroke {...props} strokeWidth={1.9}>
    <path d="M12 2.5v19M2.5 12h19M9 5.5l3-3 3 3M9 18.5l3 3 3-3M5.5 9l-3 3 3 3M18.5 9l3 3-3 3" />
  </Stroke>
);

export const SparklesIcon = (props: IconProps) => (
  <Stroke {...props}>
    <path d="M10 3.5l1.7 4.8a2 2 0 0 0 1.2 1.2l4.8 1.7-4.8 1.7a2 2 0 0 0-1.2 1.2L10 18.9l-1.7-4.8a2 2 0 0 0-1.2-1.2l-4.8-1.7 4.8-1.7a2 2 0 0 0 1.2-1.2z" />
    <path d="M19 2.5v4M17 4.5h4M19.5 17v3.5M17.75 18.75h3.5" />
  </Stroke>
);

export const LockIcon = (props: IconProps) => (
  <Stroke {...props}>
    <rect x="4.5" y="10.5" width="15" height="10.5" rx="2.5" />
    <path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" />
  </Stroke>
);

export const CheckIcon = (props: IconProps) => (
  <Stroke {...props} strokeWidth={2.2}>
    <path d="m5 12.5 4.5 4.5L19 7.5" />
  </Stroke>
);
