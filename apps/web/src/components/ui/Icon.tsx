// SVG-иконки — набор путей из Figma-прототипа (единственный источник
// пиктограмм приложения).

import type { SVGProps } from 'react';

const paths = {
  logo: 'M12 3v17M5 20h14M4 7h16M6 7l-3 7h6L6 7Zm12 0-3 7h6l-3-7Z',
  home: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  folder: 'M3 6a2 2 0 0 1 2-2h4l2 3h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
  calendar: 'M4 5h16a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Zm3-2v4m10-4v4M3 10h18m-13 5h1m3 0h1m3 0h1',
  doc: 'M6 3h8l4 4v14H6zM14 3v5h4M9 12h6m-6 4h6',
  chart: 'M4 4v16h16M8 15v-3m5 3V8m5 7V5',
  settings: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Zm-2-5h4l.6 2.2 2 .9 2-.9 2.2 2.8-1.3 1.8.3 2.2 1.9 1.4-1.2 3.3-2.3-.1-1.7 1.4-.3 2.5h-4l-.7-2.3-2-.8-2 .9-2.2-2.8 1.3-1.8-.3-2.2L3 11.1l1.2-3.3 2.3.1 1.7-1.4z',
  chevron: 'm9 18 6-6-6-6',
  down: 'm6 9 6 6 6-6',
  left: 'm15 18-6-6 6-6',
  plus: 'M12 5v14M5 12h14',
  arrow: 'M4 12h15m-6-6 6 6-6 6',
  bell: 'M18 8a6 6 0 1 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9m-8 12a2 2 0 0 0 4 0',
  clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 4v5l3 2',
  check: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM8 12l3 3 5-6',
  layers: 'm12 3 9 5-9 5-9-5 9-5Zm-9 9 9 5 9-5m-18 4 9 5 9-5',
  search: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13Zm5 12 4.5 4',
  close: 'm6 6 12 12M18 6 6 18',
  menu: 'M4 6h16M4 12h16M4 18h16',
  help: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm-2.5 6a2.5 2.5 0 1 1 3.5 2.3c-.8.4-1 1-1 1.7m0 3h.01',
  upload: 'M12 16V4M7 9l5-5 5 5M4 15v5h16v-5',
  eye: 'M2 12s4-6 10-6 10 6 10 6-4 6-10 6-10-6-10-6Zm10-2a2 2 0 1 0 0 4 2 2 0 0 0 0-4Z',
  mail: 'M3 5h18v14H3zM3 6l9 7 9-7',
  trash: 'M4 7h16m-13 0 1 13h8l1-13M9 7V4h6v3m-4 4v6m3-6v6',
  edit: 'M4 20h4l10-10-4-4L4 16v4Zm10-14 4 4',
  copy: 'M8 8h11v13H8zM5 16V3h11',
  logout: 'M9 4H4v16h5m3-11 5 5-5 5m5-5H9',
  users: 'M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm8 0a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM2 20c0-3 3-5 6-5s6 2 6 5m2-5c3 0 6 2 6 5',
  file: 'M6 3h8l4 4v14H6zM14 3v5h4M9 13h6m-6 4h4',
} as const;

export type IconName = keyof typeof paths;

interface IconProps extends Omit<SVGProps<SVGSVGElement>, 'name'> {
  name: IconName;
  size?: number;
}

export function Icon({ name, size = 20, ...rest }: IconProps) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="shrink-0"
      {...rest}
    >
      <path d={paths[name]} />
    </svg>
  );
}
