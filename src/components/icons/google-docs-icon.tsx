import type { SVGProps } from "react";

/** Google Docs' mark: a blue page with a folded corner and lines of text. In its own colours. */
export function GoogleDocsIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" {...props}>
      <path d="M14.5 2H6.5C5.67 2 5 2.67 5 3.5V20.5C5 21.33 5.67 22 6.5 22H17.5C18.33 22 19 21.33 19 20.5V6.5L14.5 2Z" fill="#4285F4" />
      <path d="M14.5 2V5C14.5 5.83 15.17 6.5 16 6.5H19L14.5 2Z" fill="#A1C2FA" />
      <path d="M8.5 11H15.5M8.5 13.5H15.5M8.5 16H13" stroke="white" strokeWidth="1.25" strokeLinecap="round" />
    </svg>
  );
}
