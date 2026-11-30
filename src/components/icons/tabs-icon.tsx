import type { SVGProps } from "react";

/* A stack of cards: the open tabs. */
export function TabsIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M7 4H17" />
      <path d="M5 7.5H19" />
      <path d="M18.8687 11H5.13128C3.80864 11 2.85025 12.2609 3.20425 13.5353L4.3897 17.8029C4.75039 19.1014 5.93263 20 7.28026 20H16.7197C18.0674 20 19.2496 19.1014 19.6103 17.8029L20.7958 13.5353C21.1498 12.2609 20.1914 11 18.8687 11Z" />
    </svg>
  );
}
