/** What people stamp on a paper in Brazil when its numbers add up. The text around it says the same. */
export function Stamp({ className = "", delay = 0 }) {
  return (
    <span
      aria-hidden
      className={`stamp ${className}`}
      style={{ animationDelay: `${delay}ms` }}
    >
      Confere
    </span>
  );
}
