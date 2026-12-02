import type { SVGProps } from "react";

/** A red page with a folded corner and "PDF" on it: a PDF node. In its own colours, like Google Docs' mark. */
export function PdfIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" {...props}>
      <path d="M14.5 2H6.5C5.12 2 4 3.12 4 4.5V19.5C4 20.88 5.12 22 6.5 22H17.5C18.88 22 20 20.88 20 19.5V7.5L14.5 2Z" fill="#D33B35" />
      <path d="M14.5 2V7.5H20L14.5 2Z" fill="#E27070" />
      <text
        x="12"
        y="18.2"
        textAnchor="middle"
        fill="white"
        fontSize="6.4"
        fontWeight="800"
        fontFamily="ui-sans-serif, system-ui, sans-serif"
      >
        PDF
      </text>
    </svg>
  );
}
