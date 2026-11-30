import type { SVGProps } from "react";

/* Arrow keys and Return, for key hints. Up and right are down and left turned around. */

function Arrow({ turn, ...props }: SVGProps<SVGSVGElement> & { turn: number }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ rotate: `${turn}deg` }} {...props}>
      <path d="M10 6L4 12L10 18" />
      <path d="M5 12H20" />
    </svg>
  );
}

export const ArrowLeftIcon = (props: SVGProps<SVGSVGElement>) => <Arrow turn={0} {...props} />;
export const ArrowRightIcon = (props: SVGProps<SVGSVGElement>) => <Arrow turn={180} {...props} />;

export function ArrowDownIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M18 14L12 20L6 14" />
      <path d="M12 19V4" />
    </svg>
  );
}

export const ArrowUpIcon = (props: SVGProps<SVGSVGElement>) => <ArrowDownIcon style={{ rotate: "180deg" }} {...props} />;

export function ReturnIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M20 5V12C20 13.6569 18.6569 15 17 15H5" />
      <path d="M8 11L4 15L8 19" />
    </svg>
  );
}
