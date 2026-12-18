interface SakuraMarkProps {
  className?: string;
}

export function SakuraMark({ className = 'w-6 h-6' }: SakuraMarkProps) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <g fill="#DF9BAE" fillOpacity="0.9">
        <path d="M16 15C13.6 11.4 13.4 6.7 15.2 4.3C15.6 4.8 16 5.6 16 6.2C16 5.6 16.4 4.8 16.8 4.3C18.6 6.7 18.4 11.4 16 15Z" />
        <path d="M16.9 15.6C20.2 12.8 24.8 12 27.2 13.6C26.7 14 26 14.4 25.4 14.5C26 14.6 26.8 15 27.3 15.5C25.1 17.5 20.5 17.7 16.9 15.6Z" />
        <path d="M16.6 16.8C19.6 19.8 21.1 24.2 19.9 26.8C19.4 26.3 18.8 25.7 18.5 25.1C18.5 25.8 18.2 26.6 17.8 27.1C15.5 25.4 14.8 20.6 16.6 16.8Z" />
        <path d="M15.4 16.8C17.2 20.6 16.5 25.4 14.2 27.1C13.8 26.6 13.5 25.8 13.5 25.1C13.2 25.7 12.6 26.3 12.1 26.8C10.9 24.2 12.4 19.8 15.4 16.8Z" />
        <path d="M15.1 15.6C11.5 17.7 6.9 17.5 4.7 15.5C5.2 15 6 14.6 6.6 14.5C6 14.4 5.3 14 4.8 13.6C7.2 12 11.8 12.8 15.1 15.6Z" />
      </g>
      <circle cx="16" cy="15.8" r="2.2" fill="#B34563" />
    </svg>
  );
}
