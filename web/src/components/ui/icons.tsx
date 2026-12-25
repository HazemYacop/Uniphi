import type { JSX, SVGProps } from "react";

type IconProps = SVGProps<SVGSVGElement> & { size?: number };

function Svg({ size = 20, className, children, ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
      {...props}
    >
      {children}
    </svg>
  );
}

export function HomeIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M4 10.5 12 4l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5.5h-5V20H5a1 1 0 0 1-1-1z" />
    </Svg>
  );
}

export function BookIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M5 5.5A1.5 1.5 0 0 1 6.5 4H19v14H6.5A1.5 1.5 0 0 0 5 19.5z" />
      <path d="M5 19.5A1.5 1.5 0 0 0 6.5 21H19v-3" />
    </Svg>
  );
}

export function ListIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M9 6h11M9 12h11M9 18h11" />
      <path d="M4.5 6h.01M4.5 12h.01M4.5 18h.01" strokeWidth="2.4" />
    </Svg>
  );
}

export function ChartIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M4 20V4" />
      <path d="M4 20h16" />
      <path d="M8 16v-5M12 16V7M16 16v-3" />
    </Svg>
  );
}

export function ChatIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M4.5 6.5A2.5 2.5 0 0 1 7 4h10a2.5 2.5 0 0 1 2.5 2.5v7A2.5 2.5 0 0 1 17 16h-5l-4.5 3.5V16H7a2.5 2.5 0 0 1-2.5-2.5z" />
      <path d="M8.5 9.5h7M8.5 12.5h4" />
    </Svg>
  );
}

export function TrophyIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M8 5h8v5a4 4 0 0 1-8 0z" />
      <path d="M8 6.5H5V8a3 3 0 0 0 3 3M16 6.5h3V8a3 3 0 0 1-3 3" />
      <path d="M12 14v3.5M8.5 20h7M10 17.5h4" />
    </Svg>
  );
}

export function BellIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M6.5 10a5.5 5.5 0 0 1 11 0c0 4 1.5 5.5 1.5 5.5H5S6.5 14 6.5 10z" />
      <path d="M10 18.5a2 2 0 0 0 4 0" />
    </Svg>
  );
}

export function MailIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <rect x="3.5" y="5.5" width="17" height="13" rx="2" />
      <path d="m4.5 7.5 7.5 5.5 7.5-5.5" />
    </Svg>
  );
}

export function MailPlusIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M20.5 11V7.5a2 2 0 0 0-2-2h-13a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2H12" />
      <path d="m4.5 7.5 7.5 5.5 7.5-5.5" />
      <path d="M18.5 15v5M16 17.5h5" />
    </Svg>
  );
}

export function SettingsIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M4 7h10M18 7h2M4 17h2M10 17h10" />
      <circle cx="16" cy="7" r="2" />
      <circle cx="8" cy="17" r="2" />
    </Svg>
  );
}

export function UserIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <circle cx="12" cy="8.5" r="3.5" />
      <path d="M5 20a7 7 0 0 1 14 0" />
    </Svg>
  );
}

export function MenuIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M4 7h16M4 12h16M4 17h10" />
    </Svg>
  );
}

export function CloseIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="m6 6 12 12M18 6 6 18" />
    </Svg>
  );
}

export function ChevronDownIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="m6 9 6 6 6-6" />
    </Svg>
  );
}

export function ArrowRightIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M4 12h15M13 6l6 6-6 6" />
    </Svg>
  );
}

export function ArrowUpRightIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M7 17 17 7M8 7h9v9" />
    </Svg>
  );
}

export function ArrowLeftIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M20 12H5M11 6l-6 6 6 6" />
    </Svg>
  );
}

export function CheckIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="m5 12.5 4.5 4.5L19 7.5" />
    </Svg>
  );
}

export function AlertIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 8v5M12 16.2h.01" strokeWidth="2" />
    </Svg>
  );
}

export function InfoIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 11v5M12 7.8h.01" strokeWidth="2" />
    </Svg>
  );
}

export function SunIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <circle cx="12" cy="12" r="3.75" />
      <path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4" />
    </Svg>
  );
}

