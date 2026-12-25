interface SakuraMarkProps {
  className?: string;
}

export function SakuraMark({ className = 'h-7 w-7' }: SakuraMarkProps) {
  return (
    <img
      src="/assets/aistudio/sakura-logo.png.png"
      alt="Sakura Design Agency"
      className={`${className} rounded-lg object-cover shrink-0`}
    />
  );
}