export function MoonIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M19.5 14.5A7.5 7.5 0 0 1 9.5 4.5a7.5 7.5 0 1 0 10 10z" />
    </Svg>
  );
}

export function ContrastIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 3.5a8.5 8.5 0 0 1 0 17z" fill="currentColor" stroke="none" />
    </Svg>
  );
}

export function LogOutIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M10 4.5H6.5a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2H10" />
      <path d="M15 8l4 4-4 4M19 12H9.5" />
    </Svg>
  );
}

export function ClockIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </Svg>
  );
}

export function UsersIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <circle cx="9" cy="8.5" r="3.2" />
      <path d="M3.5 19a5.5 5.5 0 0 1 11 0" />
      <path d="M16 5.8a3.2 3.2 0 0 1 0 5.9M17.5 14a5 5 0 0 1 3 5" />
    </Svg>
  );
}

export function SearchIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <circle cx="10.5" cy="10.5" r="6" />
      <path d="m15.5 15.5 4.5 4.5" />
    </Svg>
  );
}

export function PlusIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M12 5v14M5 12h14" />
    </Svg>
  );
}

export function CopyIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <rect x="8.5" y="8.5" width="11" height="11" rx="2" />
      <path d="M15.5 8.5v-2a2 2 0 0 0-2-2h-7a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h2" />
    </Svg>
  );
}

export function ShieldIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M12 3.5 5 6v6c0 4 3 7 7 8.5 4-1.5 7-4.5 7-8.5V6z" />
      <path d="m9 12 2 2 4-4" />
    </Svg>
  );
}

export function KeyIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <circle cx="8" cy="15" r="3.5" />
      <path d="m10.5 12.5 8-8M15 8l2.5 2.5M18 5l2 2" />
    </Svg>
  );
}

export function RefreshIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M19 12a7 7 0 0 1-12 5M5 12a7 7 0 0 1 12-5" />
      <path d="M17 3.5V7h-3.5M7 20.5V17h3.5" />
    </Svg>
  );
}

export function EyeIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M3 12s3.2-6 9-6 9 6 9 6-3.2 6-9 6-9-6-9-6z" />
      <circle cx="12" cy="12" r="2.5" />
    </Svg>
  );
}

export function EyeOffIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M4 4l16 16" />
      <path d="M9.5 6.4A9.6 9.6 0 0 1 12 6c5.8 0 9 6 9 6a15 15 0 0 1-2.6 3.4M6.2 7.9A15.6 15.6 0 0 0 3 12s3.2 6 9 6c1.4 0 2.7-.3 3.8-.8" />
    </Svg>
  );
}

export function TimerIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <circle cx="12" cy="13" r="7.5" />
      <path d="M12 9.5V13l2.5 1.5M9.5 3.5h5M12 3.5v2" />
    </Svg>
  );
}

export function CalendarIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <rect x="4" y="5.5" width="16" height="14" rx="2" />
      <path d="M4 10h16M8.5 3.5v3M15.5 3.5v3" />
    </Svg>
  );
}

export function GraduationIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="m3 9.5 9-4 9 4-9 4z" />
      <path d="M7 11.5V16c0 1.5 2.2 2.5 5 2.5s5-1 5-2.5v-4.5M21 9.5V15" />
    </Svg>
  );
}

export function ImageIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <rect x="3.5" y="5" width="17" height="14" rx="2" />
      <circle cx="9" cy="10" r="1.5" />
      <path d="m4.5 17 5-5 4 4 2.5-2.5 3.5 3.5" />
    </Svg>
  );
}

export function TrendIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="m4 16 5-5 3.5 3.5L20 7" />
      <path d="M15 7h5v5" />
    </Svg>
  );
}

export function GaugeIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M5 17a8 8 0 1 1 14 0" />
      <path d="m12 13 3.5-4" />
      <circle cx="12" cy="14" r="1.2" />
    </Svg>
  );
}

export function Spinner({ className, size = 20 }: { className?: string; size?: number }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      aria-hidden="true"
      className={`animate-spin ${className ?? ""}`}
    >
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.25" strokeWidth="2.4" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  );
}

/* --------------------------------------------------------------------------
   Extended set: semantic aliases so every surface draws from one hand-made
   icon family (replaces third-party icon imports across the app).
   -------------------------------------------------------------------------- */

export type LucideIcon = (props: IconProps) => JSX.Element;

export function Activity(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M3 12h4l2.5-6 5 12 2.5-6h4" />
    </Svg>
  );
}

export function AlarmClock(props: IconProps) {
  return (
    <Svg {...props}>
      <circle cx="12" cy="13" r="7" />
      <path d="M12 9.5V13l2.5 1.5M5 4 3 6M19 4l2 2" />
    </Svg>
  );
}

export function AlertTriangle(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M12 4 3.5 19h17z" />
      <path d="M12 9.5v4.5M12 16.8h.01" strokeWidth="2" />
    </Svg>
  );
}

export function ArrowDown(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M12 4v15M6 13l6 6 6-6" />
    </Svg>
  );
}

export function ArrowDownToLine(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M4 19.5h16" />
    </Svg>
  );
}

export function ArrowUp(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M12 20V5M6 11l6-6 6 6" />
    </Svg>
  );
}

export function Award(props: IconProps) {
  return (
    <Svg {...props}>
      <circle cx="12" cy="9" r="5" />
      <path d="m8.5 13.5-1.5 7 5-2.5 5 2.5-1.5-7" />
    </Svg>
  );
}

export function Ban(props: IconProps) {
  return (
    <Svg {...props}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="m6 6 12 12" />
    </Svg>
  );
}

export function BellRing(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M6.5 10a5.5 5.5 0 0 1 11 0c0 4 1.5 5.5 1.5 5.5H5S6.5 14 6.5 10z" />
      <path d="M10 18.5a2 2 0 0 0 4 0M3.5 6.5c.6-1.5 1.8-2.7 3.3-3.4M20.5 6.5c-.6-1.5-1.8-2.7-3.3-3.4" />
    </Svg>
  );
}

export function BookOpen(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M12 6.5C10.5 5 8 4.5 4 5v13c4-.5 6.5 0 8 1.5 1.5-1.5 4-2 8-1.5V5c-4-.5-6.5 0-8 1.5z" />
      <path d="M12 6.5V19.5" />
    </Svg>
  );
}

export function CalendarClock(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M20 11V7a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h6" />
      <path d="M4 10h16M8.5 3.5v3M15.5 3.5v3" />
      <circle cx="17.5" cy="17" r="3.5" />
      <path d="M17.5 15.3V17l1.3 1" />
    </Svg>
  );
}

export function CalendarDays(props: IconProps) {
  return (
    <Svg {...props}>
      <rect x="4" y="5.5" width="16" height="14" rx="2" />
      <path d="M4 10h16M8.5 3.5v3M15.5 3.5v3" />
      <path d="M8 13.5h.01M12 13.5h.01M16 13.5h.01M8 16.5h.01M12 16.5h.01" strokeWidth="2.2" />
    </Svg>
  );
}

export function ChartNoAxesColumnIncreasing(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M5 20V13M10 20V9M15 20V5M20 20v-9" />
    </Svg>
  );
}

export function Check(props: IconProps) {
  return <CheckIcon {...props} />;
}

export function CheckCheck(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="m3 12.5 4 4L15 8.5M10 16.5l1 1L21 7.5" />
    </Svg>
  );
}

export function CheckCircle(props: IconProps) {
  return (
    <Svg {...props}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="m8.2 12.2 2.6 2.6 5-5.4" />
    </Svg>
  );
}

export function CheckCircle2(props: IconProps) {
  return <CheckCircle {...props} />;
}

export function ChevronLeft(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="m14.5 6-6 6 6 6" />
    </Svg>
  );
}

export function ChevronRight(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="m9.5 6 6 6-6 6" />
    </Svg>
  );
}

export function CircleAlert(props: IconProps) {
  return <AlertIcon {...props} />;
}

export function CircleUserRound(props: IconProps) {
  return (
    <Svg {...props}>
      <circle cx="12" cy="12" r="8.5" />
      <circle cx="12" cy="10" r="3" />
      <path d="M6.8 18.2a6.5 6.5 0 0 1 10.4 0" />
    </Svg>
  );
}

export function ClipboardCheck(props: IconProps) {
  return (
    <Svg {...props}>
      <rect x="5.5" y="4.5" width="13" height="16" rx="2" />
      <path d="M9 4.5h6v2.5H9zM9 13l2 2 4-4" />
    </Svg>
  );
}

export function ClipboardList(props: IconProps) {
  return (
    <Svg {...props}>
      <rect x="5.5" y="4.5" width="13" height="16" rx="2" />
      <path d="M9 4.5h6v2.5H9zM9 11h6M9 14.5h6M9 18h4" />
    </Svg>
  );
}

export function Clock3(props: IconProps) {
  return <ClockIcon {...props} />;
}

export function Copy(props: IconProps) {
  return <CopyIcon {...props} />;
}

export function CopyPlus(props: IconProps) {
  return (
    <Svg {...props}>
      <rect x="8.5" y="8.5" width="11" height="11" rx="2" />
      <path d="M15.5 8.5v-2a2 2 0 0 0-2-2h-7a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h2M14 12v4M12 14h4" />
    </Svg>
  );
}

export function Crown(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="m4 8 4 4 4-6 4 6 4-4-1.5 10h-13z" />
    </Svg>
  );
}

export function Download(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19.5h14" />
    </Svg>
  );
}

export function FileText(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M7 4h7l4 4v12H7z" />
      <path d="M14 4v4h4M10 13h5M10 16.5h5" />
    </Svg>
  );
}

export function Filter(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M4 6h16l-6 7v5l-4 2v-7z" />
    </Svg>
  );
}

export function Flame(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M12 3.5c1 4 5 5.5 5 10a5 5 0 0 1-10 0c0-2 1-3.5 2.5-5 .2 1.5.8 2.5 1.7 3.2C12 9.5 11.5 6.5 12 3.5z" />
    </Svg>
  );
}

export function GraduationCap(props: IconProps) {
  return <GraduationIcon {...props} />;
}

export function GripVertical(props: IconProps) {
  return (
    <Svg {...props}>
      <circle cx="9" cy="6" r="1" fill="currentColor" stroke="none" />
      <circle cx="15" cy="6" r="1" fill="currentColor" stroke="none" />
      <circle cx="9" cy="12" r="1" fill="currentColor" stroke="none" />
      <circle cx="15" cy="12" r="1" fill="currentColor" stroke="none" />
      <circle cx="9" cy="18" r="1" fill="currentColor" stroke="none" />
      <circle cx="15" cy="18" r="1" fill="currentColor" stroke="none" />
    </Svg>
  );
}

export function Hash(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M9 4 7.5 20M16.5 4 15 20M4.5 9h15M4 15h15" />
    </Svg>
  );
}

export function Home(props: IconProps) {
  return <HomeIcon {...props} />;
}

export function ImagePlus(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M20.5 12V7a2 2 0 0 0-2-2h-13a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2H12" />
      <circle cx="9" cy="10" r="1.4" />
      <path d="m4.5 17 5-5 4 4 2.5-2.5 2 2M18.5 15v5M16 17.5h5" />
    </Svg>
  );
}

export function Inbox(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M4 13V6a1.5 1.5 0 0 1 1.5-1.5h13A1.5 1.5 0 0 1 20 6v7l-2 5H6z" />
      <path d="M4 13h4.5l1 2.5h5l1-2.5H20" />
    </Svg>
  );
}

export function Info(props: IconProps) {
  return <InfoIcon {...props} />;
}

export function KeyRound(props: IconProps) {
  return <KeyIcon {...props} />;
}

export function Languages(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M4 6h9M8.5 4v2c0 4-2 7-5 8.5M6 10c1 2 3 4 5 5" />
      <path d="m12.5 20 4-10 4 10M14 16.5h5" />
    </Svg>
  );
}

export function LayoutDashboard(props: IconProps) {
  return (
    <Svg {...props}>
      <rect x="4" y="4" width="7" height="9" rx="1.5" />
      <rect x="13" y="4" width="7" height="5" rx="1.5" />
      <rect x="13" y="11" width="7" height="9" rx="1.5" />
      <rect x="4" y="15" width="7" height="5" rx="1.5" />
    </Svg>
  );
}

export function ListChecks(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="m4 7 1.5 1.5L8 5.5M4 13l1.5 1.5L8 11.5M4 19l1.5 1.5L8 17.5M11 7h9M11 13h9M11 19h9" />
    </Svg>
  );
}

export function Loader2({ className, ...props }: IconProps) {
  return (
    <Svg className={`animate-spin ${className ?? ""}`} {...props}>
      <path d="M12 3.5a8.5 8.5 0 1 0 8.5 8.5" />
    </Svg>
  );
}

export function LoaderCircle(props: IconProps) {
  return <Loader2 {...props} />;
}

export function Lock(props: IconProps) {
  return (
    <Svg {...props}>
      <rect x="5.5" y="10.5" width="13" height="9.5" rx="2" />
      <path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5M12 14.5v2" />
    </Svg>
  );
}

export function LockKeyhole(props: IconProps) {
  return <Lock {...props} />;
}

export function Mail(props: IconProps) {
  return <MailIcon {...props} />;
}

export function MailCheck(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M20.5 12V7.5a2 2 0 0 0-2-2h-13a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2H12" />
      <path d="m4.5 7.5 7.5 5.5 7.5-5.5M15 17.5l2 2 4-4.5" />
    </Svg>
  );
}

export function MailPlus(props: IconProps) {
  return <MailPlusIcon {...props} />;
}

export function Maximize2(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5" />
    </Svg>
  );
}

export function Menu(props: IconProps) {
  return <MenuIcon {...props} />;
}

export function MessageCircle(props: IconProps) {
  return <ChatIcon {...props} />;
}

export function MessageSquare(props: IconProps) {
  return <ChatIcon {...props} />;
}

export function MessageSquarePlus(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M4.5 6.5A2.5 2.5 0 0 1 7 4h10a2.5 2.5 0 0 1 2.5 2.5v7A2.5 2.5 0 0 1 17 16h-5l-4.5 3.5V16H7a2.5 2.5 0 0 1-2.5-2.5z" />
      <path d="M12 7.5v5M9.5 10h5" />
    </Svg>
  );
}

export function MessageSquareWarning(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M4.5 6.5A2.5 2.5 0 0 1 7 4h10a2.5 2.5 0 0 1 2.5 2.5v7A2.5 2.5 0 0 1 17 16h-5l-4.5 3.5V16H7a2.5 2.5 0 0 1-2.5-2.5z" />
      <path d="M12 7.5v4M12 13.8h.01" strokeWidth="2" />
    </Svg>
  );
}

export function MoreVertical(props: IconProps) {
  return (
    <Svg {...props}>
      <circle cx="12" cy="5.5" r="1.2" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="1.2" fill="currentColor" stroke="none" />
      <circle cx="12" cy="18.5" r="1.2" fill="currentColor" stroke="none" />
    </Svg>
  );
}

export function Palette(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M12 3.5a8.5 8.5 0 1 0 0 17c1.5 0 2.2-1 2.2-2 0-1.6-1.2-2-1.2-3 0-1 .8-1.7 1.8-1.7h1.7a4 4 0 0 0 4-4c0-3.4-3.7-6.3-8.5-6.3z" />
      <circle cx="8" cy="10" r="1" fill="currentColor" stroke="none" />
      <circle cx="11" cy="7.2" r="1" fill="currentColor" stroke="none" />
      <circle cx="15" cy="8.2" r="1" fill="currentColor" stroke="none" />
    </Svg>
  );
}

export function Pencil(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="m5 19 1-4L16.5 4.5a2.1 2.1 0 0 1 3 3L9 18zM14.5 6.5l3 3" />
    </Svg>
  );
}

export function PlayCircle(props: IconProps) {
  return (
    <Svg {...props}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="m10 8.5 5.5 3.5-5.5 3.5z" />
    </Svg>
  );
}

export function Plus(props: IconProps) {
  return <PlusIcon {...props} />;
}

export function Radio(props: IconProps) {
  return (
    <Svg {...props}>
      <circle cx="12" cy="12" r="2" />
      <path d="M7.5 7.5a6.4 6.4 0 0 0 0 9M16.5 7.5a6.4 6.4 0 0 1 0 9M4.5 4.5a10.6 10.6 0 0 0 0 15M19.5 4.5a10.6 10.6 0 0 1 0 15" />
    </Svg>
  );
}

export function RotateCcw(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M4 12a8 8 0 1 0 2.4-5.7L4 8.5" />
      <path d="M4 4v4.5h4.5" />
    </Svg>
  );
}

export function Search(props: IconProps) {
  return <SearchIcon {...props} />;
}

export function Send(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="m20 4-9 16-2.2-6.8L2 11z" />
      <path d="m20 4-11.2 9.2" />
    </Svg>
  );
}

export function Settings(props: IconProps) {
  return <SettingsIcon {...props} />;
}

export function Settings2(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M5 7h8M17 7h2M5 17h2M11 17h8" />
      <circle cx="15" cy="7" r="2" />
      <circle cx="9" cy="17" r="2" />
    </Svg>
  );
}

export function ShieldCheck(props: IconProps) {
  return <ShieldIcon {...props} />;
}

export function Sparkles(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M12 4v4M12 16v4M4 12h4M16 12h4" />
      <path d="m7 7 2 2M17 17l-2-2M17 7l-2 2M7 17l2-2" />
    </Svg>
  );
}

export function Timer(props: IconProps) {
  return <TimerIcon {...props} />;
}

export function Trash2(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M5 7h14M9 7V5h6v2M7 7l1 12.5h8L17 7M10.5 11v5M13.5 11v5" />
    </Svg>
  );
}

export function TrendingUp(props: IconProps) {
  return <TrendIcon {...props} />;
}

export function Trophy(props: IconProps) {
  return <TrophyIcon {...props} />;
}

export function Undo2(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M9 7 4.5 11.5 9 16M4.5 11.5H14a5.5 5.5 0 0 1 0 11h-2" />
    </Svg>
  );
}

export function UserCheck(props: IconProps) {
  return (
    <Svg {...props}>
      <circle cx="9.5" cy="8" r="3.3" />
      <path d="M3.5 19a6 6 0 0 1 12 0M16 13l1.8 1.8L21 11" />
    </Svg>
  );
}

export function UserMinus(props: IconProps) {
  return (
    <Svg {...props}>
      <circle cx="9.5" cy="8" r="3.3" />
      <path d="M3.5 19a6 6 0 0 1 12 0M16 13.5h5" />
    </Svg>
  );
}

export function UserPlus(props: IconProps) {
  return (
    <Svg {...props}>
      <circle cx="9.5" cy="8" r="3.3" />
      <path d="M3.5 19a6 6 0 0 1 12 0M19 9v5M16.5 11.5h5" />
    </Svg>
  );
}

export function UserRound(props: IconProps) {
  return <UserIcon {...props} />;
}

export function Users(props: IconProps) {
  return <UsersIcon {...props} />;
}

export function X(props: IconProps) {
  return <CloseIcon {...props} />;
}

export function ArrowLeft(props: IconProps) {
  return <ArrowLeftIcon {...props} />;
}

export function ArrowRight(props: IconProps) {
  return <ArrowRightIcon {...props} />;
}

export function ArrowUpRight(props: IconProps) {
  return <ArrowUpRightIcon {...props} />;
}

export function Bell(props: IconProps) {
  return <BellIcon {...props} />;
}

export function ChevronDown(props: IconProps) {
  return <ChevronDownIcon {...props} />;
}

export function LogOut(props: IconProps) {
  return <LogOutIcon {...props} />;
}

export function ShieldAlert(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M12 3.5 5 6v6c0 4 3 7 7 8.5 4-1.5 7-4.5 7-8.5V6z" />
      <path d="M12 8.5v4M12 15.6h.01" strokeWidth="2" />
    </Svg>
  );
}

export function ZoomIn(props: IconProps) {
  return (
    <Svg {...props}>
      <circle cx="10.5" cy="10.5" r="6" />
      <path d="m15.5 15.5 4.5 4.5M10.5 8v5M8 10.5h5" />
    </Svg>
  );
}
